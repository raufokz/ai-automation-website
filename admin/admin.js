/* Admin dashboard — AI Automation Services */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── Toast ─────────────────────────────────────────── */
let toastTimer;
function showToast(msg, isError = false) {
  const toast = $('#toast');
  toast.textContent = msg;
  toast.style.borderColor = isError ? 'rgba(255,138,138,.5)' : 'rgba(0,229,255,.4)';
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
}

/* ── API helper ────────────────────────────────────── */
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (res.status === 401) { showLogin(); throw new Error('auth_required'); }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}
const fmtTs = (iso) => { try { return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } };

/* ── Auth flow ─────────────────────────────────────── */
function showLogin() { $('#appView').hidden = true; $('#loginView').style.display = 'grid'; }
function showApp(email) {
  $('#loginView').style.display = 'none';
  $('#appView').hidden = false;
  $('#adminEmail').textContent = email || '';
  switchView('dashboard');
  checkDefaultPassword();
}

async function checkDefaultPassword() {
  try {
    const me = await api('/api/admin/me');
    $('#defaultPasswordWarning').hidden = !me.default_password;
  } catch { /* the login screen is already showing */ }
}
$('#fixPasswordBtn').addEventListener('click', () => {
  switchView('settings');
  $('#passwordForm').scrollIntoView({ behavior: 'smooth' });
});
$('#passwordForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (form.password.value !== form.confirm.value) { showToast('The new passwords do not match.', true); return; }
  try {
    await api('/api/admin/password', { method: 'POST', body: { current: form.current.value, password: form.password.value } });
    form.reset();
    $('#defaultPasswordWarning').hidden = true;
    showToast('Password changed.');
  } catch (err) { showToast(err.message, true); }
});

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#loginBtn'); const errEl = $('#loginError');
  errEl.textContent = ''; btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const data = await api('/api/admin/login', { method: 'POST', body: { email: $('#loginEmail').value.trim(), password: $('#loginPassword').value } });
    showApp(data.email);
  } catch (err) { errEl.textContent = err.message; } finally { btn.disabled = false; btn.textContent = 'Sign in'; }
});
$('#logoutBtn').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); showLogin(); });

/* ── View switching ────────────────────────────────── */
const loaders = { dashboard: loadDashboard, leads: loadLeads, whatsapp: loadWhatsApp, skills: loadSkills, workflows: loadWorkflows, reviews: loadReviews, services: () => loadResource('services'), plans: () => loadResource('plans'), faqs: () => loadResource('faqs'), case_studies: () => loadResource('case_studies'), settings: loadSettings, automation: loadAutomation };

function switchView(name) {
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  $$('#sideNav button[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  const load = loaders[name];
  if (load) load().catch((e) => showToast(e.message, true));
}
$('#sideNav').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-view]');
  if (btn) switchView(btn.dataset.view);
});
$$('.modal-backdrop').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));
$$('[data-close-modal]').forEach((b) => b.addEventListener('click', () => { $('#' + b.dataset.closeModal).hidden = true; }));

/* ══════════ DASHBOARD ══════════ */
async function loadDashboard() {
  const d = await api('/api/admin/dashboard');
  const fmt = (n) => '$' + Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
  $('#statGrid').innerHTML = [
    ['Total leads', d.total_leads, 'all time'],
    ['New this week', d.new_this_week, 'last 7 days'],
    ['Won', d.won, 'closed deals'],
    ['Open pipeline', fmt(d.pipeline_value), 'new + contacted + qualified'],
    ['WA messages', d.wa_messages_today, 'inbound, last 7 days'],
    ['Pending reviews', d.pending_reviews, 'human gate'],
  ].map(([label, value, sub]) => `<div class="stat-card"><div class="label">${label}</div><div class="value">${esc(value)}</div><div class="sub">${esc(sub)}</div></div>`).join('');

  const statuses = ['new', 'contacted', 'qualified', 'won', 'lost'];
  const max = Math.max(1, ...statuses.map((s) => d.by_status[s] || 0));
  $('#statusBars').innerHTML = statuses.map((s) => {
    const n = d.by_status[s] || 0;
    return `<div class="status-row"><span>${s}</span><div class="bar"><i style="width:${(n / max) * 100}%"></i></div><strong>${n}</strong></div>`;
  }).join('');

  $('#activityList').innerHTML = (d.recent_activity || []).map((a) => `<li>${esc(a.message)}<time>${esc(fmtTs(a.ts))}</time></li>`).join('') || '<li>No activity yet.</li>';

  $('#dashLeadsTable tbody').innerHTML = (d.recent_leads || []).map((l) => `
    <tr data-lead="${l.id}" style="cursor:pointer"><td>${esc(fmtTs(l.created_at))}</td><td><strong>${esc(l.name)}</strong><br><span style="color:var(--text-dim)">${esc(l.email)}</span></td><td>${esc(l.company)}</td><td><span class="status-pill st-${esc(l.status)}">${esc(l.status)}</span></td></tr>`).join('') || '<tr><td colspan="4">No leads yet — share the site!</td></tr>';
  $$('#dashLeadsTable tbody tr[data-lead]').forEach((tr) => tr.addEventListener('click', () => openLead(Number(tr.dataset.lead))));
  updatePills();
}

