// Foundation Segment 6 — See2It Task Secretary & Taskmaster v1.0 Deterministic Verification Suite
import {
  analyzeDependencyGraph,
  auditLedger,
  detectOverlaps,
  evaluateTasks,
  recommendExecutor,
  type SnapshotTask,
  type TaskmasterSnapshot,
} from "../taskmaster-graph.ts";
import {
  assertNoSecrets,
  callTaskmaster,
  TASKMASTER_RPC_CONTRACTS,
  TASKMASTER_TOOLS_SCHEMA,
  validateConfirmationUtterance,
} from "../taskmaster-tools.ts";
import { renderTaskmasterHtml, TASKMASTER_RESOURCE } from "../taskmaster-view.ts";

function assertEquals(actual: unknown, expected: unknown, msg?: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`Assertion failed${msg ? ` (${msg})` : ""}: expected ${b}, got ${a}`);
}

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function assertRejects(fn: () => Promise<unknown>, expectedSubstring: string): Promise<void> {
  try {
    await fn();
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    if (!text.includes(expectedSubstring)) throw new Error(`Expected error containing "${expectedSubstring}", got "${text}"`);
    return;
  }
  throw new Error(`Expected rejection containing "${expectedSubstring}", but succeeded`);
}

function makeTask(overrides: Partial<SnapshotTask> & { id: string; title: string }): SnapshotTask {
  return {
    description: "Scoped test description with clear deliverables.",
    description_length: 48,
    project: "NeuralSynch",
    executor: "Antigravity",
    status: "assigned",
    archived_from: null,
    priority: "P1",
    version: 1,
    note: "",
    has_governance_contract: false,
    created_at: "2026-12-20T00:00:00Z",
    updated_at: "2026-12-22T00:00:00Z",
    evidence_count: 0,
    latest_evidence_at: null,
    latest_evidence_ref: "",
    attempts_pending: 0,
    attempts_uncertain: 0,
    attempts_failed: 0,
    active_delivery_count: 0,
    unacknowledged_delivery_count: 0,
    acknowledged_delivery_count: 0,
    ...overrides,
  };
}

function makeSnapshot(tasks: SnapshotTask[], dependencies: Array<{ task_id: string; dependency_id: string }> = []): TaskmasterSnapshot {
  return {
    schema: "neuralsynch.taskmaster-snapshot.v1",
    captured_at: "2026-12-22T14:30:00Z",
    caller: { client_id: "viralbrain", provider_name: "Google Antigravity", oauth_client_id: "88bfe68c-2f42-4558-8700-b31d823a5002" },
    project_memory: { project_key: "persistent-memory", version: 929, status: "active" },
    tasks,
    dependencies,
    executor_routes: [
      { executor: "Antigravity", oauth_client_id: "88bfe68c-2f42-4558-8700-b31d823a5002", client_name: "Google Antigravity", enabled: true },
      { executor: "ChatGPT", oauth_client_id: "2d05bc1c-bd7a-4c6c-b142-787a49b2f48f", client_name: "ChatGPT", enabled: true },
      { executor: "Claude", oauth_client_id: "22bc6b96-cafc-4ab6-aeef-c9757f58f293", client_name: "Claude", enabled: true },
      { executor: "Codex", oauth_client_id: "70f51504-f575-4b54-a7a3-a1a94ba8ea6c", client_name: "Codex", enabled: true },
    ],
    pending_deliveries: [],
    pending_drafts: [],
    ratified_cie_practices: [],
    platform_canons: { version: "platform-canons-v1", authority: "NEURALSYNC_PLATFORM" },
    platform_canons_sha256: "a".repeat(64),
    epistemic_guarantees: { authority_effect: "none", provider_calls: 0, nuu: 0, read_only: true },
  };
}

Deno.test("TM-1: Tool schemas & RPC Pact contracts cover all 3 Taskmaster tools with zero drift", () => {
  assertEquals(TASKMASTER_TOOLS_SCHEMA.map((t) => t.name), ["taskmaster_brief", "taskmaster_prepare", "taskmaster_confirm"]);
  assertEquals(Object.keys(TASKMASTER_RPC_CONTRACTS).sort(), ["ns_taskmaster_confirm_draft_v1", "ns_taskmaster_prepare_draft_v1", "ns_taskmaster_snapshot_v1"]);
  assertEquals(TASKMASTER_RESOURCE.uri, "ui://neuralsynch/see2it-taskmaster");
});

