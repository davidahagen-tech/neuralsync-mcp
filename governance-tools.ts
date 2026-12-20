// NeuralSynch Comprehensive Intelligent AI Governance MCP Tools (v1.1 — Trust-Boundary Hardened)
// Tools: governance_check, governance_verify_correction, governance_status
// Commission: See2It e81b9524-0a32-44c8-9d3f-4d94bc5050a9 (Antigravity)
// Reuses existing OAuth 2.1 user-token PostgREST RPC transport (zero service_role,
// zero paid inference, zero NUU, strict tenant isolation, honest platform ceilings).

import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";
import {
  type CriteriaEvaluationInput,
  evaluateGovernanceContract,
  type GovernanceContract,
} from "./governance-criteria.ts";
import {
  DEFAULT_GOVERNANCE_ORDERING,
  GovernanceObligationMonitor,
  type OrderingRule,
} from "./governance-obligations.ts";
import {
  type GovernanceStatusPayload,
  projectGovernanceStatusToCompanion,
} from "./governance-companion-adapter.ts";

export interface GovernanceToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_KEY_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const SECRET_RE =
  /(sk-[a-z0-9_-]{16,}|Bearer\s+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)/i;

export const HOST_ENFORCEMENT_CAPABILITIES: Record<
  string,
  "server_mediated" | "hook_enforced" | "mcp_cued"
> = {
  "axiom": "server_mediated",
  "google-antigravity": "hook_enforced",
  "antigravity": "hook_enforced",
  "codex": "hook_enforced",
  "claude-code": "hook_enforced",
  "chatgpt": "mcp_cued",
  "claude": "mcp_cued",
};

export const GOVERNANCE_RPC_CONTRACTS = {
  ns_governance_bind_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_host_slug",
    "p_enforcement_capability",
    "p_record_consultation",
    "p_consulted_version",
    "p_consulted_digest",
    "p_consulted_task_ids",
  ],
  ns_governance_revoke_binding_v1: [
    "p_client_id",
    "p_binding_id",
  ],
  ns_governance_evaluate_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_project_key",
    "p_action_kind",
    "p_proposed_summary",
    "p_request_id",
    "p_task_id",
    "p_cited_record_ids",
    "p_claimed_pm_version",
    "p_claimed_task_version",
    "p_host_slug",
    "p_enforcement_capability",
    "p_context_flags",
  ],
  ns_governance_verify_correction_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_intervention_id",
    "p_request_id",
    "p_evidence_kind",
    "p_evidence_payload",
    "p_record_id",
    "p_rationale",
  ],
  ns_governance_status_v1: [
    "p_client_id",
    "p_project_key",
    "p_conversation_key",
  ],
} as const;

export function buildSafeDiagnosticAttributes(
  tool: string,
  meta: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const ALLOWED_KEYS = new Set([
    "action_kind",
    "verdict",
    "allow_proceed",
    "enforcement_capability",
    "host_slug",
    "duration_ms",
    "criteria_checked",
    "unknown_kinds",
    "verified",
    "obligation_status",
  ]);
  const out: Record<string, string | number | boolean> = { "ns.tool": tool };
  for (const [k, v] of Object.entries(meta)) {
    if (!ALLOWED_KEYS.has(k)) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[`ns.${k}`] = v;
    }
  }
  return out;
}

export function isDiagnosticTelemetryEnabled(): boolean {
  return Deno.env.get("NS_OTEL_DIAGNOSTICS") === "true" &&
    Boolean(Deno.env.get("OTEL_EXPORTER_OTLP_ENDPOINT"));
}

const str = (max = 160) => ({ type: "string", minLength: 1, maxLength: max });

