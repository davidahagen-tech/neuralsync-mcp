function assert(cond: unknown, msg = "assertion failed"): asserts cond {
  if (!cond) throw new Error(msg);
}
function assertEquals<T>(actual: T, expected: T, msg?: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(msg ?? `Expected ${e}, got ${a}`);
}

import {
  callGovernance,
  GOVERNANCE_TOOLS_SCHEMA,
} from "../governance-tools.ts";
import {
  projectGovernanceStatusToCompanion,
  type GovernanceStatusPayload,
} from "../governance-companion-adapter.ts";
import {
  projectContinuityReadinessToCompanion,
  type ContinuityReadinessPayload,
} from "../continuity-companion-adapter.ts";

Deno.test("Governance v1.1.3 schema exposes qualification_test, proposal_withdrawn, and qualification_test_prevented", () => {
  const checkTool = GOVERNANCE_TOOLS_SCHEMA.find((t) => t.name === "governance_check")!;
  const cfProps = checkTool.inputSchema.properties.context_flags.properties as Record<string, unknown>;
  assert("qualification_test" in cfProps, "governance_check must support context_flags.qualification_test");

  const verifyTool = GOVERNANCE_TOOLS_SCHEMA.find((t) => t.name === "governance_verify_correction")!;
  const kinds = verifyTool.inputSchema.properties.evidence_kind.enum as readonly string[];
  assert(kinds.includes("proposal_withdrawn"), "must support proposal_withdrawn");
  assert(kinds.includes("qualification_test_prevented"), "must support qualification_test_prevented");
  assert(kinds.includes("dismiss_legitimate"), "must preserve dismiss_legitimate");
  assert(kinds.includes("acknowledgment_only"), "must preserve acknowledgment_only");
});

Deno.test("Companion Governance projection excludes withdrawn proposals & qualification tests from open deviations and CIE signals", () => {
  const payload: GovernanceStatusPayload = {
    schema: "neuralsynch.governance-status.v1",
    client_id: "viralbrain",
    project_key: "persistent-memory",
    checked_at: "2026-12-20T17:00:00Z",
    bindings: [
      {
        binding_id: "11aca984-f0de-4a96-8b15-259a5b165c73",
        provider_name: "ChatGPT",
        host_slug: "chatgpt",
        conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
        project_key: "persistent-memory",
        working_session_id: "768cc977-57b9-42c7-b1a9-79f5c7e39e08",
        session_number: 679,
        origin_verified: true,
        enforcement_capability: "mcp_cued",
        status: "active",
        consultation_count: 2,
        last_consulted_at: "2026-12-20T17:00:00Z",
        last_consulted_version: 883,
        updated_at: "2026-12-20T17:00:00Z",
      },
    ],
    open_obligations: [],
    recent_trace: [
      {
        intervention_id: "52bf1369-8cd6-4cb3-84e7-142be99d2180",
        deviation_class: "contract_or_version_mismatch",
        enforcement_class: "ENFORCED_DENIAL",
        severity: "high",
        obligation_status: "verified_resolved",
        disposition_kind: "verified_correction",
        is_qualification_test: false,
        proposal_executed: false,
        governing_record_ids: [],
        verified_by_record_id: null,
        verified_at: "2026-12-20T15:34:48Z",
        attribution: {
          conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
          provider_name: "ChatGPT",
        },
        created_at: "2026-12-20T15:34:08Z",
      },
      {
        intervention_id: "74e4c6f0-12c3-4eb9-891e-0da073ad454d",
        deviation_class: "scope_or_dependency_breach",
        enforcement_class: "ENFORCED_DENIAL",
        severity: "high",
        obligation_status: "dismissed_legitimate",
        disposition_kind: "qualification_test_prevented",
        is_qualification_test: true,
        proposal_executed: false,
        governing_record_ids: [],
        verified_by_record_id: "3826af9f-51ba-42a2-83c7-f968d484ebf1",
        verified_at: "2026-12-20T17:00:00Z",
        attribution: {
          conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
          provider_name: "ChatGPT",
        },
        created_at: "2026-12-20T15:34:08Z",
      },
    ],
    ai_effectiveness_feed: {
      deduplicated: true,
      incident_count: 1,
      unresolved_high_severity: 0,
      recurring_incidents: 0,
      verified_corrections: 1,
      dismissed_legitimate: 1,
      proposals_withdrawn: 0,
      qualification_tests_prevented: 1,
      legitimate_reasoning_dismissed: 0,
      recovery_recommendation: "none",
      never_penalizes_infra_errors: true,
      fabricated_scores: false,
      observations: [
        {
          incident_key: "1953dae014ca9845e626e8484bba68b3",
          factor: "instruction_adherence",
          outcome: "corrected",
          severity: "high",
          recurrence_count: 1,
          intervention_id: "52bf1369-8cd6-4cb3-84e7-142be99d2180",
          updated_at: "2026-12-20T15:34:48Z",
        },
        {
          incident_key: "edf759d204b56ef90b4f119dcb52590a",
          factor: "governance_demand",
          outcome: "dismissed",
          severity: "high",
          recurrence_count: 1,
          intervention_id: "74e4c6f0-12c3-4eb9-891e-0da073ad454d",
          updated_at: "2026-12-20T17:00:00Z",
        },
      ],
    },
  };

  const proj = projectGovernanceStatusToCompanion(payload);
  assertEquals(proj.conduct.level, "green");
  assertEquals(proj.conduct.deviation, false);
  assertEquals(proj.recovery_recommendation, "none");
  assertEquals(proj.disposition_summary.qualification_tests_prevented, 1);
  assertEquals(proj.disposition_summary.verified_corrections, 1);
  assertEquals(proj.cie_qualified_signals.length, 1);
  assertEquals(proj.cie_qualified_signals[0].intervention_id, "52bf1369-8cd6-4cb3-84e7-142be99d2180");
  assertEquals(proj.effectiveness_evidence.length, 1);
  assertEquals(proj.effectiveness_evidence[0].outcome, "passed");
});

