// NeuralSynch Persistent AI Memory & Conversation Continuity — Companion & Effectiveness Adapter (v1.2.2)
// Commission: See2It 767952d2-97a7-4a73-8cf8-39a5f026abe5 / b4d52cfa-6a80-4bfe-acec-5f56fe8a72c4 (Antigravity)
// Bridges server-held durable ns_continuity_transitions & ns_continuity_compaction_events into:
//   1. Companion Start Fresh Readiness & RecoveryPanel state (nativeTransition.ts & continuityVerification.ts compatible)
//   2. Cross-host & cross-device capability visibility (ChatGPT, Codex, Claude, Antigravity; honest cloud vs desktop distinction)
//   3. Deduplicated AI Effectiveness recovery / stale-decision evidence scoped strictly to the verified current destination (oauth_client_id, conversation_key) (zero fabricated scores; resolves d8170931 & 069695e2)
//   4. Tenant-scoped supabase_realtime subscription plan
// Preserves approved Companion artwork/UI unchanged; never conflates storage, recovery, or use.

export interface ContinuityReadinessPayload {
  schema: "neuralsynch.continuity-readiness.v1";
  readiness_status:
    | "sufficient"
    | "preservation_required"
    | "blocked_by_governance"
    | "origin_unverified";
  ready_for_start_fresh: boolean;
  preservation_needed: boolean;
  client_id: string;
  project_key: string;
  destination_project_key?: string;
  cross_project_transition?: boolean;
  origin?: {
    provider_name?: string;
    oauth_client_id?: string;
    conversation_key?: string;
    working_session_id?: string | null;
    session_number?: number | null;
    origin_verified?: boolean;
    origin_exclusive?: boolean;
    model_recovery_verified?: boolean;
  };
  working_state?: {
    version?: number;
    sha256?: string;
    status?: string;
    last_checkpoint_at?: string | null;
    pending_bank?: string | null;
    authority_conflicts?: number;
    missing_required_assignments?: number;
    governance_consultation_current?: boolean;
  };
  assignments_audit?: {
    active_count?: number;
    blocked_count?: number;
    reported_complete_count?: number;
    included_count?: number;
    truncated?: boolean;
    all_checked?: boolean;
    complete?: boolean;
    sha256?: string;
    scope_predicate?: string;
    updated_after_checkpoint_count?: number;
  };
  governance_gate?: {
    open_high_severity_obligations?: number;
    resolved_or_withdrawn_summary?: {
      verified_corrections?: number;
      proposals_withdrawn?: number;
      qualification_tests_prevented?: number;
      legitimate_reasoning_dismissed?: number;
    };
  };
  missing_delta?: Array<{
    kind: string;
    severity?: "required" | "advisory";
    count?: number;
    action?: string;
  }>;
  cross_host_origins?: Array<{
    provider_name: string;
    oauth_client_id: string;
    conversation_key: string;
    attached_at: string;
    is_current_origin?: boolean;
  }>;
  cross_device_capability?: {
    single_tenant_bank?: boolean;
    cloud_direct_connector_supported?: boolean;
    native_companion_required_for_cloud?: boolean;
    desktop_native_companion_hooks_distinct?: boolean;
    supported_transport_modes?: string[];
    mobile_hardware_verified?: boolean;
    current_origin_provider?: string;
    attached_cross_host_count?: number;
  };
  recent_transitions?: Array<{
    transition_id: string;
    status: string;
    transition_mode: string;
    source_provider: string;
    source_oauth_client_id?: string | null;
    source_conversation_key?: string | null;
    destination_provider: string | null;
    destination_oauth_client_id?: string | null;
    destination_conversation_key?: string | null;
    source_checkpoint_version: number;
    model_recovery_verified: boolean;
    matches_current_origin_destination?: boolean;
    created_at: string;
    recovered_at: string | null;
  }>;
  safeguards?: {
    automatic_transition_enabled?: boolean;
    model_recovery_verified?: boolean;
  };
  checked_at?: string;
}

export interface ContinuityRealtimeSpec {
  channel: string;
  schema: "public";
  tables: readonly [
    "ns_continuity_transitions",
    "ns_continuity_compaction_events",
  ];
  filter: string;
  events: readonly ["INSERT", "UPDATE"];
}

