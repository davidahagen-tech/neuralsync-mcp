# Owner-Authorized Production Release Runbook — Cognitive AI v1.1 (Codex + Antigravity Direct Handoff)

- **Owner Authorization**: Approved 2026-12-19 for all 4 bounded v1.1 promotion steps (`nsproduction` SQL + `neuralsync-mcp` deploy + host tool/hook activation + live 3-AI operational qualification across Antigravity, Codex, ChatGPT).
- **Assignment**: See2It `2972b3e9-b185-4351-bc62-80a27f6c68bf` (P0, Antigravity)
- **Approved Code Commit**: `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration` (`41677c749817373883c6a7e336d54e134b14cd23`)
- **Prior Production MCP Baseline**: `antigravity/mcp-session-823` (`90bc78691ba7b39009e33f02f80151e1685c0c07`, verified zero overwrite of subsequent Codex work)
- **Release Boundary**: Antigravity retains read-only `nsproduction` DB access per Owner directive ("use the existing authorized production release mechanism without unnecessarily expanding Antigravity's database permissions"). Codex executes Steps 1–3 via the existing authorized production release path; Antigravity + Codex + ChatGPT immediately execute Step 4 live operational qualification.

---

## 1. Pre-Deploy Baseline Verified (19/19 Live `nsproduction` Checks Passed)

- **4 Additive Cognitive RPCs on `nsproduction`**: all `false` (absent pre-deploy).
- **All 19 Prerequisites Verified `true`**: `vector` in `public`, `extensions.digest`, `ns_admit_organizational_record_base` (24-arg exact signature with `bigint` `session_number`/`source_session`), `ns_continuity_identity_v1`, `ns_continuity_resolve_v1`, `ns_continuity_projects_v1`, `ns_working_session_v1`, `ns_before_free_project_state_v1`, `ns_require_connector_read_v1`, `ns_substrate_populations_v1`, `ns_substrate_storage_client_v1`, `ns_normalize_subject_text`, `ns_platform_canons_v1`, `resolve_ns_authority`, `ns_learning.continuity_practices_v1`, `neuralsynch.memory-architecture` domain, `prose` content type, active CIE context `8bfba2ac-c299-425c-89e5-eb9a5ce000e5` (`persistent-memory` / `principal-c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc`), and `ns_record_relations_source_id_target_id_relation_type_key` unique index.
- **6 MD5-Pinned `ns_farsight_daily.cognitive_context_readonly_v1` Baseline Hashes**:
  - `public.ns_continuity_identity_v1(text,boolean)` → `e68b9381a4854e3ce3e5254f089705cb`
  - `public.ns_intake_source_v1(text,text,uuid,uuid)` → `5b5dcd7b020af1b988d59e3628431e31`
  - `public.ns_intake_source_before_native_files_v1(text,text,uuid,uuid)` → `0b44180b96998491fb3470b87c5e3129`
  - `ns_learning.cognitive_context(text,uuid,uuid,text,uuid)` → `2249ed9babf3d4d3eff98759d740c77c`
  - `public.ns_source_binding_check_v1(text,uuid,jsonb)` → `f75c2a92b586acb2608c4b209049910b`
  - `public.ns_retained_source_snapshot_v1(text,text,uuid,uuid[],uuid[],boolean)` → `e08f55bb921c2d6cd09c9e5b69a7d000`
- **Host Config Pre-Images (SHA-256)**:
  - `/Users/davidhagen/Documents/Claude/.codex/hooks.json`: `e766d057e5db71e64e2f081b795346e2eaf3e1b8b64ea72b43d9c85ffae05c94`
  - `antigravity817/ns-only.json`: `f7c1fe5f3e4b67d5c0188fd1bfbb1351884f03a8e1e9d05c54e450eaff2863cf`
  - `antigravity817/neuralsynch/lifecycle.ts`: `219b830646fd8448e19a92ca95dc24798b94bd2318fc8c82cb31ce5cf6569224`

---

## 2. Turnkey Codex Release Execution Steps (Steps 1–3)

### Step 1 — Apply Additive SQL on `nsproduction`
1. Verify file SHA-256 matches `bbabea8c476841888d315567a80c33fe5611e9f1e9018e71e9933bfc57d70e78`:
   - `sql/20261219235500_cognitive_ai_integration_v1.sql` (local: `/Users/davidhagen/Documents/Claude/NS-COGNITIVE-AI-INTEGRATION-20261219/sql/20261219235500_cognitive_ai_integration_v1.sql`)
