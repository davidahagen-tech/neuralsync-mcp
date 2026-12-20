// Bidirectional Cognitive AI MCP tools — cognitive_context, cognitive_preserve, cognitive_verify.
// Reuses existing OAuth 2.1 user-token PostgREST RPC transport (zero service_role,
// zero paid inference, zero NUU, strict tenant isolation).
// Assignment: See2It 2972b3e9-b185-4351-bc62-80a27f6c68bf (P0, Antigravity).

import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";
import {
  type CognitiveContextRaw,
  synthesizeCognitiveGuidance,
} from "./cognitive-synthesis.ts";

export interface CognitiveToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_KEY_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const SECRET_RE =
  /(sk-[a-z0-9_-]{16,}|Bearer\s+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)/i;

const VALID_RELATION_TYPES = new Set([
  "references",
  "implements",
  "depends_on",
  "contradicts",
  "related_to",
]);

const VALID_OUTCOME_STATUSES = new Set([
  "recorded",
  "verified_local",
  "pending_independent_review",
  "unverified",
]);

// Machine-checked RPC parameter contracts (consumer-contract guard against PGRST202 drift).
export const COGNITIVE_RPC_CONTRACTS = {
  ns_cognitive_retrieve_v1: [
    "p_client_id",
    "p_query_text",
    "p_project_key",
    "p_query_embedding",
    "p_subject_key",
    "p_scope_key",
    "p_content_type",
    "p_domain",
    "p_limit",
    "p_max_hops",
    "p_include_practices",
  ],
  ns_cognitive_preserve_v1: [
    "p_client_id",
    "p_conversation_key",
    "p_request_id",
    "p_project_key",
    "p_title",
    "p_body",
    "p_content_type",
    "p_domain",
    "p_subject_key",
    "p_scope_key",
    "p_retrieved_record_ids",
    "p_applied_record_ids",
    "p_application_rationale",
    "p_associations",
    "p_outcome_status",
    "p_task_id",
    "p_tags",
  ],
  ns_cognitive_verify_v1: [
    "p_client_id",
    "p_record_id",
  ],
  ns_cognitive_brief_v1: [
    "p_client_id",
    "p_project_key",
    "p_topic",
    "p_host_mapping",
    "p_limit",
    "p_max_hops",
  ],
} as const;

const str = (max = 160) => ({ type: "string", minLength: 1, maxLength: max });

