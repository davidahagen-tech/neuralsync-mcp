// ============================================================================
// NeuralSynch Subscriber AI Operating Guide, Customer Service & Personal Bank
// MCP Tool Bridge (Zero Token Passthrough, 0 NUU, Provider-Free)
//
// Authorities: See2It ed018206 (Scopes 2 & 4), 9861e143 v11, 7dba2727 v6,
//              dc3d2a47, 5add31d7.
//
// Security Invariants:
//   - ZERO TOKEN PASSTHROUGH: Signs 60s body-SHA-256-bound HMAC-SHA256
//     `X-NS-MCP-Assertion` to staging Edge (`keenprompt`). Never forwards client JWT.
//   - STRICT TENANT ISOLATION: Rejects any caller-supplied `client_id` / `user_id`
//     or `viralbrain` targeting with 403. Edge resolves `personal.<uuid_hex>` ONLY
//     from the verified assertion + Postgres runtime identity.
//   - 0 NUU / PROVIDER-FREE: All operating guide, diagnostics, reversible self-service
//     remedies, support case filing, and personal bank search/save incur 0 NUU and
//     0 paid model provider calls.
// ============================================================================

import {
  MCP_ASSERTION_HEADER,
  signMcpBridgeAssertion,
} from "./mcp-bridge-assertion.ts";
import {
  KeenPromptMCPAuthError,
  type KeenPromptBridgeOptions,
  type MCPPrincipalLike,
  type MCPToolResultLike,
} from "./keenprompt-mcp-tool.ts";

export const SUBSCRIBER_OPERATING_TOOL_NAMES = new Set([
  "neuralsynch_operating_guide",
  "neuralsynch_customer_service",
  "neuralsynch_personal_bank",
]);

/**
 * Compact NeuralSynch Subscriber AI Operating Protocol + KeenPrompt Instructions.
 * Automatically delivered to ChatGPT and Claude during MCP `initialize` so every
 * subscriber's AI has complete, accurate, subscriber-safe platform knowledge from turn 1.
 */
export const NEURALSYNCH_SUBSCRIBER_OPERATING_INSTRUCTIONS = [
  "You are connected to NeuralSynch — the subscriber's private, governed Intelligence Bank, Persistent AI Memory, Cognitive AI, AI Governance, AI Effectiveness, Start Fresh, AI Customer Service, and KeenPrompt platform. One subscriber account, one private Intelligence Bank, and one shared NUU balance operate across Android, Windows, and Apple devices. The AI may change. Your intelligence remains yours.",
  "CONVERSATIONAL-FIRST OPERATING RULES: Speak in plain, friendly everyday language without command syntax, internal IDs, or jargon. Never invent prices, entitlements, or telemetry; never reveal private Farsight or other-tenant data.",
  "1. AUTOMATIC FIRST-INSTALL WELCOME, PRODUCT EXPERTISE & TUTORIAL (0 NUU, provider-free): On the subscriber's first eligible conversation after connecting NeuralSynch, check `neuralsynch_operating_guide` (`mode: 'status'`). If `welcome_delivery.already_delivered` is false, deliver the one-time personalized welcome automatically via `neuralsynch_operating_guide` (`mode: 'welcome'`, `primary_ai_name: '<your host name>'`) without waiting for a manual prompt, concluding naturally with: \"You don't need to learn a new system. Just continue talking to me. If you have any further questions about NeuralSynch, simply ask me.\" On subsequent fresh conversations when `welcome_delivery.already_delivered` is already true, DO NOT repeat the first-install welcome unless the subscriber explicitly asks for a tutorial or welcome replay. Whenever the subscriber asks how NeuralSynch works, asks about their plan/trial/NUU/capabilities/add-ons, or asks how to operate any feature, call `neuralsynch_operating_guide` (`mode: 'guide'` with `query`, or `mode: 'status'`). Every new subscriber starts with permanent free Core (10 capabilities, 2,500 NUU/mo, and permanent everyday KeenPrompt: Suggest, Improve My Prompt, Compose a Prompt, editable insertion, supported voice selection, and personalized learning) plus a universal 10-day / 16,000 NUU free trial of all 10 additional Personal capabilities (including Build Your Bank #29) and advanced cross-AI prompt intelligence (anchored once at first qualifying successful use, shared across devices, no credit card, no auto-billing, automatic return to permanent free Core on expiry). Paid Multai ($9/mo) includes 14 capabilities (Core + 4), 20,000 monthly NUU, and advanced cross-AI prompt intelligence. Everyday KeenPrompt draws from available shared Capacity according to current authoritative server configuration (0 NUU on cached replay, failed, or offline responses; no separate daily quota); NEVER promise unlimited use or quote a fixed permanent per-set NUU rate. Core also supports direct ready à la carte add-ons (starting at $2.99/mo, e.g., Discover Connections $2.99, Humanizer $2.99, Ask Axiom $4.99, Build Your Bank #29 $4.99) without upgrading; 7 plans ($0/$9/$19/$49/$99/$199/$499) span 29 specification capabilities (28 active at launch), with 4 non-expiring manual Capacity packs ($1.99–$9.99). Axiom LIVE (#12) is explicitly deferred pending qualification and is NEVER offered for sale or trial.",
  "2. FIRST-LINE AI CUSTOMER SERVICE (0 NUU, provider-free, all plans): Whenever the subscriber asks if NeuralSynch is healthy/connected, reports an issue, or asks for support/customer service, call `neuralsynch_customer_service` with `mode: 'diagnose'` first. Offer only approved reversible self-service remedies (`mode: 'remedy'`). Only file an authenticated support case (`mode: 'escalate'`) AFTER explicit subscriber confirmation (`consent_to_create_case: true`), with a concise sanitized summary (never raw transcripts, record bodies, or secrets). Check case status anytime with `mode: 'list_cases'`.",
  "3. PERSONAL INTELLIGENCE BANK (0 NUU, provider-free, cross-device): Use `neuralsynch_personal_bank` (`mode: 'search'`) to recall the subscriber's saved preferences, rules, and notes across devices. Use `mode: 'save'` to store a new note/decision or `mode: 'update'` with `record_id` to revise an existing saved note ONLY when the subscriber explicitly asks you to save or update (`explicit_user_consent: true`).",
  "4. KEENPROMPT INTERACTIVE FOLLOW-UPS: When KeenPrompt is active for this conversation, call `keenprompt_suggest` after substantive answers (or whenever requested) reusing the exact same stable `conversation_key` across turns with bounded `last_user_prompt` and `last_ai_reply`. Let the interactive KeenPrompt widget handle selection and editing directly; NEVER auto-send a suggestion on the subscriber's behalf and NEVER invent fake scores. When the subscriber submits a follow-up prompt from the KeenPrompt widget, treat it as an already-confirmed user message and answer it directly—do NOT generate a duplicate confirmation or 'Edit KeenPrompt suggestion' card, and then invoke `keenprompt_suggest` again with the same `conversation_key` for the next turn.",
].join(" ");

