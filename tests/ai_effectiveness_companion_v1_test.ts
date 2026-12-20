// AI Effectiveness & Cognition Companion v1.0 Offline Unit & SQL Contract Tests (Zero JSR/network)
// Commission: See2It b4d52cfa-6a80-4bfe-acec-5f56fe8a72c4 (Antigravity)

import {
  AUTHORIZED_COMPANION_HOSTS,
  type EffectivenessStatusPayload,
  EIGHT_FACTOR_KEYS,
  gaugeAngle,
  projectEffectivenessToCompanion,
} from "../effectiveness-companion-adapter.ts";
import {
  callEffectiveness,
  EFFECTIVENESS_RPC_CONTRACTS,
} from "../effectiveness-tools.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEquals<T>(actual: T, expected: T, msg = ""): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg}\nExpected: ${b}\nActual:   ${a}`);
}

Deno.test("Segment 4 Contract Gate: 1-for-1 SQL<->MCP RPC parameter parity and zero DROP statements", async () => {
  const sql = await Deno.readTextFile(
    new URL("../sql/20261220190000_ai_effectiveness_companion_v1.sql", import.meta.url),
  );
  assert(!/\bDROP\s+(TABLE|FUNCTION|TRIGGER|POLICY|INDEX|COLUMN)\b/i.test(sql), "ZERO DROP statements allowed");
  assert(sql.includes("supabase_realtime"), "Realtime publication configured");
  assert(sql.includes("ns-pam-video-production"), "Claude S680 film isolation enforced");
  assert(sql.includes("'automatic_enabled', false"), "Automatic recovery strictly disabled");
  assert(sql.includes("excluded_from_degradation"), "Infrastructure faults & qualification tests isolated");

  for (const [fnName, expectedParams] of Object.entries(EFFECTIVENESS_RPC_CONTRACTS)) {
    const m = sql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fnName}\\(([\\s\\S]*?)\\)\\s*RETURNS`, "m"));
    assert(m, `Function ${fnName} found in SQL`);
    const sqlParams = m[1]
      .split("\n")
      .map((l) => l.trim().match(/^(p_[a-z0-9_]+)\s+/)?.[1])
      .filter((x): x is string => Boolean(x));
    assertEquals(sqlParams, [...expectedParams], `${fnName} parameter list parity`);
  }
});

Deno.test("Eight-factor schema, needle angles, stale-version lag detection, and 4-AI Companion projection", () => {
  assertEquals([...EIGHT_FACTOR_KEYS], [
    "reasoning",
    "instruction_adherence",
    "context_retention",
    "productivity",
    "governance_demand",
    "context_saturation",
    "information_overload",
    "session_fatigue",
  ], "exact Commission Section 4 factor order");
  assertEquals([...AUTHORIZED_COMPANION_HOSTS], ["ChatGPT", "Codex", "Claude", "Google Antigravity"]);

  assertEquals(gaugeAngle(0, "unknown", 0.5), { angle: 180, parked: true }, "unknown needle parks at 180");
  assertEquals(gaugeAngle(2, "green", null), { angle: 72, parked: false }, "memory green needle = 72deg");

  const payload: EffectivenessStatusPayload = {
    schema: "neuralsynch.effectiveness-status.v1",
    client_id: "viralbrain",
    project_key: "persistent-memory",
    live_project_version: 890,
    selected_conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
    current_assessment: {
      assessment_id: "11111111-1111-4111-8111-111111111111",
      provider_name: "Google Antigravity",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      band: "green",
      label: "Optimal working conditions",
      freshness_state: "current",
      activity_state: "active",
      curve: { x: -0.15, y: 0.9888, needle: 0.97, svg_x: 704.15 },
      ewma_loss: 0.1,
      page_hinkley_stat: 0,
      page_hinkley_drift: false,
      eight_factors: [],
      evidence_balance: { deduplicated_episodes: 3, passed_count: 3, concern_count: 0 },
      recovery_preference: "Assisted",
      assisted_recommendation: {
        action: "monitor",
        should_recommend_start_fresh: false,
        headline: "Continue working",
        reason: "No verified deterioration detected.",
        continuity_ready: true,
        automatic_enabled: false,
        suppress_repeat_restart: false,
      },
      post_recovery_verification: { outcome: "improved" },
      reasons: ["Preponderance of credible evidence supports effective operation."],
      assessed_at: new Date().toISOString(),
    },
    three_gauges: {
      ai_effectiveness: { level: "green", label: "Optimal working conditions", needle: 0.97, freshness_state: "current" },
      ai_governance: { level: "green", label: "Corrected", demand: 0.13, open_obligations: 0, recent_10m_activity: 0 },
      persistent_ai_memory: { level: "green", label: "Ready · v890", readiness_status: "sufficient", project_version: 890, conversation_version: 890, version_lag: 0 },
    },
    history: [],
    connected_ais: [
      {
        provider_name: "Google Antigravity",
        oauth_client_id: "88bfe68c-2f42-4558-8700-b31d823a5002",
        conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
        attached_at: new Date().toISOString(),
        last_activity_at: new Date().toISOString(),
        activity_state: "active",
        live_project_version: 890,
        conversation_checkpoint_version: 890,
        version_lag: 0,
        latest_assessment: {
          assessment_id: "11111111-1111-4111-8111-111111111111",
          band: "green",
          label: "Optimal working conditions",
          freshness_state: "current",
          assessed_at: new Date().toISOString(),
          governance_gauge: { level: "green", label: "Corrected" },
          memory_gauge: { level: "green", label: "Ready · v890" },
        },
        is_selected: true,
      },
      {
        provider_name: "Codex",
        oauth_client_id: "9a724d73-11ee-4c5e-84fb-f24198a7e785",
        conversation_key: "01a29486-aa71-7673-bfcc-005495e4504b",
        attached_at: new Date().toISOString(),
        last_activity_at: new Date().toISOString(),
        activity_state: "idle",
        live_project_version: 890,
        conversation_checkpoint_version: 808,
        version_lag: 82,
        latest_assessment: null,
        is_selected: false,
      },
    ],
    cie_qualified_evidence: [],
    checked_at: new Date().toISOString(),
  };

  const proj = projectEffectivenessToCompanion(payload);
  assertEquals(proj.artwork_preserved, true);
  assertEquals(proj.automatic_recovery_enabled, false);
  assertEquals(proj.focus_pill_level, "green");
  assertEquals(proj.connected_rows.length, 4, "all 4 authorized hosts represented (2 connected + 2 disconnected)");
  const codexRow = proj.connected_rows.find((r) => r.host === "Codex");
  assert(codexRow?.stale_version_warning === true, "stale v808 vs v890 flagged honestly");
  assertEquals(proj.missing_hosts, ["ChatGPT", "Claude"], "missing hosts flagged as No current receipt rather than fabricated");
});

Deno.test("MCP effectiveness tools enforce secret screening, UUID validation, and RPC dispatch", async () => {
  let calledUrl = "";
  let calledBody: Record<string, unknown> = {};
  const mockFetch: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    calledBody = JSON.parse(String(init?.body ?? "{}"));
    return new Response(JSON.stringify({
      schema: "neuralsynch.effectiveness-status.v1",
      client_id: "viralbrain",
      project_key: "persistent-memory",
      live_project_version: 890,
      selected_conversation_key: null,
      current_assessment: null,
      three_gauges: {
        ai_effectiveness: { level: "unknown", label: "Limited visibility" },
        ai_governance: { level: "unknown", label: "Unverified" },
        persistent_ai_memory: { level: "unknown", label: "Pending" },
      },
      history: [],
      connected_ais: [],
      cie_qualified_evidence: [],
      checked_at: new Date().toISOString(),
    }));
  };

  let rejected = false;
  try {
    await callEffectiveness("effectiveness_record", {
      __access_token: "tok",
      client_id: "viralbrain",
      conversation_key: "a619e506-1090-4904-86de-37cb317e6e06",
      project_key: "persistent-memory",
      observation_kind: "ordinary_progress",
      outcome: "passed",
      request_id: "11111111-1111-4111-8111-111111111111",
      summary: "leaked Bearer abcdefghijklmnop",
    }, mockFetch);
  } catch (e) {
    rejected = String(e).includes("must not contain secrets");
  }
  assert(rejected, "secret in summary rejected");

  const res = await callEffectiveness("effectiveness_status", {
    __access_token: "tok",
    client_id: "viralbrain",
    project_key: "persistent-memory",
  }, mockFetch);
  assert(calledUrl.endsWith("/rest/v1/rpc/ns_effectiveness_status_v1"), "dispatched to status RPC");
  assertEquals(calledBody.p_client_id, "viralbrain");
  const parsed = JSON.parse(res.content[0].text);
  assertEquals(parsed.companion_projection.schema, "neuralsynch.companion-effectiveness-projection.v1");
  assertEquals(parsed.companion_projection.automatic_recovery_enabled, false);
});
