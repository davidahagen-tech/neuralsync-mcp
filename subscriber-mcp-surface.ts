// ============================================================================
// NeuralSynch KeenPrompt — Dedicated Subscriber-Scoped MCP Server Surface (v2)
//
// MCP Authorization & Security Specification Compliance:
//   - Dedicated endpoint (`/mcp/keenprompt`) advertising ONLY 4 subscriber-safe
//     KeenPrompt tools + `ui://neuralsynch/keenprompt-v1.html` (zero viralbrain,
//     custody, continuity, or Taskmaster tools).
//   - Path-specific RFC 9728 Protected Resource Metadata at
//     `/.well-known/oauth-protected-resource/mcp/keenprompt` bound strictly to
//     `${origin}/mcp/keenprompt`.
//   - Strict Hop-1 OAuth 2.1 validation (`authenticateAndValidateMcpRequest`):
//     issuer, audience (`aud`), RFC 8707 `resource`, temporal bounds, active
//     `session_id`, live `/auth/v1/user` signature/revocation check, and RLS
//     memberships. Rejects tokens minted for other endpoints (`/mcp` vs
//     `/mcp/keenprompt`) or other issuers with 401 `invalid_token`.
//   - Zero token passthrough: Hop-2 calls `keenprompt` Edge using a 60s
//     body-bound HMAC-SHA256 `X-NS-MCP-Assertion` (never forwards client JWT).
//   - Stateless per-request handling (no shared cross-user `Mcp-Session-Id`).
// ============================================================================

import {
  KEENPROMPT_RESOURCE,
  KEENPROMPT_SKYBRIDGE_MIME,
  keenpromptResourceContents,
} from "./keenprompt-mcp-widget.ts";
import {
  bindKeenPromptToolArguments,
  callKeenPromptMcpTool,
  KEENPROMPT_TOOL_NAMES,
  KEENPROMPT_TOOLS_SCHEMA,
  KeenPromptMCPAuthError,
  type KeenPromptBridgeOptions,
} from "./keenprompt-mcp-tool.ts";
import {
  bindSubscriberOperatingToolArguments,
  callSubscriberOperatingMcpTool,
  NEURALSYNCH_SUBSCRIBER_OPERATING_INSTRUCTIONS,
  SUBSCRIBER_OPERATING_TOOL_NAMES,
  SUBSCRIBER_OPERATING_TOOLS_SCHEMA,
} from "./subscriber-operating-tools.ts";
import {
  authenticateAndValidateMcpRequest,
  MCPTokenValidationError,
  type ValidatedMCPPrincipal,
} from "./mcp-token-validator.ts";

export interface JsonRpcRequest {
  jsonrpc: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id?: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface SubscriberServerOptions extends KeenPromptBridgeOptions {
  /** Override for unit tests; defaults to strict `authenticateAndValidateMcpRequest`. */
  authenticate?: (request: Request, expectedResourceUrl: string) => Promise<ValidatedMCPPrincipal>;
  requireOAuthClientId?: boolean;
}

export class SubscriberKeenPromptMCPServer {
  private readonly serverInfo = {
    name: "neuralsynch-keenprompt",
    version: "1.4.1-v81-dynamic-nuu-and-feature-nums",
    description:
      "Subscriber-scoped NeuralSynch MCP App: full 29-capability conversational Operating Guide, AI Customer Service & Self-Diagnostics, Private Personal Intelligence Bank, and interactive KeenPrompt follow-up widget for ChatGPT and Claude.",
  };

  constructor(private readonly options: SubscriberServerOptions) {}

  private async authenticateRequest(request: Request): Promise<ValidatedMCPPrincipal> {
    if (this.options.authenticate) {
      return await this.options.authenticate(request, this.options.issuerResourceUrl);
    }
    return await authenticateAndValidateMcpRequest({
      request,
      supabaseUrl: this.options.supabaseUrl,
      supabasePublishableKey: this.options.supabasePublishableKey,
      expectedResourceUrl: this.options.issuerResourceUrl,
      requireOAuthClientId: this.options.requireOAuthClientId,
      fetcher: this.options.fetcher,
    });
  }

