// NeuralSynch Foundation Segment 4: AI Effectiveness & Cognition Companion Adapter (v1.0)
// Commission: See2It b4d52cfa-6a80-4bfe-acec-5f56fe8a72c4 (Antigravity)
// Projects server-authoritative ns_effectiveness_status_v1 / ns_effectiveness_assess_v1
// directly into the approved Cognition Companion surfaces:
//   1. ControlPanel.tsx (3 metallic gauges + Focus Pill; artwork/CSS 100% preserved)
//   2. RecoveryPanel.tsx (bell-shaped condition curve + all 8 vertical factor bars + history)
//   3. ConnectedAIs.tsx (simultaneous ChatGPT, Codex, Claude investigation, Google Antigravity)
//   4. Tenant-scoped supabase_realtime subscription plan

export const AUTHORIZED_COMPANION_HOSTS = [
  "ChatGPT",
  "Codex",
  "Claude",
  "Google Antigravity",
] as const;

export const EIGHT_FACTOR_KEYS = [
  "reasoning",
  "instruction_adherence",
  "context_retention",
  "productivity",
  "governance_demand",
  "context_saturation",
  "information_overload",
  "session_fatigue",
] as const;

export type GaugeLevel = "unknown" | "green" | "amber" | "red";

export interface EightFactorItem {
  index: number;
  key: (typeof EIGHT_FACTOR_KEYS)[number];
  name: string;
  group: "observed_performance" | "context_risk";
  value: number | null;
  abstained: boolean;
  concern_level: "Unknown" | "Low" | "Moderate" | "High";
  evidence_count: number;
  explanation: string;
  corrective_action: string;
}

export interface EffectivenessStatusPayload {
  schema: "neuralsynch.effectiveness-status.v1";
  client_id: string;
  project_key: string;
  live_project_version: number;
  selected_conversation_key: string | null;
  current_assessment: {
    assessment_id: string;
    provider_name: string;
    conversation_key: string;
    band: GaugeLevel;
    label: string;
    freshness_state: "current" | "last_known" | "stale" | "insufficient_evidence";
    activity_state: "active" | "idle" | "stale" | "disconnected";
    curve: { x: number; y: number; needle: number; svg_x: number } | null;
    ewma_loss: number | null;
    page_hinkley_stat: number | null;
    page_hinkley_drift: boolean;
    eight_factors: EightFactorItem[];
    evidence_balance: Record<string, unknown>;
    recovery_preference: "Manual" | "Assisted" | "Automatic";
    assisted_recommendation: {
      action: "monitor" | "recommend" | "investigate";
      should_recommend_start_fresh: boolean;
      headline: string;
      reason: string;
      continuity_ready: boolean;
      automatic_enabled: false;
      suppress_repeat_restart: boolean;
    };
    post_recovery_verification: Record<string, unknown>;
    reasons: string[];
    assessed_at: string;
  } | null;
  three_gauges: {
    ai_effectiveness: { level: GaugeLevel; label: string; needle?: number | null; freshness_state?: string };
    ai_governance: { level: GaugeLevel; label: string; demand?: number | null; open_obligations?: number; recent_10m_activity?: number };
    persistent_ai_memory: { level: GaugeLevel; label: string; readiness_status?: string; project_version?: number; conversation_version?: number | null; version_lag?: number };
  };
  history: Array<{
    assessment_id: string;
    provider_name: string;
    conversation_key: string;
    band: GaugeLevel;
    label: string;
    freshness_state: string;
    curve_x: number | null;
    needle_position: number | null;
    svg_x: number | null;
    project_checkpoint_version: number;
    conversation_checkpoint_version: number | null;
    summary_reason: string;
    assessed_at: string;
  }>;
  connected_ais: Array<{
    provider_name: string;
    oauth_client_id: string;
    conversation_key: string;
    attached_at: string;
    last_activity_at: string;
    activity_state: "active" | "idle" | "stale";
    live_project_version: number;
    conversation_checkpoint_version: number | null;
    version_lag: number | null;
    latest_assessment: {
      assessment_id: string;
      band: GaugeLevel;
      label: string;
      freshness_state: string;
      assessed_at: string;
      governance_gauge?: { level?: GaugeLevel; label?: string };
      memory_gauge?: { level?: GaugeLevel; label?: string };
    } | null;
    is_selected: boolean;
  }>;
  cie_qualified_evidence: Array<Record<string, unknown>>;
  checked_at: string;
}

