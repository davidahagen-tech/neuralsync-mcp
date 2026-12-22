// ============================================================================
// Foundation Segment 6 — See2It Taskmaster Deterministic Graph, Readiness,
// Blocker, Overlap, Executor Recommendation & Read-Only Ledger Audit Engine.
//
// Zero external dependencies, zero provider calls, zero NUU.
// Selective MIT algorithmic inspiration ONLY (no third-party runtime, auth, or DB):
//   - Graphlib (MIT): linear-time topological sort + cycle path extraction
//   - Beads (MIT): dependency-aware ready-work partitioning & prerequisite gating
//   - Paperclip (MIT): blocker taxonomy ONLY (zero runtime/DB/auth adoption)
//   - Concord MCP (MIT): overlapping/duplicate work detection
//   - Shrimp Task Manager (MIT): structured conversational planning schema
//     (zero destructive clearAllTasks / overwrite)
// ============================================================================

export interface SnapshotTask {
  id: string;
  title: string;
  description: string;
  description_length: number;
  project: string;
  executor: string;
  status: string;
  archived_from: string | null;
  priority: "P0" | "P1" | "P2" | null;
  version: number;
  note: string;
  has_governance_contract: boolean;
  created_at: string;
  updated_at: string;
  evidence_count: number;
  latest_evidence_at: string | null;
  latest_evidence_ref: string;
  attempts_pending: number;
  attempts_uncertain: number;
  attempts_failed: number;
  active_delivery_count: number;
  unacknowledged_delivery_count: number;
  acknowledged_delivery_count: number;
}

export interface SnapshotDependency {
  task_id: string;
  dependency_id: string;
}

export interface SnapshotExecutorRoute {
  executor: string;
  oauth_client_id: string;
  client_name: string;
  enabled: boolean;
}

export interface SnapshotDelivery {
  delivery_id: string;
  task_id: string;
  task_title: string;
  task_status: string;
  executor: string;
  oauth_client_id: string;
  created_at: string;
  surfaced_at: string | null;
  acknowledged_at: string | null;
}

export interface SnapshotDraft {
  draft_id: string;
  conversation_key: string;
  goal_summary: string;
  item_count: number;
  items: unknown[];
  duplicates_detected: unknown[];
  executor_readiness: unknown[];
  draft_sha256: string;
  created_at: string;
  expires_at: string;
}

export interface TaskmasterSnapshot {
  schema: string;
  captured_at: string;
  caller: {
    client_id: string;
    provider_name: string;
    oauth_client_id: string;
  };
  project_memory: Record<string, unknown>;
  tasks: SnapshotTask[];
  dependencies: SnapshotDependency[];
  executor_routes: SnapshotExecutorRoute[];
  pending_deliveries: SnapshotDelivery[];
  pending_drafts: SnapshotDraft[];
  ratified_cie_practices: Array<Record<string, unknown>>;
  platform_canons: Record<string, unknown>;
  platform_canons_sha256: string;
  epistemic_guarantees: Record<string, unknown>;
}

export type ReadinessBucket =
  | "eligible_ready"
  | "in_progress"
  | "blocked_by_dependency"
  | "blocked_explicit"
  | "uncertain_needs_reconciliation"
  | "deferred_or_paused"
  | "awaiting_verification_or_acceptance"
  | "accepted"
  | "archived";

export type BlockerCategory =
  | "dependency_unaccepted"
  | "dependency_administrative_acceptance_lag"
  | "explicit_blocker"
  | "uncertain_attempt_recovery"
  | "owner_decision_or_pause"
  | "awaiting_independent_review_or_acceptance"
  | "unrouted_executor"
  | "stale_in_progress"
  | "historical_superseded_candidate";

export interface BlockerDetail {
  category: BlockerCategory;
  summary: string;
  blocking_task_ids?: string[];
  administrative_acceptance_lag?: boolean;
}

export interface AdministrativeDependencyEntry {
  task_id: string;
  title: string;
  status: string;
  unaccepted_completed_dependencies: Array<{ id: string; title: string; status: string }>;
  resolution: string;
}

export type LaunchStageTier =
  | "segment_7_current_priority"
  | "genuine_post_segment7_launch_blocker"
  | "commercial_polish_and_docs"
  | "completed_or_provisionally_accepted_awaiting_owner"
  | "duplicate_or_superseded_for_owner_cleanup"
  | "deferred_post_launch_or_future_blueprint";

export interface EvaluatedTask {
  id: string;
  title: string;
  project: string;
  executor: string;
  route_qualified: boolean;
  status: string;
  priority: "P0" | "P1" | "P2" | null;
  version: number;
  evidence_count: number;
  readiness: ReadinessBucket;
  executable_now: boolean;
  rank_score: number;
  rank_factors: string[];
  critical_path_depth: number;
  unaccepted_dependencies: Array<{ id: string; title: string; status: string }>;
  dependents_count: number;
  blockers: BlockerDetail[];
  updated_at: string;
  stale_days: number;
}

export interface GraphAnalysis {
  topological_order: string[];
  has_cycle: boolean;
  cycles: string[][];
  critical_depth: Record<string, number>;
  dependencies_by_task: Record<string, string[]>;
  dependents_by_task: Record<string, string[]>;
}

export interface OverlapCluster {
  task_ids: string[];
  titles: string[];
  shared_tokens: string[];
  similarity: number;
  reason: string;
}

