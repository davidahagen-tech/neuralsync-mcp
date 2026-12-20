// Isolated Deno test suite for Bidirectional Cognitive AI MCP integration
// Includes: schema validation, auth/tenant isolation, deterministic synthesis,
// bidirectional preserve + readback verification, idempotency/secret/error gates,
// automatic task-aware delivery, and machine-checked SQL <-> MCP RPC contract parity.

import nodeAssert from "node:assert/strict";

function assert(cond: unknown, msg?: string): asserts cond {
  nodeAssert.ok(cond, msg);
}
const assertEquals = <T>(actual: T, expected: T, msg?: string): void =>
  nodeAssert.deepStrictEqual(actual, expected, msg);
const assertRejects = async (
  fn: () => Promise<unknown>,
  errClass: new (...args: any[]) => Error,
  msgIncludes?: string,
): Promise<void> => {
  await nodeAssert.rejects(fn, (err: unknown) => {
    nodeAssert.ok(err instanceof errClass, `Expected ${errClass.name}, got ${String(err)}`);
    if (msgIncludes) {
      nodeAssert.ok(
        err.message.includes(msgIncludes),
        `Expected error message to include "${msgIncludes}", got "${err.message}"`,
      );
    }
    return true;
  });
};
import {
  bindToolArguments,
  MCPAuthError,
  type MCPPrincipal,
} from "../auth.ts";
import {
  callCognitive,
  COGNITIVE_RPC_CONTRACTS,
  COGNITIVE_TOOLS_SCHEMA,
} from "../cognitive-tools.ts";
import {
  type CognitiveContextRaw,
  synthesizeCognitiveGuidance,
} from "../cognitive-synthesis.ts";
import {
  callContinuity,
  CONTINUITY_INSTRUCTIONS,
} from "../continuity-tools.ts";

const principal: MCPPrincipal = {
  userId: "c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc",
  accessToken: "oauth-user-token-test",
  tenantRoles: new Map([["viralbrain", "owner"]]),
};