async function updatePills() {
  try {
    const [leads, reviews] = await Promise.all([
      api('/api/admin/leads?status=new'),
      api('/api/admin/reviews?status=pending'),
    ]);
    $('#leadsPill').textContent = leads.leads.length;
    $('#reviewsPill').textContent = reviews.reviews.length;
  } catch { /* ignore */ }
}

async function updateLeadsPill() { updatePills(); }

/* ══════════ LEADS ══════════ */
let leadFilter = { status: '', q: '' };
let currentLeadId = null;

async function loadLeads() {
  const params = new URLSearchParams();
  if (leadFilter.status) params.set('status', leadFilter.status);
  if (leadFilter.q) params.set('q', leadFilter.q);
  const data = await api('/api/admin/leads?' + params.toString());
  const rows = data.leads.map((l) => `
    <tr>
      <td>${esc(fmtTs(l.created_at))}</td>
      <td><strong>${esc(l.name)}</strong><br><span style="color:var(--text-dim);font-size:.78rem">${esc(l.email)}</span></td>
      <td>${esc(l.company)}</td>
      <td>${esc(l.team || '—')}</td>
      <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(l.bottleneck)}">${esc(l.bottleneck || '—')}</td>
      <td><input type="number" min="0" step="100" value="${Number(l.value) || 0}" data-value="${l.id}" style="width:96px;background:var(--navy-800);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:.3rem .4rem" /></td>
      <td><select class="status-select st-select" data-status-for="${l.id}">
        ${['new', 'contacted', 'qualified', 'won', 'lost'].map((s) => `<option value="${s}" ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}
      </select></td>
      <td><div class="row-actions">
        <button class="icon-btn" data-open-lead="${l.id}" title="Open">✎</button>
        <button class="icon-btn danger" data-del-lead="${l.id}" title="Delete">🗑</button>
      </div></td>
    </tr>`).join('');
  $('#leadsTable tbody').innerHTML = rows || '<tr><td colspan="8">No leads match this filter.</td></tr>';

  $$('[data-open-lead]').forEach((b) => b.addEventListener('click', () => openLead(Number(b.dataset.openLead))));
  $$('[data-del-lead]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this lead permanently?')) return;
    await api(`/api/admin/leads/${b.dataset.delLead}`, { method: 'DELETE' });
    showToast('Lead deleted.'); loadLeads();
  }));
  $$('.st-select').forEach((sel) => sel.addEventListener('change', async () => {
    await api(`/api/admin/leads/${sel.dataset.statusFor}`, { method: 'PUT', body: { status: sel.value } });
    showToast('Status updated.'); updateLeadsPill();
  }));
  $$('[data-value]').forEach((inp) => inp.addEventListener('change', async () => {
    await api(`/api/admin/leads/${inp.dataset.value}`, { method: 'PUT', body: { value: Number(inp.value) || 0 } });
    showToast('Deal value saved.');
  }));
}

$('#statusFilters').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-status]'); if (!btn) return;
  leadFilter.status = btn.dataset.status;
  $$('#statusFilters button').forEach((b) => b.classList.toggle('active', b === btn));
  loadLeads().catch((e) => showToast(e.message, true));
});
let searchTimer;
$('#leadSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { leadFilter.q = e.target.value.trim(); loadLeads().catch((err) => showToast(err.message, true)); }, 250);
});

async function openLead(id) {
  const { lead } = await api(`/api/admin/leads/${id}`);
  currentLeadId = id;
  $('#leadModalTitle').textContent = `${lead.name} — ${lead.company}`;
  $('#leadMeta').innerHTML = `<span><strong>${esc(lead.name)}</strong> · ${esc(lead.email)}</span><span>${esc(lead.company)} · team ${esc(lead.team || '—')} · source: ${esc(lead.source)}</span><span>Received ${esc(new Date(lead.created_at).toLocaleString())} · last update ${esc(new Date(lead.updated_at).toLocaleString())}</span>`;
  $('#leadStatus').value = lead.status;
  $('#leadValue').value = Number(lead.value) || 0;
  $('#leadNotes').value = lead.notes || '';
  $('#leadBottleneck').textContent = lead.bottleneck ? `Bottleneck: “${lead.bottleneck}”` : 'No bottleneck note provided.';
  $('#leadModal').hidden = false;
}
$('#saveLeadBtn').addEventListener('click', async () => {
  if (currentLeadId == null) return;
  await api(`/api/admin/leads/${currentLeadId}`, { method: 'PUT', body: { status: $('#leadStatus').value, value: Number($('#leadValue').value) || 0, notes: $('#leadNotes').value } });
  showToast('Lead saved.'); $('#leadModal').hidden = true; loadLeads(); updateLeadsPill();
});
$('#deleteLeadBtn').addEventListener('click', async () => {
  if (currentLeadId == null || !confirm('Delete this lead permanently?')) return;
  await api(`/api/admin/leads/${currentLeadId}`, { method: 'DELETE' });
  showToast('Lead deleted.'); $('#leadModal').hidden = true; loadLeads(); updateLeadsPill();
});
$('#resendAckBtn').addEventListener('click', async () => {
  if (currentLeadId == null) return;
  await api(`/api/admin/leads/${currentLeadId}/resend-ack`, { method: 'POST' });
  showToast('Acknowledgement email re-sent (or queued).');
});

/* ══════════ GENERIC CRUD ══════════ */
const RESOURCES = {
  services: { title: 'service', columns: [
      { key: 'icon', label: '', render: (r) => `<img src="/${esc(r.icon)}" alt="" width="40" height="40" style="border-radius:8px" onerror="this.src='/images/logo.png'" />` },
      { key: 'title', label: 'Title' }, { key: 'price', label: 'Price' }, { key: 'active', label: 'Live', render: livePill }],
    fields: [
      { key: 'icon', label: 'Icon path', type: 'text' }, { key: 'title', label: 'Title', type: 'text' },
      { key: 'blurb', label: 'Blurb', type: 'textarea', full: true },
      { key: 'price', label: 'Price', type: 'text' }, { key: 'price_sub', label: 'Price sub-line', type: 'text' },
      { key: 'sort', label: 'Sort order', type: 'number' }, { key: 'active', label: 'Visible on site', type: 'checkbox' },
    ] },
  plans: { title: 'plan', columns: [
      { key: 'name', label: 'Plan' }, { key: 'price', label: 'Price' }, { key: 'price_suffix', label: 'Suffix' },
      { key: 'featured', label: 'Featured', render: (r) => (r.featured ? '⭐' : '—') }, { key: 'active', label: 'Live', render: livePill }],
    fields: [
      { key: 'name', label: 'Plan name', type: 'text' }, { key: 'tagline', label: 'Tagline', type: 'text' },
      { key: 'price', label: 'Price', type: 'text' }, { key: 'price_suffix', label: 'Price suffix (e.g. "setup + $1,500/mo")', type: 'text' },
      { key: 'features', label: 'Features (one per line)', type: 'features', full: true },
      { key: 'cta', label: 'Button text', type: 'text' }, { key: 'sort', label: 'Sort order', type: 'number' },
      { key: 'featured', label: 'Highlight as most popular', type: 'checkbox' }, { key: 'active', label: 'Visible on site', type: 'checkbox' },
    ] },
  faqs: { title: 'FAQ', columns: [
      { key: 'question', label: 'Question' }, { key: 'sort', label: 'Sort' }, { key: 'active', label: 'Live', render: livePill }],
    fields: [
      { key: 'question', label: 'Question', type: 'text', full: true },
      { key: 'answer', label: 'Answer', type: 'textarea', full: true },
      { key: 'sort', label: 'Sort order', type: 'number' }, { key: 'active', label: 'Visible on site', type: 'checkbox' },
    ] },
  case_studies: { title: 'case study', columns: [
      { key: 'metric', label: 'Metric' }, { key: 'name', label: 'Client' }, { key: 'role', label: 'Role' }, { key: 'active', label: 'Live', render: livePill }],
    fields: [
      { key: 'metric', label: 'Metric (e.g. "68%")', type: 'text' }, { key: 'metric_label', label: 'Metric label', type: 'text' },
      { key: 'quote', label: 'Client quote', type: 'textarea', full: true },
      { key: 'name', label: 'Client name', type: 'text' }, { key: 'role', label: 'Role / company', type: 'text' },
      { key: 'avatar', label: 'Avatar image path', type: 'text' }, { key: 'sort', label: 'Sort order', type: 'number' },
      { key: 'active', label: 'Visible on site', type: 'checkbox' },
    ] },
};

function livePill(r) { return `<span class="status-pill ${r.active ? 'st-won' : 'st-lost'}">${r.active ? 'live' : 'hidden'}</span>`; }

async function loadResource(name) {
  const cfg = RESOURCES[name];
  const { items } = await api(`/api/admin/${name}`);
  const table = $(`#table-${name}`);
  table.querySelector('thead').innerHTML = `<tr>${cfg.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr>`;
  table.querySelector('tbody').innerHTML = items.map((r) => `
    <tr>${cfg.columns.map((c) => `<td>${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}
      <td><div class="row-actions">
        <button class="icon-btn" data-edit="${r.id}" title="Edit">✎</button>
        <button class="icon-btn danger" data-delete="${r.id}" title="Delete">🗑</button>
      </div></td></tr>`).join('') || `<tr><td colspan="${cfg.columns.length + 1}">Nothing here yet — add one.</td></tr>`;
  table.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(name, items.find((i) => i.id === Number(b.dataset.edit)))));
  table.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Delete this ${cfg.title}?`)) return;
    await api(`/api/admin/${name}/${b.dataset.delete}`, { method: 'DELETE' });
    showToast('Deleted.'); loadResource(name);
  }));
}

