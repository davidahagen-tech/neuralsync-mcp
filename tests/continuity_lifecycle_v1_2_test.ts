// Continuity Lifecycle v1.2 / v1.2.2 Offline Unit & SQL Contract Tests (Zero network / JSR)
// Covers ChatGPT 98e86b3b assignment-scope parity, required vs advisory delta separation,
// cross-device capability honesty, verified_governance_lessons disposition filtering,
// pinned custody preservation, zero-DROP migration safety, 1-for-1 RPC contract parity,
// and strict destination (oauth_client_id, conversation_key) recovery attribution (d8170931 & 069695e2).

import {
  type ContinuityReadinessPayload,
  projectContinuityReadinessToCompanion,
} from "../continuity-companion-adapter.ts";
import { CONTINUITY_LIFECYCLE_RPC_CONTRACTS } from "../continuity-lifecycle-tools.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEquals<T>(actual: T, expected: T, msg = ""): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg}\nExpected: ${b}\nActual:   ${a}`);
}

Deno.test("v1.2 Companion projection reflects full assignment audit, truncation, and advisory vs required deltas", () => {
  const payload: ContinuityReadinessPayload = {
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "Google Antigravity",
      oauth_client_id: "12345678-1111-4111-8111-111111111111",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      origin_verified: true,
      origin_exclusive: true,
    },
    working_state: { version: 888, sha256: "a".repeat(64) },
    assignments_audit: {
      active_count: 52,
      blocked_count: 4,
      reported_complete_count: 11,
      included_count: 30,
      truncated: true,
      all_checked: true,
      complete: true,
      sha256: "b".repeat(64),
      scope_predicate: "status IN ('assigned', 'in_progress', 'blocked')",
    },
    missing_delta: [
      { kind: "see2it_tasks_updated_after_checkpoint", severity: "advisory", count: 1 },
    ],
    cross_device_capability: {
      single_tenant_bank: true,
      cloud_direct_connector_supported: true,
      native_companion_required_for_cloud: false,
      desktop_native_companion_hooks_distinct: true,
      mobile_hardware_verified: false,
      attached_cross_host_count: 3,
    },
    cross_host_origins: [],
    recent_transitions: [],
  };

  const proj = projectContinuityReadinessToCompanion(payload);
  assertEquals(proj.start_fresh_state, "ready", "sufficient readiness -> ready");
  assertEquals(proj.missing_delta_count, 1, "total delta count preserved");
  assertEquals(proj.required_missing_delta_count, 0, "advisory delta does not inflate required count");
  assertEquals(proj.advisory_delta_count, 1, "advisory delta counted separately");
  assertEquals(proj.assignments_summary.active_count, 52, "true active count preserved beyond LIMIT 30");
  assertEquals(proj.assignments_summary.included_count, 30, "bounded included count preserved");
  assertEquals(proj.assignments_summary.truncated, true, "truncation accurately flagged");
  assertEquals(proj.assignments_summary.reported_complete_count, 11, "reported_complete tracked separately");
  assertEquals(proj.assignments_summary.all_checked, true, "all_checked matches Companion continuityVerification.ts");
  assertEquals(proj.assignments_summary.sha256, "b".repeat(64), "deterministic assignments sha256 surfaced");
  assertEquals(proj.cross_device_capability.cloud_direct_connector_supported, true, "cloud direct connector supported");
  assertEquals(proj.cross_device_capability.native_companion_required_for_cloud, false, "no native install needed for cloud");
  assertEquals(proj.cross_device_capability.mobile_hardware_verified, false, "mobile hardware honestly unverified");
  assertEquals(proj.automatic_mode_enabled, false, "automatic mode strictly disabled");
  assertEquals(proj.epistemic_stages.model_recovery_verified, false, "no recovery evidence -> false");
  assertEquals(proj.effectiveness_evidence.length, 0, "no recovery evidence -> empty");
});

