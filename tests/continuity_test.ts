import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from "jsr:@std/assert@^1.0.0";
import {
  callContinuity,
  CONTINUITY_INSTRUCTIONS,
  CONTINUITY_TOOLS_SCHEMA,
} from "../continuity-tools.ts";
import { MCPServer } from "../mcp-protocol.ts";
import { bindToolArguments } from "../auth.ts";
import { MemoryToolHandler } from "../memory-tools.ts";
const principal = {
  userId: "owner",
  accessToken: "fixture-user-oauth",
  tenantRoles: new Map([["viralbrain", "owner"]]),
};
const bound = (name: string, args: Record<string, unknown>) =>
  bindToolArguments(name, args, principal);

Deno.test("continuity selects the sole authorized tenant and never defaults a multi-tenant principal", () => {
  const sole = {
    ...principal,
    tenantRoles: new Map([["actual-tenant", "reader"]]),
  };
  assertEquals(
    bindToolArguments("continuity_resume", {}, sole).client_id,
    "actual-tenant",
  );
  assertThrows(() =>
    bindToolArguments("continuity_resume", {}, {
      ...principal,
      tenantRoles: new Map([["a", "owner"], ["b", "owner"]]),
    })
  );
  assertThrows(() =>
    bindToolArguments("continuity_resume", { client_id: "foreign" }, sole)
  );
  assertEquals(
    bindToolArguments("continuity_resume", {}, {
      ...principal,
      tenantRoles: new Map(),
    }).client_id,
    null,
  );
});
Deno.test("Personal continuity defers entitlement to SQL without organizational membership", async () => {
  const personal = {
    userId: "aaaaaaaa-0000-4000-8000-000000000001",
    accessToken: "fixture-personal-user-oauth",
    tenantRoles: new Map<string, string>(),
  };
  for (
    const raw of [{}, {
      client_id: "personal.aaaaaaaa000040008000000000000001",
    }]
  ) {
    const args = bindToolArguments("continuity_resume", raw, personal);
    const calls: unknown[] = [];
    const response = await callContinuity(
      "continuity_resume",
      args,
      async (_url, init) => {
        calls.push(JSON.parse(String(init?.body)));
        return Response.json({
          code: "42501",
          message: "external_client_not_qualified",
        }, { status: 403 });
      },
    );
    assertEquals(response.isError, true);
    assertEquals(calls.length, 1);
    assertStringIncludes(
      response.content[0].text,
      "external_client_not_qualified",
    );
  }
  for (
    const raw of [{ client_id: null }, { client_id: "" }, {
      client_id: "personal.foreign",
    }]
  ) {
    assertThrows(() => bindToolArguments("continuity_resume", raw, personal));
  }
  assertThrows(() => bindToolArguments("memory_read", {}, personal));
  assertThrows(() =>
    bindToolArguments("custody_list_versions", { project: "alpha" }, personal)
  );
});
Deno.test("retained R11 Companion is additive and still starts unbound", async () => {
  const args = bindToolArguments("personal_companion", {}, principal);
  const value = await new MemoryToolHandler().handleToolCall({
    name: "personal_companion",
    arguments: args,
  });
  assertEquals(value.structuredContent?.association, "unbound");
  const server = new MCPServer();
  const resources = await server.handleRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "resources/list",
  });
  assert(
    resources?.result.resources.some((x: any) =>
      x.uri === "ui://neuralsynch/companion-v1.html"
    ),
  );
});
Deno.test("resume prompt preserves the bounded project argument as data", async () => {
  const server = new MCPServer();
  const prompt = await server.handleRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "prompts/get",
    params: { name: "resume", arguments: { project_key: "alpha" } },
  });
  assertStringIncludes(prompt?.result.messages[0].content.text, '"alpha"');
  const invalid = await server.handleRequest({
    jsonrpc: "2.0",
    id: 2,
    method: "prompts/get",
    params: { name: "resume", arguments: { project_key: "x".repeat(161) } },
  });
  assertEquals(invalid?.error?.code, -32602);
});