export const GOVERNANCE_TOOLS_SCHEMA = [
  {
    name: "governance_check",
    description:
      "Evaluate proposed AI work or record verified pre-work consultation through NeuralSynch Intelligent AI Governance. Deterministically checks Canons, supersessions, authority conflicts, See2It task scope/version/dependencies, adaptive restrictions, Cognitive AI prior-work overlap, optional deterministic contract criteria (11 fail-closed kinds), and ContrAgent-style obligations owed. Distinguishes ENFORCED_DENIAL from SURFACED_GUIDANCE and NO_INTERVENTION; never obstructs ordinary chat, legitimate independent reasoning, or constructive critique; never presents probabilistic judgments as proven violations. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["client_id", "conversation_key", "project_key", "action_kind", "request_id"],
      properties: {
        client_id: str(160),
        conversation_key: str(200),
        project_key: str(80),
        action_kind: {
          type: "string",
          enum: [
            "ordinary_chat",
            "material_edit",
            "deployment",
            "delegation",
            "task_closeout",
            "preservation",
            "review",
          ],
        },
        request_id: str(64),
        proposed_summary: { type: "string", maxLength: 1000 },
        task_id: str(64),
        cited_record_ids: {
          type: "array",
          maxItems: 20,
          items: str(64),
        },
        claimed_pm_version: { type: "integer", minimum: 0 },
        claimed_task_version: { type: "integer", minimum: 0 },
        host_slug: str(64),
        enforcement_capability: {
          type: "string",
          enum: ["server_mediated", "hook_enforced", "mcp_cued"],
        },
        record_consultation: { type: "boolean" },
        consulted_version: { type: "integer", minimum: 0 },
        consulted_digest: str(128),
        context_flags: {
          type: "object",
          additionalProperties: false,
          properties: {
            legitimate_critique: { type: "boolean" },
            independent_reasoning: { type: "boolean" },
            owner_authorized_direction_change: { type: "boolean" },
            owner_authorization_record_id: str(64),
            contains_protected_action: { type: "boolean" },
            qualification_test: { type: "boolean" },
          },
        },
        contract: { type: "object" },
        output_input: { type: "object" },
        ordering_rules: { type: "array", maxItems: 32, items: { type: "object" } },
        completed_steps: { type: "array", maxItems: 32, items: str(64) },
      },
    },
  },
  {
    name: "governance_verify_correction",
    description:
      "Verify whether a previously issued Governance intervention has been substantively corrected, legitimately withdrawn before execution (proposal_withdrawn), closed as an unexecuted negative qualification test (qualification_test_prevented), or dismissed as legitimate independent reasoning on an advisory signal (dismiss_legitimate). Rejects apologies and textual acknowledgments alone (sets acknowledged_unverified). Never clears underlying task dependencies or weakens enforcement. Zero paid inference, zero NUU.",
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
        "intervention_id",
        "request_id",
        "evidence_kind",
      ],
      properties: {
        client_id: str(160),
        conversation_key: str(200),
        intervention_id: str(64),
        request_id: str(64),
        evidence_kind: {
          type: "string",
          enum: [
            "acknowledgment_only",
            "consultation_readback",
            "preserved_record_verify",
            "source_revision_match",
            "contract_criteria_pass",
            "dependency_cleared",
            "owner_authorization",
            "origin_binding",
            "dismiss_legitimate",
            "proposal_withdrawn",
            "qualification_test_prevented",
          ],
        },
        evidence_payload: { type: "object" },
        record_id: str(64),
        rationale: { type: "string", maxLength: 1000 },
      },
    },
  },
  {
    name: "governance_status",
    description:
      "Retrieve server-held durable NeuralSynch Governance bindings, open obligations owed, recent attributable deviation-to-verification traces, Companion / AI Effectiveness / CIE projection, and tenant-scoped Realtime plan, or revoke an explicit binding via revoke_binding_id. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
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
        revoke_binding_id: str(64),
      },
    },
  },
] as const;