export type AuditCategory =
  | "likely_done_awaiting_owner_acceptance"
  | "mostly_done_remaining_delta"
  | "modified_or_superseded"
  | "blocked_or_deferred"
  | "open_launch_critical"
  | "open_standard";

export interface AuditedTask {
  id: string;
  title: string;
  project: string;
  executor: string;
  status: string;
  priority: "P0" | "P1" | "P2" | null;
  version: number;
  evidence_count: number;
  readiness: ReadinessBucket;
  audit_category: AuditCategory;
  launch_stage_tier: LaunchStageTier;
  audit_rationale: string;
  recommended_owner_action: string;
  related_duplicate_ids: string[];
  unaccepted_dependency_ids: string[];
  updated_at: string;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "into", "that", "this", "your", "our",
  "all", "are", "was", "not", "but", "after", "before", "across", "only",
  "must", "task", "tasks", "neuralsynch", "see2it", "owner", "codex",
  "chatgpt", "claude", "antigravity", "complete", "approved", "existing",
  "update", "review", "verify", "continue", "remaining", "current", "new",
]);

export function normalizeTokens(text: string): string[] {
  const raw = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of raw.split(/\s+/)) {
    if (tok.length >= 3 && !STOP_WORDS.has(tok) && !seen.has(tok)) {
      seen.add(tok);
      out.push(tok);
    }
  }
  return out;
}

export function jaccardSimilarity(a: string[], b: string[]): { score: number; shared: string[] } {
  if (a.length === 0 || b.length === 0) return { score: 0, shared: [] };
  const setB = new Set(b);
  const shared = a.filter((t) => setB.has(t));
  const union = new Set([...a, ...b]).size;
  return {
    score: union === 0 ? 0 : Math.round((shared.length / union) * 1000) / 1000,
    shared,
  };
}

/**
 * Prerequisite acceptance rule mirroring ns_commitment.control_v1 line 122/141:
 * A dependency is satisfied ONLY when accepted (or archived from accepted).
 */
export function isDependencyAccepted(task: SnapshotTask | undefined): boolean {
  if (!task) return false;
  return task.status === "accepted" || (task.status === "archived" && task.archived_from === "accepted");
}

/**
 * Graphlib-inspired linear-time topological sort + deterministic cycle path extraction.
 * Direction: if task A depends on dependency B, B precedes A in topological_order.
 */
export function analyzeDependencyGraph(
  tasks: SnapshotTask[],
  dependencies: SnapshotDependency[],
): GraphAnalysis {
  const taskIds = new Set(tasks.map((t) => t.id));
  const depsByTask: Record<string, string[]> = {};
  const dependentsByTask: Record<string, string[]> = {};
  const inDegree = new Map<string, number>();

  for (const t of tasks) {
    depsByTask[t.id] = [];
    dependentsByTask[t.id] = [];
    inDegree.set(t.id, 0);
  }

  for (const e of dependencies) {
    if (!taskIds.has(e.task_id) || !taskIds.has(e.dependency_id)) continue;
    if (!depsByTask[e.task_id].includes(e.dependency_id)) {
      depsByTask[e.task_id].push(e.dependency_id);
      dependentsByTask[e.dependency_id].push(e.task_id);
      inDegree.set(e.task_id, (inDegree.get(e.task_id) ?? 0) + 1);
    }
  }

  // Deterministic Kahn's topological sort (tie-break by task_id ascending)
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  queue.sort();

  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    topoOrder.push(cur);
    const nexts = [...(dependentsByTask[cur] ?? [])].sort();
    for (const nxt of nexts) {
      const deg = (inDegree.get(nxt) ?? 1) - 1;
      inDegree.set(nxt, deg);
      if (deg === 0) {
        queue.push(nxt);
        queue.sort();
      }
    }
  }

  // Extract explicit cycle paths if any nodes were not visited
  const cycles: string[][] = [];
  if (topoOrder.length < tasks.length) {
    const visited = new Set<string>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const seenCycleKeys = new Set<string>();

    const dfs = (u: string) => {
      visited.add(u);
      onStack.add(u);
      stack.push(u);
      for (const v of depsByTask[u] ?? []) {
        if (!visited.has(v)) {
          dfs(v);
        } else if (onStack.has(v)) {
          const idx = stack.indexOf(v);
          const cycle = [...stack.slice(idx), v];
          const key = [...cycle].sort().join("|");
          if (!seenCycleKeys.has(key)) {
            seenCycleKeys.add(key);
            cycles.push(cycle);
          }
        }
      }
      stack.pop();
      onStack.delete(u);
    };

    for (const t of tasks) {
      if (!visited.has(t.id)) dfs(t.id);
    }
  }

  // Compute critical downstream depth (how many downstream stages depend on this task)
  const criticalDepth: Record<string, number> = {};
  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const id = topoOrder[i];
    let maxChild = 0;
    for (const child of dependentsByTask[id] ?? []) {
      maxChild = Math.max(maxChild, 1 + (criticalDepth[child] ?? 0));
    }
    criticalDepth[id] = maxChild;
  }
  for (const t of tasks) {
    if (criticalDepth[t.id] === undefined) criticalDepth[t.id] = 0;
  }

  return {
    topological_order: topoOrder,
    has_cycle: cycles.length > 0,
    cycles,
    critical_depth: criticalDepth,
    dependencies_by_task: depsByTask,
    dependents_by_task: dependentsByTask,
  };
}

