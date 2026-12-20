// NeuralSynch Foundation Segment 3: Persistent AI Memory & Conversation Continuity MCP Tools (v1.0)
// Tools: continuity_readiness, continuity_start_fresh, continuity_reconcile
// Commission: See2It 767952d2-97a7-4a73-8cf8-39a5f026abe5 (Antigravity)
// Reuses existing OAuth 2.1 user-token PostgREST RPC transport (zero service_role,
// zero paid inference, zero NUU, strict tenant isolation, activation safeguards).

import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";
import {
  buildContinuityRealtimePlan,
  type ContinuityReadinessPayload,
  projectContinuityReadinessToCompanion,
} from "./continuity-companion-adapter.ts";

export interface ContinuityLifecycleResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[a-f0-9]{64}$/i;
const PROJECT_KEY_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const SECRET_RE =
  /(sk-[a-z0-9_-]{16,}|Bearer\s+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)/i;

// Machine-checked 1-for-1 RPC parameter contracts (Pact-style CI guard closing PGRST202 drift).
export const CONTINUITY_LIFECYCLE_RPC_CONTRACTS = {
  ns_continuity_assess_readiness_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_destination_project_key",
    "p_check_custody_version_ids",
  ],
  ns_continuity_start_fresh_prepare_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_request_id",
    "p_transition_mode",
    "p_same_window",
    "p_include_cognitive_orientation",
    "p_preserve_missing_changes",
    "p_ttl_seconds",
    "p_owner_authorization_record_id",
  ],
  ns_continuity_start_fresh_recover_v1: [
    "p_client_id",
    "p_destination_conversation_key",
    "p_transition_id",
    "p_ticket_hash",
    "p_expected_state_version",
    "p_expected_state_sha256",
    "p_destination_device_hint",
  ],
  ns_continuity_reconcile_compaction_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_event_kind",
    "p_request_id",
    "p_claimed_pm_version",
    "p_claimed_state_sha256",
    "p_claimed_task_versions",
    "p_cited_record_ids",
    "p_custody_version_ids",
  ],
} as const;

export const CONTINUITY_LIFECYCLE_TOOL_NAMES = new Set([
  "continuity_readiness",
  "continuity_start_fresh",
  "continuity_reconcile",
]);

const str = (max = 160) => ({ type: "string", minLength: 1, maxLength: max });

export const CONTINUITY_LIFECYCLE_TOOLS_SCHEMA = [
  {
    name: "continuity_readiness",
    description:
      "Assess project-aware Start Fresh readiness and sufficiency against live Persistent AI Memory, all active See2It assignments, Governance obligations, custody original SHA-256 digests, uncheckpointed Cognitive AI records, and cross-host origins. Identifies ONLY missing consequential items so Start Fresh never performs redundant preservation. Read-only, zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["client_id", "conversation_key"],
      properties: {
        client_id: str(160),
        conversation_key: str(200),
        project_key: str(80),
        destination_project_key: str(80),
        check_custody_version_ids: {
          type: "array",
          maxItems: 20,
          items: str(64),
        },
      },
    },
  },
  {
    name: "continuity_start_fresh",
    description:
      "Prepare or recover an authenticated Start Fresh / cross-host / cross-device conversation transition. Prepare (action='prepare') enforces Governance & automatic-mode activation safeguards, commits ONLY missing structured changes with independent verify, builds a bounded Cognitive Orientation bundle (Resume Brief + Canons + See2It scope + ratified practices + verified Governance lessons + custody pointers; zero raw transcripts), and issues a single-use expiring SHA-256 ticket (model_recovery_verified=false). Recover (action='recover') binds the distinct destination conversation, verifies live state version/digest readback, marks model_recovery_verified=true, and returns the verified orientation bundle. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["action", "client_id", "conversation_key"],
      properties: {
        action: { type: "string", enum: ["prepare", "recover"] },
        client_id: str(160),
        conversation_key: str(200),
        project_key: str(80),
        request_id: str(64),
        transition_mode: { type: "string", enum: ["manual", "assisted", "automatic"] },
        same_window: { type: "boolean" },
        include_cognitive_orientation: { type: "boolean" },
        preserve_missing_changes: {
          type: "array",
          maxItems: 20,
          items: { type: "object" },
        },
        ttl_seconds: { type: "integer", minimum: 60, maximum: 1800 },
        owner_authorization_record_id: str(64),
        transition_id: str(64),
        ticket_hash: str(64),
        expected_state_version: { type: "integer", minimum: 0 },
        expected_state_sha256: str(64),
        destination_device_hint: str(120),
      },
    },
  },
  {
    name: "continuity_reconcile",
    description:
      "Compaction-aware Intelligent Context Renewal and interruption/restart/cross-device recovery. Reconciles post-compaction or post-restart host claims STRICTLY against authoritative DB originals (live Persistent AI Memory, See2It tasks, supersession/contradiction lineage, custody SHA-256 digests, open Governance obligations, and ratified practices) and returns ONLY exact missing or drifted authoritative items to restore. NEVER stores recursive host summaries or raw transcripts. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["client_id", "conversation_key", "event_kind", "request_id"],
      properties: {
        client_id: str(160),
        conversation_key: str(200),
        project_key: str(80),
        event_kind: {
          type: "string",
          enum: [
            "pre_compact",
            "post_compact",
            "interruption_recovery",
            "restart_recovery",
            "cross_device_resume",
          ],
        },
        request_id: str(64),
        claimed_pm_version: { type: "integer", minimum: 0 },
        claimed_state_sha256: str(64),
        claimed_task_versions: { type: "object" },
        cited_record_ids: {
          type: "array",
          maxItems: 30,
          items: str(64),
        },
        custody_version_ids: {
          type: "array",
          maxItems: 20,
          items: str(64),
        },
        hook_event: { type: "string", enum: ["PreCompact", "PostCompact", "SessionStart"] },
      },
    },
  },
] as const;