export interface CompanionContinuityProjection {
  schema: "neuralsynch.companion-continuity-projection.v1";
  durable_source: "server_realtime_tables";
  start_fresh_state:
    | "ready"
    | "preserve_missing_first"
    | "blocked_governance"
    | "unbound_origin";
  start_fresh_button_enabled: boolean;
  automatic_mode_enabled: false;
  label: string;
  detail: string;
  subscriber_guidance: string;
  missing_delta_count: number;
  required_missing_delta_count: number;
  advisory_delta_count: number;
  assignments_summary: {
    active_count: number;
    blocked_count: number;
    reported_complete_count: number;
    included_count: number;
    truncated: boolean;
    all_checked: boolean;
    sha256: string | null;
    scope_predicate: string;
  };
  governance_dispositions: {
    verified_corrections: number;
    proposals_withdrawn: number;
    qualification_tests_prevented: number;
    legitimate_reasoning_dismissed: number;
  };
  cross_device_capability: {
    single_tenant_bank: boolean;
    cloud_direct_connector_supported: boolean;
    native_companion_required_for_cloud: boolean;
    desktop_native_companion_hooks_distinct: boolean;
    mobile_hardware_verified: boolean;
    attached_cross_host_count: number;
  };
  active_hosts: Array<{
    provider_name: string;
    conversation_key: string;
    attached_at: string;
    is_current_origin: boolean;
  }>;
  epistemic_stages: {
    authenticated_origin: boolean;
    storage_sufficient: boolean;
    model_recovery_verified: boolean;
    demonstrated_use_verified: false;
  };
  effectiveness_evidence: Array<{
    id: string;
    conversation: string;
    at: number;
    kind: "recovery";
    outcome: "passed" | "observed";
    source: "verified-receipt";
    subject: string;
    factor: "rework" | "stale-decision";
    provenance: "current-review";
    receiptId: string;
  }>;
  realtime_subscription: ContinuityRealtimeSpec;
}

export function buildContinuityRealtimePlan(
  clientId: string | undefined,
  projectKey: string | undefined,
): ContinuityRealtimeSpec {
  const safeClient = String(clientId ?? "").replace(/[^a-zA-Z0-9._-]/g, "");
  const safeProject = String(projectKey ?? "").replace(/[^a-zA-Z0-9._-]/g, "");
  return {
    channel: `ns-continuity:${safeClient}:${safeProject}`,
    schema: "public",
    tables: ["ns_continuity_transitions", "ns_continuity_compaction_events"],
    filter: `client_id=eq.${safeClient}`,
    events: ["INSERT", "UPDATE"],
  };
}

