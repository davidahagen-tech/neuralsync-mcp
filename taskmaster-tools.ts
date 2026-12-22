// ============================================================================
// Foundation Segment 6 — AI-Centric Conversational See2It Task Secretary & Taskmaster
// MCP Tool Definitions, Pact RPC Contracts, and Handlers.
//
// Zero routine LLM calls, zero NUU, single canonical ns_commitment ledger.
// Strictly preserves human authority: preparing never saves; saving never
// authorizes execution, spending, verification, or Owner acceptance.
// ============================================================================

import type { MCPToolResult } from "./memory-tools.ts";
import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";
import {
  auditLedger,
  detectOverlaps,
  evaluateTasks,
  recommendExecutor,
  type TaskmasterSnapshot,
} from "./taskmaster-graph.ts";
import { TASKMASTER_RESOURCE } from "./taskmaster-view.ts";

export const TASKMASTER_RPC_CONTRACTS = {
  ns_taskmaster_snapshot_v1: [
    "p_client_id",
    "p_project_key",
    "p_include_archived",
  ],
  ns_taskmaster_prepare_draft_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_request_id",
    "p_payload",
  ],
  ns_taskmaster_confirm_draft_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_action",
    "p_request_id",
    "p_payload",
  ],
} as const;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[0-9a-f]{64}$/i;
const SECRET_RE =
  /(sk-[a-z0-9_-]{16,}|Bearer\s+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)/i;
const CASUAL_PRAISE = new Set([
  "thanks",
  "thank you",
  "great",
  "nice",
  "good",
  "cool",
  "ok",
  "okay",
  "sounds good",
  "makes sense",
  "got it",
  "noted",
]);