let editorCtx = null; // { resource, id }
function openEditor(name, item) {
  const cfg = RESOURCES[name];
  editorCtx = { resource: name, id: item ? item.id : null };
  $('#editorTitle').textContent = (item ? 'Edit ' : 'Add ') + cfg.title;
  $('#editorFields').innerHTML = cfg.fields.map((f) => {
    const v = item ? item[f.key] : (f.type === 'checkbox' ? true : '');
    const full = f.full ? ' style="grid-column:1/-1"' : '';
    if (f.type === 'textarea' || f.type === 'features') {
      const val = f.type === 'features' ? (Array.isArray(v) ? v.join('\n') : String(v || '')) : (v || '');
      return `<label${full}>${esc(f.label)}<textarea name="${f.key}" rows="${f.type === 'features' ? 6 : 3}">${esc(val)}</textarea></label>`;
    }
    if (f.type === 'checkbox') return `<label class="check-row"${full}><input type="checkbox" name="${f.key}" ${v ? 'checked' : ''} /> ${esc(f.label)}</label>`;
    return `<label${full}>${esc(f.label)}<input type="${f.type === 'number' ? 'number' : 'text'}" name="${f.key}" value="${esc(v ?? '')}" /></label>`;
  }).join('');
  $('#editorModal').hidden = false;
}

