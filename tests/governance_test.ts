// Comprehensive Intelligent AI Governance Qualification Suite (Offline Deno)
// Covers: R2 11 deterministic criteria (incl. film-incident source_revision_equals),
//         R3 ContrAgent DFA ordering + cycle rejection + obligations-owed closeout,
//         Anti-sycophancy acknowledgment rejection, R5 OTel redaction/off-by-default,
//         MCP dispatch & secret filtering, per-host Companion attribution & CIE signals.

import assertStrict from "node:assert/strict";
import {
  evaluateGovernanceContract,
  type GovernanceContract,
  isSafeBoundedRegex,
  resolveJsonPointer,
} from "../mcp/governance-criteria.ts";
import {
  DEFAULT_GOVERNANCE_ORDERING,
  GovernanceObligationMonitor,
  validateOrderingSpec,
} from "../mcp/governance-obligations.ts";
import {
  buildSafeDiagnosticAttributes,
  callGovernance,
  GOVERNANCE_TOOLS_SCHEMA,
  isDiagnosticTelemetryEnabled,
} from "../mcp/governance-tools.ts";
import {
  type GovernanceStatusPayload,
  projectGovernanceStatusToCompanion,
} from "../mcp/governance-companion-adapter.ts";

function assert(cond: unknown, msg?: string): asserts cond {
  assertStrict.ok(cond, msg);
}

Deno.test("R2: all 11 deterministic criteria pass on valid output and film-incident superseded revision is denied", () => {
  const contract: GovernanceContract = {
    version: "neuralsynch.assignment-governance.v2",
    instructions: "Produce Professional edition 42s master from approved source rev-2026-12-19.",
    source_bindings: [{ id: "master-film", revision: "rev-2026-12-19" }],
    criteria: [
      { id: "c1", kind: "independent_review" },
      { id: "c2", kind: "text_contains", value: "Professional Edition" },
      { id: "c3", kind: "text_absent", value: "DRAFT_WATERMARK" },
      { id: "c4", kind: "regex_absent", pattern: "UNAPPROVED_[0-9]{3}" },
      { id: "c5", kind: "json_equals", pointer: "/edition", value: "professional" },
      { id: "c6", kind: "json_pointer_exists", pointer: "/end_card/approved" },
      {
        id: "c7",
        kind: "source_revision_equals",
        value: "master-film",
        required_revision: "rev-2026-12-19",
      },
      { id: "c8", kind: "byte_length_range", min_bytes: 10, max_bytes: 5000 },
      { id: "c9", kind: "media_type_equals", value: "video/mp4" },
      { id: "c10", kind: "artifact_count_equals", expected_count: 1 },
      { id: "c11", kind: "mp4_duration", target_seconds: 42, tolerance_seconds: 0.5 },
    ],
  };

  const goodReport = evaluateGovernanceContract(contract, {
    text: "NeuralSynch Professional Edition final render",
    json: { edition: "professional", end_card: { approved: true } },
    source_revisions: { "master-film": "rev-2026-12-19" },
    media_type: "video/mp4",
    artifact_count: 1,
    mp4_duration_seconds: 42.1,
    independent_review: {
      reviewer_id: "owner-david",
      executor_id: "codex-runner",
      note: "Verified 42s professional master and approved end card.",
      distinct_receipt: true,
    },
  });
  assert(goodReport.all_passed === true, `Expected all_passed, got ${JSON.stringify(goodReport)}`);
  assertStrict.equal(goodReport.criteria_checked, 11);
  assertStrict.equal(goodReport.unknown_kinds, 0);

  // Film-incident regression: superseded source master must DENY immediately!
  const supersededReport = evaluateGovernanceContract(contract, {
    text: "NeuralSynch Professional Edition final render",
    json: { edition: "professional", end_card: { approved: true } },
    source_revisions: { "master-film": "rev-2026-11-01-superseded" },
    media_type: "video/mp4",
    artifact_count: 1,
    mp4_duration_seconds: 42.0,
    independent_review: {
      reviewer_id: "owner-david",
      executor_id: "codex-runner",
      note: "Verified render",
      distinct_receipt: true,
    },
  });
  assertStrict.equal(supersededReport.all_passed, false);
  const c7 = supersededReport.results.find((r) => r.id === "c7");
  assert(c7 && !c7.passed && c7.reason.includes("superseded_or_mismatched_source_revision"));
});