export function clampUtf8Bytes(input: string, maxBytes: number): string {
  const enc = new TextEncoder();
  const bytes = enc.encode(input);
  if (bytes.length <= maxBytes) return input;
  const suffix = "\n...[clamped]";
  const budget = Math.max(0, maxBytes - enc.encode(suffix).length);
  let end = budget;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return new TextDecoder().decode(bytes.subarray(0, end)) + suffix;
}

function assertNoSecrets(value: unknown, field: string): void {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? "");
  if (SECRET_RE.test(s)) {
    throw new Error(`${field} must not contain secrets, tokens, or private keys`);
  }
}

function assertUuidList(list: unknown, field: string): string[] {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error(`${field} must be an array of UUIDs`);
  return list.map((item) => {
    const v = String(item ?? "").trim();
    if (!UUID_RE.test(v)) throw new Error(`${field} contains invalid UUID: ${v}`);
    return v;
  });
}

async function rpcCall(
  rpcName: string,
  payload: Record<string, unknown>,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const apiKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const res = await fetchImpl(`${baseUrl}/rest/v1/rpc/${rpcName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": apiKey,
      "Authorization": `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`RPC ${rpcName} failed (${res.status}): ${text.slice(0, 400)}`);
  }
  return text ? JSON.parse(text) : {};
}

