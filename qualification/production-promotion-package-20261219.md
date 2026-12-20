# Cognitive AI Operational Integration (v1.1) — Codex Compatibility & Production Promotion Package

- **Assignment**: See2It `2972b3e9-b185-4351-bc62-80a27f6c68bf` (P0, Executor: `Antigravity`, Client: `viralbrain`, Project: `persistent-memory`)
- **Branch**: `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration`
- **SQL Migration SHA-256**: `bbabea8c476841888d315567a80c33fe5611e9f1e9018e71e9933bfc57d70e78` (`55,795` bytes, commit `0d14835e`)
- **Rollback SHA-256**: `e76df1746282694058c6c9bc7577ec130e235a83f4a57319b0c9569af063faa7` (`640` bytes, commit `5f8c482b`)
- **Production Boundary**: `nsproduction` remained strictly read-only. Deployment awaits single consolidated Owner authorization below.

---

## 1. Authenticated Conversation, Provider & Project Attribution (v1.1)

Resolved directly through existing NeuralSynch identity and session tables (zero parallel identity tables, zero trusted client host labels):

1. **Authoritative Provider Resolution**: `ns_cognitive_preserve_v1` calls `public.ns_continuity_identity_v1(p_client_id, true)` (enforcing active `auth.sessions`, `auth.oauth_clients`, and non-revoked `auth.oauth_consents`) and resolves `provider_name` directly from `auth.oauth_clients.client_name` (`Google Antigravity`, `ChatGPT`, `Codex`, `Claude`).
2. **Registered Project Enforcement**: Validates `p_project_key` via `public.ns_continuity_resolve_v1(v_client, p_project_key, NULL)` — fails closed (`22023 project_unknown_or_ambiguous`) on unregistered or retired projects.
3. **Canonical Working Session & Origin Binding**: Locks `ns-session:<client_id>` (exact same lock namespace as `ns_continuity_update_v1`), rejects cross-project conversation hijacking (`PT409 conversation_project_conflict`), binds `(client_id, actor_user_id, oauth_client_id, conversation_key)` via `public.ns_working_session_v1(v_client, 'open', p_conversation_key, ...)`, and writes `session_number` + `source_session` (`bigint`) into `ns_records` plus `created_by = 'cognitive-preserve:<provider_slug>'` and tag `provider:<provider_slug>`.
4. **Independent Origin Readback**: `ns_cognitive_verify_v1` checks `origin_verified` live against `public.ns_working_session_origins` alongside `content_hash` and active relations.

### Live `SET LOCAL ROLE authenticated` Qualification (`nsdevelopment`, Clean Rollback — 0 Rows Left)
- Result: **`PASS_AUTHENTICATED_ATTRIBUTION_AND_AUTO_BRIEF`** (`nuu: 0`, `provider_calls: 0`)
- Unregistered project rejected (`project_unknown_or_ambiguous`): **`true`**
- Real `ChatGPT` OAuth session (`dfffcb8d…`, `cb5e5231…`) preserved with `provider_name = "ChatGPT"`, `created_by = "cognitive-preserve:chatgpt"`, `origin_verified = true`, `subject_key = "persistent-memory"`, `scope_key = "principal-e608188a-8615-4901-a840-2d8a13e46af6"`.
- Real `Codex` OAuth session (`5b559d85…`, `4a5ef08b…`) discovered ChatGPT's attributed outcome via `ns_cognitive_brief_v1`, blocked cross-provider `request_id` replay (`PT409`), and preserved a linked outcome with `provider_name = "Codex"`, `created_by = "cognitive-preserve:codex"`, `origin_verified = true`, sharing canonical project session `2b330b9d-16ff-460e-9d8c-9925102f1ff6` (session #10) via distinct verified `ns_working_session_origins` rows.

---

## 2. Direct Compatibility Contract for Codex (Zero Duplication / Zero Regression)

| Existing Codex / CIE Component | Verified Compatibility Guarantee |
|---|---|
| **6 MD5-pinned `ns_farsight_daily.cognitive_context_readonly_v1` functions** | **Untouched** (0 edits to `ns_continuity_identity_v1`, `ns_intake_source_v1`, `ns_intake_source_before_native_files_v1`, `ns_learning.cognitive_context`, `ns_source_binding_check_v1`, `ns_retained_source_snapshot_v1`). |
| **CIE `ns_learning.contexts` & `ns_learning.signal_cognitive_event()`** | `ns_cognitive_preserve_v1` defaults `subject_key = v_project_key` (`persistent-memory`) and `scope_key = principal-<actor_id>`, matching live production CIE context `8bfba2ac-c299-425c-89e5-eb9a5ce000e5` byte-for-byte. Canonical `ns_admit_organizational_record_base` fires `ns_records_subject_kernel` → `ns_record_subjects` → `ns_learning.signal_cognitive_event()` automatically on consented CIE grants with zero duplicated CIE logic. |
| **CIE `ns_learning.continuity_practices_v1`** | Consumed read-only inside `ns_cognitive_retrieve_v1` and `ns_cognitive_brief_v1` with `authority_effect: "none"`, `applied: false`, `learning_credit: "none"`. Closes the `continuity_resume(detail="state")` practice blind spot without modifying `ns_project_state_v1`. |
| **Existing `tests/continuity_test.ts`** | **100% preserved**: `CONTINUITY_INSTRUCTIONS` stays `< 3,500` chars (`3,109` chars); `continuity_resume` without `topic` executes the exact single legacy RPC (`ns_resume_brief_v1` / `ns_project_state_v1`); `prompts/list` remains 2 prompts; `ORIGINAL_12` and `POST_MEMORY_15` tool indices untouched (`+6/-0` in `memory-tools.ts`). |
| **Offline Deno Suite (`tests/cognitive_test.ts`)** | **9/9 PASSED (34ms)** + strict `deno check` on `cognitive-tools.ts` and `cognitive-synthesis.ts`, including machine-checked SQL↔MCP parameter parity across all 4 RPCs. |

