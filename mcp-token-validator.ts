// ============================================================================
// NeuralSynch MCP Resource Server — Strict OAuth 2.1 / RFC 8707 Token Validator
//
// Enforces MCP Authorization Specification (2025-06-18 / 2025-11-25) & RFC 8707:
//   1. Extracts Bearer token strictly from Authorization header (never query params).
//   2. Validates JWT issuer (`iss === ${SUPABASE_URL}/auth/v1`), exp/nbf, sub UUID,
//      and active session_id UUID BEFORE trusting identity.
//   3. Enforces Audience (`aud`) & RFC 8707 Resource Indicator (`resource`) binding:
//      - If the token carries a URI `aud` or `resource` claim (https://...), it MUST
//        exact-match THIS endpoint's canonical `expectedResourceUrl` (rejects tokens
//        minted for another server, origin, or path — e.g. `/mcp` vs `/mcp/keenprompt`!).
//      - If Supabase Auth's managed OAuth 2.1 server emits its standard `aud: "authenticated"`
//        token (without URI `resource`), requires exact `iss` match, `aud === "authenticated"`,
//        valid UUID `sub` + `session_id`, AND live `/auth/v1/user` session validation.
//      - Rejects ANY foreign/unexpected `aud` (e.g., `service_role`, `anon`, other URL) 401!
//   4. Validates live revocation / active user via `${SUPABASE_URL}/auth/v1/user`
//      and loads RLS-bound `ns_tenant_memberships` (user's own token, never service_role).
//   5. Produces a clean `ValidatedMCPPrincipal` containing `userId`, `sessionId`,
//      `oauthClientId`, and `tenantRoles` — NEVER exposing raw inbound client tokens
//      to downstream KeenPrompt Edge calls (zero token passthrough!).
// ============================================================================

export interface ValidatedMCPPrincipal {
  readonly userId: string;
  readonly sessionId: string;
  readonly email?: string;
  readonly oauthClientId: string | null;
  readonly tokenIssuer: string;
  readonly tokenAudience: readonly string[];
  readonly tokenResource: string | null;
  readonly tenantRoles: ReadonlyMap<string, string>;
  /** Retained ONLY for legacy AUTH-4 Supabase RLS calls on the Owner `/mcp` route; NEVER forwarded to KeenPrompt Edge. */
  readonly accessToken: string;
}

