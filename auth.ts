// OAuth 2.1 resource-server authentication for the NeuralSynch MCP surface.
//
// The OAuth access token establishes an Auth user. Tenant authority comes
// only from public.ns_tenant_memberships rows visible to that user through
// RLS. A caller-supplied client_id remains accepted for wire compatibility,
// but it is never authority and is rejected when it is not a bound tenant.

export interface MCPPrincipal {
  userId: string;
  email?: string;
  accessToken: string;
  tenantRoles: ReadonlyMap<string, string>;
}

export class MCPAuthError extends Error {
  constructor(public readonly status: 401 | 403, message: string) {
    super(message);
    this.name = "MCPAuthError";
  }
}

export const DEFAULT_SUPABASE_URL = "https://udafklielwqdppnagtwc.supabase.co";

// Public key: intentionally not a credential. It identifies the Supabase
// project while the user bearer token establishes the authenticated session.
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_Vl8i5lkpXbbhs3wihMFmpA_KXMMWEjf";

function bearerToken(request: Request): string {
  const value = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  if (!match?.[1]) {
    throw new MCPAuthError(401, "A valid OAuth bearer token is required.");
  }
  return match[1];
}

export async function authenticateMCPRequest(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<MCPPrincipal> {
  const accessToken = bearerToken(request);
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    apikey: publishableKey,
  };

  const userResponse = await fetcher(`${baseUrl}/auth/v1/user`, { headers });
  if (!userResponse.ok) {
    throw new MCPAuthError(
      401,
      "The OAuth bearer token is invalid or expired.",
    );
  }
  const user = await userResponse.json();
  if (!user?.id || typeof user.id !== "string") {
    throw new MCPAuthError(
      401,
      "The OAuth token did not resolve to an Auth user.",
    );
  }

  // This request deliberately uses the user token, not service_role. The
  // membership table's RLS policy is the authorization boundary.
  const membershipUrl = new URL(`${baseUrl}/rest/v1/ns_tenant_memberships`);
  membershipUrl.searchParams.set("select", "client_id,role");
  membershipUrl.searchParams.set("auth_user_id", `eq.${user.id}`);
  membershipUrl.searchParams.set("active", "is.true");
  const membershipResponse = await fetcher(membershipUrl, { headers });
  if (!membershipResponse.ok) {
    throw new MCPAuthError(403, "Tenant membership could not be established.");
  }
  const rows = await membershipResponse.json();
  const tenantRoles = new Map<string, string>();
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (typeof row?.client_id === "string" && typeof row?.role === "string") {
        tenantRoles.set(row.client_id, row.role);
      }
    }
  }
  // Personal subscribers need not have organizational membership. Membership
  // still gates every memory/custody tool in bindToolArguments; the Personal
  // endpoint separately verifies current session, OAuth client and entitlement.

  return {
    userId: user.id,
    email: typeof user.email === "string" ? user.email : undefined,
    accessToken,
    tenantRoles,
  };
}

export function defaultClientIdForTool(toolName: string): string {
  return toolName.startsWith("custody_") ? "neuralsynch" : "viralbrain";
}

// These custody contracts identify an existing server-side object rather than
// accepting a caller-selected tenant. The custody service loads that object,
// derives its authoritative client/project, and checks the OAuth user's
// ns_mcp_custody_grants row (which is FK-bound to tenant membership). Injecting
// the historical `neuralsynch` default here would reject valid non-neuralsynch
// tenants before that authoritative lookup can occur.
const CUSTODY_REFERENCE_SCOPED_TOOLS = new Set([
  "custody_get_metadata",
  "custody_retrieve",
  "custody_verify",
  "custody_finalize_upload",
  "custody_add_dependency",
  "custody_dependency_closure",
  "custody_export_session",
  "custody_scan_archive",
  "custody_report_missing",
]);

export function bindToolArguments(
  toolName: string,
  rawArgs: unknown,
  principal: MCPPrincipal,
): Record<string, unknown> {
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
    ? { ...(rawArgs as Record<string, unknown>) }
    : {};
  const fetchPacketId = toolName === "fetch" &&
      typeof args.id === "string" &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(args.id.trim())
    ? args.id
    : undefined;
  const explicitClientId = typeof args.client_id === "string" &&
      args.client_id.length > 0
    ? args.client_id
    : undefined;
  const continuity = toolName.startsWith("continuity_");
  if (continuity && args.client_id !== undefined && !explicitClientId) {
    throw new MCPAuthError(403, "Invalid continuity tenant selection.");
  }
  // Only a scope candidate, never an entitlement. SQL resolves the actual
  // subscriber row and reuses the current Personal runtime/OAuth gate.
  const personalCandidate = continuity && explicitClientId !== undefined &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(principal.userId) &&
    explicitClientId ===
      `personal.${principal.userId.toLowerCase().replaceAll("-", "")}`;
  const resolvePersonal = continuity && !explicitClientId &&
    principal.tenantRoles.size === 0;
  const derivesCustodyScope = CUSTODY_REFERENCE_SCOPED_TOOLS.has(toolName) &&
    explicitClientId === undefined;
  if (
    continuity && !explicitClientId && principal.tenantRoles.size > 1
  ) {
    throw new MCPAuthError(
      403,
      "Select an authorized tenant for continuity; no default tenant was assumed.",
    );
  }
  const requested =
    (continuity && !explicitClientId
      ? principal.tenantRoles.keys().next().value
      : undefined) ??
      fetchPacketId ??
      (explicitClientId ? explicitClientId : defaultClientIdForTool(toolName));

  if (
    !derivesCustodyScope && !personalCandidate && !resolvePersonal &&
    ![
      "personal_capability",
      "personal_result",
      "personal_workflow",
      "personal_commitment",
      "personal_companion",
      "personal_companion_connect",
    ].includes(toolName)
  ) {
    if (!principal.tenantRoles.has(requested)) {
      throw new MCPAuthError(
        403,
        `The authenticated identity is not authorized for tenant ${requested}.`,
      );
    }

    args.client_id = requested;
    if (fetchPacketId !== undefined) args.id = requested;
  }
  if (personalCandidate || resolvePersonal) {
    args.client_id = explicitClientId ?? null;
  }
  // Internal-only transport value. It is not part of any advertised schema
  // and is consumed only when calling JWT-protected Edge Functions.
  Object.defineProperty(args, "__access_token", {
    value: principal.accessToken,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return args;
}