  async handleJsonRpc(
    request: JsonRpcRequest,
    principal?: ValidatedMCPPrincipal,
    preferSkybridgeMime = false,
  ): Promise<JsonRpcResponse | null> {
    switch (request.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            protocolVersion: "2024-11-05",
            instructions: NEURALSYNCH_SUBSCRIBER_OPERATING_INSTRUCTIONS,
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
              extensions: {
                "io.modelcontextprotocol/ui": {
                  mimeTypes: [KEENPROMPT_RESOURCE.mimeType, KEENPROMPT_SKYBRIDGE_MIME],
                },
              },
            },
            serverInfo: {
              name: this.serverInfo.name,
              version: this.serverInfo.version,
            },
          },
        };
      case "notifications/initialized":
        return null;
      case "ping":
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: { status: "healthy", server: this.serverInfo.name },
        };
      case "tools/list":
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            tools: [...SUBSCRIBER_OPERATING_TOOLS_SCHEMA, ...KEENPROMPT_TOOLS_SCHEMA],
          },
        };
      case "resources/list":
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            resources: [
              {
                uri: KEENPROMPT_RESOURCE.uri,
                name: KEENPROMPT_RESOURCE.name,
                description: KEENPROMPT_RESOURCE.description,
                mimeType: preferSkybridgeMime
                  ? KEENPROMPT_SKYBRIDGE_MIME
                  : KEENPROMPT_RESOURCE.mimeType,
              },
            ],
          },
        };
      case "resources/read": {
        const uri = request.params?.uri;
        if (uri !== KEENPROMPT_RESOURCE.uri) {
          return {
            jsonrpc: "2.0",
            id: request.id,
            error: { code: -32602, message: "Unknown resource" },
          };
        }
        const mimeType = preferSkybridgeMime
          ? KEENPROMPT_SKYBRIDGE_MIME
          : KEENPROMPT_RESOURCE.mimeType;
        return {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            contents: [keenpromptResourceContents({ mimeType })],
          },
        };
      }
      case "tools/call": {
        if (!principal) {
          return {
            jsonrpc: "2.0",
            id: request.id,
            error: { code: -32001, message: "Authenticated OAuth session required." },
          };
        }
        const name = String(request.params?.name ?? "");
        const rawArgs = request.params?.arguments ?? {};
        try {
          if (SUBSCRIBER_OPERATING_TOOL_NAMES.has(name)) {
            const boundOp = bindSubscriberOperatingToolArguments(name, rawArgs, principal);
            const result = await callSubscriberOperatingMcpTool(name, boundOp, this.options);
            return { jsonrpc: "2.0", id: request.id, result };
          }
          if (KEENPROMPT_TOOL_NAMES.has(name)) {
            const bound = bindKeenPromptToolArguments(name, rawArgs, principal);
            const result = await callKeenPromptMcpTool(name, bound, this.options);
            return { jsonrpc: "2.0", id: request.id, result };
          }
          return {
            jsonrpc: "2.0",
            id: request.id,
            error: { code: -32602, message: `Unknown subscriber tool: ${name}` },
          };
        } catch (err) {
          if (err instanceof KeenPromptMCPAuthError) {
            return {
              jsonrpc: "2.0",
              id: request.id,
              error: { code: err.status === 401 ? -32001 : -32003, message: err.message },
            };
          }
          return {
            jsonrpc: "2.0",
            id: request.id,
            error: {
              code: -32603,
              message: err instanceof Error ? err.message : "Tool execution failed",
            },
          };
        }
      }
      default:
        return {
          jsonrpc: "2.0",
          id: request.id,
          error: { code: -32601, message: `Method not found: ${request.method}` },
        };
    }
  }

  async handleHTTP(request: Request): Promise<Response> {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, Mcp-Session-Id",
      "Access-Control-Expose-Headers": "Mcp-Session-Id",
      "Cache-Control": "no-store",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const resourceUrl = this.options.issuerResourceUrl;
    const resourcePath = new URL(resourceUrl).pathname.replace(/\/+$/, "");
    const resourceMetadataUrl = `${url.origin}/.well-known/oauth-protected-resource${resourcePath}`;
    const authServer = `${this.options.supabaseUrl.replace(/\/+$/, "")}/auth/v1`;

    if (request.method === "GET" && (url.pathname === "/health" || url.pathname === "/mcp/keenprompt/health")) {
      return new Response(
        JSON.stringify({
          status: "healthy",
          server: this.serverInfo.name,
          version: this.serverInfo.version,
          surface: "subscriber-keenprompt",
          resource: resourceUrl,
          zero_token_passthrough: true,
          operating_kb_version: "subscriber-operating-kb-20261231-v5-29caps-core-keenprompt",
          customer_service_enabled: true,
          subscriber_tools_count: SUBSCRIBER_OPERATING_TOOLS_SCHEMA.length + KEENPROMPT_TOOLS_SCHEMA.length,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (
      request.method === "GET" &&
      (url.pathname === `/.well-known/oauth-protected-resource${resourcePath}` ||
        url.pathname === "/.well-known/oauth-protected-resource")
    ) {
      return new Response(
        JSON.stringify(
          {
            resource: resourceUrl,
            authorization_servers: [authServer],
            scopes_supported: ["openid", "email", "offline_access"],
            bearer_methods_supported: ["header"],
          },
          null,
          2,
        ),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const isEndpoint =
      url.pathname === resourcePath ||
      url.pathname === `${resourcePath}/` ||
      url.pathname === "/mcp" ||
      url.pathname === "/";

    if (request.method === "GET" && isEndpoint) {
      try {
        await this.authenticateRequest(request);
      } catch (err) {
        const status = err instanceof MCPTokenValidationError || err instanceof KeenPromptMCPAuthError
          ? err.status
          : 401;
        const oauthErr = err instanceof MCPTokenValidationError ? err.oauthError : "invalid_token";
        return new Response(JSON.stringify({ error: oauthErr }), {
          status,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "WWW-Authenticate":
              `Bearer error="${oauthErr}", resource_metadata="${resourceMetadataUrl}"`,
          },
        });
      }
      return new Response(null, { status: 405, headers: { ...corsHeaders, Allow: "POST, OPTIONS" } });
    }

    if (request.method === "DELETE" && isEndpoint) {
      return new Response(null, { status: 200, headers: corsHeaders });
    }

    if (request.method === "POST" && isEndpoint) {
      try {
        const principal = await this.authenticateRequest(request);
        const body = await request.json();
        const preferSkybridgeMime = url.searchParams.get("host") === "skybridge";
        const accept = request.headers.get("Accept") ?? "";
        const wantsSse = accept.includes("text/event-stream");
        const requests: JsonRpcRequest[] = Array.isArray(body) ? body : [body];
        const responses: JsonRpcResponse[] = [];
        for (const req of requests) {
          const res = await this.handleJsonRpc(req, principal, preferSkybridgeMime);
          if (res !== null) responses.push(res);
        }
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: corsHeaders });
        }
        // Stateless per-request transport: no shared isolate session ID that could enable session hijacking.
        if (wantsSse) {
          const sse = responses.map((r) => `event: message\ndata: ${JSON.stringify(r)}\n\n`).join("");
          return new Response(sse, {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache, no-transform",
            },
          });
        }
        return new Response(JSON.stringify(responses.length === 1 ? responses[0] : responses), {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        });
      } catch (err) {
        if (err instanceof MCPTokenValidationError || err instanceof KeenPromptMCPAuthError) {
          const oauthErr = err instanceof MCPTokenValidationError ? err.oauthError : "invalid_token";
          return new Response(
            JSON.stringify({ error: oauthErr, error_description: err.message }),
            {
              status: err.status,
              headers: {
                ...corsHeaders,
                "Content-Type": "application/json",
                "WWW-Authenticate":
                  `Bearer error="${oauthErr}", resource_metadata="${resourceMetadataUrl}"`,
              },
            },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: err instanceof Error ? err.message : "Parse error" },
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}