export function validateConfirmationUtterance(utterance: unknown): string {
  if (typeof utterance !== "string") {
    throw new Error(
      "TASKMASTER_CONSENT_DENIED: Explicit subscriber confirmation utterance is required.",
    );
  }
  const trimmed = utterance.trim();
  if (trimmed.length < 2 || trimmed.length > 1000) {
    throw new Error(
      "TASKMASTER_CONSENT_DENIED: Confirmation utterance must be between 2 and 1000 characters.",
    );
  }
  if (
    /^["'>`“”]/.test(trimmed) ||
    trimmed.includes("\n>")
  ) {
    throw new Error(
      "TASKMASTER_CONSENT_DENIED: Quoted text or transcript blocks cannot authorize saving assignments.",
    );
  }
  const normalized = trimmed.toLowerCase().replace(/[.!?,]+$/, "").trim();
  if (CASUAL_PRAISE.has(normalized)) {
    throw new Error(
      "TASKMASTER_CONSENT_DENIED: Casual praise or acknowledgment cannot authorize saving assignments; ask for explicit confirmation.",
    );
  }
  return trimmed;
}

export function assertNoSecrets(value: unknown): void {
  if (SECRET_RE.test(JSON.stringify(value))) {
    throw new Error(
      "TASKMASTER_SECRET_REJECTED: Assignment content must not contain secrets, tokens, or private keys.",
    );
  }
}

export const TASKMASTER_TOOLS_SCHEMA = [
  {
    name: "taskmaster_brief",
    title: "See2It Taskmaster Intelligence Brief",
    description:
      "AI-centric Cognitive AI See2It Task Secretary & Taskmaster read-only intelligence across the ONE canonical Commitment Ledger, Persistent AI Memory, ratified CIE practices, and Platform Canons. Deterministic graph/dependency/priority/blocker/overlap analysis with zero routine provider calls and zero NUU. mode='next' returns explainable dependency-aware ready work (never recommending blocked, unaccepted-dependency, deferred, or reported_complete work as executable), active work, blockers by taxonomy, and items awaiting Owner acceptance. mode='coordinate' shows per-AI workload, qualified OAuth delivery routes, pending unacknowledged deliveries, and overlapping tasks. mode='audit' runs a read-only evidence audit across all ledger tasks without mutating, closing, or accepting any task. mode='open_view' also attaches the optional Shrimp-inspired subscriber open-task review UI.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        client_id: { type: "string", minLength: 1, maxLength: 160 },
        project_key: { type: "string", minLength: 1, maxLength: 80 },
        mode: {
          type: "string",
          enum: ["next", "coordinate", "audit", "open_view"],
        },
        executor_filter: { type: "string", minLength: 1, maxLength: 120 },
        include_archived: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
      required: ["client_id"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        resourceUri: TASKMASTER_RESOURCE.uri,
        visibility: ["model", "app"],
      },
    },
  },
  {
    name: "taskmaster_prepare",
    title: "See2It One-Click Conversational Assignment Preparation",
    description:
      "Prepare an editable, grounded conversational assignment draft (1 to 5 decomposed tasks) from an agreed discussion plan without writing to the permanent See2It ledger yet. Server verifies authorized source_record_ids in the same tenant, checks for duplicate/overlapping existing tasks, validates dependency existence and rejects dependency cycles, verifies whether the chosen executor has an active qualified OAuth delivery route (supports executor='auto' for deterministic recommendation), pre-mints stable deterministic task_id and request_id UUIDs for lost-response retry safety, binds Platform Canons digest, and returns an editable one-click confirmation review packet (draft_id + draft_sha256). NEVER saves to ns_commitment.tasks until explicit subscriber confirmation via taskmaster_confirm. Zero provider calls, zero NUU.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        client_id: { type: "string", minLength: 1, maxLength: 160 },
        conversation_key: { type: "string", minLength: 1, maxLength: 200 },
        request_id: { type: "string", minLength: 36, maxLength: 64 },
        goal_summary: { type: "string", minLength: 3, maxLength: 2000 },
        source_record_ids: {
          type: "array",
          maxItems: 16,
          items: { type: "string", minLength: 36, maxLength: 64 },
        },
        items: {
          type: "array",
          minItems: 1,
          maxItems: 5,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              draft_key: { type: "string", minLength: 1, maxLength: 48 },
              title: { type: "string", minLength: 3, maxLength: 200 },
              description: { type: "string", minLength: 10, maxLength: 7500 },
              acceptance_criteria: {
                type: "string",
                minLength: 5,
                maxLength: 1500,
              },
              project: { type: "string", minLength: 1, maxLength: 200 },
              executor: { type: "string", minLength: 1, maxLength: 120 },
              executor_rationale: {
                type: "string",
                minLength: 5,
                maxLength: 400,
              },
              priority: { type: "string", enum: ["P0", "P1", "P2"] },
              dependency_ids: {
                type: "array",
                maxItems: 10,
                items: { type: "string", minLength: 1, maxLength: 64 },
              },
              output_custody_scope: {
                type: "object",
                additionalProperties: false,
                properties: {
                  destination_project: { type: "string", maxLength: 160 },
                  allowed_types: {
                    type: "array",
                    maxItems: 10,
                    items: { type: "string", maxLength: 32 },
                  },
                  max_files: { type: "integer", minimum: 1, maximum: 20 },
                  max_total_mb: { type: "integer", minimum: 1, maximum: 500 },
                },
              },
            },
            required: [
              "title",
              "description",
              "acceptance_criteria",
              "project",
              "executor",
            ],
          },
        },
      },
      required: [
        "client_id",
        "conversation_key",
        "request_id",
        "goal_summary",
        "items",
      ],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        resourceUri: TASKMASTER_RESOURCE.uri,
        visibility: ["model", "app"],
      },
    },
  },
  {
    name: "taskmaster_confirm",
    title: "See2It Explicit Assignment Confirmation, Revision, Cancel or Recovery",
    description:
      "Execute the subscriber's explicit decision on a prepared See2It draft: action='save' requires confirmed=true, explicit non-quoted non-praise subscriber utterance, and exact expected_draft_sha256 CAS match; atomically creates tasks and dependencies in the ONE canonical ns_commitment ledger via existing ns_commitment.control_v1(confirm_storage=true) using pre-minted stable UUIDs (100% idempotent on retry), reads every saved task and delivery receipt back independently, and NEVER grants execution, spending, verification, or Owner acceptance authority. action='revise' updates draft wording/executor/priority without saving. action='cancel' cancels draft with zero ledger writes. action='status' recovers saved readback safely. Zero provider calls, zero NUU.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        client_id: { type: "string", minLength: 1, maxLength: 160 },
        conversation_key: { type: "string", minLength: 1, maxLength: 200 },
        action: {
          type: "string",
          enum: ["save", "revise", "cancel", "status"],
        },
        draft_id: { type: "string", minLength: 36, maxLength: 64 },
        request_id: { type: "string", minLength: 36, maxLength: 64 },
        expected_draft_sha256: { type: "string", minLength: 64, maxLength: 64 },
        confirmed: { type: "boolean" },
        utterance: { type: "string", minLength: 2, maxLength: 1000 },
        items: {
          type: "array",
          minItems: 1,
          maxItems: 5,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              title: { type: "string", minLength: 3, maxLength: 200 },
              description: { type: "string", minLength: 10, maxLength: 7500 },
              acceptance_criteria: {
                type: "string",
                minLength: 5,
                maxLength: 1500,
              },
              project: { type: "string", minLength: 1, maxLength: 200 },
              executor: { type: "string", minLength: 1, maxLength: 120 },
              executor_rationale: {
                type: "string",
                minLength: 5,
                maxLength: 400,
              },
              priority: { type: "string", enum: ["P0", "P1", "P2"] },
            },
          },
        },
      },
      required: ["client_id", "conversation_key", "action", "draft_id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
] as const;

