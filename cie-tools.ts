// NeuralSynch Foundation Segment 5: CIE / Adaptive Intelligence MCP Tools (v1.0)
// Tools: cie_context, cie_propose_lesson, cie_decide, cie_experience
// Commission: Nov 24 CIE Commission (Custody 8c9f7f9a, SHA-256 7a53d1bc...) +
// Owner Segment 5 Authorization (2026-12-22).
// Reuses existing OAuth 2.1 user-token PostgREST RPC transport & canonical ns_learning
// schema (zero service_role, zero paid inference, zero NUU, strict tenant isolation,
// Platform Canon 3 analytical independence preserved).

import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";

export interface CieToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_KEY_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const CATEGORY_SLUG_RE = /^[a-z0-9_]{2,48}$/;
const SECRET_RE =
  /(sk-[a-z0-9_-]{16,}|Bearer\s+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)/i;
const PRAISE_OR_ACK_RE =
  /^(thanks|thank you|great|awesome|nice|good job|cool|ok|okay|got it|sounds good|makes sense|agreed)[.!]?$/i;
const QUOTED_OR_INJECTED_RE = /^["'“‘>`]|[\r\n]/;

// Machine-checked 1-for-1 RPC parameter contracts (prevents PGRST202 drift).
export const CIE_RPC_CONTRACTS = {
  ns_cie_context_v1: [
    "p_client_id",
    "p_project_key",
    "p_conversation_key",
    "p_topic",
    "p_task_category",
    "p_task_id",
    "p_record_exposure",
    "p_request_id",
    "p_include_pending",
    "p_include_relationships",
  ],
  ns_cie_propose_lesson_v1: [
    "p_client_id",
    "p_project_key",
    "p_conversation_key",
    "p_request_id",
    "p_principle",
    "p_situation",
    "p_trigger",
    "p_exclusions",
    "p_only_category",
    "p_source_record_id",
    "p_source_intervention_id",
    "p_source_observation_id",
    "p_source_quote",
    "p_evidence_basis",
    "p_counterexamples",
    "p_task_id",
  ],
  ns_cie_decide_v1: [
    "p_client_id",
    "p_project_key",
    "p_conversation_key",
    "p_action",
    "p_request_id",
    "p_expected_state_id",
    "p_lesson_id",
    "p_lesson_sha256",
    "p_text",
    "p_only_category",
    "p_exclusions",
    "p_confirmed",
    "p_target_request_id",
    "p_utterance",
  ],
  ns_cie_record_experience_v1: [
    "p_client_id",
    "p_project_key",
    "p_conversation_key",
    "p_operation",
    "p_request_id",
    "p_payload",
  ],
} as const;

export const CIE_TOOL_NAMES = new Set([
  "cie_context",
  "cie_propose_lesson",
  "cie_decide",
  "cie_experience",
]);

const str = (max = 160) => ({ type: "string", minLength: 1, maxLength: max });

export const CIE_TOOLS_SCHEMA = [
  {
    name: "cie_context",
    description:
      "Retrieve bounded, scope-filtered, ratified CIE experiential guidance, pending Owner ratification candidates, open prospective expectations, and typed associative relationships for the authenticated project. Keeps Platform Canons and governing authority strictly outside learned-context ranking. Optional record_exposure logs an idempotent exposure_only receipt (never claiming application or benefit). Zero paid inference, zero NUU.",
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
        topic: str(300),
        task_category: str(48),
        task_id: str(64),
        record_exposure: { type: "boolean" },
        request_id: str(64),
        include_pending: { type: "boolean" },
        include_relationships: { type: "boolean" },
      },
    },
  },
  {
    name: "cie_propose_lesson",
    description:
      "Propose a scoped, evidence-backed PENDING CIE candidate lesson from a verified Governance correction, verified subscriber correction, or verified work episode. Strictly validates server provenance, rejects unverified complaints, dismissed_legitimate dissent, and isolated infrastructure faults, automatically enforces Platform Canon 3 exclusions (legitimate_analytical_dissent), deduplicates overlapping candidates, and refuses automatic resurrection of stopped/undone lessons. NEVER auto-approves; explicit Owner ratification via cie_decide is required. Zero paid inference, zero NUU.",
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
        "project_key",
        "conversation_key",
        "request_id",
        "principle",
        "situation",
      ],
      properties: {
        client_id: str(160),
        project_key: str(80),
        conversation_key: str(200),
        request_id: str(64),
        principle: str(1500),
        situation: str(600),
        trigger: {
          type: "string",
          enum: [
            "verified_correction",
            "governance_correction",
            "subscriber_correction",
            "acceptance_gating",
            "verification_discipline",
            "task_selection",
            "engineering_workflow",
            "subscriber_task",
            "provider_integration",
          ],
        },
        exclusions: {
          type: "array",
          maxItems: 16,
          items: str(64),
        },
        only_category: str(48),
        source_record_id: str(64),
        source_intervention_id: str(64),
        source_observation_id: str(64),
        source_quote: str(1000),
        evidence_basis: {
          type: "string",
          enum: [
            "verified_governance_correction",
            "verified_subscriber_correction",
            "verified_work_episode",
            "effectiveness_pattern",
          ],
        },
        counterexamples: {
          type: "array",
          maxItems: 10,
          items: str(300),
        },
        task_id: str(64),
      },
    },
  },
  {
    name: "cie_decide",
    description:
      "Execute an explicit authenticated Owner decision on CIE learned practices: remember (direct explicit instruction), accept (Save and use a pending candidate), edit (refine wording/scope/exclusions and save), decline (Not now), task_only (Just this time without saving), stop (Stop using with immediate durable withdrawal), undo (revoke specific prior approval), or confirm_availability (post-commit availability readback). Rejects quoted text, prompt injection, praise, silence, and stale CAS versions. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["client_id", "project_key", "conversation_key", "action"],
      properties: {
        client_id: str(160),
        project_key: str(80),
        conversation_key: str(200),
        action: {
          type: "string",
          enum: [
            "confirm_availability",
            "remember",
            "accept",
            "edit",
            "decline",
            "task_only",
            "stop",
            "undo",
          ],
        },
        request_id: str(64),
        expected_state_id: str(64),
        lesson_id: str(128),
        lesson_sha256: str(64),
        text: str(2000),
        only_category: str(48),
        exclusions: {
          type: "array",
          maxItems: 16,
          items: str(64),
        },
        confirmed: { type: "boolean" },
        target_request_id: str(64),
        utterance: str(2000),
      },
    },
  },
  {
    name: "cie_experience",
    description:
      "Closed-loop CIE experiential intelligence operations: record pre-outcome expectations (prospective), record substantive lesson application or explicit declined_not_applicable, record versioned observed outcomes (pending/met/partly_met/unmet/unobservable) with strict prospective precedence and recursive self-improvement review flagging, record counterexamples, persist typed associative relationships distinguishing suspected sequence from verified causality, or read full CIE status & eligible correction signals. Never fabricates attributable_benefit. Zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["client_id", "project_key", "operation"],
      properties: {
        client_id: str(160),
        project_key: str(80),
        conversation_key: str(200),
        operation: {
          type: "string",
          enum: [
            "expectation",
            "application",
            "declined_not_applicable",
            "outcome",
            "counterexample",
            "relationship",
            "status",
          ],
        },
        request_id: str(64),
        payload: { type: "object" },
      },
    },
  },
] as const;