2. Apply to `nsproduction` via existing authorized production SQL release path.
3. Run `/Users/davidhagen/Documents/Claude/NS-COGNITIVE-AI-INTEGRATION-20261219/release/verify-production-deploy.sql` and confirm:
   - All 4 RPCs present with `secdef: true`, `public_exec: false`, `auth_exec: true`, `sr_exec: true`
   - `pinned_hashes_unchanged: true`

### Step 2 — Compatibility Check & Deploy `neuralsync-mcp`
1. Checkout `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration` (`41677c74` or latest commit on this branch).
2. Run:
   `deno test --allow-env --allow-read tests/cognitive_test.ts tests/continuity_test.ts`
3. Confirm zero regressions and zero conflict with live Deno Deploy production (`90bc7869` baseline), then deploy `neuralsync-mcp` via existing Deno Deploy release path and record deployment ID / commit SHA in `persistent-memory`.

### Step 3 — Activate Tools & Automatic Delivery
1. Enable `cognitive_context`, `cognitive_preserve`, `cognitive_verify` in Antigravity's active MCP config (staged template: `/Users/davidhagen/Documents/Claude/NS-COGNITIVE-AI-INTEGRATION-20261219/release/antigravity-ns-only-additive.json`).
2. Activate automatic `SessionStart` + `UserPromptSubmit` `cognitive_context` hooks in `/Users/davidhagen/Documents/Claude/.codex/hooks.json` (staged template: `/Users/davidhagen/Documents/Claude/NS-COGNITIVE-AI-INTEGRATION-20261219/release/codex-hooks-additive.json`).
3. Refresh ChatGPT MCP connector to pick up `cognitive_context`, `cognitive_preserve`, `cognitive_verify` and updated `CONTINUITY_INSTRUCTIONS`.

---

## 3. Step 4 — Live Authenticated 3-AI Operational Qualification Protocol (0 NUU, 0 Paid Calls)

Executed immediately after Step 3 using genuine ordinary `persistent-memory` work (no synthetic test rows left behind):

1. **Antigravity Leg**:
   - Call `cognitive_context(query="Cognitive AI operational integration and CIE practices", project_key="persistent-memory")` → confirm live governing Canons, ratified practice `ce9f49ed`, and 1–2 hop `ns_record_relations` graph associations.
   - Apply surfaced intelligence substantively and preserve the live deployment verification note via `cognitive_preserve` (`conversation_key =` authenticated Antigravity session ID, `task_id = 2972b3e9-b185-4351-bc62-80a27f6c68bf`, `retrieved_record_ids`, `applied_record_ids`, `application_rationale`, typed `associations`).
   - Confirm `storage_verified: true`, `origin_verified: true`, `attribution.provider_name: "Google Antigravity"`.
2. **Codex Leg**:
   - Observe automatic `UserPromptSubmit` `cognitive_context` hook injection surfacing Antigravity's attributed record without manual prompting.
   - Apply & preserve Codex's live CIE compatibility confirmation via `cognitive_preserve` linking Antigravity's record (`applied_record_ids` + `references`/`implements` edge) → confirm `origin_verified: true`, `attribution.provider_name: "Codex"`.
3. **ChatGPT Leg**:
   - Consult `cognitive_context` on `persistent-memory` → recover both Antigravity's and Codex's attributed records across 1–2 graph hops → preserve ChatGPT's live operational acceptance observation via `cognitive_preserve` → confirm `origin_verified: true`, `attribution.provider_name: "ChatGPT"`.
4. **Closure**:
   - Record all three verified live `record_id`s, `content_hash`es, `origin_verified` flags, and cross-AI hop proofs in `persistent-memory` (`continuity_update` + `continuity_verify`) and See2It `2972b3e9-b185-4351-bc62-80a27f6c68bf` (`commitment` `evidence` + `get`).

---

## 4. Exact Instant Rollback

1. Execute `sql/20261219235500_cognitive_ai_integration_v1_rollback.sql` (`SHA-256: e76df1746282694058c6c9bc7577ec130e235a83f4a57319b0c9569af063faa7`).
2. Re-deploy `neuralsync-mcp` @ `90bc78691ba7b39009e33f02f80151e1685c0c07` (`antigravity/mcp-session-823`).
3. Restore `.codex/hooks.json` (`e766d057…`) and Antigravity `enabledTools` (`f7c1fe5f…`).
