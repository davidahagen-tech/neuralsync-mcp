# NeuralSynch MCP Hosting Migration & 1M-Subscriber Scale Evaluation (See2It `51e7a81d`)

**Prepared:** 2026-12-22 · **Branch:** `antigravity/cloudflare-mcp-migration-51e7a81d` (from `release/owner-production` `63499a24`)  
**Status:** Dual-runtime Cloudflare Workers candidate verified locally; **no production deploy, DNS change, or spend executed** (awaiting Owner release authorization).

---

## 1. Sunset Timeline & Scope
- **Deno Deploy hosting shutdown:** April 2027 (6 months after Oct 9, 2026 Cloudflare acquisition announcement).
- **Official Deno runtime maintenance end:** October 2027.
- **Target NeuralSynch cutover:** **January 2027** (3-month safety margin ahead of April 2027 sunset).
- **Affected Deno Deploy apps:** Production `neuralsync-mcp.davidahagen-tech.deno.net` (and any isolated qualification Deno Deploy previews).
- **Supabase Edge Functions (`udafklielwqdppnagtwc`):** Separate hosting layer; **retain on Supabase Edge Functions** and monitor dependency compatibility rather than rebuilding prematurely.

---

## 2. Hosting Destination Evaluation

| Option | Assessment | Recommendation |
|---|---|---|
| **Cloudflare Workers** (`workerd`, `nodejs_compat`) | Native Web-Standard `fetch(request, env, ctx)`, zero-cold-start V8 isolates, custom first-party domain (`mcp.neuralsynch.ai`) with automatic TLS, global edge routing, direct upgrade path from Deno Deploy. Minified bundle verified at **3.46 MB uncompressed / 2.33 MB gzipped** (under both 3 MB Free and 10 MB Paid limits). | **Recommended** for MCP edge transport |
| **Supabase Remote MCP / Edge Functions Consolidation** | Adds cold-start latency and couples stateless MCP OAuth/JSON-RPC edge transport with internal Supabase Edge Function worker quotas; does not eliminate custom-domain TLS / edge routing requirements. | Keep Supabase for canonical Edge Functions + PostgreSQL/pgvector; do not consolidate MCP transport into Supabase Edge Functions |
| **Portable Alternative (Node/Bun container on Fly.io / Cloud Run)** | Preserved as fallback because `runtime-env.ts` + standard Web `Request`/`Response` runs unchanged in Node.js v24 (verified directly in smoke tests with `globalThis.Deno === undefined`). | Retained portability fallback |

---

## 3. Verified Implementation & Evidence (`antigravity/cloudflare-mcp-migration-51e7a81d`)
- **Zero-conflict dual-runtime bridge (`runtime-env.ts` + `main.ts`):**
  - Static audit across all 42 runtime `.ts` files confirms the **only** Deno-specific API used is `Deno.env.get(...)` (zero `Deno.serve`, `Deno.readFile`, `Deno.open`, or `Deno.Command` calls).
  - `runtime-env.ts` installs a read-only, `AsyncLocalStorage`-backed `globalThis.Deno.env.get` facade **only** when `globalThis.Deno` is absent (Cloudflare Workers / Node.js), while leaving native Deno Deploy 100% untouched.
  - `main.ts` wraps `server.handleHTTP(request)` inside `runWithRuntimeEnv(env, ...)`.
- **Verified checks (2026-12-22):**
  - `deno test --allow-env --allow-read --no-check tests/cloudflare_worker_runtime_test.ts`: **3/3 PASS** (41 ms).
  - Full Deno regression suite: **191 PASS** (zero regressions vs baseline).
  - `esbuild --bundle --format=esm --platform=browser --target=es2022 --external:node:async_hooks --minify`: **3,626,127 B (3.46 MB)** minified, **2,438,102 B (2.33 MB)** gzipped.
  - Pure Node.js v24 execution (`globalThis.Deno === undefined`): verified `/health` (200), `/` discovery (**62 tools**), `/.well-known/oauth-protected-resource` (`https://mcp.neuralsynch.ai/mcp`), fail-closed `401` with `WWW-Authenticate`, and concurrent `Promise.all` multi-env isolation (`udafklielwqdppnagtwc` vs `ygonogordutcyjzftajk`).

