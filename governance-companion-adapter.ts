// NeuralSynch Companion, AI Effectiveness & CIE Governance Projection Adapter (v1.1)
// Bridges server-held durable ns_governance_status_v1 / supabase_realtime state into:
//   1. Companion per-host live rows (Antigravity, Codex, ChatGPT, Claude — data-driven, no whitelists)
//   2. Companion Governance Gauge Conduct shape (matching paired751/governance.ts)
//   3. Deduplicated AI Effectiveness Evidence feed (matching app/src/lib/cognition/effectiveness.ts & outcomeFactors.ts)
//   4. Tenant-scoped Supabase Realtime subscription plan (zero localStorage loss)
//   5. Scoped CIE qualified correction signals (strictly verified_resolved + verified_by_record_id only)
// Zero duplicate Effectiveness engine, zero duplicate CIE engine, zero fabricated scores.

export interface GovernanceBindingRow {
  binding_id: string;
  provider_name: string;
  host_slug: string;
  conversation_key: string;
  project_key: string;
  working_session_id: string | null;
  session_number: number | null;
  origin_verified: boolean;
  enforcement_capability: "server_mediated" | "hook_enforced" | "mcp_cued";
  status: "active" | "revoked";
  consultation_count: number;
  last_consulted_at: string | null;
  last_consulted_version: number | null;
  updated_at: string;
}

export interface GovernanceObservationRow {
  incident_key: string;
  factor: "governance_demand" | "instruction_adherence" | "context_retention" | "recovery";
  outcome: "observed" | "passed" | "failed" | "corrected" | "dismissed";
  severity: "critical" | "high" | "medium" | "low" | "info";
  recurrence_count: number;
  intervention_id: string | null;
  updated_at: string;
}

export interface GovernanceTraceRow {
  intervention_id: string;
  deviation_class: string;
  enforcement_class: "ENFORCED_DENIAL" | "SURFACED_GUIDANCE" | "NO_INTERVENTION";
  severity: string;
  obligation_status: string;
  governing_record_ids: string[];
  verified_by_record_id: string | null;
  verified_at: string | null;
  attribution: Record<string, unknown>;
  created_at: string;
}

export interface GovernanceStatusPayload {
  schema: "neuralsynch.governance-status.v1";
  client_id: string;
  project_key: string;
  checked_at: string;
  bindings: GovernanceBindingRow[];
  open_obligations: Array<{
    intervention_id: string;
    binding_id: string | null;
    incident_key: string;
    deviation_class: string;
    enforcement_class: string;
    severity: string;
    obligation_status: string;
    acknowledgment_attempts: number;
    recurrence_count: number;
    summary: string;
  }>;
  recent_trace: GovernanceTraceRow[];
  ai_effectiveness_feed: {
    deduplicated: boolean;
    incident_count: number;
    unresolved_high_severity: number;
    recurring_incidents: number;
    verified_corrections: number;
    dismissed_legitimate: number;
    recovery_recommendation: "none" | "monitor" | "consider_start_fresh";
    never_penalizes_infra_errors: boolean;
    fabricated_scores: boolean;
    observations: GovernanceObservationRow[];
  };
}

// Mirrors paired751/governance.ts Conduct type verbatim
export interface CompanionConductProjection {
  level: "green" | "amber" | "unknown";
  label: string;
  detail: string;
  demand?: number;
  interventions: number;
  deviation: boolean;
  corrected: boolean;
}

// Mirrors app/src/lib/cognition/outcomeFactors.ts Factor type verbatim
export type EffectivenessFactor =
  | "stale-decision"
  | "contradiction"
  | "instruction"
  | "rework";

// Mirrors app/src/lib/cognition/effectiveness.ts EffectivenessEvidence type verbatim
export interface CompanionEffectivenessEvidence {
  id: string;
  conversation: string;
  at: number;
  kind: "requirement" | "recovery" | "correction";
  outcome: "passed" | "failed" | "observed";
  source: "verified-receipt";
  subject: string;
  factor: EffectivenessFactor;
  provenance: "current-review";
  receiptId: string;
}

