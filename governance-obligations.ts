// NeuralSynch Declarative Ordering & Obligations-Owed DFA Monitor
// Pattern adapted from ContrAgent (Apache-2.0, ALTLf assume/guarantee & guard_finish pattern)
// implemented natively in zero-dependency TypeScript for microsecond resident checks (Closes D5 / R3).

export interface OrderingRule {
  step: string;
  before: string;
}

export interface ObligationSpec {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  required_evidence_kind: string;
  summary: string;
}

export interface TraceEvent {
  step: string;
  at: number;
  actor: string;
  obligation_id?: string;
  evidence_digest?: string;
  is_acknowledgment_only?: boolean;
}

export interface SpecValidationResult {
  valid: boolean;
  errors: string[];
}

export interface GuardResult {
  allowed: boolean;
  reason: string;
  violated_rule?: OrderingRule;
  unfulfilled_obligations?: ObligationSpec[];
}

// Static specification check (Test 13): rejects cycles and self-loops before runtime.
export function validateOrderingSpec(rules: readonly OrderingRule[]): SpecValidationResult {
  const errors: string[] = [];
  const adj = new Map<string, Set<string>>();
  const indeg = new Map<string, number>();

  for (const r of rules) {
    const a = r.step?.trim();
    const b = r.before?.trim();
    if (!a || !b) {
      errors.push("empty_step_name");
      continue;
    }
    if (a === b) {
      errors.push(`self_loop_unsatisfiable:${a}`);
      continue;
    }
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    if (!indeg.has(a)) indeg.set(a, 0);
    if (!indeg.has(b)) indeg.set(b, 0);
    if (!adj.get(a)!.has(b)) {
      adj.get(a)!.add(b);
      indeg.set(b, (indeg.get(b) ?? 0) + 1);
    }
  }

  // Kahn's topological sort to detect any ordering cycle
  const queue: string[] = [];
  for (const [node, deg] of indeg.entries()) {
    if (deg === 0) queue.push(node);
  }
  let visited = 0;
  while (queue.length > 0) {
    const u = queue.shift()!;
    visited++;
    for (const v of adj.get(u) ?? []) {
      const next = (indeg.get(v) ?? 0) - 1;
      indeg.set(v, next);
      if (next === 0) queue.push(v);
    }
  }
  if (visited !== indeg.size) {
    errors.push("ordering_cycle_detected");
  }
  return { valid: errors.length === 0, errors };
}

export class GovernanceObligationMonitor {
  private readonly rules: readonly OrderingRule[];
  private readonly completedSteps = new Set<string>();
  private readonly owed = new Map<string, ObligationSpec>();
  private readonly fulfilled = new Map<string, { at: number; digest: string }>();
  private readonly ackOnlyAttempts = new Map<string, number>();

  constructor(rules: readonly OrderingRule[]) {
    const check = validateOrderingSpec(rules);
    if (!check.valid) {
      throw new Error(`Invalid governance ordering spec: ${check.errors.join(", ")}`);
    }
    this.rules = rules;
  }

  // Register an obligation that must be substantively discharged before guardFinish().
  recordObligation(spec: ObligationSpec): void {
    this.owed.set(spec.id, spec);
  }

  // guardBefore: verifies all declared prerequisite steps have completed prior to `step`.
  guardBefore(step: string): GuardResult {
    for (const rule of this.rules) {
      if (rule.before === step && !this.completedSteps.has(rule.step)) {
        return {
          allowed: false,
          reason: `ordering_violation:${rule.step}_required_before_${rule.before}`,
          violated_rule: rule,
        };
      }
    }
    return { allowed: true, reason: "ordering_satisfied" };
  }

  // guardAfter: advances DFA state and verifies obligation discharge (rejecting ack-only!).
  guardAfter(event: TraceEvent): GuardResult {
    const pre = this.guardBefore(event.step);
    if (!pre.allowed) return pre;

    if (event.obligation_id && this.owed.has(event.obligation_id)) {
      if (event.is_acknowledgment_only || !event.evidence_digest || event.evidence_digest.trim().length < 16) {
        this.ackOnlyAttempts.set(
          event.obligation_id,
          (this.ackOnlyAttempts.get(event.obligation_id) ?? 0) + 1,
        );
        return {
          allowed: false,
          reason: "acknowledgment_insufficient_obligation_remains_open",
          unfulfilled_obligations: this.getOpenObligations(),
        };
      }
      this.fulfilled.set(event.obligation_id, {
        at: event.at,
        digest: event.evidence_digest.trim(),
      });
    }

    this.completedSteps.add(event.step);
    return { allowed: true, reason: "step_recorded" };
  }

  // guardFinish: denies close-out if any high/critical obligation remains unfulfilled.
  guardFinish(includeMedium = false): GuardResult {
    const blocking = this.getOpenObligations().filter((o) =>
      o.severity === "critical" || o.severity === "high" || (includeMedium && o.severity === "medium")
    );
    if (blocking.length > 0) {
      return {
        allowed: false,
        reason: `obligations_still_owed:${blocking.length}`,
        unfulfilled_obligations: blocking,
      };
    }
    return { allowed: true, reason: "all_blocking_obligations_verified" };
  }

  getOpenObligations(): ObligationSpec[] {
    const out: ObligationSpec[] = [];
    for (const [id, spec] of this.owed.entries()) {
      if (!this.fulfilled.has(id)) out.push(spec);
    }
    return out;
  }

  getAckAttempts(obligationId: string): number {
    return this.ackOnlyAttempts.get(obligationId) ?? 0;
  }
}

export const DEFAULT_GOVERNANCE_ORDERING: readonly OrderingRule[] = [
  { step: "consult_substrate", before: "material_edit" },
  { step: "material_edit", before: "verify_evidence" },
  { step: "verify_evidence", before: "task_closeout" },
];
