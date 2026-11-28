# Persistent Memory PM-1 — shared integration

The same `continuity_resume` and structured checkpoint contract serve connected ChatGPT/Claude conversations and the code-host hooks. No private Axiom dependency, transcript capture, model call, Bank admission or new authority store is introduced.

## Current qualification

The additive SQL is installed only in `ygonogordutcyjzftajk`, migration `20261128004325`. All seven installed function fingerprints match the tested local functions. Existing session, identity, writer guards and R55 fingerprints are unchanged. The paid qualification period remains revoked: 10,255,710 nanodollars settled, 175 NUU used, zero holds.

The MCP source and hooks are prepared, not deployed or activated. Tests use declared local auth/runtime ports and synthetic hook events. They do not establish successful OAuth, compulsory entry, host delivery, real learning application or commercial acceptance. The currently installed CLI versions are Claude Code 2.1.309 and Codex 0.169.0-alpha.11.1.

## One connection, one state

Normal manifests use the host's existing MCP OAuth connection, including its refresh lifecycle. They never extract tokens from host-private caches or maintain another credential store. `SessionStart` and `UserPromptSubmit` read the brief. `PreCompact` and `Stop` checkpoint already structured state with server-side replay protection. An unexpected process kill can lose an unrecorded material change; neither hook infers it from a transcript. The existing model records material changes through `continuity_update` during ordinary work, without an additional model request.

Render manifests with `python3 build_manifests.py --server <exact-configured-server-name> --client-id <authorized-tenant>`. The prepared Owner qualification profile selects `viralbrain` and the intended new isolated server name `neuralsynch_phase_b_qualification`; it does not replace either existing production Codex connection. A subscriber profile must use the subscriber's current authorized tenant; no tenant is guessed when multiple memberships exist.

The host must finish its normal OAuth/trust flow before activation. Claude Code skips MCP SessionStart at launch, so UserPromptSubmit supplies startup context. Codex can also start before MCP is connected. MCP failures may not block the host. Therefore these automatic hooks are not evidence of compulsory context entry; existing server-side authorization remains authoritative for protected NeuralSynch actions.

The separate `hooks/*-guarded.json` command profiles test fail-closed entry and compaction recovery using the existing S652 user-OAuth environment transport. They are isolated-only, not the default subscriber installation. Their fresh reads do not grant permission to a tool. They do not replace the existing CIE protected-action broker. No new credential is provisioned by this package. Stop/SessionEnd errors report an unconfirmed checkpoint without restarting the model. SessionEnd execution is host-budget-dependent and cannot be the sole durability mechanism.

## Ordinary ChatGPT and Claude

With the revised connector deployed and connected, use “Continue my work on Persistent Memory.” The model calls `continuity_resume` with `project_key: persistent-memory` (and the authorized tenant when needed). A registered project name or alias replaces a handoff document or carried UUID. If several projects are plausible, the tool returns a chooser. Ordinary chats do not expose compulsory lifecycle hooks; the honest acceptance level is cued continuity.

Resume, list and resource reads do not create or attach sessions. The first structured write attaches the provider conversation to the same principal's open project session. Writes require a stable request UUID and current version. Concurrent stale writes fail; reread before reconciling, never blindly retry with a new key. Projects do not close because one provider exits.

## Existing authority and CIE

Project state resolves governing references through the existing temporal authority resolver on every read. Proposed decisions stay proposed. No `ns_locked_decisions` schema or authority lineage is changed. Compact briefs contain the complete current Platform Canon runtime text and a bounded state excerpt; `detail: state` returns full state and governing-record pointers. Fetch the governing records before a protected action. Artifact pointers must be verified through existing custody. Content hashes are not delivery or learning-application receipts.

Ratified practice integration is not yet enabled: the existing subscriber `get` and cognitive-context reader both write activation/evidence receipts. Calling either from a read-only resume would break its contract. The current candidate reports that coverage explicitly. Personal subscriber integration must reuse its actual entitlement/origin gate; it is not silently redirected through organizational memberships. No funded window, learning grant or runner is activated.

## Reproduction and rollback

- `deno check main.ts`
- `deno test --allow-env --no-check tests/` from the MCP source root; transport fixtures do not call suppliers.
- `python3 tests/continuity/run.py` requires the preserved owning-function fixture exports and the existing local Unix socket. It creates a disposable UTF-8 database, including a real concurrent-write race and rollback/reinstall.
- `python3 integrations/persistent-memory/test_hook.py` exercises the shared command adapter without external network or a model.
- Hosted rollback: exact `supabase/rollback-pm1.sql` removes only the seven additive functions, retaining every state, project and session row. Restore the sealed MCP preimage and its verified prior build guard; disable only these plugin hooks. Do not alter auth sessions or funding.

No production deployment, new consent, hook activation or external code-review upload is implied by these commands. Those exact actions require the remaining release authorization specified by the issued PM-1 amendment.

## Provenance

`provenance/claude-mem` preserves Apache-2.0 LICENSE, NOTICE and the exact pinned compaction-marker source. `hook.py` documents the modified marker semantics. No Claude-Mem server, database or worker is installed. The transport and denial pattern is adapted from the preserved S652 `scripts/cie/host_entry.py`; the existing protected-action implementation remains intact.

Primary host contracts checked 2026-11-27: https://code.claude.com/docs/en/hooks and https://learn.chatgpt.com/docs/hooks. Actual host acceptance remains pending.
