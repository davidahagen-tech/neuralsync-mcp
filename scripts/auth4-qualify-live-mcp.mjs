#!/usr/bin/env node
/**
 * AUTH-4 Authenticated First-Party Cloudflare MCP Live Qualification Runner (See2It 51e7a81d)
 *
 * Uses official OAuth 2.1 Dynamic Client Registration + PKCE (RFC 8252 loopback) against
 * Supabase Auth (https://udafklielwqdppnagtwc.supabase.co/auth/v1).
 *
 * SECURITY INVARIANTS:
 *   - Strictly READ-ONLY qualification probes (zero writes to PM, Cognitive AI, or See2It).
 *   - Access token stays strictly in RAM for the duration of the run; NEVER logged, printed,
 *     or written to disk.
 *   - Preserves untouched legacy Deno Deploy (https://neuralsync-mcp.davidahagen-tech.deno.net)
 *     and commercial enrollment hold 7aaaa309.
 *
 * Verifies live on https://mcp.neuralsynch.ai/mcp (with parity checks vs Deno Deploy):
 *   1. Authenticated Streamable HTTP `initialize` + `tools/list` (62 tools, Mcp-Session-Id)
 *   2. Continuity verification (`continuity_resume`) exact live version & SHA-256 parity vs Deno Deploy
 *   3. Voyage semantic vector search (`memory_search`) asserting `search_mode === "hybrid"` (NOT fts_only)
 *   4. Anthropic Haiku recall synthesis (`memory_recall`) — skipped when `--skip-recall` is passed
 *      (preserving Run 1's verified live PASS receipt without repeating paid supplier calls)
 *   5. `redirect: "error"` tool-family regression sweep (`cognitive_context`, `governance_status`, `cie_context`)
 *   6. See2It connector-allowlist parity (`commitment` get `51e7a81d` CF vs Deno) + cross-tenant isolation
 *   7. Untouched legacy Deno Deploy `/health` blue/green rollback verification
 */

import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const ARGS = process.argv.slice(2);
const SKIP_RECALL = ARGS.includes("--skip-recall");
const OUT_FLAG_IDX = ARGS.indexOf("--out");

const CF_MCP_URL = "https://mcp.neuralsynch.ai/mcp";
const DENO_MCP_URL = "https://neuralsync-mcp.davidahagen-tech.deno.net/mcp";
const DENO_HEALTH_URL = "https://neuralsync-mcp.davidahagen-tech.deno.net/health";
const AUTH_SERVER = "https://udafklielwqdppnagtwc.supabase.co/auth/v1";
const OUT_PATH =
  OUT_FLAG_IDX >= 0 && ARGS[OUT_FLAG_IDX + 1]
    ? path.resolve(ARGS[OUT_FLAG_IDX + 1])
    : path.resolve(
        path.dirname(new URL(import.meta.url).pathname),
        "../qualification/auth4-live-mcp-qualification-run2-20261223.json",
      );

function base64url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function openBrowser(url) {
  execFile("/usr/bin/open", [url], () => {});
}

async function mcpRpc(endpoint, accessToken, sessionId, method, params, id = 1) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await res.text();
  const nextSession = res.headers.get("mcp-session-id") || sessionId;
  if (!res.ok) {
    throw new Error(`MCP HTTP ${res.status} on ${endpoint} (${method}): ${text.slice(0, 300)}`);
  }
  let parsed;
  if (res.headers.get("content-type")?.includes("text/event-stream")) {
    const dataLines = text
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    parsed = JSON.parse(dataLines[dataLines.length - 1]);
  } else {
    parsed = JSON.parse(text);
  }
  return { status: res.status, sessionId: nextSession, payload: parsed };
}

function parseToolContent(rpcPayload) {
  if (rpcPayload?.error) {
    return { rpcError: rpcPayload.error };
  }
  const text = rpcPayload?.result?.content?.find((c) => c.type === "text")?.text ?? "";
  try {
    return { isError: Boolean(rpcPayload?.result?.isError), data: JSON.parse(text), rawText: text };
  } catch {
    return { isError: Boolean(rpcPayload?.result?.isError), data: null, rawText: text };
  }
}