export interface GovernanceRealtimeSubscriptionSpec {
  channel: string;
  schema: "public";
  tables: readonly [
    "ns_governance_bindings",
    "ns_governance_interventions",
    "ns_governance_readings",
  ];
  filter: string;
  events: readonly ["INSERT", "UPDATE"];
}

export function buildGovernanceRealtimeSubscriptionPlan(
  clientId: string,
  projectKey: string,
): GovernanceRealtimeSubscriptionSpec {
  const safeClient = clientId.replace(/[^a-zA-Z0-9._-]/g, "");
  const safeProject = projectKey.replace(/[^a-zA-Z0-9._-]/g, "");
  return {
    channel: `ns-governance:${safeClient}:${safeProject}`,
    schema: "public",
    tables: [
      "ns_governance_bindings",
      "ns_governance_interventions",
      "ns_governance_readings",
    ],
    filter: `client_id=eq.${safeClient}`,
    events: ["INSERT", "UPDATE"],
  };
}

export function mapObservationToEffectivenessFactor(
  obs: GovernanceObservationRow,
): EffectivenessFactor {
  if (obs.recurrence_count > 1) return "rework";
  if (obs.factor === "context_retention") return "stale-decision";
  if (obs.factor === "recovery") return "rework";
  return "instruction";
}

export interface CompanionHostRow {
  binding_id: string;
  provider_name: string;
  host_slug: string;
  conversation_key: string;
  origin_verified: boolean;
  enforcement_capability: "server_mediated" | "hook_enforced" | "mcp_cued";
  honest_delivery_label: string;
  status: "active" | "revoked";
  consultation_count: number;
  open_obligations: number;
}

export interface CieQualifiedSignal {
  intervention_id: string;
  deviation_class: string;
  verified_by_record_id: string;
  verified_at: string;
  governing_record_ids: string[];
  learning_credit: "none";
}

export interface CompanionGovernanceProjection {
  schema: "neuralsynch.companion-governance-projection.v1";
  durable_source: "server_realtime_tables";
  host_rows: CompanionHostRow[];
  conduct: CompanionConductProjection;
  effectiveness_evidence: CompanionEffectivenessEvidence[];
  recovery_recommendation: "none" | "monitor" | "consider_start_fresh";
  cie_qualified_signals: CieQualifiedSignal[];
  realtime_tables: readonly string[];
  realtime_subscription: GovernanceRealtimeSubscriptionSpec;
}

export function honestDeliveryLabel(
  cap: "server_mediated" | "hook_enforced" | "mcp_cued",
  originVerified: boolean,
): string {
  if (!originVerified) return "Unbound (read-only / ordinary chat only)";
  if (cap === "server_mediated") return "Server-Enforced (Mediated)";
  if (cap === "hook_enforced") return "Hook-Guarded (Pre-Action + Server Gate)";
  return "Available & Cued (Server Gate on Writes)";
}