Deno.test("v1.2.2 Recovery attribution strictly scopes to verified current (oauth_client_id, conversation_key) (d8170931 & 069695e2)", () => {
  const CHATGPT_CLIENT = "11111111-aaaa-4aaa-8aaa-111111111111";
  const CODEX_CLIENT = "22222222-bbbb-4bbb-8bbb-222222222222";
  const AG_CLIENT = "33333333-cccc-4ccc-8ccc-333333333333";

  const foreignTransitions: NonNullable<ContinuityReadinessPayload["recent_transitions"]> = [
    {
      transition_id: "49e20c31-aaaa-4aaa-8aaa-000000000001",
      status: "recovered",
      transition_mode: "manual",
      source_provider: "Google Antigravity",
      source_oauth_client_id: AG_CLIENT,
      source_conversation_key: "ag-src-1",
      destination_provider: "Google Antigravity",
      destination_oauth_client_id: AG_CLIENT,
      destination_conversation_key: "ag-dest-1",
      source_checkpoint_version: 896,
      model_recovery_verified: true,
      matches_current_origin_destination: false,
      created_at: "2026-12-20T18:00:00Z",
      recovered_at: "2026-12-20T18:02:00Z",
    },
    {
      transition_id: "4f1cc09e-bbbb-4bbb-8bbb-000000000002",
      status: "recovered",
      transition_mode: "manual",
      source_provider: "Codex",
      source_oauth_client_id: CODEX_CLIENT,
      source_conversation_key: "codex-src-1",
      destination_provider: "Codex",
      destination_oauth_client_id: CODEX_CLIENT,
      destination_conversation_key: "codex-dest-1",
      source_checkpoint_version: 901,
      model_recovery_verified: true,
      matches_current_origin_destination: false,
      created_at: "2026-12-20T19:00:00Z",
      recovered_at: "2026-12-20T19:02:00Z",
    },
  ];

  // Case 1 (d8170931): ChatGPT thread with only foreign Antigravity & Codex recovered transitions -> abstain
  const chatgptProj = projectContinuityReadinessToCompanion({
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "ChatGPT",
      oauth_client_id: CHATGPT_CLIENT,
      conversation_key: "6b284226-0250-83e9-828d-6c450de371bb",
      origin_verified: true,
      model_recovery_verified: false,
    },
    safeguards: { automatic_transition_enabled: false, model_recovery_verified: false },
    recent_transitions: foreignTransitions,
  });
  assertEquals(chatgptProj.epistemic_stages.model_recovery_verified, false, "ChatGPT must not inherit foreign recoveries");
  assertEquals(chatgptProj.effectiveness_evidence.length, 0, "ChatGPT must receive zero foreign recovery evidence");

  // Case 2 (069695e2): Codex new thread (same host, different conversation) -> abstain
  const codexNewProj = projectContinuityReadinessToCompanion({
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "Codex",
      oauth_client_id: CODEX_CLIENT,
      conversation_key: "01a2982d-new-codex-thread",
      origin_verified: true,
    },
    recent_transitions: foreignTransitions,
  });
  assertEquals(codexNewProj.epistemic_stages.model_recovery_verified, false, "Different Codex conversation must not inherit prior Codex recovery");
  assertEquals(codexNewProj.effectiveness_evidence.length, 0, "Different Codex conversation must receive zero recovery evidence");

  // Case 3: Cross-provider collision (ChatGPT has same conversation_key as Codex destination) -> abstain
  const crossProviderProj = projectContinuityReadinessToCompanion({
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "ChatGPT",
      oauth_client_id: CHATGPT_CLIENT,
      conversation_key: "codex-dest-1",
      origin_verified: true,
    },
    recent_transitions: [
      { ...foreignTransitions[1], matches_current_origin_destination: undefined },
    ],
  });
  assertEquals(crossProviderProj.epistemic_stages.model_recovery_verified, false, "Cross-provider same conversation key must not match");
  assertEquals(crossProviderProj.effectiveness_evidence.length, 0, "Cross-provider same conversation key must abstain");

  // Case 4: Legacy/unattributed payload missing destination_conversation_key or destination_oauth_client_id -> fail-closed abstain
  const missingDestProj = projectContinuityReadinessToCompanion({
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "Codex",
      oauth_client_id: CODEX_CLIENT,
      conversation_key: "codex-dest-1",
      origin_verified: true,
    },
    recent_transitions: [
      {
        transition_id: "legacy-missing-dest-0000-000000000003",
        status: "recovered",
        transition_mode: "manual",
        source_provider: "Codex",
        destination_provider: "Codex",
        source_checkpoint_version: 901,
        model_recovery_verified: true,
        created_at: "2026-12-20T19:00:00Z",
        recovered_at: "2026-12-20T19:02:00Z",
      },
    ],
  });
  assertEquals(missingDestProj.epistemic_stages.model_recovery_verified, false, "Missing destination fields must fail closed");
  assertEquals(missingDestProj.effectiveness_evidence.length, 0, "Missing destination fields must emit zero evidence");

  // Case 5: Unverified origin -> abstain even if destination matches
  const unverifiedOriginProj = projectContinuityReadinessToCompanion({
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "origin_unverified",
    ready_for_start_fresh: false,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "Codex",
      oauth_client_id: CODEX_CLIENT,
      conversation_key: "codex-dest-1",
      origin_verified: false,
    },
    recent_transitions: [
      { ...foreignTransitions[1], matches_current_origin_destination: true },
    ],
  });
  assertEquals(unverifiedOriginProj.epistemic_stages.model_recovery_verified, false, "Unverified origin must abstain");
  assertEquals(unverifiedOriginProj.effectiveness_evidence.length, 0, "Unverified origin must emit zero evidence");

  // Case 6: Exact verified destination host + conversation match -> emits ONLY that transition
  const exactMatchProj = projectContinuityReadinessToCompanion({
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "Codex",
      oauth_client_id: CODEX_CLIENT,
      conversation_key: "codex-dest-1",
      origin_verified: true,
      model_recovery_verified: true,
    },
    safeguards: { automatic_transition_enabled: false, model_recovery_verified: true },
    recent_transitions: [
      foreignTransitions[0],
      { ...foreignTransitions[1], matches_current_origin_destination: true },
    ],
  });
  assertEquals(exactMatchProj.epistemic_stages.model_recovery_verified, true, "Exact destination match sets model_recovery_verified=true");
  assertEquals(exactMatchProj.effectiveness_evidence.length, 1, "Only matching destination transition emitted");
  assertEquals(exactMatchProj.effectiveness_evidence[0].conversation, "codex-dest-1", "Conversation stamped from verified destination");
  assertEquals(exactMatchProj.effectiveness_evidence[0].receiptId, "4f1cc09e-bbbb-4bbb-8bbb-000000000002", "Exact transition receipt preserved");
});