$('#editorForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cfg = RESOURCES[editorCtx.resource];
  const body = {};
  for (const f of cfg.fields) {
    const el = $(`#editorFields [name="${f.key}"]`);
    if (!el) continue;
    if (f.type === 'checkbox') body[f.key] = el.checked;
    else if (f.type === 'number') body[f.key] = Number(el.value) || 0;
    else if (f.type === 'features') body[f.key] = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else body[f.key] = el.value;
  }
  if (editorCtx.id) await api(`/api/admin/${editorCtx.resource}/${editorCtx.id}`, { method: 'PUT', body });
  else await api(`/api/admin/${editorCtx.resource}`, { method: 'POST', body });
  showToast('Saved. Live on the site now.');
  $('#editorModal').hidden = true;
  loadResource(editorCtx.resource);
});

$$('[data-add]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.add, null)));

/* ══════════ SETTINGS ══════════ */
const SETTINGS_FIELDS = [
  { key: 'hero_proof', label: 'Hero badge / proof line', full: true },
  { key: 'hero_line1', label: 'Hero — line 1' },
  { key: 'hero_highlight', label: 'Hero — gradient highlight' },
  { key: 'hero_sub', label: 'Hero — sub-copy', type: 'textarea', full: true },
  { key: 'stat_hours', label: 'Stat 1 value' }, { key: 'stat_hours_label', label: 'Stat 1 label' },
  { key: 'stat_roi', label: 'Stat 2 value' }, { key: 'stat_roi_label', label: 'Stat 2 label' },
  { key: 'stat_days', label: 'Stat 3 value' }, { key: 'stat_days_label', label: 'Stat 3 label' },
  { key: 'trust_logos', label: 'Trust bar logos (comma separated)', full: true },
  { key: 'section_kicker', label: 'Services kicker' }, { key: 'section_title', label: 'Services headline' },
  { key: 'cta_title', label: 'CTA headline' }, { key: 'cta_sub', label: 'CTA sub-copy', type: 'textarea', full: true },
  { key: 'contact_email', label: 'Public contact email' }, { key: 'contact_phone', label: 'Public phone' },
  { key: 'automation_webhook', label: 'Automation webhook URL (Zapier / Make / n8n)', full: true },
  { key: 'auto_ack', label: 'Send acknowledgement email to every new lead', type: 'checkbox' },
  { key: 'whatsapp_verify_token', label: 'WhatsApp webhook verify token' },
  { key: 'whatsapp_phone_number_id', label: 'WhatsApp phone number ID' },
  { key: 'whatsapp_access_token', label: 'WhatsApp access token (prefer META_ACCESS_TOKEN env)', type: 'password', full: true },
  { key: 'llm_model', label: 'LLM model (OpenAI-compatible)' },
  { key: 'llm_base_url', label: 'LLM base URL' },
  { key: 'confidence_threshold', label: 'Confidence threshold (0–1)', type: 'number', step: '0.01' },
];

async function loadSettings() {
  const s = await api('/api/admin/settings');
  $('#settingsForm').innerHTML = SETTINGS_FIELDS.map((f) => {
    const full = f.full ? ' class="full"' : '';
    if (f.type === 'checkbox') return `<label${full} class="check-row"><input type="checkbox" data-setting="${f.key}" ${s[f.key] === '1' ? 'checked' : ''} /> ${esc(f.label)}</label>`;
    if (f.type === 'textarea') return `<label${full}>${esc(f.label)}<textarea rows="2" data-setting="${f.key}">${esc(s[f.key] || '')}</textarea></label>`;
    const inputType = f.type === 'password' ? 'password' : (f.type === 'number' ? 'number' : 'text');
    const step = f.step ? ` step="${f.step}"` : '';
    return `<label${full}>${esc(f.label)}<input type="${inputType}"${step} data-setting="${f.key}" value="${esc(s[f.key] || '')}" /></label>`;
  }).join('');
}

async function saveSettings() {
  const body = {};
  $$('#settingsForm [data-setting]').forEach((el) => {
    body[el.dataset.setting] = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value;
  });
  await api('/api/admin/settings', { method: 'PUT', body });
  showToast('Settings saved — live site updated.');
}
$$('[data-save-settings]').forEach((b) => b.addEventListener('click', () => saveSettings().catch((e) => showToast(e.message, true))));

/* ══════════ AUTOMATION ══════════ */
async function loadAutomation() {
  const [logData, settings] = await Promise.all([api('/api/admin/automation/log'), api('/api/admin/settings')]);
  $('#webhookUrl').value = settings.automation_webhook || '';
  $('#webhookState').textContent = (settings.automation_webhook ? '● Webhook configured — every new lead will be POSTed there. ' : '○ No webhook set — leads will be stored only. ')
    + (logData.llm_configured ? 'LLM configured — AI steps use the live model.' : 'LLM: rule-based fallback (confidence 0.5 → sends go to Reviews).');
  $('#smtpState').textContent = logData.smtp_configured
    ? 'SMTP is configured (SMTP_HOST env) — acknowledgements are really sent.'
    : 'SMTP is NOT configured — acknowledgements are stored in the queue below. Set SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM to send real email.';

  $('#autoLogTable tbody').innerHTML = logData.log.map((r) => `
    <tr><td>${esc(fmtTs(r.ts))}</td><td>${esc(r.kind)}</td><td style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.detail)}">${esc(r.detail)}</td><td class="st-${esc(r.status)}">${esc(r.status)}</td></tr>`).join('') || '<tr><td colspan="4">No automation events yet.</td></tr>';

  $('#emailQueueTable tbody').innerHTML = logData.emails.map((r) => `
    <tr><td>${esc(fmtTs(r.ts))}</td><td>${esc(r.to_email)}</td><td>${esc(r.subject)}</td><td class="st-${esc(r.status)}">${esc(r.status)}</td></tr>`).join('') || '<tr><td colspan="4">No emails queued yet.</td></tr>';

  $('#jobsTable tbody').innerHTML = (logData.jobs || []).map((j) => `
    <tr><td>${esc(fmtTs(j.ts))}</td><td>${esc(j.kind)}</td><td class="st-${esc(j.status)}">${esc(j.status)}</td><td>${j.attempts}</td><td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(j.error || '')}">${esc(j.error || '—')}</td>
      <td>${j.status === 'failed' ? `<button class="icon-btn" data-retry-job="${j.id}" title="Retry">↻</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6">No jobs yet.</td></tr>';
  $$('[data-retry-job]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/jobs/${b.dataset.retryJob}/retry`, { method: 'POST' });
    showToast('Job re-queued.'); loadAutomation();
  }));
}