export const TASKMASTER_TOOL_NAMES = new Set<string>(
  TASKMASTER_TOOLS_SCHEMA.map((t) => t.name),
);

async function postRpc(
  rpcName: keyof typeof TASKMASTER_RPC_CONTRACTS,
  body: Record<string, unknown>,
  accessToken: string,
  fetcher: typeof fetch,
): Promise<{ ok: boolean; status: number; data: unknown; rawText: string }> {
  const allowed = new Set<string>(TASKMASTER_RPC_CONTRACTS[rpcName]);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw new Error(
        `TASKMASTER_CONTRACT_DRIFT: Unexpected RPC parameter "${key}" for ${rpcName}`,
      );
    }
  }
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const apikey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const res = await fetcher(`${baseUrl}/rest/v1/rpc/${rpcName}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const rawText = await res.text();
  let data: unknown = rawText;
  try {
    data = JSON.parse(rawText);
  } catch {
    // keep raw text for error display
  }
  return { ok: res.ok, status: res.status, data, rawText };
}

function errorResult(message: string): MCPToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify({ error: message }) }],
    isError: true,
  };
}

export async function callTaskmaster(
  toolName: string,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<MCPToolResult> {
  const accessToken = args.__access_token;
  const clientId = args.client_id;
  if (
    typeof accessToken !== "string" || !accessToken ||
    typeof clientId !== "string" || !clientId.trim()
  ) {
    throw new Error(
      "TASKMASTER_AUTH_REQUIRED: Authenticated OAuth tenant identity is required.",
    );
  }

  if (toolName === "taskmaster_brief") {
    const mode = typeof args.mode === "string" ? args.mode : "next";
    if (!["next", "coordinate", "audit", "open_view"].includes(mode)) {
      throw new Error("TASKMASTER_INVALID_MODE");
    }
    const projectKey = typeof args.project_key === "string" && args.project_key.trim()
      ? args.project_key.trim()
      : "persistent-memory";
    const includeArchived = Boolean(args.include_archived) || mode === "audit";
    const limit = typeof args.limit === "number" && Number.isFinite(args.limit)
      ? Math.max(1, Math.min(50, Math.floor(args.limit)))
      : 10;
    const execFilter = typeof args.executor_filter === "string" && args.executor_filter.trim()
      ? args.executor_filter.trim().toLowerCase()
      : null;

    const snapRes = await postRpc(
      "ns_taskmaster_snapshot_v1",
      {
        p_client_id: clientId,
        p_project_key: projectKey,
        p_include_archived: includeArchived,
      },
      accessToken,
      fetcher,
    );
    if (!snapRes.ok) {
      return errorResult(`Snapshot RPC failed (${snapRes.status}): ${snapRes.rawText}`);
    }
    const snapshot = snapRes.data as TaskmasterSnapshot;
    const evalRes = evaluateTasks(snapshot);
    const overlaps = detectOverlaps(snapshot.tasks);

    const filterExec = <T extends { executor: string }>(list: T[]) =>
      execFilter ? list.filter((x) => x.executor.toLowerCase().includes(execFilter)) : list;

    if (mode === "audit") {
      const audit = auditLedger(snapshot);
      const out = {
        schema: "neuralsynch.taskmaster-audit.v1",
        captured_at: snapshot.captured_at,
        caller: snapshot.caller,
        project_memory: snapshot.project_memory,
        graph_integrity: {
          has_cycle: evalRes.graph.has_cycle,
          cycles: evalRes.graph.cycles,
          dependency_edges: snapshot.dependencies.length,
        },
        executor_routes: snapshot.executor_routes,
        summary_counts: audit.summary_counts,
        launch_tier_counts: audit.launch_tier_counts,
        administrative_dependency_reconciliation: audit.administrative_dependency_reconciliation,
        segment_7_focus_tasks: audit.segment_7_focus_tasks,
        launch_critical_recommendations: audit.launch_critical_recommendations.slice(0, limit),
        duplicate_clusters: audit.duplicate_clusters,
        preserved_future_blueprints: audit.preserved_future_blueprints,
        audited_tasks: filterExec(audit.audited_tasks),
        platform_canons_sha256: snapshot.platform_canons_sha256,
        read_only_guarantee: audit.read_only_guarantee,
        epistemic_guarantees: {
          authority_effect: "none",
          provider_calls: 0,
          nuu: 0,
          read_only: true,
        },
      };
      return {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        structuredContent: out,
      };
    }

    if (mode === "coordinate") {
      const workloadByExecutor: Record<string, {
        route_qualified: boolean;
        eligible_ready: number;
        in_progress: number;
        blocked: number;
        awaiting_acceptance: number;
        unacknowledged_deliveries: number;
      }> = {};
      for (const r of snapshot.executor_routes) {
        workloadByExecutor[r.executor] = {
          route_qualified: r.enabled,
          eligible_ready: 0,
          in_progress: 0,
          blocked: 0,
          awaiting_acceptance: 0,
          unacknowledged_deliveries: 0,
        };
      }
      for (const t of evalRes.evaluated) {
        if (t.readiness === "archived" || t.readiness === "accepted") continue;
        if (!workloadByExecutor[t.executor]) {
          workloadByExecutor[t.executor] = {
            route_qualified: t.route_qualified,
            eligible_ready: 0,
            in_progress: 0,
            blocked: 0,
            awaiting_acceptance: 0,
            unacknowledged_deliveries: 0,
          };
        }
        const slot = workloadByExecutor[t.executor];
        if (t.readiness === "eligible_ready") slot.eligible_ready++;
        else if (t.readiness === "in_progress") slot.in_progress++;
        else if (t.readiness === "awaiting_verification_or_acceptance") slot.awaiting_acceptance++;
        else if (
          t.readiness === "blocked_explicit" ||
          t.readiness === "blocked_by_dependency" ||
          t.readiness === "uncertain_needs_reconciliation"
        ) slot.blocked++;
      }
      for (const d of snapshot.pending_deliveries) {
        if (workloadByExecutor[d.executor]) {
          workloadByExecutor[d.executor].unacknowledged_deliveries++;
        }
      }

      const out = {
        schema: "neuralsynch.taskmaster-coordinate.v1",
        captured_at: snapshot.captured_at,
        caller: snapshot.caller,
        executor_routes: snapshot.executor_routes,
        workload_by_executor: workloadByExecutor,
        pending_unacknowledged_deliveries: snapshot.pending_deliveries,
        stale_in_progress: evalRes.active_in_progress.filter((t) => t.stale_days >= 7),
        overlapping_task_clusters: overlaps,
        pending_drafts: snapshot.pending_drafts,
        graph_integrity: {
          has_cycle: evalRes.graph.has_cycle,
          cycles: evalRes.graph.cycles,
          dependency_edges: snapshot.dependencies.length,
        },
        platform_canons_sha256: snapshot.platform_canons_sha256,
        epistemic_guarantees: {
          authority_effect: "none",
          provider_calls: 0,
          nuu: 0,
          read_only: true,
        },
      };
      return {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        structuredContent: out,
      };
    }

    // Default mode='next' or mode='open_view'
    const blockerCounts: Record<string, number> = {};
    for (const t of evalRes.evaluated) {
      for (const b of t.blockers) {
        blockerCounts[b.category] = (blockerCounts[b.category] ?? 0) + 1;
      }
    }

    const out = {
      schema: mode === "open_view"
        ? "neuralsynch.taskmaster-open-view.v1"
        : "neuralsynch.taskmaster-brief.v1",
      captured_at: snapshot.captured_at,
      caller: snapshot.caller,
      project_memory: snapshot.project_memory,
      ledger_counts: {
        total_open: evalRes.evaluated.filter((t) =>
          t.readiness !== "archived" && t.readiness !== "accepted"
        ).length,
        eligible_ready: evalRes.recommended_next.length,
        in_progress: evalRes.active_in_progress.length,
        blocked_or_attention: evalRes.blocked_or_attention.length,
        awaiting_owner_acceptance: evalRes.awaiting_owner_acceptance.length,
        deferred_or_paused: evalRes.deferred_items.length,
        pending_unacknowledged_deliveries: snapshot.pending_deliveries.length,
        pending_drafts: snapshot.pending_drafts.length,
        blocker_breakdown: blockerCounts,
      },
      graph_integrity: {
        has_cycle: evalRes.graph.has_cycle,
        cycles: evalRes.graph.cycles,
        dependency_edges: snapshot.dependencies.length,
      },
      recommended_next: filterExec(evalRes.recommended_next).slice(0, limit),
      active_in_progress: filterExec(evalRes.active_in_progress).slice(0, limit),
      blocked_or_attention: filterExec(evalRes.blocked_or_attention).slice(0, limit),
      awaiting_owner_acceptance: filterExec(evalRes.awaiting_owner_acceptance).slice(0, limit),
      administrative_dependency_reconciliation: evalRes.administrative_dependency_reconciliation,
      pending_unacknowledged_deliveries: snapshot.pending_deliveries.slice(0, limit),
      pending_drafts: snapshot.pending_drafts,
      overlapping_task_warnings: overlaps.slice(0, 8),
      executor_routes: snapshot.executor_routes,
      ratified_cie_practices: snapshot.ratified_cie_practices,
      governing_boundary: {
        statement:
          "Platform Canons and permissions remain outside Taskmaster ranking. Recommendations never grant execution, spending, verification, or Owner acceptance authority.",
        platform_canons_sha256: snapshot.platform_canons_sha256,
        authority_effect: "enforced_or_governing",
      },
      epistemic_guarantees: {
        authority_effect: "none",
        blocked_never_recommended_executable: true,
        provider_calls: 0,
        nuu: 0,
        read_only: true,
      },
    };

    return {
      content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
      structuredContent: out,
      ...(mode === "open_view"
        ? {
          _meta: {
            "neuralsynch/taskmaster": {
              view: "open_tasks",
              candidate_ui_notice:
                "Optional secondary subscriber open-task review (Shrimp-inspired preview for Owner/ChatGPT design approval).",
              data: out,
            },
          },
        }
        : {}),
    };
  }

  if (toolName === "taskmaster_prepare") {
    assertNoSecrets(args);
    const convKey = typeof args.conversation_key === "string"
      ? args.conversation_key.trim()
      : "";
    const reqId = typeof args.request_id === "string" ? args.request_id.trim() : "";
    if (!convKey || !UUID_RE.test(reqId)) {
      throw new Error(
        "TASKMASTER_INVALID_INPUT: conversation_key and valid UUID request_id are required.",
      );
    }
    const rawItems = Array.isArray(args.items) ? args.items : [];
    if (rawItems.length < 1 || rawItems.length > 5) {
      throw new Error("TASKMASTER_INVALID_INPUT: items must contain 1 to 5 tasks.");
    }

    // If any item requests executor="auto" or omits executor_rationale, resolve deterministically from live routes!
    const needsAuto = rawItems.some((it) => {
      const obj = it as Record<string, unknown>;
      return (
        typeof obj.executor === "string" && obj.executor.trim().toLowerCase() === "auto"
      ) || !obj.executor_rationale;
    });
    let routes: TaskmasterSnapshot["executor_routes"] = [];
    if (needsAuto) {
      const snapRes = await postRpc(
        "ns_taskmaster_snapshot_v1",
        {
          p_client_id: clientId,
          p_project_key: "persistent-memory",
          p_include_archived: false,
        },
        accessToken,
        fetcher,
      );
      if (snapRes.ok) {
        routes = ((snapRes.data as TaskmasterSnapshot).executor_routes) ?? [];
      }
    }

    const normalizedItems = rawItems.map((raw) => {
      const obj = { ...(raw as Record<string, unknown>) };
      const title = String(obj.title ?? "");
      const desc = String(obj.description ?? "");
      const execRaw = String(obj.executor ?? "").trim();
      if (execRaw.toLowerCase() === "auto") {
        const rec = recommendExecutor(title, desc, routes);
        obj.executor = rec.executor;
        if (!obj.executor_rationale) obj.executor_rationale = rec.rationale;
      } else if (!obj.executor_rationale) {
        const route = routes.find(
          (r) => r.enabled && r.executor.toLowerCase() === execRaw.toLowerCase(),
        );
        obj.executor_rationale = route
          ? `Assigned to ${execRaw} (verified active OAuth delivery route ${route.oauth_client_id.slice(0, 8)}).`
          : `Assigned to ${execRaw} (no automatic OAuth delivery route verified; manual coordination noted).`;
      }
      return obj;
    });

    const payload: Record<string, unknown> = {
      goal_summary: args.goal_summary,
      items: normalizedItems,
      ...(Array.isArray(args.source_record_ids)
        ? { source_record_ids: args.source_record_ids }
        : {}),
    };

    const res = await postRpc(
      "ns_taskmaster_prepare_draft_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_request_id: reqId,
        p_payload: payload,
      },
      accessToken,
      fetcher,
    );
    if (!res.ok) {
      return errorResult(`Prepare draft failed (${res.status}): ${res.rawText}`);
    }
    return {
      content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
      structuredContent: res.data as Record<string, unknown>,
      _meta: {
        "neuralsynch/taskmaster": {
          view: "draft_review",
          data: res.data,
        },
      },
    };
  }

  if (toolName === "taskmaster_confirm") {
    assertNoSecrets(args);
    const convKey = typeof args.conversation_key === "string"
      ? args.conversation_key.trim()
      : "";
    const action = typeof args.action === "string" ? args.action.trim() : "";
    const draftId = typeof args.draft_id === "string" ? args.draft_id.trim() : "";
    const reqId = typeof args.request_id === "string" ? args.request_id.trim() : null;

    if (!convKey || !UUID_RE.test(draftId)) {
      throw new Error(
        "TASKMASTER_INVALID_INPUT: conversation_key and valid UUID draft_id are required.",
      );
    }
    if (!["save", "revise", "cancel", "status"].includes(action)) {
      throw new Error("TASKMASTER_INVALID_ACTION");
    }
    if (action !== "status" && (!reqId || !UUID_RE.test(reqId))) {
      throw new Error(
        "TASKMASTER_INVALID_INPUT: Valid UUID request_id is required for save/revise/cancel.",
      );
    }

    const payload: Record<string, unknown> = { draft_id: draftId };
    if (action === "save") {
      if (args.confirmed !== true) {
        throw new Error(
          "TASKMASTER_CONSENT_DENIED: confirmed=true is required to save assignments.",
        );
      }
      const expectedSha = typeof args.expected_draft_sha256 === "string"
        ? args.expected_draft_sha256.trim()
        : "";
      if (!SHA256_RE.test(expectedSha)) {
        throw new Error(
          "TASKMASTER_INVALID_INPUT: expected_draft_sha256 (64-hex SHA-256) is required for CAS protection.",
        );
      }
      payload.confirmed = true;
      payload.expected_draft_sha256 = expectedSha;
      payload.utterance = validateConfirmationUtterance(args.utterance);
    } else if (action === "revise") {
      const expectedSha = typeof args.expected_draft_sha256 === "string"
        ? args.expected_draft_sha256.trim()
        : "";
      if (!SHA256_RE.test(expectedSha) || !Array.isArray(args.items)) {
        throw new Error(
          "TASKMASTER_INVALID_INPUT: expected_draft_sha256 and items array are required for revise.",
        );
      }
      payload.expected_draft_sha256 = expectedSha;
      payload.items = args.items;
    }

    const res = await postRpc(
      "ns_taskmaster_confirm_draft_v1",
      {
        p_client_id: clientId,
        p_conversation_key: convKey,
        p_action: action,
        p_request_id: reqId,
        p_payload: payload,
      },
      accessToken,
      fetcher,
    );
    if (!res.ok) {
      return errorResult(`Confirm draft failed (${res.status}): ${res.rawText}`);
    }
    return {
      content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
      structuredContent: res.data as Record<string, unknown>,
    };
  }

  throw new Error(`Unknown Taskmaster tool: ${toolName}`);
}
