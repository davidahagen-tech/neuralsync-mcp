// Pact-Style Machine-Checked SQL <-> MCP Contract Parity Gate (Closes I-6 / Test 35)
// Prevents PGRST202 signature drift between deployed PostgreSQL RPCs and MCP tool callers.

import assertStrict from "node:assert/strict";
import { GOVERNANCE_RPC_CONTRACTS } from "../governance-tools.ts";

function extractSqlFunctionParams(sql: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const fnRe = /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.([a-z0-9_]+)\s*\(([\s\S]*?)\)\s*RETURNS/gi;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(sql)) !== null) {
    const fnName = m[1];
    const rawArgs = m[2];
    const params: string[] = [];
    for (const line of rawArgs.split(",")) {
      const cleaned = line.replace(/--.*$/gm, "").trim();
      if (!cleaned) continue;
      const tok = cleaned.split(/\s+/)[0];
      if (tok && tok.startsWith("p_")) {
        params.push(tok);
      }
    }
    out[fnName] = params;
  }
  return out;
}

Deno.test("I-6 Contract Gate: every Governance MCP RPC parameter list matches SQL DDL 1-for-1", async () => {
  const sqlPath = new URL(
    "../sql/20261220020000_intelligent_governance_v1.sql",
    import.meta.url,
  );
  const sql = await Deno.readTextFile(sqlPath);
  const sqlParams = extractSqlFunctionParams(sql);

  for (const [fnName, expectedParams] of Object.entries(GOVERNANCE_RPC_CONTRACTS)) {
    assertStrict.ok(
      fnName in sqlParams,
      `Missing SQL definition for contracted RPC: ${fnName}`,
    );
    assertStrict.deepEqual(
      sqlParams[fnName],
      [...expectedParams],
      `Parameter drift detected on ${fnName} (PGRST202 risk)!`,
    );
  }

  const rollbackSql = await Deno.readTextFile(
    new URL("../sql/20261220020000_intelligent_governance_v1_rollback.sql", import.meta.url),
  );
  for (const fnName of Object.keys(GOVERNANCE_RPC_CONTRACTS)) {
    assertStrict.ok(
      rollbackSql.includes(`DROP FUNCTION IF EXISTS public.${fnName}`),
      `Rollback missing DROP FUNCTION for ${fnName}`,
    );
  }
  for (const tbl of ["ns_governance_readings", "ns_governance_interventions", "ns_governance_bindings"]) {
    assertStrict.ok(
      rollbackSql.includes(`DROP TABLE IF EXISTS public.${tbl}`),
      `Rollback missing DROP TABLE for ${tbl}`,
    );
  }
});

Deno.test("I-6 Negative Drift Guard: detects PGRST202 signature mismatch (reproducing ns_continuity_items_v2 class)", () => {
  const driftedSql = `
    CREATE OR REPLACE FUNCTION public.ns_continuity_items_v2(
      p_client_id text,
      p_project_key text,
      p_field text,
      p_after integer
    ) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
  `;
  const parsed = extractSqlFunctionParams(driftedSql);
  const brokenCaller = ["p_client_id", "p_project_key", "p_expected_version", "p_after"];
  assertStrict.notDeepEqual(parsed["ns_continuity_items_v2"], brokenCaller);
});