$('#saveWebhookBtn').addEventListener('click', async () => {
  await api('/api/admin/settings', { method: 'PUT', body: { automation_webhook: $('#webhookUrl').value.trim() } });
  showToast('Webhook saved.'); loadAutomation();
});
$('#testWebhookBtn').addEventListener('click', async () => {
  const btn = $('#testWebhookBtn'); btn.disabled = true;
  try {
    const r = await api('/api/admin/automation/test-webhook', { method: 'POST' });
    showToast(`Test event delivered — HTTP ${r.http_status}.`);
  } catch (err) { showToast(err.message, true); } finally { btn.disabled = false; loadAutomation(); }
});

$$('[data-refresh]').forEach((b) => b.addEventListener('click', () => {
  const map = { dashboard: loadDashboard, leads: loadLeads, whatsapp: loadWhatsApp, skills: loadSkills, workflows: loadWorkflows, reviews: loadReviews, automation: loadAutomation };
  const fn = map[b.dataset.refresh];
  if (fn) fn().catch((e) => showToast(e.message, true));
}));

/* ══════════ WHATSAPP CONSOLE ══════════ */
let waData = null;
let editingFlowId = null;

async function loadWhatsApp() {
  const d = await api('/api/admin/whatsapp/overview');
  waData = d;
  const num = (n) => Number(n || 0).toLocaleString();

  $('#waWorkspaces').innerHTML = d.workspaces.map((w) => {
    const pct = w.message_quota ? Math.min(100, Math.round((w.messages_used / w.message_quota) * 100)) : 0;
    return `<div class="ws-row">
      <div class="ws-head"><strong>${esc(w.name)}</strong><span class="status-pill ${w.active ? 'st-won' : 'st-lost'}">${w.active ? 'active' : 'off'}</span></div>
      <div class="ws-meta">${esc(w.plan)} · ${w.contacts} contacts · ${num(w.messages_used)} / ${num(w.message_quota)} messages</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="row-actions" style="margin-top:.45rem">
        <button class="icon-btn" data-reset-ws="${w.id}" title="Reset quota">↺</button>
        <button class="icon-btn danger" data-del-ws="${w.id}" title="Delete workspace">🗑</button>
      </div>
    </div>`;
  }).join('') || '<p class="hint">No workspaces yet.</p>';

  const options = d.workspaces.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
  $('#waSendWorkspace').innerHTML = options;
  $('#flowWorkspace').innerHTML = options;

  const wh = d.webhook;
  $('#waWebhook').innerHTML = `
    <div class="kv-row"><span>Cloud API</span><strong class="${wh.configured ? 'ok' : 'warn'}">${wh.configured ? 'configured' : 'queued mode'}</strong></div>
    <div class="kv-row"><span>App secret (HMAC)</span><strong class="${wh.app_secret_set ? 'ok' : 'warn'}">${wh.app_secret_set ? 'set' : 'missing'}</strong></div>
    <div class="kv-row"><span>Verify token</span><strong class="${wh.verify_token_set ? 'ok' : 'warn'}">${wh.verify_token_set ? 'set' : 'missing'}</strong></div>
    <div class="kv-row"><span>Last event</span><strong>${wh.last_event ? esc(fmtTs(wh.last_event)) : 'none yet'}</strong></div>
    <div class="kv-row"><span>Confidence gate</span><strong>${Number(d.confidence_threshold).toFixed(2)}</strong></div>`;

  $('#waContactsTable tbody').innerHTML = d.contacts.map((c) => `
    <tr data-contact="${c.id}" style="cursor:pointer">
      <td>${esc(c.phone)}</td><td>${esc(c.name || '—')}</td><td>${esc(c.tags || '[]')}</td>
      <td>${esc(fmtTs(c.last_seen))}</td></tr>`).join('')
    || '<tr><td colspan="4">No contacts yet. Send a message or fire the webhook.</td></tr>';
  $$('[data-contact]').forEach((tr) => tr.addEventListener('click', () => loadThread(Number(tr.dataset.contact))));

  $('#waFlows').innerHTML = d.flows.map((f) => `
    <div class="flow-row">
      <div><strong>${esc(f.name)}</strong> <span class="status-pill ${f.active ? 'st-won' : 'st-lost'}">${f.active ? 'live' : 'off'}</span></div>
      <div class="hint">Trigger: ${esc(((f.nodes && f.nodes.trigger && f.nodes.trigger.keywords) || []).join(', '))} · ${((f.nodes && f.nodes.actions) || []).length} actions</div>
      <div class="row-actions"><button class="icon-btn" data-edit-flow="${f.id}" title="Edit">✎</button><button class="icon-btn danger" data-del-flow="${f.id}" title="Delete">🗑</button></div>
    </div>`).join('') || '<p class="hint">No flows configured.</p>';

  $$('[data-reset-ws]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/workspaces/${b.dataset.resetWs}`, { method: 'PUT', body: { reset_quota: true } });
    showToast('Quota reset.'); loadWhatsApp();
  }));
  $$('[data-del-ws]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this workspace? Contacts and flows stay orphaned in the DB.')) return;
    await api(`/api/admin/workspaces/${b.dataset.delWs}`, { method: 'DELETE' });
    showToast('Workspace deleted.'); loadWhatsApp();
  }));
  $$('[data-edit-flow]').forEach((b) => b.addEventListener('click', () => {
    const flow = (waData.flows || []).find((f) => f.id === Number(b.dataset.editFlow));
    if (!flow) return;
    editingFlowId = flow.id;
    $('#flowName').value = flow.name;
    $('#flowWorkspace').value = String(flow.workspace_id);
    $('#flowNodes').value = JSON.stringify(flow.nodes, null, 2);
    $('#flowName').focus();
  }));
  $$('[data-del-flow]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this flow?')) return;
    await api(`/api/admin/flows/${b.dataset.delFlow}`, { method: 'DELETE' });
    showToast('Flow deleted.'); loadWhatsApp();
  }));
}

