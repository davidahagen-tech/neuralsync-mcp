// ============================================================================
// NeuralSynch KeenPrompt — Dual-Host Interactive MCP App Widget (v1)
//
// Supported Hosts (ONE canonical widget, zero external scripts, strict CSP):
//   1. Native ChatGPT (iPhone / Android / Web) via OpenAI Apps SDK (window.openai)
//      - Reads window.openai.toolOutput + listens to 'openai:set_globals'
//      - Syncs window.openai.theme ('light' | 'dark')
//      - Submits ONLY on deliberate subscriber Send via window.openai.sendFollowUpMessage()
//      - Logs 0-NUU interaction outcome via window.openai.callTool('keenprompt_outcome', ...)
//   2. Native Claude (iPhone / Android / Web / Desktop) & MCP Apps Hosts
//      (@modelcontextprotocol/ext-apps, io.modelcontextprotocol/ui, JSON-RPC 2.0)
//      - Performs ui/initialize (protocolVersion '2026-01-26') + ui/notifications/initialized
//      - Handles ui/notifications/tool-result, ui/notifications/host-context-changed,
//        ui/notifications/size-changed, and ui/resource-teardown
//      - Submits ONLY on deliberate subscriber Send via JSON-RPC ui/message
//      - Logs 0-NUU interaction outcome via JSON-RPC tools/call ('keenprompt_outcome')
//   3. Graceful Degraded / Copy-Only Fallback
//      - Preserves editable draft and provides 1-tap Copy if host lacks follow-up API
//
// Immutable Safety Invariants:
//   - NEVER auto-submits when a subscriber taps a suggestion card.
//   - NEVER silently overwrites unsent subscriber edits (Append / Replace / Cancel + Undo).
//   - NEVER executes innerHTML with untrusted prompt or model text (textContent only).
//   - Rejects stale / wrong-thread sends and closes cleanly on ui/resource-teardown.
// ============================================================================

export const KEENPROMPT_RESOURCE = {
  uri: "ui://neuralsynch/keenprompt-v1.html",
  name: "NeuralSynch KeenPrompt",
  description:
    "Interactive NeuralSynch KeenPrompt follow-up widget for ChatGPT and Claude. Shows 3 scored suggestions, populates an editable draft on tap (never auto-sends), protects unsent edits, and submits only when the subscriber explicitly clicks Send.",
  mimeType: "text/html;profile=mcp-app",
} as const;

export const KEENPROMPT_SKYBRIDGE_MIME = "text/html+skybridge" as const;

export interface KeenPromptResourceOptions {
  mimeType?: typeof KEENPROMPT_RESOURCE.mimeType | typeof KEENPROMPT_SKYBRIDGE_MIME;
  initialPayload?: Record<string, unknown> | null;
}

export function keenpromptResourceContents(options: KeenPromptResourceOptions = {}) {
  const mimeType = options.mimeType ?? KEENPROMPT_RESOURCE.mimeType;
  return {
    uri: KEENPROMPT_RESOURCE.uri,
    name: KEENPROMPT_RESOURCE.name,
    mimeType,
    text: renderKeenPromptWidgetHtml(options.initialPayload ?? null),
    _meta: {
      ui: {
        prefersBorder: true,
        csp: {
          connectDomains: [] as string[],
          resourceDomains: [] as string[],
        },
      },
      "openai/widgetPrefersBorder": true,
      "openai/widgetDescription":
        "Displays up to 3 NeuralSynch KeenPrompt scored suggestions inside an editable draft box. Selecting a suggestion never auto-sends; the subscriber edits if desired and explicitly taps Send.",
      "openai/widgetCSP": {
        connect_domains: [] as string[],
        resource_domains: [] as string[],
      },
    },
  };
}