export class MCPTokenValidationError extends Error {
  constructor(
    public readonly status: 401 | 403,
    public readonly oauthError: "invalid_token" | "insufficient_scope",
    message: string,
  ) {
    super(message);
    this.name = "MCPTokenValidationError";
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeResourceUri(uri: string): string {
  try {
    const parsed = new URL(uri.trim());
    // Canonical RFC 8707 comparison: lowercase scheme/host, strip trailing slash except root
    const path = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : parsed.pathname;
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${path}`;
  } catch {
    return uri.trim();
  }
}

export interface DecodedJwtClaims {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  resource?: string | string[];
  exp?: number;
  nbf?: number;
  iat?: number;
  session_id?: string;
  client_id?: string;
  azp?: string;
  role?: string;
  scope?: string;
}

export function decodeJwtPayloadUnverified(token: string): DecodedJwtClaims {
  const segments = token.split(".");
  if (segments.length !== 3 || !segments[1]) {
    throw new MCPTokenValidationError(401, "invalid_token", "Malformed JWT access token.");
  }
  try {
    const b64 = segments[1].replaceAll("-", "+").replaceAll("_", "/") +
      "=".repeat((4 - (segments[1].length % 4)) % 4);
    const parsed = JSON.parse(atob(b64));
    if (!parsed || typeof parsed !== "object") {
      throw new Error("empty");
    }
    return parsed as DecodedJwtClaims;
  } catch {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token payload is not valid JSON.");
  }
}

export function validateJwtClaimsForResource(params: {
  claims: DecodedJwtClaims;
  expectedIssuer: string;
  expectedResourceUrl: string;
  requireOAuthClientId?: boolean;
  nowSeconds?: number;
}): {
  userId: string;
  sessionId: string;
  oauthClientId: string | null;
  audiences: string[];
  resource: string | null;
} {
  const { claims, expectedIssuer, expectedResourceUrl } = params;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const clockSkew = 30;

  // 1. Issuer validation (blocks cross-environment staging <-> prod or foreign IdP tokens)
  const normIss = typeof claims.iss === "string" ? claims.iss.replace(/\/+$/, "") : "";
  const normExpectedIss = expectedIssuer.replace(/\/+$/, "");
  if (!normIss || normIss !== normExpectedIss) {
    throw new MCPTokenValidationError(
      401,
      "invalid_token",
      "Access token issuer does not match this server's configured Authorization Server.",
    );
  }

  // 2. Temporal bounds
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || now >= claims.exp + clockSkew) {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token is expired.");
  }
  if (typeof claims.nbf === "number" && Number.isFinite(claims.nbf) && now < claims.nbf - clockSkew) {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token is not yet valid.");
  }

  // 3. Subject & active session UUIDs
  if (typeof claims.sub !== "string" || !UUID_RE.test(claims.sub)) {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token subject is missing or invalid.");
  }
  if (typeof claims.session_id !== "string" || !UUID_RE.test(claims.session_id)) {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token lacks a valid active session_id.");
  }

  // 4. Reject non-user / privileged / anon roles immediately
  if (claims.role && claims.role !== "authenticated") {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token role is not an authenticated user.");
  }

  // 5. Strict Audience (`aud`) & RFC 8707 Resource Indicator (`resource`) validation
  const expectedCanonicalResource = normalizeResourceUri(expectedResourceUrl);
  const rawAuds = Array.isArray(claims.aud)
    ? claims.aud.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : typeof claims.aud === "string" && claims.aud.trim().length > 0
    ? [claims.aud.trim()]
    : [];
  if (rawAuds.length === 0) {
    throw new MCPTokenValidationError(401, "invalid_token", "Access token is missing an aud claim.");
  }

  const rawResources = Array.isArray(claims.resource)
    ? claims.resource.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : typeof claims.resource === "string" && claims.resource.trim().length > 0
    ? [claims.resource.trim()]
    : [];

  // If explicit RFC 8707 `resource` claim is present, it MUST match this exact MCP resource URL
  if (rawResources.length > 0) {
    const matchedResource = rawResources.some(
      (r) => normalizeResourceUri(r) === expectedCanonicalResource,
    );
    if (!matchedResource) {
      throw new MCPTokenValidationError(
        401,
        "invalid_token",
        "Access token resource indicator does not match this MCP resource endpoint.",
      );
    }
  }

  // Check `aud`: any URI audience MUST match this exact MCP resource URL; otherwise only
  // Supabase Auth's canonical OAuth 2.1 user audience ("authenticated") is permitted
  // (combined with exact `iss` match above and live `/auth/v1/user` verification below).
  const uriAudiences = rawAuds.filter((a) => /^https?:\/\//i.test(a) || /^urn:/i.test(a));
  if (uriAudiences.length > 0) {
    const matchedUriAud = uriAudiences.some(
      (a) => normalizeResourceUri(a) === expectedCanonicalResource,
    );
    if (!matchedUriAud) {
      throw new MCPTokenValidationError(
        401,
        "invalid_token",
        "Access token audience (aud) is bound to a different resource and cannot be used here.",
      );
    }
  } else {
    const validSupabaseAud = rawAuds.includes("authenticated");
    if (!validSupabaseAud) {
      throw new MCPTokenValidationError(
        401,
        "invalid_token",
        "Access token audience (aud) is not valid for this MCP Resource Server.",
      );
    }
  }

  const oauthClientId =
    typeof claims.client_id === "string" && claims.client_id.trim()
      ? claims.client_id.trim()
      : typeof claims.azp === "string" && claims.azp.trim()
      ? claims.azp.trim()
      : null;

  if (params.requireOAuthClientId && !oauthClientId) {
    throw new MCPTokenValidationError(
      401,
      "invalid_token",
      "An OAuth 2.1 client-bound access token is required for this endpoint.",
    );
  }

  return {
    userId: claims.sub,
    sessionId: claims.session_id,
    oauthClientId,
    audiences: rawAuds,
    resource: rawResources[0] ?? (uriAudiences[0] ?? null),
  };
}

export async function authenticateAndValidateMcpRequest(params: {
  request: Request;
  supabaseUrl: string;
  supabasePublishableKey: string;
  expectedResourceUrl: string;
  requireOAuthClientId?: boolean;
  fetcher?: typeof fetch;
}): Promise<ValidatedMCPPrincipal> {
  const authHeader = params.request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match?.[1]) {
    throw new MCPTokenValidationError(
      401,
      "invalid_token",
      "A valid OAuth 2.1 Bearer access token is required in the Authorization header.",
    );
  }
  const accessToken = match[1].trim();
  const baseUrl = params.supabaseUrl.replace(/\/+$/, "");
  const expectedIssuer = `${baseUrl}/auth/v1`;

  // 1. Validate JWT claims locally FIRST (issuer, temporal bounds, aud, RFC 8707 resource, session_id)
  const decoded = decodeJwtPayloadUnverified(accessToken);
  const validated = validateJwtClaimsForResource({
    claims: decoded,
    expectedIssuer,
    expectedResourceUrl: params.expectedResourceUrl,
    requireOAuthClientId: params.requireOAuthClientId,
  });

  // 2. Cryptographically verify signature + live session revocation with Supabase Auth `/auth/v1/user`
  const fetcher = params.fetcher ?? fetch;
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    apikey: params.supabasePublishableKey,
  };
  const userResp = await fetcher(`${baseUrl}/auth/v1/user`, { headers: authHeaders });
  if (!userResp.ok) {
    throw new MCPTokenValidationError(
      401,
      "invalid_token",
      "Access token signature is invalid or the session has been revoked.",
    );
  }
  const user = await userResp.json() as { id?: string; email?: string };
  if (typeof user?.id !== "string" || user.id !== validated.userId) {
    throw new MCPTokenValidationError(
      401,
      "invalid_token",
      "Access token subject mismatch against Authorization Server.",
    );
  }

  // 3. Load RLS-bound tenant memberships (user's own token, never service_role)
  const membershipUrl = new URL(`${baseUrl}/rest/v1/ns_tenant_memberships`);
  membershipUrl.searchParams.set("select", "client_id,role");
  membershipUrl.searchParams.set("auth_user_id", `eq.${validated.userId}`);
  membershipUrl.searchParams.set("active", "is.true");
  const membershipResp = await fetcher(membershipUrl, { headers: authHeaders });
  if (!membershipResp.ok) {
    throw new MCPTokenValidationError(
      403,
      "insufficient_scope",
      "Tenant membership could not be verified.",
    );
  }
  const rows = await membershipResp.json();
  const tenantRoles = new Map<string, string>();
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (typeof row?.client_id === "string" && typeof row?.role === "string") {
        tenantRoles.set(row.client_id, row.role);
      }
    }
  }

  return {
    userId: validated.userId,
    sessionId: validated.sessionId,
    email: typeof user.email === "string" ? user.email : undefined,
    oauthClientId: validated.oauthClientId,
    tokenIssuer: expectedIssuer,
    tokenAudience: validated.audiences,
    tokenResource: validated.resource,
    tenantRoles,
    accessToken,
  };
}