Deno.test("v1.2 & v1.2.2 SQL safety: zero DROP statements, identical RPC signatures, canonical predicate, lesson filter & destination attribution", async () => {
  const sql = await Deno.readTextFile(
    new URL("../sql/20261220180000_continuity_lifecycle_v1_2.sql", import.meta.url),
  );
  assert(!/\bDROP\s+(TABLE|FUNCTION|TRIGGER|POLICY|INDEX|COLUMN)\b/i.test(sql), "v1.2 migration must contain ZERO DROP statements");
  assert(sql.includes("disposition_kind = 'verified_correction'"), "orientation lessons must filter strictly by verified_correction");
  assert(sql.includes("'scope_predicate', 'status IN (''assigned'', ''in_progress'', ''blocked'')'"), "canonical scope predicate present");
  assert(sql.includes("'active_assignments_total', v_active_assignments_total"), "reconcile exposes exact active_assignments_total");
  assert(sql.includes("'assignments_sha256', v_assignments_sha256"), "reconcile exposes identical assignments_sha256");
  assert(sql.includes("'mobile_hardware_verified', false"), "cross-device capability never fabricates mobile verification");
  assert(sql.includes("'pinned_in_project_state', v.is_pinned"), "pinned custody originals prioritized in orientation");

  for (const fnName of [
    "ns_continuity_assess_readiness_v1",
    "ns_continuity_start_fresh_prepare_v1",
    "ns_continuity_reconcile_compaction_v1",
  ] as const) {
    const m = sql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fnName}\\(([\\s\\S]*?)\\)\\s*RETURNS`, "m"));
    assert(m, `Function ${fnName} found in v1.2 SQL`);
    const sqlParams = m[1]
      .split("\n")
      .map((l) => l.trim().match(/^(p_[a-z0-9_]+)\s+/)?.[1])
      .filter((x): x is string => Boolean(x));
    assertEquals(sqlParams, [...CONTINUITY_LIFECYCLE_RPC_CONTRACTS[fnName]], `${fnName} signature parity`);
  }

  const sqlV122 = await Deno.readTextFile(
    new URL("../sql/20261221134500_continuity_readiness_v1_2_2_destination_attribution.sql", import.meta.url),
  );
  assert(!/\bDROP\s+(TABLE|FUNCTION|TRIGGER|POLICY|INDEX|COLUMN)\b/i.test(sqlV122), "v1.2.2 migration must contain ZERO DROP statements");
  assert(sqlV122.includes("ns_continuity_transitions_dest_recovered_idx"), "v1.2.2 adds partial destination index");
  assert(sqlV122.includes("'destination_oauth_client_id', tr.destination_oauth_client_id"), "v1.2.2 exposes destination_oauth_client_id");
  assert(sqlV122.includes("'destination_conversation_key', tr.destination_conversation_key"), "v1.2.2 exposes destination_conversation_key");
  assert(sqlV122.includes("'matches_current_origin_destination'"), "v1.2.2 exposes matches_current_origin_destination");
  assert(sqlV122.includes("tr.destination_oauth_client_id = v_provider_id"), "v1.2.2 enforces exact destination host match");
  assert(sqlV122.includes("tr.destination_conversation_key = btrim(p_conversation_key)"), "v1.2.2 enforces exact destination conversation match");

  const mV122 = sqlV122.match(/CREATE OR REPLACE FUNCTION public\.ns_continuity_assess_readiness_v1\(([\s\S]*?)\)\s*RETURNS/m);
  assert(mV122, "ns_continuity_assess_readiness_v1 found in v1.2.2 SQL");
  const v122Params = mV122[1]
    .split("\n")
    .map((l) => l.trim().match(/^(p_[a-z0-9_]+)\s+/)?.[1])
    .filter((x): x is string => Boolean(x));
  assertEquals(v122Params, [...CONTINUITY_LIFECYCLE_RPC_CONTRACTS.ns_continuity_assess_readiness_v1], "v1.2.2 ns_continuity_assess_readiness_v1 signature parity");
});
