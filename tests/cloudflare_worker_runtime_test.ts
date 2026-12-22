import { assertEquals, assert, assertStringIncludes } from "jsr:@std/assert@^1.0.0";
import worker from "../main.ts";
import { MCPServer } from "../mcp-protocol.ts";
import { getEnv, runWithRuntimeEnv } from "../runtime-env.ts";

Deno.test("51e7a81d static audit: only Deno.env.get is used in runtime source (zero Deno.serve/readFile/Command)", async () => {
  const rootUrl = new URL("../", import.meta.url);
  const forbidden: string[] = [];
  for await (const entry of Deno.readDir(rootUrl)) {
    if (!entry.isFile || !entry.name.endsWith(".ts") || entry.name === "runtime-env.ts") continue;
    const text = await Deno.readTextFile(new URL(entry.name, rootUrl));
    text.split("\n").forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
      for (const m of line.matchAll(/Deno\.([A-Za-z0-9_.]+)/g)) {
        if (m[1] !== "env.get") {
          forbidden.push(`${entry.name}:${idx + 1}: Deno.${m[1]}`);
        }
      }
    });
  }
  assertEquals(forbidden, [], `Found non-env Deno APIs: ${forbidden.join("; ")}`);
});

Deno.test("51e7a81d dual-runtime fetch(req, env): health, discovery, OAuth well-known, fail-closed 401, initialize & tools/list", async () => {
  const health = await worker.fetch(new Request("https://mcp.neuralsynch.ai/health"), {});
  assertEquals(health.status, 200);

  const disc = await worker.fetch(new Request("https://mcp.neuralsynch.ai/"), {});
  assertEquals(disc.status, 200);
  const discJson = await disc.json();
  assert(Array.isArray(discJson.tools) && discJson.tools.length >= 60);

  const pr = await worker.fetch(
    new Request("https://mcp.neuralsynch.ai/.well-known/oauth-protected-resource"),
    {},
  );
  assertEquals(pr.status, 200);
  const prJson = await pr.json();
  assertEquals(prJson.resource, "https://mcp.neuralsynch.ai/mcp");

  const unauth = await worker.fetch(
    new Request("https://mcp.neuralsynch.ai/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    }),
    {},
  );
  assertEquals(unauth.status, 401);
  assertStringIncludes(unauth.headers.get("WWW-Authenticate") ?? "", "mcp.neuralsynch.ai");

  const server = new MCPServer();
  const initResp = await server.handleRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "cf-test", version: "1.0" } },
  });
  assertEquals((initResp?.result as Record<string, Record<string, string>>)?.serverInfo?.name, "neuralsynch-memory");
});

Deno.test("51e7a81d concurrent Cloudflare Workers requests isolate distinct env bindings via AsyncLocalStorage", async () => {
  const envA = { MCP_RESOURCE_URL: "https://mcp.neuralsynch.ai/mcp", SUPABASE_URL: "https://prod.example.invalid" };
  const envB = { MCP_RESOURCE_URL: "https://staging-mcp.neuralsynch.ai/mcp", SUPABASE_URL: "https://staging.example.invalid" };

  const [resA, resB] = await Promise.all([
    runWithRuntimeEnv(envA, async () => {
      await new Promise((r) => setTimeout(r, 10));
      return { resource: getEnv("MCP_RESOURCE_URL"), supa: getEnv("SUPABASE_URL") };
    }),
    runWithRuntimeEnv(envB, async () => {
      await new Promise((r) => setTimeout(r, 2));
      return { resource: getEnv("MCP_RESOURCE_URL"), supa: getEnv("SUPABASE_URL") };
    }),
  ]);

  assertEquals(resA.resource, "https://mcp.neuralsynch.ai/mcp");
  assertEquals(resA.supa, "https://prod.example.invalid");
  assertEquals(resB.resource, "https://staging-mcp.neuralsynch.ai/mcp");
  assertEquals(resB.supa, "https://staging.example.invalid");
});