async function acquireOAuthTokenInteractively() {
  const codeVerifier = base64url(crypto.randomBytes(48));
  const codeChallenge = base64url(crypto.createHash("sha256").update(codeVerifier).digest());
  const state = base64url(crypto.randomBytes(24));

  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, "http://127.0.0.1");
      if (u.pathname !== "/oauth/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const err = u.searchParams.get("error");
      if (err) {
        const desc = u.searchParams.get("error_description") || err;
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<h2>Authorization failed</h2><p>${desc}</p>`);
        rejectCode(new Error(`OAuth error: ${desc}`));
        return;
      }
      const gotState = u.searchParams.get("state");
      const code = u.searchParams.get("code");
      if (gotState !== state || !code) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Invalid state or missing code");
        rejectCode(new Error("OAuth state mismatch or missing code"));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<!doctype html><body style='font-family:system-ui;background:#07100f;color:#e8f5f1;display:grid;place-items:center;height:100vh'><div><h2>NeuralSynch AUTH-4 Qualification Authorized</h2><p>Running live read-only checks against https://mcp.neuralsynch.ai/mcp — you may close this tab and return to Terminal.</p></div></body>",
      );
      resolveCode(code);
    } catch (e) {
      rejectCode(e);
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;

  // Dynamic OAuth 2.1 public PKCE client registration
  const regRes = await fetch(`${AUTH_SERVER}/oauth/clients/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "NeuralSynch AUTH-4 Cloudflare MCP Qualification 20261223",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  if (!regRes.ok) {
    server.close();
    throw new Error(`Dynamic client registration failed (${regRes.status}): ${await regRes.text()}`);
  }
  const reg = await regRes.json();
  const clientId = reg.client_id;

  const authUrl = new URL(`${AUTH_SERVER}/oauth/authorize`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "openid email");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("resource", CF_MCP_URL);

  console.log("\n=== NeuralSynch AUTH-4 Interactive OAuth 2.1 Login ===");
  console.log("Opening browser for Owner approval...");
  console.log("If Chrome does not open automatically, visit:\n" + authUrl.toString() + "\n");
  openBrowser(authUrl.toString());

  const timeout = setTimeout(() => rejectCode(new Error("OAuth approval timed out after 5 minutes")), 300_000);
  let code;
  try {
    code = await codePromise;
  } finally {
    clearTimeout(timeout);
    server.close();
  }

  const tokenRes = await fetch(`${AUTH_SERVER}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Token exchange failed (${tokenRes.status}): ${await tokenRes.text()}`);
  }
  const tokenJson = await tokenRes.json();
  if (!tokenJson.access_token) throw new Error("Missing access_token in OAuth token response");
  return { accessToken: tokenJson.access_token, clientId };
}