export interface EffectivenessRealtimeSpec {
  channel: string;
  schema: "public";
  tables: readonly [
    "ns_effectiveness_observations",
    "ns_effectiveness_assessments",
  ];
  filter: string;
  events: readonly ["INSERT", "UPDATE"];
}

export interface CompanionEffectivenessProjection {
  schema: "neuralsynch.companion-effectiveness-projection.v1";
  durable_source: "server_realtime_tables";
  artwork_preserved: true;
  automatic_recovery_enabled: false;
  focus_pill_level: GaugeLevel;
  focus_pill_label: string;
  gauges: {
    ai_effectiveness: { level: GaugeLevel; label: string; angle: number; parked: boolean; freshness: string };
    ai_governance: { level: GaugeLevel; label: string; angle: number; parked: boolean; recent_10m_activity: number };
    persistent_ai_memory: { level: GaugeLevel; label: string; angle: number; parked: boolean; version_lag: number | null };
  };
  connected_rows: Array<{
    host: string;
    conversation_key: string | null;
    activity_state: "active" | "idle" | "stale" | "disconnected";
    stale_version_warning: boolean;
    version_label: string;
    cells: {
      effectiveness: { level: GaugeLevel; text: string };
      governance: { level: GaugeLevel; text: string };
      memory: { level: GaugeLevel; text: string };
    };
    is_selected: boolean;
  }>;
  missing_hosts: string[];
  history_count: number;
  realtime_subscription: EffectivenessRealtimeSpec;
}

export function buildEffectivenessRealtimePlan(
  clientId: string | undefined,
  projectKey: string | undefined,
): EffectivenessRealtimeSpec {
  const safeClient = String(clientId ?? "").replace(/[^a-zA-Z0-9._-]/g, "");
  const safeProject = String(projectKey ?? "").replace(/[^a-zA-Z0-9._-]/g, "");
  return {
    channel: `ns-effectiveness:${safeClient}:${safeProject}`,
    schema: "public",
    tables: ["ns_effectiveness_observations", "ns_effectiveness_assessments"],
    filter: `client_id=eq.${safeClient}`,
    events: ["INSERT", "UPDATE"],
  };
}

// Exact needle-angle math matching ControlPanel.tsx:L254-256 (preserves calibrated metallic artwork!)
export function gaugeAngle(
  index: 0 | 1 | 2,
  level: GaugeLevel,
  offset?: number | null,
): { angle: number; parked: boolean } {
  if (level === "unknown") return { angle: 180, parked: true };
  const base = index === 2
    ? (level === "green" ? 72 : level === "amber" ? -40 : -105)
    : (level === "green" ? -78 : level === "amber" ? 29 : 77);
  let delta = 0;
  if (index === 0 && typeof offset === "number" && Number.isFinite(offset)) {
    delta = (offset - 0.5) * 20;
  } else if (index === 1 && typeof offset === "number" && Number.isFinite(offset)) {
    delta = (offset - (level === "amber" ? 0.6 : 0.1)) * 20;
  }
  return { angle: Math.round((base + delta) * 100) / 100, parked: false };
}