export function renderKeenPromptWidgetHtml(
  initialPayload?: Record<string, unknown> | null,
): string {
  const bootstrapJson = initialPayload
    ? JSON.stringify(initialPayload).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")
    : "null";

  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>NeuralSynch KeenPrompt</title>
<style>
  :root, html[data-theme="light"] {
    --bg: #fbfaf2;
    --surface: #f6f1e4;
    --card: #ffffff;
    --card-hover: #fcfaf4;
    --card-selected: #f4ebd4;
    --ink: #0b2a4a;
    --ink-soft: #264362;
    --muted: #506379;
    --accent: #b9944c;
    --accent-strong: #9f7c37;
    --accent-ink: #0b2a4a;
    --send-bg: #0b2a4a;
    --send-ink: #fbfaf2;
    --border: rgba(11, 42, 74, 0.16);
    --border-strong: rgba(185, 148, 76, 0.65);
    --pill-bg: rgba(11, 42, 74, 0.06);
    --ok-bg: rgba(20, 118, 72, 0.11);
    --ok-ink: #115e3a;
    --warn-bg: rgba(180, 114, 18, 0.13);
    --warn-ink: #7a4a06;
    --err-bg: rgba(185, 45, 45, 0.12);
    --err-ink: #8f1d1d;
    --shadow: 0 2px 8px rgba(11, 42, 74, 0.06);
    --focus: #b9944c;
  }
  html[data-theme="dark"] {
    --bg: #101d2b;
    --surface: #142333;
    --card: #192b3e;
    --card-hover: #1f344b;
    --card-selected: #1b354b;
    --ink: #edf2f5;
    --ink-soft: #d2e0ea;
    --muted: #9eb4c8;
    --accent: #66e0ee;
    --accent-strong: #43cbd9;
    --accent-ink: #091722;
    --send-bg: #66e0ee;
    --send-ink: #091722;
    --border: rgba(102, 224, 238, 0.22);
    --border-strong: rgba(102, 224, 238, 0.72);
    --pill-bg: rgba(102, 224, 238, 0.10);
    --ok-bg: rgba(67, 203, 148, 0.16);
    --ok-ink: #8cf0c3;
    --warn-bg: rgba(240, 186, 74, 0.16);
    --warn-ink: #ffd479;
    --err-bg: rgba(244, 102, 102, 0.16);
    --err-ink: #ffaaaa;
    --shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
    --focus: #66e0ee;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    line-height: 1.42;
  }
  body { padding: 8px; }
  .shell {
    max-width: 680px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: nowrap;
    padding: 7px 10px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }
  .brand-mark {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    background: var(--send-bg);
    color: var(--send-ink);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 800;
    flex-shrink: 0;
  }
  .brand-title {
    font-size: 13.5px;
    font-weight: 800;
    letter-spacing: -0.01em;
    color: var(--ink);
    white-space: nowrap;
  }
  .brand-sub {
    font-size: 10.5px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .header-right {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    border: 1px solid var(--border);
    background: var(--pill-bg);
    color: var(--ink-soft);
    white-space: nowrap;
  }
  .pill-ok { background: var(--ok-bg); color: var(--ok-ink); border-color: transparent; }
  .pill-warn { background: var(--warn-bg); color: var(--warn-ink); border-color: transparent; }
  .theme-btn {
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--ink);
    border-radius: 999px;
    padding: 5px 10px;
    min-height: 30px;
    font-size: 11.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .meta-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 11.5px;
    color: var(--muted);
    padding: 0 2px;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .card {
    appearance: none;
    text-align: left;
    width: 100%;
    border: 1.5px solid var(--border);
    border-radius: 12px;
    background: var(--card);
    color: var(--ink);
    padding: 8px 10px;
    cursor: pointer;
    box-shadow: var(--shadow);
    transition: border-color 120ms ease, background-color 120ms ease, transform 80ms ease;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .card:hover { background: var(--card-hover); border-color: var(--border-strong); }
  .card:active { transform: scale(0.995); }
  .card[aria-pressed="true"] {
    background: var(--card-selected);
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .card-rank-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .rank-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 22px;
    padding: 0 6px;
    border-radius: 7px;
    background: var(--surface);
    border: 1px solid var(--border);
    font-size: 11px;
    font-weight: 800;
    color: var(--ink);
  }
  .cat-tag {
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .score-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 800;
    background: var(--ok-bg);
    color: var(--ok-ink);
  }
  .score-badge-warn {
    background: var(--warn-bg);
    color: var(--warn-ink);
  }
  .card-prompt {
    font-size: 13.25px;
    font-weight: 600;
    color: var(--ink);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.35;
  }
  .card-rationale {
    font-size: 11.25px;
    color: var(--muted);
    line-height: 1.32;
  }
  .subscores {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    font-size: 10.5px;
    color: var(--muted);
  }
  .subscore-chip {
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    white-space: nowrap;
  }
  .conflict-bar {
    border: 1.5px solid var(--accent);
    background: var(--warn-bg);
    color: var(--warn-ink);
    border-radius: 12px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 12.5px;
  }
  .conflict-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .draft-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .draft-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .draft-label {
    font-size: 11.5px;
    font-weight: 800;
    color: var(--ink);
  }
  .draft-hint {
    font-size: 10.5px;
    color: var(--muted);
  }
  textarea {
    width: 100%;
    min-height: 76px;
    max-height: 210px;
    resize: vertical;
    border-radius: 10px;
    border: 1.5px solid var(--border);
    background: var(--card);
    color: var(--ink);
    padding: 9px 11px;
    font: inherit;
    font-size: 16px;
    line-height: 1.38;
  }
  textarea:focus {
    outline: none;
    border-color: var(--focus);
    box-shadow: 0 0 0 2px rgba(185, 148, 76, 0.22);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .btn-send {
    flex: 1 1 140px;
    min-height: 44px;
    border: none;
    border-radius: 11px;
    padding: 9px 14px;
    font: inherit;
    font-size: 13.5px;
    font-weight: 800;
    background: var(--send-bg);
    color: var(--send-ink);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
  }
  .btn-send:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .btn-sec {
    min-height: 44px;
    border: 1px solid var(--border);
    border-radius: 11px;
    padding: 9px 12px;
    font: inherit;
    font-size: 12.5px;
    font-weight: 700;
    background: var(--card);
    color: var(--ink);
    cursor: pointer;
  }
  .btn-sec:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .btn-mini {
    min-height: 34px;
    border: 1px solid var(--border);
    border-radius: 9px;
    padding: 6px 11px;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    background: var(--card);
    color: var(--ink);
    cursor: pointer;
  }
  .btn-mini-primary {
    background: var(--send-bg);
    color: var(--send-ink);
    border-color: transparent;
  }
  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .status {
    font-size: 12px;
    padding: 7px 10px;
    border-radius: 10px;
    background: var(--card);
    border: 1px solid var(--border);
    color: var(--ink-soft);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .status[data-tone="ok"] { background: var(--ok-bg); color: var(--ok-ink); border-color: transparent; }
  .status[data-tone="warn"] { background: var(--warn-bg); color: var(--warn-ink); border-color: transparent; }
  .status[data-tone="err"] { background: var(--err-bg); color: var(--err-ink); border-color: transparent; }
  .empty-state {
    border: 1px dashed var(--border);
    border-radius: 12px;
    padding: 16px;
    font-size: 13px;
    color: var(--muted);
    background: var(--card);
    text-align: center;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
  }
</style>
</head>
<body>
<main class="shell" aria-label="NeuralSynch KeenPrompt Interactive Suggestions">
  <header class="header">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">&#10023;</span>
      <div>
        <div class="brand-title">NeuralSynch KeenPrompt</div>
        <div id="hostSubtitle" class="brand-sub">Tap a suggestion to edit &middot; never auto-sends</div>
      </div>
    </div>
    <div class="header-right">
      <span id="hostBadge" class="pill">Connected</span>
      <span id="nuuBadge" class="pill pill-ok" hidden></span>
      <button id="themeToggle" type="button" class="theme-btn" aria-label="Toggle Cream and Dark theme">Dark</button>
    </div>
  </header>

  <div id="metaBar" class="meta-bar" hidden>
    <span id="groundingInfo"></span>
    <span id="threadInfo"></span>
  </div>

  <section id="list" class="list" aria-label="Scored follow-up suggestions"></section>

  <section id="conflictBar" class="conflict-bar" hidden role="alertdialog" aria-label="Unsent edits conflict">
    <div id="conflictText">You have unsent edits in the draft box. Choose how to insert the tapped suggestion without losing your writing:</div>
    <div class="conflict-actions">
      <button id="conflictAppend" type="button" class="btn-mini btn-mini-primary">Append</button>
      <button id="conflictReplace" type="button" class="btn-mini">Replace</button>
      <button id="conflictCancel" type="button" class="btn-mini">Keep my draft</button>
    </div>
  </section>

  <section class="draft-panel" aria-label="Editable follow-up prompt">
    <div class="draft-label-row">
      <label for="draft" class="draft-label">Editable prompt before sending</label>
      <span class="draft-hint">Edit or dictate here &middot; deliberate Send only</span>
    </div>
    <textarea id="draft" rows="3" spellcheck="true" autocorrect="on" autocapitalize="sentences" autocomplete="off" enterkeyhint="done" placeholder="Tap any scored suggestion above to load it here, then edit or dictate before sending…"></textarea>
    <div class="actions">
      <button id="sendBtn" type="button" class="btn-send" disabled>Send to Chat</button>
      <button id="undoBtn" type="button" class="btn-sec" hidden>Undo</button>
      <button id="copyBtn" type="button" class="btn-sec" disabled>Copy</button>
    </div>
    <div id="status" class="status" role="status" aria-live="polite" data-tone="info">Waiting for NeuralSynch KeenPrompt suggestions…</div>
  </section>
</main>

<script>
(function () {
  const INITIAL_BOOTSTRAP = ${bootstrapJson};
  const listEl = document.getElementById('list');
  const draftEl = document.getElementById('draft');
  const sendBtn = document.getElementById('sendBtn');
  const undoBtn = document.getElementById('undoBtn');
  const copyBtn = document.getElementById('copyBtn');
  const statusEl = document.getElementById('status');
  const themeToggle = document.getElementById('themeToggle');
  const hostBadge = document.getElementById('hostBadge');
  const hostSubtitle = document.getElementById('hostSubtitle');
  const nuuBadge = document.getElementById('nuuBadge');
  const metaBar = document.getElementById('metaBar');
  const groundingInfo = document.getElementById('groundingInfo');
  const threadInfo = document.getElementById('threadInfo');
  const conflictBar = document.getElementById('conflictBar');
  const conflictAppend = document.getElementById('conflictAppend');
  const conflictReplace = document.getElementById('conflictReplace');
  const conflictCancel = document.getElementById('conflictCancel');

  const state = {
    payload: null,
    suggestions: [],
    selectedId: null,
    lastInsertedText: null,
    previousDraft: null,
    pendingConflictItem: null,
    sending: false,
    sentCount: 0,
    viewClosed: false,
    hostMode: 'standalone', // 'chatgpt-openai' | 'mcp-apps' | 'standalone'
    mcpReady: false,
    hostCapabilities: {},
    hostConversationKey: null,
    theme: 'light',
    manualTheme: false,
  };

  let rpcSeq = 0;
  const rpcPending = new Map();

  function setStatus(msg, tone) {
    statusEl.textContent = msg;
    statusEl.dataset.tone = tone || 'info';
  }

  function applyTheme(nextTheme, isManual) {
    const normalized = nextTheme === 'dark' ? 'dark' : 'light';
    if (!isManual && state.manualTheme) return;
    if (isManual) state.manualTheme = true;
    state.theme = normalized;
    document.documentElement.setAttribute('data-theme', normalized);
    themeToggle.textContent = normalized === 'dark' ? 'Cream' : 'Dark';
  }

  function notifySize() {
    if (state.viewClosed) return;
    const h = Math.min(Math.max(document.documentElement.scrollHeight, 280), 1080);
    try {
      if (typeof window.openai?.notifyIntrinsicHeight === 'function') {
        window.openai.notifyIntrinsicHeight(h);
      }
    } catch (_) {}
    if (state.mcpReady && window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/size-changed',
          params: { height: h },
        }, '*');
      } catch (_) {}
    }
  }

  function sendMcpNotification(method, params) {
    if (state.viewClosed || !window.parent || window.parent === window) return;
    window.parent.postMessage({ jsonrpc: '2.0', method, params }, '*');
  }

  function mcpRpc(method, params, timeoutMs) {
    if (state.viewClosed) return Promise.reject(new Error('Widget closed'));
    if (!window.parent || window.parent === window) {
      return Promise.reject(new Error('No parent MCP host'));
    }
    return new Promise((resolve, reject) => {
      const id = ++rpcSeq;
      const timer = setTimeout(() => {
        rpcPending.delete(id);
        reject(new Error('Host did not respond to ' + method));
      }, timeoutMs || 15000);
      rpcPending.set(id, { resolve, reject, timer });
      window.parent.postMessage({ jsonrpc: '2.0', id, method, params }, '*');
    });
  }

  function detectHostLabel() {
    if (state.hostMode === 'chatgpt-openai') return 'ChatGPT Native';
    if (state.hostMode === 'mcp-apps') {
      const name = String(state.hostCapabilities.hostName || state.payload?.platform || '').toLowerCase();
      if (name.includes('claude')) return 'Claude Native';
      if (name.includes('chatgpt')) return 'ChatGPT MCP';
      return 'MCP Host';
    }
    return 'Copy Fallback';
  }

  function sendButtonLabel() {
    if (state.sending) return 'Sending…';
    if (state.hostMode === 'chatgpt-openai') return 'Send to ChatGPT';
    if (state.hostMode === 'mcp-apps') {
      const name = String(state.hostCapabilities.hostName || state.payload?.platform || '').toLowerCase();
      if (name.includes('claude')) return 'Send to Claude';
      return 'Continue in Chat';
    }
    return 'Copy Prompt (No Direct Send)';
  }

  function extractPayload(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw._meta && raw._meta['neuralsynch/keenprompt']) {
      return raw._meta['neuralsynch/keenprompt'];
    }
    if (raw.structuredContent && typeof raw.structuredContent === 'object') {
      return raw.structuredContent;
    }
    if (Array.isArray(raw.suggestions) || typeof raw.revisedDraft === 'string' || typeof raw.composedPrompt === 'string') {
      return raw;
    }
    return null;
  }

  function normalizeSuggestions(payload) {
    if (!payload) return [];
    if (Array.isArray(payload.suggestions) && payload.suggestions.length > 0) {
      return payload.suggestions.slice(0, 3).map((s, idx) => {
        const promptText = String(s.promptText ?? s.prompt ?? '').trim();
        const scoreObj = (s.score && typeof s.score === 'object') ? s.score : null;
        const total = Number(scoreObj ? scoreObj.total : (s.score ?? 0));
        return {
          id: String(s.id || ('suggestion-' + (idx + 1))),
          rank: Number(s.rank || (idx + 1)),
          category: String(s.category || 'next_step').replaceAll('_', ' '),
          promptText,
          rationale: String(s.rationale || scoreObj?.explanation || ''),
          total: Number.isFinite(total) ? Math.round(total) : 0,
          necessity: scoreObj ? Math.round(Number(scoreObj.necessity ?? 0)) : null,
          contextContinuity: scoreObj ? Math.round(Number(scoreObj.contextContinuity ?? 0)) : null,
          missionAdvancement: scoreObj ? Math.round(Number(scoreObj.missionAdvancement ?? 0)) : null,
          hardCapApplied: scoreObj?.hardCapApplied || 'none',
        };
      }).filter((s) => s.promptText.length > 0);
    }
    if (typeof payload.revisedDraft === 'string' && payload.revisedDraft.trim()) {
      const scoreObj = payload.revisedScore || {};
      return [{
        id: String(payload.setId || 'improved-draft'),
        rank: 1,
        category: 'improved draft',
        promptText: payload.revisedDraft.trim(),
        rationale: String(payload.keyImprovement || 'Grounded improvement preserving your intent.'),
        total: Math.round(Number(scoreObj.total ?? 90)),
        necessity: Number.isFinite(Number(scoreObj.necessity)) ? Math.round(Number(scoreObj.necessity)) : null,
        contextContinuity: Number.isFinite(Number(scoreObj.contextContinuity)) ? Math.round(Number(scoreObj.contextContinuity)) : null,
        missionAdvancement: Number.isFinite(Number(scoreObj.missionAdvancement)) ? Math.round(Number(scoreObj.missionAdvancement)) : null,
        hardCapApplied: scoreObj.hardCapApplied || 'none',
      }];
    }
    if (typeof payload.composedPrompt === 'string' && payload.composedPrompt.trim()) {
      const scoreObj = payload.score || {};
      return [{
        id: String(payload.setId || 'composed-prompt'),
        rank: 1,
        category: 'composed prompt',
        promptText: payload.composedPrompt.trim(),
        rationale: Array.isArray(payload.assumptions) && payload.assumptions.length
          ? 'Assumptions: ' + payload.assumptions.join(' · ')
          : 'Grounded prompt composed for your active objective.',
        total: Math.round(Number(scoreObj.total ?? 90)),
        necessity: Number.isFinite(Number(scoreObj.necessity)) ? Math.round(Number(scoreObj.necessity)) : null,
        contextContinuity: Number.isFinite(Number(scoreObj.contextContinuity)) ? Math.round(Number(scoreObj.contextContinuity)) : null,
        missionAdvancement: Number.isFinite(Number(scoreObj.missionAdvancement)) ? Math.round(Number(scoreObj.missionAdvancement)) : null,
        hardCapApplied: scoreObj.hardCapApplied || 'none',
      }];
    }
    return [];
  }

  function isThreadStaleOrMismatched() {
    if (!state.payload) return null;
    if (state.payload.staleThread === true) {
      return 'This suggestion set belongs to an earlier turn. Request fresh KeenPrompt suggestions before sending.';
    }
    if (
      state.hostConversationKey &&
      state.payload.conversationKey &&
      state.hostConversationKey !== state.payload.conversationKey
    ) {
      return 'Thread mismatch blocked: suggestion set is bound to a different conversation (' +
        state.payload.conversationKey.slice(0, 24) + ').';
    }
    return null;
  }

  function syncControls() {
    const hasDraft = draftEl.value.trim().length > 0;
    const mismatch = isThreadStaleOrMismatched();
    hostBadge.textContent = detectHostLabel();
    sendBtn.textContent = sendButtonLabel();
    sendBtn.disabled = state.viewClosed || state.sending || !hasDraft || Boolean(mismatch);
    copyBtn.disabled = state.viewClosed || !hasDraft;
    undoBtn.hidden = state.previousDraft === null;
    undoBtn.disabled = state.viewClosed || state.sending;
    draftEl.disabled = state.viewClosed || state.sending;
    if (mismatch && hasDraft) {
      setStatus(mismatch, 'err');
    }
    notifySize();
  }

  function hideConflict() {
    state.pendingConflictItem = null;
    conflictBar.hidden = true;
    notifySize();
  }

  function applySuggestionIntoDraft(item, mode) {
    const current = draftEl.value;
    state.previousDraft = current;
    if (mode === 'append' && current.trim()) {
      draftEl.value = current.trimEnd() + '\\n\\n' + item.promptText;
    } else {
      draftEl.value = item.promptText;
    }
    state.selectedId = item.id;
    state.lastInsertedText = draftEl.value;
    hideConflict();
    renderCards();
    try { draftEl.focus({ preventScroll: true }); } catch (_) { draftEl.focus(); }
    setStatus(
      mode === 'append'
        ? 'Appended suggestion #' + item.rank + ' to your draft. Edit if desired, then tap ' + sendButtonLabel() + '.'
        : 'Loaded suggestion #' + item.rank + ' into the editable box (not sent). Personalize if desired, then tap ' + sendButtonLabel() + '.',
      'info'
    );
    syncControls();
  }

  function handleSuggestionPick(item) {
    if (state.viewClosed || state.sending) return;
    const current = draftEl.value;
    const trimmed = current.trim();
    const hasUnsentManualEdit =
      trimmed.length > 0 &&
      current !== item.promptText &&
      current !== state.lastInsertedText;

    // ZERO AUTO-SEND INVARIANT: tapping a suggestion NEVER invokes sendFollowUpMessage or ui/message.
    if (hasUnsentManualEdit) {
      state.pendingConflictItem = item;
      conflictBar.hidden = false;
      setStatus('Unsent edits protected. Choose Append, Replace, or Keep my draft.', 'warn');
      notifySize();
      return;
    }
    applySuggestionIntoDraft(item, 'replace');
  }

  function renderCards() {
    listEl.replaceChildren();
    if (!state.suggestions.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = state.payload
        ? 'No eligible suggestions were returned for this turn (0 NUU charged).'
        : 'KeenPrompt is ready. Ask your AI for KeenPrompt suggestions to load 3 scored follow-ups here.';
      listEl.appendChild(empty);
      return;
    }
    state.suggestions.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'card';
      btn.dataset.suggestionId = item.id;
      btn.setAttribute('aria-pressed', String(state.selectedId === item.id));

      const top = document.createElement('div');
      top.className = 'card-top';

      const rankWrap = document.createElement('span');
      rankWrap.className = 'card-rank-wrap';
      const rank = document.createElement('span');
      rank.className = 'rank-badge';
      rank.textContent = '#' + item.rank;
      const cat = document.createElement('span');
      cat.className = 'cat-tag';
      cat.textContent = item.category;
      rankWrap.append(rank, cat);

      const score = document.createElement('span');
      score.className = item.total >= 75 ? 'score-badge' : 'score-badge score-badge-warn';
      score.textContent = item.total + '/100';
      top.append(rankWrap, score);

      const promptEl = document.createElement('div');
      promptEl.className = 'card-prompt';
      promptEl.textContent = item.promptText;

      btn.append(top, promptEl);

      if (item.rationale) {
        const rat = document.createElement('div');
        rat.className = 'card-rationale';
        rat.textContent = item.rationale;
        btn.appendChild(rat);
      }

      if (item.necessity !== null && item.contextContinuity !== null && item.missionAdvancement !== null) {
        const sub = document.createElement('div');
        sub.className = 'subscores';
        const parts = [
          'Need ' + item.necessity,
          'Context ' + item.contextContinuity,
          'Mission ' + item.missionAdvancement,
        ];
        for (const text of parts) {
          const chip = document.createElement('span');
          chip.className = 'subscore-chip';
          chip.textContent = text;
          sub.appendChild(chip);
        }
        btn.appendChild(sub);
      }

      btn.addEventListener('click', () => handleSuggestionPick(item));
      listEl.appendChild(btn);
    });
  }

  function renderMeta() {
    const p = state.payload;
    if (!p) {
      nuuBadge.hidden = true;
      metaBar.hidden = true;
      return;
    }
    const nuuCharged = typeof p.nuuCharged === 'number' ? p.nuuCharged : 0;
    const isReplay = p.idempotentReplay === true;
    const grounded = p.grounded !== false;
    nuuBadge.hidden = false;
    if (!grounded) {
      nuuBadge.className = 'pill pill-warn';
      nuuBadge.textContent = 'Unpersonalized · 0 NUU';
    } else if (isReplay) {
      nuuBadge.className = 'pill pill-ok';
      nuuBadge.textContent = 'Cached Replay · 0 NUU';
    } else {
      nuuBadge.className = 'pill pill-ok';
      nuuBadge.textContent = 'Grounded · ' + nuuCharged + ' NUU';
    }

    const parts = [];
    if (p.sourcesUsed && typeof p.sourcesUsed === 'object') {
      const s = p.sourcesUsed;
      parts.push(
        'Bank ' + (s.cognitiveBankRecords || 0) +
        ' · Canons ' + (s.governingDecisions || 0) +
        ' · 30/30/40'
      );
    } else {
      parts.push(grounded ? 'NeuralSynch Intelligence · 30/30/40' : 'Offline fallback · 0 NUU');
    }
    if (typeof p.remainingNuu === 'number') {
      parts.push(p.remainingNuu + ' NUU left');
    }
    groundingInfo.textContent = parts.join(' · ');
    threadInfo.textContent = p.replyTurnDigest
      ? 'Turn ' + String(p.replyTurnDigest).slice(0, 10)
      : '';
    metaBar.hidden = false;
  }

  function applyToolPayload(raw) {
    if (state.viewClosed) return;
    const parsed = extractPayload(raw);
    if (!parsed) return;
    const isNewTurn =
      !state.payload ||
      state.payload.replyTurnDigest !== parsed.replyTurnDigest ||
      state.payload.conversationKey !== parsed.conversationKey;
    state.payload = parsed;
    state.suggestions = normalizeSuggestions(parsed);
    if (isNewTurn) {
      state.selectedId = null;
      hideConflict();
    }
    renderMeta();
    renderCards();
    if (state.suggestions.length > 0) {
      setStatus(
        '30/30/40 scored suggestions ready. Tap any card to edit it below — nothing sends until you tap ' + sendButtonLabel() + '.',
        'info'
      );
    } else {
      setStatus('No eligible suggestions returned for this turn (0 NUU charged).', 'warn');
    }
    syncControls();
  }

  async function recordOutcomeBestEffort(finalPrompt) {
    const suggestionId = state.selectedId || state.suggestions[0]?.id;
    if (!suggestionId) return;
    const interaction =
      state.lastInsertedText !== null && finalPrompt === state.lastInsertedText.trim()
        ? 'selected'
        : 'edited_before_send';
    const args = {
      suggestion_id: suggestionId,
      interaction,
      verified_outcome: 'unknown',
    };
    try {
      if (state.hostMode === 'chatgpt-openai' && typeof window.openai?.callTool === 'function') {
        await window.openai.callTool('keenprompt_outcome', args);
      } else if (state.hostMode === 'mcp-apps' && state.mcpReady) {
        await mcpRpc('tools/call', { name: 'keenprompt_outcome', arguments: args }, 5000);
      }
    } catch (_) {
      // Outcome logging is 0-NUU telemetry and must never block or fail subscriber delivery.
    }
  }

  async function copyDraftToClipboard(prompt) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(prompt);
        return true;
      }
    } catch (_) {}
    try {
      draftEl.focus();
      draftEl.select();
      return document.execCommand('copy');
    } catch (_) {
      return false;
    }
  }

  async function handleExplicitSend() {
    if (state.viewClosed || state.sending) return;
    const prompt = draftEl.value.trim();
    if (!prompt) return;
    const mismatch = isThreadStaleOrMismatched();
    if (mismatch) {
      setStatus(mismatch, 'err');
      syncControls();
      return;
    }

    state.sending = true;
    hideConflict();
    syncControls();

    try {
      if (state.hostMode === 'chatgpt-openai' && typeof window.openai?.sendFollowUpMessage === 'function') {
        setStatus('Sending your edited prompt to this ChatGPT conversation…', 'info');
        await window.openai.sendFollowUpMessage({ prompt });
        state.sentCount += 1;
        void recordOutcomeBestEffort(prompt);
        draftEl.value = '';
        state.previousDraft = null;
        state.lastInsertedText = null;
        state.selectedId = null;
        renderCards();
        setStatus('Sent to your active ChatGPT conversation (turn #' + state.sentCount + ').', 'ok');
      } else if (state.hostMode === 'mcp-apps' && state.mcpReady) {
        setStatus('Sending your edited prompt to this conversation…', 'info');
        const res = await mcpRpc('ui/message', {
          role: 'user',
          content: [{ type: 'text', text: prompt }],
        });
        if (res && res.isError) {
          throw new Error(res.message || 'The host declined direct message submission.');
        }
        state.sentCount += 1;
        void recordOutcomeBestEffort(prompt);
        draftEl.value = '';
        state.previousDraft = null;
        state.lastInsertedText = null;
        state.selectedId = null;
        renderCards();
        setStatus('Sent to your active conversation (turn #' + state.sentCount + ').', 'ok');
      } else {
        const copied = await copyDraftToClipboard(prompt);
        setStatus(
          copied
            ? 'Direct send is unavailable in this host. Prompt copied to clipboard — paste into your chat composer.'
            : 'Direct send is unavailable in this host. Copy your edited prompt above and paste into your chat.',
          'warn'
        );
      }
    } catch (err) {
      const copied = await copyDraftToClipboard(prompt);
      setStatus(
        (err && err.message ? err.message : 'Host declined direct send.') +
          (copied ? ' Your edited draft is preserved and copied to clipboard.' : ' Your edited draft is preserved above.'),
        'warn'
      );
    } finally {
      state.sending = false;
      syncControls();
    }
  }

  // Event wiring
  themeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
  });

  draftEl.addEventListener('input', () => {
    if (!draftEl.value.trim()) hideConflict();
    syncControls();
  });
  draftEl.addEventListener('compositionend', () => {
    syncControls();
  });
  draftEl.addEventListener('change', () => {
    syncControls();
  });

  draftEl.addEventListener('keydown', (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter' && !sendBtn.disabled) {
      ev.preventDefault();
      void handleExplicitSend();
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (document.activeElement === draftEl) return;
    if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
      const idx = Number(ev.key) - 1;
      if (state.suggestions[idx]) {
        ev.preventDefault();
        handleSuggestionPick(state.suggestions[idx]);
      }
    }
  });

  conflictAppend.addEventListener('click', () => {
    if (state.pendingConflictItem) applySuggestionIntoDraft(state.pendingConflictItem, 'append');
  });
  conflictReplace.addEventListener('click', () => {
    if (state.pendingConflictItem) applySuggestionIntoDraft(state.pendingConflictItem, 'replace');
  });
  conflictCancel.addEventListener('click', () => {
    hideConflict();
    setStatus('Kept your existing draft unchanged.', 'info');
    draftEl.focus();
  });

  undoBtn.addEventListener('click', () => {
    if (state.previousDraft === null) return;
    draftEl.value = state.previousDraft;
    state.previousDraft = null;
    state.lastInsertedText = null;
    hideConflict();
    setStatus('Previous draft restored.', 'info');
    syncControls();
  });

  copyBtn.addEventListener('click', async () => {
    const prompt = draftEl.value.trim();
    if (!prompt) return;
    const copied = await copyDraftToClipboard(prompt);
    setStatus(copied ? 'Copied edited prompt to clipboard.' : 'Could not access clipboard; select and copy above.', copied ? 'ok' : 'warn');
  });

  sendBtn.addEventListener('click', () => {
    void handleExplicitSend();
  });

  // ---- Host Transport 1: OpenAI ChatGPT Apps SDK (window.openai) ----
  function syncOpenAiGlobals() {
    if (!window.openai) return false;
    state.hostMode = 'chatgpt-openai';
    hostSubtitle.textContent = 'ChatGPT active thread · tap to edit, never auto-sends';
    if (window.openai.theme === 'dark' || window.openai.theme === 'light') {
      applyTheme(window.openai.theme, false);
    }
    if (window.openai.conversationKey) {
      state.hostConversationKey = String(window.openai.conversationKey);
    }
    if (window.openai.toolOutput) {
      applyToolPayload(window.openai.toolOutput);
    }
    syncControls();
    return true;
  }

  window.addEventListener('openai:set_globals', (ev) => {
    const globals = ev?.detail?.globals;
    if (globals && typeof globals === 'object') {
      state.hostMode = 'chatgpt-openai';
      if (globals.theme === 'dark' || globals.theme === 'light') {
        applyTheme(globals.theme, false);
      }
      if (globals.conversationKey) {
        state.hostConversationKey = String(globals.conversationKey);
      }
      if (globals.toolOutput) {
        applyToolPayload(globals.toolOutput);
      }
    } else {
      syncOpenAiGlobals();
    }
  });

  // ---- Host Transport 2: Standard MCP Apps JSON-RPC 2.0 (Claude & MCP Hosts) ----
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return;
    const msg = event.data;
    if (!msg || msg.jsonrpc !== '2.0' || state.viewClosed) return;

    if (msg.id !== undefined && rpcPending.has(msg.id)) {
      const pending = rpcPending.get(msg.id);
      clearTimeout(pending.timer);
      rpcPending.delete(msg.id);
      if (msg.error) pending.reject(new Error(msg.error.message || 'MCP host error'));
      else pending.resolve(msg.result);
      return;
    }

    if (msg.method === 'ui/notifications/tool-result') {
      if (state.hostMode !== 'chatgpt-openai') {
        state.hostMode = 'mcp-apps';
      }
      if (msg.params?.isError) {
        setStatus('KeenPrompt suggestions unavailable for this turn (0 NUU charged).', 'warn');
      } else {
        applyToolPayload(msg.params);
      }
      return;
    }

    if (msg.method === 'ui/notifications/host-context-changed') {
      const hc = msg.params || {};
      const hostTheme = hc.theme || hc.colorScheme;
      if (hostTheme === 'dark' || hostTheme === 'light') applyTheme(hostTheme, false);
      if (hc.conversationKey) state.hostConversationKey = String(hc.conversationKey);
      syncControls();
      return;
    }

    if (msg.method === 'ui/resource-teardown') {
      state.viewClosed = true;
      state.mcpReady = false;
      for (const item of rpcPending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error('Widget closed'));
      }
      rpcPending.clear();
      hideConflict();
      setStatus('KeenPrompt view closed by host.', 'info');
      syncControls();
      if (msg.id !== undefined && window.parent && window.parent !== window) {
        window.parent.postMessage({ jsonrpc: '2.0', id: msg.id, result: {} }, '*');
      }
    }
  });

  // Initial theme detection + dynamic OS color-scheme sync
  try {
    if (window.matchMedia) {
      const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
      if (darkMq.matches) applyTheme('dark', false);
      if (typeof darkMq.addEventListener === 'function') {
        darkMq.addEventListener('change', (ev) => applyTheme(ev.matches ? 'dark' : 'light', false));
      }
    }
  } catch (_) {}

  // Boot sequence: prefer OpenAI Skybridge if present; otherwise perform MCP Apps handshake
  const hasOpenAi = syncOpenAiGlobals();
  if (hasOpenAi && typeof window.openai?.onToolOutput === 'function') {
    try {
      window.openai.onToolOutput((nextOutput) => applyToolPayload(nextOutput));
    } catch (_) {}
  }

  if (!hasOpenAi && window.parent && window.parent !== window) {
    mcpRpc('ui/initialize', {
      protocolVersion: '2026-01-26',
      appInfo: { name: 'NeuralSynch KeenPrompt', version: '1.0.0' },
      appCapabilities: { availableDisplayModes: ['inline'] },
    }, 4000).then((initResult) => {
      if (state.viewClosed) return;
      state.hostMode = 'mcp-apps';
      state.mcpReady = true;
      state.hostCapabilities = {
        ...(initResult?.hostCapabilities || {}),
        hostName: initResult?.hostInfo?.name || '',
      };
      const initTheme = initResult?.hostContext?.theme || initResult?.hostContext?.colorScheme;
      if (initTheme === 'dark' || initTheme === 'light') {
        applyTheme(initTheme, false);
      }
      if (initResult?.hostContext?.conversationKey) {
        state.hostConversationKey = String(initResult.hostContext.conversationKey);
      }
      hostSubtitle.textContent = detectHostLabel() + ' · tap to edit, never auto-sends';
      sendMcpNotification('ui/notifications/initialized', {});
      syncControls();
    }).catch(() => {
      // Host is a standalone preview or does not speak MCP Apps JSON-RPC 2.0
      syncControls();
    });
  }

  if (INITIAL_BOOTSTRAP) {
    applyToolPayload(INITIAL_BOOTSTRAP);
  } else {
    renderCards();
    syncControls();
  }
})();
</script>
</body>
</html>`;
}