function makeRawContext(): CognitiveContextRaw {
  return {
    schema: "neuralsynch.cognitive-context.v1",
    client_id: "viralbrain",
    project_key: "persistent-memory",
    query: "Core monthly capacity and zero paid inference",
    retrieved_at: "2026-12-19T23:55:00Z",
    context_digest: "a".repeat(64),
    governing: {
      authority_effect: "enforced_or_governing",
      platform_canons: {
        version: "platform-canons-v1",
        authority: "NEURALSYNC_PLATFORM",
        canons: [
          {
            key: "continuity",
            title: "Continuity",
            runtime: "Consult relevant retained intelligence before material work.",
          },
          {
            key: "tenant-sovereignty",
            title: "Tenant Sovereignty",
            runtime: "Keep tenant data isolated within authorized contractual control.",
          },
        ],
      },
      authority_resolution: {
        outcome: "governing",
        subject_key: "neuralsynch-core-monthly-capacity",
        governing_record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
      },
      project_state: {
        project_key: "persistent-memory",
        status: "active",
        version: 831,
        blockers: {
          "owner-governance-coverage": "Keep de9b86b1 blocked v306.",
        },
      },
    },
    experiential: {
      authority_effect: "none",
      applied: false,
      status: "available",
      practices: [
        {
          id: "ce9f49ed-df93-4acf-ad81-d59d2c4d41b9",
          principle: "Verify actual functionality against current scoped evidence before reporting readiness.",
          sources: ["ce9f49ed-df93-4acf-ad81-d59d2c4d41b9"],
        },
      ],
    },
    retrieved: [
      {
        id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
        title: "NeuralSynch Core monthly Capacity allowance is 2,500 NUU",
        body_excerpt: "The Owner confirmed 2,500 NUU monthly Capacity for NeuralSynch Core.",
        content_type: "decision",
        domain: "neuralsynch.admin-os",
        status: "active",
        authority_state: "governing",
        created_at: "2026-12-15T23:08:50Z",
        rrf_score: 0.0412,
        match_sources: ["fts", "exact_subject"],
      },
    ],
    retrieved_edges: [],
    associated: [
      {
        record_id: "7d7666c9-6423-4500-8a39-3bb14c707c8d",
        anchor_record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
        via_record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
        hop: 1,
        direction: "outbound",
        relation_type: "references",
        relationship_kind: "precedent",
        edge_strength: 0.85,
        edge_source: "ns_record_relations",
        edge_id: "00000000-0000-4000-8000-000000000101",
        activation_score: 0.03502,
        title: "NeuralSynch is a Correlation-Based Memory Substrate",
        body_preview: "Human memory is a graph: nodes connected by edges...",
        content_type: "decision",
        domain: "neuralsynch.architecture",
        status: "active",
        authority_state: "supporting",
        created_at: "2026-04-27T20:52:46Z",
        authority_effect: "none",
      },
    ],
    alerts: {
      contradictions: [
        {
          record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
          conflicting_record_id: "990baa06-4665-4fa4-a2c5-56dfec8b3d1c",
          source: "ns_record_relations",
          title: "Legacy 5,000 NUU Allowance Proposal",
        },
      ],
      supersessions: [
        {
          superseded_record_id: "990baa06-4665-4fa4-a2c5-56dfec8b3d1c",
          superseded_by_record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
          successor_title: "NeuralSynch Core monthly Capacity allowance is 2,500 NUU",
          source: "ns_authority_lineage",
        },
      ],
    },
    counts: {
      retrieved: 1,
      retrieved_edges: 0,
      associated: 1,
      contradictions: 1,
      supersessions: 1,
      practices: 1,
    },
    epistemic_guarantees: {
      similarity_used_for_authority: false,
      connectivity: "authenticated",
      delivery: "synthesized_read",
      application_proven: false,
      learning_credit: "none",
      provider_calls: 0,
      nuu: 0,
    },
  };
}

Deno.test("schema strictness: no property-level required, accurate readOnlyHint, all required declared", () => {
  assertEquals(COGNITIVE_TOOLS_SCHEMA.length, 3);
  const readOnly = new Set(["cognitive_context", "cognitive_verify"]);
  for (const t of COGNITIVE_TOOLS_SCHEMA as any[]) {
    assert(typeof t.name === "string" && t.name.length > 0);
    assert(typeof t.description === "string" && t.description.length > 20);
    assertEquals(t.inputSchema.type, "object");
    assertEquals(t.inputSchema.additionalProperties, false);
    for (const [k, def] of Object.entries<any>(t.inputSchema.properties)) {
      assert(def.required !== true, `${t.name}.${k} must not use property-level required: true`);
    }
    for (const req of t.inputSchema.required ?? []) {
      assert(Object.prototype.hasOwnProperty.call(t.inputSchema.properties, req));
    }
    assertEquals(t.annotations.readOnlyHint, readOnly.has(t.name));
  }
});

Deno.test("auth binding enforces tenant membership and denies cross-tenant access", async () => {
  const bound = bindToolArguments("cognitive_context", { query: "test" }, principal);
  assertEquals(bound.client_id, "viralbrain");
  assertEquals((bound as any).__access_token, principal.accessToken);
  assertEquals(Object.keys(bound).includes("__access_token"), false);

  await assertRejects(
    async () =>
      bindToolArguments(
        "cognitive_preserve",
        { client_id: "other-tenant", conversation_key: "c1" },
        principal,
      ),
    MCPAuthError,
    "not authorized",
  );
});

