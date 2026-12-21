// Foundation Segment 3: Persistent AI Memory & Conversation Continuity Qualification Suite (Deno)
// Commission: See2It 767952d2-97a7-4a73-8cf8-39a5f026abe5 (Antigravity)

import assertStrict from "node:assert/strict";
import {
  callContinuityLifecycle,
  clampUtf8Bytes,
  CONTINUITY_LIFECYCLE_TOOLS_SCHEMA,
} from "../continuity-lifecycle-tools.ts";
import {
  type ContinuityReadinessPayload,
  projectContinuityReadinessToCompanion,
} from "../continuity-companion-adapter.ts";

function assert(cond: unknown, msg?: string): asserts cond {
  assertStrict.ok(cond, msg);
}

Deno.test("Companion Continuity Projection: separates sufficient, preserve_missing, blocked_governance, unbound_origin, and keeps automatic_mode disabled", () => {
  const base: ContinuityReadinessPayload = {
    schema: "neuralsynch.continuity-readiness.v1",
    readiness_status: "sufficient",
    ready_for_start_fresh: true,
    preservation_needed: false,
    client_id: "viralbrain",
    project_key: "persistent-memory",
    origin: {
      provider_name: "Google Antigravity",
      oauth_client_id: "88bfe68c-2f42-4558-8700-b31d823a5002",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      working_session_id: "768cc977-57b9-42c7-b1a9-79f5c7e39e08",
      session_number: 679,
      origin_verified: true,
      origin_exclusive: true,
      model_recovery_verified: true,
    },
    working_state: { version: 879, sha256: "a".repeat(64), status: "active" },
    governance_gate: { open_high_severity_obligations: 0 },
    missing_delta: [],
    cross_host_origins: [
      {
        provider_name: "Google Antigravity",
        oauth_client_id: "88bfe68c-2f42-4558-8700-b31d823a5002",
        conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        attached_at: "2026-12-20T14:00:00Z",
        is_current_origin: true,
      },
      {
        provider_name: "ChatGPT",
        oauth_client_id: "2d05bc1c-bd7a-4c6c-b142-787a49b2f48f",
        conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
        attached_at: "2026-12-20T15:30:00Z",
        is_current_origin: false,
      },
    ],
    recent_transitions: [
      {
        transition_id: "11111111-1111-4111-8111-111111111111",
        status: "recovered",
        transition_mode: "assisted",
        source_provider: "ChatGPT",
        source_oauth_client_id: "2d05bc1c-bd7a-4c6c-b142-787a49b2f48f",
        source_conversation_key: "https://chatgpt.com/c/6b26c7d9-f9d4-83e9-8957-6a6d1a0092fd",
        destination_provider: "Google Antigravity",
        destination_oauth_client_id: "88bfe68c-2f42-4558-8700-b31d823a5002",
        destination_conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        source_checkpoint_version: 878,
        model_recovery_verified: true,
        matches_current_origin_destination: true,
        created_at: "2026-12-20T15:30:00Z",
        recovered_at: "2026-12-20T15:32:00Z",
      },
    ],
    safeguards: {
      automatic_transition_enabled: false,
      model_recovery_verified: true,
    },
  };

  const ready = projectContinuityReadinessToCompanion(base);
  assertStrict.equal(ready.start_fresh_state, "ready");
  assertStrict.equal(ready.start_fresh_button_enabled, true);
  assertStrict.equal(ready.automatic_mode_enabled, false);
  assertStrict.equal(ready.active_hosts.length, 2);
  assertStrict.equal(ready.epistemic_stages.storage_sufficient, true);
  assertStrict.equal(ready.epistemic_stages.model_recovery_verified, true);
  assertStrict.equal(ready.epistemic_stages.demonstrated_use_verified, false);
  assertStrict.equal(ready.effectiveness_evidence.length, 1);
  assertStrict.equal(ready.effectiveness_evidence[0].kind, "recovery");
  assertStrict.equal(ready.effectiveness_evidence[0].conversation, "a619e506-1090-4904-86de-37cb317e6e06");
  assertStrict.equal(ready.realtime_subscription.tables.length, 2);

  const blocked = projectContinuityReadinessToCompanion({
    ...base,
    readiness_status: "blocked_by_governance",
    ready_for_start_fresh: false,
    governance_gate: { open_high_severity_obligations: 2 },
  });
  assertStrict.equal(blocked.start_fresh_state, "blocked_governance");
  assertStrict.equal(blocked.start_fresh_button_enabled, false);

  const preserveFirst = projectContinuityReadinessToCompanion({
    ...base,
    readiness_status: "preservation_required",
    ready_for_start_fresh: false,
    preservation_needed: true,
    missing_delta: [{ kind: "uncheckpointed_cognitive_outcomes", count: 1 }],
  });
  assertStrict.equal(preserveFirst.start_fresh_state, "preserve_missing_first");
  assertStrict.equal(preserveFirst.start_fresh_button_enabled, true);
  assertStrict.equal(preserveFirst.missing_delta_count, 1);

  const unbound = projectContinuityReadinessToCompanion({
    ...base,
    readiness_status: "origin_unverified",
    ready_for_start_fresh: false,
    origin: { ...base.origin, origin_verified: false, model_recovery_verified: false },
    safeguards: { automatic_transition_enabled: false, model_recovery_verified: false },
  });
  assertStrict.equal(unbound.start_fresh_state, "unbound_origin");
  assertStrict.equal(unbound.start_fresh_button_enabled, false);
  assertStrict.equal(unbound.epistemic_stages.model_recovery_verified, false);
  assertStrict.equal(unbound.effectiveness_evidence.length, 0);
});