export const COGNITIVE_TOOLS_SCHEMA = [
  {
    name: "cognitive_context",
    description:
      "Retrieve, associate, and deterministically synthesize authorized NeuralSynch cognitive context for a work query. Combines RRF multi-modal retrieval, 1-2 hop spreading-activation graph traversal (ns_record_relations + ns_authority_lineage), exact governing authority resolution, Platform Canons, active project blockers, contradiction/supersession alerts, and ratified practices. Read-only, zero paid inference, zero NUU. Relevance never confers governing authority.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        client_id: str(160),
        query: {
          type: "string",
          minLength: 1,
          maxLength: 500,
          description:
            "Natural-language topic, problem, or requirement to retrieve and associate cognitive context for. Optional when project_key or host_mapping is provided (auto-derives task-aware query from active project state).",
        },
        project_key: str(80),
        host_mapping: str(600),
        hook_event: {
          type: "string",
          enum: ["SessionStart", "UserPromptSubmit"],
          description:
            "Optional hook event for automatic task-aware hook delivery (returns bounded hookSpecificOutput.additionalContext <= 2400 bytes).",
        },
        subject_key: str(160),
        scope_key: str(160),
        content_type: str(80),
        domain: str(120),
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 20,
          description: "Max primary retrieved anchor records (default 8).",
        },
        max_hops: {
          type: "integer",
          minimum: 0,
          maximum: 2,
          description: "Spreading-activation graph hops (0, 1, or 2; default 2).",
        },
        include_practices: {
          type: "boolean",
          description: "Include ratified ns_learning practices if granted (default true).",
        },
      },
    },
  },
  {
    name: "cognitive_preserve",
    description:
      "Preserve a consequential cognitive work outcome into the canonical NeuralSynch substrate with W3C-PROV provenance (retrieved_record_ids, applied_record_ids, application_rationale) and typed correlation-graph edges (ns_record_relations) so subsequent authorized sessions and hosts can retrieve and reuse it. Supporting authority only (never promotes to governing or asserts learning credit). Idempotent by request_id UUID; independently verified by readback before returning success.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        client_id: str(160),
        conversation_key: {
          type: "string",
          minLength: 1,
          maxLength: 200,
          description:
            "Verified stable host conversation ID or URL for this session (never a NeuralSynch credential or working-session UUID).",
        },
        request_id: {
          type: "string",
          format: "uuid",
          description:
            "Idempotency UUID for this preservation write. Reuse the exact UUID and payload on retry.",
        },
        project_key: {
          type: "string",
          minLength: 3,
          maxLength: 80,
          description: "Registered project key (e.g. persistent-memory).",
        },
        title: {
          type: "string",
          minLength: 1,
          maxLength: 300,
          description: "Concise title for the consequential cognitive outcome.",
        },
        body: {
          type: "string",
          minLength: 1,
          maxLength: 65536,
          description: "Structured consequential finding, analysis, or verified outcome. Never include secrets or raw transcripts.",
        },
        content_type: str(80),
        domain: str(120),
        subject_key: str(160),
        scope_key: str(160),
        retrieved_record_ids: {
          type: "array",
          maxItems: 40,
          items: { type: "string", format: "uuid" },
          description: "Authorized record UUIDs retrieved during cognitive consultation.",
        },
        applied_record_ids: {
          type: "array",
          maxItems: 40,
          items: { type: "string", format: "uuid" },
          description: "Subset of retrieved record UUIDs that substantively influenced reasoning or implementation.",
        },
        application_rationale: {
          type: "string",
          maxLength: 4000,
          description: "Concrete explanation of how the applied intelligence shaped this outcome.",
        },
        associations: {
          type: "array",
          maxItems: 25,
          description: "Explicit typed graph associations linking this outcome to existing same-tenant records.",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              target_record_id: { type: "string", format: "uuid" },
              relation_type: {
                type: "string",
                enum: ["references", "implements", "depends_on", "contradicts", "related_to"],
              },
              relationship_kind: str(80),
              strength: { type: "number", minimum: 0, maximum: 1 },
              note: { type: "string", maxLength: 500 },
            },
            required: ["target_record_id", "relation_type"],
          },
        },
        outcome_status: {
          type: "string",
          enum: ["recorded", "verified_local", "pending_independent_review", "unverified"],
        },
        task_id: { type: "string", format: "uuid" },
        tags: {
          type: "array",
          maxItems: 20,
          items: str(80),
        },
      },
      required: ["conversation_key", "request_id", "project_key", "title", "body"],
    },
  },
  {
    name: "cognitive_verify",
    description:
      "Independently verify a preserved cognitive outcome record by UUID: confirms storage persistence, content_hash, supporting authority state, W3C-PROV provenance, and persisted correlation-graph edges. Read-only, zero paid inference, zero NUU.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        client_id: str(160),
        record_id: {
          type: "string",
          format: "uuid",
          description: "UUID of the preserved ns_records cognitive outcome to verify.",
        },
      },
      required: ["record_id"],
    },
  },
];

const ALLOWED_FIELDS: Record<string, string[]> = {
  cognitive_context: [
    "client_id",
    "query",
    "project_key",
    "host_mapping",
    "hook_event",
    "subject_key",
    "scope_key",
    "content_type",
    "domain",
    "limit",
    "max_hops",
    "include_practices",
  ],
  cognitive_preserve: [
    "client_id",
    "conversation_key",
    "request_id",
    "project_key",
    "title",
    "body",
    "content_type",
    "domain",
    "subject_key",
    "scope_key",
    "retrieved_record_ids",
    "applied_record_ids",
    "application_rationale",
    "associations",
    "outcome_status",
    "task_id",
    "tags",
  ],
  cognitive_verify: ["client_id", "record_id"],
};

function assertUuidArray(arr: unknown, field: string, maxItems: number): string[] {
  if (arr === undefined) return [];
  if (!Array.isArray(arr) || arr.length > maxItems) {
    throw new Error(`INVALID_COGNITIVE_INPUT: ${field} must be an array of at most ${maxItems} UUIDs`);
  }
  for (const item of arr) {
    if (typeof item !== "string" || !UUID_RE.test(item)) {
      throw new Error(`INVALID_COGNITIVE_INPUT: ${field} contains an invalid UUID`);
    }
  }
  return arr;
}