Deno.test("deterministic synthesis separates governing, alerts, experiential, and associative tiers", () => {
  const raw = makeRawContext();
  const syn = synthesizeCognitiveGuidance(raw);

  assertEquals(syn.schema, "neuralsynch.cognitive-synthesis.v1");
  assertEquals(syn.epistemic_status.application_proven, false);
  assertEquals(syn.epistemic_status.learning_credit, "none");
  assertEquals(syn.epistemic_status.similarity_used_for_authority, false);
  assertEquals(syn.epistemic_status.provider_calls, 0);
  assertEquals(syn.epistemic_status.nuu, 0);

  assertEquals(syn.governing_constraints.length, 4);
  assert(syn.governing_constraints.every((g) => g.authority_effect === "enforced_or_governing"));
  assertEquals(syn.risk_alerts.length, 2);
  assertEquals(syn.applicable_practices.length, 1);
  assertEquals(syn.applicable_practices[0].authority_effect, "none");
  assertEquals(syn.cross_record_connections.length, 1);
  assertEquals(syn.cross_record_connections[0].hop, 1);
  assertEquals(syn.cross_record_connections[0].authority_effect, "none");
  assertEquals(syn.provenance_handle.context_digest, raw.context_digest);
  assertEquals(syn.provenance_handle.retrieved_record_ids, ["66b91a9f-19c6-402e-bae6-58dc193c40df"]);
});

Deno.test("cognitive_context calls ns_cognitive_retrieve_v1 with exact RPC contract and attaches synthesis", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown>; auth: string | null }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({
      url: String(input),
      body,
      auth: (init?.headers as Record<string, string>)?.Authorization ?? null,
    });
    return Response.json(makeRawContext());
  };

  const bound = bindToolArguments(
    "cognitive_context",
    { query: "Core monthly capacity", project_key: "persistent-memory" },
    principal,
  );
  const res = await callCognitive("cognitive_context", bound, fetcher);
  assertEquals(res.isError, undefined);
  assertEquals(calls.length, 1);
  assert(calls[0].url.endsWith("/rest/v1/rpc/ns_cognitive_retrieve_v1"));
  assertEquals(calls[0].auth, "Bearer oauth-user-token-test");
  assertEquals(
    Object.keys(calls[0].body).sort(),
    [...COGNITIVE_RPC_CONTRACTS.ns_cognitive_retrieve_v1].sort(),
  );

  const parsed = JSON.parse(res.content[0].text);
  assertEquals(parsed.synthesis.schema, "neuralsynch.cognitive-synthesis.v1");
  assertEquals(parsed.synthesis.risk_alerts.length, 2);
});

Deno.test("cognitive_preserve enforces secret rejection, retries 5xx once, and verifies readback", async () => {
  const reqId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const recId = "12345678-1234-4123-8123-1234567890ab";
  const contentHash = "f".repeat(64);
  const calls: string[] = [];
  let preserveAttempts = 0;

  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/rpc/ns_cognitive_preserve_v1")) {
      preserveAttempts++;
      if (preserveAttempts === 1) {
        return new Response("temporary 503", { status: 503 });
      }
      return Response.json({
        schema: "neuralsynch.cognitive-preserve.v1",
        record_id: recId,
        client_id: "viralbrain",
        content_hash: contentHash,
        authority_state: "supporting",
        authority_effect: "none",
        learning_credit: "none",
        idempotent_replay: false,
        request_id: reqId,
        relations_created: [{ relation_id: "r1", target_record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df" }],
        provider_calls: 0,
        nuu: 0,
      });
    }
    if (url.endsWith("/rpc/ns_cognitive_verify_v1")) {
      return Response.json({
        schema: "neuralsynch.cognitive-verify.v1",
        status: "storage_verified",
        storage_verified: true,
        origin_verified: true,
        record_id: recId,
        content_hash: contentHash,
        outbound_relations: [{ relation_id: "r1" }],
        checked_at: "2026-12-19T23:56:00Z",
      });
    }
    return new Response("unexpected", { status: 404 });
  };

  const secretArgs = bindToolArguments("cognitive_preserve", {
    conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
    request_id: reqId,
    project_key: "persistent-memory",
    title: "Bad secret",
    body: "leaked sk-live1234567890abcdef",
  }, principal);
  await assertRejects(
    () => callCognitive("cognitive_preserve", secretArgs, fetcher),
    Error,
    "COGNITIVE_SECRET_REJECTED",
  );
  assertEquals(calls.length, 0);

  const goodArgs = bindToolArguments("cognitive_preserve", {
    conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
    request_id: reqId,
    project_key: "persistent-memory",
    title: "Verified Cognitive Integration Outcome",
    body: "Applied 2,500 NUU governing allowance and correlation graph retrieval.",
    retrieved_record_ids: ["66b91a9f-19c6-402e-bae6-58dc193c40df"],
    applied_record_ids: ["66b91a9f-19c6-402e-bae6-58dc193c40df"],
    application_rationale: "Grounded design in governing decision 66b91a9f.",
    outcome_status: "verified_local",
  }, principal);

  const res = await callCognitive("cognitive_preserve", goodArgs, fetcher);
  assertEquals(res.isError, false);
  assertEquals(preserveAttempts, 2);
  assertEquals(calls.length, 3);
  const out = JSON.parse(res.content[0].text);
  assertEquals(out.verification.storage_verified, true);
  assertEquals(out.verification.origin_verified, true);
  assertEquals(out.verification.outbound_relation_count, 1);
  assertEquals(out.authority_state, "supporting");
  assertEquals(out.learning_credit, "none");
});

