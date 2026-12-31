// OAuth 2.1 resource-server authentication for the NeuralSynch MCP surface.
//
// The OAuth access token establishes an Auth user. Tenant authority comes
// only from public.ns_tenant_memberships rows visible to that user through
// RLS. A caller-supplied client_id remains accepted for wire compatibility,
// but it is never authority and is rejected when it is not a bound tenant.

import {
  authenticateAndValidateMcpRequest,
  MCPTokenValidationError,
} from "./mcp-token-validator.ts";

export interface MCPPrincipal {
  userId: string;
  sessionId: string;
  oauthClientId: string | null;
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
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const url = new URL(request.url);
  const expectedResourceUrl = Deno.env.get("MCP_RESOURCE_URL") ?? `${url.origin}/mcp`;
  try {
    const validated = await authenticateAndValidateMcpRequest({
      request,
      supabaseUrl: baseUrl,
      supabasePublishableKey: publishableKey,
      expectedResourceUrl,
      fetcher,
    });
    return {
      userId: validated.userId,
      sessionId: validated.sessionId,
      oauthClientId: validated.oauthClientId,
      email: validated.email,
      accessToken: validated.accessToken,
      tenantRoles: validated.tenantRoles,
    };
  } catch (err) {
    if (err instanceof MCPTokenValidationError) {
      throw new MCPAuthError(err.status, err.message);
    }
    throw err;
  }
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

// Tools whose backend RPCs enforce subscriber-scoped personal bank authorization
// (personal.<uuid_hex>) when the authenticated user has no organizational
// membership. Cross-tenant or organizational client_ids are still rejected 403.
const PERSONAL_BANK_ELIGIBLE_PREFIXES = [
  "continuity_",
  "governance_",
  "effectiveness_",
  "cie_",
  "cognitive_",
  "taskmaster_",
];
const PERSONAL_BANK_ELIGIBLE_TOOLS = new Set([
  "memory_search",
  "search",
  "get_record_by_id",
  "custody_list_versions",
]);

function isPersonalBankEligibleTool(toolName: string): boolean {
  return PERSONAL_BANK_ELIGIBLE_TOOLS.has(toolName) ||
    PERSONAL_BANK_ELIGIBLE_PREFIXES.some((p) => toolName.startsWith(p));
}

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
  const personalEligible = isPersonalBankEligibleTool(toolName);
  if (continuity && args.client_id !== undefined && !explicitClientId) {
    throw new MCPAuthError(403, "Invalid continuity tenant selection.");
  }
  const ownPersonalClientId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(principal.userId)
      ? `personal.${principal.userId.toLowerCase().replaceAll("-", "")}`
      : null;
  // Only a scope candidate, never an entitlement. SQL resolves the actual
  // subscriber row and enforces active session, OAuth client, and entitlement.
  const personalCandidate = personalEligible &&
    explicitClientId !== undefined &&
    ownPersonalClientId !== null &&
    explicitClientId === ownPersonalClientId;
  const resolvePersonal = personalEligible && !explicitClientId &&
    ownPersonalClientId !== null &&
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
      "keenprompt_suggest",
      "keenprompt_improve",
      "keenprompt_compose",
      "keenprompt_outcome",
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
    // Continuity preserves null when omitted so SQL can inspect personal_client;
    // all other personal-bank tools receive the exact caller-bound personal.<hex>.
    args.client_id = continuity ? (explicitClientId ?? null) : ownPersonalClientId;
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
