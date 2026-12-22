// ============================================================================
// Optional Secondary Subscriber UI — Shrimp Task Manager-Inspired Open-Task
// & One-Click Assignment Confirmation Review (MCP App Resource Preview).
// ============================================================================

export const TASKMASTER_RESOURCE = {
  uri: "ui://neuralsynch/see2it-taskmaster",
  name: "See2It Taskmaster — Optional Open-Task Review",
  description:
    "Optional read-first open-task review and one-click assignment confirmation preview (Shrimp-inspired; candidate for Owner/ChatGPT design approval).",
  mimeType: "text/html;profile=mcp-app",
} as const;

export function renderTaskmasterHtml(initialPayload?: Record<string, unknown>): string {
  const bootstrapJson = initialPayload
    ? JSON.stringify(initialPayload).replace(/</g, "\\u003c")
    : "null";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>NeuralSynch See2It · Optional Open-Task Review</title>
<style>
  :root {
    --bg: #0b1220;
    --surface: #121b2e;
    --surface-2: #18243d;
    --border: rgba(148, 163, 184, 0.22);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --accent: #38bdf8;
    --radius: 12px;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.45;
    padding: 16px;
  }
  .shell { max-width: 920px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .banner {
    background: linear-gradient(135deg, rgba(56,189,248,0.12), rgba(234,179,8,0.08));
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 12px 14px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .banner-title { font-weight: 700; font-size: 15px; display: flex; align-items: center; gap: 8px; }
  .banner-sub { color: var(--muted); font-size: 12.5px; width: 100%; }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
    border: 1px solid var(--border);
    background: var(--surface-2);
  }
  .pill-ready { color: #86efac; border-color: rgba(34,197,94,0.4); background: rgba(34,197,94,0.12); }
  .pill-progress { color: #7dd3fc; border-color: rgba(56,189,248,0.4); background: rgba(56,189,248,0.12); }
  .pill-blocked { color: #fca5a5; border-color: rgba(239,68,68,0.4); background: rgba(239,68,68,0.12); }
  .pill-review { color: #fde047; border-color: rgba(234,179,8,0.4); background: rgba(234,179,8,0.12); }
  .pill-muted { color: var(--muted); }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; }
  .stat { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 10px 12px; }
  .stat-val { font-size: 20px; font-weight: 700; }
  .stat-lbl { font-size: 12px; color: var(--muted); }
  .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
  .tab { background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .tab[aria-selected="true"] { background: rgba(56,189,248,0.18); border-color: var(--accent); color: #e0f2fe; }
  .tab:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
  .card-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px; }
  .card-title { font-weight: 650; font-size: 14px; }
  .meta-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .reason { font-size: 12.5px; color: var(--muted); }
  details { border-top: 1px solid var(--border); padding-top: 8px; font-size: 12.5px; color: var(--muted); }
  summary { cursor: pointer; color: #cbd5e1; font-weight: 600; }
  .draft-box { border: 1px solid rgba(234,179,8,0.45); background: rgba(234,179,8,0.06); border-radius: var(--radius); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
  .status-bar { font-size: 12px; color: var(--muted); }
</style>
</head>
<body>
<main class="shell" aria-label="See2It Taskmaster Optional Open-Task Review">
  <header class="banner">
    <div class="banner-title">
      <span>NeuralSynch See2It · Open-Task Review</span>
      <span class="pill pill-muted">Optional Secondary View · Candidate Preview</span>
    </div>
    <span class="pill pill-ready">0 NUU · Read-First</span>
    <div class="banner-sub">
      One canonical See2It ledger. Saving an assignment records it only and never authorizes execution, spending, verification, or Owner acceptance.
    </div>
  </header>
  <section id="draft-section" hidden></section>
  <section class="stats" id="stats" aria-label="Ledger summary"></section>
  <nav class="tabs" role="tablist" aria-label="Task views" id="tabs"></nav>
  <section id="list" aria-live="polite"></section>
  <footer class="status-bar" role="status" id="status-bar">Ready.</footer>
</main>
<script>
const INITIAL = ${bootstrapJson};
const state = { tab: 'next', data: INITIAL };
function el(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) { if (k === 'class') node.className = v; else node.setAttribute(k, v); }
  if (text !== undefined) node.textContent = text;
  return node;
}
function statusPill(bucket, label) {
  const cls = bucket === 'eligible_ready' ? 'pill pill-ready'
    : bucket === 'in_progress' ? 'pill pill-progress'
    : bucket === 'awaiting_verification_or_acceptance' ? 'pill pill-review'
    : (bucket === 'blocked_explicit' || bucket === 'blocked_by_dependency' || bucket === 'uncertain_needs_reconciliation') ? 'pill pill-blocked'
    : 'pill pill-muted';
  return el('span', { class: cls }, label);
}
function renderTaskCard(t) {
  const card = el('article', { class: 'card' });
  const head = el('div', { class: 'card-head' });
  head.append(el('div', { class: 'card-title' }, t.title || 'Untitled task'));
  head.append(statusPill(t.readiness, (t.readiness || t.status || '').replaceAll('_', ' ')));
  card.append(head);
  const meta = el('div', { class: 'meta-row' });
  if (t.priority) meta.append(el('span', { class: 'pill pill-muted' }, t.priority));
  meta.append(el('span', { class: 'pill pill-muted' }, 'Executor: ' + (t.executor || 'Unassigned')));
  meta.append(el('span', { class: 'pill pill-muted' }, t.route_qualified ? 'Route verified' : 'Manual coordination'));
  meta.append(el('span', { class: 'pill pill-muted' }, 'v' + (t.version ?? 1) + ' · ' + (t.evidence_count ?? 0) + ' evidence'));
  card.append(meta);
  if (Array.isArray(t.rank_factors) && t.rank_factors.length) card.append(el('div', { class: 'reason' }, 'Why: ' + t.rank_factors.join(' · ')));
  if (Array.isArray(t.blockers) && t.blockers.length) {
    const det = el('details'); det.append(el('summary', null, 'Blockers & attention (' + t.blockers.length + ')'));
    for (const b of t.blockers) det.append(el('p', null, '[' + b.category + '] ' + b.summary));
    card.append(det);
  }
  const foot = el('details'); foot.append(el('summary', null, 'Task ID & metadata'));
  foot.append(el('p', null, 'ID: ' + t.id + ' · Project: ' + (t.project || '') + ' · Updated: ' + String(t.updated_at || '').slice(0, 10)));
  card.append(foot);
  return card;
}
function render() {
  const d = state.data;
  const stats = document.getElementById('stats'), tabs = document.getElementById('tabs'), list = document.getElementById('list'), draftSec = document.getElementById('draft-section');
  stats.replaceChildren(); tabs.replaceChildren(); list.replaceChildren(); draftSec.replaceChildren();
  if (!d) { list.append(el('div', { class: 'card' }, 'Call taskmaster_brief(mode="open_view") or taskmaster_prepare to load live See2It tasks.')); return; }
  const drafts = d.draft_id ? [d] : (Array.isArray(d.pending_drafts) ? d.pending_drafts : []);
  if (drafts.length > 0) {
    draftSec.hidden = false;
    for (const dr of drafts) {
      const box = el('div', { class: 'draft-box' });
      box.append(el('strong', null, 'Pending Draft Awaiting Explicit Confirmation (' + (dr.items?.length || dr.item_count || 0) + ' item(s))'));
      box.append(el('div', { class: 'reason' }, 'Goal: ' + (dr.goal_summary || '') + ' · Draft SHA: ' + String(dr.draft_sha256 || '').slice(0, 12)));
      for (const it of (dr.items || [])) box.append(el('div', { class: 'card' }, it.title + ' — Executor: ' + it.executor + ' (' + (it.priority || 'standard') + ')'));
      box.append(el('div', { class: 'reason' }, 'Confirm explicitly in conversation ("Save assignment") or cancel; saving never authorizes execution or acceptance.'));
      draftSec.append(box);
    }
  } else { draftSec.hidden = true; }
  const c = d.ledger_counts || {};
  for (const [val, lbl] of [[c.eligible_ready ?? 0, 'Ready Next'], [c.in_progress ?? 0, 'In Progress'], [c.blocked_or_attention ?? 0, 'Blocked / Attention'], [c.awaiting_owner_acceptance ?? 0, 'Awaiting Review'], [c.pending_unacknowledged_deliveries ?? 0, 'Unacked Deliveries']]) {
    const s = el('div', { class: 'stat' }); s.append(el('div', { class: 'stat-val' }, String(val))); s.append(el('div', { class: 'stat-lbl' }, lbl)); stats.append(s);
  }
  for (const [id, lbl] of [['next', 'Ready Next (' + (d.recommended_next?.length ?? 0) + ')'], ['progress', 'In Progress (' + (d.active_in_progress?.length ?? 0) + ')'], ['blocked', 'Blocked (' + (d.blocked_or_attention?.length ?? 0) + ')'], ['review', 'Awaiting Owner Review (' + (d.awaiting_owner_acceptance?.length ?? 0) + ')']]) {
    const btn = el('button', { class: 'tab', role: 'tab', 'aria-selected': String(state.tab === id) }, lbl);
    btn.onclick = () => { state.tab = id; render(); };
    tabs.append(btn);
  }
  const items = state.tab === 'next' ? (d.recommended_next || []) : state.tab === 'progress' ? (d.active_in_progress || []) : state.tab === 'blocked' ? (d.blocked_or_attention || []) : (d.awaiting_owner_acceptance || []);
  if (!items.length) list.append(el('div', { class: 'card' }, 'No tasks in this category.'));
  else for (const item of items) list.append(renderTaskCard(item));
  document.getElementById('status-bar').textContent = 'Canonical See2It ledger · Canons digest ' + String(d.governing_boundary?.platform_canons_sha256 || '').slice(0, 12) + ' · Zero provider calls.';
}
window.addEventListener('message', (ev) => {
  const msg = ev.data;
  const payload = msg?.params?._meta?.['neuralsynch/taskmaster']?.data || msg?.result?._meta?.['neuralsynch/taskmaster']?.data;
  if (payload) { state.data = payload; render(); }
});
render();
</script>
</body>
</html>`;
}