Deno.test("cognitive_preserve rejects supersedes relation_type client-side before network", async () => {
  let called = false;
  const fetcher: typeof fetch = async () => {
    called = true;
    return Response.json({});
  };
  const badArgs = bindToolArguments("cognitive_preserve", {
    conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
    request_id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    project_key: "persistent-memory",
    title: "Attempted authority escalation",
    body: "Should be rejected before network call.",
    associations: [
      {
        target_record_id: "66b91a9f-19c6-402e-bae6-58dc193c40df",
        relation_type: "supersedes",
      },
    ],
  }, principal);
  await assertRejects(
    () => callCognitive("cognitive_preserve", badArgs, fetcher),
    Error,
    "INVALID_COGNITIVE_INPUT",
  );
  assertEquals(called, false);
});

Deno.test("cognitive_verify returns storage_verified on hit and isError=true on not_found", async () => {
  const recId = "12345678-1234-4123-8123-1234567890ab";
  const okFetcher: typeof fetch = async () =>
    Response.json({
      schema: "neuralsynch.cognitive-verify.v1",
      status: "storage_verified",
      storage_verified: true,
      record_id: recId,
      content_hash: "e".repeat(64),
      authority_state: "supporting",
      outbound_relations: [],
      inbound_relations: [],
    });
  const okArgs = bindToolArguments("cognitive_verify", { record_id: recId }, principal);
  const okRes = await callCognitive("cognitive_verify", okArgs, okFetcher);
  assertEquals(okRes.isError, false);
  assertEquals(JSON.parse(okRes.content[0].text).storage_verified, true);

  const missFetcher: typeof fetch = async () =>
    Response.json({
      schema: "neuralsynch.cognitive-verify.v1",
      status: "not_found",
      storage_verified: false,
      record_id: recId,
    });
  const missRes = await callCognitive("cognitive_verify", okArgs, missFetcher);
  assertEquals(missRes.isError, true);
  assertEquals(JSON.parse(missRes.content[0].text).storage_verified, false);
});