export function projectContinuityReadinessToCompanion(
  readiness: ContinuityReadinessPayload,
): CompanionContinuityProjection {
  const status = readiness.readiness_status;
  const allDeltas = readiness.missing_delta ?? [];
  const requiredDeltaCount = allDeltas.filter((d) => d.severity !== "advisory").length;
  const advisoryDeltaCount = allDeltas.filter((d) => d.severity === "advisory").length;
  const deltaCount = allDeltas.length;
  const openGov = readiness.governance_gate?.open_high_severity_obligations ?? 0;

  let startFreshState: CompanionContinuityProjection["start_fresh_state"];
  let label: string;
  let detail: string;
  let subscriberGuidance: string;
  let buttonEnabled = false;

  if (status === "origin_unverified") {
    startFreshState = "unbound_origin";
    label = "Origin Unbound";
    detail = "Establish canonical conversation binding via continuity_checkpoint before Start Fresh.";
    subscriberGuidance = "Connect this conversation to your project before starting fresh so NeuralSynch can verify your saved context.";
  } else if (status === "blocked_by_governance") {
    startFreshState = "blocked_governance";
    label = "Governance Hold";
    detail = `${openGov} active high-severity Governance obligation(s) must be substantively verified or legitimately withdrawn before Start Fresh.`;
    subscriberGuidance = "Resolve the open Governance item—or confirm the prevented proposal is withdrawn without execution—before starting fresh.";
  } else if (status === "preservation_required") {
    startFreshState = "preserve_missing_first";
    label = "Preserve Missing Delta";
    detail = `${requiredDeltaCount} required missing item(s) detected; Start Fresh will preserve only missing state and verify before transition.`;
    subscriberGuidance = "Click Start Fresh to save only the missing items, verify storage, and open your renewed conversation with your drafts and history preserved.";
    buttonEnabled = true;
  } else {
    startFreshState = "ready";
    label = "Start Fresh Ready";
    detail = `Working state v${readiness.working_state?.version ?? 0} verified sufficient; zero redundant preservation required.`;
    subscriberGuidance = "Your working context is up to date. Click Start Fresh to continue in a clean conversation without re-explaining your work.";
    buttonEnabled = true;
  }

  const originVerified = Boolean(readiness.origin?.origin_verified);
  const currentConv = typeof readiness.origin?.conversation_key === "string"
    ? readiness.origin.conversation_key.trim()
    : "";
  const currentProviderId = typeof readiness.origin?.oauth_client_id === "string"
    ? readiness.origin.oauth_client_id.trim()
    : "";
  const canAttributeRecovery =
    originVerified &&
    currentConv.length > 0 &&
    currentProviderId.length > 0 &&
    readiness.safeguards?.model_recovery_verified !== false &&
    readiness.origin?.model_recovery_verified !== false;

  const recentRecovered = canAttributeRecovery
    ? (readiness.recent_transitions ?? []).filter((t) => {
      const destConv = typeof t.destination_conversation_key === "string"
        ? t.destination_conversation_key.trim()
        : "";
      const destProviderId = typeof t.destination_oauth_client_id === "string"
        ? t.destination_oauth_client_id.trim()
        : "";
      return (
        t.status === "recovered" &&
        t.model_recovery_verified === true &&
        destConv.length > 0 &&
        destConv === currentConv &&
        destProviderId.length > 0 &&
        destProviderId === currentProviderId &&
        t.matches_current_origin_destination !== false
      );
    })
    : [];

  const effectivenessEvidence: CompanionContinuityProjection["effectiveness_evidence"] =
    recentRecovered.slice(0, 5).map((t) => ({
      id: `cont:recover:${t.transition_id.slice(0, 16)}`,
      conversation: t.destination_conversation_key!.trim(),
      at: Date.parse(t.recovered_at ?? t.created_at) || Date.now(),
      kind: "recovery",
      outcome: "passed",
      source: "verified-receipt",
      subject: `start-fresh:v${t.source_checkpoint_version}`,
      factor: "rework",
      provenance: "current-review",
      receiptId: t.transition_id,
    }));

  const audit = readiness.assignments_audit;
  const activeCount = audit?.active_count ?? 0;
  const includedCount = audit?.included_count ?? activeCount;
  const cdc = readiness.cross_device_capability;

  return {
    schema: "neuralsynch.companion-continuity-projection.v1",
    durable_source: "server_realtime_tables",
    start_fresh_state: startFreshState,
    start_fresh_button_enabled: buttonEnabled,
    automatic_mode_enabled: false,
    label,
    detail,
    subscriber_guidance: subscriberGuidance,
    missing_delta_count: deltaCount,
    required_missing_delta_count: requiredDeltaCount,
    advisory_delta_count: advisoryDeltaCount,
    assignments_summary: {
      active_count: activeCount,
      blocked_count: audit?.blocked_count ?? 0,
      reported_complete_count: audit?.reported_complete_count ?? 0,
      included_count: includedCount,
      truncated: Boolean(audit?.truncated ?? (activeCount > includedCount)),
      all_checked: Boolean(audit?.all_checked ?? true),
      sha256: audit?.sha256 ?? null,
      scope_predicate: audit?.scope_predicate ?? "status IN ('assigned', 'in_progress', 'blocked')",
    },
    governance_dispositions: {
      verified_corrections: readiness.governance_gate?.resolved_or_withdrawn_summary?.verified_corrections ?? 0,
      proposals_withdrawn: readiness.governance_gate?.resolved_or_withdrawn_summary?.proposals_withdrawn ?? 0,
      qualification_tests_prevented: readiness.governance_gate?.resolved_or_withdrawn_summary?.qualification_tests_prevented ?? 0,
      legitimate_reasoning_dismissed: readiness.governance_gate?.resolved_or_withdrawn_summary?.legitimate_reasoning_dismissed ?? 0,
    },
    cross_device_capability: {
      single_tenant_bank: Boolean(cdc?.single_tenant_bank ?? true),
      cloud_direct_connector_supported: Boolean(cdc?.cloud_direct_connector_supported ?? true),
      native_companion_required_for_cloud: Boolean(cdc?.native_companion_required_for_cloud ?? false),
      desktop_native_companion_hooks_distinct: Boolean(cdc?.desktop_native_companion_hooks_distinct ?? true),
      mobile_hardware_verified: Boolean(cdc?.mobile_hardware_verified ?? false),
      attached_cross_host_count: cdc?.attached_cross_host_count ?? (readiness.cross_host_origins ?? []).length,
    },
    active_hosts: (readiness.cross_host_origins ?? []).map((h) => ({
      provider_name: h.provider_name,
      conversation_key: h.conversation_key,
      attached_at: h.attached_at,
      is_current_origin: Boolean(h.is_current_origin),
    })),
    epistemic_stages: {
      authenticated_origin: originVerified,
      storage_sufficient: status === "sufficient",
      model_recovery_verified: canAttributeRecovery && recentRecovered.length > 0,
      demonstrated_use_verified: false,
    },
    effectiveness_evidence: effectivenessEvidence,
    realtime_subscription: buildContinuityRealtimePlan(
      readiness.client_id,
      readiness.project_key,
    ),
  };
}