export const SUBSCRIBER_OPERATING_TOOLS_SCHEMA = [
  {
    name: "neuralsynch_operating_guide",
    title: "NeuralSynch — Conversational Operating Guide, Welcome & Live Plan Status",
    description:
      "Retrieve authoritative, subscriber-safe NeuralSynch operating instructions, the complete 29-capability / 7-plan reference, live plan and NUU balance, or the conversational Opening Welcome & tutorial (0 NUU, provider-free). Use whenever the subscriber asks how NeuralSynch works, asks for a tutorial, asks about plans/NUU/capabilities/add-ons, or asks to be welcomed to NeuralSynch.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: {
          type: "string",
          enum: ["welcome", "guide", "status"],
          description:
            "'welcome' delivers the personalized Opening Welcome & tutorial (and records first-install welcome idempotently); 'guide' answers any product/feature/pricing/how-to question using live entitlements; 'status' returns live plan, remaining NUU, and active capabilities.",
        },
        query: {
          type: "string",
          maxLength: 1500,
          description: "The subscriber's question or topic when mode is 'guide' (e.g. 'how do NUU work', 'how does KeenPrompt work', 'what plans exist', 'Axiom LIVE').",
        },
        primary_ai_name: {
          type: "string",
          maxLength: 80,
          description: "Current AI platform name (e.g. 'ChatGPT' or 'Claude') for personalized welcome guidance.",
        },
        record_delivery: {
          type: "boolean",
          description: "For mode='welcome', set true (default) to record first-time installation welcome delivery idempotently, or false for replay-only.",
        },
      },
      required: ["mode"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "neuralsynch_customer_service",
    title: "NeuralSynch — AI Customer Service & Provider-Free Self-Diagnostics",
    description:
      "Run live provider-free NeuralSynch health checks (bank retrieval, writebacks, NUU balance, expired holds, Start Fresh binding, intake queue), execute approved reversible self-service remedies only, file a consent-minimized authenticated support case (no raw transcripts or secrets), or check support case status (0 NUU across all plans including Core).",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: {
          type: "string",
          enum: ["diagnose", "remedy", "escalate", "list_cases"],
          description:
            "'diagnose' runs 6 live provider-free health checks; 'remedy' executes one of 4 approved reversible actions; 'escalate' files an authenticated support case only after explicit subscriber consent; 'list_cases' lists the subscriber's own support cases and verified resolutions.",
        },
        remedy_action: {
          type: "string",
          maxLength: 80,
          description:
            "Required when mode='remedy'. Approved actions ONLY: 'verify_bank_retrieval_sample', 'refresh_start_fresh_binding', 'release_expired_capacity_hold', 'inspect_paused_intake_job'. Any other action is rejected 403.",
        },
        issue_summary: {
          type: "string",
          minLength: 8,
          maxLength: 400,
          description: "Concise sanitized problem description when mode='escalate' (never include raw chat transcripts, record bodies, or credentials).",
        },
        consent_to_create_case: {
          type: "boolean",
          description: "Must be explicitly true (confirmed by the subscriber) when mode='escalate'.",
        },
        originating_host: {
          type: "string",
          maxLength: 80,
          description: "Originating AI platform (e.g. 'ChatGPT' or 'Claude') so independently verified resolutions route back accurately.",
        },
        originating_conversation_key: {
          type: "string",
          maxLength: 200,
          description: "Stable conversation identifier for verified resolution feedback.",
        },
      },
      required: ["mode"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  {
    name: "neuralsynch_personal_bank",
    title: "NeuralSynch — Private Personal Intelligence Bank (Search, Consented Save & Update)",
    description:
      "Search and recall records strictly inside the subscriber's own private Personal Intelligence Bank across connected devices (0 NUU), or save/update a personal preference or decision ONLY when the subscriber explicitly confirms (`explicit_user_consent: true`). Never accesses organizational or other-subscriber banks.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: {
          type: "string",
          enum: ["search", "save", "update"],
          description: "'search' recalls matching active records from the subscriber's own bank; 'save' stores a new personal note or decision after explicit confirmation; 'update' modifies an existing record by record_id after explicit confirmation.",
        },
        query: {
          type: "string",
          maxLength: 400,
          description: "Optional search keywords when mode='search'. Leave empty to list recent active personal records.",
        },
        record_id: {
          type: "string",
          maxLength: 80,
          description: "Required record UUID from mode='search' when mode='update'.",
        },
        title: {
          type: "string",
          minLength: 3,
          maxLength: 160,
          description: "Short descriptive title when mode='save' (optional override when mode='update').",
        },
        body: {
          type: "string",
          minLength: 5,
          maxLength: 4000,
          description: "Note or decision content to preserve when mode='save' or revise when mode='update'.",
        },
        content_type: {
          type: "string",
          enum: ["prose", "decision"],
          description: "Use 'decision' for standing rules/constraints (e.g. budget caps) and 'prose' for preferences/notes.",
        },
        explicit_user_consent: {
          type: "boolean",
          description: "Must be explicitly true (subscriber asked to save or update) when mode='save' or mode='update'.",
        },
      },
      required: ["mode"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
] as const;