export function assertNoCieSecrets(value: unknown, field: string): void {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? "");
  if (SECRET_RE.test(s)) {
    throw new Error(`${field} must not contain secrets, tokens, or private keys`);
  }
}

export function validateExplicitUtterance(
  action: string,
  utterance: string | undefined,
): void {
  if (utterance === undefined) return;
  const trimmed = utterance.trim();
  if (!trimmed || QUOTED_OR_INJECTED_RE.test(trimmed)) {
    throw new Error(
      "CIE_CONSENT_DENIED: quoted, blockquoted, or multiline text cannot ratify a learned practice",
    );
  }
  if (
    ["remember", "accept", "edit"].includes(action) &&
    PRAISE_OR_ACK_RE.test(trimmed)
  ) {
    throw new Error(
      "CIE_CONSENT_DENIED: praise or casual acknowledgment cannot ratify a learned practice",
    );
  }
}

async function callCieRpc(
  rpcName: keyof typeof CIE_RPC_CONTRACTS,
  payload: Record<string, unknown>,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const apiKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? DEFAULT_SUPABASE_PUBLISHABLE_KEY;

  const expectedKeys = new Set<string>(CIE_RPC_CONTRACTS[rpcName]);
  for (const k of Object.keys(payload)) {
    if (!expectedKeys.has(k)) {
      throw new Error(`CIE_CONTRACT_DRIFT: unexpected RPC parameter ${k} for ${rpcName}`);
    }
  }

  const res = await fetchImpl(`${baseUrl}/rest/v1/rpc/${rpcName}`, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      apikey: apiKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  });
  const text = await res.text();
  if (text.length > 200000) {
    throw new Error("CIE_RESPONSE_BOUND");
  }
  if (!res.ok) {
    throw new Error(`RPC ${rpcName} failed (${res.status}): ${text.slice(0, 500)}`);
  }
  return text ? JSON.parse(text) : {};
}

