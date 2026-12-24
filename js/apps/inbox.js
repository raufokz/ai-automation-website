/* Inbox — shared support desk (Chatwoot-style). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { state: null, assignee: 'all', status: 'open', q: '', convs: [], current: null, lastMsgId: 0,
            privateMode: false, cannedIdx: 0, listTimer: null, threadTimer: null };
  var PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'];

  async function loadState() {
    S.state = await api('/api/apps/inbox/state');
    $('#cntMine').textContent = S.state.counts.mine ? '(' + S.state.counts.mine + ')' : '';
    $('#cntUn').textContent = S.state.counts.unassigned ? '(' + S.state.counts.unassigned + ')' : '';
    renderSettings();
  }

  /* ── conversation list ─────────────────────────────── */
  async function loadList(silent) {
    var params = new URLSearchParams({ status: S.status, assignee: S.assignee });
    if (S.q) params.set('q', S.q);
    try {
      var data = await api('/api/apps/inbox/conversations?' + params);
      S.convs = data.conversations;
      renderList();
    } catch (err) { if (!silent) App.toast(App.describe(err), true); }
  }

  function renderList() {
    var box = $('#convList');
    if (!S.convs.length) { box.innerHTML = App.empty('No conversations', 'Nothing matches this filter yet.', 'i-chat'); return; }
    box.innerHTML = S.convs.map(function (c) {
      var name = c.contact_name || c.contact_email || ('Visitor #' + c.contact_id);
      var labels = (c.labels || []).map(labelChip).join(' ');
      return '<div class="conv-item' + (S.current && S.current.id === c.id ? ' active' : '') + (c.unread_agent ? ' unread' : '') +
        '" data-id="' + c.id + '">' + App.avatar(name) + '<div class="grow"><div class="top"><strong class="ellipsis">' + esc(name) +
        '</strong><small class="text-muted nowrap">' + App.ago(c.last_message_at || c.created_at) + '</small></div>' +
        '<div class="prev ellipsis">' + (c.last_sender === 'agent' ? '↩ ' : '') + esc(c.last_body || c.subject || '—') + '</div>' +
        '<div class="row mt-1" style="gap:6px;margin-top:6px"><span class="text-xs text-muted">#' + c.id + ' · ' + esc(c.channel_name || '') + '</span>' +
        (c.priority !== 'none' ? '<span class="text-xs prio-' + esc(c.priority) + '">● ' + esc(c.priority) + '</span>' : '') +
        (c.assignee_name ? '<span class="text-xs text-muted">→ ' + esc(c.assignee_name) + '</span>' : '') + labels + '</div></div></div>';
    }).join('');
  }

  function labelChip(title) {
    var l = (S.state && S.state.labels || []).find(function (x) { return x.title === title; });
    return '<span class="label-chip"><i style="background:' + esc(l ? l.color : '#94a3b8') + '"></i>' + esc(title) + '</span>';
  }

  /* ── thread ─────────────────────────────────────────── */
  async function openConversation(id) {
    S.current = { id: id };
    S.lastMsgId = 0;
    location.hash = 'c' + id;
    renderList();
    var data;
    try { data = await api('/api/apps/inbox/conversations/' + id); }
    catch (err) { App.toast(App.describe(err), true); return; }
    S.current = data.conversation;
    S.contact = data.contact;
    S.channel = data.channel;
    renderThreadShell();
    appendMessages(data.messages);
    renderContact();
    clearInterval(S.threadTimer);
    S.threadTimer = setInterval(pollThread, 3000);
    var item = S.convs.find(function (c) { return c.id === id; });
    if (item) { item.unread_agent = 0; renderList(); }
  }

  function renderThreadShell() {
    var c = S.current, ct = S.contact || {};
    var name = ct.name || ct.email || ('Visitor #' + c.contact_id);
    var statusBtns = c.status === 'resolved'
      ? '<button class="btn btn-xs btn-soft" data-status="open">Reopen</button>'
      : '<button class="btn btn-xs btn-primary" data-status="resolved">Resolve</button>' +
        (c.status !== 'pending' ? '<button class="btn btn-xs btn-ghost" data-status="pending">Mark pending</button>' : '<button class="btn btn-xs btn-ghost" data-status="open">Mark open</button>') +
        '<button class="btn btn-xs btn-ghost" data-status="snoozed">Snooze 4h</button>';
    $('#threadCol').innerHTML =
      '<div class="inbox-col-head" style="flex-direction:row;align-items:center">' + App.avatar(name) +
      '<div class="grow"><strong>' + esc(name) + '</strong><div class="text-xs text-muted">#' + c.id + ' · ' + esc(S.channel ? S.channel.name : '') + ' · ' + App.pill(c.status) + '</div></div>' +
      '<div class="row">' + statusBtns + '</div></div>' +
      '<div class="thread" id="thread"></div>' +
      '<div class="composer" id="composer"><div class="row"><div class="seg"><button type="button" data-mode="reply" class="active">Reply</button><button type="button" data-mode="note">Private note</button></div>' +
      '<span class="grow"></span>' + (S.state.ai ? '<button type="button" class="btn btn-xs btn-ghost" id="aiSuggest">✨ Suggest reply</button>' : '') +
      '<span class="text-xs text-muted">Type <span class="kbd">/</span> for canned · <span class="kbd">Ctrl</span>+<span class="kbd">Enter</span> to send</span></div>' +
      '<div class="canned-pop"><div class="canned-menu" id="cannedMenu" hidden></div><textarea id="replyBox" placeholder="Write a reply…" maxlength="8000"></textarea></div>' +
      '<div class="row"><span class="grow text-xs text-muted" id="composerHint"></span><button class="btn btn-sm btn-primary" id="sendBtn">Send</button></div></div>';
    $$('#threadCol [data-status]').forEach(function (b) {
      b.addEventListener('click', function () { updateConv({ status: b.getAttribute('data-status') }, b); });
    });
    $$('#composer [data-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.privateMode = b.getAttribute('data-mode') === 'note';
        $$('#composer [data-mode]').forEach(function (x) { x.classList.toggle('active', x === b); });
        $('#composer').classList.toggle('private', S.privateMode);
        $('#replyBox').placeholder = S.privateMode ? 'Private note — only your team sees this' : 'Write a reply…';
      });
    });
    var box = $('#replyBox');
    box.addEventListener('keydown', composerKeys);
    box.addEventListener('input', cannedCheck);
    $('#sendBtn').addEventListener('click', send);
    var ai = $('#aiSuggest');
    if (ai) ai.addEventListener('click', function () {
      App.run(ai, async function () {
        var r = await api('/api/apps/inbox/conversations/' + S.current.id + '/suggest', { method: 'POST', body: { mode: 'reply' } });
        box.value = r.text; box.focus(); App.refreshCredits();
      });
    });
    $('#composerHint').textContent = S.channel && S.channel.kind === 'website' ? 'Visitor sees replies in the chat widget.' : 'Replies are posted to the channel webhook if configured.';
  }

  function appendMessages(messages) {
    var thread = $('#thread');
    if (!thread || !messages.length) return;
    var atBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
    messages.forEach(function (m) {
      S.lastMsgId = Math.max(S.lastMsgId, m.id);
      var div = document.createElement('div');
      if (m.sender_type === 'system') {
        div.className = 'sys-line';
        div.textContent = m.body + ' · ' + App.fmtTime(m.created_at);
      } else {
        div.className = 'bubble ' + (m.sender_type === 'contact' ? 'in' : (m.private ? 'note' : 'out'));
        div.innerHTML = esc(m.body) + '<small>' + (m.private ? '🔒 Private · ' : '') +
          (m.sender_type === 'agent' ? esc(m.agent_name || 'Agent') + ' · ' : '') + App.fmtDate(m.created_at, true) + '</small>';
      }
      thread.appendChild(div);
    });
    if (atBottom || messages.length > 1) thread.scrollTop = thread.scrollHeight;
  }

  async function pollThread() {
    if (!S.current || !S.current.id || document.hidden) return;
    try {
      var data = await api('/api/apps/inbox/conversations/' + S.current.id + '?after=' + S.lastMsgId);
      appendMessages(data.messages);
      if (data.conversation.status !== S.current.status) openConversation(S.current.id);
    } catch (e) { /* transient */ }
  }

  async function send() {
    var box = $('#replyBox');
    var text = box.value.trim();
    if (!text) return;
    var btn = $('#sendBtn');
    var ok = await App.run(btn, function () {
      return api('/api/apps/inbox/conversations/' + S.current.id + '/messages', { method: 'POST', body: { body: text, private: S.privateMode } });
    });
    if (ok) { box.value = ''; pollThread(); loadList(true); }
  }

  function composerKeys(ev) {
    var menu = $('#cannedMenu');
    if (!menu.hidden) {
      var items = $$('button', menu);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        S.cannedIdx = (S.cannedIdx + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach(function (b, i) { b.classList.toggle('active', i === S.cannedIdx); });
        return;
      }
      if (ev.key === 'Enter' && items[S.cannedIdx]) { ev.preventDefault(); items[S.cannedIdx].click(); return; }
      if (ev.key === 'Escape') { menu.hidden = true; return; }
    }
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send(); }
  }

  function cannedCheck() {
    var box = $('#replyBox'), menu = $('#cannedMenu');
    var m = box.value.match(/(?:^|\s)\/([a-z0-9_-]*)$/i);
    if (!m) { menu.hidden = true; return; }
    var term = m[1].toLowerCase();
    var list = S.state.canned.filter(function (c) { return c.short_code.indexOf(term) === 0 || c.content.toLowerCase().indexOf(term) > -1; }).slice(0, 8);
    if (!list.length) { menu.hidden = true; return; }
    S.cannedIdx = 0;
    menu.innerHTML = list.map(function (c, i) {
      return '<button type="button" class="' + (i === 0 ? 'active' : '') + '" data-id="' + c.id + '"><b>/' + esc(c.short_code) + '</b> <span class="text-muted">' + esc(c.content.slice(0, 80)) + '</span></button>';
    }).join('');
    menu.hidden = false;
    $$('button', menu).forEach(function (b) {
      b.addEventListener('click', function () {
        var c = S.state.canned.find(function (x) { return String(x.id) === b.getAttribute('data-id'); });
        var name = S.contact && S.contact.name ? S.contact.name.split(' ')[0] : 'there';
        box.value = box.value.replace(/\/[a-z0-9_-]*$/i, '') + c.content.replace(/\{\{\s*name\s*\}\}/g, name);
        menu.hidden = true; box.focus();
      });
    });
  }

  async function updateConv(patch, btn) {
    var r = await App.run(btn, function () { return api('/api/apps/inbox/conversations/' + S.current.id, { method: 'PATCH', body: patch }); });
    if (!r) return;
    S.current = r.conversation;
    S.lastMsgId = 0;
    await openConversation(S.current.id);
    loadList(true); loadState();
  }

  /* ── contact side panel ─────────────────────────────── */
  function renderContact() {
    var c = S.current, ct = S.contact || {};
    var members = S.state.members.map(function (m) { return [m.id, m.name || m.email]; });
    var attrs = ct.attrs || {};
    $('#contactCol').innerHTML =
      '<div class="side-section"><h4>Contact</h4>' +
      '<div class="field"><input id="ctName" placeholder="Name" value="' + esc(ct.name || '') + '" /></div>' +
      '<div class="field"><input id="ctEmail" placeholder="Email" value="' + esc(ct.email || '') + '" /></div>' +
      '<div class="field"><input id="ctPhone" placeholder="Phone" value="' + esc(ct.phone || '') + '" /></div>' +
      '<div class="field"><input id="ctCompany" placeholder="Company" value="' + esc(ct.company || '') + '" /></div>' +
      '<div class="field"><textarea id="ctNotes" class="sm" placeholder="Notes">' + esc(ct.notes || '') + '</textarea></div>' +
      '<button class="btn btn-xs btn-soft" id="ctSave">Save contact</button>' +
      (attrs.referrer ? '<p class="text-xs text-muted mt-2 ellipsis" title="' + esc(attrs.referrer) + '">From: ' + esc(attrs.referrer) + '</p>' : '') + '</div>' +
      '<div class="side-section"><h4>Conversation</h4>' +
      '<div class="field"><label class="text-xs">Assignee</label><select id="cvAssignee"><option value="">Unassigned</option>' +
      members.map(function (m) { return '<option value="' + m[0] + '"' + (c.assignee_id === m[0] ? ' selected' : '') + '>' + esc(m[1]) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label class="text-xs">Priority</label><select id="cvPriority">' +
      PRIORITIES.map(function (p) { return '<option' + (c.priority === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div>' +
      '<label class="text-xs" style="display:block;margin-bottom:6px">Labels</label><div class="chip-row" id="cvLabels">' +
      (S.state.labels.length ? S.state.labels.map(function (l) {
        var on = (c.labels || []).indexOf(l.title) > -1;
        return '<label class="label-chip" style="cursor:pointer;' + (on ? 'border-color:' + esc(l.color) : 'opacity:.55') + '"><input type="checkbox" hidden value="' + esc(l.title) + '"' + (on ? ' checked' : '') + '/><i style="background:' + esc(l.color) + '"></i>' + esc(l.title) + '</label>';
      }).join('') : '<span class="text-xs text-muted">Create labels in Channels &amp; settings.</span>') + '</div>' +
      (S.state.ai ? '<button class="btn btn-xs btn-ghost mt-2" id="aiSummary">✨ Summarise conversation</button><div id="aiSummaryOut" class="text-sm mt-2" style="white-space:pre-wrap"></div>' : '') + '</div>' +
      '<div class="side-section"><h4>Previous conversations</h4>' +
      ((ct.previous || []).length ? ct.previous.map(function (p) {
        return '<div class="row" style="padding:4px 0;cursor:pointer" data-prev="' + p.id + '"><span class="grow text-sm">#' + p.id + ' · ' + App.fmtDate(p.created_at) + '</span>' + App.pill(p.status) + '</div>';
      }).join('') : '<span class="text-xs text-muted">None</span>') + '</div>';
    $('#ctSave').addEventListener('click', function (ev) {
      App.run(ev.currentTarget, function () {
        return api('/api/apps/inbox/contacts/' + ct.id, { method: 'PUT', body: {
          name: $('#ctName').value, email: $('#ctEmail').value, phone: $('#ctPhone').value,
          company: $('#ctCompany').value, notes: $('#ctNotes').value } });
      }, 'Contact saved').then(function (r) { if (r) loadList(true); });
    });
    $('#cvAssignee').addEventListener('change', function (ev) { updateConv({ assignee_id: ev.target.value || null }); });
    $('#cvPriority').addEventListener('change', function (ev) { updateConv({ priority: ev.target.value }); });
    $$('#cvLabels input').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var labels = $$('#cvLabels input').filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
        updateConv({ labels: labels });
      });
    });
    $$('[data-prev]').forEach(function (el) { el.addEventListener('click', function () { openConversation(Number(el.getAttribute('data-prev'))); }); });
    var sum = $('#aiSummary');
    if (sum) sum.addEventListener('click', function () {
      App.run(sum, async function () {
        var r = await api('/api/apps/inbox/conversations/' + c.id + '/suggest', { method: 'POST', body: { mode: 'summary' } });
        $('#aiSummaryOut').textContent = r.text; App.refreshCredits();
      });
    });
  }

  /* ── new conversation ───────────────────────────────── */
  $('#newConvBtn').addEventListener('click', async function () {
    var v = await App.form('Start a conversation', [
      { name: 'email', label: 'Contact email', type: 'email', required: true, half: true },
      { name: 'name', label: 'Contact name', half: true },
      { name: 'subject', label: 'Subject' },
      { name: 'body', label: 'Message', type: 'textarea', required: true }
    ], 'Send');
    if (!v) return;
    var r = await App.run(null, function () { return api('/api/apps/inbox/conversations', { method: 'POST', body: v }); });
    if (r) {
      App.toast(r.email_delivery === 'sent' ? 'Conversation started and email sent.' : 'Conversation started. Email is ' + r.email_delivery + ' (SMTP not configured).');
      await loadList(); openConversation(r.id);
    }
  });

  /* ── contacts tab ───────────────────────────────────── */
  async function loadContacts() {
    var q = $('#contactSearch').value.trim();
    var data = await api('/api/apps/inbox/contacts' + (q ? '?q=' + encodeURIComponent(q) : ''));
    var box = $('#contactsTable');
    if (!data.contacts.length) { box.innerHTML = App.empty('No contacts yet', 'Contacts are created when visitors chat or you start a conversation.', 'i-lead'); return; }
    box.innerHTML = '<table class="data"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Company</th><th>Conversations</th><th>Last seen</th><th></th></tr></thead><tbody>' +
      data.contacts.map(function (c) {
        return '<tr class="clickable" data-id="' + c.id + '"><td>' + esc(c.name || '—') + '</td><td>' + esc(c.email || '—') + '</td><td>' + esc(c.phone || '—') +
          '</td><td>' + esc(c.company || '—') + '</td><td>' + c.conversations + '</td><td>' + App.ago(c.last_seen || c.created_at) +
          '</td><td><button class="icon-btn sm" data-del="' + c.id + '" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></td></tr>';
      }).join('') + '</tbody></table>';
    $$('#contactsTable tr[data-id]').forEach(function (tr) {
      tr.addEventListener('click', async function (ev) {
        var id = tr.getAttribute('data-id');
        if (ev.target.closest('[data-del]')) {
          if (!(await App.confirm('Delete this contact and all of their conversations?', 'Delete'))) return;
          if (await App.run(null, function () { return api('/api/apps/inbox/contacts/' + id, { method: 'DELETE' }); }, 'Contact deleted')) loadContacts();
          return;
        }
        var c = data.contacts.find(function (x) { return String(x.id) === id; });
        var v = await App.form('Edit contact', [
          { name: 'name', label: 'Name', value: c.name, half: true }, { name: 'email', label: 'Email', value: c.email, half: true },
          { name: 'phone', label: 'Phone', value: c.phone, half: true }, { name: 'company', label: 'Company', value: c.company, half: true },
          { name: 'notes', label: 'Notes', type: 'textarea', value: '' }
        ]);
        if (v && await App.run(null, function () { return api('/api/apps/inbox/contacts/' + id, { method: 'PUT', body: v }); }, 'Saved')) loadContacts();
      });
    });
  }
  $('#contactSearch').addEventListener('input', App.debounce(loadContacts, 300));

  /* ── reports tab ────────────────────────────────────── */
  async function loadReports() {
    var r = await api('/api/apps/inbox/reports');
    var frt = r.avg_first_response_sec == null ? '—' : (r.avg_first_response_sec < 3600 ? Math.round(r.avg_first_response_sec / 60) + ' min' : (r.avg_first_response_sec / 3600).toFixed(1) + ' h');
    $('#reportMetrics').innerHTML = [['Conversations', r.totals.conversations], ['Resolved', r.totals.resolved], ['Messages received', r.totals.incoming], ['Avg first response', frt]]
      .map(function (m) { return '<div class="metric"><span>' + m[0] + '</span><strong>' + esc(m[1]) + '</strong></div>'; }).join('');
    var days = [], max = 1, map = {};
    r.daily.forEach(function (d) { map[d.day] = d.n; max = Math.max(max, d.n); });
    for (var i = 13; i >= 0; i--) { var d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); days.push([d, map[d] || 0]); }
    $('#reportDaily').innerHTML = '<div style="display:flex;align-items:flex-end;gap:6px;height:160px">' + days.map(function (d) {
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px" title="' + d[0] + ': ' + d[1] + '"><span class="text-xs text-muted">' + (d[1] || '') +
        '</span><div style="width:100%;height:' + Math.max(2, d[1] / max * 120) + 'px;border-radius:5px;background:linear-gradient(var(--cyan),var(--violet))"></div><span class="text-xs text-muted">' + d[0].slice(8) + '</span></div>';
    }).join('') + '</div>';
    $('#reportAgents').innerHTML = r.agents.length ? '<table class="data"><thead><tr><th>Agent</th><th>Open</th><th>Resolved</th></tr></thead><tbody>' +
      r.agents.map(function (a) { return '<tr><td>' + esc(a.name || a.email) + '</td><td>' + (a.open || 0) + '</td><td>' + (a.resolved || 0) + '</td></tr>'; }).join('') + '</tbody></table>'
      : App.empty('No assigned conversations yet', '', 'i-lead');
  }

  /* ── settings tab ───────────────────────────────────── */
  function renderSettings() {
    var st = S.state;
    var origin = location.origin;
    $('#channelsList').innerHTML = st.channels.map(function (ch) {
      var s = ch.settings || {};
      var snippet = ch.kind === 'website'
        ? '<script src="' + origin + '/inbox-widget.js" data-inbox="' + ch.token + '" async></' + 'script>'
        : 'POST ' + origin + '/api/inbox-public/' + ch.token + '/incoming\n{"contact": {"identifier": "user-42", "name": "Asha", "email": "asha@example.com"}, "body": "Hello"}';
      return '<div class="list-row" style="flex-direction:column;align-items:stretch"><div class="row"><span class="dot" style="background:' + esc(s.color || '#22d3ee') + '"></span><strong class="grow">' + esc(ch.name) +
        '</strong><span class="tag">' + (ch.kind === 'website' ? 'Website widget' : 'API channel') + '</span>' + (ch.active ? '' : App.pill('inactive')) +
        (ch.kind === 'website' ? '<button class="btn btn-xs btn-soft" data-preview="' + esc(ch.token) + '">Preview widget</button>' : '') +
        '<button class="btn btn-xs btn-ghost" data-edit="' + ch.id + '">Edit</button><button class="btn btn-xs btn-ghost" data-rotate="' + ch.id + '">Rotate token</button>' +
        '<button class="icon-btn sm" data-delch="' + ch.id + '" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div>' +
        '<div class="code-box mt-2">' + esc(snippet) + '</div><div class="row mt-2"><button class="btn btn-xs btn-ghost" data-copy="' + esc(snippet) + '"><svg class="icon no-move"><use href="#i-copy"/></svg> Copy</button>' +
        '<span class="text-xs text-muted">' + (ch.kind === 'website' ? 'Paste before &lt;/body&gt; on any site.' + (s.allowed_domains ? ' Allowed: ' + esc(s.allowed_domains) : ' Any domain allowed.') : 'Agent replies are POSTed to ' + esc(s.webhook_url || '(no webhook set)')) + '</span></div></div>';
    }).join('') || App.empty('No channels', '', 'i-chat');
    $$('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { App.copy(b.getAttribute('data-copy')); }); });
    $$('[data-edit]').forEach(function (b) { b.addEventListener('click', function () { editChannel(st.channels.find(function (c) { return String(c.id) === b.getAttribute('data-edit'); })); }); });
    $$('[data-rotate]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!(await App.confirm('Rotate the token? The old embed code stops working immediately.', 'Rotate'))) return;
        if (await App.run(b, function () { return api('/api/apps/inbox/channels/' + b.getAttribute('data-rotate') + '/rotate', { method: 'POST' }); }, 'Token rotated')) loadState();
      });
    });
    $$('[data-delch]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!(await App.confirm('Delete this channel?', 'Delete'))) return;
        var r = await App.run(b, function () { return api('/api/apps/inbox/channels/' + b.getAttribute('data-delch'), { method: 'DELETE' }); });
        if (r) { App.toast(r.note || 'Channel deleted'); loadState(); }
      });
    });
    $$('[data-preview]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (document.getElementById('aasInboxPreview')) { App.toast('Widget already loaded — see the bubble at the bottom right.'); return; }
        localStorage.removeItem('aas_inbox_vt_' + b.getAttribute('data-preview'));
        var s = document.createElement('script');
        s.id = 'aasInboxPreview'; s.src = '/inbox-widget.js'; s.setAttribute('data-inbox', b.getAttribute('data-preview')); s.async = true;
        document.body.appendChild(s);
        App.toast('Widget loaded as a new visitor — chat with yourself from the bubble.');
      });
    });
    $('#cannedList').innerHTML = st.canned.length ? st.canned.map(function (c) {
      return '<div class="list-row"><div class="grow"><strong>/' + esc(c.short_code) + '</strong><small style="white-space:pre-wrap">' + esc(c.content) + '</small></div><button class="icon-btn sm" data-delcan="' + c.id + '"><svg class="icon"><use href="#i-trash"/></svg></button></div>';
    }).join('') : '<p class="text-sm text-muted" style="padding:16px 20px;margin:0">Type /shortcode in a reply to insert. Use {{name}} for the contact\'s first name.</p>';
    $('#labelsList').innerHTML = st.labels.length ? st.labels.map(function (l) {
      return '<div class="list-row"><span class="label-chip"><i style="background:' + esc(l.color) + '"></i>' + esc(l.title) + '</span><span class="grow"></span><button class="icon-btn sm" data-dellab="' + l.id + '"><svg class="icon"><use href="#i-trash"/></svg></button></div>';
    }).join('') : '<p class="text-sm text-muted" style="padding:16px 20px;margin:0">No labels yet.</p>';
    $$('[data-delcan]').forEach(function (b) { b.addEventListener('click', function () { App.run(b, function () { return api('/api/apps/inbox/canned/' + b.getAttribute('data-delcan'), { method: 'DELETE' }); }).then(loadState); }); });
    $$('[data-dellab]').forEach(function (b) { b.addEventListener('click', function () { App.run(b, function () { return api('/api/apps/inbox/labels/' + b.getAttribute('data-dellab'), { method: 'DELETE' }); }).then(loadState); }); });
  }

  async function editChannel(ch) {
    var s = (ch && ch.settings) || {};
    var kind = ch ? ch.kind : null;
    var fields = [];
    if (!ch) fields.push({ name: 'kind', label: 'Type', type: 'select', options: [['website', 'Website live-chat widget'], ['api', 'API channel (other systems post messages)']] });
    fields = fields.concat([
      { name: 'name', label: 'Name', value: ch ? ch.name : '', required: true, half: true },
      { name: 'color', label: 'Widget colour', type: 'color', value: s.color || '#22d3ee', half: true },
      { name: 'greeting', label: 'Greeting', value: s.greeting || 'Hi there! How can we help?' },
      { name: 'away_message', label: 'Reply-time note', value: s.away_message || 'We typically reply within a few hours.' },
      { name: 'allowed_domains', label: 'Allowed domains (comma separated, empty = any)', value: s.allowed_domains || '', placeholder: 'example.com, shop.example.com' },
      { name: 'require_email', label: 'Ask visitors for their email before chatting', type: 'checkbox', value: s.require_email },
      { name: 'email_replies', label: 'Email agent replies to visitors who left (needs SMTP)', type: 'checkbox', value: s.email_replies },
      { name: 'webhook_url', label: 'Webhook URL for agent replies (API channels, https)', value: s.webhook_url || '', type: 'url' }
    ]);
    if (ch) fields.push({ name: 'active', label: 'Active', type: 'checkbox', value: !!ch.active });
    var v = await App.form(ch ? 'Edit channel' : 'Add channel', fields, ch ? 'Save' : 'Create');
    if (!v) return;
    var r = await App.run(null, function () {
      return ch ? api('/api/apps/inbox/channels/' + ch.id, { method: 'PUT', body: v }) : api('/api/apps/inbox/channels', { method: 'POST', body: v });
    }, 'Channel saved');
    if (r) loadState();
  }
  $('#addChannelBtn').addEventListener('click', function () { editChannel(null); });
  $('#addCannedBtn').addEventListener('click', async function () {
    var v = await App.form('Canned response', [
      { name: 'short_code', label: 'Short code', required: true, placeholder: 'thanks' },
      { name: 'content', label: 'Content', type: 'textarea', required: true, placeholder: 'Thanks {{name}}! …' }]);
    if (v && await App.run(null, function () { return api('/api/apps/inbox/canned', { method: 'POST', body: v }); }, 'Saved')) loadState();
  });
  $('#addLabelBtn').addEventListener('click', async function () {
    var v = await App.form('Label', [{ name: 'title', label: 'Title', required: true, half: true }, { name: 'color', label: 'Colour', type: 'color', value: '#a78bfa', half: true }]);
    if (v && await App.run(null, function () { return api('/api/apps/inbox/labels', { method: 'POST', body: v }); }, 'Label added')) loadState();
  });

  /* ── wiring ─────────────────────────────────────────── */
  $$('#assigneeSeg button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.assignee = b.getAttribute('data-a');
      $$('#assigneeSeg button').forEach(function (x) { x.classList.toggle('active', x === b); });
      loadList();
    });
  });
  $('#statusFilter').addEventListener('change', function (ev) { S.status = ev.target.value; loadList(); });
  $('#convSearch').addEventListener('input', App.debounce(function (ev) { S.q = ev.target.value.trim(); loadList(); }, 300));
  $('#convList').addEventListener('click', function (ev) {
    var item = ev.target.closest('.conv-item');
    if (item) openConversation(Number(item.getAttribute('data-id')));
  });
  App.tabs('[data-tabs="inbox"]', function (name) {
    if (name === 'contacts') loadContacts();
    if (name === 'reports') loadReports();
  });

  (async function init() {
    try { await loadState(); } catch (err) { App.toast(App.describe(err), true); return; }
    await loadList();
    var m = location.hash.match(/^#c(\d+)$/);
    if (m) openConversation(Number(m[1]));
    S.listTimer = setInterval(function () { if (!document.hidden) loadList(true); }, 6000);
  })();
})();