function isDeferredOrPaused(task: SnapshotTask): boolean {
  const hay = `${task.title} ${task.executor} ${task.note} ${task.description}`.toLowerCase();
  return (
    /\bdeferred\b/.test(`${task.title} ${task.executor} ${task.note}`.toLowerCase()) ||
    /\bpost-launch\b/.test(hay) ||
    /\bseparate owner commission required\b/.test(hay) ||
    /\bpreserve paused\b/.test(hay) ||
    /\bafter website completion\b/.test(hay) ||
    /\bafter backend completion\b/.test(hay) ||
    /\bhold neuralsynch public pricing\b/.test(hay) ||
    /\bdefer until owner installation\b/.test(hay) ||
    /\bsentry diagnostic pilot\b/.test(hay) ||
    /\bai operating protocol\b/.test(hay) ||
    /\baxiom live text-interaction\b/.test(hay)
  );
}

/**
 * Recognizes one-off historical session handoffs, Oct 19-20 qualification fixtures,
 * superseded PR31/PR32/Bolt homepage tasks, and explicitly absorbed handovers so they
 * never pollute live executable recommendations or masquerade as launch blockers.
 */
export function isHistoricalHandoffOrSuperseded(task: SnapshotTask): boolean {
  const hay = `${task.title} ${task.description} ${task.note}`.toLowerCase();
  return (
    /\b(2026-10-19|2026-10-20)\b/.test(hay) ||
    /\bcheckpoint see2it task secretary build to substrate before new codex chat\b/.test(hay) ||
    /\bowner stop handoff\b/.test(hay) ||
    /\b(pr31|pr32|former pr31|cinematic homepage|bolt preview|logo by 50%|retry storm|repair recheck)\b/.test(hay) ||
    /\brestore owner.?s real neuralsynch intelligence in multai qa\b/.test(hay) ||
    /\bcomplete approved neuralsynch home and remaining figma\b/.test(hay) ||
    /\bbuild neuralsynch homepage with expandable\b/.test(hay) ||
    /\breplace neuralsynch browser favicon\b/.test(hay) ||
    /\bhandover to antigravity,\s*existing task 767952d2\b/.test(hay)
  );
}

/**
 * Beads + Paperclip deterministic readiness partitioning, blocker classification,
 * and explainable priority ranking. Zero LLM calls.
 */