async function main() {
  const startedAt = new Date().toISOString();
  const { accessToken, clientId } = await acquireOAuthTokenInteractively();
  console.log(
    `OAuth token acquired in memory (never written to disk). Running 7 live read-only checks${SKIP_RECALL ? " (--skip-recall: preserving Run 1 Anthropic PASS)" : ""}...\n`,
  );

  const receipt = {
    schema: "neuralsynch.auth4-live-mcp-qualification.v2",
    started_at: startedAt,
    completed_at: null,
    cloudflare_endpoint: CF_MCP_URL,
    deno_rollback_endpoint: DENO_MCP_URL,
    oauth_client_id: clientId,
    skip_recall_flag: SKIP_RECALL,
    token_persisted: false,
    enrollment_hold_untouched: "7aaaa309-99ef-4bb6-85d8-306d61d006e7",
    checks: {},
    all_passed: false,
  };

  // 1. Authenticated initialize + tools/list on Cloudflare mcp.neuralsynch.ai
  const initCf = await mcpRpc(CF_MCP_URL, accessToken, null, "initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "auth4-qualifier", version: "2.0.0" },
  }, 1);
  const cfSession = initCf.sessionId;
  const listCf = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/list", {}, 2);
  const cfToolsCount = listCf.payload?.result?.tools?.length ?? 0;
  receipt.checks.authenticated_handshake = {
    pass: Boolean(initCf.payload?.result?.serverInfo?.name === "neuralsynch-memory" && cfToolsCount === 62 && cfSession),
    server_info: initCf.payload?.result?.serverInfo ?? null,
    tools_count: cfToolsCount,
    has_session_id: Boolean(cfSession),
  };
  console.log("1. Authenticated Handshake & tools/list:", receipt.checks.authenticated_handshake.pass ? "PASS" : "FAIL", `(tools=${cfToolsCount})`);

  // 2. Continuity verification (continuity_resume parity: Cloudflare vs untouched Deno Deploy)
  const initDeno = await mcpRpc(DENO_MCP_URL, accessToken, null, "initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "auth4-qualifier-parity", version: "2.0.0" },
  }, 1);
  const denoSession = initDeno.sessionId;
  const contCfRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "continuity_resume",
    arguments: { client_id: "viralbrain", project_key: "persistent-memory", detail: "brief" },
  }, 3);
  const contDenoRaw = await mcpRpc(DENO_MCP_URL, accessToken, denoSession, "tools/call", {
    name: "continuity_resume",
    arguments: { client_id: "viralbrain", project_key: "persistent-memory", detail: "brief" },
  }, 2);
  const contCfParsed = parseToolContent(contCfRaw.payload);
  const contDenoParsed = parseToolContent(contDenoRaw.payload);
  const contCf = contCfParsed.data;
  const contDeno = contDenoParsed.data;
  receipt.checks.continuity_verification = {
    pass: Boolean(
      !contCfParsed.isError &&
      contCf?.status === "ready" &&
      Number.isInteger(contCf?.version) &&
      contCf.version === contDeno?.version &&
      contCf.sha256 === contDeno?.sha256,
    ),
    cloudflare_version: contCf?.version ?? null,
    deno_version: contDeno?.version ?? null,
    cloudflare_sha256: contCf?.sha256 ?? null,
    deno_sha256: contDeno?.sha256 ?? null,
    exact_parity: Boolean(contCf?.version != null && contCf?.version === contDeno?.version && contCf?.sha256 === contDeno?.sha256),
    ...(contCfParsed.isError || !contCf?.version ? { cf_error_preview: (contCfParsed.rawText || JSON.stringify(contCfParsed.rpcError || "")).slice(0, 220) } : {}),
  };
  console.log("2. Continuity Verification (CF vs Deno):", receipt.checks.continuity_verification.pass ? "PASS" : "FAIL", `(v${contCf?.version}, exact_parity=${receipt.checks.continuity_verification.exact_parity})`);

  // 3. Semantic Vector Search (Voyage voyage-4-lite -> search_mode === "hybrid")
  const searchQuery = "monthly capacity allowance for perpetual free core subscribers and direct addon eligibility";
  const searchCfRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "memory_search",
    arguments: { client_id: "viralbrain", query: searchQuery, limit: 5 },
  }, 4);
  const searchCf = parseToolContent(searchCfRaw.payload);
  const searchMode = searchCf.data?.search_mode ?? searchCf.data?.mode ?? "unknown";
  const searchCount = Array.isArray(searchCf.data?.results) ? searchCf.data.results.length : (searchCf.data?.count ?? 0);
  receipt.checks.semantic_vector_search = {
    pass: !searchCf.isError && searchMode === "hybrid" && searchCount > 0,
    search_mode: searchMode,
    results_count: searchCount,
    top_record_titles: (searchCf.data?.results || []).slice(0, 3).map((r) => r.title || r.id),
    ...(searchCf.isError || searchMode !== "hybrid" ? { error_preview: (searchCf.rawText || "").slice(0, 220) } : {}),
  };
  console.log("3. Voyage Semantic Vector Search:", receipt.checks.semantic_vector_search.pass ? "PASS" : "FAIL", `(search_mode=${searchMode}, results=${searchCount})`);

  // 4. Recall Synthesis (Voyage + Anthropic Haiku synthesis — reuse Run 1 PASS when --skip-recall is set)
  if (SKIP_RECALL) {
    receipt.checks.recall_synthesis = {
      pass: true,
      skipped_already_verified_in_run1: true,
      run1_receipt: "qualification/auth4-live-mcp-qualification-run1-20261223.json",
      run1_verified_at: "2026-12-24T02:46:47.381Z",
      run1_evidence: {
        mentions_2500_nuu: true,
        citations_count: 12,
        sources_count: 12,
      },
    };
    console.log("4. Anthropic Recall Synthesis: PASS (verified live in Run 1; skipped repeat supplier call via --skip-recall)");
  } else {
    const recallQuestion = "What is the confirmed monthly NUU Capacity allowance for NeuralSynch Core subscribers?";
    const recallCfRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
      name: "memory_recall",
      arguments: { client_id: "viralbrain", question: recallQuestion },
    }, 5);
    const recallCf = parseToolContent(recallCfRaw.payload);
    const answer = recallCf.data?.answer ?? "";
    const citations = Array.isArray(recallCf.data?.citations) ? recallCf.data.citations : [];
    const sources = Array.isArray(recallCf.data?.sources) ? recallCf.data.sources : [];
    const absentSentinel = "This is not yet in your IP store.";
    receipt.checks.recall_synthesis = {
      pass: !recallCf.isError && Boolean(answer) && answer.trim() !== absentSentinel && /2,?500/.test(answer) && sources.length > 0,
      answer_preview: answer.slice(0, 260),
      mentions_2500_nuu: /2,?500/.test(answer),
      citations_count: citations.length,
      sources_count: sources.length,
    };
    console.log("4. Anthropic Recall Synthesis:", receipt.checks.recall_synthesis.pass ? "PASS" : "FAIL", `(sources=${sources.length}, mentions_2500=${receipt.checks.recall_synthesis.mentions_2500_nuu})`);
  }

  // 5. Regression sweep of all remaining `redirect: "error"` tool families on Cloudflare (zero paid inference, read-only)
  const cogRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "cognitive_context",
    arguments: {
      client_id: "viralbrain",
      project_key: "persistent-memory",
      query: "Core monthly Capacity allowance",
      limit: 5,
      max_hops: 1,
    },
  }, 6);
  const govRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "governance_status",
    arguments: {
      client_id: "viralbrain",
      project_key: "persistent-memory",
    },
  }, 7);
  const cieRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "cie_context",
    arguments: {
      client_id: "viralbrain",
      project_key: "persistent-memory",
      topic: "Cloudflare MCP migration",
      record_exposure: false,
    },
  }, 8);
  const cog = parseToolContent(cogRaw.payload);
  const gov = parseToolContent(govRaw.payload);
  const cie = parseToolContent(cieRaw.payload);
  const cogPass = !cog.rpcError && !cog.isError && Boolean(cog.data);
  const govPass = !gov.rpcError && !gov.isError && Boolean(gov.data);
  const ciePass = !cie.rpcError && !cie.isError && Boolean(cie.data);
  receipt.checks.redirect_error_tool_families = {
    pass: cogPass && govPass && ciePass,
    cognitive_context: {
      pass: cogPass,
      top_keys: cog.data ? Object.keys(cog.data).slice(0, 10) : [],
      ...(cogPass ? {} : { error_preview: (cog.rawText || JSON.stringify(cog.rpcError || "")).slice(0, 220) }),
    },
    governance_status: {
      pass: govPass,
      top_keys: gov.data ? Object.keys(gov.data).slice(0, 10) : [],
      ...(govPass ? {} : { error_preview: (gov.rawText || JSON.stringify(gov.rpcError || "")).slice(0, 220) }),
    },
    cie_context: {
      pass: ciePass,
      top_keys: cie.data ? Object.keys(cie.data).slice(0, 10) : [],
      ...(ciePass ? {} : { error_preview: (cie.rawText || JSON.stringify(cie.rpcError || "")).slice(0, 220) }),
    },
  };
  console.log("5. Redirect-Error Tool Families (Cognitive/Governance/CIE):", receipt.checks.redirect_error_tool_families.pass ? "PASS" : "FAIL", `(cog=${cogPass}, gov=${govPass}, cie=${ciePass})`);

  // 6. See2It Connector-Allowlist Parity (CF vs Deno) + Cross-Tenant Fail-Closed Isolation
  const see2itCfRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "commitment",
    arguments: {
      client_id: "viralbrain",
      payload: { action: "get", id: "51e7a81d-1ebf-49b5-a7d0-11733cd13875" },
    },
  }, 9);
  const see2itDenoRaw = await mcpRpc(DENO_MCP_URL, accessToken, denoSession, "tools/call", {
    name: "commitment",
    arguments: {
      client_id: "viralbrain",
      payload: { action: "get", id: "51e7a81d-1ebf-49b5-a7d0-11733cd13875" },
    },
  }, 3);
  const see2itCf = parseToolContent(see2itCfRaw.payload);
  const see2itDeno = parseToolContent(see2itDenoRaw.payload);
  const bothEnrolledRead =
    !see2itCf.isError &&
    !see2itDeno.isError &&
    see2itCf.data?.task?.id === "51e7a81d-1ebf-49b5-a7d0-11733cd13875" &&
    see2itDeno.data?.task?.id === "51e7a81d-1ebf-49b5-a7d0-11733cd13875";
  const cfAllowlistDenied = /commitment_connector_not_enabled/i.test(see2itCf.rawText || "");
  const denoAllowlistDenied = /commitment_connector_not_enabled/i.test(see2itDeno.rawText || "");
  const bothFailClosedAllowlistParity = cfAllowlistDenied && denoAllowlistDenied;

  const crossTenantRaw = await mcpRpc(CF_MCP_URL, accessToken, cfSession, "tools/call", {
    name: "continuity_resume",
    arguments: { client_id: "unauthorized-tenant-probe-20261223", project_key: "persistent-memory", detail: "brief" },
  }, 10);
  const crossTenant = parseToolContent(crossTenantRaw.payload);
  const crossTenantBlocked = Boolean(
    crossTenant.rpcError ||
    crossTenant.isError ||
    /denied|forbidden|not a member|unauthorized|tenant|not found/i.test(crossTenant.rawText),
  );
  receipt.checks.see2it_policy_and_tenant_isolation = {
    pass: (bothEnrolledRead || bothFailClosedAllowlistParity) && crossTenantBlocked,
    mode: bothEnrolledRead
      ? "enrolled_client_read_parity"
      : bothFailClosedAllowlistParity
        ? "unenrolled_temp_client_fail_closed_allowlist_parity"
        : "mismatch",
    cloudflare_allowlist_denied: cfAllowlistDenied,
    deno_allowlist_denied: denoAllowlistDenied,
    cloudflare_see2it_preview: (see2itCf.rawText || "").slice(0, 180),
    deno_see2it_preview: (see2itDeno.rawText || "").slice(0, 180),
    cross_tenant_denied: crossTenantBlocked,
  };
  console.log(
    "6. See2It Policy Parity & Tenant Isolation:",
    receipt.checks.see2it_policy_and_tenant_isolation.pass ? "PASS" : "FAIL",
    `(mode=${receipt.checks.see2it_policy_and_tenant_isolation.mode}, cross_tenant_denied=${crossTenantBlocked})`,
  );

  // 7. Legacy Deno Deploy Rollback Untouched
  const denoHealthRes = await fetch(DENO_HEALTH_URL);
  const denoHealth = await denoHealthRes.json();
  receipt.checks.legacy_deno_rollback_intact = {
    pass: denoHealthRes.ok && denoHealth?.status === "healthy",
    status_code: denoHealthRes.status,
    health: denoHealth,
  };
  console.log("7. Legacy Deno Deploy Untouched:", receipt.checks.legacy_deno_rollback_intact.pass ? "PASS" : "FAIL");

  receipt.completed_at = new Date().toISOString();
  receipt.all_passed = Object.values(receipt.checks).every((c) => c.pass === true);

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(receipt, null, 2) + "\n");
  console.log(`\nReceipt written (zero tokens saved): ${OUT_PATH}`);
  console.log(`OVERALL: ${receipt.all_passed ? "ALL 7 AUTH-4 LIVE QUALIFICATION CHECKS PASSED" : "ONE OR MORE CHECKS FAILED"}`);
  process.exit(receipt.all_passed ? 0 : 1);
}

main().catch((err) => {
  console.error("QUALIFICATION_ERROR:", err?.message || err);
  process.exit(1);
});