---

## 3. Automatic, Task-Aware Delivery Across All Participating AIs

No repeated Owner prompting required once promoted:

1. **Single-Round-Trip `ns_cognitive_brief_v1`**: Resolves project via `ns_continuity_resolve_v1` (returns fail-closed `choose_project` if ambiguous), automatically derives a focused task query from active `objective` + open `tasks` when `p_topic` is omitted (or uses explicit `p_topic` when provided), runs `ns_cognitive_retrieve_v1` in the same DB call (`0 NUU`, `0 paid calls`), and emits a compact deterministic `text` (`<= 1,750` bytes, guaranteed within the 2,400-byte hook bound).
2. **Codex (Automatic Hooks + MCP)**: `.codex/hooks.json` can invoke `cognitive_context` (with `hook_event: "UserPromptSubmit"` and `host_mapping: "${cwd}"`) or `continuity_resume(topic=...)` on every turn, injecting governing alerts, ratified practices, and 1–2 hop linked intelligence directly into `hookSpecificOutput.additionalContext` (`<= 2,400` bytes).
3. **ChatGPT (Automatic MCP `initialize` Instructions + Tools)**: Receives updated `CONTINUITY_INSTRUCTIONS` automatically on connect directing `cognitive_context(query, project_key)` before material domain work and `cognitive_preserve(...)` on consequential verified outcomes.
4. **Antigravity (Automatic `SessionStart` + Allowlisted MCP Tools)**: Existing `PreToolUse` in `antigravity817/neuralsynch/lifecycle.ts` already allows `viralbrain`-scoped calls; adding `cognitive_context`, `cognitive_preserve`, `cognitive_verify` to `enabledTools` activates full automatic consultation and preservation.

---

## 4. Minimum Necessary Production Promotion Plan (Awaiting Single Owner Authorization)

### Step A — Additive Production SQL Migration (`nsproduction`)
- Apply `sql/20261219235500_cognitive_ai_integration_v1.sql` (`SHA-256: bbabea8c476841888d315567a80c33fe5611e9f1e9018e71e9933bfc57d70e78`).
- Creates ONLY 4 `SECURITY DEFINER` RPCs (`ns_cognitive_retrieve_v1`, `ns_cognitive_preserve_v1`, `ns_cognitive_verify_v1`, `ns_cognitive_brief_v1`) with `REVOKE ALL FROM PUBLIC; GRANT EXECUTE TO authenticated, service_role`.
- Verify none of the 6 MD5-pinned functions in `ns_farsight_daily.cognitive_context_readonly_v1` changed.

### Step B — `neuralsync-mcp` Deployment
- Merge/deploy `davidahagen-tech/neuralsync-mcp` branch `antigravity/cognitive-ai-integration` (`HEAD` commit recorded in See2It `2972b3e9`).
- Run `deno test --allow-env --allow-read tests/cognitive_test.ts tests/continuity_test.ts`.

### Step C — Minimal Client Tool Allowlist & Hook Activation
- Enable `cognitive_context`, `cognitive_preserve`, `cognitive_verify` in Antigravity's MCP tool allowlist (`ns-only.json` / active client config).
- Add the single read-only `cognitive_context` `UserPromptSubmit` hook entry in `.codex/hooks.json` (2,500-byte limit, 15s timeout, fail-safe).
- Reconnect ChatGPT MCP connector to pick up the 3 new tools and updated `CONTINUITY_INSTRUCTIONS`.

### Step D — Live 3-AI Operational Qualification (Ordinary Eligible Work, 0 NUU, 0 Paid Calls)
1. **Antigravity**: Execute `cognitive_context` on an active `persistent-memory` engineering topic → apply surfaced governing authority / graph links / ratified practice (`ce9f49ed`) → preserve real consequential outcome via `cognitive_preserve` (`conversation_key =` authenticated session ID) → confirm `storage_verified: true`, `origin_verified: true`, `provider_name: "Google Antigravity"`.
2. **Codex**: Receive automatic `UserPromptSubmit` / `cognitive_context` brief surfacing Antigravity's attributed outcome → apply & preserve Codex compatibility verification (`provider_name: "Codex"`, `origin_verified: true`, linked `applied_record_ids`).
3. **ChatGPT**: Consult `cognitive_context` on the same subject → discover both Antigravity's and Codex's attributed outcomes across 1–2 graph hops → preserve ChatGPT operational review (`provider_name: "ChatGPT"`, `origin_verified: true`), completing genuine authenticated 3-AI operational proof. (Include Claude once separate `aaa27b31` auth is established.)

### Instant Rollback (Zero Data/Schema Risk)
1. Run `sql/20261219235500_cognitive_ai_integration_v1_rollback.sql` (`SHA-256: e76df1746282694058c6c9bc7577ec130e235a83f4a57319b0c9569af063faa7`).
2. Revert `neuralsync-mcp` deployment to prior `antigravity/mcp-session-823` (`90bc78691ba7b39009e33f02f80151e1685c0c07`) and remove the 3 tool names from client allowlist / `.codex/hooks.json`.
