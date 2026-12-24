# AUTH-4 Controlled 4-Host Connector Cutover & Positive See2It Verification Plan (See2It `51e7a81d`)

**Date:** 2026-12-23 · **Account / Tenant:** Farsight Intelligence (`viralbrain`, Owner `c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc`)  
**First-Party Target Endpoint:** `https://mcp.neuralsynch.ai/mcp` (Cloudflare Worker `neuralsync-mcp`, Version ID `f1879bb4-b440-4a0e-ab2f-c79ddcc1e357`)  
**Preserved Blue/Green Rollback Endpoint:** `https://neuralsync-mcp.davidahagen-tech.deno.net/mcp` (untouched & `200 healthy`)  
**Commercial Enrollment Hold (`7aaaa309`):** **STRICTLY ACTIVE** (unchanged throughout cutover).

---

## 1. Combined Live Qualification Evidence (Run 1 + Run 2 — 100% PASS)

| Qualification Check | Run 1 (`run1-20261223.json`) | Run 2 (`run2-20261223.json`) | Combined Verdict |
|---|---|---|---|
| **1. Authenticated Handshake & `tools/list`** | PASS (`62` tools, `v1.4.2-pm1-isolated.1`, `Mcp-Session-Id`) | PASS (`62` tools, `Mcp-Session-Id`) | **PASS** |
| **2. Continuity Parity (`continuity_resume` CF vs Deno)** | Caught missing `fetch_redirect_error` flag (fixed & deployed in `f1879bb4`) | PASS — exact PM **v960** & SHA-256 `4bff3b9c...b8dc9c` parity | **PASS** |
| **3. Voyage Semantic Vector Search (`memory_search`)** | Fixed script field (`search_mode` vs `mode`) | PASS — `search_mode: "hybrid"`, `5` Core `2,500 NUU` matches | **PASS** |
| **4. Anthropic Haiku Recall Synthesis (`memory_recall`)** | **PASS LIVE** — grounded `2,500 NUU` answer, `12` sources, `12` citations | Reused Run 1 PASS via `--skip-recall` (zero duplicate spend) | **PASS** |
| **5. `redirect: "error"` Tool-Family Sweep** | — | PASS — `cognitive_context`, `governance_status`, `cie_context` all healthy | **PASS** |
| **6. See2It Security-Policy Parity & Tenant Isolation** | Cross-tenant denied (`true`); `ns_commitment.pilots` allowlist confirmed | PASS — identical `42501 commitment_connector_not_enabled` parity (CF === Deno) + cross-tenant denied (`true`) | **PASS** |
| **7. Untouched Legacy Deno Deploy Rollback** | PASS (`200 healthy`) | PASS (`200 healthy`) | **PASS** |

*Zero OAuth tokens persisted to disk in either run (`token_persisted: false`). Both receipts are committed in `qualification/`.*

---

## 2. Live Production OAuth Client & Database Binding Audit (Farsight Intelligence / `viralbrain`)

All four enrolled AI hosts use OAuth 2.1 Dynamic Client Registration (`registration_type = 'dynamic'`) against `https://udafklielwqdppnagtwc.supabase.co/auth/v1`. When a host connects to a **new** MCP resource URL (`https://mcp.neuralsynch.ai/mcp`), it may register a **new** `oauth_client_id` UUID (rather than reusing its Deno-era UUID). Live audit of `udafklielwqdppnagtwc` identified **all four production tables** that pin OAuth client IDs:

| Host / Surface | Current Enrolled `oauth_client_id` | Client Type / Redirect URI | Bound Production Tables | Cutover Blast Radius |
|---|---|---|---|---|
| **Codex** *(Wave 1)* | `70f51504-f575-4b54-a7a3-a1a94ba8ea6c` | `public` / `http://127.0.0.1:59271/callback/EHCvs4QG0n7W` | 1. `ns_commitment.pilots.connector_oauth_client_ids`<br>2. `ns_commitment.executor_routes` (`executor='Codex'`) | **Minimal (2 tables)** |
| **Google Antigravity** *(Wave 2)* | `88bfe68c-2f42-4558-8700-b31d823a5002` | `public` / `https://antigravity.google/oauth-callback` | 1. `ns_commitment.pilots.connector_oauth_client_ids`<br>2. `ns_commitment.executor_routes` (`executor='Antigravity'`) | **Minimal (2 tables)** |
| **Claude** *(Wave 3)* | `22bc6b96-cafc-4ab6-aeef-c9757f58f293` | `confidential` / `https://claude.ai/api/mcp/auth_callback` | 1. `ns_commitment.pilots.connector_oauth_client_ids`<br>2. `ns_commitment.executor_routes` (`executor='Claude'`)<br>3. `public.ns_subscriber_release.continuity_oauth_client_ids` | **Moderate (3 tables)** |
| **ChatGPT** *(Wave 4)* | `2d05bc1c-bd7a-4c6c-b142-787a49b2f48f` | `public` / `https://chatgpt.com/connector/oauth/DqeS8wDgfj51` | 1. `ns_commitment.pilots.connector_oauth_client_ids`<br>2. `ns_commitment.executor_routes` (`executor='ChatGPT'`)<br>3. `public.ns_subscriber_release.continuity_oauth_client_ids`<br>4. `public.ns_subscriber_release.external_oauth_client_ids`<br>5. `ns_companion.browser_client.source_oauth_client_id` | **Highest (5 tables + Chrome Companion bridge)** |
| **Chrome Companion Extension** *(Preserved)* | `05373621-27a2-4cb0-b3a5-f75010168410` | `public`, `manual` / `https://okgbjljfidaponnbmcmjlofahilpione.chromiumapp.org/oauth2` | 1. `public.ns_subscriber_release.continuity_oauth_client_ids`<br>2. `ns_companion.browser_client.oauth_client_id` | Untouched until Wave 4 `source_oauth_client_id` check |

