// Run: deno test --allow-env --no-check tests/companion_connect_route_test.ts
// No production requests, credentials or real connection receipts are used.
import { assert, assertEquals } from "jsr:@std/assert@^1.0.0";
import { MCPServer } from "../mcp-protocol.ts";

const request = (path: string, method = "GET") =>
  new MCPServer().handleHTTP(new Request(`https://example.test${path}`, { method }));

Deno.test("Canonical Companion bridge retains its security headers and fragment clearing", async () => {
    const response = await request("/companion/connect");
    assertEquals(response.status, 200);
    assert(response.headers.get("Content-Type")?.includes("text/html"));
    assertEquals(response.headers.get("Cache-Control"), "no-store");
    assertEquals(response.headers.get("Referrer-Policy"), "no-referrer");
    assert(response.headers.get("Content-Security-Policy")?.includes("frame-ancestors 'none'"));
    const html = await response.text();
    assert(html.includes("history.replaceState(null,'',location.pathname)"));
    assert(html.indexOf("history.replaceState") < html.indexOf("chrome.runtime.sendMessage"));
    assert(!html.includes("utm_source"));
});

Deno.test("Exact ChatGPT tracking suffix redirects to the installed extension's canonical address", async () => {
  const response = await request("/companion/connect?utm_source=chatgpt.com#receipt=synthetic-test-only&request=synthetic-test-only");
  assertEquals(response.status, 303);
  // A fragment-free Location inherits the browser fragment (RFC 9110 10.2.2).
  // Neither the receipt nor a caller-controlled destination enters the response.
  assertEquals(response.headers.get("Location"), "/companion/connect");
  assertEquals(response.headers.get("Cache-Control"), "no-store");
  assertEquals(response.headers.get("Referrer-Policy"), "no-referrer");
  assertEquals(await response.text(), "");
});

Deno.test("Companion bridge rejects arbitrary, duplicate and additional query parameters", async () => {
  for (const query of [
    "utm_source=evil.test",
    "utm_source=chatgpt.com&extra=1",
    "utm_source=chatgpt.com&utm_source=chatgpt.com",
    "receipt=synthetic-test-only",
    "request=synthetic-test-only",
    "utm_source=chatgpt.com&receipt=synthetic-test-only",
    "utm_source=chatgpt%2Ecom",
  ]) {
    assertEquals((await request(`/companion/connect?${query}`)).status, 405, query);
  }
  assertEquals((await request("/companion/connect/", "GET")).status, 405);
  assertEquals((await request("/companion/connect?utm_source=chatgpt.com", "POST")).status, 405);
});

Deno.test("Companion tracking compatibility does not authorize MCP access", async () => {
  for (const path of ["/mcp", "/mcp?utm_source=chatgpt.com"]) {
    const response = await request(path, "POST");
    assertEquals(response.status, 401);
    assert(response.headers.get("WWW-Authenticate")?.includes("oauth-protected-resource"));
  }
});