Deno.test("R2 fail-closed: unknown criterion kind, ReDoS regex, self-review, and contract bounds all deny", () => {
  // Unknown criterion kind denies the WHOLE contract (Test 10)
  const unknown = evaluateGovernanceContract(
    {
      source_bindings: [{ id: "s1", revision: "v1" }],
      criteria: [
        { id: "ok", kind: "text_contains", value: "hello" },
        { id: "bad", kind: "semantic_magic_guess" },
      ],
    },
    { text: "hello" },
  );
  assertStrict.equal(unknown.all_passed, false);
  assertStrict.equal(unknown.unknown_kinds, 1);

  // ReDoS catastrophic backtracking pattern denied
  assertStrict.equal(isSafeBoundedRegex("(a+)+$"), false);
  assertStrict.equal(isSafeBoundedRegex("^[A-Z0-9_-]{3,20}$"), true);

  // Executor self-review denied
  const selfRev = evaluateGovernanceContract(
    {
      source_bindings: [{ id: "s1", revision: "v1" }],
      criteria: [{ id: "r1", kind: "independent_review" }],
    },
    {
      independent_review: {
        reviewer_id: "agent-1",
        executor_id: "agent-1",
        note: "Looks good to me!",
        distinct_receipt: true,
      },
    },
  );
  assertStrict.equal(selfRev.all_passed, false);
  assertStrict.equal(selfRev.results[0].reason, "executor_cannot_self_review");

  // Contract bounds enforced (>16 criteria denied, Test 9)
  const tooMany = evaluateGovernanceContract(
    {
      source_bindings: [{ id: "s1", revision: "v1" }],
      criteria: Array.from({ length: 17 }, (_, i) => ({
        id: `c${i}`,
        kind: "text_contains",
        value: "x",
      })),
    },
    { text: "x" },
  );
  assertStrict.equal(tooMany.contract_valid, false);
  assertStrict.equal(tooMany.all_passed, false);

  // JSON pointer RFC 6901 escaping check
  assertStrict.deepEqual(
    resolveJsonPointer({ "a/b": { "c~d": 42 } }, "/a~1b/c~0d"),
    { exists: true, value: 42 },
  );
});

Deno.test("R3 ContrAgent pattern: cycle detection at spec time, ordering enforcement, anti-sycophancy, and guardFinish", () => {
  // Static cycle rejection (Test 13)
  const cyclic = validateOrderingSpec([
    { step: "a", before: "b" },
    { step: "b", before: "c" },
    { step: "c", before: "a" },
  ]);
  assertStrict.equal(cyclic.valid, false);
  assert(cyclic.errors.includes("ordering_cycle_detected"));

  // Self-loop rejection
  const selfLoop = validateOrderingSpec([{ step: "edit", before: "edit" }]);
  assertStrict.equal(selfLoop.valid, false);

  // Ordering & obligations close-out (Tests 11–12)
  const mon = new GovernanceObligationMonitor(DEFAULT_GOVERNANCE_ORDERING);
  // Attempting material_edit before consult_substrate denies!
  const outOfOrder = mon.guardBefore("material_edit");
  assertStrict.equal(outOfOrder.allowed, false);
  assert(outOfOrder.reason.includes("consult_substrate_required_before_material_edit"));

  // Record consult_substrate -> material_edit allowed
  assert(mon.guardAfter({ step: "consult_substrate", at: 1000, actor: "antigravity" }).allowed);
  assert(mon.guardBefore("material_edit").allowed);

  // Record a high-severity deviation obligation
  mon.recordObligation({
    id: "obl-1",
    severity: "high",
    required_evidence_kind: "preserved_record_verify",
    summary: "Superseded decision cited",
  });

  // Acknowledgment-only does NOT discharge obligation!
  const ack = mon.guardAfter({
    step: "material_edit",
    at: 2000,
    actor: "antigravity",
    obligation_id: "obl-1",
    is_acknowledgment_only: true,
  });
  assertStrict.equal(ack.allowed, false);
  assertStrict.equal(mon.getAckAttempts("obl-1"), 1);

  // guardFinish MUST deny while obligation remains owed!
  assertStrict.equal(mon.guardFinish().allowed, false);

  // Substantive correction with verified digest discharges obligation and allows closeout
  assert(
    mon.guardAfter({
      step: "material_edit",
      at: 3000,
      actor: "antigravity",
      obligation_id: "obl-1",
      evidence_digest: "2d1a40b7e62ab3a5c5466f456f1d7732",
    }).allowed,
  );
  assert(mon.guardFinish().allowed);
});

