// Deterministic, zero-inference Cognitive AI synthesis layer.
// Transforms authenticated substrate retrieval + 1-2 hop spreading-activation
// graph associations + governing Canons/authority + ratified practices into
// structured, epistemically tiered guidance for any connected MCP host
// (Antigravity, ChatGPT, Codex, Claude).
//
// Invariants:
// - Zero paid model calls, zero NUU, zero external network dependencies.
// - Relevance and graph proximity NEVER confer governing authority.
// - Connectivity, delivery, substantive application, and verified learning
//   improvement are always explicitly separated.

export interface RetrievedRecord {
  id: string;
  title: string;
  body_excerpt: string;
  body_truncated?: boolean;
  content_type: string;
  domain: string;
  status: string;
  authority_state: string;
  subject_key?: string | null;
  scope_key?: string | null;
  session_number?: number | null;
  tags?: string[];
  created_at: string;
  content_hash?: string | null;
  rrf_score: number;
  match_sources: string[];
  cognitive_provenance?: Record<string, unknown> | null;
}

export interface AssociatedRecord {
  record_id: string;
  anchor_record_id: string;
  via_record_id: string;
  hop: number;
  direction: "inbound" | "outbound";
  relation_type: string;
  relationship_kind?: string | null;
  edge_strength: number;
  edge_source: string;
  edge_id: string;
  activation_score: number;
  title: string;
  body_preview: string;
  content_type: string;
  domain: string;
  status: string;
  authority_state: string;
  subject_key?: string | null;
  scope_key?: string | null;
  created_at: string;
  authority_effect: "none";
}

export interface RetrievedEdge {
  edge_id: string;
  source_record_id: string;
  target_record_id: string;
  relation_type: string;
  relationship_kind?: string | null;
  strength: number;
  edge_source: string;
}

export interface ContradictionAlert {
  record_id: string;
  conflicting_record_id: string;
  source: string;
  title: string;
}

export interface SupersessionAlert {
  superseded_record_id: string;
  superseded_by_record_id: string;
  successor_title: string;
  source: string;
}

export interface CognitiveContextRaw {
  schema: string;
  client_id: string;
  project_key: string | null;
  query: string;
  retrieved_at: string;
  context_digest: string;
  governing: {
    authority_effect: string;
    platform_canons?: {
      version?: string;
      authority?: string;
      canons?: Array<{ key: string; title: string; runtime: string }>;
    };
    authority_resolution?: Record<string, unknown>;
    project_state?: {
      project_key?: string;
      status?: string;
      version?: number;
      objective?: string;
      blockers?: Record<string, string>;
      decisions_in_force?: unknown[];
      authority_conflicts?: unknown[];
      tasks?: unknown[];
    } | null;
  };
  experiential: {
    authority_effect: "none";
    applied: false;
    status: string;
    practices: Array<Record<string, unknown>>;
    state_record_id?: string | null;
    valid_until?: string | null;
  };
  retrieved: RetrievedRecord[];
  retrieved_edges?: RetrievedEdge[];
  associated: AssociatedRecord[];
  alerts: {
    contradictions: ContradictionAlert[];
    supersessions: SupersessionAlert[];
  };
  counts: {
    retrieved: number;
    retrieved_edges?: number;
    associated: number;
    contradictions: number;
    supersessions: number;
    practices: number;
  };
  epistemic_guarantees: {
    similarity_used_for_authority: false;
    connectivity: string;
    delivery: string;
    application_proven: false;
    learning_credit: "none";
    provider_calls: 0;
    nuu: 0;
  };
}

export interface SynthesizedGuidanceItem {
  tier: "governing" | "alert" | "experiential" | "associative";
  summary: string;
  evidence_record_ids: string[];
  authority_effect: "enforced_or_governing" | "none";
}

