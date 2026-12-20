# NeuralSynch Bidirectional Cognitive AI v1.1.2 — Operational Qualification & Remaining-Gap Resolution Receipt

- **Date**: December 20, 2026 (UTC)
- **Tenant / Project**: `viralbrain` / `persistent-memory`
- **See2It Assignment**: `2972b3e9-b185-4351-bc62-80a27f6c68bf` (P0, Antigravity)
- **Repository / Branch**: `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration` (isolated from `antigravity/intelligent-governance` `eb5ad414`, which remains untouched)
- **Live Production Baseline Verified**: `nsproduction` (`udafklielwqdppnagtwc`, read-only via `ns-db_nsproduction_next`) currently runs v1.1 + v1.1.1 (`ns_cognitive_retrieve_v1` `ac81ac5e`, `ns_cognitive_brief_v1` `73c8acfa`, `ns_cognitive_preserve_v1` `01ee7ab1`, `ns_cognitive_verify_v1` `246ee751`; `anon_exec = false`, `auth_exec = true`); Deno Deploy production override remains `47f7a4af`.

## 1. Live Production Cross-AI Status Audited (Honest Truth Matrix)

| Host / AI | Production OAuth Client (`auth.oauth_clients`) | Live Origin Bound (`ns_working_session_origins`) | Live Production Cognitive AI Records (`ns_records`) | CIE Context `8bfba2ac` Match (`ns_record_subjects`) | Current Operational State |
|---|---|---|---|---|---|
| **Google Antigravity** | `88bfe68c-2f42-4558-8700-b31d823a5002` | `a619e506-1090-4904-86de-37cb317e6e06` | `4736b5d2`, `1a6272b0` (reused Codex `bf67a70d`), `fb9221de` (`3` live records) | `3/3 true` | Live bidirectional cycle proven (`storage_verified=true`, `origin_verified=true`, `0 NUU`, `0` paid calls). Local `ns-only.json` / active MCP cache still needs `cognitive_*` enabled + v1.1.2 auto-delivery. |
| **Codex** | `9a724d73-11ee-4c5e-84fb-f24198a7e785` / `b0bced0b-76d5-4432-964e-5536a726df56` | `01a28f90-d357-7562-b266-150cacc05b0b` | `bf67a70d` (reused Antigravity `4736b5d2`); `373ab68a` (Codex work via Codex Apps OAuth `2d05bc1c`, misattributed as `ChatGPT`) | `2/2 true` | Live cross-AI cycle proven. Two genuine defects diagnosed & fixed in v1.1.2 below (untrusted separate hook & `2d05bc1c` cross-provider `conversation_key` collision). |
| **ChatGPT Web** | `2d05bc1c-bd7a-4c6c-b142-787a49b2f48f` | Bound (`01a28f90` via Codex Apps; genuine ChatGPT web conversation key distinct) | Live retrieval & independent verification of `bf67a70d` & `1a6272b0` confirmed; **0** preserved records using a genuine ChatGPT Web conversation key (`373ab68a` was Codex `01a28f90` via Codex Apps) | `1/1 true` (on `373ab68a`) | Read/verify operational; genuine ChatGPT Web preservation with its own `https://chatgpt.com/c/...` key + v1.1.2 automatic delivery remains to be executed live once v1.1.2 promotes. |
| **Claude (Authorized Investigation)** | `22bc6b96-cafc-4ab6-aeef-c9757f58f293` | `https://claude.ai/chat/ba564168-6518-3ac9-9a3e-e359154c8c4c` (`attached_at: 2026-12-20 00:02:18`) | **0** live Cognitive AI records | N/A (`0` records) | OAuth origin IS live-bound; 4-AI `nsdevelopment` authenticated cycle verified (`claude_prov=Claude`, `claude_excl=true`, `claude_outbound=2`). Live production Claude retrieval/preservation leg awaits Claude connector execution against live MCP. |