export function projectEffectivenessToCompanion(
  status: EffectivenessStatusPayload,
): CompanionEffectivenessProjection {
  const g = status.three_gauges;
  const effLevel = g?.ai_effectiveness?.level ?? "unknown";
  const govLevel = g?.ai_governance?.level ?? "unknown";
  const memLevel = g?.persistent_ai_memory?.level ?? "unknown";

  const effNeedle = gaugeAngle(0, effLevel, g?.ai_effectiveness?.needle);
  const govNeedle = gaugeAngle(1, govLevel, g?.ai_governance?.demand);
  const memNeedle = gaugeAngle(2, memLevel, null);

  const levels: GaugeLevel[] = [effLevel, govLevel, memLevel];
  const focusLevel: GaugeLevel = levels.includes("red")
    ? "red"
    : levels.includes("amber")
    ? "amber"
    : levels.every((l) => l === "green")
    ? "green"
    : "unknown";
  const focusLabel = focusLevel === "red"
    ? "Action recommended"
    : focusLevel === "amber"
    ? "Review suggested"
    : focusLevel === "green"
    ? "Verified healthy"
    : "Building evidence";

  const liveRows = status.connected_ais ?? [];
  const seenHosts = new Set<string>();
  const connectedRows: CompanionEffectivenessProjection["connected_rows"] = liveRows.map((r) => {
    const normalizedHost = r.provider_name.includes("Antigravity")
      ? "Google Antigravity"
      : r.provider_name.includes("ChatGPT")
      ? "ChatGPT"
      : r.provider_name.includes("Codex")
      ? "Codex"
      : r.provider_name.includes("Claude")
      ? "Claude"
      : r.provider_name;
    seenHosts.add(normalizedHost);
    const lag = r.version_lag ?? null;
    const staleVersion = lag !== null && lag > 10;
    const versionLabel = r.conversation_checkpoint_version != null
      ? `v${r.conversation_checkpoint_version}${staleVersion ? ` (project v${r.live_project_version})` : ""}`
      : `project v${r.live_project_version}`;
    return {
      host: normalizedHost,
      conversation_key: r.conversation_key,
      activity_state: r.activity_state,
      stale_version_warning: staleVersion,
      version_label: versionLabel,
      cells: {
        effectiveness: {
          level: r.latest_assessment?.band ?? "unknown",
          text: r.latest_assessment?.label ?? "Building evidence",
        },
        governance: {
          level: r.latest_assessment?.governance_gauge?.level ?? "unknown",
          text: r.latest_assessment?.governance_gauge?.label ?? "Unverified",
        },
        memory: {
          level: r.latest_assessment?.memory_gauge?.level ?? (staleVersion ? "amber" : "unknown"),
          text: r.latest_assessment?.memory_gauge?.label ?? versionLabel,
        },
      },
      is_selected: r.is_selected,
    };
  });

  const missingHosts = AUTHORIZED_COMPANION_HOSTS.filter((h) => !seenHosts.has(h));
  for (const host of missingHosts) {
    connectedRows.push({
      host,
      conversation_key: null,
      activity_state: "disconnected",
      stale_version_warning: false,
      version_label: "No current receipt",
      cells: {
        effectiveness: { level: "unknown", text: "Unavailable" },
        governance: { level: "unknown", text: "Unavailable" },
        memory: { level: "unknown", text: "Unavailable" },
      },
      is_selected: false,
    });
  }

  return {
    schema: "neuralsynch.companion-effectiveness-projection.v1",
    durable_source: "server_realtime_tables",
    artwork_preserved: true,
    automatic_recovery_enabled: false,
    focus_pill_level: focusLevel,
    focus_pill_label: focusLabel,
    gauges: {
      ai_effectiveness: {
        level: effLevel,
        label: g?.ai_effectiveness?.label ?? "Limited visibility",
        angle: effNeedle.angle,
        parked: effNeedle.parked,
        freshness: g?.ai_effectiveness?.freshness_state ?? "insufficient_evidence",
      },
      ai_governance: {
        level: govLevel,
        label: g?.ai_governance?.label ?? "Unverified",
        angle: govNeedle.angle,
        parked: govNeedle.parked,
        recent_10m_activity: g?.ai_governance?.recent_10m_activity ?? 0,
      },
      persistent_ai_memory: {
        level: memLevel,
        label: g?.persistent_ai_memory?.label ?? "Pending",
        angle: memNeedle.angle,
        parked: memNeedle.parked,
        version_lag: g?.persistent_ai_memory?.version_lag ?? null,
      },
    },
    connected_rows: connectedRows,
    missing_hosts: [...missingHosts],
    history_count: (status.history ?? []).length,
    realtime_subscription: buildEffectivenessRealtimePlan(
      status.client_id,
      status.project_key,
    ),
  };
}