export interface CognitiveSynthesisPacket {
  schema: "neuralsynch.cognitive-synthesis.v1";
  client_id: string;
  project_key: string | null;
  query: string;
  context_digest: string;
  governing_constraints: SynthesizedGuidanceItem[];
  risk_alerts: SynthesizedGuidanceItem[];
  applicable_practices: SynthesizedGuidanceItem[];
  cross_record_connections: Array<{
    from_record_id: string;
    to_record_id: string;
    relation_type: string;
    hop: number;
    activation_score: number;
    title: string;
    authority_effect: "none";
  }>;
  actionable_guidance: string[];
  provenance_handle: {
    context_digest: string;
    client_id: string;
    project_key: string | null;
    retrieved_record_ids: string[];
    associated_record_ids: string[];
  };
  epistemic_status: {
    connectivity: string;
    delivery: "synthesized_cognitive_packet";
    application_proven: false;
    learning_credit: "none";
    similarity_used_for_authority: false;
    provider_calls: 0;
    nuu: 0;
  };
}

export function synthesizeCognitiveGuidance(
  raw: CognitiveContextRaw,
): CognitiveSynthesisPacket {
  const governingConstraints: SynthesizedGuidanceItem[] = [];
  const riskAlerts: SynthesizedGuidanceItem[] = [];
  const applicablePractices: SynthesizedGuidanceItem[] = [];
  const actionableGuidance: string[] = [];

  // 1. Governing tier: Canons, exact authority resolution, active blockers.
  const canons = raw.governing?.platform_canons?.canons ?? [];
  for (const c of canons) {
    governingConstraints.push({
      tier: "governing",
      summary: `Canon [${c.key}] ${c.title}: ${c.runtime}`,
      evidence_record_ids: [],
      authority_effect: "enforced_or_governing",
    });
  }

  const authRes = raw.governing?.authority_resolution ?? {};
  const authOutcome = String(authRes.outcome ?? "none");
  if (authOutcome === "governing") {
    const recId = typeof authRes.governing_record_id === "string"
      ? authRes.governing_record_id
      : typeof authRes.record_id === "string"
      ? authRes.record_id
      : undefined;
    governingConstraints.push({
      tier: "governing",
      summary: `Exact governing authority resolved (${String(authRes.subject_key ?? "subject")}). Treat as controlling over supporting or associative records.`,
      evidence_record_ids: recId ? [recId] : [],
      authority_effect: "enforced_or_governing",
    });
    actionableGuidance.push(
      `Apply resolved governing authority${recId ? ` (${recId})` : ""} before acting on supporting context.`,
    );
  } else if (authOutcome === "ambiguous" || authOutcome === "conflict") {
    riskAlerts.push({
      tier: "alert",
      summary: `Authority resolution returned "${authOutcome}" (${String(authRes.reason ?? "unresolved")}). Do not assume implicit permission; reconcile conflicting records first.`,
      evidence_record_ids: Array.isArray(authRes.unresolved_record_ids)
        ? authRes.unresolved_record_ids.map(String)
        : [],
      authority_effect: "enforced_or_governing",
    });
    actionableGuidance.push(
      `Resolve authority ambiguity (${String(authRes.reason ?? authOutcome)}) before protected writes.`,
    );
  }

  const blockers = raw.governing?.project_state?.blockers ?? {};
  for (const [key, desc] of Object.entries(blockers)) {
    if (typeof desc === "string" && desc.trim().length > 0) {
      governingConstraints.push({
        tier: "governing",
        summary: `Active blocker [${key}]: ${desc.slice(0, 280)}${desc.length > 280 ? "..." : ""}`,
        evidence_record_ids: [],
        authority_effect: "enforced_or_governing",
      });
    }
  }

  // 2. Alerts tier: Supersessions and contradictions (never silently ignore!).
  for (const sup of raw.alerts?.supersessions ?? []) {
    riskAlerts.push({
      tier: "alert",
      summary: `Superseded record ${sup.superseded_record_id} was replaced by ${sup.superseded_by_record_id} ("${sup.successor_title}") via ${sup.source}. Do not treat the predecessor as current authority.`,
      evidence_record_ids: [sup.superseded_record_id, sup.superseded_by_record_id],
      authority_effect: "enforced_or_governing",
    });
    actionableGuidance.push(
      `Use successor ${sup.superseded_by_record_id} ("${sup.successor_title}") instead of superseded ${sup.superseded_record_id}.`,
    );
  }

  for (const con of raw.alerts?.contradictions ?? []) {
    riskAlerts.push({
      tier: "alert",
      summary: `Contradiction detected between ${con.record_id} and ${con.conflicting_record_id} ("${con.title}") via ${con.source}. Reconcile explicitly before acting.`,
      evidence_record_ids: [con.record_id, con.conflicting_record_id],
      authority_effect: "none",
    });
    actionableGuidance.push(
      `Reconcile contradiction between ${con.record_id} and ${con.conflicting_record_id} ("${con.title}").`,
    );
  }

  // 3. Experiential tier: Ratified practices (conditions apply; authority_effect: none).
  for (const p of raw.experiential?.practices ?? []) {
    const id = String(p.id ?? "");
    const principle = String(p.principle ?? "");
    const sources = Array.isArray(p.sources) ? p.sources.map(String) : [];
    if (principle) {
      applicablePractices.push({
        tier: "experiential",
        summary: `Ratified practice (${id || "unlabeled"}, conditions apply, authority_effect=none): ${principle}`,
        evidence_record_ids: sources,
        authority_effect: "none",
      });
      actionableGuidance.push(
        `Consider ratified practice${id ? ` (${id})` : ""}: ${principle}`,
      );
    }
  }

  // 4. Associative tier: Unified view of intra-anchor edges + 1-2 hop cluster.
  const crossRecordConnections: CognitiveSynthesisPacket["cross_record_connections"] = [];
  const titleById = new Map<string, string>();
  for (const r of raw.retrieved ?? []) titleById.set(r.id, r.title);
  for (const a of raw.associated ?? []) titleById.set(a.record_id, a.title);

  for (const edge of raw.retrieved_edges ?? []) {
    crossRecordConnections.push({
      from_record_id: edge.source_record_id,
      to_record_id: edge.target_record_id,
      relation_type: edge.relation_type,
      hop: 0,
      activation_score: Number(edge.strength ?? 0.8),
      title: titleById.get(edge.target_record_id) ?? edge.target_record_id,
      authority_effect: "none",
    });
  }

  for (const assoc of raw.associated ?? []) {
    crossRecordConnections.push({
      from_record_id: assoc.anchor_record_id,
      to_record_id: assoc.record_id,
      relation_type: assoc.relation_type,
      hop: assoc.hop,
      activation_score: Number(assoc.activation_score),
      title: assoc.title,
      authority_effect: "none",
    });
  }

  if (crossRecordConnections.length > 0) {
    const top = crossRecordConnections.slice(0, 3);
    actionableGuidance.push(
      `Inspect ${crossRecordConnections.length} graph-associated record(s) (top: ${
        top.map((c) => `${c.relation_type} -> "${c.title}" (${c.to_record_id})`).join("; ")
      }) before finalizing decisions.`,
    );
  }

  const retrievedIds = (raw.retrieved ?? []).map((r) => r.id);
  const associatedIds = (raw.associated ?? []).map((a) => a.record_id);

  if (retrievedIds.length === 0 && associatedIds.length === 0) {
    actionableGuidance.push(
      "No matching records found in authorized substrate; abstain from inventing organizational history.",
    );
  } else {
    actionableGuidance.push(
      `When returning consequential outcomes via cognitive_preserve, cite retrieved_record_ids and the exact applied_record_ids with application_rationale to preserve bidirectional provenance.`,
    );
  }

  return {
    schema: "neuralsynch.cognitive-synthesis.v1",
    client_id: raw.client_id,
    project_key: raw.project_key ?? null,
    query: raw.query,
    context_digest: raw.context_digest,
    governing_constraints: governingConstraints,
    risk_alerts: riskAlerts,
    applicable_practices: applicablePractices,
    cross_record_connections: crossRecordConnections,
    actionable_guidance: actionableGuidance,
    provenance_handle: {
      context_digest: raw.context_digest,
      client_id: raw.client_id,
      project_key: raw.project_key ?? null,
      retrieved_record_ids: retrievedIds,
      associated_record_ids: associatedIds,
    },
    epistemic_status: {
      connectivity: raw.epistemic_guarantees?.connectivity ?? "authenticated",
      delivery: "synthesized_cognitive_packet",
      application_proven: false,
      learning_credit: "none",
      similarity_used_for_authority: false,
      provider_calls: 0,
      nuu: 0,
    },
  };
}