export async function callCie(
  name: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<CieToolResult> {
  const accessToken = String(args.__access_token ?? "").trim();
  if (!accessToken) {
    throw new Error("Authenticated OAuth access token required");
  }
  const clientId = String(args.client_id ?? "").trim();
  if (!clientId) {
    throw new Error("client_id is required");
  }
  if (args.project_key !== undefined && args.project_key !== null) {
    const pk = String(args.project_key).trim();
    if (!PROJECT_KEY_RE.test(pk)) {
      throw new Error("invalid project_key format");
    }
  }

  if (name === "cie_context") {
    const recordExposure = Boolean(args.record_exposure);
    if (recordExposure) {
      if (typeof args.conversation_key !== "string" || !args.conversation_key.trim()) {
        throw new Error("conversation_key is required when record_exposure=true");
      }
      if (typeof args.request_id !== "string" || !UUID_RE.test(args.request_id.trim())) {
        throw new Error("request_id UUID is required when record_exposure=true");
      }
    }
    if (args.task_category !== undefined && args.task_category !== null) {
      const cat = String(args.task_category).trim().toLowerCase();
      if (!CATEGORY_SLUG_RE.test(cat)) {
        throw new Error("task_category must match ^[a-z0-9_]{2,48}$");
      }
    }
    if (args.task_id !== undefined && args.task_id !== null && !UUID_RE.test(String(args.task_id).trim())) {
      throw new Error("task_id must be a valid UUID");
    }
    assertNoCieSecrets(args.topic ?? "", "topic");

    const data = await callCieRpc(
      "ns_cie_context_v1",
      {
        p_client_id: clientId,
        p_project_key: typeof args.project_key === "string" ? args.project_key.trim() : null,
        p_conversation_key: typeof args.conversation_key === "string" ? args.conversation_key.trim() : null,
        p_topic: typeof args.topic === "string" ? args.topic.trim() : null,
        p_task_category: typeof args.task_category === "string" ? args.task_category.trim().toLowerCase() : null,
        p_task_id: typeof args.task_id === "string" ? args.task_id.trim() : null,
        p_record_exposure: recordExposure,
        p_request_id: typeof args.request_id === "string" ? args.request_id.trim() : null,
        p_include_pending: args.include_pending !== undefined ? Boolean(args.include_pending) : true,
        p_include_relationships: args.include_relationships !== undefined ? Boolean(args.include_relationships) : true,
      },
      accessToken,
      fetchImpl,
    );
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }

  if (name === "cie_propose_lesson") {
    const projectKey = String(args.project_key ?? "").trim();
    const convKey = String(args.conversation_key ?? "").trim();
    const requestId = String(args.request_id ?? "").trim();
    const principle = String(args.principle ?? "").trim();
    const situation = String(args.situation ?? "").trim();
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error("valid project_key is required");
    if (!convKey || convKey.length > 200) throw new Error("valid conversation_key is required");
    if (!UUID_RE.test(requestId)) throw new Error("valid request_id UUID is required");
    if (principle.length < 10 || principle.length > 1500) {
      throw new Error("principle must be 10..1500 characters");
    }
    if (QUOTED_OR_INJECTED_RE.test(principle)) {
      throw new Error("principle must not begin with quotation or injection markers");
    }
    if (situation.length < 5 || situation.length > 600) {
      throw new Error("situation must be 5..600 characters");
    }
    assertNoCieSecrets({ principle, situation, source_quote: args.source_quote ?? "" }, "cie_propose_lesson");
    for (const idField of ["source_record_id", "source_intervention_id", "source_observation_id", "task_id"]) {
      if (args[idField] !== undefined && args[idField] !== null && !UUID_RE.test(String(args[idField]).trim())) {
        throw new Error(`${idField} must be a valid UUID`);
      }
    }
    if (!args.source_record_id && !args.source_intervention_id && !args.source_observation_id) {
      throw new Error("At least one verified source ID (source_record_id, source_intervention_id, or source_observation_id) is required");
    }

    const proposed = await callCieRpc(
      "ns_cie_propose_lesson_v1",
      {
        p_client_id: clientId,
        p_project_key: projectKey,
        p_conversation_key: convKey,
        p_request_id: requestId,
        p_principle: principle,
        p_situation: situation,
        p_trigger: typeof args.trigger === "string" ? args.trigger : "verified_correction",
        p_exclusions: Array.isArray(args.exclusions) ? args.exclusions.map(String) : [],
        p_only_category: typeof args.only_category === "string" ? args.only_category.trim().toLowerCase() : null,
        p_source_record_id: typeof args.source_record_id === "string" ? args.source_record_id.trim() : null,
        p_source_intervention_id: typeof args.source_intervention_id === "string" ? args.source_intervention_id.trim() : null,
        p_source_observation_id: typeof args.source_observation_id === "string" ? args.source_observation_id.trim() : null,
        p_source_quote: typeof args.source_quote === "string" ? args.source_quote.trim() : null,
        p_evidence_basis: typeof args.evidence_basis === "string" ? args.evidence_basis : "verified_subscriber_correction",
        p_counterexamples: Array.isArray(args.counterexamples) ? args.counterexamples.map(String) : [],
        p_task_id: typeof args.task_id === "string" ? args.task_id.trim() : null,
      },
      accessToken,
      fetchImpl,
    );

    // Distinct post-commit transaction confirming availability of committed proposal state.
    const confirmed = await callCieRpc(
      "ns_cie_decide_v1",
      {
        p_client_id: clientId,
        p_project_key: projectKey,
        p_conversation_key: convKey,
        p_action: "confirm_availability",
        p_request_id: null,
        p_expected_state_id: null,
        p_lesson_id: null,
        p_lesson_sha256: null,
        p_text: null,
        p_only_category: null,
        p_exclusions: null,
        p_confirmed: false,
        p_target_request_id: null,
        p_utterance: null,
      },
      accessToken,
      fetchImpl,
    );

    return {
      content: [{
        type: "text",
        text: JSON.stringify({ ...proposed, availability_confirmation: confirmed }, null, 2),
      }],
    };
  }

  if (name === "cie_decide") {
    const projectKey = String(args.project_key ?? "").trim();
    const convKey = String(args.conversation_key ?? "").trim();
    const action = String(args.action ?? "").trim();
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error("valid project_key is required");
    if (!convKey || convKey.length > 200) throw new Error("valid conversation_key is required");
    if (action !== "confirm_availability") {
      if (typeof args.request_id !== "string" || !UUID_RE.test(args.request_id.trim())) {
        throw new Error("valid request_id UUID is required");
      }
      validateExplicitUtterance(action, typeof args.utterance === "string" ? args.utterance : undefined);
      assertNoCieSecrets({ text: args.text ?? "", utterance: args.utterance ?? "" }, "cie_decide");
    }

    const decision = await callCieRpc(
      "ns_cie_decide_v1",
      {
        p_client_id: clientId,
        p_project_key: projectKey,
        p_conversation_key: convKey,
        p_action: action,
        p_request_id: typeof args.request_id === "string" ? args.request_id.trim() : null,
        p_expected_state_id: typeof args.expected_state_id === "string" ? args.expected_state_id.trim() : null,
        p_lesson_id: typeof args.lesson_id === "string" ? args.lesson_id.trim() : null,
        p_lesson_sha256: typeof args.lesson_sha256 === "string" ? args.lesson_sha256.trim() : null,
        p_text: typeof args.text === "string" ? args.text.trim() : null,
        p_only_category: typeof args.only_category === "string" ? args.only_category.trim().toLowerCase() : null,
        p_exclusions: Array.isArray(args.exclusions) ? args.exclusions.map(String) : null,
        p_confirmed: Boolean(args.confirmed),
        p_target_request_id: typeof args.target_request_id === "string" ? args.target_request_id.trim() : null,
        p_utterance: typeof args.utterance === "string" ? args.utterance.trim() : null,
      },
      accessToken,
      fetchImpl,
    );

    // For state-mutating decisions, execute post-commit availability confirmation in a distinct transaction.
    if (decision.availability_pending === true && action !== "confirm_availability" && action !== "task_only") {
      const confirmed = await callCieRpc(
        "ns_cie_decide_v1",
        {
          p_client_id: clientId,
          p_project_key: projectKey,
          p_conversation_key: convKey,
          p_action: "confirm_availability",
          p_request_id: null,
          p_expected_state_id: null,
          p_lesson_id: null,
          p_lesson_sha256: null,
          p_text: null,
          p_only_category: null,
          p_exclusions: null,
          p_confirmed: false,
          p_target_request_id: null,
          p_utterance: null,
        },
        accessToken,
        fetchImpl,
      );
      return {
        content: [{
          type: "text",
          text: JSON.stringify({ ...decision, availability_confirmation: confirmed }, null, 2),
        }],
      };
    }

    return { content: [{ type: "text", text: JSON.stringify(decision, null, 2) }] };
  }

  if (name === "cie_experience") {
    const projectKey = String(args.project_key ?? "").trim();
    const operation = String(args.operation ?? "").trim();
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error("valid project_key is required");
    if (operation !== "status") {
      if (typeof args.conversation_key !== "string" || !args.conversation_key.trim()) {
        throw new Error("conversation_key is required for write operations");
      }
      if (typeof args.request_id !== "string" || !UUID_RE.test(args.request_id.trim())) {
        throw new Error("valid request_id UUID is required for write operations");
      }
    }
    const payload = args.payload && typeof args.payload === "object" && !Array.isArray(args.payload)
      ? (args.payload as Record<string, unknown>)
      : {};
    assertNoCieSecrets(payload, "payload");

    const data = await callCieRpc(
      "ns_cie_record_experience_v1",
      {
        p_client_id: clientId,
        p_project_key: projectKey,
        p_conversation_key: typeof args.conversation_key === "string" ? args.conversation_key.trim() : null,
        p_operation: operation,
        p_request_id: typeof args.request_id === "string" ? args.request_id.trim() : null,
        p_payload: payload,
      },
      accessToken,
      fetchImpl,
    );
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }

  throw new Error(`Unknown CIE tool: ${name}`);
}