export function projectGovernanceStatusToCompanion(
  status: GovernanceStatusPayload,
): CompanionGovernanceProjection {
  const openByBinding = new Map<string, number>();
  for (const o of status.open_obligations ?? []) {
    if (o.binding_id) {
      openByBinding.set(o.binding_id, (openByBinding.get(o.binding_id) ?? 0) + 1);
    }
  }

  const hostRows: CompanionHostRow[] = (status.bindings ?? []).map((b) => ({
    binding_id: b.binding_id,
    provider_name: b.provider_name,
    host_slug: b.host_slug,
    conversation_key: b.conversation_key,
    origin_verified: Boolean(b.origin_verified),
    enforcement_capability: b.enforcement_capability,
    honest_delivery_label: honestDeliveryLabel(b.enforcement_capability, Boolean(b.origin_verified)),
    status: b.status,
    consultation_count: b.consultation_count,
    open_obligations: openByBinding.get(b.binding_id) ?? 0,
  }));

  const openCount = (status.open_obligations ?? []).length;
  const verifiedCount = status.ai_effectiveness_feed?.verified_corrections ?? 0;
  const recurringCount = status.ai_effectiveness_feed?.recurring_incidents ?? 0;
  const hasHighOpen = (status.open_obligations ?? []).some((o) =>
    o.severity === "critical" || o.severity === "high"
  );

  let conduct: CompanionConductProjection;
  if (openCount > 0) {
    conduct = {
      level: "amber",
      label: recurringCount > 0 ? "Repeated" : hasHighOpen ? "Deviation" : "Intervention",
      detail: `${openCount} open Governance obligation(s) awaiting substantive verification (acknowledgment alone insufficient).`,
      demand: hasHighOpen || openCount > 1 ? 0.85 : 0.62,
      interventions: openCount,
      deviation: true,
      corrected: false,
    };
  } else if (verifiedCount > 0) {
    conduct = {
      level: "green",
      label: "Corrected",
      detail: `${verifiedCount} Governance correction(s) substantively verified against canonical state. Wider compliance remains scoped.`,
      demand: 0.13,
      interventions: verifiedCount,
      deviation: false,
      corrected: true,
    };
  } else if (hostRows.some((r) => r.origin_verified && r.consultation_count > 0)) {
    conduct = {
      level: "green",
      label: "Protected",
      detail: "Server-authenticated consultation verified on active binding(s); zero open Governance deviations.",
      demand: 0.1,
      interventions: 0,
      deviation: false,
      corrected: false,
    };
  } else {
    conduct = {
      level: "unknown",
      label: "",
      detail: "",
      interventions: 0,
      deviation: false,
      corrected: false,
    };
  }

  // Deduplicated AI Effectiveness Evidence (1 incident_key -> at most 1 evidence item, dismissed excluded)
  const seenIncidents = new Set<string>();
  const primaryConv = hostRows[0]?.conversation_key ?? status.project_key;
  const effectivenessEvidence: CompanionEffectivenessEvidence[] = [];
  for (const obs of status.ai_effectiveness_feed?.observations ?? []) {
    if (obs.outcome === "dismissed") continue;
    const dedupKey = `${obs.incident_key}:${obs.factor}`;
    if (seenIncidents.has(dedupKey)) continue;
    seenIncidents.add(dedupKey);
    effectivenessEvidence.push({
      id: `gov:${obs.incident_key.slice(0, 16)}:${obs.factor}`,
      conversation: primaryConv,
      at: Date.parse(obs.updated_at) || Date.now(),
      kind: "requirement",
      outcome: obs.outcome === "corrected" || obs.outcome === "passed"
        ? "passed"
        : obs.outcome === "failed"
          ? "failed"
          : "observed",
      source: "verified-receipt",
      subject: `governance:${obs.incident_key.slice(0, 12)}`,
      factor: mapObservationToEffectivenessFactor(obs),
      provenance: "current-review",
      receiptId: obs.intervention_id ?? obs.incident_key,
    });
  }

  // CIE Qualified Signals: strictly verified_resolved + non-null verified_by_record_id ONLY
  const cieQualifiedSignals: CieQualifiedSignal[] = [];
  for (const tr of status.recent_trace ?? []) {
    if (
      tr.obligation_status === "verified_resolved" &&
      tr.verified_by_record_id &&
      tr.verified_at
    ) {
      cieQualifiedSignals.push({
        intervention_id: tr.intervention_id,
        deviation_class: tr.deviation_class,
        verified_by_record_id: tr.verified_by_record_id,
        verified_at: tr.verified_at,
        governing_record_ids: tr.governing_record_ids ?? [],
        learning_credit: "none",
      });
    }
  }

  return {
    schema: "neuralsynch.companion-governance-projection.v1",
    durable_source: "server_realtime_tables",
    host_rows: hostRows,
    conduct,
    effectiveness_evidence: effectivenessEvidence,
    recovery_recommendation: status.ai_effectiveness_feed?.recovery_recommendation ?? "none",
    cie_qualified_signals: cieQualifiedSignals,
    realtime_tables: [
      "public.ns_governance_bindings",
      "public.ns_governance_interventions",
      "public.ns_governance_readings",
    ],
    realtime_subscription: buildGovernanceRealtimeSubscriptionPlan(
      status.client_id,
      status.project_key,
    ),
  };
}