async function loadThread(contactId) {
  const { contact, messages } = await api(`/api/admin/whatsapp/thread/${contactId}`);
  $('#waThread').innerHTML = `
    <div class="thread-head"><strong>${esc(contact.name || contact.phone)}</strong><span>${esc(contact.phone)} · ${esc(contact.tags || '[]')}</span></div>
    <div class="thread-scroll">${messages.slice().reverse().map((m) => `
      <div class="thread-msg ${m.direction === 'in' ? 'in' : 'out'}">
        ${esc(m.body)}
        <small>${esc(fmtTs(m.ts))} · ${esc(m.status)}${m.needs_review ? ' · needs review' : ''}</small>
      </div>`).join('') || '<p class="hint">No messages yet.</p>'}</div>`;
}

$('#newWorkspaceForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target).entries());
  data.message_quota = Number(data.message_quota) || 500;
  await api('/api/admin/workspaces', { method: 'POST', body: data });
  showToast('Workspace created.'); e.target.reset(); loadWhatsApp();
});

$('#waSendForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    workspace_id: Number($('#waSendWorkspace').value),
    phone: $('#waSendPhone').value.trim(),
    body: $('#waSendBody').value.trim(),
  };
  try {
    const r = await api('/api/admin/whatsapp/send', { method: 'POST', body });
    $('#waSendState').textContent = r.status === 'sent'
      ? 'Sent via Meta Cloud API.'
      : 'Stored with status "queued" — Meta credentials are not configured.';
    showToast('Message status: ' + r.status);
    e.target.reset(); loadWhatsApp();
  } catch (err) { showToast(err.message, true); }
});