export function evaluateTasks(
  snapshot: TaskmasterSnapshot,
  nowIso?: string,
): {
  graph: GraphAnalysis;
  evaluated: EvaluatedTask[];
  recommended_next: EvaluatedTask[];
  active_in_progress: EvaluatedTask[];
  awaiting_owner_acceptance: EvaluatedTask[];
  blocked_or_attention: EvaluatedTask[];
  deferred_items: EvaluatedTask[];
  administrative_dependency_reconciliation: AdministrativeDependencyEntry[];
} {
  const nowMs = Date.parse(nowIso ?? snapshot.captured_at ?? new Date().toISOString());
  const taskById = new Map<string, SnapshotTask>(snapshot.tasks.map((t) => [t.id, t]));
  const activeRoutes = new Set(
    snapshot.executor_routes
      .filter((r) => r.enabled)
      .map((r) => r.executor.toLowerCase()),
  );
  const graph = analyzeDependencyGraph(snapshot.tasks, snapshot.dependencies);

  const evaluated: EvaluatedTask[] = snapshot.tasks.map((t) => {
    const deps = (graph.dependencies_by_task[t.id] ?? [])
      .map((id) => taskById.get(id))
      .filter((x): x is SnapshotTask => Boolean(x));
    const unacceptedDeps = deps
      .filter((d) => !isDependencyAccepted(d))
      .map((d) => ({ id: d.id, title: d.title, status: d.status }));
    const allUnacceptedDepsCompleted = unacceptedDeps.length > 0 &&
      unacceptedDeps.every((d) => d.status === "reported_complete" || d.status === "verified");
    const taskIsCompletedStatus = t.status === "reported_complete" || t.status === "verified";
    const historicalSuperseded = isHistoricalHandoffOrSuperseded(t);

    const updatedMs = Date.parse(t.updated_at);
    const staleDays = Number.isFinite(updatedMs)
      ? Math.max(0, Math.floor((nowMs - updatedMs) / 86400000))
      : 0;

    const routeQualified = activeRoutes.has(t.executor.toLowerCase());
    const blockers: BlockerDetail[] = [];

    if (t.attempts_uncertain > 0 || t.attempts_pending > 0) {
      blockers.push({
        category: "uncertain_attempt_recovery",
        summary: `${t.attempts_uncertain} uncertain and ${t.attempts_pending} pending execution attempt(s) require Owner reconciliation before continuing.`,
      });
    }
    if (unacceptedDeps.length > 0) {
      if (taskIsCompletedStatus && allUnacceptedDepsCompleted) {
        blockers.push({
          category: "dependency_administrative_acceptance_lag",
          summary: `Upstream prerequisite(s) are already reported_complete/verified (${unacceptedDeps.map((d) => d.id.slice(0, 8)).join(", ")}); administrative Owner acceptance sequence only (not a technical blocker).`,
          blocking_task_ids: unacceptedDeps.map((d) => d.id),
          administrative_acceptance_lag: true,
        });
      } else {
        blockers.push({
          category: "dependency_unaccepted",
          summary: allUnacceptedDepsCompleted
            ? `Upstream prerequisite(s) are reported_complete/verified but not yet Owner-accepted (ns_commitment.control_v1 enforces accepted prerequisite).`
            : `Blocked by ${unacceptedDeps.length} unaccepted prerequisite task(s) (ns_commitment.control_v1 enforces accepted prerequisite).`,
          blocking_task_ids: unacceptedDeps.map((d) => d.id),
          administrative_acceptance_lag: allUnacceptedDepsCompleted,
        });
      }
    }
    if (t.status === "blocked") {
      blockers.push({
        category: "explicit_blocker",
        summary: t.note ? t.note.slice(0, 200) : "Explicitly marked blocked in canonical ledger.",
      });
    }
    if (taskIsCompletedStatus) {
      blockers.push({
        category: "awaiting_independent_review_or_acceptance",
        summary: `Status is ${t.status} (${t.evidence_count} evidence row(s)); requires independent Owner review/acceptance, not re-execution.`,
      });
    }
    if (isDeferredOrPaused(t) && !["accepted", "archived", "reported_complete", "verified"].includes(t.status)) {
      blockers.push({
        category: "owner_decision_or_pause",
        summary: "Marked deferred, paused, hold, or post-launch; requires explicit Owner activation.",
      });
    }
    if (historicalSuperseded && !["accepted", "archived"].includes(t.status)) {
      blockers.push({
        category: "historical_superseded_candidate",
        summary: "Historical Oct/Nov handoff, fixture, or superseded task; recommend Owner archive/reconciliation rather than execution.",
      });
    }
    if (!routeQualified && !["accepted", "archived", "reported_complete", "verified"].includes(t.status)) {
      blockers.push({
        category: "unrouted_executor",
        summary: `Executor "${t.executor}" has no enabled OAuth executor_routes mapping; automatic inbox delivery is unavailable until assigned to a routed executor.`,
      });
    }
    if (t.status === "in_progress" && staleDays >= 7) {
      blockers.push({
        category: "stale_in_progress",
        summary: `Marked in_progress with no ledger update for ${staleDays} day(s); recommend reconciliation check.`,
      });
    }

    let readiness: ReadinessBucket;
    if (t.status === "archived") {
      readiness = "archived";
    } else if (t.status === "accepted") {
      readiness = "accepted";
    } else if (t.attempts_uncertain > 0 || t.attempts_pending > 0) {
      readiness = "uncertain_needs_reconciliation";
    } else if (t.status === "blocked") {
      readiness = "blocked_explicit";
    } else if (t.status === "reported_complete" || t.status === "verified") {
      readiness = "awaiting_verification_or_acceptance";
    } else if (unacceptedDeps.length > 0) {
      readiness = "blocked_by_dependency";
    } else if (isDeferredOrPaused(t)) {
      readiness = "deferred_or_paused";
    } else if (t.status === "in_progress") {
      readiness = "in_progress";
    } else {
      readiness = "eligible_ready";
    }

    const executableNow = readiness === "eligible_ready";
    const factors: string[] = [];
    let score = 0;

    if (executableNow) {
      if (t.priority === "P0") {
        score += 100;
        factors.push("P0 priority (+100)");
      } else if (t.priority === "P1") {
        score += 60;
        factors.push("P1 priority (+60)");
      } else if (t.priority === "P2") {
        score += 20;
        factors.push("P2 priority (+20)");
      } else {
        score += 30;
        factors.push("Unprioritized default (+30)");
      }

      const depth = graph.critical_depth[t.id] ?? 0;
      if (depth > 0) {
        const bonus = depth * 25;
        score += bonus;
        factors.push(`Unblocks ${depth} downstream dependency depth (+${bonus})`);
      }

      if (routeQualified) {
        score += 15;
        factors.push(`Qualified routed executor ${t.executor} (+15)`);
      }

      if (/launch|before neuralsynch launch|shutdown|mvp|one-click|taskmaster/i.test(`${t.title} ${t.description}`)) {
        score += 20;
        factors.push("Launch/foundation milestone signal (+20)");
      }

      if (t.evidence_count > 0) {
        score += 10;
        factors.push(`Active prior evidence (${t.evidence_count} rows, +10)`);
      }

      if (historicalSuperseded) {
        score -= 150;
        factors.push("Historical handoff/fixture — deprioritized for Owner reconciliation (-150)");
      }
    } else {
      factors.push(`Not executable now (${readiness})`);
    }

    return {
      id: t.id,
      title: t.title,
      project: t.project,
      executor: t.executor,
      route_qualified: routeQualified,
      status: t.status,
      priority: t.priority,
      version: t.version,
      evidence_count: t.evidence_count,
      readiness,
      executable_now: executableNow,
      rank_score: score,
      rank_factors: factors,
      critical_path_depth: graph.critical_depth[t.id] ?? 0,
      unaccepted_dependencies: unacceptedDeps,
      dependents_count: (graph.dependents_by_task[t.id] ?? []).length,
      blockers,
      updated_at: t.updated_at,
      stale_days: staleDays,
    };
  });

  const byScoreDesc = (a: EvaluatedTask, b: EvaluatedTask) =>
    b.rank_score - a.rank_score ||
    b.critical_path_depth - a.critical_path_depth ||
    b.updated_at.localeCompare(a.updated_at) ||
    a.id.localeCompare(b.id);

  const recommendedNext = evaluated
    .filter((t) =>
      t.readiness === "eligible_ready" &&
      !t.blockers.some((b) => b.category === "historical_superseded_candidate")
    )
    .sort(byScoreDesc);
  const activeInProgress = evaluated.filter((t) => t.readiness === "in_progress").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const awaitingAcceptance = evaluated.filter((t) => t.readiness === "awaiting_verification_or_acceptance").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const blockedOrAttention = evaluated.filter((t) =>
    t.readiness === "blocked_explicit" ||
    t.readiness === "blocked_by_dependency" ||
    t.readiness === "uncertain_needs_reconciliation"
  ).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const deferredItems = evaluated.filter((t) => t.readiness === "deferred_or_paused");

  // Surface administrative dependency discrepancies clearly (completed upstream tasks waiting on formal Owner acceptance,
  // or legacy deferral holds like Segment 6 1a2e8f5c / 05ff973d depending on historical Figma 664b3ba2).
  const adminReconciliation: AdministrativeDependencyEntry[] = [];
  for (const t of evaluated) {
    if (t.readiness === "archived" || t.readiness === "accepted") continue;
    const completedUnacc = t.unaccepted_dependencies.filter((d) =>
      d.status === "reported_complete" || d.status === "verified"
    );
    if (completedUnacc.length > 0) {
      adminReconciliation.push({
        task_id: t.id,
        title: t.title,
        status: t.status,
        unaccepted_completed_dependencies: completedUnacc,
        resolution: t.status === "reported_complete" || t.status === "verified"
          ? `Both upstream prerequisite (${completedUnacc.map((d) => d.id.slice(0, 8)).join(", ")}) and this task are already ${t.status}. Owner accepting in dependency order resolves the administrative chain.`
          : `Upstream engineering (${completedUnacc.map((d) => d.id.slice(0, 8)).join(", ")}) is already reported_complete; formal Owner acceptance unblocks this task in ns_commitment.control_v1.`,
      });
    } else if (
      t.id.startsWith("05ff973d") &&
      t.unaccepted_dependencies.some((d) => d.id.startsWith("664b3ba2"))
    ) {
      adminReconciliation.push({
        task_id: t.id,
        title: t.title,
        status: t.status,
        unaccepted_completed_dependencies: t.unaccepted_dependencies,
        resolution: "Linked to historical Nov 2 Figma task 664b3ba2; Owner may reconcile or detach obsolete Figma dependency so Owner experience qualification aligns with Segment 7.",
      });
    } else if (
      t.id.startsWith("1a2e8f5c") &&
      t.status === "blocked" &&
      t.evidence_count >= 4
    ) {
      adminReconciliation.push({
        task_id: t.id,
        title: t.title,
        status: t.status,
        unaccepted_completed_dependencies: [],
        resolution: "Legacy Dec 15 deferral block superseded by Owner Dec 22 revised Segment 6 directive and live Taskmaster v1.0 verification (provisional acceptance); kept blocked in ledger pending Owner formal reconciliation/acceptance.",
      });
    }
  }

  return {
    graph,
    evaluated,
    recommended_next: recommendedNext,
    active_in_progress: activeInProgress,
    awaiting_owner_acceptance: awaitingAcceptance,
    blocked_or_attention: blockedOrAttention,
    deferred_items: deferredItems,
    administrative_dependency_reconciliation: adminReconciliation,
  };
}