Deno.test("MCP continuity_readiness / continuity_start_fresh / continuity_reconcile dispatch, secret screening, and <=2400B UTF-8 hook clamp", async () => {
  assertStrict.equal(CONTINUITY_LIFECYCLE_TOOLS_SCHEMA.length, 3);
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const mockFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ url: String(input), body });
    if (String(input).endsWith("/ns_continuity_assess_readiness_v1")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schema: "neuralsynch.continuity-readiness.v1",
            readiness_status: "sufficient",
            ready_for_start_fresh: true,
            preservation_needed: false,
            client_id: "viralbrain",
            project_key: "persistent-memory",
            working_state: { version: 879, sha256: "b".repeat(64) },
          }),
          { status: 200 },
        ),
      );
    }
    if (String(input).endsWith("/ns_continuity_start_fresh_prepare_v1")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schema: "neuralsynch.continuity-start-fresh-prepare.v1",
            transition_id: "22222222-2222-4222-8222-222222222222",
            status: "prepared",
            ticket_hash: "c".repeat(64),
            model_recovery_verified: false,
          }),
          { status: 200 },
        ),
      );
    }
    if (String(input).endsWith("/ns_continuity_start_fresh_recover_v1")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schema: "neuralsynch.continuity-start-fresh-recover.v1",
            transition_id: body.p_transition_id,
            status: "recovered",
            model_recovery_verified: true,
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(
        JSON.stringify({
          schema: "neuralsynch.continuity-reconcile.v1",
          reconciliation_status: "reconciled_from_originals",
          project_key: "persistent-memory",
          drifted_fields: ["project_state_version", "superseded_records_in_summary"],
          authoritative_restoration: {
            live_version: 879,
            live_state_sha256: "d".repeat(64),
            resume_brief_text: "Authoritative brief — " + "🚀".repeat(900),
          },
        }),
        { status: 200 },
      ),
    );
  }) as typeof fetch;

  const rd = await callContinuityLifecycle(
    "continuity_readiness",
    {
      __access_token: "test-token",
      client_id: "viralbrain",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      project_key: "persistent-memory",
    },
    mockFetch,
  );
  const rdParsed = JSON.parse(rd.content[0].text);
  assertStrict.equal(
    rdParsed.companion_projection.schema,
    "neuralsynch.companion-continuity-projection.v1",
  );
  assertStrict.equal(rdParsed.companion_projection.start_fresh_state, "ready");

  const prep = await callContinuityLifecycle(
    "continuity_start_fresh",
    {
      __access_token: "test-token",
      action: "prepare",
      client_id: "viralbrain",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      project_key: "persistent-memory",
      request_id: "33333333-3333-4333-8333-333333333333",
      transition_mode: "assisted",
    },
    mockFetch,
  );
  const prepParsed = JSON.parse(prep.content[0].text);
  assertStrict.equal(prepParsed.model_recovery_verified, false);
  assertStrict.equal(prepParsed.realtime_subscription.tables.length, 2);

  const rec = await callContinuityLifecycle(
    "continuity_start_fresh",
    {
      __access_token: "test-token",
      action: "recover",
      client_id: "viralbrain",
      conversation_key: "successor-conv-001",
      transition_id: prepParsed.transition_id,
      ticket_hash: prepParsed.ticket_hash,
      expected_state_version: 879,
      expected_state_sha256: "b".repeat(64),
      destination_device_hint: "macOS-Antigravity",
    },
    mockFetch,
  );
  assertStrict.equal(JSON.parse(rec.content[0].text).model_recovery_verified, true);

  let secretBlocked = false;
  try {
    await callContinuityLifecycle(
      "continuity_start_fresh",
      {
        __access_token: "test-token",
        action: "prepare",
        client_id: "viralbrain",
        conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        project_key: "persistent-memory",
        request_id: "44444444-4444-4444-8444-444444444444",
        preserve_missing_changes: [{ op: "progress", value: "Using sk-secretkey1234567890abcdef" }],
      },
      mockFetch,
    );
  } catch (e) {
    secretBlocked = String(e).includes("must not contain secrets");
  }
  assert(secretBlocked, "Secret token in preserve_missing_changes must be rejected");

  const recon = await callContinuityLifecycle(
    "continuity_reconcile",
    {
      __access_token: "test-token",
      client_id: "viralbrain",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      project_key: "persistent-memory",
      event_kind: "post_compact",
      request_id: "55555555-5555-4555-8555-555555555555",
      claimed_pm_version: 875,
      hook_event: "PostCompact",
    },
    mockFetch,
  );
  const reconParsed = JSON.parse(recon.content[0].text);
  const hookBytes = new TextEncoder().encode(
    reconParsed.hookSpecificOutput.additionalContext,
  ).length;
  assert(hookBytes <= 2400, `Expected hook output <= 2400B, got ${hookBytes}`);
  assert(!reconParsed.hookSpecificOutput.additionalContext.includes("\uFFFD"));
  assertStrict.equal(clampUtf8Bytes("hello", 2400), "hello");
});