---

## 4. Provider-Neutral First-Party Endpoint (`https://mcp.neuralsynch.ai`) & Zero-Downtime Cutover Plan
1. **Stage 1 — Staging Qualification (Owner-authorized):**
   - Provision Cloudflare Worker `neuralsync-mcp-staging` (`wrangler deploy --env staging`) bound to `ygonogordutcyjzftajk` via `wrangler secret put`.
   - Bind custom domain `staging-mcp.neuralsynch.ai`, verify OAuth login/consent/refresh, continuity, custody, Taskmaster, and Companion views across Antigravity, Codex, Claude Desktop, and ChatGPT.
2. **Stage 2 — Parallel Production Launch (Blue/Green — Zero Existing Connector Breakage):**
   - Deploy production Worker `neuralsync-mcp` (`wrangler deploy`), bind `mcp.neuralsynch.ai` (`custom_domain = true`), and register `https://mcp.neuralsynch.ai/mcp` as an additional OAuth resource/redirect in Supabase Auth while keeping `neuralsync-mcp.davidahagen-tech.deno.net` live.
   - Update new connector setups and Owner desktop hosts to `https://mcp.neuralsynch.ai/mcp` (provider-neutral: future hosting changes only switch DNS behind `mcp.neuralsynch.ai` with zero customer OAuth reconnects).
3. **Stage 3 — Sunset Deno Deploy (Prior to April 2027):**
   - Confirm zero active traffic on `neuralsync-mcp.davidahagen-tech.deno.net` (or install 308 redirect notice if supported during deprecation window), then retire Deno Deploy project.
4. **Instant Rollback:**
   - Because `release/owner-production` stays dual-runtime compatible and `neuralsync-mcp.davidahagen-tech.deno.net` remains live throughout Stage 2, rollback is an instant DNS/connector revert with zero data migration or ledger divergence.

---

## 5. Complementary 1M-Subscriber Commercial-Scale Evaluation (Dec 19 Addendum)
*Note: Scale and unit-cost projections below are qualification assumptions, not verified commercial commitments.*
- **Canonical Intelligence Bank (Retained Single Source of Truth):** Keep Supabase / PostgreSQL / `pgvector` as the sole authoritative store for Intelligence Bank, auth, RLS tenant isolation, continuity, custody, CIE, and Capacity ledgers. Never introduce duplicate ledgers or secondary truth stores.
- **Cloudflare Workers (Stateless MCP Edge):** Horizontal auto-scaling across global PoPs with near-zero cold start and predictable per-request cost (~$0.30/M requests on Workers Paid); optional optimization: move embedded `companion-view.ts` (2.6 MB) and `workflow-brand.ts` (709 KB) to Cloudflare Workers Static Assets / R2 to shrink Worker bundle below 150 KB compressed.
- **Future Complementary Cloudflare Primitives (Candidate-Only — Do NOT Build Before Commercial Scale Trigger):**
  - **Hyperdrive:** Candidate connection pooling when concurrent Postgres connections from Workers exceed direct PostgREST/Supavisor headroom.
  - **Queues:** Candidate asynchronous fan-out for non-blocking intake/embedding/telemetry pipelines if Edge Function concurrency saturates.
  - **R2:** Candidate zero-egress object storage tier for large customer media/exports while preserving Supabase custody catalog metadata & SHA-256 verification.
  - **KV:** Strictly non-authoritative edge cache only (e.g., static discovery/metadata); never authoritative tenant permissions or Capacity balances.
  - **Durable Objects:** Candidate only if future real-time collaborative AIOE rooms require stateful WebSocket coordination (deferred under Track 2).

## 6. Owner Release Gates Required Before Production Cutover
- [ ] Owner authorization for Cloudflare account/Workers Paid plan & `wrangler secret put` provisioning.
- [ ] Owner authorization for DNS CNAME/Custom Domain `mcp.neuralsynch.ai` & `staging-mcp.neuralsynch.ai`.
- [ ] Isolated staging E2E OAuth & MCP Apps acceptance on `staging-mcp.neuralsynch.ai`.
- [ ] Owner acceptance of `51e7a81d` before retiring Deno Deploy.