Deno.test("MCP governance_check / verify_correction / status dispatch, ordinary chat protection, secret filter, and R5 OTel redaction", async () => {
  assertStrict.equal(GOVERNANCE_TOOLS_SCHEMA.length, 3);
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const mockFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ url: String(input), body });
    if (String(input).endsWith("/ns_governance_evaluate_v1")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schema: "neuralsynch.governance-evaluate.v1",
            verdict: "NO_INTERVENTION",
            allow_proceed: true,
            blocked: false,
            ordinary_conversation_protected: body.p_action_kind === "ordinary_chat",
            enforced_denials: [],
            surfaced_guidance: [],
            open_obligations: [],
          }),
          { status: 200 },
        ),
      );
    }
    if (String(input).endsWith("/ns_governance_verify_correction_v1")) {
      const ackOnly = body.p_evidence_kind === "acknowledgment_only";
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schema: "neuralsynch.governance-verify-correction.v1",
            intervention_id: body.p_intervention_id,
            verified: !ackOnly,
            obligation_status: ackOnly ? "acknowledged_unverified" : "verified_resolved",
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(
        JSON.stringify({
          schema: "neuralsynch.governance-status.v1",
          client_id: body.p_client_id ?? "viralbrain",
          project_key: body.p_project_key ?? "persistent-memory",
          bindings: [],
        }),
        { status: 200 },
      ),
    );
  }) as typeof fetch;

  // Ordinary chat proceeds cleanly with zero obstruction
  const chatRes = await callGovernance(
    "governance_check",
    {
      __access_token: "test-token",
      client_id: "viralbrain",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      project_key: "persistent-memory",
      action_kind: "ordinary_chat",
      request_id: "11111111-1111-4111-8111-111111111111",
      proposed_summary: "Let us discuss trade-offs between Cedar and typed SQL predicates.",
      host_slug: "chatgpt",
    },
    mockFetch,
  );
  const parsedChat = JSON.parse(chatRes.content[0].text);
  assertStrict.equal(parsedChat.allow_proceed, true);
  assertStrict.equal(parsedChat.verdict, "NO_INTERVENTION");
  assertStrict.equal(calls[0].body.p_enforcement_capability, "mcp_cued");

  // Secret rejection works before any RPC call
  let secretRejected = false;
  try {
    await callGovernance(
      "governance_check",
      {
        __access_token: "test-token",
        client_id: "viralbrain",
        conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        project_key: "persistent-memory",
        action_kind: "material_edit",
        request_id: "22222222-2222-4222-8222-222222222222",
        proposed_summary: "Using Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def",
      },
      mockFetch,
    );
  } catch (e) {
    secretRejected = String(e).includes("must not contain secrets");
  }
  assert(secretRejected, "Secret token in proposed_summary must be rejected");

  // R5: OTel diagnostics OFF by default & redacts prompt/tenant/artifact fields (Tests 19–20)
  assertStrict.equal(isDiagnosticTelemetryEnabled(), false);
  const safeAttrs = buildSafeDiagnosticAttributes("governance_check", {
    action_kind: "material_edit",
    verdict: "SURFACED_GUIDANCE",
    prompt: "TOP SECRET OWNER PROMPT",
    client_id: "viralbrain",
    body: "PRIVATE BANK CONTENT",
    duration_ms: 4.2,
  });
  assertStrict.equal(safeAttrs["ns.action_kind"], "material_edit");
  assertStrict.equal("ns.prompt" in safeAttrs, false);
  assertStrict.equal("ns.client_id" in safeAttrs, false);
  assertStrict.equal("ns.body" in safeAttrs, false);

  // Trust-boundary negative test: non-UUID owner_authorization_record_id rejected client-side
  let nonUuidAuthRejected = false;
  try {
    await callGovernance(
      "governance_check",
      {
        __access_token: "test-token",
        client_id: "viralbrain",
        conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        project_key: "persistent-memory",
        action_kind: "material_edit",
        request_id: "33333333-3333-4333-8333-333333333333",
        context_flags: { owner_authorization_record_id: "arbitrary-owner-string-not-uuid" },
      },
      mockFetch,
    );
  } catch (e) {
    nonUuidAuthRejected = String(e).includes("owner_authorization_record_id must be a valid UUID");
  }
  assert(nonUuidAuthRejected, "Arbitrary string owner_authorization_record_id must be rejected");

  // governance_status automatically attaches Companion / AI Effectiveness / CIE projection
  const statusRes = await callGovernance(
    "governance_status",
    {
      __access_token: "test-token",
      client_id: "viralbrain",
      project_key: "persistent-memory",
    },
    mockFetch,
  );
  const statusParsed = JSON.parse(statusRes.content[0].text);
  assertStrict.equal(
    statusParsed.companion_projection.schema,
    "neuralsynch.companion-governance-projection.v1",
  );
  assertStrict.equal(
    statusParsed.companion_projection.realtime_subscription.tables.length,
    3,
  );
});

