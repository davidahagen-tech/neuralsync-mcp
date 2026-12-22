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
  | "explicit_blocker"
  | "uncertain_attempt_recovery"
  | "owner_decision_or_pause"
  | "awaiting_independent_review_or_acceptance"
  | "unrouted_executor"
  | "stale_in_progress";

export interface BlockerDetail {
  category: BlockerCategory;
  summary: string;
  blocking_task_ids?: string[];
}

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

export function isDependencyAccepted(task: SnapshotTask | undefined): boolean {
  if (!task) return false;
  return task.status === "accepted" || (task.status === "archived" && task.archived_from === "accepted");
}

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
  const hay = `${task.title} ${task.executor} ${task.note}`.toLowerCase();
  return (
    /\bdeferred\b/.test(hay) ||
    /\bpost-launch\b/.test(hay) ||
    /\bseparate owner commission required\b/.test(hay) ||
    /\bpreserve paused\b/.test(hay) ||
    /\bafter website completion\b/.test(hay) ||
    /\bafter backend completion\b/.test(hay) ||
    /\bhold neuralsynch public pricing\b/.test(hay)
  );
}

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
      blockers.push({
        category: "dependency_unaccepted",
        summary: `Blocked by ${unacceptedDeps.length} unaccepted prerequisite task(s) (ns_commitment.control_v1 enforces accepted prerequisite).`,
        blocking_task_ids: unacceptedDeps.map((d) => d.id),
      });
    }
    if (t.status === "blocked") {
      blockers.push({
        category: "explicit_blocker",
        summary: t.note ? t.note.slice(0, 200) : "Explicitly marked blocked in canonical ledger.",
      });
    }
    if (t.status === "reported_complete" || t.status === "verified") {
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

  const recommendedNext = evaluated.filter((t) => t.readiness === "eligible_ready").sort(byScoreDesc);
  const activeInProgress = evaluated.filter((t) => t.readiness === "in_progress").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const awaitingAcceptance = evaluated.filter((t) => t.readiness === "awaiting_verification_or_acceptance").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const blockedOrAttention = evaluated.filter((t) =>
    t.readiness === "blocked_explicit" ||
    t.readiness === "blocked_by_dependency" ||
    t.readiness === "uncertain_needs_reconciliation"
  ).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const deferredItems = evaluated.filter((t) => t.readiness === "deferred_or_paused");

  return {
    graph,
    evaluated,
    recommended_next: recommendedNext,
    active_in_progress: activeInProgress,
    awaiting_owner_acceptance: awaitingAcceptance,
    blocked_or_attention: blockedOrAttention,
    deferred_items: deferredItems,
  };
}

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

  return clusters.sort((x, y) => y.similarity - x.similarity);
}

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