Deno.test("bounded continuity is additive; read and write annotations stay distinct", () => {
  assert(CONTINUITY_INSTRUCTIONS.length < 3500);
  assertEquals(
    CONTINUITY_TOOLS_SCHEMA.map((x) => [x.name, x.annotations.readOnlyHint]),
    [["continuity_resume", true], ["continuity_projects", true], [
      "continuity_update",
      false,
    ], ["continuity_verify", true], ["continuity_read", true], ["continuity_items", true], ["continuity_checkpoint", false]],
  );
});
Deno.test("checkpoint MCP hook acknowledges structured state without returning an invalid hook object or a model retry", async () => {
  const r = await callContinuity(
    "continuity_checkpoint",
    bound("continuity_checkpoint", {
      conversation_key: "host-one",
      hook_event: "Stop",
    }),
    async () =>
      Response.json({
        schema: "neuralsynch.continuity-checkpoint.v1",
        bank_admission: false,
        provider_calls: 0,
      }),
  );
  assertEquals(JSON.parse(r.content[0].text).suppressOutput, true);
  assertEquals(JSON.parse(r.content[0].text).decision, undefined);
});
Deno.test("resume uses exactly one user-token SQL read; no model or session route", async () => {
  const calls: any[] = [];
  const fetcher = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return Response.json({
      status: "ready",
      text: "Continue alpha",
      size_chars: 14,
      read_only: true,
    });
  }) as typeof fetch;
  const r = await callContinuity(
    "continuity_resume",
    bound("continuity_resume", { project_key: "alpha" }),
    fetcher,
  );
  assertEquals(r.isError, false);
  assertEquals(calls.length, 1);
  assertStringIncludes(calls[0].url, "/rpc/ns_resume_brief_v1");
  assertEquals(
    calls[0].init.headers.Authorization,
    "Bearer fixture-user-oauth",
  );
  assertEquals(calls[0].init.redirect, "error");
  assertEquals(JSON.parse(calls[0].init.body), {
    p_client_id: "viralbrain",
    p_project_key: "alpha",
    p_budget: "compact",
    p_host_mapping: null,
  });
});
Deno.test("hook tool text maps to the documented command-hook context contract", async () => {
  for (const hook_event of ["SessionStart", "UserPromptSubmit"]) {
    const r = await callContinuity(
      "continuity_resume",
      bound("continuity_resume", { hook_event }),
      async () =>
        Response.json({ text: "Verified structured context", status: "ready" }),
    );
    assertEquals(JSON.parse(r.content[0].text), {
      hookSpecificOutput: {
        hookEventName: hook_event,
        additionalContext: "Verified structured context",
      },
    });
  }
});
Deno.test("ambiguous projects produce a chooser and no write", async () => {
  const r = await callContinuity(
    "continuity_resume",
    bound("continuity_resume", { hook_event: "UserPromptSubmit" }),
    async () =>
      Response.json({
        status: "choose_project",
        text: "Choose project",
        choices: [{ project_key: "alpha" }, { project_key: "beta" }],
        more_projects: false,
      }),
  );
  assertStringIncludes(r.content[0].text, "alpha");
  assertStringIncludes(r.content[0].text, "beta");
});
Deno.test("invalid hooks, authentication, input and overlong checkpoint fail before transport", async () => {
  let calls = 0;
  const fetcher = (async () => {
    calls++;
    throw Error("unexpected");
  }) as typeof fetch;
  for (
    const args of [
      { hook_event: "Stop" },
      { hook_event: "SessionStart", detail: "state" },
      { budget: "huge" },
      { transcript: "raw" },
      { host_mapping: "x".repeat(601) },
    ]
  ) {
    await assertRejects(() =>
      callContinuity(
        "continuity_resume",
        bound("continuity_resume", args),
        fetcher,
      )
    );
  }
  await assertRejects(() =>
    callContinuity("continuity_resume", { client_id: "viralbrain" }, fetcher)
  );
  await assertRejects(() =>
    callContinuity(
      "continuity_update",
      bound("continuity_update", {
        request_id: "no",
        expected_version: 1,
        changes: [],
      }),
      fetcher,
    )
  );
  assertEquals(calls, 0);
});
Deno.test("SQL refusal is not labeled successful and does not retry", async () => {
  let calls = 0;
  const r = await callContinuity(
    "continuity_checkpoint",
    bound("continuity_checkpoint", { conversation_key: "claude:stable" }),
    async () => {
      calls++;
      return new Response('{"message":"continuity_version_conflict"}', {
        status: 409,
      });
    },
  );
  assertEquals(r.isError, true);
  assertEquals(calls, 1);
});
Deno.test("continuity protocol does not append an unrelated assignment fetch", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return Response.json({ text: "brief", status: "ready" });
  }) as typeof fetch;
  try {
    const r = await new MCPServer().handleRequest({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "continuity_resume", arguments: {} },
    }, principal);
    assertEquals(r?.result.isError, false);
    assertEquals(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
Deno.test("initialization has bounded instructions; prompt/resource read do not create session", async () => {
  const server = new MCPServer();
  const init = await server.handleRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
  });
  assertEquals(init?.result.instructions, CONTINUITY_INSTRUCTIONS);
  assertEquals(init?.result.capabilities.prompts, { listChanged: false });
  const list = await server.handleRequest({
    jsonrpc: "2.0",
    id: 2,
    method: "prompts/list",
  });
  assertEquals(list?.result.prompts.length, 2);
  const resource = await server.handleRequest({
    jsonrpc: "2.0",
    id: 3,
    method: "resources/read",
    params: { uri: "neuralsynch://continuity/current" },
  });
  assert(resource?.error);
});
Deno.test("same request identifiers reach update transport unchanged", async () => {
  const payload = {
    project_key: "alpha",
    conversation_key: "claude:stable",
    request_id: "11111111-1111-4111-8111-111111111111",
    expected_version: 2,
    changes: [{ op: "progress", value: "Qualified" }],
  };
  let body: any;
  await callContinuity(
    "continuity_update",
    bound("continuity_update", payload),
    (async (_u, init) => {
      body = JSON.parse(init!.body as string);
      return Response.json({schema:"neuralsynch.continuity-checkpoint.v1",project_key:"alpha",version:3,
        bank_admission:false,provider_calls:0,writeback_id:"33333333-3333-4333-8333-333333333333",
        retention_receipt:{writeback_id:"33333333-3333-4333-8333-333333333333",request_id:payload.request_id,
          changes_sha256:"a".repeat(64),events:1,complete:true}});
    }) as typeof fetch,
  );
  assertEquals(body.p_request_id, payload.request_id);
  assertEquals(body.p_expected_version, 2);
  assertEquals(body.p_changes, payload.changes);
});