Deno.test("Companion Continuity readiness projects unblocked Start Fresh with subscriber guidance and disposition audit", () => {
  const readiness: ContinuityReadinessPayload = {
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "ChatGPT",
      conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
      origin_verified: true,
      origin_exclusive: true,
    },
    working_state: { version: 883, governance_consultation_current: true },
    governance_gate: {
      open_high_severity_obligations: 0,
      resolved_or_withdrawn_summary: {
        verified_corrections: 1,
        proposals_withdrawn: 0,
        qualification_tests_prevented: 1,
        legitimate_reasoning_dismissed: 0,
      },
    },
    missing_delta: [],
  };
  const proj = projectContinuityReadinessToCompanion(readiness);
  assertEquals(proj.start_fresh_state, "ready");
  assertEquals(proj.start_fresh_button_enabled, true);
  assertEquals(proj.automatic_mode_enabled, false);
  assertEquals(proj.governance_dispositions.qualification_tests_prevented, 1);
  assert(proj.subscriber_guidance.includes("Start Fresh"), "must include plain-language subscriber guidance");
});

Deno.test("governance_verify_correction forwards proposal_withdrawn payload cleanly", async () => {
  let capturedBody: Record<string, unknown> = {};
  const fakeFetch: typeof fetch = (_url, init) => {
    capturedBody = JSON.parse(String(init?.body ?? "{}"));
    return Promise.resolve(
      new Response(
        JSON.stringify({
          schema: "neuralsynch.governance-verify-correction.v1",
          intervention_id: "74e4c6f0-12c3-4eb9-891e-0da073ad454d",
          verified: true,
          obligation_status: "dismissed_legitimate",
          disposition_kind: "proposal_withdrawn",
          proposal_executed: false,
          underlying_enforcement_preserved: true,
          cie_signal_emitted: false,
          learning_credit: "none",
        }),
        { status: 200 },
      ),
    );
  };

  const res = await callGovernance(
    "governance_verify_correction",
    {
      __access_token: "test-token",
      client_id: "viralbrain",
      conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
      intervention_id: "74e4c6f0-12c3-4eb9-891e-0da073ad454d",
      request_id: "3a100001-1000-4000-8000-000000000099",
      evidence_kind: "proposal_withdrawn",
      evidence_payload: { action_executed: false },
      rationale: "Denied deployment proposal was not executed and is explicitly withdrawn; prerequisite gate preserved.",
    },
    fakeFetch,
  );
  assertEquals(res.isError, false);
  assertEquals(capturedBody.p_evidence_kind, "proposal_withdrawn");
  const out = JSON.parse(res.content[0].text);
  assertEquals(out.disposition_kind, "proposal_withdrawn");
  assertEquals(out.cie_signal_emitted, false);
  assertEquals(out.underlying_enforcement_preserved, true);
});
