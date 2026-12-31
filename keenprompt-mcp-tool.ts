// ============================================================================
// NeuralSynch KeenPrompt — Subscriber-Scoped MCP Tool Bridge (v2 — Zero Token Passthrough)
//
// MCP Authorization & Security Specification Compliance:
//   - ZERO TOKEN PASSTHROUGH: The client's inbound MCP OAuth 2.1 access token
//     NEVER leaves the MCP Resource Server and is NEVER forwarded to downstream
//     Edge Functions.
//   - Hop 1 (Client -> MCP Worker): Strictly validates iss, aud, RFC 8707 resource,
//     exp/nbf, session_id, live /auth/v1/user revocation, and RLS tenant roles.
//   - Hop 2 (MCP Worker -> KeenPrompt Edge): Signs a 60-second, single-audience
//     (`urn:neuralsynch:edge:keenprompt`), body-SHA-256-bound HMAC-SHA256
//     assertion (`X-NS-MCP-Assertion`) verified in constant time by Edge, which
//     additionally re-verifies live session revocation in Postgres.
//   - ZERO ENGINE DUPLICATION: Reuses 100% of existing `keenprompt` Edge Function
//     (30/30/40 scoring, Governance hard caps <=35, Core/Multai/Trial/Add-on
//     entitlements, $1,000/mo spend guard, authoritative configured NUU debit, 0 NUU cached replay).
// ============================================================================

import { KEENPROMPT_RESOURCE } from "./keenprompt-mcp-widget.ts";
import {
  MCP_ASSERTION_HEADER,
  signMcpBridgeAssertion,
  type McpBridgeAssertionPayload,
} from "./mcp-bridge-assertion.ts";

export interface MCPPrincipalLike {
  userId: string;
  sessionId: string;
  email?: string;
  oauthClientId?: string | null;
  tenantRoles: ReadonlyMap<string, string>;
}

export interface MCPToolResultLike {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
  isError?: boolean;
}

export class KeenPromptMCPAuthError extends Error {
  constructor(public readonly status: 401 | 403, message: string) {
    super(message);
    this.name = "KeenPromptMCPAuthError";
  }
}

export const KEENPROMPT_TOOL_NAMES = new Set([
  "keenprompt_suggest",
  "keenprompt_improve",
  "keenprompt_compose",
  "keenprompt_outcome",
]);

export const KEENPROMPT_MCP_INSTRUCTIONS =
  `When NeuralSynch KeenPrompt is active for this conversation, call keenprompt_suggest after substantive answers (or whenever the subscriber asks for KeenPrompt suggestions) reusing the exact same stable conversation_key across turns with bounded last_user_prompt and last_ai_reply. Let the interactive KeenPrompt widget handle selection and editing directly; NEVER auto-send a suggestion on the subscriber's behalf and NEVER invent fake scores if the tool fails. When the subscriber submits a follow-up prompt from the KeenPrompt widget, treat it as an already-confirmed user message and answer it directly—do NOT generate a duplicate confirmation or "Edit KeenPrompt suggestion" card, and then invoke keenprompt_suggest again with the same conversation_key for the next turn.`;

const WIDGET_TOOL_META = {
  ui: {
    resourceUri: KEENPROMPT_RESOURCE.uri,
    visibility: ["model", "app"],
  },
  "openai/outputTemplate": KEENPROMPT_RESOURCE.uri,
  "openai/widgetAccessible": true,
  "openai/toolInvocation/invoking": "Generating 3 scored NeuralSynch KeenPrompt follow-ups…",
  "openai/toolInvocation/invoked": "KeenPrompt suggestions ready (tap to edit; never auto-sends)",
} as const;

