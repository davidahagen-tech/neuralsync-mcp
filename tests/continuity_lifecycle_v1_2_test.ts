// Continuity Lifecycle v1.2 Offline Unit & SQL Contract Tests (Zero network / JSR)
// Covers ChatGPT 98e86b3b assignment-scope parity, required vs advisory delta separation,
// cross-device capability honesty, verified_governance_lessons disposition filtering,
// pinned custody preservation, zero-DROP migration safety, and 1-for-1 RPC contract parity.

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
});

Deno.test("v1.2 SQL safety: zero DROP statements, identical RPC signatures, canonical predicate & lesson filter", async () => {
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
});