Deno.test("TM-2: Graphlib topological sort, critical depth, and explicit cycle detection", () => {
  const tA = makeTask({ id: "00000000-0000-4000-8000-000000000001", title: "Root foundation" });
  const tB = makeTask({ id: "00000000-0000-4000-8000-000000000002", title: "Middle stage" });
  const tC = makeTask({ id: "00000000-0000-4000-8000-000000000003", title: "Final stage" });
  const dag = analyzeDependencyGraph([tA, tB, tC], [{ task_id: tB.id, dependency_id: tA.id }, { task_id: tC.id, dependency_id: tB.id }]);
  assertEquals(dag.has_cycle, false);
  assertEquals(dag.topological_order, [tA.id, tB.id, tC.id]);
  assertEquals(dag.critical_depth[tA.id], 2);
  const cyc = analyzeDependencyGraph([tA, tB, tC], [{ task_id: tB.id, dependency_id: tA.id }, { task_id: tC.id, dependency_id: tB.id }, { task_id: tA.id, dependency_id: tC.id }]);
  assertEquals(cyc.has_cycle, true);
  assert(cyc.cycles.length >= 1, "Cycle path must be extracted");
});

Deno.test("TM-3: Beads readiness partitioning never recommends blocked, unaccepted-dep, deferred, uncertain, or reported_complete", () => {
  const tAccepted = makeTask({ id: "00000000-0000-4000-8000-000000000010", title: "Accepted prereq", status: "accepted" });
  const tReadyP0 = makeTask({ id: "00000000-0000-4000-8000-000000000011", title: "Build Your Bank — Feature #29 MVP before launch", priority: "P0" });
  const tDepBlocked = makeTask({ id: "00000000-0000-4000-8000-000000000013", title: "Waiting on reported_complete prereq", priority: "P0" });
  const tReported = makeTask({ id: "00000000-0000-4000-8000-000000000014", title: "Completed awaiting acceptance", status: "reported_complete", evidence_count: 5 });
  const tBlocked = makeTask({ id: "00000000-0000-4000-8000-000000000015", title: "Blocked governance", status: "blocked" });
  const tDeferred = makeTask({ id: "00000000-0000-4000-8000-000000000016", title: "Deferred — Post-launch initiative", priority: "P2" });
  const tUncertain = makeTask({ id: "00000000-0000-4000-8000-000000000017", title: "Uncertain attempt", attempts_uncertain: 1 });
  const snap = makeSnapshot([tAccepted, tReadyP0, tDepBlocked, tReported, tBlocked, tDeferred, tUncertain], [{ task_id: tDepBlocked.id, dependency_id: tReported.id }]);
  const res = evaluateTasks(snap, "2026-12-22T14:30:00Z");
  assertEquals(res.recommended_next.map((t) => t.id), [tReadyP0.id]);
});

Deno.test("TM-4: Security guards, overlap detection, audit & accessible Shrimp UI preview", async () => {
  await assertRejects(async () => assertNoSecrets({ x: "sk-live-1234567890abcdefghijklmnop" }), "TASKMASTER_SECRET_REJECTED");
  await assertRejects(async () => validateConfirmationUtterance("Thanks!"), "TASKMASTER_CONSENT_DENIED");
  await assertRejects(async () => validateConfirmationUtterance('"Save assignment"'), "TASKMASTER_CONSENT_DENIED");
  assertEquals(validateConfirmationUtterance("Save assignment"), "Save assignment");

  const snap = makeSnapshot([
    makeTask({ id: "00000000-0000-4000-8000-000000000021", title: "Stage approved PR31 homepage in Bolt", status: "reported_complete" }),
    makeTask({ id: "00000000-0000-4000-8000-000000000022", title: "Confirm former PR31 homepage in Bolt", status: "reported_complete" }),
  ]);
  assertEquals(detectOverlaps(snap.tasks, 0.4).length, 1);
  assertEquals(recommendExecutor("Figma visual design", "Revise hero mockup", snap.executor_routes).executor, "ChatGPT");
  const audit = auditLedger(snap);
  assertEquals(audit.summary_counts.modified_or_superseded, 2);
  const html = renderTaskmasterHtml();
  assert(html.includes("white-space: nowrap") && html.includes("never authorizes execution"), "UI invariants");
});