## 2. Actual Underlying Deficiencies Diagnosed & Fixed in v1.1.2

### Deficiency A — Automatic Task-Aware Delivery Was Not Triggered on Ordinary Startup or Trusted Hooks
- **Root Cause**: In live production `continuity-tools.ts` (`47f7a4af`), `continuity_resume` only invoked `ns_cognitive_brief_v1` when a caller manually passed `topic`. Ordinary `continuity_resume(detail="state")` (called by all 4 AIs at startup) and Codex's already-trusted `continuity_resume(hook_event="SessionStart"|"UserPromptSubmit")` hook delivered zero Cognitive AI context, while adding a separate `cognitive_context` hook failed Codex's trust boundary (`v856: Bundled CLI hooks/list cognitive_context both untrusted`).
- **v1.1.2 Fix (`continuity-tools.ts`)**:
  - Automatically invokes `ns_cognitive_brief_v1` (with live v1.1.1 `derived_project_focus`, `p_limit=4`, `p_max_hops=2`, 4s soft timeout, strictly fail-open) inside `continuity_resume` whenever `detail="state"` or `hook_event="SessionStart"|"UserPromptSubmit"` succeeds (`status !== "choose_project"`).
  - For `hook_event`: appends bounded Cognitive AI brief lines (`ALERTS`, `PRACTICE`, top `RELEVANT`/`LINKED`) directly into `hookSpecificOutput.additionalContext`, UTF-8 byte-clamped `<= 2400` bytes so Codex's existing trusted `continuity_resume` hook automatically delivers Cognitive AI intelligence with zero untrusted hooks.
  - For `detail="state"`: keeps every existing `ns_project_state_v1` field (`version`, `sha256`, `objective`, `tasks`, `decisions_in_force`, `platform_canons`) untouched and attaches additive compact `cognitive_intelligence` (`schema: neuralsynch.cognitive-auto-delivery.v1`, `retrieved`, `associated`, `alerts`, `practices`, `synthesis`, `authority_effect: "none"`, `learning_credit: "none"`, `provider_calls: 0`, `nuu: 0`).
  - Preserves exact 1-RPC contract for bare `continuity_resume(detail="brief")` (`tests/continuity_test.ts` parity) and fails closed on `choose_project`.

### Deficiency B — Cross-Provider `conversation_key` Attribution Contamination (Live Production Record `373ab68a`)
- **Root Cause**: At `2026-12-20 10:13:26 UTC`, Codex invoked `cognitive_preserve` via Codex Apps OAuth (`2d05bc1c`, `auth.oauth_clients.client_name = 'ChatGPT'`) using Codex's own `conversation_key` (`01a28f90-d357-7562-b266-150cacc05b0b`, already owned by Codex OAuth clients `b0bced0b` & `9a724d73`). `ns_cognitive_preserve_v1` silently bound `01a28f90-...` to `ChatGPT` and stamped a Codex record with `provider_name: "ChatGPT"` and tag `provider:chatgpt`.
- **v1.1.2 Fix (`sql/20261220104500_cognitive_ai_v1_1_2_attribution_guard.sql`; exact rollback `sql/20261220104500_cognitive_ai_v1_1_2_attribution_guard_rollback.sql`)**:
  - `ns_cognitive_preserve_v1`: fails closed with `PT409: conversation_provider_conflict` if `p_conversation_key` is already bound in `ns_working_session_origins` for `(client_id, auth.uid())` under a distinct provider name (`lower(btrim(oc.client_name)) IS DISTINCT FROM lower(btrim(v_provider_name))`), while still allowing same-provider dual clients (e.g., Codex `b0bced0b` + Codex `9a724d73`).
  - `ns_cognitive_verify_v1`: adds read-only diagnostic verification fields `attribution_conflict`, `origin_exclusive`, and `cie_context_matched` (honestly flagging legacy multi-provider collisions like `373ab68a` without mutating historical records, and confirming live `ns_record_subjects` ↔ `ns_learning.contexts` alignment).
  - Zero table mutations, zero signature changes (PGRST202 parity verified), zero changes to the 6 MD5-pinned `ns_farsight_daily` functions, `anon_exec = false`, `auth_exec = true`, `prosecdef = true`.