Deno.test("automatic task-aware delivery: cognitive_context hook mode & continuity_resume topic mode", async () => {
  assert(
    CONTINUITY_INSTRUCTIONS.length < 3500,
    `CONTINUITY_INSTRUCTIONS exceeded 3500-char test budget (${CONTINUITY_INSTRUCTIONS.length})`,
  );
  assert(CONTINUITY_INSTRUCTIONS.includes("cognitive_context"));
  assert(CONTINUITY_INSTRUCTIONS.includes("cognitive_preserve"));

  const hookCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const hookFetcher: typeof fetch = async (input, init) => {
    hookCalls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) });
    return Response.json({
      ...makeRawContext(),
      schema: "neuralsynch.cognitive-brief.v1",
      status: "ready",
      query_source: "explicit_topic",
      text: "NeuralSynch Cognitive Brief [persistent-memory]\nALERTS: 1 supersession(s), 1 contradiction(s)",
    });
  };
  const hookArgs = bindToolArguments("cognitive_context", {
    query: "Core capacity",
    host_mapping: "/Users/davidhagen/Documents/Claude",
    hook_event: "UserPromptSubmit",
  }, principal);
  const hookRes = await callCognitive("cognitive_context", hookArgs, hookFetcher);
  assertEquals(hookCalls.length, 1);
  assert(hookCalls[0].url.endsWith("/rest/v1/rpc/ns_cognitive_brief_v1"));
  assertEquals(
    Object.keys(hookCalls[0].body).sort(),
    [...COGNITIVE_RPC_CONTRACTS.ns_cognitive_brief_v1].sort(),
  );
  const hookParsed = JSON.parse(hookRes.content[0].text);
  assertEquals(hookParsed.hookSpecificOutput.hookEventName, "UserPromptSubmit");
  assert(hookParsed.hookSpecificOutput.additionalContext.includes("ALERTS:"));

  const topicCalls: string[] = [];
  const topicFetcher: typeof fetch = async (input) => {
    topicCalls.push(String(input));
    return Response.json({
      ...makeRawContext(),
      schema: "neuralsynch.cognitive-brief.v1",
      status: "ready",
      query_source: "explicit_topic",
      text: "Brief text",
    });
  };
  const topicArgs = bindToolArguments("continuity_resume", {
    project_key: "persistent-memory",
    topic: "Core monthly capacity",
  }, principal);
  const topicRes = await callContinuity("continuity_resume", topicArgs, topicFetcher);
  assertEquals(topicCalls.length, 1);
  assert(topicCalls[0].endsWith("/rest/v1/rpc/ns_cognitive_brief_v1"));
  const topicOut = JSON.parse(topicRes.content[0].text);
  assertEquals(topicOut.synthesis.schema, "neuralsynch.cognitive-synthesis.v1");

  const legacyCalls: string[] = [];
  const legacyFetcher: typeof fetch = async (input) => {
    legacyCalls.push(String(input));
    return Response.json({ status: "ready", text: "Continue alpha", read_only: true });
  };
  const legacyArgs = bindToolArguments("continuity_resume", { project_key: "alpha" }, principal);
  const legacyRes = await callContinuity("continuity_resume", legacyArgs, legacyFetcher);
  assertEquals(legacyCalls.length, 1);
  assert(legacyCalls[0].endsWith("/rest/v1/rpc/ns_resume_brief_v1"));
  assertEquals(JSON.parse(legacyRes.content[0].text).text, "Continue alpha");
});

Deno.test("machine-checked SQL <-> MCP RPC contract parity (guards against PGRST202 drift)", async () => {
  const sqlPath = new URL("../sql/20261219235500_cognitive_ai_integration_v1.sql", import.meta.url);
  const sql = await Deno.readTextFile(sqlPath);
  for (const [fnName, expectedParams] of Object.entries(COGNITIVE_RPC_CONTRACTS)) {
    const fnPattern = new RegExp(
      `CREATE OR REPLACE FUNCTION public\\.${fnName}\\(([^)]+)\\)`,
      "s",
    );
    const match = sql.match(fnPattern);
    assert(match, `SQL migration missing function public.${fnName}`);
    const sqlParams = match[1]
      .split(",")
      .map((line) => line.trim().split(/\s+/)[0])
      .filter((name) => name.startsWith("p_"));
    assertEquals(
      sqlParams,
      [...expectedParams],
      `Parameter mismatch between cognitive-tools.ts and SQL for ${fnName}`,
    );
  }
});