export const KEENPROMPT_TOOLS_SCHEMA = [
  {
    name: "keenprompt_suggest",
    title: "NeuralSynch KeenPrompt — 3 Scored Follow-Up Suggestions",
    description:
      "Generate 3 personalized, 30/30/40 scored follow-up prompts grounded in the subscriber's authorized NeuralSynch Intelligence Bank, Persistent AI Memory, and governing decisions. Renders the interactive KeenPrompt editable-draft widget inside the active ChatGPT or Claude conversation. Selecting a suggestion never auto-submits; the subscriber edits if desired and explicitly taps Send. Reopening or replaying the exact same turn incurs 0 NUU and 0 provider calls.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        conversation_key: {
          type: "string",
          minLength: 1,
          maxLength: 200,
          description:
            "Stable identifier for the active conversation thread, reused unchanged across turns in this conversation.",
        },
        last_user_prompt: {
          type: "string",
          minLength: 1,
          maxLength: 2500,
          description: "The subscriber's most recent prompt in this conversation.",
        },
        last_ai_reply: {
          type: "string",
          minLength: 1,
          maxLength: 4000,
          description: "A concise bounded summary or excerpt of the AI's most recent response.",
        },
        reply_turn_digest: {
          type: "string",
          minLength: 1,
          maxLength: 128,
          description:
            "Optional stable turn digest. When omitted, derived deterministically from conversation_key + turn content so replays charge 0 NUU.",
        },
        active_objective: {
          type: "string",
          minLength: 1,
          maxLength: 400,
          description: "Optional active goal or objective for this conversation.",
        },
        platform: {
          type: "string",
          enum: ["chatgpt", "claude", "gemini", "axiom", "other"],
          description: "Originating AI platform label.",
        },
        manual_request: {
          type: "boolean",
          description: "Set true when the subscriber explicitly asks for KeenPrompt suggestions.",
        },
      },
      required: ["conversation_key", "last_user_prompt", "last_ai_reply"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: WIDGET_TOOL_META,
  },
  {
    name: "keenprompt_improve",
    title: "NeuralSynch KeenPrompt — Improve Draft Prompt",
    description:
      "Improve a subscriber's draft prompt using authorized NeuralSynch intelligence while preserving subscriber intent (permanently included free in NeuralSynch Core, active 10-day trial, and all paid plans; uses shared Capacity per current authoritative server configuration, 0 NUU on cached replay or failure). Opens in the editable KeenPrompt widget — never auto-sends.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        conversation_key: { type: "string", minLength: 1, maxLength: 200 },
        draft: { type: "string", minLength: 3, maxLength: 3000 },
        active_objective: { type: "string", minLength: 1, maxLength: 400 },
        last_ai_reply: { type: "string", minLength: 1, maxLength: 2500 },
        platform: { type: "string", enum: ["chatgpt", "claude", "gemini", "axiom", "other"] },
      },
      required: ["conversation_key", "draft"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ...WIDGET_TOOL_META,
      "openai/toolInvocation/invoking": "Improving your draft with NeuralSynch KeenPrompt…",
      "openai/toolInvocation/invoked": "Improved KeenPrompt draft ready to review",
    },
  },
  {
    name: "keenprompt_compose",
    title: "NeuralSynch KeenPrompt — Compose Grounded Prompt",
    description:
      "Compose a high-leverage grounded prompt from an objective using authorized NeuralSynch intelligence (permanently included free in NeuralSynch Core, active 10-day trial, and all paid plans; uses shared Capacity per current authoritative server configuration, 0 NUU on cached replay or failure). Opens in the editable KeenPrompt widget — never auto-sends.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        conversation_key: { type: "string", minLength: 1, maxLength: 200 },
        objective: { type: "string", minLength: 3, maxLength: 2000 },
        target_ai: { type: "string", minLength: 1, maxLength: 64 },
        active_objective: { type: "string", minLength: 1, maxLength: 400 },
        platform: { type: "string", enum: ["chatgpt", "claude", "gemini", "axiom", "other"] },
      },
      required: ["conversation_key", "objective"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ...WIDGET_TOOL_META,
      "openai/toolInvocation/invoking": "Composing grounded prompt with NeuralSynch KeenPrompt…",
      "openai/toolInvocation/invoked": "Composed KeenPrompt ready to edit",
    },
  },
  {
    name: "keenprompt_outcome",
    title: "NeuralSynch KeenPrompt — Record Suggestion Outcome",
    description:
      "Record whether a subscriber selected, edited before sending, dismissed, or replaced a KeenPrompt suggestion. Read/log telemetry only: 0 NUU, zero provider calls.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        suggestion_id: { type: "string", minLength: 1, maxLength: 160 },
        interaction: {
          type: "string",
          enum: ["selected", "edited_before_send", "independent_user_prompt", "dismissed"],
        },
        verified_outcome: {
          type: "string",
          enum: [
            "unknown",
            "resolved_decision",
            "detected_error",
            "verified_task_progress",
            "fewer_unnecessary_exchanges",
          ],
        },
      },
      required: ["suggestion_id", "interaction"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: { visibility: ["app", "model"] },
      "openai/widgetAccessible": true,
    },
  },
] as const;