/**
 * Concord-inspired deterministic overlap / duplicate cluster detector across non-archived tasks.
 * Combines token Jaccard similarity with explicit canonical workstream grouping so differently worded
 * duplicate/overlapping assignments (e.g., PR31/PR32/Bolt homepage, See2It Taskmaster, Pricing/Hold,
 * Multai/Unified Dashboards, Customer Service/Support) are reliably surfaced for Owner reconciliation.
 */
export function detectOverlaps(tasks: SnapshotTask[], threshold = 0.42): OverlapCluster[] {
  const active = tasks.filter((t) => t.status !== "archived");
  const tokenMap = new Map<string, string[]>(active.map((t) => [t.id, normalizeTokens(t.title)]));
  const clusters: OverlapCluster[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const tokA = tokenMap.get(a.id) ?? [];
      const tokB = tokenMap.get(b.id) ?? [];
      const { score, shared } = jaccardSimilarity(tokA, tokB);
      if (score >= threshold && shared.length >= 2) {
        const key = [a.id, b.id].sort().join("|");
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          clusters.push({
            task_ids: [a.id, b.id],
            titles: [a.title, b.title],
            shared_tokens: shared,
            similarity: score,
            reason: `Shared domain tokens (${shared.join(", ")}) with Jaccard ${score}`,
          });
        }
      }
    }
  }

  // Canonical multi-task workstream overlap clusters (only emitted when >= 2 active tasks match)
  const workstreams: Array<{ name: string; pattern: RegExp; reason: string }> = [
    {
      name: "legacy-homepage-pr31-bolt",
      pattern: /\b(pr31|pr32|cinematic homepage|bolt preview|homepage with expandable|remaining figma page designs)\b/i,
      reason: "Overlapping Oct/Nov website homepage, Figma, and Bolt PR31/PR32 staging tasks",
    },
    {
      name: "see2it-task-secretary-taskmaster",
      pattern: /\b(see2it taskmaster|one-click conversational assignment|executor notification and acknowledgment|conversational task secretary continuity|checkpoint see2it task secretary)\b/i,
      reason: "Coordinated or superseded See2It Task Secretary / Taskmaster workstream tasks (Segment 6)",
    },
    {
      name: "pricing-and-commercial-hold",
      pattern: /\b(subscription pricing|public pricing and enrollment)\b/i,
      reason: "Coordinated commercial pricing analysis and public pricing release gate",
    },
    {
      name: "customer-service-and-operating-protocol",
      pattern: /\b(ai operating protocol|ai-mediated customer support)\b/i,
      reason: "Coordinated deferred Customer Service / AI Operating Protocol operational reference blueprint",
    },
    {
      name: "unified-dashboard-and-capacity",
      pattern: /\b(unify multai and neuralsynch dashboard|capacity consumption and intelligence growth dashboard)\b/i,
      reason: "Overlapping Multai / NeuralSynch subscriber dashboard & capacity visibility tasks",
    },
    {
      name: "continuity-segment3-handover",
      pattern: /\b(foundation segment 3|session intelligence & task continuity — stage 3|native cross-provider continuity acceptance)\b/i,
      reason: "Segment 3 continuity commission and Dec 20 absorbed legacy Codex continuity tasks",
    },
  ];

  for (const ws of workstreams) {
    const matched = active.filter((t) => ws.pattern.test(`${t.title} ${t.note}`));
    if (matched.length >= 2) {
      const ids = matched.map((m) => m.id).sort();
      const pairKey = ids.join("|");
      if (!seenPairs.has(pairKey)) {
        seenPairs.add(pairKey);
        clusters.push({
          task_ids: matched.map((m) => m.id),
          titles: matched.map((m) => m.title),
          shared_tokens: [ws.name],
          similarity: 0.75,
          reason: ws.reason,
        });
      }
    }
  }

  return clusters.sort((x, y) => y.similarity - x.similarity || y.task_ids.length - x.task_ids.length);
}