## 3. CIE Compatibility & Truth Boundary (No Overclaiming)
- **Verified Live on `nsproduction`**:
  - `5/5` preserved Cognitive AI records (`4736b5d2`, `bf67a70d`, `1a6272b0`, `fb9221de`, `373ab68a`) map in `ns_record_subjects` to `subject_key = 'persistent-memory'`, `scope_key = 'principal-c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc'`, matching `ns_learning.contexts` `8bfba2ac-c299-425c-89e5-eb9a5ce000e5` (`matches_cie_context = true`).
  - All 10 attribution fields inside `attributes.cognitive_provenance.attribution` match Codex's `cie-origin855.patch` (`experience_contract.py`) exactly, with `learning_credit = "none"` and `authority_effect = "none"`.
  - `ns_concept.formulate_grants` (`26ca5255`) has `cie_background = {}` and `ns_learning.applications` (`047ac96b`) has `cognitive_policy.enabled = false` by Owner design (`0` automatic background CIE execution, `0` live `ns_learning.outcome_versions`).
- **Explicit Distinction**: Retrieval, graph association, synthesis, attributable preservation, and CIE schema/context compatibility are verified; **independent learning improvement is NOT claimed** (0 independently reviewed `outcome_versions`; `de9b86b1` v306 remains blocked for Owner review).

## 4. Verification Results (`v1.1.2`)
- **Offline Deno Suite (`tests/cognitive_test.ts`)**: **`9/9` passed (`36 ms`)** covering automatic `detail="state"` delivery, automatic `hook_event="UserPromptSubmit"` delivery (`<= 2400` UTF-8 bytes), 1-RPC bare `detail="brief"` compatibility, fail-open on 503, fail-closed on `choose_project`, and SQL↔MCP signature parity for both v1.1 and v1.1.2.
- **Live `nsdevelopment` (`SET LOCAL ROLE authenticated`, rolled back cleanly)**: **`V1_1_2_ALL_TESTS_PASS`** — `brief_ret=1`, `conflict_caught=t` (`PT409: conversation_provider_conflict` blocking ChatGPT hijack of Codex `conversation_key`), dual Codex same-provider allowed, 4 distinct authenticated hosts (`Codex`, `ChatGPT`, `Claude`, `Host4`) all `origin_exclusive=true` with `claude_outbound=2`, legacy dual-provider row flagged (`legacy_flagged=true, legacy_excl=false`), `anon_exec=false`, `auth_exec=true`, `prosecdef=true`, `0 NUU`, `0` paid inference calls.

## 5. Exact Remaining Step for Full Live 4-AI Production Closeout
- Production DB (`ns-db_nsproduction_next`) is verified read-only (`supabase_read_only_user`) and Deno Deploy production override remains at `47f7a4af`:
  1. Apply additive SQL `sql/20261220104500_cognitive_ai_v1_1_2_attribution_guard.sql` (exact rollback: `sql/20261220104500_cognitive_ai_v1_1_2_attribution_guard_rollback.sql`) to `nsproduction`.
  2. Promote Deno Deploy from `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration` (v1.1.2 `continuity-tools.ts`, rollback `47f7a4af`) and enable `cognitive_context`, `cognitive_preserve`, `cognitive_verify` in Antigravity's `neuralsynch.enabledTools`.
  3. Execute the two remaining live browser-host preservation legs (ChatGPT Web with its own `https://chatgpt.com/c/...` key and Claude authorized investigation `https://claude.ai/chat/ba564168-6518-3ac9-9a3e-e359154c8c4c`) — both automatically receiving Cognitive AI context via `continuity_resume` on turn 1.