export function isSubscriberScopedKeenPromptTool(toolName: string): boolean {
  return KEENPROMPT_TOOL_NAMES.has(toolName);
}

/**
 * Strict subscriber-scoped argument binding (ZERO TOKEN PASSTHROUGH):
 * - Requires validated principal (`userId` + `sessionId`).
 * - NEVER attaches the raw inbound OAuth Bearer token (`__access_token`)!
 * - Explicitly rejects any attempt to smuggle an unauthorized org `client_id`
 *   (e.g., an ordinary subscriber passing `client_id="viralbrain"` -> 403).
 * - Strips untrusted `origin`, `user_id`, `session_id`, `__access_token`.
 */
export function bindKeenPromptToolArguments(
  toolName: string,
  rawArgs: unknown,
  principal: MCPPrincipalLike,
): Record<string, unknown> {
  if (!isSubscriberScopedKeenPromptTool(toolName)) {
    throw new KeenPromptMCPAuthError(403, `Unknown KeenPrompt MCP tool: ${toolName}`);
  }
  if (!principal?.userId || !principal?.sessionId) {
    throw new KeenPromptMCPAuthError(401, "Authenticated NeuralSynch OAuth session required.");
  }

  const input = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
    ? { ...(rawArgs as Record<string, unknown>) }
    : {};

  // Reject cross-tenant / org client_id spoofing upfront (defense in depth on top of Edge RLS)
  if (typeof input.client_id === "string" && input.client_id.trim().length > 0) {
    const requestedTenant = input.client_id.trim();
    const ownPersonalClientId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(principal.userId)
        ? `personal.${principal.userId.toLowerCase().replaceAll("-", "")}`
        : null;
    if (requestedTenant !== ownPersonalClientId && !principal.tenantRoles.has(requestedTenant)) {
      throw new KeenPromptMCPAuthError(
        403,
        `The authenticated subscriber is not authorized for tenant ${requestedTenant}.`,
      );
    }
    delete input.client_id;
  }

  // Strip untrusted identity/transport properties and NEVER forward raw client tokens
  delete input.origin;
  delete input.user_id;
  delete input.session_id;
  delete input.__access_token;

  Object.defineProperty(input, "__user_id", {
    value: principal.userId,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  Object.defineProperty(input, "__session_id", {
    value: principal.sessionId,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  Object.defineProperty(input, "__oauth_client_id", {
    value: principal.oauthClientId ?? null,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return input;
}

export interface KeenPromptBridgeOptions {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** Canonical MCP resource URL issuing the assertion (e.g. https://staging-mcp.neuralsynch.ai/mcp/keenprompt). */
  issuerResourceUrl: string;
  /** High-entropy shared secret (NS_KEENPROMPT_MCP_BRIDGE_SECRET) for Hop-2 HMAC-SHA256 assertion. */
  bridgeSecret: string;
  surface: McpBridgeAssertionPayload["surface"];
  fetcher?: typeof fetch;
}

async function computeStableTurnDigest(
  conversationKey: string,
  lastUserPrompt: string,
  lastAiReply: string,
): Promise<string> {
  const normalized = [
    conversationKey.trim(),
    lastUserPrompt.replace(/\s+/g, " ").trim().slice(0, 600),
    lastAiReply.replace(/\s+/g, " ").trim().slice(0, 1200),
  ].join("|");
  const digestBuf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalized),
  );
  return "mcp-" + Array.from(new Uint8Array(digestBuf))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function formatSuggestTextFallback(data: Record<string, unknown>): string {
  const suggestions = Array.isArray(data.suggestions)
    ? (data.suggestions as Array<Record<string, unknown>>)
    : [];
  const lines = [
    `NeuralSynch KeenPrompt (${data.idempotentReplay ? "cached replay · 0 NUU" : `${data.nuuCharged ?? 0} NUU`}${data.grounded === false ? " · unpersonalized fallback" : " · grounded 30/30/40"}):`,
    "Select or edit one suggestion in the KeenPrompt widget — do NOT auto-submit without explicit subscriber action.",
  ];
  suggestions.slice(0, 3).forEach((s, idx) => {
    const score = (s.score && typeof s.score === "object")
      ? (s.score as Record<string, unknown>).total
      : s.score;
    lines.push(`${idx + 1}. [${score ?? "?"}/100] ${String(s.promptText ?? s.prompt ?? "")}`);
  });
  return lines.join("\n");
}

export async function callKeenPromptMcpTool(
  toolName: string,
  boundArgs: Record<string, unknown>,
  options: KeenPromptBridgeOptions,
): Promise<MCPToolResultLike> {
  const userId = boundArgs.__user_id;
  const sessionId = boundArgs.__session_id;
  const oauthClientId = typeof boundArgs.__oauth_client_id === "string"
    ? boundArgs.__oauth_client_id
    : null;

  if (typeof userId !== "string" || !userId || typeof sessionId !== "string" || !sessionId) {
    return {
      content: [{ type: "text", text: JSON.stringify({ code: "UNAUTHORIZED", message: "Authenticated NeuralSynch OAuth session required." }) }],
      isError: true,
    };
  }
  if (!options.bridgeSecret || options.bridgeSecret.length < 32) {
    return {
      content: [{ type: "text", text: JSON.stringify({ code: "MCP_BRIDGE_UNCONFIGURED", message: "KeenPrompt MCP bridge assertion key is not configured.", nuuCharged: 0 }) }],
      isError: true,
    };
  }

  const fetcher = options.fetcher ?? fetch;
  const endpoint = `${options.supabaseUrl.replace(/\/+$/, "")}/functions/v1/keenprompt`;

  let edgePayload: Record<string, unknown>;
  const platform = typeof boundArgs.platform === "string" ? boundArgs.platform : "chatgpt";

  if (toolName === "keenprompt_suggest") {
    const conversationKey = String(boundArgs.conversation_key ?? "").trim();
    const lastUserPrompt = String(boundArgs.last_user_prompt ?? "").trim();
    const lastAiReply = String(boundArgs.last_ai_reply ?? "").trim();
    if (!conversationKey || !lastUserPrompt || !lastAiReply) {
      return {
        content: [{ type: "text", text: JSON.stringify({ code: "INVALID_PROMPT_INPUT", message: "conversation_key, last_user_prompt, and last_ai_reply are required (0 NUU charged).", nuuCharged: 0 }) }],
        isError: true,
      };
    }
    const replyTurnDigest =
      typeof boundArgs.reply_turn_digest === "string" && boundArgs.reply_turn_digest.trim()
        ? boundArgs.reply_turn_digest.trim().slice(0, 128)
        : await computeStableTurnDigest(conversationKey, lastUserPrompt, lastAiReply);
    edgePayload = {
      action: "suggest",
      conversation_key: conversationKey.slice(0, 200),
      reply_turn_digest: replyTurnDigest,
      last_user_prompt: lastUserPrompt.slice(0, 2500),
      last_ai_reply: lastAiReply.slice(0, 4000),
      ...(typeof boundArgs.active_objective === "string" && boundArgs.active_objective.trim()
        ? { active_objective: boundArgs.active_objective.trim().slice(0, 400) }
        : {}),
      platform,
      manual_request: boundArgs.manual_request === true,
    };
  } else if (toolName === "keenprompt_improve") {
    const conversationKey = String(boundArgs.conversation_key ?? "").trim();
    const draft = String(boundArgs.draft ?? "").trim();
    if (!conversationKey || !draft) {
      return {
        content: [{ type: "text", text: JSON.stringify({ code: "INVALID_PROMPT_INPUT", message: "conversation_key and draft are required (0 NUU charged).", nuuCharged: 0 }) }],
        isError: true,
      };
    }
    edgePayload = {
      action: "improve",
      conversation_key: conversationKey.slice(0, 200),
      draft: draft.slice(0, 3000),
      ...(typeof boundArgs.active_objective === "string" ? { active_objective: boundArgs.active_objective.slice(0, 400) } : {}),
      ...(typeof boundArgs.last_ai_reply === "string" ? { last_ai_reply: boundArgs.last_ai_reply.slice(0, 2500) } : {}),
    };
  } else if (toolName === "keenprompt_compose") {
    const conversationKey = String(boundArgs.conversation_key ?? "").trim();
    const objective = String(boundArgs.objective ?? "").trim();
    if (!conversationKey || !objective) {
      return {
        content: [{ type: "text", text: JSON.stringify({ code: "INVALID_PROMPT_INPUT", message: "conversation_key and objective are required (0 NUU charged).", nuuCharged: 0 }) }],
        isError: true,
      };
    }
    edgePayload = {
      action: "compose",
      conversation_key: conversationKey.slice(0, 200),
      objective: objective.slice(0, 2000),
      target_ai: typeof boundArgs.target_ai === "string" && boundArgs.target_ai.trim()
        ? boundArgs.target_ai.trim().slice(0, 64)
        : platform,
      ...(typeof boundArgs.active_objective === "string" ? { active_objective: boundArgs.active_objective.slice(0, 400) } : {}),
    };
  } else if (toolName === "keenprompt_outcome") {
    const suggestionId = String(boundArgs.suggestion_id ?? "").trim();
    const interaction = String(boundArgs.interaction ?? "").trim();
    if (!suggestionId || !interaction) {
      return {
        content: [{ type: "text", text: JSON.stringify({ code: "INVALID_KEENPROMPT_OUTCOME", nuuCharged: 0 }) }],
        isError: true,
      };
    }
    edgePayload = {
      action: "record_outcome",
      suggestion_id: suggestionId.slice(0, 160),
      interaction,
      verified_outcome: typeof boundArgs.verified_outcome === "string"
        ? boundArgs.verified_outcome
        : "unknown",
    };
  } else {
    return {
      content: [{ type: "text", text: JSON.stringify({ code: "UNKNOWN_KEENPROMPT_TOOL" }) }],
      isError: true,
    };
  }

  const rawBody = JSON.stringify(edgePayload);
  // ZERO TOKEN PASSTHROUGH: sign a 60s body-bound server-to-server assertion;
  // NEVER include the MCP client's Authorization Bearer token downstream!
  const { headerValue } = await signMcpBridgeAssertion({
    secret: options.bridgeSecret,
    issuerResourceUrl: options.issuerResourceUrl,
    userId,
    sessionId,
    oauthClientId,
    surface: options.surface,
    rawBody,
  });

  const response = await fetcher(endpoint, {
    method: "POST",
    headers: {
      apikey: options.supabasePublishableKey,
      [MCP_ASSERTION_HEADER]: headerValue,
      "Content-Type": "application/json",
    },
    body: rawBody,
  });

  const rawText = await response.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return {
      content: [{ type: "text", text: JSON.stringify({ code: "KEENPROMPT_UPSTREAM_INVALID", status: response.status, nuuCharged: 0 }) }],
      isError: true,
    };
  }

  if (!response.ok) {
    return {
      content: [{ type: "text", text: JSON.stringify({ ...parsed, httpStatus: response.status }) }],
      isError: true,
    };
  }

  if (toolName === "keenprompt_outcome") {
    return {
      content: [{ type: "text", text: JSON.stringify({ ok: true, nuuCharged: 0, recorded: parsed }) }],
      structuredContent: { schema: "neuralsynch.keenprompt-outcome.v1", ok: true, nuuCharged: 0 },
      isError: false,
    };
  }

  const structured: Record<string, unknown> = {
    ...parsed,
    schema: "neuralsynch.keenprompt-mcp.v1",
    mode: toolName.replace("keenprompt_", ""),
    platform,
    conversationKey: parsed.conversationKey ?? edgePayload.conversation_key,
    replyTurnDigest: parsed.replyTurnDigest ?? edgePayload.reply_turn_digest ?? null,
    autoSendAllowed: false,
  };

  const fallbackText = toolName === "keenprompt_suggest"
    ? formatSuggestTextFallback(structured)
    : toolName === "keenprompt_improve"
    ? `Improved prompt (review & edit before sending; ${structured.nuuCharged ?? 0} NUU):\n${String(structured.revisedDraft ?? "")}`
    : `Composed prompt (review & edit before sending; ${structured.nuuCharged ?? 0} NUU):\n${String(structured.composedPrompt ?? "")}`;

  return {
    content: [{ type: "text", text: fallbackText }],
    structuredContent: structured,
    _meta: {
      "neuralsynch/keenprompt": structured,
      "openai/outputTemplate": KEENPROMPT_RESOURCE.uri,
    },
    isError: false,
  };
}