export function auditLedger(snapshot: TaskmasterSnapshot, nowIso?: string): {
  summary_counts: Record<AuditCategory, number> & { total_evaluated: number; archived_excluded: number };
  audited_tasks: AuditedTask[];
  duplicate_clusters: OverlapCluster[];
  launch_critical_recommendations: AuditedTask[];
  read_only_guarantee: string;
} {
  const { evaluated } = evaluateTasks(snapshot, nowIso);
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
    let rationale: string;
    let ownerAction: string;

    if (
      ev.status === "reported_complete" ||
      ev.status === "verified"
    ) {
      if (/\b(pr31|former pr31|cinematic homepage|bolt preview|logo by 50%|retry storm|repair recheck)\b/.test(text)) {
        category = "modified_or_superseded";
        rationale = `Reported complete (${ev.evidence_count} evidence row(s)); historical Oct/Nov website or incident task superseded by current foundation commissions.`;
        ownerAction = "Review and explicitly accept or archive to clean ledger backlog.";
      } else {
        category = "likely_done_awaiting_owner_acceptance";
        rationale = `Status is ${ev.status} (v${ev.version}, ${ev.evidence_count} evidence row(s), last updated ${ev.updated_at.slice(0, 10)}); awaits explicit Owner review & acceptance.`;
        ownerAction = "Review attached evidence and explicitly record Owner acceptance (or return with specific delta).";
      }
    } else if (
      /\b(segment 3|segment 4|bidirectional cognitive ai|intelligent governance deviation|see2it taskmaster|executor notification and acknowledgment|one-click conversational assignment)\b/.test(text) ||
      (ev.evidence_count >= 5 && ev.status !== "blocked")
    ) {
      category = "mostly_done_remaining_delta";
      rationale = `Substantial recorded progress (v${ev.version}, ${ev.evidence_count} evidence row(s), status=${ev.status}); foundation engineering largely delivered or provisionally accepted with narrow remaining verification/acceptance delta.`;
      ownerAction = unaccDepIds.length > 0
        ? `Accept upstream prerequisite(s) (${unaccDepIds.map((x) => x.slice(0, 8)).join(", ")}) or record formal acceptance/closure of completed segment.`
        : "Review live qualification evidence and either accept completed scope or focus strictly on remaining delta.";
    } else if (
      /\b(2026-10-19|2026-10-20|pr31|pr32|cinematic homepage|checkpoint see2it|fresh chat after owner resumes|duplicate neuralsynch dock icon|favicon)\b/.test(text) ||
      (ev.status === "in_progress" && ev.stale_days > 30 && /\b(homepage|continuity acceptance|stage 3|classifier expenditure)\b/.test(text))
    ) {
      category = "modified_or_superseded";
      rationale = `Historical task (${ev.status}, v${ev.version}, stale ${ev.stale_days}d) superseded or overtaken by later Dec 2026 foundation work and current product direction.`;
      ownerAction = "Confirm whether superseded and explicitly archive or close during Owner ledger cleanup.";
    } else if (
      ev.readiness === "blocked_explicit" ||
      ev.readiness === "deferred_or_paused" ||
      ev.readiness === "uncertain_needs_reconciliation"
    ) {
      category = "blocked_or_deferred";
      rationale = ev.blockers.map((b) => `[${b.category}] ${b.summary}`).join(" | ");
      ownerAction = ev.id.startsWith("de9b86b1")
        ? "Keep blocked v306 per Owner governance rule until Owner completes signed MATRIX.md verdict."
        : "Keep deferred/blocked until Owner explicitly activates or resolves blocker.";
    } else if (
      ev.priority === "P0" ||
      /\b(build your bank|feature #29|deno deploy shutdown|migrate neuralsynch mcp|pricing|subscription pricing|minimize subscriber ai connection|axiom modal|user guide|unapproved subscriber lockouts|unify multai|capacity consumption|axiom live)\b/.test(text)
    ) {
      category = "open_launch_critical";
      rationale = `Launch-critical open work (${ev.priority ?? "P1"}, status=${ev.status}, executor=${ev.executor}, ${ev.evidence_count} evidence row(s)) directly gating commercial readiness or infrastructure continuity.`;
      ownerAction = unaccDepIds.length > 0
        ? `Resolve upstream prerequisite(s) (${unaccDepIds.map((x) => x.slice(0, 8)).join(", ")}) then schedule for execution.`
        : `Prioritize in post-Segment 6 launch sequence (verify executor route: ${ev.route_qualified ? "routed" : "needs routed executor"}).`;
    } else {
      category = "open_standard";
      rationale = `Open non-critical or follow-on item (${ev.priority ?? "unprioritized"}, status=${ev.status}, ${ev.evidence_count} evidence row(s), ${unaccDepIds.length} unaccepted dep(s)).`;
      ownerAction = "Keep queued behind launch-critical work; reassess after commercial launch readiness.";
    }

    counts[category]++;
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
      audit_rationale: rationale,
      recommended_owner_action: ownerAction,
      related_duplicate_ids: relatedDups,
      unaccepted_dependency_ids: unaccDepIds,
      updated_at: ev.updated_at,
    });
  }

  const launchCritical = audited
    .filter((a) => a.audit_category === "open_launch_critical")
    .sort((a, b) => {
      const pVal = (p: string | null) => (p === "P0" ? 0 : p === "P1" ? 1 : 2);
      return pVal(a.priority) - pVal(b.priority) || a.unaccepted_dependency_ids.length - b.unaccepted_dependency_ids.length || b.updated_at.localeCompare(a.updated_at);
    });

  return {
    summary_counts: {
      ...counts,
      total_evaluated: audited.length,
      archived_excluded: archivedExcluded,
    },
    audited_tasks: audited,
    duplicate_clusters: overlaps,
    launch_critical_recommendations: launchCritical,
    read_only_guarantee: "Read-only evidence audit. Zero tasks were closed, archived, accepted, reassigned, or mutated. All ledger status changes require explicit Owner action.",
  };
}