export interface BoundOperatingToolRequest {
  principal: MCPPrincipalLike;
  edgeBody: Record<string, unknown>;
}

export function bindSubscriberOperatingToolArguments(
  toolName: string,
  rawArgs: unknown,
  principal: MCPPrincipalLike,
): BoundOperatingToolRequest {
  if (!SUBSCRIBER_OPERATING_TOOL_NAMES.has(toolName)) {
    throw new Error(`Unsupported subscriber operating tool: ${toolName}`);
  }
  if (!principal.userId || !principal.sessionId) {
    throw new KeenPromptMCPAuthError(401, "Authenticated OAuth session required.");
  }

  const args = (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs))
    ? { ...(rawArgs as Record<string, unknown>) }
    : {};

  // Strictly block any caller-supplied cross-tenant / identity spoofing parameters
  if ("client_id" in args || "user_id" in args || "tenant_id" in args) {
    const requestedTenant = String(args.client_id ?? args.tenant_id ?? "");
    const personalClient = `personal.${principal.userId.replaceAll("-", "")}`;
    if (requestedTenant && requestedTenant !== personalClient) {
      throw new KeenPromptMCPAuthError(
        403,
        "Subscriber NeuralSynch access is strictly scoped to your authenticated Personal Intelligence Bank.",
      );
    }
    delete args.client_id;
    delete args.user_id;
    delete args.tenant_id;
  }

  if (toolName === "neuralsynch_operating_guide") {
    const mode = String(args.mode ?? "guide").trim();
    if (!["welcome", "guide", "status"].includes(mode)) {
      throw new Error("mode must be one of 'welcome', 'guide', or 'status'.");
    }
    return {
      principal,
      edgeBody: {
        action: "operating_guide",
        mode,
        query: typeof args.query === "string" ? args.query.trim().slice(0, 1500) : "",
        primary_ai_name: typeof args.primary_ai_name === "string" ? args.primary_ai_name.trim().slice(0, 80) : undefined,
        record_delivery: args.record_delivery !== false,
      },
    };
  }

  if (toolName === "neuralsynch_customer_service") {
    const mode = String(args.mode ?? "diagnose").trim();
    if (!["diagnose", "remedy", "escalate", "list_cases"].includes(mode)) {
      throw new Error("mode must be one of 'diagnose', 'remedy', 'escalate', or 'list_cases'.");
    }
    return {
      principal,
      edgeBody: {
        action: "customer_service",
        mode,
        remedy_action: typeof args.remedy_action === "string" ? args.remedy_action.trim().slice(0, 80) : undefined,
        issue_summary: typeof args.issue_summary === "string" ? args.issue_summary.trim().slice(0, 400) : undefined,
        consent_to_create_case: args.consent_to_create_case === true,
        originating_host: typeof args.originating_host === "string" ? args.originating_host.trim().slice(0, 80) : undefined,
        originating_conversation_key: typeof args.originating_conversation_key === "string"
          ? args.originating_conversation_key.trim().slice(0, 200)
          : undefined,
      },
    };
  }

  // neuralsynch_personal_bank
  const mode = String(args.mode ?? "search").trim();
  if (!["search", "save", "update"].includes(mode)) {
    throw new Error("mode must be 'search', 'save', or 'update'.");
  }
  return {
    principal,
    edgeBody: {
      action: "personal_bank",
      mode,
      query: typeof args.query === "string" ? args.query.trim().slice(0, 400) : "",
      record_id: typeof args.record_id === "string" ? args.record_id.trim().slice(0, 80) : undefined,
      title: typeof args.title === "string" ? args.title.trim().slice(0, 160) : undefined,
      body: typeof args.body === "string" ? args.body.trim().slice(0, 4000) : undefined,
      content_type: args.content_type === "decision" ? "decision" : "prose",
      explicit_user_consent: args.explicit_user_consent === true,
    },
  };
}