### Critical Schema Invariant Discovered
- `ns_commitment.pilots.connector_oauth_client_ids` is an **array** — it supports **dual-homing** (both the preserved Deno-era `oauth_client_id` and a newly registered Cloudflare-era `oauth_client_id` authorized simultaneously with zero disruption).
- `ns_commitment.executor_routes` has `PRIMARY KEY (client_id, owner_id, kind, executor)` and `UNIQUE (client_id, owner_id, kind, oauth_client_id)` — it routes durable See2It inbox deliveries to **one active `oauth_client_id` per executor**. Flipping an executor's route is therefore an atomic, 1-row, <30-second reversible cutover step **after** positive parallel verification succeeds.

---

## 3. Staged 4-Host Cutover & Positive Authenticated See2It Verification Sequence

### Security & Continuity Rules (All Waves)
- **Never** add temporary scripts or unenrolled clients to `ns_commitment.pilots`.
- **Never** remove existing Deno-era `oauth_client_id`s from `ns_commitment.pilots.connector_oauth_client_ids` or retire `https://neuralsync-mcp.davidahagen-tech.deno.net` until **all 4 hosts** pass operational acceptance.
- **Zero duplicate paid supplier testing:** Do not re-run `memory_recall` Anthropic synthesis unnecessarily (already verified live in Run 1).

### Per-Host 4-Step Protocol (Executed Sequentially: Wave 1 Codex → Wave 2 Antigravity → Wave 3 Claude → Wave 4 ChatGPT)

1. **Parallel Shadow Connection (Zero Existing Disconnection):**
   - Configure a parallel MCP connector pointing to `https://mcp.neuralsynch.ai/mcp` on the target host (leaving the existing Deno Deploy connector untouched and signed in).
   - Owner completes standard OAuth 2.1 browser sign-in under Farsight Intelligence (`viralbrain`).
   - Identify the host's authenticated `oauth_client_id` from `auth.oauth_clients` (check whether the host reused its existing UUID or registered a new dynamic UUID `<NEW_ID>`).

2. **Authorized Allowlist Dual-Homing (Only If `<NEW_ID>` Was Registered):**
   - With Owner authorization, apply a surgical, reversible SQL migration appending `<NEW_ID>` to `ns_commitment.pilots.connector_oauth_client_ids` (preserving `<OLD_ID>` intact).
   - For Wave 3 (Claude): also append `<NEW_ID>` to `public.ns_subscriber_release.continuity_oauth_client_ids`.
   - For Wave 4 (ChatGPT): also append `<NEW_ID>` to `continuity_oauth_client_ids` and `external_oauth_client_ids`.

3. **Positive Authenticated See2It & Operational Verification on `https://mcp.neuralsynch.ai/mcp`:**
   - **Positive See2It Read:** Call `commitment({ action: "get", id: "51e7a81d-1ebf-49b5-a7d0-11733cd13875" })` through the authorized host connector on Cloudflare; verify exact task JSON & current version returned (`isError: false`).
   - **Positive See2It Authenticated Write (Wave 1 Codex or Wave 2 Antigravity — once is sufficient):** Record one idempotent `commitment({ action: "evidence", ... })` receipt on `51e7a81d` via `https://mcp.neuralsynch.ai/mcp`, verifying `preservation.status === "preserved"` and version increment.
   - **Core Stack Verification (Zero Paid Spend):** Verify `continuity_resume(detail="brief")`, `cognitive_context`, `governance_status`, `cie_context`, and `memory_search` (`search_mode === "hybrid"`).

4. **Atomic `executor_routes` Cutover & Inbox Verification:**
   - Flip that single host's row in `ns_commitment.executor_routes` from `<OLD_ID>` to `<NEW_ID>` (Wave 4 ChatGPT: also verify Chrome Companion `ns_companion.browser_client.source_oauth_client_id` continuity before updating).
   - Verify `commitment({ action: "inbox" })` succeeds on `https://mcp.neuralsynch.ai/mcp` with zero `commitment_connector_not_enabled` or executor-route errors.
   - **Instant Rollback (<30s):** Revert the 1 row in `ns_commitment.executor_routes` back to `<OLD_ID>` and use the preserved Deno Deploy connector.

---

## 4. Final Deno Deploy Retirement Gate (Post-Acceptance Only)
Only **after** all 4 waves (Codex, Antigravity, Claude, ChatGPT) pass live verification and Owner accepts `51e7a81d`:
1. Confirm zero active requests hitting `neuralsync-mcp.davidahagen-tech.deno.net` over a clean soak window.
2. Remove superseded Deno-era `oauth_client_id`s from `ns_commitment.pilots` and `public.ns_subscriber_release`.
3. Retire the legacy Deno Deploy deployment (well ahead of the April 2027 Deno Deploy shutdown).