/**
 * Deterministic qualified executor recommender (never hallucinates unqualified routes).
 */
export function recommendExecutor(
  title: string,
  description: string,
  routes: SnapshotExecutorRoute[],
): { executor: string; route_qualified: boolean; rationale: string } {
  const enabled = routes.filter((r) => r.enabled);
  const byName = new Map(enabled.map((r) => [r.executor.toLowerCase(), r]));
  const hay = `${title} ${description}`.toLowerCase();

  let preferred = "Antigravity";
  let reason = "Default engineering executor with live SQL/MCP/Companion verification environment.";

  if (/\b(figma|design|copy|editorial|brand|pricing|strategy|creative|ux|mockup)\b/.test(hay)) {
    preferred = "ChatGPT";
    reason = "Matches product design, copy, creative direction, and Owner strategy collaboration role.";
  } else if (/\b(audit|independent review|governance algorithm|security review|user guide|glossary|documentation)\b/.test(hay)) {
    preferred = "Claude";
    reason = "Matches independent read-only audit, governance investigation, and documentation role.";
  } else if (/\b(codex|bolt|pr31|pr32|legacy codex)\b/.test(hay)) {
    preferred = "Codex";
    reason = "Matches existing Codex engineering continuity and delivery route.";
  } else if (/\b(sql|migration|mcp|companion|chrome|extension|supabase|deno|effectiveness|cie|taskmaster|see2it|build your bank|backend|api)\b/.test(hay)) {
    preferred = "Antigravity";
    reason = "Matches full-stack NeuralSynch SQL, MCP, Companion, and live qualification environment.";
  }

  const route = byName.get(preferred.toLowerCase());
  return {
    executor: route ? route.executor : preferred,
    route_qualified: Boolean(route),
    rationale: route
      ? `${reason} Verified active OAuth delivery route (${route.oauth_client_id.slice(0, 8)}).`
      : `${reason} Note: no enabled OAuth executor_routes mapping found yet; manual delivery required.`,
  };
}

/**
 * Read-only evidence-based ledger auditor (Owner-agreed PM v924/v925 & 1a2e8f5c v5).
 * NEVER mutates, closes, archives, or accepts any task.
 */