export function validateCognitivePreserveInput(args: Record<string, unknown>): void {
  const conv = args.conversation_key;
  if (typeof conv !== "string" || conv !== conv.trim() || conv.length < 1 || conv.length > 200) {
    throw new Error("INVALID_COGNITIVE_INPUT: conversation_key must be a trimmed non-empty string <= 200 chars");
  }
  if (typeof args.request_id !== "string" || !UUID_RE.test(args.request_id)) {
    throw new Error("INVALID_COGNITIVE_INPUT: request_id must be a valid UUID");
  }
  if (typeof args.project_key !== "string" || !PROJECT_KEY_RE.test(args.project_key)) {
    throw new Error("INVALID_COGNITIVE_INPUT: project_key must match ^[a-z0-9][a-z0-9-]{2,79}$");
  }
  if (typeof args.title !== "string" || args.title.trim().length < 1 || args.title.length > 300) {
    throw new Error("INVALID_COGNITIVE_INPUT: title must be 1..300 characters");
  }
  if (typeof args.body !== "string" || args.body.trim().length < 1 || args.body.length > 65536) {
    throw new Error("INVALID_COGNITIVE_INPUT: body must be 1..65536 characters");
  }
  if (args.outcome_status !== undefined && !VALID_OUTCOME_STATUSES.has(String(args.outcome_status))) {
    throw new Error("INVALID_COGNITIVE_INPUT: unsupported outcome_status");
  }
  if (args.task_id !== undefined && (typeof args.task_id !== "string" || !UUID_RE.test(args.task_id))) {
    throw new Error("INVALID_COGNITIVE_INPUT: task_id must be a valid UUID");
  }
  assertUuidArray(args.retrieved_record_ids, "retrieved_record_ids", 40);
  assertUuidArray(args.applied_record_ids, "applied_record_ids", 40);

  if (args.associations !== undefined) {
    if (!Array.isArray(args.associations) || args.associations.length > 25) {
      throw new Error("INVALID_COGNITIVE_INPUT: associations must be an array of at most 25 objects");
    }
    for (const assoc of args.associations) {
      if (!assoc || typeof assoc !== "object" || Array.isArray(assoc)) {
        throw new Error("INVALID_COGNITIVE_INPUT: each association must be an object");
      }
      const a = assoc as Record<string, unknown>;
      if (typeof a.target_record_id !== "string" || !UUID_RE.test(a.target_record_id)) {
        throw new Error("INVALID_COGNITIVE_INPUT: association target_record_id must be a valid UUID");
      }
      if (typeof a.relation_type !== "string" || !VALID_RELATION_TYPES.has(a.relation_type)) {
        throw new Error("INVALID_COGNITIVE_INPUT: association relation_type is unsupported");
      }
      if (a.strength !== undefined && (typeof a.strength !== "number" || !Number.isFinite(a.strength) || a.strength < 0 || a.strength > 1)) {
        throw new Error("INVALID_COGNITIVE_INPUT: association strength must be in [0, 1]");
      }
    }
  }

  const secretProbe = JSON.stringify({
    title: args.title,
    body: args.body,
    application_rationale: args.application_rationale ?? "",
    associations: args.associations ?? [],
  });
  if (SECRET_RE.test(secretProbe)) {
    throw new Error("COGNITIVE_SECRET_REJECTED: credentials or tokens must not be preserved in cognitive outcomes");
  }
}

async function callSupabaseRpc(
  fnName: keyof typeof COGNITIVE_RPC_CONTRACTS,
  body: Record<string, unknown>,
  accessToken: string,
  fetcher: typeof fetch,
  retries = 0,
): Promise<{ ok: boolean; status: number; text: string }> {
  const baseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? DEFAULT_SUPABASE_PUBLISHABLE_KEY;

  let lastStatus = 0;
  let lastText = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetcher(`${baseUrl}/rest/v1/rpc/${fnName}`, {
        method: "POST",
        redirect: "error",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      });
      lastStatus = response.status;
      lastText = await response.text();
      if (lastStatus >= 500 && attempt < retries) continue;
      if (lastText.length > 200000) {
        throw new Error("COGNITIVE_RESPONSE_BOUND");
      }
      return { ok: response.ok, status: lastStatus, text: lastText };
    } catch (err) {
      if (attempt < retries) continue;
      throw err;
    }
  }
  return { ok: false, status: lastStatus, text: lastText };
}