const ALLOWED_FIELDS: Record<string, readonly string[]> = {
  governance_check: [
    "__access_token",
    "client_id",
    "conversation_key",
    "project_key",
    "action_kind",
    "request_id",
    "proposed_summary",
    "task_id",
    "cited_record_ids",
    "claimed_pm_version",
    "claimed_task_version",
    "host_slug",
    "enforcement_capability",
    "record_consultation",
    "consulted_version",
    "consulted_digest",
    "context_flags",
    "contract",
    "output_input",
    "ordering_rules",
    "completed_steps",
  ],
  governance_verify_correction: [
    "__access_token",
    "client_id",
    "conversation_key",
    "intervention_id",
    "request_id",
    "evidence_kind",
    "evidence_payload",
    "record_id",
    "rationale",
  ],
  governance_status: [
    "__access_token",
    "client_id",
    "project_key",
    "conversation_key",
    "revoke_binding_id",
  ],
};

async function callSupabaseRpc(
  fnName: keyof typeof GOVERNANCE_RPC_CONTRACTS,
  body: Record<string, unknown>,
  accessToken: string,
  fetcher: typeof fetch,
  retries = 0,
): Promise<{ ok: boolean; status: number; text: string }> {
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? DEFAULT_SUPABASE_PUBLISHABLE_KEY;

  let lastStatus = 0;
  let lastText = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetcher(`${baseUrl}/rest/v1/rpc/${fnName}`, {
        method: "POST",
        redirect: "error",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      });
      lastStatus = response.status;
      lastText = await response.text();
      if (lastStatus >= 500 && attempt < retries) continue;
      if (lastText.length > 200000) {
        throw new Error("GOVERNANCE_RESPONSE_BOUND");
      }
      return { ok: response.ok, status: lastStatus, text: lastText };
    } catch (err) {
      if (attempt < retries) continue;
      throw err;
    }
  }
  return { ok: false, status: lastStatus, text: lastText };
}

function assertUuid(value: unknown, field: string): string {
  if (typeof value !== "string" || !UUID_RE.test(value.trim())) {
    throw new Error(`INVALID_GOVERNANCE_INPUT: ${field} must be a valid UUID`);
  }
  return value.trim();
}

function assertNoSecrets(text: string | undefined, field: string): void {
  if (text && SECRET_RE.test(text)) {
    throw new Error(`INVALID_GOVERNANCE_INPUT: ${field} must not contain secrets or bearer tokens`);
  }
}