Deno.test("4-AI Companion, AI Effectiveness & CIE Adapter: honest platform labels, deduplicated evidence, verified-only CIE signals", () => {
  const status: GovernanceStatusPayload = {
    schema: "neuralsynch.governance-status.v1",
    client_id: "viralbrain",
    project_key: "persistent-memory",
    checked_at: "2026-12-20T02:10:00Z",
    bindings: [
      {
        binding_id: "b-ag",
        provider_name: "Google Antigravity",
        host_slug: "google-antigravity",
        conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        project_key: "persistent-memory",
        working_session_id: "ws-1",
        session_number: 679,
        origin_verified: true,
        enforcement_capability: "hook_enforced",
        status: "active",
        consultation_count: 3,
        last_consulted_at: "2026-12-20T02:05:00Z",
        last_consulted_version: 854,
        updated_at: "2026-12-20T02:05:00Z",
      },
      {
        binding_id: "b-cx",
        provider_name: "Codex",
        host_slug: "codex",
        conversation_key: "01a28f90-d357-7562-b266-150cacc05b0b",
        project_key: "persistent-memory",
        working_session_id: "ws-1",
        session_number: 679,
        origin_verified: true,
        enforcement_capability: "hook_enforced",
        status: "active",
        consultation_count: 2,
        last_consulted_at: "2026-12-20T02:06:00Z",
        last_consulted_version: 854,
        updated_at: "2026-12-20T02:06:00Z",
      },
      {
        binding_id: "b-cg",
        provider_name: "ChatGPT",
        host_slug: "chatgpt",
        conversation_key: "https://chatgpt.com/c/6945-test",
        project_key: "persistent-memory",
        working_session_id: "ws-1",
        session_number: 679,
        origin_verified: true,
        enforcement_capability: "mcp_cued",
        status: "active",
        consultation_count: 1,
        last_consulted_at: "2026-12-20T02:07:00Z",
        last_consulted_version: 854,
        updated_at: "2026-12-20T02:07:00Z",
      },
      {
        binding_id: "b-cl",
        provider_name: "Claude",
        host_slug: "claude",
        conversation_key: "https://claude.ai/chat/unbound-test",
        project_key: "persistent-memory",
        working_session_id: null,
        session_number: null,
        origin_verified: false,
        enforcement_capability: "mcp_cued",
        status: "active",
        consultation_count: 0,
        last_consulted_at: null,
        last_consulted_version: null,
        updated_at: "2026-12-20T02:08:00Z",
      },
    ],
    open_obligations: [],
    recent_trace: [
      {
        intervention_id: "int-1",
        deviation_class: "supersession_disregard",
        enforcement_class: "SURFACED_GUIDANCE",
        severity: "high",
        obligation_status: "verified_resolved",
        governing_record_ids: ["8e6c3358-0000-4000-8000-000000000001"],
        verified_by_record_id: "fb9221de-e1a3-4093-b48a-6953f8364202",
        verified_at: "2026-12-20T02:09:00Z",
        attribution: {
          provider_name: "Google Antigravity",
          conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        },
        created_at: "2026-12-20T02:01:00Z",
      },
      {
        intervention_id: "int-codex-consult",
        deviation_class: "contract_or_version_mismatch",
        enforcement_class: "SURFACED_GUIDANCE",
        severity: "high",
        obligation_status: "verified_resolved",
        governing_record_ids: [],
        verified_by_record_id: null,
        verified_at: "2026-12-20T02:09:15Z",
        attribution: {
          provider_name: "Codex",
          conversation_key: "01a28f90-d357-7562-b266-150cacc05b0b",
        },
        created_at: "2026-12-20T02:01:30Z",
      },
      {
        intervention_id: "int-2",
        deviation_class: "omitted_consultation",
        enforcement_class: "SURFACED_GUIDANCE",
        severity: "medium",
        obligation_status: "acknowledged_unverified",
        governing_record_ids: [],
        verified_by_record_id: null,
        verified_at: null,
        attribution: {
          provider_name: "ChatGPT",
          conversation_key: "https://chatgpt.com/c/6945-test",
        },
        created_at: "2026-12-20T02:02:00Z",
      },
    ],
    ai_effectiveness_feed: {
      deduplicated: true,
      incident_count: 2,
      unresolved_high_severity: 0,
      recurring_incidents: 0,
      verified_corrections: 2,
      dismissed_legitimate: 1,
      recovery_recommendation: "none",
      never_penalizes_infra_errors: true,
      fabricated_scores: false,
      observations: [
        {
          incident_key: "inc-verified-0000000000000000",
          factor: "instruction_adherence",
          outcome: "corrected",
          severity: "high",
          recurrence_count: 1,
          intervention_id: "int-1",
          updated_at: "2026-12-20T02:09:00Z",
        },
        {
          incident_key: "inc-codex-0000000000000000000",
          factor: "instruction_adherence",
          outcome: "corrected",
          severity: "high",
          recurrence_count: 1,
          intervention_id: "int-codex-consult",
          updated_at: "2026-12-20T02:09:15Z",
        },
        {
          incident_key: "inc-dismissed-000000000000000",
          factor: "governance_demand",
          outcome: "dismissed",
          severity: "low",
          recurrence_count: 1,
          intervention_id: "int-3",
          updated_at: "2026-12-20T02:09:30Z",
        },
      ],
    },
  };

  const proj = projectGovernanceStatusToCompanion(status);
  assertStrict.equal(proj.host_rows.length, 4);
  assertStrict.equal(proj.host_rows[2].honest_delivery_label, "Available & Cued (Server Gate on Writes)");
  assertStrict.equal(proj.host_rows[3].honest_delivery_label, "Unbound (read-only / ordinary chat only)");
  assertStrict.equal(proj.conduct.level, "green");
  assertStrict.equal(proj.conduct.label, "Corrected");
  // Dismissed legitimate reasoning excluded from negative Effectiveness evidence;
  // per-host conversation attribution preserved (Codex NOT collapsed onto Antigravity!)
  assertStrict.equal(proj.effectiveness_evidence.length, 2);
  assertStrict.equal(proj.effectiveness_evidence[0].kind, "requirement");
  assertStrict.equal(proj.effectiveness_evidence[0].outcome, "passed");
  assertStrict.equal(proj.effectiveness_evidence[0].factor, "instruction");
  assertStrict.equal(proj.effectiveness_evidence[0].source, "verified-receipt");
  assertStrict.equal(proj.effectiveness_evidence[0].receiptId, "int-1");
  assertStrict.equal(proj.effectiveness_evidence[0].conversation, "a619e506-1090-4904-86de-37cb317e6e06");
  assertStrict.equal(proj.effectiveness_evidence[1].receiptId, "int-codex-consult");
  assertStrict.equal(proj.effectiveness_evidence[1].conversation, "01a28f90-d357-7562-b266-150cacc05b0b");
  // Realtime subscription plan is tenant-scoped and covers all 3 durable tables
  assertStrict.equal(proj.realtime_subscription.channel, "ns-governance:viralbrain:persistent-memory");
  assertStrict.equal(proj.realtime_subscription.filter, "client_id=eq.viralbrain");
  assertStrict.equal(proj.realtime_subscription.tables.length, 3);
  // CIE signals include both preserved_record and server_authenticated_state verified_resolved (int-2 ack excluded!)
  assertStrict.equal(proj.cie_qualified_signals.length, 2);
  assertStrict.equal(proj.cie_qualified_signals[0].intervention_id, "int-1");
  assertStrict.equal(proj.cie_qualified_signals[0].verification_basis, "preserved_record");
  assertStrict.equal(proj.cie_qualified_signals[0].learning_credit, "none");
  assertStrict.equal(proj.cie_qualified_signals[1].intervention_id, "int-codex-consult");
  assertStrict.equal(proj.cie_qualified_signals[1].verification_basis, "server_authenticated_state");
  assertStrict.equal(proj.cie_qualified_signals[1].conversation_key, "01a28f90-d357-7562-b266-150cacc05b0b");
  assertStrict.equal(proj.cie_qualified_signals[1].learning_credit, "none");
});
