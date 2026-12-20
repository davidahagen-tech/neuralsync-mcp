# Independent Cognitive AI Operational Integration — Engineering & Qualification Report

- **Commission / Assignment**: See2It `2972b3e9-b185-4351-bc62-80a27f6c68bf` (P0, Executor: `Antigravity`, Client: `viralbrain`, Project: `persistent-memory`)
- **Date**: 2026-12-19 / 2026-12-20 UTC
- **Session Identity**: `a619e506-1090-4904-86de-37cb317e6e06` (fresh authenticated Antigravity session)
- **Isolated GitHub Branch**: `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration` (branched from `antigravity/mcp-session-823` @ `90bc78691ba7b39009e33f02f80151e1685c0c07`)
- **Development Qualification Target**: `nsdevelopment` (Supabase dev project; clean rollback verified; 3 additive RPCs installed; 0 synthetic rows left behind)
- **Production Boundary**: `nsproduction` remained strictly **READ-ONLY**. Zero production deployments, zero new grants, zero paid inference, zero NUU consumed.

---

## 1. Epistemic Summary (Strictly Separating Proof Levels)

| Dimension | Verified Status | Exact Scope & Boundary |
|---|---|---|
| **Connectivity** | **Verified Live** | Authenticated OAuth 2.1 MCP sessions active on `nsproduction` for Antigravity (`88bfe68c`), ChatGPT (`b0bced0b`/`078e341f`), and Codex (`2d05bc1c`). Claude investigation (`aaa27b31` v3) has 0 `claude.ai` conversation origins (open auth gap; Codex's non-overlapping scope). |
| **Intelligence Delivery** | **Verified (Dev + Prod Read-Only Proof + Local MCP Tests)** | Live `nsproduction` read-only graph proof surfaced **82 connected records** (15 hop-1 + 67 hop-2) from 7 FTS anchors on `viralbrain` (7,680 records, 837 active `ns_record_relations` edges) that existing `memory_search` completely misses. Local Deno tests (8/8) verify deterministic synthesis and strict SQL↔MCP contract parity. |
| **Substantive Application & Bidirectional Preservation** | **Verified Live on `nsdevelopment` (Candidate)** | Full 6-stage bidirectional cross-AI cycle passed live on `nsdevelopment`: Antigravity detected supersession -> applied governing 2,500 NUU rule -> preserved with W3C-PROV provenance & typed edges -> readback verified -> ChatGPT discovered via 1-hop graph (0 keyword overlap) and built upon it -> Codex discovered the 2-hop cross-AI chain (`0 NUU`, `0 paid calls`, clean rollback). |
| **Live Production Deployment & CIE Learning Improvement** | **Pending Owner Approval (Not Claimed)** | Production deployment retains its established approval boundary. Delivery and preservation explicitly set `authority_effect: "none"` and `learning_credit: "none"`. No CIE learning lift is claimed from candidate qualification. |

---

## 2. Independent Root-Cause Diagnosis (Why Cognitive AI Was Not Operationally Connected)

Auditing live production schemas, RPC definitions, triggers, `neuralsync-mcp` source, `antigravity817/ns-only.json`, and foundational S169/S170/S174/S620/S637 decisions revealed **six structural root causes**:

1. **Zero Association, Authority, or Synthesis Surface on `neuralsync-mcp`**:
   Production holds 7,680 `viralbrain` records (7,675 with pgvector embeddings) and 837 active `ns_record_relations` edges (`related_to`: 656, `references`: 164, `implements`: 15, `supersedes`: 2), plus `ns_authority_lineage` and `resolve_ns_authority`. Yet **zero MCP tools** invoke `get_connected_records`, `ns_get_related_intelligence_v1`, `resolve_ns_authority`, or `ns_learning.continuity_practices_v1`. Existing `memory_search` truncates bodies to 200 characters and returns flat isolated hits.
2. **Broken OAuth Graph Access & 99.4% Dual-Schema Blind Spot**:
   `public.get_connected_records` is `SECURITY INVOKER` without an OAuth RLS read path, so authenticated MCP callers fail closed. Meanwhile, `ns_get_related_intelligence_v1` only traverses subject-level edges (`source_subject_id IS NOT NULL`), which accounts for only **5 of 837 active edges** — silently ignoring **99.4%** of the correlation graph.
3. **Hardcoded Brief Fragility & `detail=state` Practice Blind Spot**:
   `ns_farsight_daily.cognitive_context_readonly_v1` pins 6 SQL function MD5 hashes, and `public.ns_resume_brief_v1` hardcodes literal UUIDs/SHA-256s (`66b91a9f`, `027fb8ea`, `ce9f49ed`, `de9b86b1`) in compact brief mode only. Crucially, `continuity_resume(detail="state")` routes to `ns_project_state_v1`, bypassing `ns_learning.continuity_practices_v1` completely — so even the single ratified practice (`ce9f49ed`) is never delivered on `detail=state`.
4. **Missing Deterministic Zero-Inference Synthesis Layer**:
   Without a unified cognitive read tool, connected AIs must manually orchestrate 5–10 fragmented calls with no epistemic tiering (governing vs. risk alerts vs. experiential practices vs. associative links) and no contradiction/supersession warnings.
5. **Broken Bidirectional Return Path**:
   `continuity_update` explicitly sets `bank_admission: false` (zero records and zero correlation edges admitted to `ns_records`/`ns_record_relations`). Conversely, `memory_write` triggers heavy legacy `neuralsync-smart-close` and is disabled in Antigravity (`antigravity817/ns-only.json` exposes 14 tools only). Consequently, `ns_learning.outcome_versions` and `ns_learning.relationship_versions` remain at **0 rows** in production.
6. **Over-Engineered External Engine Risk vs. Native Substrate Power**:
   All 7 core cognitive tables (`ns_records`, `ns_record_relations`, `ns_subjects`, `ns_record_subjects`, `ns_authority_lineage`, `ns_working_sessions`, `ns_working_session_origins`) already exist with 100% column parity between `nsproduction` and `nsdevelopment`. The gap is not missing storage or missing engines — it is the missing thin, governed, bidirectional MCP + RPC bridge.

---

## 3. Architecture & Independent Open-Source Assessment

### 3.1 Delivered Integration Design (Zero Duplicate Engines, Zero New Tables)

The candidate adds **three additive `SECURITY DEFINER` PostgreSQL RPCs** (`sql/20261219235500_cognitive_ai_integration_v1.sql`) and **three additive MCP tools** (`cognitive-tools.ts`, `cognitive-synthesis.ts`, +6/-0 lines in `memory-tools.ts`) over the existing canonical tables and OAuth 2.1 transport:

1. **`cognitive_context` → `public.ns_cognitive_retrieve_v1` + `synthesizeCognitiveGuidance()`** (Read-Only, `0 NUU`, `0 paid calls`):
   - Enforces `ns_require_connector_read_v1` and `ns_substrate_populations_v1` fail-closed.
   - Multi-modal **Reciprocal Rank Fusion (RRF, k=60)** combining FTS + optional pgvector cosine + exact `ns_subjects`/`ns_record_subjects` subject/alias match + substring fallback + mild recency tiebreak.
   - Unified **1–2 hop Spreading-Activation** graph walk (hop-2 decay `0.65`, cycle-free) across ALL active `ns_record_relations` + `ns_authority_lineage` + `ns_records.supersedes_id`, plus intra-anchor `retrieved_edges`.
   - Always surfaces **Platform Canons**, exact unscored `resolve_ns_authority` (`similarity_used_for_authority: false`), active project blockers, ratified `ns_learning.continuity_practices_v1`, explicit **contradiction** & **supersession** alerts, and a SHA-256 `context_digest`.
   - Deterministic TypeScript synthesis (`cognitive-synthesis.ts`) organizes output into four strictly separated epistemic tiers (`governing_constraints`, `risk_alerts`, `applicable_practices`, `cross_record_connections`) plus `actionable_guidance` and a `provenance_handle`.
2. **`cognitive_preserve` → `public.ns_cognitive_preserve_v1` + mandatory `ns_cognitive_verify_v1` readback** (Governed Write, `0 NUU`, `0 paid calls`):
   - Authenticates caller via `ns_continuity_identity_v1(p_client_id, true)` (fail-closed OAuth).
   - Screens `title`, `body`, `application_rationale`, and `associations` for credentials/tokens both client-side and in SQL (`COGNITIVE_SECRET_REJECTED`).
   - Enforces transactional idempotency by `(client_id, request_id)` with `pg_advisory_xact_lock` and `PT409` conflict rejection on mutated payloads; MCP retries transient 5xx at most once with identical `request_id`.
   - Verifies every referenced UUID (`retrieved_record_ids`, `applied_record_ids`, `associations`) belongs to caller's authorized tenant population (`42501` cross-tenant denial).
   - Admits record via `public.ns_admit_organizational_record_base` strictly as `authority_state = 'supporting'`, `authority_effect = 'none'`, `learning_credit = 'none'` (refuses `supersedes` edge escalation client-side and server-side).
   - Stores W3C-PROV `cognitive_provenance` (`retrieved_record_ids`, `applied_record_ids`, `application_rationale`, `conversation_key`, `provider_id`, `task_id`) and closes the correlation graph in `public.ns_record_relations` (`references` + typed associations).
   - Automatically fires existing `ns_records_subject_kernel` → `ns_record_subjects` trigger (`ns_learning.signal_cognitive_event()`), feeding Codex's CIE pipeline whenever subject/scope match a consented `ns_learning.contexts` + `formulate_grants` record — without duplicating CIE code.
   - Immediately calls `ns_cognitive_verify_v1` readback to match `record_id` and `content_hash` before reporting `storage_verified: true`.
3. **`cognitive_verify` → `public.ns_cognitive_verify_v1`** (Read-Only, `0 NUU`, `0 paid calls`):
   - Independent readback verification of persisted `content_hash`, `authority_state`, `cognitive_provenance`, and active outbound/inbound correlation edges. Sets `isError: true` on `not_found` (never returns an empty-looking success).

### 3.2 Independent Open-Source Technology Decision

| Technology Considered | Independent Engineering Decision | Rationale |
|---|---|---|
| **Neo4j / Graphiti / Mem0 / Zep** | **Reject** | Creates a duplicate memory/graph engine outside PostgreSQL RLS, breaks tenant isolation & authority-lineage guarantees, adds paid LLM extraction dependencies, and violates the commission's anti-duplication mandate. |
| **NATS / Redis / External Broker** | **Reject** | Unnecessary operational complexity; Supabase PostgreSQL advisory locks + triggers + OAuth PostgREST RPCs already provide transactional atomicity and single-substrate provenance. |
| **DeepEval / Promptfoo / Telemetry Harnesses** | **Reject for Runtime** | Paid inference / external telemetry conflicts with zero-paid-inference qualification rules. |
| **RRF (k=60) + Spreading Activation (decay 0.65)** | **Adopt (Zero-Dep Native SQL)** | Directly implements S169 correlation-graph memory inside PostgreSQL with zero new infrastructure and 100% tenant-population isolation. |
| **W3C-PROV Provenance Model** | **Adopt (Structured JSONB Schema)** | Captures `retrieved_record_ids`, `applied_record_ids`, `application_rationale`, actor/provider, and `request_sha256` cleanly in `ns_records.attributes.cognitive_provenance`. |
| **Pact Consumer-Contract Pattern** | **Adopt (Zero-Dep Deno Test)** | `tests/cognitive_test.ts` parses `sql/20261219235500_cognitive_ai_integration_v1.sql` and asserts exact parameter-name/order parity with `COGNITIVE_RPC_CONTRACTS` in `cognitive-tools.ts`, structurally preventing `PGRST202` drift. |

---

## 4. Live Qualification Results

### 4.1 `nsdevelopment` SQL Qualification (11/11 Security & Functional Assertions + Rollback/Reapply + 6-Stage Cross-AI Cycle)
- **T1–T10 Unit & Security Gate Suite**: **11/11 PASSED** (2-hop spreading activation, supersession & contradiction detection, bidirectional preserve creating 3 typed edges, `storage_verified` readback, intra-anchor `retrieved_edges`, 0-keyword-overlap 1-hop graph discovery, idempotent replay, `PT409` conflict guard, `22023` secret rejection, `42501` cross-tenant denial, `22023` `supersedes` escalation refusal).
- **Clean Rollback & Reapply Verification**:
  - Executed `20261219235500_cognitive_ai_integration_v1_rollback.sql` → verified `retrieve_exists: false, preserve_exists: false, verify_exists: false`.
  - Re-applied `20261219235500_cognitive_ai_integration_v1.sql` → verified all 3 RPCs exist with `security_definer: true`, `public_exec: false`, `auth_exec: true`, `sr_exec: true`.
  - Portability verified across `extensions.vector` (`nsdevelopment`) and `public.vector` (`nsproduction`) via regex-validated `text` embedding input + `SET search_path TO 'pg_catalog', 'public', 'extensions'`.
- **Live 6-Stage Bidirectional Cross-AI Qualification (Clean Rollback Transaction, 0 rows left behind)**:
  - Result: **`PASS_ALL_6_STAGES_CROSS_AI`** (`total_nuu: 0`, `total_paid_provider_calls: 0`)
  - Antigravity detected 2 supersession warnings -> applied governing 2,500 NUU rule -> preserved `5983e644-25bd-4b23-9109-8611eec9cc8b` (`storage_verified: true`, 3 outbound relations).
  - ChatGPT queried only `"Spreading Activation Graph Spec"` (0 keyword overlap with Antigravity's title) -> discovered Antigravity's outcome via 1-hop `implements` edge -> preserved review `6ab00365-2d1a-4785-81d4-9acb8815e4f8` (`storage_verified: true`).
  - Codex queried governing 2,500 NUU rule -> traversed 2 hops (`Governing 2500 NUU <-[references]- Antigravity Candidate <-[depends_on]- ChatGPT Review`) and discovered the complete cross-AI provenance chain (`codex_discovered_2hop_cross_ai_chain: true`).

### 4.2 `nsproduction` Read-Only Live Graph Proof
- Query `"cognitive architecture correlation graph"` executed read-only against live `viralbrain` (7,680 records, 837 active `ns_record_relations` edges):
  - Returned **7 FTS anchor records** and **82 graph-connected records** (**15 hop-1** + **67 hop-2**) completely invisible to flat `memory_search` (`0 NUU`, `0 paid calls`, zero mutations).

### 4.3 Local Deno MCP Test Suite (`tests/cognitive_test.ts`)
- Executed `/opt/homebrew/bin/deno test --allow-env --allow-read` (offline sandbox, zero network, strict TypeScript checking):
  - **8/8 PASSED (20ms)**: schema strictness (`additionalProperties: false`, no property-level `required: true`, accurate `readOnlyHint`), OAuth tenant binding & cross-tenant denial, deterministic 4-tier synthesis, `cognitive_context` RPC contract & bearer auth, `cognitive_preserve` secret rejection + 5xx single idempotent retry + mandatory verify readback, client-side `supersedes` rejection, `cognitive_verify` hit vs. `not_found` (`isError: true`), and machine-checked SQL↔MCP RPC parameter parity.

---

## 5. Multi-AI Operational Qualification Matrix

| Participating AI | Auth / Origin Status (`nsproduction`) | Candidate Tool Compatibility | Qualification Status |
|---|---|---|---|
| **Antigravity** | Bound (`88bfe68c-2f42-4558-8700-b31d823a5002`, active `2026-12-19 23:27Z`) | Full schema compliance; add `cognitive_context`, `cognitive_preserve`, `cognitive_verify` to client allowlist after prod approval | Candidate qualified (`nsdevelopment` + local Deno + prod read-only proof) |
| **ChatGPT** | Bound (`b0bced0b`/`078e341f`, active) | Strict OpenAI validator compliant (no property-level `required: true`, `readOnlyHint: true` on reads, `false` on preserve) | Candidate qualified in cross-AI `nsdevelopment` cycle; live prod tool calls pending approved deploy |
| **Codex** | Bound (`2d05bc1c-bd7a-4c6c-b142-787a49b2f48f`, 136 origins) | Native OAuth 2.1 PostgREST path; inherits exact `ns_continuity_identity_v1` identity resolution | Candidate qualified in 2-hop cross-AI `nsdevelopment` cycle; live prod tool calls pending approved deploy |
| **Claude (Investigation)** | **Unbound** (`aaa27b31` v3; 0 `claude.ai` origins) | Strict Anthropic JSON Schema compliant (explicit `properties`/`items`/`additionalProperties: false`) | Ready at schema/protocol level; live qualification awaits separate auth establishment (Codex scope; separate film chat `d0d215f2` untouched) |

---

## 6. CIE Findings Preserved for Codex (Without Duplicating CIE Development)

1. **`continuity_resume(detail="state")` Bypasses Ratified Practices**: `detail="state"` routes to `ns_project_state_v1`, never calling `ns_learning.continuity_practices_v1` (which is only called by compact `ns_resume_brief_v1`). Ratified practice `ce9f49ed` is therefore invisible whenever agents use `detail="state"`. Our `ns_cognitive_retrieve_v1` closes this delivery gap on the cognitive read path while leaving `ns_project_state_v1` untouched for Codex.
2. **CIE Learning Tables Empty (`outcome_versions = 0`, `relationship_versions = 0`) Due to Missing Bank Admission Path**: Ordinary continuity writes set `bank_admission: false`, starving `ns_learning.signal_cognitive_event()` (which triggers on `public.ns_record_subjects` AFTER INSERT when `subject_key`/`scope_key` match a consented `ns_learning.contexts` + `ns_concept.formulate_grants` row). Once deployed, `ns_cognitive_preserve_v1` naturally emits canonical `supporting` records + `ns_record_subjects` rows + typed `ns_record_relations` edges that feed CIE automatically whenever subject/scope grants are enabled.
3. **`get_connected_records` vs. `ns_get_related_intelligence_v1` Gap**: Recommend Codex deprecate or align `ns_get_related_intelligence_v1` (currently limited to 5 subject-level edges out of 837 total active edges) and keep `ns_record_relations` record-level edges as the shared correlation backbone.
4. **Hardcoded Function-Hash Pinning**: `ns_farsight_daily.cognitive_context_readonly_v1` pins 6 SQL function MD5s; additive RPCs (`ns_cognitive_*_v1`) intentionally avoid mutating any of those 6 functions so zero hash-pin regressions occur.

---

## 7. Artifact Manifest & Production Release / Rollback Boundary

### GitHub Branch: `davidahagen-tech/neuralsync-mcp` @ `antigravity/cognitive-ai-integration`

| Path | Commit SHA | Local SHA-256 | Bytes |
|---|---|---|---|
| `sql/20261219235500_cognitive_ai_integration_v1.sql` | `5c0f9cb25ac65f2008220660c76bee44ba5982ca` | `9d6880275087a9f329dc5d41c9a8eefdaba46d42fe131cb2755b7ccede50623b` | 43,167 |
| `sql/20261219235500_cognitive_ai_integration_v1_rollback.sql` | `5ac8692705b6e8872eb26dce42e70c7db7250241` | `80000df71732d82f05079aa6f264d09e282a31aac7a8c8197786a7c9b32f0961` | 543 |
| `cognitive-synthesis.ts` | `c4ee5fc4154f7aaea095377fccf606b40a03abc3` | `456dc49339fb2f458e98dd3b284b6b66e388c115a8592116d6467a302633d3ec` | 12,474 |
| `cognitive-tools.ts` | `177228204e8f5ac24b95dd2f0457731e04b50639` | `e7a43cde04e4d94a25a6505a2989b57dd1bb1ad6007958ba154c957fafd721a1` | 20,335 |
| `memory-tools.ts` (+6/-0 additive wire) | `316b543d3cf9ff282f0421ca1b11ee30776879ec` | `da9753a6caa7fd4ac1c3579286b53a2181db26ffc2a37d190c357047022aa92c` | 54,058 |
| `tests/cognitive_test.ts` | `7c8251f39d20c1067582e32b552d95cc8af25f44` | `5c1a627474f9664c20ff5142a016788aabb2da30c6613ff379b2050faee9f5b4` (local) | 16,199 (repo) |

### Production Promotion & Rollback Procedure (Pending Owner Approval)
1. **Owner & ChatGPT Review**: Review branch `antigravity/cognitive-ai-integration` and this report.
2. **Apply Additive SQL**: Run `sql/20261219235500_cognitive_ai_integration_v1.sql` on `nsproduction` (strictly additive; zero existing tables or functions altered).
3. **Deploy MCP Server**: Merge/deploy `antigravity/cognitive-ai-integration` to `neuralsync-mcp` and allowlist `cognitive_context`, `cognitive_preserve`, `cognitive_verify` in client tool policies (including Antigravity).
4. **Live Smoke Qualification**: Run one read-only `cognitive_context` call on Antigravity, ChatGPT, and Codex against `viralbrain` and one bounded `cognitive_preserve` + `cognitive_verify` + cross-AI reuse cycle on a real work task (and Claude once `aaa27b31` auth is established).
5. **Instant Rollback**: Run `sql/20261219235500_cognitive_ai_integration_v1_rollback.sql` and revert the 6-line wire in `memory-tools.ts`. Zero schema or data impact.