export async function callCognitive(
  name: string,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
  embedder?: (query: string) => Promise<number[] | null>,
): Promise<CognitiveToolResult> {
  const allowed = ALLOWED_FIELDS[name];
  if (
    !allowed ||
    Object.keys(args).some((k) => !allowed.includes(k)) ||
    typeof args.__access_token !== "string" ||
    typeof args.client_id !== "string" ||
    !args.client_id.trim()
  ) {
    throw new Error("COGNITIVE_AUTHENTICATED_CONTEXT_REQUIRED");
  }

  const accessToken = args.__access_token as string;
  const clientId = args.client_id as string;

  if (name === "cognitive_context") {
    const hasQuery = typeof args.query === "string" && args.query.trim().length > 0;
    const hasHook = args.hook_event !== undefined;
    const hasHostMapping = typeof args.host_mapping === "string" && args.host_mapping.trim().length > 0;
    if (hasQuery && (args.query as string).length > 500) {
      throw new Error("INVALID_COGNITIVE_INPUT: query must be 1..500 characters");
    }
    if (hasHook && !["SessionStart", "UserPromptSubmit"].includes(String(args.hook_event))) {
      throw new Error("INVALID_COGNITIVE_INPUT: hook_event must be SessionStart or UserPromptSubmit");
    }
    if (!hasQuery && !hasHostMapping && typeof args.project_key !== "string") {
      throw new Error("INVALID_COGNITIVE_INPUT: query, project_key, or host_mapping is required");
    }

    // Automatic task-aware brief mode: when hook_event, host_mapping, or omitted query is used,
    // call single-round-trip ns_cognitive_brief_v1 so hooks & startup delivery stay fast and bounded.
    if (hasHook || hasHostMapping || !hasQuery) {
      const briefBody: Record<string, unknown> = {
        p_client_id: clientId,
        p_project_key: typeof args.project_key === "string" ? args.project_key.trim() : null,
        p_topic: hasQuery ? (args.query as string).trim() : null,
        p_host_mapping: hasHostMapping ? (args.host_mapping as string).trim() : null,
        p_limit: typeof args.limit === "number" ? args.limit : 5,
        p_max_hops: typeof args.max_hops === "number" ? args.max_hops : 2,
      };
      const res = await callSupabaseRpc("ns_cognitive_brief_v1", briefBody, accessToken, fetcher, 0);
      if (!res.ok) {
        return { content: [{ type: "text", text: res.text }], isError: true };
      }
      const raw = JSON.parse(res.text);
      if (hasHook) {
        const context = raw.status === "choose_project"
          ? JSON.stringify({
            message: raw.text,
            choices: raw.choices,
            more_projects: raw.more_projects,
          })
          : raw.text;
        if (typeof context !== "string" || new TextEncoder().encode(context).length > 2400) {
          throw new Error("COGNITIVE_HOOK_BOUND");
        }
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              hookSpecificOutput: {
                hookEventName: args.hook_event,
                additionalContext: context,
              },
            }),
          }],
        };
      }
      if (raw.status === "choose_project") {
        return { content: [{ type: "text", text: JSON.stringify(raw, null, 2) }] };
      }
      const synthesis = synthesizeCognitiveGuidance(raw as CognitiveContextRaw);
      return {
        content: [{
          type: "text",
          text: JSON.stringify({ ...raw, synthesis }, null, 2),
        }],
      };
    }

    const embedding = embedder ? await embedder(args.query as string) : null;
    const embeddingLiteral = Array.isArray(embedding) && embedding.length === 1024
      ? `[${embedding.join(",")}]`
      : null;

    const rpcBody: Record<string, unknown> = {
      p_client_id: clientId,
      p_query_text: (args.query as string).trim(),
      p_project_key: typeof args.project_key === "string" ? args.project_key.trim() : null,
      p_query_embedding: embeddingLiteral,
      p_subject_key: typeof args.subject_key === "string" ? args.subject_key.trim() : null,
      p_scope_key: typeof args.scope_key === "string" ? args.scope_key.trim() : null,
      p_content_type: typeof args.content_type === "string" ? args.content_type.trim() : null,
      p_domain: typeof args.domain === "string" ? args.domain.trim() : null,
      p_limit: typeof args.limit === "number" ? args.limit : 8,
      p_max_hops: typeof args.max_hops === "number" ? args.max_hops : 2,
      p_include_practices: typeof args.include_practices === "boolean" ? args.include_practices : true,
    };

    const res = await callSupabaseRpc("ns_cognitive_retrieve_v1", rpcBody, accessToken, fetcher, 0);
    if (!res.ok) {
      return { content: [{ type: "text", text: res.text }], isError: true };
    }
    const raw = JSON.parse(res.text) as CognitiveContextRaw;
    const synthesis = synthesizeCognitiveGuidance(raw);
    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          ...raw,
          synthesis,
        }, null, 2),
      }],
    };
  }

  if (name === "cognitive_preserve") {
    validateCognitivePreserveInput(args);
    const rpcBody: Record<string, unknown> = {
      p_client_id: clientId,
      p_conversation_key: args.conversation_key,
      p_request_id: args.request_id,
      p_project_key: args.project_key,
      p_title: args.title,
      p_body: args.body,
      p_content_type: typeof args.content_type === "string" ? args.content_type : "prose",
      p_domain: typeof args.domain === "string" ? args.domain : "neuralsynch.memory-architecture",
      p_subject_key: typeof args.subject_key === "string" ? args.subject_key : null,
      p_scope_key: typeof args.scope_key === "string" ? args.scope_key : null,
      p_retrieved_record_ids: Array.isArray(args.retrieved_record_ids) ? args.retrieved_record_ids : [],
      p_applied_record_ids: Array.isArray(args.applied_record_ids) ? args.applied_record_ids : [],
      p_application_rationale: typeof args.application_rationale === "string" ? args.application_rationale : null,
      p_associations: Array.isArray(args.associations) ? args.associations : [],
      p_outcome_status: typeof args.outcome_status === "string" ? args.outcome_status : "recorded",
      p_task_id: typeof args.task_id === "string" ? args.task_id : null,
      p_tags: Array.isArray(args.tags) ? args.tags : [],
    };

    // One transport-only idempotent retry on 5xx using the exact same request_id UUID.
    const res = await callSupabaseRpc("ns_cognitive_preserve_v1", rpcBody, accessToken, fetcher, 1);
    if (!res.ok) {
      return { content: [{ type: "text", text: res.text }], isError: true };
    }
    const preserved = JSON.parse(res.text);

    // Mandatory independent readback verification before claiming storage_verified.
    const verifyRes = await callSupabaseRpc(
      "ns_cognitive_verify_v1",
      { p_client_id: clientId, p_record_id: preserved.record_id },
      accessToken,
      fetcher,
      0,
    );
    if (!verifyRes.ok) {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            ...preserved,
            verification: { status: "readback_unavailable", storage_verified: false },
          }, null, 2),
        }],
        isError: true,
      };
    }
    const verified = JSON.parse(verifyRes.text);
    const hashMatched = verified.storage_verified === true &&
      verified.record_id === preserved.record_id &&
      verified.content_hash === preserved.content_hash;

    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          ...preserved,
          verification: {
            status: hashMatched ? "storage_verified" : "readback_mismatch",
            storage_verified: hashMatched,
            origin_verified: verified.origin_verified === true,
            outbound_relation_count: Array.isArray(verified.outbound_relations)
              ? verified.outbound_relations.length
              : 0,
            checked_at: verified.checked_at ?? null,
          },
        }, null, 2),
      }],
      isError: !hashMatched,
    };
  }

  if (name === "cognitive_verify") {
    if (typeof args.record_id !== "string" || !UUID_RE.test(args.record_id)) {
      throw new Error("INVALID_COGNITIVE_INPUT: record_id must be a valid UUID");
    }
    const res = await callSupabaseRpc(
      "ns_cognitive_verify_v1",
      { p_client_id: clientId, p_record_id: args.record_id },
      accessToken,
      fetcher,
      0,
    );
    if (!res.ok) {
      return { content: [{ type: "text", text: res.text }], isError: true };
    }
    const parsed = JSON.parse(res.text);
    return {
      content: [{ type: "text", text: JSON.stringify(parsed, null, 2) }],
      isError: parsed.storage_verified !== true,
    };
  }

  throw new Error(`Unknown cognitive tool: ${name}`);
}
