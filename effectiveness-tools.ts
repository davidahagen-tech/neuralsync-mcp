// NeuralSynch Foundation Segment 4: AI Effectiveness & Companion MCP Tools (v1.0)
// Tools: effectiveness_record, effectiveness_assess, effectiveness_status
// Commission: See2It b4d52cfa-6a80-4bfe-acec-5f56fe8a72c4 (Antigravity)
// Reuses existing OAuth 2.1 user-token PostgREST RPC transport (zero service_role,
// zero paid inference, zero NUU, strict tenant isolation, automatic recovery disabled).

import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";
import {
  buildEffectivenessRealtimePlan,
  type EffectivenessStatusPayload,
  EIGHT_FACTOR_KEYS,
  projectEffectivenessToCompanion,
} from "./effectiveness-companion-adapter.ts";

export interface EffectivenessToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_KEY_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const SECRET_RE =
  /(sk-[a-z0-9_-]{16,}|Bearer\s+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)/i;

// Machine-checked 1-for-1 RPC parameter contracts (Pact-style CI guard closing PGRST202 drift).
export const EFFECTIVENESS_RPC_CONTRACTS = {
  ns_effectiveness_record_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_observation_kind",
    "p_outcome",
    "p_request_id",
    "p_factor_key",
    "p_severity",
    "p_incident_key",
    "p_criterion_key",
    "p_criteria_total",
    "p_criteria_passed",
    "p_criteria_attributed",
    "p_context_risk_metrics",
    "p_transition_id",
    "p_evidence_record_id",
    "p_summary",
  ],
  ns_effectiveness_assess_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_request_id",
    "p_recovery_preference",
    "p_transition_id",
  ],
  ns_effectiveness_status_v1: [
    "p_client_id",
    "p_project_key",
    "p_conversation_key",
    "p_history_limit",
  ],
} as const;

export const EFFECTIVENESS_TOOL_NAMES = new Set([
  "effectiveness_record",
  "effectiveness_assess",
  "effectiveness_status",
]);

const str = (max = 160) => ({ type: "string", minLength: 1, maxLength: max });

export const EFFECTIVENESS_TOOLS_SCHEMA = [
  {
    name: "effectiveness_record",
    description:
      "Record a deduplicated, server-attributed AI Effectiveness observation for the authenticated conversation (Multi-IF review grade, subscriber correction, bounded context risk, compaction/limit event, post-recovery comparable check, or isolated infrastructure fault). Never stores raw transcripts or secrets; infrastructure faults are isolated from degradation penalties. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: [
        "client_id",
        "conversation_key",
        "project_key",
        "observation_kind",
        "outcome",
        "request_id",
      ],
      properties: {
        client_id: str(160),
        conversation_key: str(200),
        project_key: str(80),
        observation_kind: {
          type: "string",
          enum: [
            "verified_review",
            "subscriber_correction",
            "context_risk",
            "compaction_or_limit",
            "infrastructure_fault",
            "post_recovery_check",
            "ordinary_progress",
          ],
        },
        outcome: { type: "string", enum: ["passed", "failed", "observed"] },
        request_id: str(64),
        factor_key: { type: "string", enum: [...EIGHT_FACTOR_KEYS] },
        severity: { type: "string", enum: ["low", "moderate", "high"] },
        incident_key: str(128),
        criterion_key: str(128),
        criteria_total: { type: "integer", minimum: 1, maximum: 16 },
        criteria_passed: { type: "integer", minimum: 0, maximum: 16 },
        criteria_attributed: { type: "integer", minimum: 0, maximum: 16 },
        context_risk_metrics: { type: "object" },
        transition_id: str(64),
        evidence_record_id: str(64),
        summary: { type: "string", maxLength: 280 },
      },
    },
  },
  {
    name: "effectiveness_assess",
    description:
      "Compute and persist a live AI Effectiveness assessment over the full authenticated conversation using preponderance of credible evidence, Multi-IF single-vote grading, EWMA + River Page-Hinkley drift detection, all 8 diagnostic factors (5 observed performance + 3 isolated context risk), distinct 3 Companion gauges, Assisted default recovery recommendation (Automatic disabled), and post-recovery comparable-criterion verification. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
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
        request_id: str(64),
        recovery_preference: { type: "string", enum: ["Manual", "Assisted"] },
        transition_id: str(64),
      },
    },
  },
  {
    name: "effectiveness_status",
    description:
      "Read-only multi-AI AI Effectiveness & Cognition Companion dashboard status and real historical assessment timeline across ChatGPT, Codex, Claude (investigation-only), and Google Antigravity. Returns all 3 gauges, 8-factor diagnostic graph payload, persisted history, active/idle/stale host visibility with checkpoint-version lag, CIE-compatible qualified evidence, and supabase_realtime subscription plan. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["client_id"],
      properties: {
        client_id: str(160),
        project_key: str(80),
        conversation_key: str(200),
        history_limit: { type: "integer", minimum: 1, maximum: 60 },
      },
    },
  },
] as const;

function assertNoSecrets(value: unknown, field: string): void {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? "");
  if (SECRET_RE.test(s)) {
    throw new Error(`${field} must not contain secrets, tokens, or private keys`);
  }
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