$('#flowTemplateBtn').addEventListener('click', () => {
  $('#flowNodes').value = JSON.stringify({
    trigger: { type: 'keyword', match: 'contains', keywords: ['pricing', 'catalog', 'demo'] },
    actions: [
      { type: 'reply', text: 'Thanks! Plans: Starter $4,500 one-time, Growth $9,500 + $1,500/mo, Enterprise custom. Want the free audit?' },
      { type: 'tag', tags: ['whatsapp', 'pricing-intent'] },
    ],
  }, null, 2);
});

$('#flowForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  let nodes;
  try { nodes = JSON.parse($('#flowNodes').value); }
  catch { showToast('Nodes JSON is invalid.', true); return; }
  const body = { name: $('#flowName').value.trim(), workspace_id: Number($('#flowWorkspace').value), nodes };
  try {
    if (editingFlowId) await api(`/api/admin/flows/${editingFlowId}`, { method: 'PUT', body });
    else await api('/api/admin/flows', { method: 'POST', body });
    showToast('Flow saved.'); editingFlowId = null; e.target.reset(); loadWhatsApp();
  } catch (err) { showToast(err.message, true); }
});

/* ══════════ SKILLS ══════════ */
async function loadSkills() {
  const { skills } = await api('/api/admin/skills');
  $('#skillsTable tbody').innerHTML = skills.map((s) => `
    <tr><td><strong>${esc(s.name)}</strong></td><td>${esc(s.description)}</td>
      <td>${s.requires_ai ? '🧠 yes' : '—'}</td>
      <td><code class="mono" style="font-size:.72rem">${esc(JSON.stringify(s.payload_schema))}</code></td>
      <td><span class="status-pill ${s.active ? 'st-won' : 'st-lost'}">${s.active ? 'active' : 'off'}</span></td></tr>`).join('')
    || '<tr><td colspan="5">No skills registered.</td></tr>';
}

