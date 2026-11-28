# Isolated Persistent Memory chat qualification

This package connects the existing NeuralSynch continuity tools to the approved isolated Phase B service. It contains one workflow skill, portable Agent Plugins 1.0 manifests and compatible CLI manifests. It does not install a worker, capture transcripts, activate learning, change funding or modify the original NeuralSynch connections.

The exact qualification endpoint is:
`https://ns-session-qualification--reviewsession-task-phase.davidahagen-tech.deno.net/mcp`

OAuth belongs to the host's normal connection flow. Enter credentials only on the verified NeuralSynch consent page. The package contains no credential and never reads a host-private authentication cache. Existing connections must be preserved.

For ChatGPT, refresh the tool inventory of the existing isolated Phase B connection if the host supports it. A successful refreshed connection must expose `continuity_resume`, `continuity_projects`, `continuity_update` and `continuity_checkpoint`. Creating or reconnecting a custom MCP plugin may require fresh personal OAuth consent; that release action has not been requested by this package. A local plugin package does not by itself install a web-chat connector.

For ordinary Claude chat, the same remote service is configured through its custom-connector flow. The separate `claude-chat-skill.zip` is a workflow skill upload, not a connector or credential. It is usable only after the continuity tools are actually available. Claude Code's `.claude-plugin` manifest does not install a Claude web-chat connector.

After the intended chat host is connected, use: “Continue my work on Persistent Memory.” Inspect its returned project, current version and next action. A second authorized host must recover the same state without a handoff document or a canonical session UUID. A material checkpoint should become visible in both hosts; reads should not create sessions or increment the state version. An old version must be rejected on a concurrent write. Do not use paid capabilities or LIVE for this check.

This is cued chat continuity. Actual ordinary-chat delivery remains unqualified. Automatic CLI hooks have separate trust and managed-policy requirements and are intentionally absent from this package. The current account scope must come from the connection or an explicit authorized choice; the package does not embed the Owner's tenant, account, or project data.

This is a private engineering candidate, not a directory submission. Public listing metadata, branding, privacy links and distribution licensing require their existing approved sources; this package does not invent them.

Packaging references checked 2026-11-27:
- https://developers.openai.com/plugins/build/plugins
- https://agent-plugins.org/schemas/1.0.0/plugin.schema.json
- https://agent-plugins.org/schemas/1.0.0/mcp.schema.json
- https://code.claude.com/docs/en/plugins/manifest-reference
- https://support.claude.com/en/articles/12512180-use-skills-in-claude
