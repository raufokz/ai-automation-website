/* Docs — nested pages, block editor and databases (AppFlowy-style). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { pages: [], favs: [], ai: false, trash: 0, open: {}, cur: null, page: null, crumbs: [], children: [], blocks: [], rows: [], fav: false, canEdit: true, lastFocus: null };
  try { S.open = JSON.parse(localStorage.getItem('docs_open') || '{}') || {}; } catch (e) { S.open = {}; }
  var main = $('#docMain');
  var uid = function () { return Math.random().toString(36).slice(2, 10); };
  var saveOpen = function () { try { localStorage.setItem('docs_open', JSON.stringify(S.open)); } catch (e) {} };

  var BLOCKS = [
    ['p', 'Text', 'Plain paragraph', 'Aa'], ['h1', 'Heading 1', 'Big section heading', 'H1'],
    ['h2', 'Heading 2', 'Medium heading', 'H2'], ['h3', 'Heading 3', 'Small heading', 'H3'],
    ['bullet', 'Bulleted list', 'Simple list', '•'], ['numbered', 'Numbered list', 'List with numbers', '1.'],
    ['todo', 'To-do list', 'Track tasks with a checkbox', '☑'], ['toggle', 'Toggle', 'Collapsible section', '▸'],
    ['quote', 'Quote', 'Capture a quote', '❝'], ['callout', 'Callout', 'Make text stand out', '💡'],
    ['code', 'Code', 'Code snippet', '</>'], ['divider', 'Divider', 'Separate sections', '—'],
    ['image', 'Image', 'Upload an image', '🖼']];
  var PAGE_ITEM = ['subpage', 'Sub-page', 'Nest a new page inside this one', '📄'];
  var AI_ITEM = ['ai', 'Ask AI to write', 'Generate content from a prompt', '✨'];
  var EMOJIS = '📄 📝 📘 📗 📕 📒 🗂️ 📁 📌 📎 🧭 🚀 💡 ✅ 🎯 📊 📈 🧪 🛠️ ⚙️ 🔒 🌍 💬 📣 🗓️ ⏱️ 🧩 🎨 🏷️ 💼 🤝 🧠 ❤️ ⭐ 🔥 🌱 🏠 ✈️ 🍕 🎵'.split(' ');
  var CALLOUT_EMOJIS = ['💡', '⚠️', '✅', '❗', '📌', 'ℹ️', '🔥', '🚧'];
  var COLORS = ['#94a3b8', '#60a5fa', '#34d399', '#fbbf24', '#f87171', '#a78bfa', '#f472b6', '#22d3ee'];
  var FIELD_ICON = { text: 'Aa', number: '#', select: '◉', checkbox: '☑', date: '📅', url: '🔗' };
  var LIST_TYPES = ['bullet', 'numbered', 'todo'];

  /* ── helpers ────────────────────────────────────────── */
  function textOf(html) { var t = document.createElement('template'); t.innerHTML = html || ''; return t.content.textContent; }
  function normHtml(html) {
    var t = document.createElement('template'); t.innerHTML = html || '';
    return t.content.textContent.replace(/​/g, '').length ? html : '';
  }
  function inlineMd(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  }
  function caretOffset(el) {
    var sel = getSelection(); if (!sel.rangeCount) return 0;
    var r = sel.getRangeAt(0); if (!el.contains(r.startContainer)) return 0;
    var pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
    return pre.toString().length;
  }
  function collapsed() { var s = getSelection(); return s.rangeCount && s.isCollapsed; }
  function atStart(el) { return collapsed() && caretOffset(el) === 0; }
  function atEnd(el) { return collapsed() && caretOffset(el) >= el.textContent.length; }
  function placeCaret(el, pos) {
    if (!el) return;
    el.focus();
    var r = document.createRange(), sel = getSelection();
    if (typeof pos === 'number') {
      var rem = pos, w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node, done = false;
      while ((node = w.nextNode())) { if (rem <= node.data.length) { r.setStart(node, rem); r.collapse(true); done = true; break; } rem -= node.data.length; }
      if (!done) { r.selectNodeContents(el); r.collapse(false); }
    } else { r.selectNodeContents(el); r.collapse(pos === 'start'); }
    sel.removeAllRanges(); sel.addRange(r);
  }
  function stripPrefix(el, n) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node;
    while (n > 0 && (node = w.nextNode())) { var k = Math.min(n, node.data.length); node.data = node.data.slice(k); n -= k; }
  }
  function removeLastText(el, str) {
    var nodes = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) nodes.push(n);
    for (var i = nodes.length - 1; i >= 0; i--) {
      var k = nodes[i].data.lastIndexOf(str);
      if (k !== -1) { nodes[i].data = nodes[i].data.slice(0, k) + nodes[i].data.slice(k + str.length); return true; }
    }
    return false;
  }
  function splitAtCaret(ce) {
    var sel = getSelection(); if (!sel.rangeCount) return '';
    var r = sel.getRangeAt(0); if (!r.collapsed) r.deleteContents();
    var after = document.createRange(); after.setStart(r.endContainer, r.endOffset); after.setEnd(ce, ce.childNodes.length);
    var d = document.createElement('div'); d.appendChild(after.extractContents());
    return normHtml(d.innerHTML);
  }

  /* ── tree ───────────────────────────────────────────── */
  async function loadTree() {
    var d = await api('/api/apps/docs/tree');
    S.pages = d.pages; S.favs = d.favorites; S.ai = d.ai; S.trash = d.trash;
    renderTree();
    return d;
  }
  function kids(pid) { return S.pages.filter(function (p) { return (p.parent_id || null) === (pid || null); }); }
  function treeItem(p, depth) {
    var ch = kids(p.id), open = !!S.open[p.id];
    var html = '<div class="tree-item' + (S.cur === p.id ? ' active' : '') + '" draggable="' + S.canEdit + '" data-id="' + p.id + '" style="padding-left:' + (6 + depth * 14) + 'px">' +
      '<button class="caret' + (ch.length ? (open ? ' open' : '') : ' leaf') + '" data-caret="' + p.id + '" aria-label="Expand">▶</button>' +
      '<span class="t-icon">' + esc(p.icon || '📄') + '</span><span class="t-title">' + esc(p.title || 'Untitled') + '</span>' +
      (S.canEdit ? '<span class="t-actions"><button class="icon-btn sm" data-addchild="' + p.id + '" title="Add sub-page">+</button></span>' : '') + '</div>';
    if (ch.length && open) html += ch.map(function (c) { return treeItem(c, depth + 1); }).join('');
    return html;
  }
  function renderTree() {
    var roots = kids(null);
    $('#tree').innerHTML = roots.length ? roots.map(function (p) { return treeItem(p, 0); }).join('') : '<p class="text-sm text-muted" style="padding:6px 10px">No pages yet.</p>';
    var favPages = S.favs.map(function (id) { return S.pages.find(function (p) { return p.id === id; }); }).filter(Boolean);
    $('#favBox').innerHTML = favPages.length ? '<h5>Favorites</h5>' + favPages.map(function (p) {
      return '<div class="tree-item' + (S.cur === p.id ? ' active' : '') + '" data-id="' + p.id + '"><span class="t-icon">' + esc(p.icon || '📄') + '</span><span class="t-title">' + esc(p.title || 'Untitled') + '</span></div>';
    }).join('') : '';
    $('#trashCount').textContent = S.trash ? String(S.trash) : '';
    $('#treeRootDrop').hidden = !S.canEdit;
    $('#newDocBtn').hidden = $('#newDbBtn').hidden = !S.canEdit;
  }
  $('#docsSide').addEventListener('click', function (ev) {
    var caret = ev.target.closest('[data-caret]');
    if (caret) { ev.stopPropagation(); var id = caret.dataset.caret; S.open[id] = !S.open[id]; saveOpen(); renderTree(); return; }
    var add = ev.target.closest('[data-addchild]');
    if (add) { ev.stopPropagation(); createPage('doc', Number(add.dataset.addchild)); return; }
    if (ev.target.closest('#trashBtn')) { trashDialog(); return; }
    var item = ev.target.closest('.tree-item[data-id]');
    if (item) openPage(Number(item.dataset.id));
  });
  $('#newDocBtn').addEventListener('click', function () { createPage('doc', null); });
  $('#newDbBtn').addEventListener('click', function () { createPage('database', null); });

  var dragPage = null;
  function clearDrop() { $$('#docsSide .drop-in, #docsSide .drop-before').forEach(function (x) { x.classList.remove('drop-in', 'drop-before'); }); }
  $('#tree').addEventListener('dragstart', function (ev) {
    var it = ev.target.closest && ev.target.closest('.tree-item[data-id]'); if (!it) return;
    dragPage = Number(it.dataset.id); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(dragPage));
  });
  $('#tree').addEventListener('dragover', function (ev) {
    var it = ev.target.closest('.tree-item[data-id]'); if (!it || dragPage == null) return;
    ev.preventDefault(); clearDrop();
    var r = it.getBoundingClientRect();
    it.classList.add(ev.clientY < r.top + r.height * 0.3 ? 'drop-before' : 'drop-in');
  });
  $('#tree').addEventListener('drop', function (ev) {
    var it = ev.target.closest('.tree-item[data-id]'); if (!it || dragPage == null) return;
    ev.preventDefault();
    var target = S.pages.find(function (p) { return p.id === Number(it.dataset.id); });
    var before = it.classList.contains('drop-before'), moving = dragPage;
    clearDrop(); dragPage = null;
    if (!target || target.id === moving) return;
    var body;
    if (before) {
      var sib = kids(target.parent_id).filter(function (p) { return p.id !== moving; });
      body = { parent_id: target.parent_id || 0, index: sib.indexOf(target) };
    } else {
      body = { parent_id: target.id, index: kids(target.id).length };
      S.open[target.id] = true; saveOpen();
    }
    movePage(moving, body);
  });
  var rootDrop = $('#treeRootDrop');
  rootDrop.addEventListener('dragover', function (ev) { if (dragPage == null) return; ev.preventDefault(); clearDrop(); rootDrop.classList.add('drop-in'); });
  rootDrop.addEventListener('dragleave', function () { rootDrop.classList.remove('drop-in'); });
  rootDrop.addEventListener('drop', function (ev) {
    if (dragPage == null) return; ev.preventDefault(); clearDrop();
    var moving = dragPage; dragPage = null;
    movePage(moving, { parent_id: 0, index: kids(null).length });
  });
  document.addEventListener('dragend', function () { dragPage = null; dragBlk = null; clearDrop(); $$('#editor .dragging, #editor .drop-before').forEach(function (x) { x.classList.remove('dragging', 'drop-before'); }); });

  async function movePage(id, body) {
    try { await api('/api/apps/docs/pages/' + id + '/move', { method: 'POST', body: body }); }
    catch (err) { App.toast(App.describe(err), true); }
    await loadTree();
    if (S.cur) refreshCrumbs();
  }
  async function refreshCrumbs() {
    try { var d = await api('/api/apps/docs/pages/' + S.cur); S.crumbs = d.breadcrumbs; var c = $('#crumbs'); if (c) c.innerHTML = crumbsHtml(); wireCrumbs(); } catch (e) { /* ignore */ }
  }

  async function createPage(kind, parentId) {
    await flushSave();
    var d = await App.run(null, function () { return api('/api/apps/docs/pages', { method: 'POST', body: { kind: kind, parent_id: parentId || 0, title: '' } }); });
    if (!d) return;
    if (parentId) { S.open[parentId] = true; saveOpen(); }
    await loadTree();
    openPage(d.id, { focusTitle: true });
  }

  /* ── open & save ────────────────────────────────────── */
  var pending = {}, saveTimer = null;
  function setSaveState(t) { var el = $('#saveState'); if (el) el.textContent = t; }
  function scheduleSave(k) {
    if (!S.canEdit || !S.page) return;
    pending[k] = true; setSaveState('Unsaved changes');
    clearTimeout(saveTimer); saveTimer = setTimeout(doSave, 800);
  }
  function payload() {
    var b = {};
    if (pending.title) b.title = S.page.title;
    if (pending.icon) b.icon = S.page.icon;
    if (pending.content) b.content = S.page.kind === 'database' ? S.page.content : { blocks: S.blocks };
    return b;
  }
  async function doSave() {
    clearTimeout(saveTimer); saveTimer = null;
    if (!S.page || !Object.keys(pending).length) return;
    var id = S.page.id, body = payload(); pending = {};
    setSaveState('Saving…');
    try {
      await api('/api/apps/docs/pages/' + id, { method: 'PUT', body: body });
      if (S.page && S.page.id === id) setSaveState('Saved');
    } catch (err) { setSaveState('Not saved'); App.toast(App.describe(err), true); }
  }
  function flushSave() { return doSave(); }
  window.addEventListener('beforeunload', function () {
    if (!S.page || !Object.keys(pending).length) return;
    try {
      fetch('/api/apps/docs/pages/' + S.page.id, { method: 'PUT', keepalive: true, credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload()) });
    } catch (e) { /* best effort */ }
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); flushSave(); }
  });

  async function openPage(id, opts) {
    closeSlash(); closePop();
    await flushSave();
    var d;
    try { d = await api('/api/apps/docs/pages/' + id); }
    catch (err) { App.toast(App.describe(err), true); return; }
    S.cur = id; S.page = d.page; S.rows = d.rows; S.fav = d.favorite; S.crumbs = d.breadcrumbs; S.children = d.children;
    S.page.content = S.page.content || {};
    try { localStorage.setItem('docs_last', String(id)); } catch (e) {}
    if (location.hash !== '#p' + id) history.replaceState(null, '', '#p' + id);
    d.breadcrumbs.forEach(function (c) { S.open[c.id] = true; }); saveOpen();
    renderTree();
    document.title = (d.page.title || 'Untitled') + ' · Docs';
    if (d.page.trashed_at) renderTrashed();
    else if (d.page.kind === 'database') renderDatabase();
    else renderDoc();
    if (opts && opts.focusTitle) { var t = $('#titleInput'); if (t) t.focus(); }
    main.scrollTop = 0;
  }

  function crumbsHtml() {
    return S.crumbs.map(function (c) { return '<a data-go="' + c.id + '">' + esc(c.icon || '') + ' ' + esc(c.title || 'Untitled') + '</a><span>/</span>'; }).join('') +
      '<span>' + esc(S.page.icon || '') + ' ' + esc(S.page.title || 'Untitled') + '</span>';
  }
  function wireCrumbs() { $$('#docMain [data-go]').forEach(function (a) { a.onclick = function () { openPage(Number(a.dataset.go)); }; }); }
  function headerHtml(isDoc) {
    var p = S.page;
    return '<div class="doc-top"><div class="crumbs" id="crumbs">' + crumbsHtml() + '</div><div class="row" style="gap:6px">' +
      '<span class="save-state" id="saveState">' + (p.updated_at ? 'Edited ' + App.ago(p.updated_at) : '') + '</span>' +
      (isDoc && S.ai && S.canEdit ? '<button class="btn btn-xs btn-ghost" id="aiBtn">✨ AI</button>' : '') +
      (S.canEdit ? '<button class="btn btn-xs btn-ghost" id="shareBtn">' + (p.share_token ? '🌐 Shared' : 'Share') + '</button>' : '') +
      '<button class="icon-btn sm' + (S.fav ? ' on' : '') + '" id="favBtn" title="Favorite"><svg class="icon"><use href="#i-star"/></svg></button>' +
      '<button class="icon-btn sm" id="moreBtn" title="More">⋯</button></div></div>' +
      '<button class="doc-icon" id="iconBtn" title="Change icon"' + (S.canEdit ? '' : ' disabled') + '>' + esc(p.icon || '📄') + '</button>' +
      '<input class="doc-title" id="titleInput" value="' + esc(p.title) + '" placeholder="Untitled" maxlength="200"' + (S.canEdit ? '' : ' readonly') + ' />';
  }
  function childrenHtml() {
    if (!S.children.length) return '';
    return '<div class="mt-3" style="max-width:820px;border-top:1px solid var(--line);padding-top:14px"><div class="text-xs text-muted mb-2" style="letter-spacing:.08em">SUB-PAGES</div>' +
      S.children.map(function (c) { return '<div class="tree-item" data-go="' + c.id + '"><span class="t-icon">' + esc(c.icon || '📄') + '</span><span class="t-title">' + esc(c.title || 'Untitled') + '</span></div>'; }).join('') + '</div>';
  }
  function wireHeader() {
    wireCrumbs();
    var title = $('#titleInput');
    title.addEventListener('input', function () {
      S.page.title = title.value;
      var tp = S.pages.find(function (p) { return p.id === S.cur; }); if (tp) tp.title = title.value;
      document.title = (title.value || 'Untitled') + ' · Docs';
      var cr = $('#crumbs'); if (cr) { cr.innerHTML = crumbsHtml(); wireCrumbs(); }
      renderTree(); scheduleSave('title');
    });
    title.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === 'ArrowDown') { ev.preventDefault(); if (S.page.kind === 'doc' && S.blocks[0]) focusBlock(S.blocks[0].id, 'start'); }
    });
    $('#iconBtn').addEventListener('click', iconPicker);
    $('#favBtn').addEventListener('click', async function (ev) {
      var d = await App.run(ev.currentTarget, function () { return api('/api/apps/docs/pages/' + S.cur + '/favorite', { method: 'POST' }); });
      if (!d) return;
      S.fav = d.favorite; ev.currentTarget.classList.toggle('on', d.favorite);
      if (d.favorite) S.favs.push(S.cur); else S.favs = S.favs.filter(function (x) { return x !== S.cur; });
      renderTree();
    });
    var share = $('#shareBtn'); if (share) share.addEventListener('click', shareDialog);
    $('#moreBtn').addEventListener('click', function (ev) { moreMenu(ev.currentTarget); });
    var ai = $('#aiBtn'); if (ai) ai.addEventListener('click', function (ev) { aiMenu(ev.currentTarget); });
  }

  async function iconPicker() {
    var html = '<div style="display:grid;grid-template-columns:repeat(8,1fr);gap:6px">' + EMOJIS.map(function (e) {
      return '<button type="button" class="icon-btn" style="width:100%;height:42px;font-size:1.3rem" data-emo="' + e + '">' + e + '</button>';
    }).join('') + '</div>';
    var prom = App.dialog('Choose an icon', html, [{ label: 'Cancel', value: null }]);
    $$('#appDialogBody [data-emo]').forEach(function (b) { b.addEventListener('click', function () { App.closeDialog(b.dataset.emo); }); });
    var e = await prom; if (!e) return;
    S.page.icon = e; $('#iconBtn').textContent = e;
    var tp = S.pages.find(function (p) { return p.id === S.cur; }); if (tp) tp.icon = e;
    renderTree(); scheduleSave('icon');
  }

  async function shareDialog() {
    var p = S.page, url = p.share_token ? location.origin + '/d/' + p.share_token : null;
    var html = '<p class="text-sm text-muted">' + (url ? 'Anyone with this link can read the page. Sub-pages are not included.' : 'Create a read-only public link for this page. Sub-pages stay private.') + '</p>' +
      (url ? '<div class="row"><input readonly class="sm" value="' + esc(url) + '" /><button type="button" class="btn btn-xs btn-soft" id="copyShare">Copy</button><a class="btn btn-xs btn-ghost" target="_blank" rel="noopener" href="' + esc(url) + '">Open</a></div>' : '');
    var prom = App.dialog('Share “' + (p.title || 'Untitled') + '”', html, [{ label: 'Close', value: null },
      url ? { label: 'Stop sharing', value: 'off', cls: 'btn-danger' } : { label: 'Create public link', value: 'on', cls: 'btn-primary' }]);
    var cb = $('#copyShare'); if (cb) cb.addEventListener('click', function () { App.copy(url, 'Link copied'); });
    var v = await prom; if (!v) return;
    var d = await App.run(null, function () { return api('/api/apps/docs/pages/' + S.cur + '/share', { method: 'POST', body: { enabled: v === 'on' } }); }, v === 'on' ? 'Public link created' : 'Page is private again');
    if (!d) return;
    p.share_token = d.url ? d.url.split('/d/')[1] : null;
    var sb = $('#shareBtn'); if (sb) sb.textContent = p.share_token ? '🌐 Shared' : 'Share';
    if (p.share_token) shareDialog();
  }

  function moreMenu(anchor) {
    var items = [];
    if (S.canEdit) items.push(
      { icon: '📄', label: 'Add sub-page', fn: function () { createPage('doc', S.cur); } },
      { icon: '▦', label: 'Add sub-database', fn: function () { createPage('database', S.cur); } },
      { icon: '⧉', label: 'Duplicate', fn: duplicatePage });
    items.push({ icon: '⬇', label: 'Export Markdown', fn: function () { flushSave().then(function () { App.download('/api/apps/docs/pages/' + S.cur + '/export.md'); }); } });
    if (S.canEdit) items.push({ sep: true }, { icon: '🗑', label: 'Move to trash', fn: trashPage });
    popMenu(anchor, items);
  }
  async function duplicatePage() {
    await flushSave();
    var d = await App.run(null, function () { return api('/api/apps/docs/pages/' + S.cur + '/duplicate', { method: 'POST' }); }, 'Page duplicated');
    if (d) { await loadTree(); openPage(d.id); }
  }
  async function trashPage() {
    if (!(await App.confirm('Move “' + (S.page.title || 'Untitled') + '” and its sub-pages to the trash?', 'Move to trash'))) return;
    var parent = S.page.parent_id;
    var d = await App.run(null, function () { return api('/api/apps/docs/pages/' + S.cur + '/trash', { method: 'POST' }); }, 'Moved to trash');
    if (!d) return;
    pending = {}; S.page = null;
    await loadTree();
    var next = parent || (kids(null)[0] || {}).id;
    if (next) openPage(next); else { S.cur = null; main.innerHTML = App.empty('No pages', 'Create a page from the sidebar.', 'i-doc'); }
  }
  async function trashDialog() {
    var d;
    try { d = await api('/api/apps/docs/trash'); } catch (err) { App.toast(App.describe(err), true); return; }
    var html = d.pages.length ? d.pages.map(function (p) {
      return '<div class="list-row" style="padding:10px 4px;align-items:center"><span style="font-size:1.2rem">' + esc(p.icon || '📄') + '</span><div class="grow"><strong>' + esc(p.title || 'Untitled') +
        '</strong><small>Trashed ' + App.ago(p.trashed_at) + '</small></div>' + (S.canEdit ? '<button type="button" class="btn btn-xs btn-soft" data-restore="' + p.id + '">Restore</button><button type="button" class="btn btn-xs btn-danger" data-purge="' + p.id + '">Delete</button>' : '') + '</div>';
    }).join('') : '<p class="text-muted" style="margin:0">Trash is empty.</p>';
    var prom = App.show('Trash', html);
    $$('#appDialogBody [data-restore]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (await App.run(b, function () { return api('/api/apps/docs/pages/' + b.dataset.restore + '/restore', { method: 'POST' }); }, 'Page restored')) {
          App.closeDialog(null); await loadTree(); openPage(Number(b.dataset.restore));
        }
      });
    });
    $$('#appDialogBody [data-purge]').forEach(function (b) {
      b.addEventListener('click', async function () {
        App.closeDialog(null);
        if (!(await App.confirm('Delete this page forever? It cannot be restored.', 'Delete forever'))) { trashDialog(); return; }
        await App.run(null, function () { return api('/api/apps/docs/pages/' + b.dataset.purge, { method: 'DELETE' }); }, 'Deleted forever');
        await loadTree(); trashDialog();
      });
    });
    await prom;
  }
  function renderTrashed() {
    main.innerHTML = '<div class="notice-strip"><span>“' + esc(S.page.title || 'Untitled') + '” is in the trash.</span></div>' +
      (S.canEdit ? '<div class="btn-row mt-2"><button class="btn btn-sm btn-primary" id="restoreBtn">Restore page</button><button class="btn btn-sm btn-danger" id="purgeBtn">Delete forever</button></div>' : '');
    if (!S.canEdit) return;
    $('#restoreBtn').addEventListener('click', async function (ev) {
      if (await App.run(ev.currentTarget, function () { return api('/api/apps/docs/pages/' + S.cur + '/restore', { method: 'POST' }); }, 'Restored')) { await loadTree(); openPage(S.cur); }
    });
    $('#purgeBtn').addEventListener('click', async function (ev) {
      if (!(await App.confirm('Delete this page forever?', 'Delete forever'))) return;
      if (await App.run(ev.currentTarget, function () { return api('/api/apps/docs/pages/' + S.cur, { method: 'DELETE' }); }, 'Deleted')) {
        S.page = null; await loadTree(); var f = kids(null)[0]; if (f) openPage(f.id); else main.innerHTML = '';
      }
    });
  }

  /* ── popup menu ─────────────────────────────────────── */
  var pop = null;
  function popMenu(anchor, items) {
    closePop();
    pop = document.createElement('div'); pop.className = 'slash-menu'; pop.style.width = '250px';
    pop.innerHTML = items.map(function (it, i) {
      if (it.sep) return '<div style="height:1px;background:var(--line);margin:4px 0"></div>';
      if (it.head) return '<div class="text-xs text-muted" style="padding:6px 10px 2px">' + esc(it.head) + '</div>';
      return '<button type="button" data-i="' + i + '"><span class="ico">' + esc(it.icon || '') + '</span><span>' + esc(it.label) + (it.hint ? '<small>' + esc(it.hint) + '</small>' : '') + '</span></button>';
    }).join('');
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    var top = r.bottom + 6;
    if (top + pop.offsetHeight > innerHeight - 10) top = Math.max(10, r.top - pop.offsetHeight - 6);
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 260)) + 'px'; pop.style.top = top + 'px';
    pop.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    pop.addEventListener('click', function (ev) {
      var bt = ev.target.closest('[data-i]'); if (!bt) return;
      var it = items[Number(bt.dataset.i)]; closePop(); it.fn();
    });
    setTimeout(function () { document.addEventListener('mousedown', outsidePop); }, 0);
  }
  function outsidePop(ev) { if (pop && !pop.contains(ev.target)) closePop(); }
  function closePop() { if (pop) { pop.remove(); pop = null; } document.removeEventListener('mousedown', outsidePop); }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closePop(); });

  /* ── block editor ───────────────────────────────────── */
  function idx(id) { for (var i = 0; i < S.blocks.length; i++) if (S.blocks[i].id === id) return i; return -1; }
  function blkEl(id) { return $('#editor .blk[data-id="' + id + '"]'); }
  function mainCe(el) { return el && el.querySelector('.ce:not([data-body])'); }
  function focusBlock(id, pos) {
    var el = blkEl(id); if (!el) return;
    var target = mainCe(el) || el.querySelector('.cap') || el.querySelector('.hr');
    if (!target) return;
    if (target.classList.contains('hr')) { target.focus(); return; }
    placeCaret(target, pos);
  }
  function setType(b, t) {
    var wasCode = b.type === 'code';
    b.type = t;
    if (t === 'todo') b.checked = !!b.checked; else delete b.checked;
    if (t === 'callout') b.emoji = b.emoji || '💡';
    if (t === 'toggle') { b.open = true; b.body = b.body || ''; }
    if (t === 'divider') delete b.html;
    if (t === 'code' && !wasCode) b.html = esc(textOf(b.html));
    if (LIST_TYPES.indexOf(t) === -1 && t !== 'p') delete b.indent;
  }
  function newBlock(t) { var b = { id: uid(), type: 'p', html: '' }; setType(b, t); if (t === 'divider') delete b.html; return b; }

  function blockHtml(b, i, num) {
    var ph = { p: "Type '/' for commands", h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', bullet: 'List item', numbered: 'List item', todo: 'To-do', quote: 'Quote', code: 'Code', callout: 'Callout text', toggle: 'Toggle heading' }[b.type] || '';
    var ce = function (html) { return '<div class="ce" contenteditable="' + S.canEdit + '" data-ph="' + esc(ph) + '" spellcheck="' + (b.type !== 'code') + '">' + (html || '') + '</div>'; };
    var inner;
    switch (b.type) {
      case 'bullet': inner = '<span class="marker">•</span>' + ce(b.html); break;
      case 'numbered': inner = '<span class="marker">' + num + '.</span>' + ce(b.html); break;
      case 'todo': inner = '<span class="marker"><input type="checkbox" data-check' + (b.checked ? ' checked' : '') + (S.canEdit ? '' : ' disabled') + ' /></span>' + ce(b.html); break;
      case 'divider': inner = '<div class="hr" tabindex="0"></div>'; break;
      case 'image': inner = '<figure><img src="' + esc(b.src) + '" alt="" loading="lazy" /><figcaption class="cap" contenteditable="' + S.canEdit + '">' + (b.caption || '') + '</figcaption></figure>'; break;
      case 'callout': inner = '<div class="ce-wrap"><button class="emoji" data-emoji title="Change emoji">' + esc(b.emoji || '💡') + '</button>' + ce(b.html) + '</div>'; break;
      case 'toggle':
        inner = '<div class="tg"><div class="row" style="align-items:flex-start;gap:4px"><button class="marker" data-toggle style="border:0;background:none;color:inherit;cursor:pointer">' + (b.open ? '▾' : '▸') + '</button>' + ce(b.html) + '</div>' +
          (b.open ? '<div class="tg-body ce" contenteditable="' + S.canEdit + '" data-body data-ph="Empty toggle. Type inside…">' + (b.body || '') + '</div>' : '') + '</div>';
        break;
      default: inner = ce(b.html);
    }
    return '<div class="blk ' + b.type + (b.checked ? ' checked' : '') + (i === 0 ? ' first' : '') + '" data-id="' + b.id + '"' + (b.indent ? ' style="margin-left:' + b.indent * 24 + 'px"' : '') + '>' +
      (S.canEdit ? '<button class="handle" draggable="true" data-handle title="Drag to move · click for options" tabindex="-1">⋮⋮</button>' : '') + inner + '</div>';
  }
  function renderBlocks(focus) {
    var ed = $('#editor'); if (!ed) return;
    var n = 0;
    ed.innerHTML = S.blocks.map(function (b, i) {
      n = b.type === 'numbered' ? (i && S.blocks[i - 1].type === 'numbered' ? n + 1 : 1) : 0;
      return blockHtml(b, i, n);
    }).join('');
    if (focus) focusBlock(focus.id, focus.pos);
  }

  function renderDoc() {
    S.blocks = (S.page.content.blocks || []).slice();
    if (!S.blocks.length) S.blocks.push({ id: uid(), type: 'p', html: '' });
    main.innerHTML = headerHtml(true) + '<div class="editor" id="editor"></div>' +
      (S.canEdit ? '<div id="editorTail" style="min-height:90px;cursor:text;max-width:820px"></div>' : '') + childrenHtml();
    wireHeader(); wireEditor(); renderBlocks();
    var tail = $('#editorTail');
    if (tail) tail.addEventListener('click', function () {
      var last = S.blocks[S.blocks.length - 1];
      if (!last || last.type !== 'p' || textOf(last.html)) { last = newBlock('p'); S.blocks.push(last); renderBlocks(); scheduleSave('content'); }
      focusBlock(last.id, 'end');
    });
  }

  var MD = [[/^###\s/, 'h3'], [/^##\s/, 'h2'], [/^#\s/, 'h1'], [/^[-*+]\s/, 'bullet'], [/^1[.)]\s/, 'numbered'],
    [/^\[\s?\]\s/, 'todo'], [/^\[x\]\s/i, 'todo'], [/^>\s/, 'quote'], [/^```$/, 'code'], [/^---$/, 'divider']];
  function markdownShortcut(b, ce) {
    if (b.type !== 'p') return false;
    var text = ce.textContent.replace(/ /g, ' ');
    for (var i = 0; i < MD.length; i++) {
      var m = text.match(MD[i][0]);
      if (!m) continue;
      if (caretOffset(ce) !== m[0].length) return false;
      stripPrefix(ce, m[0].length);
      b.html = normHtml(ce.innerHTML);
      var t = MD[i][1];
      if (t === 'divider') {
        setType(b, 'divider');
        var nb = newBlock('p'); S.blocks.splice(idx(b.id) + 1, 0, nb);
        renderBlocks({ id: nb.id, pos: 'start' });
      } else {
        setType(b, t); if (t === 'todo') b.checked = /x/i.test(m[0]);
        renderBlocks({ id: b.id, pos: 'start' });
      }
      scheduleSave('content');
      return true;
    }
    return false;
  }

  /* slash menu */
  var slash = null, slashEl = null;
  function slashCheck(b, ce) {
    if (b.type === 'code') { closeSlash(); return; }
    var before = ce.textContent.slice(0, caretOffset(ce));
    var m = before.match(/(?:^|\s)\/([\w-]{0,20})$/);
    if (!m) { closeSlash(); return; }
    var q = m[1].toLowerCase();
    var items = BLOCKS.concat([PAGE_ITEM]).concat(S.ai ? [AI_ITEM] : []).filter(function (it) {
      return !q || it[1].toLowerCase().indexOf(q) !== -1 || it[0].indexOf(q) === 0;
    });
    if (!items.length) { closeSlash(); return; }
    slash = { id: b.id, ce: ce, query: m[1], items: items, active: slash && slash.id === b.id ? Math.min(slash.active, items.length - 1) : 0 };
    if (!slashEl) {
      slashEl = document.createElement('div'); slashEl.className = 'slash-menu'; document.body.appendChild(slashEl);
      slashEl.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      slashEl.addEventListener('click', function (ev) { var bt = ev.target.closest('[data-i]'); if (bt) chooseSlash(Number(bt.dataset.i)); });
    }
    renderSlash();
    var sel = getSelection(), rect = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    if (!rect || (!rect.top && !rect.left)) rect = ce.getBoundingClientRect();
    var top = rect.bottom + 6;
    if (top + slashEl.offsetHeight > innerHeight - 10) top = Math.max(10, rect.top - slashEl.offsetHeight - 6);
    slashEl.style.left = Math.max(8, Math.min(rect.left, innerWidth - 290)) + 'px'; slashEl.style.top = top + 'px';
  }
  function renderSlash() {
    slashEl.hidden = false;
    slashEl.innerHTML = slash.items.map(function (it, i) {
      return '<button type="button" data-i="' + i + '" class="' + (i === slash.active ? 'active' : '') + '"><span class="ico">' + esc(it[3]) + '</span><span>' + esc(it[1]) + '<small>' + esc(it[2]) + '</small></span></button>';
    }).join('');
    var act = slashEl.querySelector('.active'); if (act) act.scrollIntoView({ block: 'nearest' });
  }
  function closeSlash() { slash = null; if (slashEl) slashEl.hidden = true; }
  function chooseSlash(i) {
    if (!slash) return;
    var it = slash.items[i], ce = slash.ce, b = S.blocks[idx(slash.id)], q = slash.query;
    closeSlash();
    if (!b) return;
    removeLastText(ce, '/' + q);
    b.html = normHtml(ce.innerHTML);
    var empty = !textOf(b.html).trim(), t = it[0];
    if (t === 'image') { scheduleSave('content'); pickImage(b, empty); return; }
    if (t === 'subpage') { scheduleSave('content'); createPage('doc', S.cur); return; }
    if (t === 'ai') { scheduleSave('content'); runAi('custom', b); return; }
    if (empty) {
      setType(b, t);
      if (t === 'divider') { var nb = newBlock('p'); S.blocks.splice(idx(b.id) + 1, 0, nb); renderBlocks({ id: nb.id, pos: 'start' }); }
      else renderBlocks({ id: b.id, pos: 'start' });
    } else {
      var nb2 = newBlock(t); S.blocks.splice(idx(b.id) + 1, 0, nb2);
      if (t === 'divider') { var nb3 = newBlock('p'); S.blocks.splice(idx(nb2.id) + 1, 0, nb3); renderBlocks({ id: nb3.id, pos: 'start' }); }
      else renderBlocks({ id: nb2.id, pos: 'start' });
    }
    scheduleSave('content');
  }

  function sync(b, ce) {
    if (ce.matches('[data-body]')) b.body = normHtml(ce.innerHTML);
    else if (ce.matches('.cap')) b.caption = normHtml(ce.innerHTML);
    else b.html = normHtml(ce.innerHTML);
    scheduleSave('content');
  }
  function linesToBlocks(lines) {
    var out = [], code = null;
    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, '');
      if (/^```/.test(line)) {
        if (code) { out.push(code); code = null; } else code = { id: uid(), type: 'code', html: '', lang: line.slice(3).trim().toLowerCase() };
        return;
      }
      if (code) { code.html += (code.html ? '\n' : '') + esc(raw); return; }
      if (!line.trim()) return;
      var m;
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) out.push({ id: uid(), type: 'h' + m[1].length, html: inlineMd(m[2]) });
      else if ((m = line.match(/^\s*\[( |x|X)?\]\s+(.*)$/))) out.push({ id: uid(), type: 'todo', checked: /x/i.test(m[1] || ''), html: inlineMd(m[2]) });
      else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) out.push({ id: uid(), type: 'bullet', html: inlineMd(m[1]) });
      else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) out.push({ id: uid(), type: 'numbered', html: inlineMd(m[1]) });
      else if ((m = line.match(/^>\s?(.*)$/))) out.push({ id: uid(), type: 'quote', html: inlineMd(m[1]) });
      else if (/^(-{3,}|\*{3,})$/.test(line.trim())) out.push({ id: uid(), type: 'divider' });
      else out.push({ id: uid(), type: 'p', html: inlineMd(line) });
    });
    if (code) out.push(code);
    return out;
  }
  function insertBlocks(blocks, after) {
    if (!blocks.length) return;
    var at = after ? idx(after.id) : -1;
    if (after && after.type === 'p' && !textOf(after.html)) { S.blocks.splice(at, 1); at -= 1; }
    if (at < 0 && !after) at = S.blocks.length - 1;
    S.blocks.splice.apply(S.blocks, [at + 1, 0].concat(blocks));
    renderBlocks({ id: blocks[blocks.length - 1].id, pos: 'end' });
    scheduleSave('content');
  }

  var dragBlk = null, dropTarget = null;
  function wireEditor() {
    var ed = $('#editor');
    ed.addEventListener('focusin', function (ev) { var el = ev.target.closest('.blk'); if (el) S.lastFocus = el.dataset.id; });
    ed.addEventListener('focusout', function () { setTimeout(function () { if (slash && document.activeElement !== slash.ce) closeSlash(); }, 120); });
    ed.addEventListener('input', function (ev) {
      var el = ev.target.closest('.blk'); if (!el) return;
      var b = S.blocks[idx(el.dataset.id)]; if (!b) return;
      var t = ev.target;
      if (t.matches('[data-body]') || t.matches('.cap')) { sync(b, t); return; }
      if (!t.matches('.ce')) return;
      b.html = normHtml(t.innerHTML);
      if (markdownShortcut(b, t)) return;
      slashCheck(b, t);
      scheduleSave('content');
    });
    ed.addEventListener('change', function (ev) {
      if (!ev.target.matches('[data-check]')) return;
      var el = ev.target.closest('.blk'), b = S.blocks[idx(el.dataset.id)];
      b.checked = ev.target.checked; el.classList.toggle('checked', b.checked); scheduleSave('content');
    });
    ed.addEventListener('click', function (ev) {
      var el = ev.target.closest('.blk'); if (!el) return;
      var b = S.blocks[idx(el.dataset.id)]; if (!b) return;
      if (ev.target.closest('[data-emoji]') && S.canEdit) {
        var k = (CALLOUT_EMOJIS.indexOf(b.emoji) + 1) % CALLOUT_EMOJIS.length;
        b.emoji = CALLOUT_EMOJIS[k]; ev.target.closest('[data-emoji]').textContent = b.emoji; scheduleSave('content'); return;
      }
      if (ev.target.closest('[data-toggle]')) { b.open = !b.open; renderBlocks(); if (S.canEdit) scheduleSave('content'); return; }
      if (ev.target.closest('[data-handle]')) { blockMenu(b, ev.target.closest('[data-handle]')); }
    });
    ed.addEventListener('keydown', onKey);
    ed.addEventListener('paste', onPaste);
    ed.addEventListener('dragstart', function (ev) {
      var h = ev.target.closest && ev.target.closest('[data-handle]'); if (!h) return;
      var el = h.closest('.blk'); dragBlk = el.dataset.id; el.classList.add('dragging');
      ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', ' ');
      try { ev.dataTransfer.setDragImage(el, 12, 12); } catch (e) { /* ignore */ }
    });
    ed.addEventListener('dragover', function (ev) {
      if (!dragBlk) { if (ev.dataTransfer && Array.prototype.indexOf.call(ev.dataTransfer.types, 'Files') !== -1) ev.preventDefault(); return; }
      ev.preventDefault();
      $$('#editor .drop-before').forEach(function (x) { x.classList.remove('drop-before'); });
      var el = ev.target.closest('.blk'); if (!el) return;
      var r = el.getBoundingClientRect(), target = ev.clientY < r.top + r.height / 2 ? el : el.nextElementSibling;
      dropTarget = target ? target.dataset.id : null;
      if (target) target.classList.add('drop-before');
    });
    ed.addEventListener('drop', function (ev) {
      if (!dragBlk) {
        var files = ev.dataTransfer ? Array.prototype.filter.call(ev.dataTransfer.files || [], function (f) { return /^image\//.test(f.type); }) : [];
        if (!files.length || !S.canEdit) return;
        ev.preventDefault();
        var el = ev.target.closest('.blk'), after = el ? S.blocks[idx(el.dataset.id)] : S.blocks[S.blocks.length - 1];
        files.forEach(function (f) { uploadImage(f, after, false); });
        return;
      }
      ev.preventDefault();
      var from = idx(dragBlk), moving = S.blocks.splice(from, 1)[0];
      var to = dropTarget === moving.id ? from : (dropTarget ? idx(dropTarget) : S.blocks.length);
      if (to < 0) to = from;
      S.blocks.splice(to, 0, moving);
      dragBlk = null; dropTarget = null;
      renderBlocks(); scheduleSave('content');
    });
  }

  function onKey(ev) {
    var el = ev.target.closest('.blk'); if (!el || !S.canEdit) return;
    var b = S.blocks[idx(el.dataset.id)]; if (!b) return;
    var t = ev.target;
    if (slash) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); slash.active = (slash.active + 1) % slash.items.length; renderSlash(); return; }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); slash.active = (slash.active - 1 + slash.items.length) % slash.items.length; renderSlash(); return; }
      if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); chooseSlash(slash.active); return; }
      if (ev.key === 'Escape') { ev.preventDefault(); closeSlash(); return; }
    }
    if (t.matches('.hr')) {
      if (ev.key === 'Backspace' || ev.key === 'Delete') { ev.preventDefault(); var i0 = idx(b.id); S.blocks.splice(i0, 1); if (!S.blocks.length) S.blocks.push(newBlock('p')); var f0 = S.blocks[Math.max(0, i0 - 1)]; renderBlocks({ id: f0.id, pos: 'end' }); scheduleSave('content'); }
      else if (ev.key === 'Enter') { ev.preventDefault(); var nb0 = newBlock('p'); S.blocks.splice(idx(b.id) + 1, 0, nb0); renderBlocks({ id: nb0.id, pos: 'start' }); scheduleSave('content'); }
      else if (ev.key === 'ArrowDown' && S.blocks[idx(b.id) + 1]) { ev.preventDefault(); focusBlock(S.blocks[idx(b.id) + 1].id, 'start'); }
      else if (ev.key === 'ArrowUp' && idx(b.id) > 0) { ev.preventDefault(); focusBlock(S.blocks[idx(b.id) - 1].id, 'end'); }
      return;
    }
    if (t.matches('.cap')) {
      if (ev.key === 'Enter') { ev.preventDefault(); var nb1 = newBlock('p'); S.blocks.splice(idx(b.id) + 1, 0, nb1); renderBlocks({ id: nb1.id, pos: 'start' }); scheduleSave('content'); }
      return;
    }
    if (t.matches('[data-body]')) {
      if (ev.key === 'Enter') { ev.preventDefault(); document.execCommand('insertLineBreak'); }
      return;
    }
    if (!t.matches('.ce')) return;
    var mod = ev.ctrlKey || ev.metaKey;
    if (mod && !ev.altKey && !ev.shiftKey) {
      var k = ev.key.toLowerCase();
      if (k === 'b' || k === 'i' || k === 'u') { ev.preventDefault(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[k]); return; }
      if (k === 'e') { ev.preventDefault(); fmt('code'); return; }
      if (k === 'k') { ev.preventDefault(); fmt('link'); return; }
    }
    if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      if (ev.shiftKey || (b.type === 'code' && !mod)) { document.execCommand('insertLineBreak'); return; }
      var empty = !t.textContent.length;
      if (empty && b.type !== 'p') {
        if (b.indent) b.indent--; else setType(b, 'p');
        if (!b.indent) delete b.indent;
        renderBlocks({ id: b.id, pos: 'start' }); scheduleSave('content'); return;
      }
      var rest = b.type === 'code' ? '' : splitAtCaret(t);
      b.html = normHtml(t.innerHTML);
      var nt = LIST_TYPES.indexOf(b.type) !== -1 ? b.type : 'p';
      var nb = newBlock(nt); nb.html = rest;
      if (b.indent && nt !== 'p') nb.indent = b.indent;
      S.blocks.splice(idx(b.id) + 1, 0, nb);
      renderBlocks({ id: nb.id, pos: 'start' }); scheduleSave('content');
      return;
    }
    if (ev.key === 'Backspace' && atStart(t)) {
      ev.preventDefault();
      if (b.type !== 'p') { setType(b, 'p'); renderBlocks({ id: b.id, pos: 'start' }); scheduleSave('content'); return; }
      if (b.indent) { b.indent--; if (!b.indent) delete b.indent; renderBlocks({ id: b.id, pos: 'start' }); scheduleSave('content'); return; }
      var i = idx(b.id); if (i === 0) return;
      var prev = S.blocks[i - 1];
      if (prev.type === 'divider' || prev.type === 'image') { S.blocks.splice(i - 1, 1); renderBlocks({ id: b.id, pos: 'start' }); scheduleSave('content'); return; }
      var len = textOf(prev.html).length;
      prev.html = normHtml((prev.html || '') + (b.html || ''));
      S.blocks.splice(i, 1);
      renderBlocks({ id: prev.id, pos: len }); scheduleSave('content');
      return;
    }
    if (ev.key === 'Delete' && atEnd(t)) {
      var j = idx(b.id) + 1, next = S.blocks[j]; if (!next) return;
      ev.preventDefault();
      if (next.type === 'divider' || next.type === 'image') { S.blocks.splice(j, 1); renderBlocks({ id: b.id, pos: 'end' }); scheduleSave('content'); return; }
      var l2 = t.textContent.length;
      b.html = normHtml((b.html || '') + (next.html || '')); S.blocks.splice(j, 1);
      renderBlocks({ id: b.id, pos: l2 }); scheduleSave('content');
      return;
    }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      var off = caretOffset(t);
      b.indent = Math.max(0, Math.min(6, (b.indent || 0) + (ev.shiftKey ? -1 : 1)));
      if (!b.indent) delete b.indent;
      renderBlocks({ id: b.id, pos: off }); scheduleSave('content');
      return;
    }
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && collapsed() && !ev.shiftKey) {
      var rr = getSelection().getRangeAt(0).getBoundingClientRect(), er = t.getBoundingClientRect();
      var noRect = !rr.top && !rr.bottom;
      var edge = ev.key === 'ArrowUp' ? (noRect || rr.top - er.top < 18) : (noRect || er.bottom - rr.bottom < 18);
      if (!edge) return;
      var j2 = idx(b.id) + (ev.key === 'ArrowUp' ? -1 : 1);
      if (j2 < 0 || j2 >= S.blocks.length) return;
      ev.preventDefault(); focusBlock(S.blocks[j2].id, ev.key === 'ArrowUp' ? 'end' : 'start');
    }
  }

  function onPaste(ev) {
    var ce = ev.target.closest('.ce, .cap'); if (!ce || !S.canEdit) return;
    var el = ce.closest('.blk'), b = S.blocks[idx(el.dataset.id)]; if (!b) return;
    var cd = ev.clipboardData; if (!cd) return;
    var imgs = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
    ev.preventDefault();
    if (imgs.length && !ce.matches('.cap')) { imgs.forEach(function (f) { uploadImage(f, b, false); }); return; }
    var text = (cd.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    if (!text) return;
    if (ce.matches('.cap')) { document.execCommand('insertText', false, text.replace(/\n+/g, ' ')); return; }
    if (b.type === 'code' || ce.matches('[data-body]') || text.indexOf('\n') === -1) { document.execCommand('insertText', false, text); return; }
    var lines = text.split('\n');
    document.execCommand('insertText', false, lines[0]);
    var rest = splitAtCaret(ce);
    b.html = normHtml(ce.innerHTML);
    var created = linesToBlocks(lines.slice(1));
    if (!created.length) { if (rest) { b.html += rest; renderBlocks({ id: b.id, pos: 'end' }); } scheduleSave('content'); return; }
    var last = created[created.length - 1];
    if (rest) { if (last.type === 'divider') { last = { id: uid(), type: 'p', html: '' }; created.push(last); } last.html = (last.html || '') + rest; }
    S.blocks.splice.apply(S.blocks, [idx(b.id) + 1, 0].concat(created));
    renderBlocks({ id: last.id, pos: 'end' }); scheduleSave('content');
  }

  function blockMenu(b, anchor) {
    var items = [{ head: 'Turn into' }];
    BLOCKS.forEach(function (bt) {
      if (bt[0] === 'image' || bt[0] === 'divider' || bt[0] === b.type || b.type === 'image' || b.type === 'divider') return;
      items.push({ icon: bt[3], label: bt[1], fn: function () { setType(b, bt[0]); renderBlocks({ id: b.id, pos: 'end' }); scheduleSave('content'); } });
    });
    items.push({ sep: true },
      { icon: '↑', label: 'Move up', fn: function () { var i = idx(b.id); if (i > 0) { S.blocks.splice(i - 1, 0, S.blocks.splice(i, 1)[0]); renderBlocks(); scheduleSave('content'); } } },
      { icon: '↓', label: 'Move down', fn: function () { var i = idx(b.id); if (i < S.blocks.length - 1) { S.blocks.splice(i + 1, 0, S.blocks.splice(i, 1)[0]); renderBlocks(); scheduleSave('content'); } } },
      { icon: '⧉', label: 'Duplicate', fn: function () { var c = JSON.parse(JSON.stringify(b)); c.id = uid(); S.blocks.splice(idx(b.id) + 1, 0, c); renderBlocks({ id: c.id, pos: 'end' }); scheduleSave('content'); } });
    if (S.ai && b.html && textOf(b.html).trim()) items.push({ icon: '✨', label: 'Improve with AI', fn: function () { runAi('improve', b, textOf(b.html)); } });
    items.push({ icon: '🗑', label: 'Delete', fn: function () {
      var i = idx(b.id); S.blocks.splice(i, 1); if (!S.blocks.length) S.blocks.push(newBlock('p'));
      renderBlocks({ id: S.blocks[Math.max(0, i - 1)].id, pos: 'end' }); scheduleSave('content');
    } });
    popMenu(anchor, items);
  }

  /* format bar */
  var bar = document.createElement('div');
  bar.className = 'format-bar'; bar.hidden = true;
  bar.innerHTML = [['bold', '<b>B</b>', 'Bold (Ctrl+B)'], ['italic', '<i>I</i>', 'Italic (Ctrl+I)'], ['underline', '<u>U</u>', 'Underline (Ctrl+U)'], ['strike', '<s>S</s>', 'Strikethrough'],
    ['code', '&lt;/&gt;', 'Inline code (Ctrl+E)'], ['mark', '🖍', 'Highlight'], ['link', '🔗', 'Link (Ctrl+K)'], ['clear', '⌫', 'Clear formatting'], ['ai', '✨', 'Improve with AI']]
    .map(function (x) { return '<button type="button" data-fmt="' + x[0] + '" title="' + x[2] + '">' + x[1] + '</button>'; }).join('');
  document.body.appendChild(bar);
  bar.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
  bar.addEventListener('click', function (ev) { var bt = ev.target.closest('[data-fmt]'); if (bt) fmt(bt.dataset.fmt); });
  function selCe() {
    var sel = getSelection(); if (!sel.rangeCount) return null;
    var n = sel.getRangeAt(0).commonAncestorContainer; n = n.nodeType === 1 ? n : n.parentElement;
    return n && n.closest ? n.closest('#editor .ce') : null;
  }
  document.addEventListener('selectionchange', function () {
    var sel = getSelection(), ce = selCe();
    if (!S.canEdit || !ce || sel.isCollapsed || ce.closest('.blk.code')) { bar.hidden = true; return; }
    var rect = sel.getRangeAt(0).getBoundingClientRect();
    bar.querySelector('[data-fmt="ai"]').hidden = !S.ai;
    bar.hidden = false;
    bar.style.left = Math.max(8, Math.min(innerWidth - bar.offsetWidth - 8, rect.left + rect.width / 2 - bar.offsetWidth / 2)) + 'px';
    bar.style.top = Math.max(8, rect.top - bar.offsetHeight - 8) + 'px';
  });
  async function fmt(kind) {
    var sel = getSelection(), ce = selCe(); if (!ce) return;
    var text = sel.toString();
    if (kind === 'bold' || kind === 'italic' || kind === 'underline') document.execCommand(kind);
    else if (kind === 'strike') document.execCommand('strikeThrough');
    else if (kind === 'clear') { document.execCommand('removeFormat'); document.execCommand('unlink'); }
    else if (kind === 'code' || kind === 'mark') { if (text) document.execCommand('insertHTML', false, '<' + kind + '>' + esc(text) + '</' + kind + '>'); }
    else if (kind === 'link') {
      if (!sel.rangeCount || !text) { App.toast('Select some text first, then add a link.', true); return; }
      var saved = sel.getRangeAt(0).cloneRange();
      var v = await App.form('Add link', [{ name: 'url', label: 'URL', type: 'url', placeholder: 'https://…', required: true }], 'Add link');
      ce.focus(); sel.removeAllRanges(); sel.addRange(saved);
      if (!v) return;
      var url = /^https?:\/\//i.test(v.url) ? v.url : 'https://' + v.url;
      document.execCommand('createLink', false, url);
    } else if (kind === 'ai') {
      var el = ce.closest('.blk'); runAi('improve', S.blocks[idx(el.dataset.id)], text, sel.getRangeAt(0).cloneRange());
      return;
    }
    var blk = ce.closest('.blk'), b = blk && S.blocks[idx(blk.dataset.id)];
    if (b) sync(b, ce);
  }

  /* images */
  function pickImage(b, replace) {
    var inp = $('#imgPicker'); inp.value = '';
    inp.onchange = function () { if (inp.files[0]) uploadImage(inp.files[0], b, replace); };
    inp.click();
  }
  async function uploadImage(file, after, replace) {
    if (file.size > 8 * 1048576) { App.toast('Images must be 8 MB or smaller.', true); return; }
    var fd = new FormData(); fd.append('file', file); fd.append('page_id', S.cur);
    setSaveState('Uploading image…');
    try {
      var d = await api('/api/apps/docs/upload', { method: 'POST', body: fd });
      var nb = { id: uid(), type: 'image', src: d.src, caption: '' };
      var i = after ? idx(after.id) : S.blocks.length - 1;
      if (replace && i >= 0) S.blocks.splice(i, 1, nb); else S.blocks.splice(i + 1, 0, nb);
      var tail = null;
      if (S.blocks[S.blocks.length - 1] === nb) { tail = newBlock('p'); S.blocks.push(tail); }
      renderBlocks(tail ? { id: tail.id, pos: 'start' } : null); scheduleSave('content');
    } catch (err) { setSaveState(''); App.toast(App.describe(err), true); }
  }

  /* ── AI ─────────────────────────────────────────────── */
  function pageText() { return S.blocks.map(function (b) { return textOf(b.html || '') + (b.body ? '\n' + textOf(b.body) : ''); }).filter(Boolean).join('\n'); }
  function aiMenu(anchor) {
    var sel = getSelection(), selText = selCe() && !sel.isCollapsed ? sel.toString() : '';
    var range = selText ? sel.getRangeAt(0).cloneRange() : null;
    var focusB = S.blocks[idx(S.lastFocus)] || S.blocks[S.blocks.length - 1];
    var on = selText ? 'the selection' : 'the whole page';
    var go = function (a) { return function () { runAi(a, focusB, selText, range); }; };
    popMenu(anchor, [{ head: 'Works on ' + on }, { icon: '✍', label: 'Improve writing', fn: go('improve') }, { icon: '∑', label: 'Summarize', fn: go('summarize') },
      { icon: '→', label: 'Continue writing', fn: go('continue') }, { icon: '✂', label: 'Make shorter', fn: go('shorter') },
      { icon: '☑', label: 'Extract action items', fn: go('action_items') }, { icon: '?', label: 'Explain simply', fn: go('explain') },
      { icon: '🌐', label: 'Translate…', fn: go('translate') }, { sep: true }, { icon: '✨', label: 'Ask AI to write…', fn: go('custom') }]);
  }
  async function runAi(action, afterBlock, selText, range) {
    var body = { action: action, text: selText || pageText() };
    if (action === 'translate') {
      var v = await App.form('Translate', [{ name: 'lang', label: 'Target language', value: 'Hindi', required: true }], 'Translate');
      if (!v) return; body.lang = v.lang;
    }
    if (action === 'custom') {
      var v2 = await App.form('Ask AI to write', [{ name: 'prompt', label: 'What should the AI write?', type: 'textarea', rows: 3, placeholder: 'e.g. A launch checklist for our new landing page', required: true }], 'Generate');
      if (!v2) return; body.prompt = v2.prompt; body.text = pageText();
    }
    if (!body.text && action !== 'custom') { App.toast('Write something first — there is no text to work with.', true); return; }
    setSaveState('✨ AI is writing…');
    var d;
    try { d = await api('/api/apps/docs/ai', { method: 'POST', body: body }); }
    catch (err) { setSaveState(''); App.toast(App.describe(err), true); return; }
    setSaveState(''); App.refreshCredits();
    var buttons = [{ label: 'Discard', value: null }, { label: 'Copy', value: 'copy' }];
    if (range && ['improve', 'shorter', 'translate', 'explain'].indexOf(action) !== -1) buttons.push({ label: 'Replace selection', value: 'replace', cls: 'btn-soft' });
    buttons.push({ label: 'Insert below', value: 'insert', cls: 'btn-primary' });
    var choice = await App.dialog('AI result', '<div class="doc-render" style="max-height:52vh;overflow:auto;white-space:pre-wrap;font-size:.92rem">' + esc(d.text) + '</div>', buttons, true);
    if (choice === 'copy') App.copy(d.text);
    else if (choice === 'insert') insertBlocks(linesToBlocks(d.text.split('\n')), afterBlock || S.blocks[S.blocks.length - 1]);
    else if (choice === 'replace') {
      var n = range.commonAncestorContainer; n = n.nodeType === 1 ? n : n.parentElement;
      var ce = n.closest('.ce'); if (!ce) return;
      ce.focus(); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.execCommand('insertText', false, d.text.replace(/\s*\n+\s*/g, ' ').trim());
      var blk = ce.closest('.blk'); if (blk) sync(S.blocks[idx(blk.dataset.id)], ce);
    }
  }

  /* ── databases ──────────────────────────────────────── */
  function renderDatabase() {
    var c = S.page.content; c.fields = c.fields || []; c.view = c.view || 'grid';
    var selects = c.fields.filter(function (f) { return f.type === 'select'; });
    if (c.view === 'board' && !selects.some(function (f) { return f.id === c.group_by; })) c.group_by = selects[0] ? selects[0].id : '';
    main.innerHTML = headerHtml(false) +
      '<div class="toolbar"><div class="seg" id="dbView"><button data-v="grid" class="' + (c.view === 'grid' ? 'active' : '') + '">▦ Grid</button><button data-v="board" class="' + (c.view === 'board' ? 'active' : '') + '">☰ Board</button></div>' +
      (c.view === 'board' && selects.length ? '<label class="text-sm text-muted row" style="gap:6px">Group by <select id="dbGroup" class="sm">' + selects.map(function (f) { return '<option value="' + esc(f.id) + '"' + (f.id === c.group_by ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('') + '</select></label>' : '') +
      '<span class="grow"></span><span class="text-sm text-muted" id="rowCount"></span>' +
      (S.canEdit ? '<button class="btn btn-xs btn-ghost" id="addField">+ Field</button><button class="btn btn-xs btn-primary" id="addRow">+ New row</button>' : '') + '</div>' +
      '<div id="dbBody"></div>' + childrenHtml();
    wireHeader();
    $$('#dbView [data-v]').forEach(function (b) {
      b.addEventListener('click', function () { if (c.view === b.dataset.v) return; c.view = b.dataset.v; scheduleSave('content'); renderDatabase(); });
    });
    var g = $('#dbGroup'); if (g) g.addEventListener('change', function () { c.group_by = g.value; scheduleSave('content'); renderDbBody(); });
    if (S.canEdit) {
      $('#addField').addEventListener('click', function () { fieldDialog(null); });
      $('#addRow').addEventListener('click', function () { addRow({}); });
    }
    var body = $('#dbBody');
    body.addEventListener('change', onCellChange);
    body.addEventListener('click', onDbClick);
    renderDbBody();
  }
  function renderDbBody() {
    $('#rowCount').textContent = S.rows.length + ' row' + (S.rows.length === 1 ? '' : 's');
    if (S.page.content.view === 'board') renderBoardView(); else renderGrid();
  }
  function cellHtml(f, v) {
    var dis = S.canEdit ? '' : ' disabled';
    if (f.type === 'checkbox') return '<td class="cb"><input type="checkbox" data-cell="' + esc(f.id) + '"' + (v ? ' checked' : '') + dis + ' /></td>';
    if (f.type === 'select') {
      var opt = (f.options || []).find(function (o) { return o.id === v; });
      return '<td><select data-cell="' + esc(f.id) + '"' + dis + (opt ? ' style="color:' + esc(opt.color) + ';font-weight:600"' : '') + '><option value="">—</option>' +
        (f.options || []).map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === v ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('') + '</select></td>';
    }
    var type = { number: 'number', date: 'date', url: 'url' }[f.type] || 'text';
    var link = f.type === 'url' && v ? '<a href="' + esc(v) + '" target="_blank" rel="noopener" title="Open link" style="padding:0 10px">↗</a>' : '';
    return '<td><div class="row" style="gap:0"><input type="' + type + '" data-cell="' + esc(f.id) + '" value="' + esc(v == null ? '' : v) + '"' + (type === 'number' ? ' step="any"' : '') + dis + ' />' + link + '</div></td>';
  }
  function renderGrid() {
    var c = S.page.content;
    $('#dbBody').innerHTML = '<div class="db-wrap"><table class="db"><thead><tr>' + c.fields.map(function (f) {
      return '<th data-field="' + esc(f.id) + '" style="min-width:' + f.width + 'px" title="' + (S.canEdit ? 'Edit field' : '') + '"><span class="text-muted">' + FIELD_ICON[f.type] + '</span> ' + esc(f.name) + '</th>';
    }).join('') + '<th class="rowact"></th></tr></thead><tbody>' + S.rows.map(function (r) {
      return '<tr data-row="' + r.id + '">' + c.fields.map(function (f) { return cellHtml(f, r.cells[f.id]); }).join('') +
        '<td class="rowact">' + (S.canEdit ? '<button class="icon-btn sm" data-delrow="' + r.id + '" title="Delete row"><svg class="icon"><use href="#i-trash"/></svg></button>' : '') + '</td></tr>';
    }).join('') + '</tbody></table>' + (S.canEdit ? '<button class="db-add" data-addrow>+ New row</button>' : '') + '</div>';
  }
  function cardVal(f, v) {
    if (v == null || v === '' || v === false) return '';
    if (f.type === 'checkbox') return '<span>✓ ' + esc(f.name) + '</span>';
    if (f.type === 'select') { var o = (f.options || []).find(function (x) { return x.id === v; }); return o ? '<span style="color:' + esc(o.color) + '">◉ ' + esc(o.name) + '</span>' : ''; }
    if (f.type === 'date') return '<span>📅 ' + esc(v) + '</span>';
    return '<span class="ellipsis" style="max-width:220px">' + esc(f.name) + ': ' + esc(v) + '</span>';
  }
  function titleField() { var fs = S.page.content.fields; return fs.find(function (f) { return f.type === 'text'; }) || fs[0]; }
  function renderBoardView() {
    var c = S.page.content, gf = c.fields.find(function (f) { return f.id === c.group_by && f.type === 'select'; });
    if (!gf) { $('#dbBody').innerHTML = App.empty('Board view needs a Select field', 'Add a field of type “Select” (for example Status) to group cards into columns.', 'i-kanban'); return; }
    var tf = titleField();
    var cols = (gf.options || []).map(function (o) { return { id: o.id, name: o.name, color: o.color }; }).concat([{ id: '', name: 'No ' + gf.name, color: '#64748b' }]);
    $('#dbBody').innerHTML = '<div class="board">' + cols.map(function (col) {
      var items = S.rows.filter(function (r) { return (r.cells[gf.id] || '') === col.id; });
      return '<div class="board-col"><div class="board-col-head"><span class="row" style="gap:7px"><span class="dot" style="background:' + esc(col.color) + '"></span>' + esc(col.name) + '</span><span class="text-xs text-muted">' + items.length + '</span></div>' +
        '<div class="board-list" data-col="' + esc(col.id) + '">' + items.map(function (r) {
          return '<div class="board-card" draggable="' + S.canEdit + '" data-card="' + r.id + '"><strong>' + esc((tf && r.cells[tf.id]) || 'Untitled') + '</strong><div class="meta" style="flex-wrap:wrap">' +
            c.fields.filter(function (f) { return f !== tf && f !== gf; }).map(function (f) { return cardVal(f, r.cells[f.id]); }).join('') + '</div></div>';
        }).join('') + '</div>' + (S.canEdit ? '<button class="db-add" data-addcol="' + esc(col.id) + '">+ New</button>' : '') + '</div>';
    }).join('') + '</div>';
    var dragged = null;
    $$('#dbBody .board-card').forEach(function (card) {
      card.addEventListener('dragstart', function (ev) { dragged = card; card.classList.add('dragging'); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', card.dataset.card); });
      card.addEventListener('dragend', function () { card.classList.remove('dragging'); dragged = null; });
    });
    $$('#dbBody .board-list').forEach(function (list) {
      list.addEventListener('dragover', function (ev) { if (!dragged) return; ev.preventDefault(); list.classList.add('drag-over'); });
      list.addEventListener('dragleave', function () { list.classList.remove('drag-over'); });
      list.addEventListener('drop', function (ev) {
        ev.preventDefault(); list.classList.remove('drag-over');
        if (!dragged) return;
        var cells = {}; cells[gf.id] = list.dataset.col;
        patchRow(Number(dragged.dataset.card), cells).then(renderDbBody);
      });
    });
  }
  function onCellChange(ev) {
    var inp = ev.target.closest('[data-cell]'); if (!inp) return;
    var tr = inp.closest('[data-row]'); if (!tr) return;
    var f = S.page.content.fields.find(function (x) { return x.id === inp.dataset.cell; }); if (!f) return;
    var val = f.type === 'checkbox' ? inp.checked : f.type === 'number' ? (inp.value === '' ? null : Number(inp.value)) : inp.value;
    var cells = {}; cells[f.id] = val;
    patchRow(Number(tr.dataset.row), cells).then(function () {
      if (f.type === 'select' || f.type === 'url') {
        var r = S.rows.find(function (x) { return x.id === Number(tr.dataset.row); });
        var td = inp.closest('td'); if (r && td) td.outerHTML = cellHtml(f, r.cells[f.id]);
      }
    });
  }
  async function onDbClick(ev) {
    var th = ev.target.closest('th[data-field]');
    if (th && S.canEdit) { fieldDialog(S.page.content.fields.find(function (f) { return f.id === th.dataset.field; })); return; }
    var del = ev.target.closest('[data-delrow]');
    if (del) {
      var rid = Number(del.dataset.delrow);
      if (await App.run(del, function () { return api('/api/apps/docs/rows/' + rid, { method: 'DELETE' }); })) {
        S.rows = S.rows.filter(function (r) { return r.id !== rid; }); renderDbBody();
      }
      return;
    }
    if (ev.target.closest('[data-addrow]')) { addRow({}); return; }
    var addc = ev.target.closest('[data-addcol]');
    if (addc) { var gf = S.page.content.group_by, cells = {}; if (addc.dataset.addcol) cells[gf] = addc.dataset.addcol; addRow(cells, true); return; }
    var card = ev.target.closest('[data-card]');
    if (card) rowDialog(S.rows.find(function (r) { return r.id === Number(card.dataset.card); }));
  }
  async function patchRow(rid, cells) {
    setSaveState('Saving…');
    try {
      var d = await api('/api/apps/docs/rows/' + rid, { method: 'PATCH', body: { cells: cells } });
      var r = S.rows.find(function (x) { return x.id === rid; }); if (r) r.cells = d.row.cells;
      setSaveState('Saved');
    } catch (err) { setSaveState('Not saved'); App.toast(App.describe(err), true); }
  }
  async function addRow(cells, openDialog) {
    var d = await App.run(null, function () { return api('/api/apps/docs/pages/' + S.cur + '/rows', { method: 'POST', body: { cells: cells } }); });
    if (!d) return;
    S.rows.push(d.row); renderDbBody();
    if (openDialog) { rowDialog(d.row); return; }
    var inp = $('#dbBody tr[data-row="' + d.row.id + '"] input[type="text"]'); if (inp) inp.focus();
  }
  async function rowDialog(r) {
    if (!r) return;
    var fields = S.page.content.fields.map(function (f) {
      var v = r.cells[f.id];
      if (f.type === 'checkbox') return { name: f.id, label: f.name, type: 'checkbox', value: !!v };
      if (f.type === 'select') return { name: f.id, label: f.name, type: 'select', value: v || '', options: [['', '—']].concat((f.options || []).map(function (o) { return [o.id, o.name]; })) };
      return { name: f.id, label: f.name, type: { number: 'number', date: 'date', url: 'url' }[f.type] || 'text', value: v == null ? '' : v, step: f.type === 'number' ? 'any' : null };
    });
    if (S.canEdit) fields.push({ type: 'html', name: '_del', html: '<div style="grid-column:span 2"><button type="button" class="btn btn-xs btn-danger" id="rowDel">Delete row</button></div>' });
    var prom = App.form('Edit row', fields, 'Save', true);
    var del = $('#rowDel');
    if (del) del.addEventListener('click', function () { App.closeDialog({ _delete: true }); });
    var v = await prom; if (!v || !S.canEdit) return;
    if (v._delete) {
      if (await App.run(null, function () { return api('/api/apps/docs/rows/' + r.id, { method: 'DELETE' }); }, 'Row deleted')) { S.rows = S.rows.filter(function (x) { return x.id !== r.id; }); renderDbBody(); }
      return;
    }
    var cells = {};
    S.page.content.fields.forEach(function (f) { if (f.id in v) cells[f.id] = f.type === 'number' ? (v[f.id] === '' ? null : v[f.id]) : v[f.id]; });
    await patchRow(r.id, cells); renderDbBody();
  }
  async function fieldDialog(f) {
    var fields = S.page.content.fields, isNew = !f;
    f = f || { id: uid(), name: 'Field ' + (fields.length + 1), type: 'text', width: 180 };
    var defs = [
      { name: 'name', label: 'Name', value: f.name, required: true, half: true },
      { name: 'type', label: 'Type', type: 'select', value: f.type, half: true, options: [['text', 'Text'], ['number', 'Number'], ['select', 'Select'], ['checkbox', 'Checkbox'], ['date', 'Date'], ['url', 'URL']] },
      { name: 'options', label: 'Select options (one per line)', type: 'textarea', rows: 4, value: (f.options || []).map(function (o) { return o.name; }).join('\n'), hint: 'Only used when the type is Select.' },
      { name: 'width', label: 'Column width (px)', type: 'number', min: 80, maxv: 600, value: f.width || 180, half: true }];
    if (!isNew) defs.push({ type: 'html', name: '_x', html: '<div class="row" style="grid-column:span 2;gap:8px"><button type="button" class="btn btn-xs btn-ghost" data-fa="left">← Move left</button><button type="button" class="btn btn-xs btn-ghost" data-fa="right">Move right →</button><span class="grow"></span><button type="button" class="btn btn-xs btn-danger" data-fa="delete">Delete field</button></div>' });
    var prom = App.form(isNew ? 'New field' : 'Edit field', defs, isNew ? 'Add field' : 'Save');
    $$('#appDialogBody [data-fa]').forEach(function (b) { b.addEventListener('click', function () { App.closeDialog({ _action: b.dataset.fa }); }); });
    var v = await prom; if (!v) return;
    if (v._action) {
      var i = fields.indexOf(f);
      if (v._action === 'delete') {
        if (fields.length === 1) { App.toast('A database needs at least one field.', true); return; }
        if (!(await App.confirm('Delete the field “' + f.name + '”? Its values are hidden from every row.', 'Delete field'))) return;
        fields.splice(i, 1);
      } else {
        var j = i + (v._action === 'left' ? -1 : 1);
        if (j < 0 || j >= fields.length) return;
        fields.splice(j, 0, fields.splice(i, 1)[0]);
      }
    } else {
      f.name = v.name.trim() || f.name; f.type = v.type; f.width = Math.max(80, Math.min(600, Number(v.width) || 180));
      if (f.type === 'select') {
        var old = f.options || [];
        f.options = v.options.split('\n').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 50).map(function (n, k) {
          return old.find(function (o) { return o.name === n; }) || { id: uid(), name: n, color: COLORS[k % COLORS.length] };
        });
      } else delete f.options;
      if (isNew) fields.push(f);
    }
    pending.content = true; await doSave();
    renderDatabase();
  }

  /* ── search & boot ──────────────────────────────────── */
  $('#docSearch').addEventListener('input', App.debounce(async function () {
    var q = $('#docSearch').value.trim();
    if (q.length < 2) { $('#searchResults').hidden = true; $('#treeWrap').hidden = false; return; }
    var d;
    try { d = await api('/api/apps/docs/search?q=' + encodeURIComponent(q)); } catch (err) { return; }
    $('#searchResults').innerHTML = d.results.length ? d.results.map(function (r) {
      return '<div class="tree-item" data-id="' + r.id + '" style="flex-wrap:wrap"><span class="t-icon">' + esc(r.icon || '📄') + '</span><span class="t-title">' + esc(r.title || 'Untitled') + '</span>' +
        (r.snippet ? '<div class="text-xs text-muted" style="width:100%;padding-left:24px;white-space:normal">' + esc(r.snippet.slice(0, 110)) + '</div>' : '') + '</div>';
    }).join('') : '<p class="text-sm text-muted" style="padding:6px 10px">No matches.</p>';
    $('#searchResults').hidden = false; $('#treeWrap').hidden = true;
  }, 250));
  window.addEventListener('hashchange', function () {
    var m = location.hash.match(/^#p(\d+)$/);
    if (m && Number(m[1]) !== S.cur) openPage(Number(m[1]));
  });

  App.ready.then(function (me) {
    if (me) S.canEdit = ['owner', 'admin', 'member', 'client'].indexOf(me.user.role) !== -1;
    return loadTree();
  }).then(function () {
    var m = location.hash.match(/^#p(\d+)$/), last = Number(localStorage.getItem('docs_last'));
    var target = m ? Number(m[1]) : (S.pages.some(function (p) { return p.id === last; }) ? last : (kids(null)[0] || {}).id);
    if (target) openPage(target);
    else main.innerHTML = App.empty('No pages yet', 'Create your first page from the sidebar.', 'i-doc');
  }).catch(function (err) { App.toast(App.describe(err), true); });
})();