$('#skillForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  let schema;
  try { schema = JSON.parse($('#skillSchema').value); }
  catch { showToast('Payload schema must be valid JSON.', true); return; }
  try {
    await api('/api/admin/skills', { method: 'POST', body: {
      name: $('#skillName').value.trim(),
      description: $('#skillDescription').value.trim(),
      payload_schema: schema,
      requires_ai: $('#skillAI').checked,
    } });
    showToast('Skill registered.'); e.target.reset(); loadSkills();
  } catch (err) { showToast(err.message, true); }
});

/* ══════════ WORKFLOWS ══════════ */
async function loadWorkflows() {
  const { workflows } = await api('/api/admin/workflows');
  const pill = (s) => s === 'active' ? 'st-won' : (s === 'rejected' ? 'st-lost' : 'st-contacted');
  $('#workflowsTable tbody').innerHTML = workflows.map((w) => `
    <tr><td><strong>${esc(w.name)}</strong><br><span class="hint">${esc((w.steps || []).map((s) => s.skill).join(' → '))}</span></td>
      <td>${(w.steps || []).length}</td>
      <td><span class="status-pill ${pill(w.status)}">${esc(w.status)}</span></td>
      <td>${esc(fmtTs(w.created_at))}</td>
      <td><div class="row-actions">
        ${w.status !== 'active' ? `<button class="icon-btn" data-approve-wf="${w.id}" title="Approve">✔</button>` : ''}
        ${w.status !== 'rejected' ? `<button class="icon-btn danger" data-reject-wf="${w.id}" title="Reject">✕</button>` : ''}
        <button class="icon-btn" data-toggle-wf="${w.id}" title="Toggle active">↻</button>
      </div></td></tr>`).join('') || '<tr><td colspan="5">No templates yet — submit a lead to create one.</td></tr>';

  $$('[data-approve-wf]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/workflows/${b.dataset.approveWf}/approve`, { method: 'POST' });
    showToast('Template approved — future matching leads reuse it.'); loadWorkflows();
  }));
  $$('[data-reject-wf]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/workflows/${b.dataset.rejectWf}/reject`, { method: 'POST' });
    showToast('Template rejected.'); loadWorkflows();
  }));
  $$('[data-toggle-wf]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/workflows/${b.dataset.toggleWf}/toggle`, { method: 'POST' });
    showToast('Template status toggled.'); loadWorkflows();
  }));
}

$('#importDagBtn').addEventListener('click', async () => {
  try {
    const r = await api('/api/admin/workflows/import-dag', { method: 'POST' });
    showToast(`Imported ${r.imported.length} DAG file(s).`); loadWorkflows();
  } catch (err) { showToast(err.message, true); }
});

/* ══════════ REVIEWS ══════════ */
async function loadReviews() {
  const { reviews } = await api('/api/admin/reviews?status=pending');
  $('#reviewsList').innerHTML = reviews.map((r) => {
    let payload = {};
    try { payload = JSON.parse(r.payload || '{}'); } catch { /* raw */ }
    const preview = payload.body || payload.note || JSON.stringify(payload).slice(0, 240);
    return `<div class="review-card">
      <div class="review-head"><span class="status-pill st-qualified">${esc(r.kind)}</span>
        <strong>confidence ${Number(r.confidence).toFixed(2)}</strong>
        <small>${esc(fmtTs(r.ts))}</small></div>
      <div class="bar"><i style="width:${Math.round(Number(r.confidence) * 100)}%"></i></div>
      <p class="review-body">${esc(preview)}</p>
      <div class="review-meta">${esc(payload.to || payload.phone || '')} ${payload.subject ? '· ' + esc(payload.subject) : ''}</div>
      <div class="row-actions"><button class="btn-primary" data-approve-review="${r.id}">Approve &amp; send</button>
        <button class="btn-ghost danger" data-reject-review="${r.id}">Reject</button></div>
    </div>`;
  }).join('') || '<div class="panel"><p class="hint">Queue is empty — no AI send is waiting for review.</p></div>';

  $$('[data-approve-review]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await api(`/api/admin/reviews/${b.dataset.approveReview}/approve`, { method: 'POST' });
      showToast('Approved — send status: ' + r.send_status); loadReviews(); updatePills();
    } catch (err) { showToast(err.message, true); }
  }));
  $$('[data-reject-review]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/reviews/${b.dataset.rejectReview}/reject`, { method: 'POST' });
    showToast('Rejected.'); loadReviews(); updatePills();
  }));
}

/* ══════════ BOOT ══════════ */
(async function init() {
  try {
    const me = await api('/api/admin/me');
    showApp(me.email);
  } catch {
    showLogin();
  }
})();