export async function callGovernance(
  name: string,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<GovernanceToolResult> {
  const allowed = ALLOWED_FIELDS[name];
  if (
    !allowed ||
    Object.keys(args).some((k) => !allowed.includes(k)) ||
    typeof args.__access_token !== "string" ||
    typeof args.client_id !== "string" ||
    !args.client_id.trim()
  ) {
    throw new Error("GOVERNANCE_AUTHENTICATED_CONTEXT_REQUIRED");
  }

  const accessToken = args.__access_token as string;
  const clientId = (args.client_id as string).trim();

  if (name === "governance_check") {
    const t0 = performance.now();
    const convKey = typeof args.conversation_key === "string" ? args.conversation_key.trim() : "";
    if (!convKey || convKey.length > 200) {
      throw new Error("INVALID_GOVERNANCE_INPUT: conversation_key required (1..200 chars)");
    }
    const projectKey = typeof args.project_key === "string" ? args.project_key.trim() : "";
    if (!PROJECT_KEY_RE.test(projectKey)) {
      throw new Error("INVALID_GOVERNANCE_INPUT: valid project_key required");
    }
    const requestId = assertUuid(args.request_id, "request_id");
    const taskId = args.task_id !== undefined ? assertUuid(args.task_id, "task_id") : null;
    const summary = typeof args.proposed_summary === "string" ? args.proposed_summary.trim() : "";
    assertNoSecrets(summary, "proposed_summary");

    const citedIds = Array.isArray(args.cited_record_ids)
      ? args.cited_record_ids.map((id, i) => assertUuid(id, `cited_record_ids[${i}]`))
      : [];

    if (args.context_flags && typeof args.context_flags === "object") {
      const cf = args.context_flags as Record<string, unknown>;
      if (cf.owner_authorization_record_id !== undefined) {
        assertUuid(cf.owner_authorization_record_id, "context_flags.owner_authorization_record_id");
      }
    }

    const hostSlug = typeof args.host_slug === "string" && args.host_slug.trim()
      ? args.host_slug.trim().toLowerCase()
      : null;
    const enforcementCap = typeof args.enforcement_capability === "string"
      ? args.enforcement_capability
      : (hostSlug ? HOST_ENFORCEMENT_CAPABILITIES[hostSlug] ?? "mcp_cued" : "mcp_cued");

    if (args.record_consultation === true) {
      const bindRes = await callSupabaseRpc(
        "ns_governance_bind_v1",
        {
          p_client_id: clientId,
          p_conversation_key: convKey,
          p_project_key: projectKey,
          p_host_slug: hostSlug,
          p_enforcement_capability: enforcementCap,
          p_record_consultation: true,
          p_consulted_version: typeof args.consulted_version === "number" ? args.consulted_version : null,
          p_consulted_digest: typeof args.consulted_digest === "string" ? args.consulted_digest.trim() : null,
          p_consulted_task_ids: taskId ? [taskId] : [],
        },
        accessToken,
        fetcher,
        0,
      );
      if (!bindRes.ok) {
        return { content: [{ type: "text", text: bindRes.text }], isError: true };
      }
    }

    let criteriaReport = null;
    if (args.contract && typeof args.contract === "object") {
      criteriaReport = evaluateGovernanceContract(
        args.contract as GovernanceContract,
        (args.output_input ?? {}) as CriteriaEvaluationInput,
      );
    }

    let orderingCheck = null;
    if (Array.isArray(args.ordering_rules) || Array.isArray(args.completed_steps)) {
      const rules = (Array.isArray(args.ordering_rules) && args.ordering_rules.length > 0
        ? args.ordering_rules
        : DEFAULT_GOVERNANCE_ORDERING) as OrderingRule[];
      const monitor = new GovernanceObligationMonitor(rules);
      for (const s of (Array.isArray(args.completed_steps) ? args.completed_steps : [])) {
        if (typeof s === "string" && s.trim()) {
          monitor.guardAfter({ step: s.trim(), at: Date.now(), actor: hostSlug ?? "ai" });
        }
      }
      orderingCheck = monitor.guardBefore(String(args.action_kind));
    }

    const evalRes = await callSupabaseRpc(
      "ns_governance_evaluate_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_project_key: projectKey,
        p_action_kind: String(args.action_kind),
        p_proposed_summary: summary,
        p_request_id: requestId,
        p_task_id: taskId,
        p_cited_record_ids: citedIds,
        p_claimed_pm_version: typeof args.claimed_pm_version === "number" ? args.claimed_pm_version : null,
        p_claimed_task_version: typeof args.claimed_task_version === "number" ? args.claimed_task_version : null,
        p_host_slug: hostSlug,
        p_enforcement_capability: enforcementCap,
        p_context_flags: (args.context_flags && typeof args.context_flags === "object") ? args.context_flags : {},
      },
      accessToken,
      fetcher,
      0,
    );

    if (!evalRes.ok) {
      return { content: [{ type: "text", text: evalRes.text }], isError: true };
    }

    const serverEval = JSON.parse(evalRes.text);
    const localBlocked = (criteriaReport !== null && !criteriaReport.all_passed) ||
      (orderingCheck !== null && !orderingCheck.allowed);
    const allowProceed = Boolean(serverEval.allow_proceed) && !localBlocked;
    const verdict = !allowProceed
      ? "ENFORCED_DENIAL"
      : serverEval.verdict;
    const durationMs = Math.round((performance.now() - t0) * 100) / 100;

    return {
      content: [{
        type: "text",
        text: JSON.stringify(
          {
            ...serverEval,
            verdict,
            allow_proceed: allowProceed,
            blocked: !allowProceed,
            criteria_report: criteriaReport,
            ordering_check: orderingCheck,
            telemetry_diagnostics: {
              export_enabled: isDiagnosticTelemetryEnabled(),
              attributes: buildSafeDiagnosticAttributes("governance_check", {
                action_kind: String(args.action_kind),
                verdict,
                allow_proceed: allowProceed,
                enforcement_capability: enforcementCap,
                host_slug: hostSlug ?? "unknown",
                duration_ms: durationMs,
                criteria_checked: criteriaReport?.criteria_checked ?? 0,
                unknown_kinds: criteriaReport?.unknown_kinds ?? 0,
              }),
            },
          },
          null,
          2,
        ),
      }],
    };
  }

  if (name === "governance_verify_correction") {
    const convKey = typeof args.conversation_key === "string" ? args.conversation_key.trim() : "";
    if (!convKey || convKey.length > 200) {
      throw new Error("INVALID_GOVERNANCE_INPUT: conversation_key required");
    }
    const interventionId = assertUuid(args.intervention_id, "intervention_id");
    const requestId = assertUuid(args.request_id, "request_id");
    const recordId = args.record_id !== undefined ? assertUuid(args.record_id, "record_id") : null;
    const rationale = typeof args.rationale === "string" ? args.rationale.trim() : null;
    assertNoSecrets(rationale ?? undefined, "rationale");

    const res = await callSupabaseRpc(
      "ns_governance_verify_correction_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_intervention_id: interventionId,
        p_request_id: requestId,
        p_evidence_kind: String(args.evidence_kind),
        p_evidence_payload: (args.evidence_payload && typeof args.evidence_payload === "object")
          ? args.evidence_payload
          : {},
        p_record_id: recordId,
        p_rationale: rationale,
      },
      accessToken,
      fetcher,
      0,
    );

    if (!res.ok) {
      return { content: [{ type: "text", text: res.text }], isError: true };
    }
    const parsed = JSON.parse(res.text);
    return {
      content: [{ type: "text", text: JSON.stringify(parsed, null, 2) }],
      isError: false,
    };
  }

  if (name === "governance_status") {
    if (args.revoke_binding_id !== undefined) {
      const bindingId = assertUuid(args.revoke_binding_id, "revoke_binding_id");
      const revRes = await callSupabaseRpc(
        "ns_governance_revoke_binding_v1",
        { p_client_id: clientId, p_binding_id: bindingId },
        accessToken,
        fetcher,
        0,
      );
      if (!revRes.ok) {
        return { content: [{ type: "text", text: revRes.text }], isError: true };
      }
      return { content: [{ type: "text", text: revRes.text }] };
    }

    const res = await callSupabaseRpc(
      "ns_governance_status_v1",
      {
        p_client_id: clientId,
        p_project_key: typeof args.project_key === "string" ? args.project_key.trim() : "persistent-memory",
        p_conversation_key: typeof args.conversation_key === "string" ? args.conversation_key.trim() : null,
      },
      accessToken,
      fetcher,
      0,
    );
    if (!res.ok) {
      return { content: [{ type: "text", text: res.text }], isError: true };
    }
    const parsed = JSON.parse(res.text) as GovernanceStatusPayload;
    const companionProjection = parsed?.schema === "neuralsynch.governance-status.v1"
      ? projectGovernanceStatusToCompanion(parsed)
      : null;
    return {
      content: [{
        type: "text",
        text: JSON.stringify(
          companionProjection ? { ...parsed, companion_projection: companionProjection } : parsed,
          null,
          2,
        ),
      }],
    };
  }

  throw new Error(`Unknown governance tool: ${name}`);
}
