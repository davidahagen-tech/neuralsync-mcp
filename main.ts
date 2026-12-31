import "./runtime-env.ts";
import { MCPServer } from "./mcp-protocol.ts";
import { runWithRuntimeEnv, type RuntimeEnv } from "./runtime-env.ts";
import { DEFAULT_SUPABASE_URL } from "./auth.ts";
import { SubscriberKeenPromptMCPServer } from "./subscriber-mcp-surface.ts";

let ownerServer: MCPServer | null = null;

function createSubscriberServer(origin: string): SubscriberKeenPromptMCPServer {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const supabasePublishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  const issuerResourceUrl =
    Deno.env.get("KEENPROMPT_SUBSCRIBER_RESOURCE_URL") ??
    `${origin}/mcp/keenprompt`;
  const bridgeSecret = Deno.env.get("NS_KEENPROMPT_MCP_BRIDGE_SECRET") ?? "";
  return new SubscriberKeenPromptMCPServer({
    supabaseUrl,
    supabasePublishableKey,
    issuerResourceUrl,
    bridgeSecret,
    surface: "subscriber-keenprompt",
    requireOAuthClientId: true,
  });
}

export default {
  async fetch(
    request: Request,
    env?: RuntimeEnv,
    _ctx?: unknown,
  ): Promise<Response> {
    return await runWithRuntimeEnv(env, () => {
      const url = new URL(request.url);
      if (
        url.pathname === "/mcp/keenprompt" ||
        url.pathname === "/mcp/keenprompt/" ||
        url.pathname === "/mcp/keenprompt/health" ||
        url.pathname === "/.well-known/oauth-protected-resource/mcp/keenprompt"
      ) {
        return createSubscriberServer(url.origin).handleHTTP(request);
      }
      ownerServer ??= new MCPServer();
      return ownerServer.handleHTTP(request);
    });
  },
};
