/* SEO — site audits, page analyzer, keyword research, rank tracking and backlinks (Open-SEO style). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { st: null, pid: 0, audits: [], auditId: null, audit: null, groups: [], issue: '', poll: null, ideas: [] };
  var LOCS = [[2840, 'United States'], [2356, 'India'], [2826, 'United Kingdom'], [2124, 'Canada'], [2036, 'Australia'], [2276, 'Germany'], [2250, 'France'],
    [2724, 'Spain'], [2380, 'Italy'], [2076, 'Brazil'], [2484, 'Mexico'], [2528, 'Netherlands'], [2784, 'United Arab Emirates'], [2702, 'Singapore'], [2710, 'South Africa']];
  var LANGS = [['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese'], ['it', 'Italian'], ['nl', 'Dutch'], ['ar', 'Arabic']];
  var scoreColor = function (s) { return s >= 80 ? 'var(--success, #34d399)' : s >= 50 ? 'var(--amber)' : 'var(--danger)'; };
  var ring = function (s, sm) { s = Math.round(Number(s) || 0); return '<div class="score-ring' + (sm ? ' sm' : '') + '" style="--v:' + s + ';--c:' + scoreColor(s) + '"><b>' + s + '</b></div>'; };
  var num = function (v) { return v == null ? '—' : Number(v).toLocaleString(); };

  $$('.loc-sel').forEach(function (s) { s.innerHTML = LOCS.map(function (l) { return '<option value="' + l[0] + '">' + l[1] + '</option>'; }).join(''); });
  $$('.lang-sel').forEach(function (s) { s.innerHTML = LANGS.map(function (l) { return '<option value="' + l[0] + '">' + l[1] + '</option>'; }).join(''); });
  try { var lp = JSON.parse(localStorage.getItem('seo_loc') || 'null'); if (lp) $$('.loc-sel').forEach(function (s) { s.value = lp[0]; }), $$('.lang-sel').forEach(function (s) { s.value = lp[1]; }); } catch (e) {}
  function rememberLoc(loc, lang) { try { localStorage.setItem('seo_loc', JSON.stringify([loc, lang])); } catch (e) {} }

  function project() { return S.st.projects.find(function (p) { return p.id === S.pid; }) || null; }
  async function loadState() {
    S.st = await api('/api/apps/seo/state');
    if (!S.pid) S.pid = Number(localStorage.getItem('seo_pid')) || 0;
    if (S.pid && !project()) S.pid = 0;
    if (!S.pid && S.st.projects.length) S.pid = S.st.projects[0].id;
    $('#projSel').innerHTML = '<option value="0">Any URL (no site)</option>' + S.st.projects.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === S.pid ? ' selected' : '') + '>' + esc(p.name) + (p.last_score != null ? ' · ' + p.last_score : '') + '</option>';
    }).join('');
    $('#projSel').value = String(S.pid);
    var setup = S.st.dataforseo ? '' : App.setupNote('Keyword volumes, rankings and backlinks come from <b>DataForSEO</b> (pay-as-you-go API). Add your API login and password in');
    $('#kwSetup').innerHTML = $('#rkSetup').innerHTML = $('#blSetup').innerHTML = setup;
    onProject();
  }
  function onProject() {
    var p = project();
    try { localStorage.setItem('seo_pid', String(S.pid)); } catch (e) {}
    $('#delSite').hidden = !p;
    if (p) { $('#auditUrl').value = 'https://' + p.domain + '/'; $('#blDomain').value = p.domain; if (!$('#anUrl').value) $('#anUrl').value = 'https://' + p.domain + '/'; }
    $('#rkTitle').textContent = p ? 'Rankings for ' + p.domain : 'Rankings';
    loadAudits(); if (currentTab === 'ranks') loadRanks();
  }
  $('#projSel').addEventListener('change', function () { S.pid = Number(this.value); S.auditId = null; onProject(); });
  $('#addSite').addEventListener('click', async function () {
    var v = await App.form('Add a site', [{ name: 'domain', label: 'Domain', placeholder: 'example.com', required: true }, { name: 'name', label: 'Display name (optional)' }], 'Add site');
    if (!v) return;
    var r = await App.run(null, function () { return api('/api/apps/seo/projects', { method: 'POST', body: v }); }, 'Site added');
    if (r) { S.pid = r.id; await loadState(); }
  });
  $('#delSite').addEventListener('click', async function () {
    var p = project(); if (!p) return;
    if (!(await App.confirm('Remove ' + p.domain + ' with all of its audits and tracked keywords?', 'Remove site'))) return;
    if (await App.run(null, function () { return api('/api/apps/seo/projects/' + p.id, { method: 'DELETE' }); }, 'Site removed')) { S.pid = 0; try { localStorage.removeItem('seo_pid'); } catch (e) {} loadState(); }
  });

  /* ── audits ─────────────────────────────────────────── */
  async function loadAudits() {
    var d;
    try { d = await api('/api/apps/seo/audits' + (S.pid ? '?project_id=' + S.pid : '')); } catch (err) { App.toast(App.describe(err), true); return; }
    S.audits = d.audits;
    if (!S.auditId && S.audits.length) S.auditId = S.audits[0].id;
    renderAuditList();
    if (S.auditId) loadAudit(); else $('#auditDetail').innerHTML = '<div class="panel">' + App.empty('No audits yet', 'Enter a URL above and start your first crawl.', 'i-chart') + '</div>';
  }
  function renderAuditList() {
    $('#auditList').innerHTML = S.audits.length ? S.audits.map(function (a) {
      var host = a.start_url.replace(/^https?:\/\//, '').replace(/\/$/, '');
      return '<div class="list-row' + (a.id === S.auditId ? ' active' : '') + '" data-aid="' + a.id + '" style="cursor:pointer;align-items:center">' +
        (a.status === 'completed' ? ring(a.score, true) : '<div class="score-ring sm"><b>' + (a.status === 'failed' ? '!' : '…') + '</b></div>') +
        '<div class="grow"><strong class="ellipsis">' + esc(host) + '</strong><small>' + (a.status === 'completed' ? a.pages_crawled + (a.pages_crawled === 1 ? ' page · ' : ' pages · ') : esc(a.status) + ' · ') + App.ago(a.created_at) + '</small></div></div>';
    }).join('') : '<p class="text-sm text-muted" style="padding:16px 20px;margin:0">No audits yet.</p>';
  }
  $('#auditList').addEventListener('click', function (ev) { var r = ev.target.closest('[data-aid]'); if (r) { S.auditId = Number(r.dataset.aid); S.issue = ''; renderAuditList(); loadAudit(); } });
  $('#auditForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var url = $('#auditUrl').value.trim(); if (!url) { App.toast('Enter a URL to audit.', true); return; }
    var r = await App.run($('#auditBtn'), function () { return api('/api/apps/seo/audits', { method: 'POST', body: { url: url, project_id: S.pid || 0, max_pages: Number($('#auditMax').value) } }); }, 'Audit started');
    if (r) { S.auditId = r.id; S.issue = ''; loadAudits(); }
  });

  async function loadAudit() {
    clearTimeout(S.poll);
    var id = S.auditId, d;
    try { d = await api('/api/apps/seo/audits/' + id); } catch (err) { App.toast(App.describe(err), true); return; }
    if (id !== S.auditId) return;
    S.audit = d.audit; S.groups = d.groups;
    var a = d.audit;
    if (a.status === 'queued' || a.status === 'running') {
      $('#auditDetail').innerHTML = '<div class="panel"><div class="panel-body center" style="padding:50px 20px"><div class="spinner" style="margin:0 auto 14px"></div><h3 style="margin:0">' + (a.status === 'queued' ? 'Queued…' : 'Crawling ' + esc(a.start_url)) + '</h3>' +
        '<p class="text-muted">Up to ' + a.max_pages + ' pages. This page updates automatically.</p></div></div>';
      S.poll = setTimeout(function () { loadAudit(); refreshListQuiet(); }, 2500);
      return;
    }
    if (a.status === 'failed') {
      $('#auditDetail').innerHTML = '<div class="panel"><div class="panel-body"><div class="notice-strip"><span>Audit failed: ' + esc(a.error || 'unknown error') + '</span></div>' +
        '<button class="btn btn-sm btn-ghost mt-2" id="delAudit">Delete audit</button></div></div>';
      wireAuditButtons(); refreshListQuiet(); return;
    }
    var sm = a.summary || {}, sev = { error: 0, warning: 0, notice: 0 };
    S.groups.forEach(function (g) { sev[g.severity] += g.pages; });
    var check = function (ok, label) { return '<span class="row text-sm" style="gap:6px"><span style="color:' + (ok ? '#6ee7b7' : '#fca5a5') + '">' + (ok ? '✓' : '✗') + '</span>' + label + '</span>'; };
    var statuses = Object.keys(sm.statuses || {}).map(function (k) { return '<span class="sev-chip ' + (k[0] === '2' ? 'notice' : k[0] === '3' ? 'warning' : 'error') + '">' + esc(k) + ' × ' + sm.statuses[k] + '</span>'; }).join(' ');
    $('#auditDetail').innerHTML =
      '<div class="panel" style="margin-bottom:18px"><div class="panel-body row" style="gap:22px;flex-wrap:wrap;align-items:center">' + ring(a.score) +
      '<div class="grow" style="min-width:240px"><h3 style="margin:0 0 4px" class="ellipsis">' + esc(a.start_url) + '</h3><p class="text-sm text-muted" style="margin:0 0 10px">' + a.pages_crawled + (a.pages_crawled === 1 ? ' page' : ' pages') + ' crawled · finished ' + App.ago(a.finished_at) + '</p>' +
      '<div class="row" style="gap:14px;flex-wrap:wrap">' + check(sm.https, 'HTTPS') + check(sm.robots_txt, 'robots.txt') + check(sm.sitemap, 'XML sitemap') + '</div>' +
      '<div class="row mt-2" style="gap:6px;flex-wrap:wrap">' + statuses + '</div></div>' +
      '<div class="btn-row"><a class="btn btn-xs btn-ghost" href="/api/apps/seo/audits/' + a.id + '/export.csv">⬇ CSV</a><button class="btn btn-xs btn-ghost" id="reAudit">Run again</button><button class="icon-btn sm" id="delAudit" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div></div></div>' +
      '<div class="metric-grid"><div class="metric"><span>Errors</span><strong style="color:#fca5a5">' + sev.error + '</strong></div><div class="metric"><span>Warnings</span><strong style="color:#fcd34d">' + sev.warning +
      '</strong></div><div class="metric"><span>Notices</span><strong style="color:#93c5fd">' + sev.notice + '</strong></div><div class="metric"><span>Avg. response</span><strong>' + num(sm.avg_load_ms) + ' ms</strong></div></div>' +
      '<div class="grid grid-2" style="grid-template-columns:minmax(260px,1fr) 2fr;align-items:flex-start">' +
      '<div class="panel"><div class="panel-head"><h3>Issues</h3></div><div class="panel-body flush">' +
      '<div class="issue-row' + (!S.issue ? ' active' : '') + '" data-issue=""><span class="grow">All pages</span><span class="text-muted">' + a.pages_crawled + '</span></div>' +
      (S.groups.length ? S.groups.map(function (g) {
        return '<div class="issue-row' + (S.issue === g.code ? ' active' : '') + '" data-issue="' + g.code + '"><span class="sev ' + g.severity + '"></span><span class="grow">' + esc(g.label) + '</span><span class="text-muted">' + g.pages + '</span></div>';
      }).join('') : '<p class="text-sm" style="padding:14px 16px;margin:0;color:#6ee7b7">No issues found. 🎉</p>') +
      (sm.blocked_by_robots && sm.blocked_by_robots.length ? '<p class="text-xs text-muted" style="padding:10px 16px;margin:0">' + sm.blocked_by_robots.length + ' URL(s) skipped because robots.txt disallows them.</p>' : '') +
      '</div></div><div class="panel"><div class="panel-head"><h3 id="pagesTitle">Pages</h3></div><div class="panel-body flush"><div class="table-wrap" id="pagesTable"></div></div></div></div>';
    $$('#auditDetail [data-issue]').forEach(function (r) {
      r.addEventListener('click', function () { S.issue = r.dataset.issue; $$('#auditDetail [data-issue]').forEach(function (x) { x.classList.toggle('active', x === r); }); loadPages(); });
    });
    wireAuditButtons(); loadPages(); refreshListQuiet();
  }
  function wireAuditButtons() {
    var del = $('#delAudit');
    if (del) del.addEventListener('click', async function () {
      if (!(await App.confirm('Delete this audit and its page data?', 'Delete'))) return;
      if (await App.run(del, function () { return api('/api/apps/seo/audits/' + S.auditId, { method: 'DELETE' }); }, 'Audit deleted')) { S.auditId = null; loadAudits(); }
    });
    var again = $('#reAudit');
    if (again) again.addEventListener('click', async function () {
      var a = S.audit;
      var r = await App.run(again, function () { return api('/api/apps/seo/audits', { method: 'POST', body: { url: a.start_url, project_id: a.project_id || 0, max_pages: a.max_pages } }); }, 'Audit started');
      if (r) { S.auditId = r.id; S.issue = ''; loadAudits(); }
    });
  }
  async function refreshListQuiet() {
    try { var d = await api('/api/apps/seo/audits' + (S.pid ? '?project_id=' + S.pid : '')); S.audits = d.audits; renderAuditList(); } catch (e) { /* ignore */ }
  }
  async function loadPages() {
    var d;
    try { d = await api('/api/apps/seo/audits/' + S.auditId + '/pages' + (S.issue ? '?issue=' + encodeURIComponent(S.issue) : '')); } catch (err) { return; }
    S.pages = d.pages;
    var g = S.groups.find(function (x) { return x.code === S.issue; });
    $('#pagesTitle').textContent = g ? g.label + ' (' + d.pages.length + ')' : 'Pages (' + d.pages.length + ')';
    $('#pagesTable').innerHTML = d.pages.length ? '<table class="data"><thead><tr><th>URL</th><th>Status</th><th>Title</th><th>Words</th><th>Load</th><th>Issues</th></tr></thead><tbody>' + d.pages.map(function (p, i) {
      var path = p.url.replace(/^https?:\/\/[^/]+/, '') || '/';
      var worst = p.issues.reduce(function (w, code) { var s = (S.st.issues[code] || {}).severity; return s === 'error' ? 'error' : (s === 'warning' && w !== 'error') ? 'warning' : w || s; }, '');
      return '<tr class="clickable" data-pi="' + i + '"><td class="wrap" style="max-width:280px;overflow-wrap:anywhere">' + esc(path) + '</td><td><span class="sev-chip ' + (String(p.status_code)[0] === '2' ? 'notice' : 'error') + '">' + (p.status_code || 'ERR') + '</span></td>' +
        '<td class="wrap" style="max-width:260px">' + esc((p.title || '—').slice(0, 90)) + '</td><td>' + num(p.word_count) + '</td><td>' + num(p.load_ms) + ' ms</td><td>' + (p.issues.length ? '<span class="row" style="gap:6px"><span class="sev ' + (worst || 'notice') + '"></span>' + p.issues.length + '</span>' : '<span style="color:#6ee7b7">✓</span>') + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="text-muted" style="padding:16px 20px;margin:0">No pages.</p>';
    $$('#pagesTable [data-pi]').forEach(function (tr) { tr.addEventListener('click', function () { pageDialog(S.pages[Number(tr.dataset.pi)]); }); });
  }
  function issueListHtml(codes) {
    return codes.length ? codes.map(function (code) {
      var i = S.st.issues[code] || { severity: 'notice', label: code };
      return '<div class="row text-sm" style="padding:5px 0"><span class="sev-chip ' + i.severity + '">' + i.severity + '</span><span>' + esc(i.label) + '</span></div>';
    }).join('') : '<p class="text-sm" style="color:#6ee7b7;margin:0">No issues on this page.</p>';
  }
  function pageFacts(p) {
    var d = p.detail || {}, og = d.og || {};
    return '<dl class="kv">' +
      '<dt>URL</dt><dd><a href="' + esc(p.url) + '" target="_blank" rel="noopener nofollow">' + esc(p.url) + '</a></dd>' +
      (p.final_url && p.final_url !== p.url ? '<dt>Final URL</dt><dd>' + esc(p.final_url) + '</dd>' : '') +
      '<dt>Status</dt><dd>' + (p.status_code || 'failed') + (d.error ? ' · ' + esc(d.error) : '') + (d.redirects && d.redirects.length ? ' · ' + d.redirects.length + ' redirect(s)' : '') + '</dd>' +
      '<dt>Title</dt><dd>' + esc(p.title || '—') + ' <span class="text-muted">(' + (p.title || '').length + ' chars)</span></dd>' +
      '<dt>Description</dt><dd>' + esc(p.meta_description || '—') + ' <span class="text-muted">(' + (p.meta_description || '').length + ' chars)</span></dd>' +
      '<dt>H1</dt><dd>' + esc(p.h1 || '—') + (p.h1_count > 1 ? ' <span class="text-muted">(+' + (p.h1_count - 1) + ' more)</span>' : '') + '</dd>' +
      '<dt>Canonical</dt><dd>' + esc(p.canonical || '—') + '</dd>' +
      '<dt>Indexing</dt><dd>' + (p.noindex ? '<span style="color:#fca5a5">noindex</span>' : 'indexable') + '</dd>' +
      '<dt>Content</dt><dd>' + num(p.word_count) + ' words · ' + num(p.h2_count) + ' H2 · ' + App.bytes(p.size_bytes) + ' · ' + num(p.load_ms) + ' ms</dd>' +
      '<dt>Images</dt><dd>' + num(p.images_total) + ' total, ' + num(p.images_missing_alt) + ' without alt</dd>' +
      '<dt>Links</dt><dd>' + num(p.internal_links) + ' internal · ' + num(p.external_links) + ' external</dd>' +
      (d.lang !== undefined ? '<dt>Language</dt><dd>' + esc(d.lang || '—') + '</dd>' : '') +
      '<dt>Open Graph</dt><dd>' + (og['og:title'] ? esc(og['og:title']) : '<span class="text-muted">no og:title</span>') + (og['og:image'] ? ' · has image' : '') + '</dd>' +
      (d.jsonld != null ? '<dt>Structured data</dt><dd>' + (d.jsonld ? Number(d.jsonld) + ' JSON-LD block(s)' : 'none') + '</dd>' : '') +
      (d.broken && d.broken.length ? '<dt>Broken links</dt><dd>' + d.broken.slice(0, 10).map(function (b) { return esc(typeof b === 'string' ? b : (b.url + ' (' + b.status + ')')); }).join('<br>') + '</dd>' : '') +
      '</dl>';
  }
  function pageDialog(p) {
    App.show('Page details', '<div class="mb-3">' + issueListHtml(p.issues) + '</div>' + pageFacts(p), true);
  }

  /* ── analyzer ───────────────────────────────────────── */
  $('#anForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var url = $('#anUrl').value.trim(); if (!url) return;
    $('#anResult').innerHTML = '<div class="panel"><div class="panel-body center"><div class="spinner" style="margin:10px auto"></div></div></div>';
    var d = await App.run($('#anBtn'), function () { return api('/api/apps/seo/analyze', { method: 'POST', body: { url: url } }); });
    if (!d) { $('#anResult').innerHTML = ''; return; }
    var p = d.page;
    $('#anResult').innerHTML = '<div class="grid grid-2" style="grid-template-columns:minmax(280px,1fr) 2fr;align-items:flex-start">' +
      '<div class="panel"><div class="panel-body center">' + '<div style="display:flex;justify-content:center">' + ring(p.score) + '</div><p class="text-sm text-muted">On-page score</p></div>' +
      '<div class="panel-body" style="border-top:1px solid var(--line)">' + issueListHtml(p.issues) + '</div></div>' +
      '<div><div class="panel"><div class="panel-body">' + pageFacts(p) + '</div></div>' +
      (S.st.ai ? '<div class="panel mt-3"><div class="panel-head"><h3>✨ AI title & description ideas</h3></div><div class="panel-body"><div class="row" style="gap:8px"><input id="aiKw" class="sm" placeholder="Target keyword (optional)" maxlength="100" /><button class="btn btn-sm btn-soft" id="aiMetaBtn">Suggest</button></div><div id="aiMeta" class="mt-2"></div></div></div>' : '') +
      '</div></div>';
    var b = $('#aiMetaBtn');
    if (b) b.addEventListener('click', async function () {
      var r = await App.run(b, function () { return api('/api/apps/seo/ai-meta', { method: 'POST', body: { url: p.final_url || p.url, title: p.title, description: p.meta_description, h1: p.h1, keyword: $('#aiKw').value.trim() } }); });
      if (!r) return;
      App.refreshCredits();
      var list = function (label, items) {
        return '<h4 style="margin:12px 0 6px">' + label + '</h4>' + items.map(function (t) {
          return '<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="grow text-sm">' + esc(t) + ' <span class="text-muted text-xs">(' + t.length + ')</span></span><button type="button" class="btn btn-xs btn-ghost" data-copy="' + esc(t) + '">Copy</button></div>';
        }).join('');
      };
      $('#aiMeta').innerHTML = r.titles.length || r.descriptions.length ? list('Titles', r.titles) + list('Descriptions', r.descriptions) : '<pre class="text-sm" style="white-space:pre-wrap">' + esc(r.raw) + '</pre>';
      $$('#aiMeta [data-copy]').forEach(function (c) { c.addEventListener('click', function () { App.copy(c.dataset.copy); }); });
    });
  });

  /* ── keyword research ───────────────────────────────── */
  function spark(values, invert) {
    var v = (values || []).filter(function (x) { return x != null; });
    if (v.length < 2) return '<span class="text-muted text-xs">—</span>';
    var max = Math.max.apply(null, v), min = Math.min.apply(null, v), w = 84, h = 24, span = max - min || 1;
    var pts = v.map(function (x, i) { var y = (x - min) / span; if (invert) y = 1 - y; return (i / (v.length - 1) * w).toFixed(1) + ',' + (h - 2 - y * (h - 4)).toFixed(1); }).join(' ');
    return '<svg width="' + w + '" height="' + h + '" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="#22d3ee" stroke-width="1.6"/></svg>';
  }
  function kd(v) { if (v == null) return '—'; var c = v < 30 ? '#6ee7b7' : v < 60 ? '#fcd34d' : '#fca5a5'; return '<span style="color:' + c + ';font-weight:600">' + v + '</span>'; }
  $('#kwForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var seed = $('#kwSeed').value.trim(); if (!seed) return;
    rememberLoc($('#kwLoc').value, $('#kwLang').value);
    var d = await App.run($('#kwBtn'), function () { return api('/api/apps/seo/keywords/ideas', { method: 'POST', body: { keyword: seed, location_code: Number($('#kwLoc').value), language_code: $('#kwLang').value, limit: Number($('#kwLimit').value) } }); });
    if (!d) return;
    App.refreshCredits();
    S.ideas = d.items;
    $('#kwResult').innerHTML = d.items.length ? '<div class="panel"><div class="panel-head"><h3>' + d.items.length + ' keyword ideas</h3><div class="row" style="gap:6px"><button class="btn btn-xs btn-ghost" id="kwCsv">⬇ CSV</button><button class="btn btn-xs btn-primary" id="kwTrack">Track selected</button></div></div>' +
      '<div class="panel-body flush"><div class="table-wrap"><table class="data"><thead><tr><th><input type="checkbox" id="kwAll" /></th><th>Keyword</th><th>Volume</th><th>KD</th><th>CPC</th><th>Competition</th><th>Intent</th><th>12-mo trend</th></tr></thead><tbody>' +
      d.items.map(function (k, i) {
        return '<tr><td><input type="checkbox" data-ki="' + i + '" /></td><td class="wrap"><strong>' + esc(k.keyword) + '</strong></td><td>' + num(k.search_volume) + '</td><td>' + kd(k.difficulty) + '</td><td>' + (k.cpc != null ? '$' + Number(k.cpc).toFixed(2) : '—') +
          '</td><td>' + esc(k.competition_level || (k.competition != null ? Number(k.competition).toFixed(2) : '—')) + '</td><td>' + esc(k.intent || '—') + '</td><td>' + spark(k.trend) + '</td></tr>';
      }).join('') + '</tbody></table></div></div></div>' : '<div class="panel">' + App.empty('No ideas found', 'Try a broader seed keyword or another location.', 'i-search') + '</div>';
    var all = $('#kwAll'); if (all) all.addEventListener('change', function () { $$('#kwResult [data-ki]').forEach(function (c) { c.checked = all.checked; }); });
    var tr = $('#kwTrack'); if (tr) tr.addEventListener('click', async function () {
      var sel = $$('#kwResult [data-ki]:checked').map(function (c) { return S.ideas[Number(c.dataset.ki)]; });
      if (!sel.length) { App.toast('Tick the keywords you want to track.', true); return; }
      if (!S.pid) { App.toast('Choose or add a site (top right) to track rankings for.', true); return; }
      var r = await App.run(tr, function () { return api('/api/apps/seo/keywords', { method: 'POST', body: { project_id: S.pid, items: sel, location_code: Number($('#kwLoc').value), language_code: $('#kwLang').value } }); });
      if (r) App.toast(r.added + ' keyword(s) added to rank tracking for ' + project().domain);
    });
    var csv = $('#kwCsv'); if (csv) csv.addEventListener('click', function () {
      var rows = [['keyword', 'volume', 'difficulty', 'cpc', 'competition', 'intent']].concat(S.ideas.map(function (k) { return [k.keyword, k.search_volume, k.difficulty, k.cpc, k.competition_level || k.competition, k.intent]; }));
      var text = rows.map(function (r) { return r.map(function (x) { x = x == null ? '' : String(x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); }).join('\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = 'keywords-' + seed.replace(/\W+/g, '-') + '.csv'; a.click();
    });
  });

  /* ── rank tracking ──────────────────────────────────── */
  async function loadRanks() {
    if (!S.pid) { $('#rkTable').innerHTML = App.empty('Choose a site', 'Rank tracking works per site. Add or pick one at the top right.', 'i-chart'); return; }
    var d;
    try { d = await api('/api/apps/seo/keywords?project_id=' + S.pid); } catch (err) { App.toast(App.describe(err), true); return; }
    $('#rkCheck').textContent = 'Check rankings now' + (d.keywords.length ? ' (' + Math.min(20, d.keywords.length) + ' credits)' : '');
    $('#rkTable').innerHTML = d.keywords.length ? '<table class="data"><thead><tr><th>Keyword</th><th>Position</th><th>Change</th><th>History</th><th>Ranking URL</th><th>Volume</th><th>KD</th><th>Checked</th><th></th></tr></thead><tbody>' + d.keywords.map(function (k) {
      var h = k.history || [], prev = h.length > 1 ? h[h.length - 2].position : null;
      var change = '';
      if (k.position != null && prev != null && prev !== k.position) change = prev > k.position ? '<span style="color:#6ee7b7">▲ ' + (prev - k.position) + '</span>' : '<span style="color:#fca5a5">▼ ' + (k.position - prev) + '</span>';
      var loc = (LOCS.find(function (l) { return l[0] === k.location_code; }) || [0, k.location_code])[1];
      return '<tr><td class="wrap"><strong>' + esc(k.keyword) + '</strong><div class="text-xs text-muted">' + esc(loc) + ' · ' + esc(k.language_code) + '</div></td>' +
        '<td><strong>' + (k.position != null ? '#' + k.position : (k.last_checked ? '<span class="text-muted">100+</span>' : '—')) + '</strong></td><td>' + (change || '—') + '</td>' +
        '<td>' + spark(h.map(function (x) { return x.position == null ? 101 : x.position; }), true) + '</td>' +
        '<td class="wrap" style="max-width:220px;overflow-wrap:anywhere">' + (k.ranking_url ? '<a href="' + esc(k.ranking_url) + '" target="_blank" rel="noopener nofollow">' + esc(k.ranking_url.replace(/^https?:\/\/[^/]+/, '') || '/') + '</a>' : '—') + '</td>' +
        '<td>' + num(k.search_volume) + '</td><td>' + kd(k.difficulty) + '</td><td>' + (k.last_checked ? App.ago(k.last_checked) : 'never') + '</td>' +
        '<td><button class="icon-btn sm" data-delkw="' + k.id + '" title="Stop tracking"><svg class="icon"><use href="#i-trash"/></svg></button></td></tr>';
    }).join('') + '</tbody></table>' : App.empty('No tracked keywords', 'Add keywords on the left or from Keyword research.', 'i-chart');
    $$('#rkTable [data-delkw]').forEach(function (b) {
      b.addEventListener('click', async function () { if (await App.run(b, function () { return api('/api/apps/seo/keywords/' + b.dataset.delkw, { method: 'DELETE' }); })) loadRanks(); });
    });
  }
  $('#rkForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (!S.pid) { App.toast('Choose or add a site first (top right).', true); return; }
    var words = $('#rkWords').value.trim(); if (!words) return;
    rememberLoc($('#rkLoc').value, $('#rkLang').value);
    var r = await App.run(null, function () { return api('/api/apps/seo/keywords', { method: 'POST', body: { project_id: S.pid, keywords: words, location_code: Number($('#rkLoc').value), language_code: $('#rkLang').value } }); });
    if (r) { App.toast(r.added + ' keyword(s) added'); $('#rkWords').value = ''; loadRanks(); }
  });
  $('#rkCheck').addEventListener('click', async function (ev) {
    if (!S.pid) { App.toast('Choose a site first.', true); return; }
    var r = await App.run(ev.currentTarget, function () { return api('/api/apps/seo/keywords/check', { method: 'POST', body: { project_id: S.pid } }); });
    if (!r) return;
    App.refreshCredits();
    App.toast('Checked ' + r.checked + ' keyword(s)' + (r.errors.length ? ' · ' + r.errors[0] : ''), !!r.errors.length && !r.checked);
    loadRanks();
  });

  /* ── backlinks ──────────────────────────────────────── */
  $('#blForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var dom = $('#blDomain').value.trim(); if (!dom) return;
    var d = await App.run($('#blBtn'), function () { return api('/api/apps/seo/backlinks', { method: 'POST', body: { domain: dom } }); });
    if (!d) return;
    App.refreshCredits();
    var s = d.summary || {};
    $('#blResult').innerHTML = '<div class="metric-grid"><div class="metric"><span>Domain rank</span><strong>' + num(s.rank) + '</strong></div><div class="metric"><span>Backlinks</span><strong>' + num(s.backlinks) +
      '</strong></div><div class="metric"><span>Referring domains</span><strong>' + num(s.referring_domains) + '</strong></div><div class="metric"><span>Broken backlinks</span><strong>' + num(s.broken_backlinks) + '</strong></div></div>' +
      '<div class="grid grid-2" style="align-items:flex-start"><div class="panel"><div class="panel-head"><h3>Top referring domains</h3></div><div class="panel-body flush">' +
      (d.referring.length ? '<table class="data"><thead><tr><th>Domain</th><th>Rank</th><th>Backlinks</th></tr></thead><tbody>' + d.referring.map(function (r) { return '<tr><td>' + esc(r.domain) + '</td><td>' + num(r.rank) + '</td><td>' + num(r.backlinks) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="text-muted" style="padding:16px 20px;margin:0">No referring domains found.</p>') +
      '</div></div><div class="panel"><div class="panel-head"><h3>Profile</h3></div><div class="panel-body"><dl class="kv">' +
      '<dt>Domain</dt><dd>' + esc(d.domain) + '</dd><dt>Main domains</dt><dd>' + num(s.referring_main_domains) + '</dd><dt>Referring IPs</dt><dd>' + num(s.referring_ips) + '</dd>' +
      '<dt>Nofollow domains</dt><dd>' + num(s.referring_domains_nofollow) + '</dd><dt>Broken pages</dt><dd>' + num(s.broken_pages) + '</dd><dt>Crawled pages</dt><dd>' + num(s.crawled_pages) + '</dd>' +
      '<dt>Outbound links</dt><dd>' + num(s.external_links_count) + '</dd><dt>First seen</dt><dd>' + esc(s.first_seen || '—') + '</dd></dl></div></div></div>';
  });

  var currentTab = 'audit';
  App.tabs('[data-tabs="seo"]', function (name) { currentTab = name; if (name === 'ranks') loadRanks(); });
  loadState().catch(function (err) { App.toast(App.describe(err), true); });
})();