export async function callEffectiveness(
  name: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<EffectivenessToolResult> {
  const accessToken = String(args.__access_token ?? "").trim();
  if (!accessToken) {
    throw new Error("Authenticated OAuth access token required");
  }
  const clientId = String(args.client_id ?? "").trim();
  if (!clientId) throw new Error("client_id is required");

  if (args.project_key !== undefined && args.project_key !== null) {
    const pk = String(args.project_key).trim();
    if (!PROJECT_KEY_RE.test(pk)) throw new Error("invalid project_key format");
  }

  if (name === "effectiveness_record") {
    const convKey = String(args.conversation_key ?? "").trim();
    const projectKey = String(args.project_key ?? "").trim();
    const requestId = String(args.request_id ?? "").trim();
    if (!convKey || convKey.length > 200) throw new Error("valid conversation_key is required");
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error("project_key is required");
    if (!UUID_RE.test(requestId)) throw new Error("request_id UUID is required");
    assertNoSecrets(convKey, "conversation_key");
    if (args.summary !== undefined) assertNoSecrets(args.summary, "summary");
    if (args.context_risk_metrics !== undefined) {
      assertNoSecrets(args.context_risk_metrics, "context_risk_metrics");
    }
    if (args.transition_id !== undefined && args.transition_id !== null && !UUID_RE.test(String(args.transition_id).trim())) {
      throw new Error("transition_id must be a valid UUID");
    }
    if (args.evidence_record_id !== undefined && args.evidence_record_id !== null && !UUID_RE.test(String(args.evidence_record_id).trim())) {
      throw new Error("evidence_record_id must be a valid UUID");
    }

    const data = await rpcCall(
      "ns_effectiveness_record_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_project_key: projectKey,
        p_observation_kind: String(args.observation_kind ?? "").trim(),
        p_outcome: String(args.outcome ?? "").trim(),
        p_request_id: requestId,
        p_factor_key: args.factor_key ? String(args.factor_key).trim() : null,
        p_severity: args.severity ? String(args.severity).trim() : "low",
        p_incident_key: args.incident_key ? String(args.incident_key).trim() : null,
        p_criterion_key: args.criterion_key ? String(args.criterion_key).trim() : null,
        p_criteria_total: typeof args.criteria_total === "number" ? args.criteria_total : null,
        p_criteria_passed: typeof args.criteria_passed === "number" ? args.criteria_passed : null,
        p_criteria_attributed: typeof args.criteria_attributed === "number" ? args.criteria_attributed : null,
        p_context_risk_metrics: args.context_risk_metrics && typeof args.context_risk_metrics === "object"
          ? args.context_risk_metrics
          : {},
        p_transition_id: args.transition_id ? String(args.transition_id).trim() : null,
        p_evidence_record_id: args.evidence_record_id ? String(args.evidence_record_id).trim() : null,
        p_summary: args.summary ? String(args.summary).trim() : "",
      },
      accessToken,
      fetchImpl,
    );
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }

  if (name === "effectiveness_assess") {
    const convKey = String(args.conversation_key ?? "").trim();
    if (!convKey || convKey.length > 200) throw new Error("valid conversation_key is required");
    assertNoSecrets(convKey, "conversation_key");
    if (args.request_id !== undefined && args.request_id !== null && !UUID_RE.test(String(args.request_id).trim())) {
      throw new Error("request_id must be a valid UUID");
    }
    if (args.transition_id !== undefined && args.transition_id !== null && !UUID_RE.test(String(args.transition_id).trim())) {
      throw new Error("transition_id must be a valid UUID");
    }
    const pref = args.recovery_preference === "Manual" ? "Manual" : "Assisted";
    const data = await rpcCall(
      "ns_effectiveness_assess_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_project_key: args.project_key ? String(args.project_key).trim() : null,
        p_request_id: args.request_id ? String(args.request_id).trim() : null,
        p_recovery_preference: pref,
        p_transition_id: args.transition_id ? String(args.transition_id).trim() : null,
      },
      accessToken,
      fetchImpl,
    );
    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          ...data,
          realtime_subscription: buildEffectivenessRealtimePlan(
            clientId,
            String(data.project_key ?? args.project_key ?? "persistent-memory"),
          ),
        }, null, 2),
      }],
    };
  }

  if (name === "effectiveness_status") {
    if (args.conversation_key !== undefined && args.conversation_key !== null) {
      assertNoSecrets(args.conversation_key, "conversation_key");
    }
    const data = await rpcCall(
      "ns_effectiveness_status_v1",
      {
        p_client_id: clientId,
        p_project_key: args.project_key ? String(args.project_key).trim() : null,
        p_conversation_key: args.conversation_key ? String(args.conversation_key).trim() : null,
        p_history_limit: typeof args.history_limit === "number" ? args.history_limit : 30,
      },
      accessToken,
      fetchImpl,
    );
    const companionProjection = projectEffectivenessToCompanion(
      data as unknown as EffectivenessStatusPayload,
    );
    return {
      content: [{
        type: "text",
        text: JSON.stringify({ ...data, companion_projection: companionProjection }, null, 2),
      }],
    };
  }

  throw new Error(`Unknown effectiveness tool: ${name}`);
}
