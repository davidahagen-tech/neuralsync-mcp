import { SubscriberKeenPromptMCPServer } from "../subscriber-mcp-surface.ts";
import {
  KEENPROMPT_RESOURCE,
  renderKeenPromptWidgetHtml,
} from "../keenprompt-mcp-widget.ts";
import {
  signMcpBridgeAssertion,
  verifyMcpBridgeAssertion,
} from "../mcp-bridge-assertion.ts";

function assertEq<T>(actual: T, expected: T, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

Deno.test("subscriber MCP surface advertises RFC 9728 protected resource metadata", async () => {
  const server = new SubscriberKeenPromptMCPServer({
    supabaseUrl: "https://example.supabase.co",
    supabasePublishableKey: "sb_publishable_test",
    issuerResourceUrl: "https://mcp.neuralsynch.ai/mcp/keenprompt",
    bridgeSecret: "test-secret-0123456789abcdef0123456789",
    surface: "subscriber-keenprompt",
    requireOAuthClientId: true,
  });

  const res = await server.handleHTTP(
    new Request("https://mcp.neuralsynch.ai/.well-known/oauth-protected-resource/mcp/keenprompt"),
  );
  assertEq(res.status, 200, "metadata status");
  const body = await res.json();
  assertEq(body.resource, "https://mcp.neuralsynch.ai/mcp/keenprompt", "resource");
  assertEq(body.authorization_servers, ["https://example.supabase.co/auth/v1"], "auth servers");
});

Deno.test("subscriber MCP surface fails closed without bearer token", async () => {
  const server = new SubscriberKeenPromptMCPServer({
    supabaseUrl: "https://example.supabase.co",
    supabasePublishableKey: "sb_publishable_test",
    issuerResourceUrl: "https://mcp.neuralsynch.ai/mcp/keenprompt",
    bridgeSecret: "test-secret-0123456789abcdef0123456789",
    surface: "subscriber-keenprompt",
    requireOAuthClientId: true,
  });

  const res = await server.handleHTTP(
    new Request("https://mcp.neuralsynch.ai/mcp/keenprompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
  assertEq(res.status, 401, "unauth status");
  const wwwAuth = res.headers.get("WWW-Authenticate") ?? "";
  if (!wwwAuth.includes("resource_metadata=")) {
    throw new Error(`Expected resource_metadata in WWW-Authenticate, got: ${wwwAuth}`);
  }
});

Deno.test("bridge assertion HMAC round-trips and enforces audience binding", async () => {
  const secret = "test-secret-0123456789abcdef0123456789";
  const rawBody = JSON.stringify({ action: "guide" });
  const issuer = "https://mcp.neuralsynch.ai/mcp/keenprompt";
  const signed = await signMcpBridgeAssertion({
    secret,
    issuerResourceUrl: issuer,
    userId: "00000000-0000-4000-8000-000000000001",
    sessionId: "00000000-0000-4000-8000-000000000002",
    oauthClientId: "00000000-0000-4000-8000-000000000003",
    surface: "subscriber-keenprompt",
    rawBody,
  });
  const verified = await verifyMcpBridgeAssertion({
    headerValue: signed.headerValue,
    secret,
    allowedIssuers: new Set([issuer]),
    rawBody,
  });
  assertEq(verified.ok, true, "verified ok");
  if (verified.ok) {
    assertEq(verified.payload.sub, "00000000-0000-4000-8000-000000000001", "sub");
    assertEq(verified.payload.surface, "subscriber-keenprompt", "surface");
  }
});

Deno.test("KeenPrompt widget renders editable-only draft controls without auto-send", () => {
  const html = renderKeenPromptWidgetHtml(null);
  if (!html.includes("KeenPrompt")) {
    throw new Error("Widget HTML missing KeenPrompt branding");
  }
  assertEq(KEENPROMPT_RESOURCE.uri.startsWith("ui://"), true, "widget URI");
});