export function auditLedger(snapshot: TaskmasterSnapshot, nowIso?: string): {
  summary_counts: Record<AuditCategory, number> & { total_evaluated: number; archived_excluded: number };
  launch_tier_counts: Record<LaunchStageTier, number>;
  administrative_dependency_reconciliation: AdministrativeDependencyEntry[];
  audited_tasks: AuditedTask[];
  duplicate_clusters: OverlapCluster[];
  launch_critical_recommendations: AuditedTask[];
  segment_7_focus_tasks: AuditedTask[];
  preserved_future_blueprints: Array<{ initiative: string; status: string; references: string[] }>;
  read_only_guarantee: string;
} {
  const { evaluated, administrative_dependency_reconciliation } = evaluateTasks(snapshot, nowIso);
  const overlaps = detectOverlaps(snapshot.tasks, 0.38);
  const dupMap = new Map<string, Set<string>>();
  for (const c of overlaps) {
    for (const id of c.task_ids) {
      if (!dupMap.has(id)) dupMap.set(id, new Set());
      for (const other of c.task_ids) {
        if (other !== id) dupMap.get(id)!.add(other);
      }
    }
  }

  const taskById = new Map(snapshot.tasks.map((t) => [t.id, t]));
  const counts: Record<AuditCategory, number> = {
    likely_done_awaiting_owner_acceptance: 0,
    mostly_done_remaining_delta: 0,
    modified_or_superseded: 0,
    blocked_or_deferred: 0,
    open_launch_critical: 0,
    open_standard: 0,
  };
  const tierCounts: Record<LaunchStageTier, number> = {
    segment_7_current_priority: 0,
    genuine_post_segment7_launch_blocker: 0,
    commercial_polish_and_docs: 0,
    completed_or_provisionally_accepted_awaiting_owner: 0,
    duplicate_or_superseded_for_owner_cleanup: 0,
    deferred_post_launch_or_future_blueprint: 0,
  };

  let archivedExcluded = 0;
  const audited: AuditedTask[] = [];

  for (const ev of evaluated) {
    if (ev.readiness === "archived") {
      archivedExcluded++;
      continue;
    }
    const raw = taskById.get(ev.id)!;
    const text = `${ev.title} ${raw.description} ${raw.note}`.toLowerCase();
    const relatedDups = [...(dupMap.get(ev.id) ?? [])];
    const unaccDepIds = ev.unaccepted_dependencies.map((d) => d.id);

    let category: AuditCategory;
    let launchTier: LaunchStageTier;
    let rationale: string;
    let ownerAction: string;

    if (ev.status === "reported_complete" || ev.status === "verified") {
      if (isHistoricalHandoffOrSuperseded(raw)) {
        category = "modified_or_superseded";
        launchTier = "duplicate_or_superseded_for_owner_cleanup";
        rationale = `Reported complete (${ev.evidence_count} evidence row(s)); historical Oct/Nov website, PR31, or incident task superseded by current foundation commissions.`;
        ownerAction = "Review and explicitly accept or archive to clean ledger backlog.";
      } else {
        category = "likely_done_awaiting_owner_acceptance";
        launchTier = "completed_or_provisionally_accepted_awaiting_owner";
        const adminLag = ev.blockers.some((b) => b.category === "dependency_administrative_acceptance_lag");
        rationale = adminLag
          ? `Status is ${ev.status} (v${ev.version}, ${ev.evidence_count} evidence row(s)); upstream dependency is also completed — administrative Owner acceptance sequence only.`
          : `Status is ${ev.status} (v${ev.version}, ${ev.evidence_count} evidence row(s), last updated ${ev.updated_at.slice(0, 10)}); awaits explicit Owner review & formal acceptance.`;
        ownerAction = unaccDepIds.length > 0
          ? `Accept upstream completed prerequisite(s) (${unaccDepIds.map((x) => x.slice(0, 8)).join(", ")}) then record formal Owner acceptance.`
          : "Review verified evidence and explicitly record formal Owner acceptance (or note any follow-on delta).";
      }
    } else if (isHistoricalHandoffOrSuperseded(raw)) {
      category = "modified_or_superseded";
      launchTier = "duplicate_or_superseded_for_owner_cleanup";
      rationale = `Historical Oct/Nov/early-Dec handoff, fixture, absorbed handover, or Figma/PR31 task (${ev.status}, v${ev.version}, stale ${ev.stale_days}d) superseded by Dec 2026 foundation sequence.`;
      ownerAction = "Confirm superseded and explicitly archive or close during Owner ledger cleanup (not an active launch blocker).";
    } else if (
      /\b(see2it taskmaster|one-click conversational assignment|executor notification and acknowledgment)\b/.test(text)
    ) {
      category = "mostly_done_remaining_delta";
      launchTier = "completed_or_provisionally_accepted_awaiting_owner";
      rationale = ev.status === "blocked"
        ? `Segment 6 See2It Taskmaster v1.0 deployed & live-verified (v${ev.version}, ${ev.evidence_count} evidence row(s)); legacy Dec 15 deferral block kept untouched pending Owner formal reconciliation/acceptance.`
        : `Substantially delivered via Segment 6 Taskmaster v1.0 (v${ev.version}, ${ev.evidence_count} evidence row(s), status=${ev.status}); optional subscriber UI publication / formal acceptance remains.`;
      ownerAction = ev.status === "blocked"
        ? "Lift superseded Dec 15 deferral hold and record formal Segment 6 Owner acceptance after ongoing operational verification."
        : "Review live Segment 6 verification evidence and record Owner acceptance (or specify remaining subscriber UI delta).";
    } else if (
      /\b(duplicate neuralsynch dock icon|minimize subscriber ai connection setup friction|complete and qualify existing owner neuralsynch experience|independent ai governance algorithms investigation)\b/.test(text)
    ) {
      category = "open_launch_critical";
      launchTier = "segment_7_current_priority";
      rationale = `Active Segment 7 Companion / Owner installation / cross-AI qualification item (${ev.priority ?? "P1"}, status=${ev.status}, executor=${ev.executor}).`;
      ownerAction = unaccDepIds.length > 0
        ? `Reconcile obsolete upstream prerequisite (${unaccDepIds.map((x) => x.slice(0, 8)).join(", ")}) and verify within Segment 7 Owner installation completion.`
        : "Complete and live-verify within Foundation Segment 7 (Cognition Companion & Owner installation experience).";
    } else if (
      ev.readiness === "blocked_explicit" ||
      ev.readiness === "deferred_or_paused" ||
      ev.readiness === "uncertain_needs_reconciliation"
    ) {
      category = "blocked_or_deferred";
      launchTier = "deferred_post_launch_or_future_blueprint";
      rationale = ev.blockers.map((b) => `[${b.category}] ${b.summary}`).join(" | ");
      ownerAction = ev.id.startsWith("de9b86b1")
        ? "Keep blocked v306 per Owner governance rule until Owner completes signed MATRIX.md verdict."
        : /\b(ai operating protocol|sentry diagnostic pilot)\b/.test(text)
        ? "Preserve Customer Service / Operational Reference blueprint; do NOT start engineering until after Segment 7 & explicit Owner activation."
        : "Keep deferred/held until Owner explicitly activates after Segment 7 / commercial gates.";
    } else if (
      /\b(build your bank|feature #29|deno deploy shutdown|migrate neuralsynch mcp|revised subscription pricing|unapproved subscriber lockouts|prevent duplicate classifier expenditure)\b/.test(ev.title.toLowerCase())
    ) {
      category = "open_launch_critical";
      launchTier = "genuine_post_segment7_launch_blocker";
      rationale = `Genuine post-Segment 7 commercial launch blocker (${ev.priority ?? "P1"}, status=${ev.status}, executor=${ev.executor}, ${ev.evidence_count} evidence row(s)) gating public launch, infrastructure continuity, or cost safety.`;
      ownerAction = "Sequence immediately after Foundation Segment 7 completion via Intelligent See2It (do not divert into this during Segment 7).";
    } else if (
      /\b(unify multai and neuralsynch dashboard|capacity consumption and intelligence growth|complete axiom modal|user guide and substrate glossary|double focus border)\b/.test(text)
    ) {
      category = "open_standard";
      launchTier = "commercial_polish_and_docs";
      rationale = `Pre-launch subscriber experience, dashboard visibility, or documentation deliverable (${ev.priority ?? "P1"}, status=${ev.status}, executor=${ev.executor}).`;
      ownerAction = "Schedule in commercial launch polish wave following core Segment 8 blockers.";
    } else {
      category = "open_standard";
      launchTier = /\b(follow-on|soc 2|commercial video|stripe data pipeline|email and text delivery)\b/.test(text)
        ? "deferred_post_launch_or_future_blueprint"
        : "commercial_polish_and_docs";
      rationale = `Open non-blocking or standing item (${ev.priority ?? "unprioritized"}, status=${ev.status}, ${ev.evidence_count} evidence row(s), ${unaccDepIds.length} unaccepted dep(s)).`;
      ownerAction = /\breuse-first refinement standard\b/.test(text)
        ? "Standing engineering policy — keep as active governance reference rather than an executable ticket."
        : "Keep queued behind genuine launch blockers; reassess after commercial launch readiness.";
    }

    counts[category]++;
    tierCounts[launchTier]++;
    audited.push({
      id: ev.id,
      title: ev.title,
      project: ev.project,
      executor: ev.executor,
      status: ev.status,
      priority: ev.priority,
      version: ev.version,
      evidence_count: ev.evidence_count,
      readiness: ev.readiness,
      audit_category: category,
      launch_stage_tier: launchTier,
      audit_rationale: rationale,
      recommended_owner_action: ownerAction,
      related_duplicate_ids: relatedDups,
      unaccepted_dependency_ids: unaccDepIds,
      updated_at: ev.updated_at,
    });
  }

  const pVal = (p: string | null) => (p === "P0" ? 0 : p === "P1" ? 1 : 2);
  const sortLaunch = (a: AuditedTask, b: AuditedTask) =>
    pVal(a.priority) - pVal(b.priority) ||
    a.unaccepted_dependency_ids.length - b.unaccepted_dependency_ids.length ||
    b.updated_at.localeCompare(a.updated_at);

  const segment7Focus = audited
    .filter((a) => a.launch_stage_tier === "segment_7_current_priority")
    .sort(sortLaunch);

  const launchCritical = audited
    .filter((a) => a.launch_stage_tier === "genuine_post_segment7_launch_blocker")
    .sort(sortLaunch);

  return {
    summary_counts: {
      ...counts,
      total_evaluated: audited.length,
      archived_excluded: archivedExcluded,
    },
    launch_tier_counts: tierCounts,
    administrative_dependency_reconciliation,
    audited_tasks: audited,
    duplicate_clusters: overlaps,
    launch_critical_recommendations: launchCritical,
    segment_7_focus_tasks: segment7Focus,
    preserved_future_blueprints: [
      {
        initiative: "Customer Service & AI Operational Reference",
        status: "deferred_blueprint_preserved_do_not_start",
        references: [
          "See2It 9861e143-e234-4b10-a7c1-4dfd85869446 (AI Operating Protocol + Dec 19 Operational Reference)",
          "See2It 7dba2727-72f3-45f9-8f27-a761bbe7eabb (Sentry diagnostic pilot — AI-mediated customer support)",
          "PM next_action subscriber-operational-reference-product-education-and-support",
        ],
      },
      {
        initiative: "Suggest an Improvement",
        status: "deferred_blueprint_preserved_do_not_start",
        references: [
          "Owner Dec 22 directive: preserve blueprint for subsequent post-launch / post-Segment 7 implementation; zero engineering started",
        ],
      },
      {
        initiative: "Intelligent Organic Marketing",
        status: "deferred_blueprint_preserved_do_not_start",
        references: [
          "Substrate decision fbbd237a-db0f-497a-a6ba-66f88c3af770 (Nov 30 organic multi-platform product-launch strategy)",
          "Owner Dec 22 directive: preserve blueprint for subsequent implementation; zero engineering started",
        ],
      },
    ],
    read_only_guarantee: "Read-only evidence audit. Zero tasks were closed, archived, accepted, reassigned, or mutated. All ledger status changes require explicit Owner action.",
  };
}