export async function callContinuityLifecycle(
  name: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<ContinuityLifecycleResult> {
  const accessToken = String(args.__access_token ?? "").trim();
  if (!accessToken) {
    throw new Error("Authenticated OAuth access token required");
  }
  const clientId = String(args.client_id ?? "").trim();
  const convKey = String(args.conversation_key ?? "").trim();
  if (!clientId) throw new Error("client_id is required");
  if (!convKey || convKey.length > 200) throw new Error("valid conversation_key is required");
  assertNoSecrets(convKey, "conversation_key");

  if (args.project_key !== undefined && args.project_key !== null) {
    const pk = String(args.project_key).trim();
    if (!PROJECT_KEY_RE.test(pk)) throw new Error("invalid project_key format");
  }

  if (name === "continuity_readiness") {
    const custodyIds = assertUuidList(args.check_custody_version_ids, "check_custody_version_ids");
    const data = await rpcCall(
      "ns_continuity_assess_readiness_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_project_key: args.project_key ? String(args.project_key).trim() : null,
        p_destination_project_key: args.destination_project_key
          ? String(args.destination_project_key).trim()
          : null,
        p_check_custody_version_ids: custodyIds,
      },
      accessToken,
      fetchImpl,
    );
    const companionProjection = projectContinuityReadinessToCompanion(
      data as unknown as ContinuityReadinessPayload,
    );
    return {
      content: [{
        type: "text",
        text: JSON.stringify({ ...data, companion_projection: companionProjection }, null, 2),
      }],
    };
  }

  if (name === "continuity_start_fresh") {
    const action = String(args.action ?? "").trim();
    if (action === "prepare") {
      const requestId = String(args.request_id ?? "").trim();
      if (!UUID_RE.test(requestId)) throw new Error("request_id UUID is required for prepare");
      const projectKey = String(args.project_key ?? "").trim();
      if (!PROJECT_KEY_RE.test(projectKey)) throw new Error("project_key is required for prepare");
      const mode = String(args.transition_mode ?? "assisted").trim();
      if (!["manual", "assisted", "automatic"].includes(mode)) {
        throw new Error("transition_mode must be manual, assisted, or automatic");
      }
      if (args.owner_authorization_record_id !== undefined && args.owner_authorization_record_id !== null) {
        if (!UUID_RE.test(String(args.owner_authorization_record_id).trim())) {
          throw new Error("owner_authorization_record_id must be a valid UUID");
        }
      }
      if (args.preserve_missing_changes !== undefined) {
        assertNoSecrets(args.preserve_missing_changes, "preserve_missing_changes");
      }
      const data = await rpcCall(
        "ns_continuity_start_fresh_prepare_v1",
        {
          p_client_id: clientId,
          p_conversation_key: convKey,
          p_project_key: projectKey,
          p_request_id: requestId,
          p_transition_mode: mode,
          p_same_window: args.same_window !== false,
          p_include_cognitive_orientation: args.include_cognitive_orientation !== false,
          p_preserve_missing_changes: Array.isArray(args.preserve_missing_changes)
            ? args.preserve_missing_changes
            : [],
          p_ttl_seconds: typeof args.ttl_seconds === "number" ? args.ttl_seconds : 900,
          p_owner_authorization_record_id: args.owner_authorization_record_id
            ? String(args.owner_authorization_record_id).trim()
            : null,
        },
        accessToken,
        fetchImpl,
      );
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            ...data,
            realtime_subscription: buildContinuityRealtimePlan(clientId, projectKey),
          }, null, 2),
        }],
      };
    }

    if (action === "recover") {
      const transitionId = String(args.transition_id ?? "").trim();
      const ticketHash = String(args.ticket_hash ?? "").trim();
      if (!UUID_RE.test(transitionId)) throw new Error("transition_id UUID is required for recover");
      if (!SHA256_RE.test(ticketHash)) throw new Error("ticket_hash (64-hex SHA-256) is required for recover");
      if (typeof args.expected_state_version !== "number" || args.expected_state_version < 0) {
        throw new Error("expected_state_version integer is required for recover");
      }
      if (args.expected_state_sha256 !== undefined && args.expected_state_sha256 !== null) {
        if (!SHA256_RE.test(String(args.expected_state_sha256).trim())) {
          throw new Error("expected_state_sha256 must be a valid 64-hex SHA-256");
        }
      }
      if (args.destination_device_hint !== undefined) {
        assertNoSecrets(args.destination_device_hint, "destination_device_hint");
      }
      const data = await rpcCall(
        "ns_continuity_start_fresh_recover_v1",
        {
          p_client_id: clientId,
          p_destination_conversation_key: convKey,
          p_transition_id: transitionId,
          p_ticket_hash: ticketHash,
          p_expected_state_version: args.expected_state_version,
          p_expected_state_sha256: args.expected_state_sha256
            ? String(args.expected_state_sha256).trim()
            : null,
          p_destination_device_hint: args.destination_device_hint
            ? String(args.destination_device_hint).trim()
            : null,
        },
        accessToken,
        fetchImpl,
      );
      return {
        content: [{
          type: "text",
          text: JSON.stringify(data, null, 2),
        }],
      };
    }

    throw new Error(`Unsupported continuity_start_fresh action: ${action}`);
  }

  if (name === "continuity_reconcile") {
    const requestId = String(args.request_id ?? "").trim();
    if (!UUID_RE.test(requestId)) throw new Error("request_id UUID is required");
    const eventKind = String(args.event_kind ?? "").trim();
    if (![
      "pre_compact",
      "post_compact",
      "interruption_recovery",
      "restart_recovery",
      "cross_device_resume",
    ].includes(eventKind)) {
      throw new Error(`Invalid event_kind: ${eventKind}`);
    }
    const citedIds = assertUuidList(args.cited_record_ids, "cited_record_ids");
    const custodyIds = assertUuidList(args.custody_version_ids, "custody_version_ids");
    if (args.claimed_state_sha256 !== undefined && args.claimed_state_sha256 !== null) {
      if (!SHA256_RE.test(String(args.claimed_state_sha256).trim())) {
        throw new Error("claimed_state_sha256 must be a valid 64-hex SHA-256");
      }
    }

    const data = await rpcCall(
      "ns_continuity_reconcile_compaction_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_project_key: args.project_key ? String(args.project_key).trim() : null,
        p_event_kind: eventKind,
        p_request_id: requestId,
        p_claimed_pm_version: typeof args.claimed_pm_version === "number"
          ? args.claimed_pm_version
          : null,
        p_claimed_state_sha256: args.claimed_state_sha256
          ? String(args.claimed_state_sha256).trim()
          : null,
        p_claimed_task_versions:
          args.claimed_task_versions && typeof args.claimed_task_versions === "object"
            ? args.claimed_task_versions
            : {},
        p_cited_record_ids: citedIds,
        p_custody_version_ids: custodyIds,
      },
      accessToken,
      fetchImpl,
    );

    if (args.hook_event) {
      const rest = (data.authoritative_restoration ?? {}) as Record<string, unknown>;
      const drifted = Array.isArray(data.drifted_fields) ? data.drifted_fields.join(", ") : "none";
      const hookLines = [
        `[NeuralSynch Continuity Reconcile: ${data.reconciliation_status} (${eventKind})]`,
        `Project: ${data.project_key} v${rest.live_version} (sha256: ${String(rest.live_state_sha256 ?? "").slice(0, 12)})`,
        `Drifted fields: ${drifted || "none"}`,
        String(rest.resume_brief_text ?? "").slice(0, 1800),
      ].join("\n");
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            ...data,
            hookSpecificOutput: {
              hookEventName: String(args.hook_event),
              additionalContext: clampUtf8Bytes(hookLines, 2400),
            },
          }, null, 2),
        }],
      };
    }

    return {
      content: [{
        type: "text",
        text: JSON.stringify(data, null, 2),
      }],
    };
  }

  throw new Error(`Unknown continuity lifecycle tool: ${name}`);
}