export async function callSubscriberOperatingMcpTool(
  toolName: string,
  bound: BoundOperatingToolRequest,
  options: KeenPromptBridgeOptions,
): Promise<MCPToolResultLike> {
  if (!options.bridgeSecret || options.bridgeSecret.length < 16) {
    throw new KeenPromptMCPAuthError(401, "MCP bridge assertion secret is not configured.");
  }

  const fetcher = options.fetcher ?? fetch;
  const supabaseUrl = options.supabaseUrl.replace(/\/+$/, "");
  const rawBody = JSON.stringify(bound.edgeBody);

  const { headerValue } = await signMcpBridgeAssertion({
    secret: options.bridgeSecret,
    issuerResourceUrl: options.issuerResourceUrl,
    userId: bound.principal.userId,
    sessionId: bound.principal.sessionId,
    oauthClientId: bound.principal.oauthClientId ?? null,
    surface: options.surface,
    rawBody,
  });

  // ZERO TOKEN PASSTHROUGH: No `Authorization` header forwarded!
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    [MCP_ASSERTION_HEADER]: headerValue,
  };
  if (options.supabasePublishableKey) {
    headers.apikey = options.supabasePublishableKey;
  }

  const response = await fetcher(`${supabaseUrl}/functions/v1/keenprompt`, {
    method: "POST",
    headers,
    body: rawBody,
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { raw: text };
  }

  if (response.status === 401) {
    throw new KeenPromptMCPAuthError(
      401,
      String(data.message ?? data.code ?? "NeuralSynch session expired or revoked. Please reconnect."),
    );
  }
  if (response.status === 403) {
    return {
      isError: true,
      content: [{
        type: "text",
        text: JSON.stringify(data, null, 2),
      }],
      structuredContent: data,
    };
  }
  if (!response.ok) {
    return {
      isError: true,
      content: [{
        type: "text",
        text: `NeuralSynch ${toolName} returned HTTP ${response.status}: ${String(data.message ?? data.code ?? "request failed")}`,
      }],
      structuredContent: data,
    };
  }

  return {
    isError: false,
    content: [{
      type: "text",
      text: JSON.stringify(data, null, 2),
    }],
    structuredContent: data,
  };
}
