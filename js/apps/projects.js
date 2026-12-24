/* Projects — work packages, board, Gantt, time (OpenProject-style). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var S = { projects: [], members: [], types: [], statuses: [], priorities: [], pid: null, wps: [], tab: 'list', zoom: 10, open: null };
  var STATUS_LABEL = { new: 'New', in_progress: 'In progress', in_review: 'In review', on_hold: 'On hold', done: 'Done', closed: 'Closed', rejected: 'Rejected' };
  var HEALTH = { not_set: 'Not set', on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' };
  var BOARD_COLS = ['new', 'in_progress', 'in_review', 'on_hold', 'done'];
  var memberName = function (id) { var m = S.members.find(function (x) { return x.id === id; }); return m ? (m.name || m.email) : ''; };
  var today = new Date().toISOString().slice(0, 10);

  async function loadProjects() {
    var d = await api('/api/apps/projects/projects');
    S.projects = d.projects; S.members = d.members; S.types = d.types; S.statuses = d.statuses; S.priorities = d.priorities;
    $('#fType').innerHTML = '<option value="">All types</option>' + S.types.map(function (t) { return '<option>' + t + '</option>'; }).join('');
    $('#fStatus').innerHTML = '<option value="">All statuses</option>' + S.statuses.map(function (s) { return '<option value="' + s + '">' + STATUS_LABEL[s] + '</option>'; }).join('');
    $('#fAssignee').innerHTML = '<option value="">Anyone</option><option value="none">Unassigned</option>' + S.members.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name || m.email) + '</option>'; }).join('');
    renderProjects();
    if (!S.pid || !S.projects.some(function (p) { return p.id === S.pid; })) {
      var first = S.projects.find(function (p) { return !p.archived; });
      S.pid = first ? first.id : null;
    }
    selectProject(S.pid);
  }

  function renderProjects() {
    var showArch = $('#showArchived').checked;
    var list = S.projects.filter(function (p) { return showArch || !p.archived; });
    $('#projList').innerHTML = list.length ? list.map(function (p) {
      return '<div class="proj-item' + (p.id === S.pid ? ' active' : '') + '" data-id="' + p.id + '"><span class="sw" style="background:' + esc(p.color) + '"></span><span class="grow ellipsis">' +
        esc(p.name) + (p.archived ? ' <span class="text-xs text-muted">(archived)</span>' : '') + '</span><span class="text-xs text-muted">' + p.open + '</span></div>';
    }).join('') : '<div style="padding:14px"><p class="text-sm text-muted" style="margin:0 0 10px">No projects yet.</p><button class="btn btn-primary btn-sm" type="button" data-newproj>+ Create project</button></div>';
  }

  function selectProject(pid) {
    S.pid = pid;
    renderProjects();
    var p = S.projects.find(function (x) { return x.id === pid; });
    $('#projActions').hidden = !p;
    $('#projMain').hidden = !p;
    if (!p) {
      $('#projTitle').textContent = 'Projects';
      $('#projSub').textContent = 'Create your first project to start planning work.';
      return;
    }
    $('#projTitle').innerHTML = esc(p.name) + ' <span class="status-pill ' + (p.health === 'on_track' ? 'done' : p.health === 'at_risk' ? 'pending' : p.health === 'off_track' ? 'failed' : '') + '" style="vertical-align:middle;font-size:.7rem">' + HEALTH[p.health] + '</span>';
    $('#projSub').textContent = (p.description || '').slice(0, 220) || (p.identifier + ' · ' + p.total + ' work packages · ' + Number(p.hours).toFixed(1) + ' h logged');
    $('#exportCsv').href = '/api/apps/projects/projects/' + pid + '/export.csv';
    refresh();
  }

  async function refresh() {
    if (!S.pid) return;
    if (S.tab === 'overview') return loadOverview();
    if (S.tab === 'time') return loadTime();
    var q = new URLSearchParams();
    if ($('#wpSearch').value.trim()) q.set('q', $('#wpSearch').value.trim());
    if ($('#fType').value) q.set('type', $('#fType').value);
    if ($('#fStatus').value) q.set('status', $('#fStatus').value);
    if ($('#fAssignee').value) q.set('assignee', $('#fAssignee').value);
    if ($('#fClosed').checked) q.set('closed', '1');
    var d = await api('/api/apps/projects/projects/' + S.pid + '/work-packages?' + q);
    S.wps = d.work_packages;
    if (S.tab === 'list') renderTable();
    if (S.tab === 'board') renderBoard();
    if (S.tab === 'gantt') renderGantt();
  }

  /* tree ordering: parents followed by their children */
  function treeOrder(items) {
    var byParent = {}, ids = {};
    items.forEach(function (w) { ids[w.id] = true; });
    items.forEach(function (w) { var p = w.parent_id && ids[w.parent_id] ? w.parent_id : 0; (byParent[p] = byParent[p] || []).push(w); });
    var out = [];
    (function walk(pid, depth) { (byParent[pid] || []).forEach(function (w) { w._depth = depth; out.push(w); walk(w.id, depth + 1); }); })(0, 0);
    return out;
  }

  function renderTable() {
    var rows = treeOrder(S.wps);
    $('#wpTable').innerHTML = rows.length ? '<table class="data"><thead><tr><th>ID</th><th>Type</th><th style="min-width:280px">Subject</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Start</th><th>Finish</th><th>Progress</th><th>Spent</th></tr></thead><tbody>' +
      rows.map(function (w) {
        var overdue = w.due_date && w.due_date < today && ['done', 'closed', 'rejected'].indexOf(w.status) === -1;
        return '<tr class="clickable" data-id="' + w.id + '"><td class="mono text-muted">#' + w.id + '</td><td><span class="wp-type ' + w.type + '">' + w.type + '</span></td>' +
          '<td class="wrap"><span class="wp-tree-indent" style="width:' + (w._depth * 18) + 'px"></span>' + (w._depth ? '↳ ' : '') + esc(w.subject) + (w.comments ? ' <span class="text-xs text-muted">💬' + w.comments + '</span>' : '') + '</td>' +
          '<td>' + App.pill(w.status, STATUS_LABEL[w.status]) + '</td><td class="prio-' + w.priority + '">' + w.priority + '</td><td>' + esc(w.assignee_name || w.assignee_email || '—') + '</td>' +
          '<td>' + (w.start_date || '—') + '</td><td' + (overdue ? ' style="color:var(--danger)"' : '') + '>' + (w.due_date || '—') + '</td>' +
          '<td style="min-width:90px"><div class="progress"><span style="width:' + w.done_ratio + '%"></span></div></td><td>' + (w.spent ? Number(w.spent).toFixed(1) + 'h' : '—') + '</td></tr>';
      }).join('') + '</tbody></table>' : App.empty('No work packages', 'Create the first one with “Work package”.', 'i-kanban');
    $$('#wpTable tr[data-id]').forEach(function (tr) { tr.addEventListener('click', function () { openWp(Number(tr.getAttribute('data-id'))); }); });
  }

  /* ── board with drag & drop ─────────────────────────── */
  function renderBoard() {
    var cols = BOARD_COLS.concat($('#fClosed').checked ? ['closed', 'rejected'] : []);
    $('#board').innerHTML = cols.map(function (st) {
      var items = S.wps.filter(function (w) { return w.status === st; });
      return '<div class="board-col"><div class="board-col-head"><span>' + STATUS_LABEL[st] + '</span><span class="text-xs text-muted">' + items.length + '</span></div>' +
        '<div class="board-list" data-status="' + st + '">' + items.map(function (w) {
          return '<div class="board-card" draggable="true" data-id="' + w.id + '"><div class="row" style="gap:6px"><span class="wp-type ' + w.type + '">' + w.type + '</span><span class="text-xs text-muted mono">#' + w.id + '</span></div>' +
            '<div style="margin-top:6px">' + esc(w.subject) + '</div><div class="meta">' + (w.assignee_name ? App.avatar(w.assignee_name).replace('class="avatar"', 'class="avatar" style="width:22px;height:22px;font-size:.6rem"') : '') +
            (w.due_date ? '<span' + (w.due_date < today && st !== 'done' ? ' style="color:var(--danger)"' : '') + '>📅 ' + w.due_date + '</span>' : '') +
            '<span class="prio-' + w.priority + '">' + (w.priority !== 'normal' ? w.priority : '') + '</span></div></div>';
        }).join('') + '</div><button class="db-add" data-new="' + st + '">+ Add</button></div>';
    }).join('');
    var dragged = null;
    $$('#board .board-card').forEach(function (card) {
      card.addEventListener('dragstart', function (ev) { dragged = card; card.classList.add('dragging'); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', card.dataset.id); });
      card.addEventListener('dragend', function () { card.classList.remove('dragging'); dragged = null; });
      card.addEventListener('click', function () { openWp(Number(card.dataset.id)); });
    });
    $$('#board .board-list').forEach(function (list) {
      list.addEventListener('dragover', function (ev) {
        ev.preventDefault(); list.classList.add('drag-over');
        if (!dragged) return;
        var after = $$('.board-card:not(.dragging)', list).find(function (c) { var r = c.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
        if (after) list.insertBefore(dragged, after); else list.appendChild(dragged);
      });
      list.addEventListener('dragleave', function () { list.classList.remove('drag-over'); });
      list.addEventListener('drop', async function (ev) {
        ev.preventDefault(); list.classList.remove('drag-over');
        var ids = $$('.board-card', list).map(function (c) { return Number(c.dataset.id); });
        try { await api('/api/apps/projects/projects/' + S.pid + '/board', { method: 'POST', body: { status: list.dataset.status, ids: ids } }); }
        catch (err) { App.toast(App.describe(err), true); }
        refresh();
      });
    });
    $$('#board [data-new]').forEach(function (b) { b.addEventListener('click', function () { newWp({ status: b.dataset.new }); }); });
  }

  /* ── Gantt ──────────────────────────────────────────── */
  function parseDay(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fmtDay(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function renderGantt() {
    var rows = treeOrder(S.wps);
    var dated = rows.filter(function (w) { return w.start_date || w.due_date; });
    var DAY = 86400000, z = S.zoom;
    var min = parseDay(today) - 7 * DAY, max = parseDay(today) + 30 * DAY;
    dated.forEach(function (w) {
      var s = parseDay(w.start_date || w.due_date), e = parseDay(w.due_date || w.start_date);
      min = Math.min(min, s - 3 * DAY); max = Math.max(max, e + 7 * DAY);
    });
    var days = Math.round((max - min) / DAY) + 1, width = days * z;
    var ticks = '';
    for (var t = min; t <= max; t += DAY) {
      var d = new Date(t);
      var x = Math.round((t - min) / DAY * z);
      if (d.getUTCDate() === 1) ticks += '<div class="gantt-tick month" style="left:' + x + 'px"><span>' + d.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' }) + '</span></div>';
      else if (z >= 20 || (z >= 8 && d.getUTCDay() === 1)) ticks += '<div class="gantt-tick" style="left:' + x + 'px"><span style="top:24px">' + d.getUTCDate() + '</span></div>';
    }
    var todayX = Math.round((parseDay(today) - min) / DAY * z);
    var left = '<div class="gantt-head" style="padding:14px 12px;font-weight:600;color:var(--text)">Work package</div>' + rows.map(function (w) {
      return '<div class="gantt-row" data-id="' + w.id + '" style="cursor:pointer;padding-left:' + (12 + w._depth * 16) + 'px"><span class="wp-type ' + w.type + '">' + w.type.slice(0, 4) + '</span><span class="ellipsis">' + esc(w.subject) + '</span></div>';
    }).join('');
    var lanes = rows.map(function (w) {
      var bar = '';
      if (w.start_date || w.due_date) {
        var s = parseDay(w.start_date || w.due_date), e = parseDay(w.due_date || w.start_date);
        var x = Math.round((s - min) / DAY * z), wpx = Math.max(z, Math.round((e - s) / DAY * z + z));
        bar = '<div class="gantt-bar' + (w.type === 'milestone' ? ' milestone' : '') + '" data-id="' + w.id + '" style="left:' + x + 'px;width:' + wpx + 'px" title="' + esc(w.subject) + ' · ' + (w.start_date || '') + ' → ' + (w.due_date || '') + '">' +
          (w.type === 'milestone' ? '' : '<span class="fill" style="width:' + w.done_ratio + '%"></span>') + '</div>';
      }
      return '<div class="gantt-lane">' + bar + '</div>';
    }).join('');
    $('#gantt').innerHTML = rows.length ? '<div class="gantt-grid" style="grid-template-columns:260px ' + width + 'px"><div class="gantt-left">' + left + '</div><div class="gantt-right" style="width:' + width + 'px">' +
      '<div class="gantt-head">' + ticks + '</div>' + lanes + '<div class="gantt-today" style="left:' + todayX + 'px"></div></div></div>' : App.empty('Nothing to schedule', 'Add work packages with start and finish dates.', 'i-cal');
    $$('#gantt .gantt-row').forEach(function (r) { r.addEventListener('click', function () { openWp(Number(r.dataset.id)); }); });
    $$('#gantt .gantt-bar').forEach(function (bar) {
      bar.addEventListener('pointerdown', function (ev) {
        var startX = ev.clientX, origLeft = parseFloat(bar.style.left), moved = false;
        bar.setPointerCapture(ev.pointerId);
        function move(e) { var dx = e.clientX - startX; if (Math.abs(dx) > 3) moved = true; bar.style.left = (origLeft + dx) + 'px'; }
        async function up(e) {
          bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up);
          var deltaDays = Math.round((e.clientX - startX) / z);
          if (!moved) { openWp(Number(bar.dataset.id)); return; }
          if (!deltaDays) { bar.style.left = origLeft + 'px'; return; }
          var w = S.wps.find(function (x) { return x.id === Number(bar.dataset.id); });
          var patch = {};
          if (w.start_date) patch.start_date = fmtDay(parseDay(w.start_date) + deltaDays * DAY);
          if (w.due_date) patch.due_date = fmtDay(parseDay(w.due_date) + deltaDays * DAY);
          try { await api('/api/apps/projects/work-packages/' + w.id, { method: 'PATCH', body: patch }); App.toast('Moved ' + (deltaDays > 0 ? '+' : '') + deltaDays + ' day(s)'); }
          catch (err) { App.toast(App.describe(err), true); }
          refresh();
        }
        bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up);
      });
    });
  }

  /* ── overview ───────────────────────────────────────── */
  async function loadOverview() {
    var d = await api('/api/apps/projects/projects/' + S.pid + '/overview');
    var total = d.by_status.reduce(function (a, b) { return a + b.n; }, 0) || 1;
    var bars = function (items, key, label) {
      var max = Math.max.apply(null, items.map(function (i) { return i.n; }).concat([1]));
      return '<div class="bars">' + items.map(function (i) {
        return '<div class="bar-row"><span class="ellipsis">' + esc(label ? label(i[key]) : i[key]) + '</span><div class="progress"><span style="width:' + (i.n / max * 100) + '%"></span></div><span class="right">' + i.n + '</span></div>';
      }).join('') + '</div>';
    };
    $('#overviewBox').innerHTML =
      '<div class="metric-grid"><div class="metric"><span>Progress</span><strong>' + d.progress + '%</strong></div><div class="metric"><span>Work packages</span><strong>' + total +
      '</strong></div><div class="metric"><span>Estimated</span><strong>' + Number(d.estimated).toFixed(1) + ' h</strong></div><div class="metric"><span>Logged</span><strong>' + Number(d.spent).toFixed(1) + ' h</strong></div></div>' +
      '<div class="grid grid-2"><div class="panel"><div class="panel-head"><h3>By status</h3></div><div class="panel-body">' + (d.by_status.length ? bars(d.by_status, 'status', function (s) { return STATUS_LABEL[s]; }) : '<p class="text-muted">No data</p>') + '</div></div>' +
      '<div class="panel"><div class="panel-head"><h3>Open work by assignee</h3></div><div class="panel-body">' + (d.by_assignee.length ? bars(d.by_assignee, 'name') : '<p class="text-muted">No open work</p>') + '</div></div>' +
      '<div class="panel"><div class="panel-head"><h3>Upcoming deadlines</h3></div><div class="panel-body flush">' + (d.upcoming.length ? d.upcoming.map(function (w) {
        return '<div class="list-row clickable" data-wp="' + w.id + '" style="cursor:pointer"><span class="wp-type ' + w.type + '">' + w.type + '</span><div class="grow"><strong>' + esc(w.subject) + '</strong></div><span class="text-sm' + (w.due_date < today ? '" style="color:var(--danger)' : ' text-muted') + '">' + w.due_date + '</span></div>';
      }).join('') : '<p class="text-muted" style="padding:16px 20px;margin:0">Nothing due.</p>') + '</div></div>' +
      '<div class="panel"><div class="panel-head"><h3>Recent activity</h3></div><div class="panel-body"><div class="activity">' + (d.activity.length ? d.activity.map(function (a) {
        return '<div class="activity-item">' + App.avatar(a.user_name || '?') + '<div class="body"><strong>' + esc(a.user_name || 'Someone') + '</strong> <span class="text-muted">on</span> <a data-wp="' + a.wp_id + '" style="cursor:pointer">#' + a.wp_id + ' ' + esc(a.subject) + '</a><div class="text-sm">' +
          (a.kind === 'comment' ? '💬 ' : '') + esc(a.body.slice(0, 160)) + '</div><small>' + App.ago(a.created_at) + '</small></div></div>';
      }).join('') : '<p class="text-muted">No activity yet.</p>') + '</div></div></div></div>';
    $$('#overviewBox [data-wp]').forEach(function (el) { el.addEventListener('click', function () { openWp(Number(el.dataset.wp)); }); });
  }

  /* ── time ───────────────────────────────────────────── */
  async function loadTime() {
    var d = await api('/api/apps/projects/projects/' + S.pid + '/time');
    $('#timeTotal').textContent = d.total.toFixed(2) + ' h total';
    $('#timeList').innerHTML = d.entries.length ? '<table class="data"><thead><tr><th>Date</th><th>Person</th><th>Work package</th><th>Hours</th><th>Comment</th><th></th></tr></thead><tbody>' + d.entries.map(function (t) {
      return '<tr><td>' + t.spent_on + '</td><td>' + esc(t.user_name || t.user_email) + '</td><td class="wrap">' + (t.wp_id ? '<a data-wp="' + t.wp_id + '" style="cursor:pointer">#' + t.wp_id + ' ' + esc(t.subject || '') + '</a>' : '—') +
        '</td><td>' + Number(t.hours).toFixed(2) + '</td><td class="wrap">' + esc(t.comment) + '</td><td><button class="icon-btn sm" data-delt="' + t.id + '"><svg class="icon"><use href="#i-trash"/></svg></button></td></tr>';
    }).join('') + '</tbody></table>' : App.empty('No time logged', 'Open a work package and use “Log time”.', 'i-clock');
    $('#timeByUser').innerHTML = d.by_user.length ? '<div class="bars">' + d.by_user.map(function (u) {
      return '<div class="bar-row"><span class="ellipsis">' + esc(u.name) + '</span><div class="progress"><span style="width:' + (u.hours / d.total * 100) + '%"></span></div><span class="right">' + Number(u.hours).toFixed(1) + '</span></div>';
    }).join('') + '</div>' : '<p class="text-muted">—</p>';
    $$('#timeList [data-wp]').forEach(function (el) { el.addEventListener('click', function () { openWp(Number(el.dataset.wp)); }); });
    $$('#timeList [data-delt]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (await App.run(b, function () { return api('/api/apps/projects/time/' + b.dataset.delt, { method: 'DELETE' }); }, 'Entry deleted')) loadTime();
      });
    });
  }

  /* ── drawer ─────────────────────────────────────────── */
  async function openWp(id) {
    var d;
    try { d = await api('/api/apps/projects/work-packages/' + id); } catch (err) { App.toast(App.describe(err), true); return; }
    S.open = d.work_package;
    if (S.open.project_id !== S.pid) { S.pid = S.open.project_id; selectProject(S.pid); }
    history.replaceState(null, '', '#wp' + id);
    var w = d.work_package;
    var opt = function (list, val, labels) { return list.map(function (v) { return '<option value="' + v + '"' + (v === val ? ' selected' : '') + '>' + (labels ? labels[v] : v) + '</option>'; }).join(''); };
    var parents = S.wps.filter(function (x) { return x.id !== w.id; });
    $('#drawerId').textContent = '#' + w.id + ' · ' + w.type;
    $('#drawerBody').innerHTML =
      '<input class="subject" id="dSubject" value="' + esc(w.subject) + '" maxlength="255" />' +
      (d.parent ? '<div class="text-sm text-muted" style="padding:0 8px">Parent: <a data-wp="' + d.parent.id + '" style="cursor:pointer">#' + d.parent.id + ' ' + esc(d.parent.subject) + '</a></div>' : '') +
      '<div class="wp-fields">' +
      '<div><label>Type</label><select data-f="type">' + opt(S.types, w.type) + '</select></div>' +
      '<div><label>Status</label><select data-f="status">' + opt(S.statuses, w.status, STATUS_LABEL) + '</select></div>' +
      '<div><label>Priority</label><select data-f="priority">' + opt(S.priorities, w.priority) + '</select></div>' +
      '<div><label>Assignee</label><select data-f="assignee_id"><option value="">Unassigned</option>' + S.members.map(function (m) { return '<option value="' + m.id + '"' + (m.id === w.assignee_id ? ' selected' : '') + '>' + esc(m.name || m.email) + '</option>'; }).join('') + '</select></div>' +
      '<div><label>Start date</label><input type="date" data-f="start_date" value="' + (w.start_date || '') + '" /></div>' +
      '<div><label>Finish date</label><input type="date" data-f="due_date" value="' + (w.due_date || '') + '" /></div>' +
      '<div><label>Estimate (h)</label><input type="number" min="0" step="0.5" data-f="estimated_hours" value="' + (w.estimated_hours == null ? '' : w.estimated_hours) + '" /></div>' +
      '<div><label>Progress %</label><input type="number" min="0" max="100" step="10" data-f="done_ratio" value="' + w.done_ratio + '" /></div>' +
      '<div style="grid-column:span 2"><label>Parent</label><select data-f="parent_id"><option value="">None</option>' + parents.map(function (p) { return '<option value="' + p.id + '"' + (p.id === w.parent_id ? ' selected' : '') + '>#' + p.id + ' ' + esc(p.subject.slice(0, 60)) + '</option>'; }).join('') + '</select></div></div>' +
      '<label class="text-xs text-muted" style="text-transform:uppercase;letter-spacing:.06em">Description</label><textarea id="dDesc" class="sm" style="min-height:120px;margin:6px 0 18px" placeholder="Add a description…">' + esc(w.description) + '</textarea>' +
      '<div class="row mb-2"><h4 style="margin:0" class="grow">Children (' + d.children.length + ')</h4><button class="btn btn-xs btn-ghost" id="addChild">+ Child</button></div>' +
      (d.children.length ? d.children.map(function (ch) { return '<div class="row text-sm" style="padding:4px 0;cursor:pointer" data-wp="' + ch.id + '"><span class="wp-type ' + ch.type + '">' + ch.type + '</span><span class="grow ellipsis">#' + ch.id + ' ' + esc(ch.subject) + '</span>' + App.pill(ch.status, STATUS_LABEL[ch.status]) + '</div>'; }).join('') : '<p class="text-sm text-muted">None</p>') +
      '<div class="row mt-3 mb-2"><h4 style="margin:0" class="grow">Time (' + d.time_entries.reduce(function (a, t) { return a + t.hours; }, 0).toFixed(2) + ' h)</h4><button class="btn btn-xs btn-ghost" id="logTime">Log time</button></div>' +
      d.time_entries.slice(0, 6).map(function (t) { return '<div class="text-sm text-muted">' + t.spent_on + ' · ' + esc(t.user_name || '') + ' · <b style="color:var(--text)">' + t.hours + ' h</b> ' + esc(t.comment) + '</div>'; }).join('') +
      '<h4 class="mt-3">Activity</h4><div class="activity" id="dActivity">' + d.activity.map(function (a) {
        return '<div class="activity-item">' + App.avatar(a.user_name || a.user_email || '?') + '<div class="body"><strong>' + esc(a.user_name || a.user_email || 'Someone') + '</strong> <small>' + App.ago(a.created_at) + '</small>' +
          (a.kind === 'comment' ? '<div class="comment">' + esc(a.body) + '</div>' : '<div class="text-sm text-muted">' + esc(a.body) + '</div>') + '</div></div>';
      }).join('') + '</div>' +
      '<div class="mt-2"><textarea id="dComment" class="sm" placeholder="Write a comment…"></textarea><button class="btn btn-sm btn-soft mt-2" id="dCommentBtn">Comment</button></div>';
    $('#wpDrawer').classList.add('open');
    var patch = async function (body) {
      try { await api('/api/apps/projects/work-packages/' + w.id, { method: 'PATCH', body: body }); App.toast('Saved'); refresh(); openWp(w.id); }
      catch (err) { App.toast(App.describe(err), true); }
    };
    $$('#drawerBody [data-f]').forEach(function (el) {
      el.addEventListener('change', function () { var b = {}; b[el.dataset.f] = el.value; patch(b); });
    });
    $('#dSubject').addEventListener('change', function (ev) { patch({ subject: ev.target.value }); });
    $('#dDesc').addEventListener('blur', function (ev) { if (ev.target.value !== (w.description || '')) patch({ description: ev.target.value }); });
    $('#dCommentBtn').addEventListener('click', function (ev) {
      var text = $('#dComment').value.trim(); if (!text) return;
      App.run(ev.currentTarget, function () { return api('/api/apps/projects/work-packages/' + w.id + '/comments', { method: 'POST', body: { body: text } }); }).then(function (r) { if (r) openWp(w.id); });
    });
    $('#addChild').addEventListener('click', function () { newWp({ parent_id: w.id }); });
    $('#logTime').addEventListener('click', async function () {
      var v = await App.form('Log time on #' + w.id, [
        { name: 'hours', label: 'Hours', type: 'number', step: 0.25, min: 0.25, maxv: 24, value: 1, required: true, half: true },
        { name: 'spent_on', label: 'Date', type: 'date', value: today, half: true },
        { name: 'comment', label: 'Comment' }], 'Log');
      if (v && await App.run(null, function () { return api('/api/apps/projects/work-packages/' + w.id + '/time', { method: 'POST', body: v }); }, 'Time logged')) openWp(w.id);
    });
    $$('#drawerBody [data-wp]').forEach(function (el) { el.addEventListener('click', function () { openWp(Number(el.dataset.wp)); }); });
  }
  function closeDrawer() { $('#wpDrawer').classList.remove('open'); S.open = null; history.replaceState(null, '', location.pathname); }
  $('#drawerClose').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && S.open && !document.querySelector('dialog[open]')) closeDrawer(); });
  $('#drawerDelete').addEventListener('click', async function () {
    if (!S.open) return;
    if (!(await App.confirm('Delete #' + S.open.id + ' and all of its children?', 'Delete'))) return;
    if (await App.run(null, function () { return api('/api/apps/projects/work-packages/' + S.open.id, { method: 'DELETE' }); }, 'Deleted')) { closeDrawer(); refresh(); }
  });

  async function newWp(preset) {
    preset = preset || {};
    var v = await App.form('New work package', [
      { name: 'subject', label: 'Subject', required: true },
      { name: 'type', label: 'Type', type: 'select', options: S.types, value: preset.type || 'task', half: true },
      { name: 'status', label: 'Status', type: 'select', options: S.statuses.map(function (s) { return [s, STATUS_LABEL[s]]; }), value: preset.status || 'new', half: true },
      { name: 'priority', label: 'Priority', type: 'select', options: S.priorities, value: 'normal', half: true },
      { name: 'assignee_id', label: 'Assignee', type: 'select', options: [['', 'Unassigned']].concat(S.members.map(function (m) { return [m.id, m.name || m.email]; })), half: true },
      { name: 'start_date', label: 'Start date', type: 'date', half: true }, { name: 'due_date', label: 'Finish date', type: 'date', half: true },
      { name: 'estimated_hours', label: 'Estimate (hours)', type: 'number', step: 0.5, min: 0, half: true },
      { name: 'parent_id', label: 'Parent', type: 'select', value: preset.parent_id || '', options: [['', 'None']].concat(S.wps.map(function (w) { return [w.id, '#' + w.id + ' ' + w.subject.slice(0, 50)]; })), half: true },
      { name: 'description', label: 'Description', type: 'textarea', rows: 3 }
    ], 'Create', true);
    if (!v) return;
    var r = await App.run(null, function () { return api('/api/apps/projects/projects/' + S.pid + '/work-packages', { method: 'POST', body: v }); }, 'Work package created');
    if (r) { refresh(); loadProjectsQuiet(); }
  }
  async function loadProjectsQuiet() { var d = await api('/api/apps/projects/projects'); S.projects = d.projects; renderProjects(); }

  async function editProject(p) {
    p = p || {};
    var fields = [
      { name: 'name', label: 'Name', value: p.name || '', required: true, half: true },
      { name: 'identifier', label: 'Identifier', value: p.identifier || '', placeholder: 'WEB', half: true },
      { name: 'description', label: 'Description', type: 'textarea', rows: 3, value: p.description || '' },
      { name: 'color', label: 'Colour', type: 'color', value: p.color || '#22d3ee', half: true },
      { name: 'health', label: 'Status', type: 'select', value: p.health || 'not_set', options: Object.keys(HEALTH).map(function (k) { return [k, HEALTH[k]]; }), half: true }];
    if (p.id) fields.push({ name: 'archived', label: 'Archived', type: 'checkbox', value: !!p.archived });
    if (p.id) fields.push({ type: 'html', name: '_del', html: '<button type="button" class="btn btn-xs btn-danger" id="delProjBtn">Delete project…</button>' });
    var promise = App.form(p.id ? 'Project settings' : 'New project', fields, p.id ? 'Save' : 'Create');
    var del = document.getElementById('delProjBtn');
    if (del) del.addEventListener('click', async function () {
      App.closeDialog(null);
      if (!(await App.confirm('Delete “' + p.name + '” with all work packages and time entries? This cannot be undone.', 'Delete project'))) return;
      if (await App.run(null, function () { return api('/api/apps/projects/projects/' + p.id, { method: 'DELETE' }); }, 'Project deleted')) { S.pid = null; loadProjects(); }
    });
    var v = await promise;
    if (!v) return;
    var r = await App.run(null, function () {
      return p.id ? api('/api/apps/projects/projects/' + p.id, { method: 'PUT', body: v }) : api('/api/apps/projects/projects', { method: 'POST', body: v });
    }, 'Project saved');
    if (r) { if (r.id) S.pid = r.id; loadProjects(); }
  }

  $('#newProjBtn').addEventListener('click', function () { editProject(null); });
  $('#projList').addEventListener('click', function (ev) { if (ev.target.closest('[data-newproj]')) editProject(null); });
  $('#editProjBtn').addEventListener('click', function () { editProject(S.projects.find(function (p) { return p.id === S.pid; })); });
  $('#newWpBtn').addEventListener('click', function () { newWp({}); });
  $('#projList').addEventListener('click', function (ev) { var it = ev.target.closest('.proj-item'); if (it) selectProject(Number(it.dataset.id)); });
  $('#showArchived').addEventListener('change', renderProjects);
  ['#fType', '#fStatus', '#fAssignee', '#fClosed'].forEach(function (s) { $(s).addEventListener('change', refresh); });
  $('#wpSearch').addEventListener('input', App.debounce(refresh, 300));
  $$('#ganttZoom button').forEach(function (b) {
    b.addEventListener('click', function () { S.zoom = Number(b.dataset.z); $$('#ganttZoom button').forEach(function (x) { x.classList.toggle('active', x === b); }); renderGantt(); });
  });
  App.tabs('[data-tabs="pm"]', function (name) {
    S.tab = name;
    $('#wpToolbar').hidden = name === 'overview' || name === 'time';
    refresh();
  });
  loadProjects().then(function () {
    var m = location.hash.match(/^#wp(\d+)$/);
    if (m) openWp(Number(m[1]));
  }).catch(function (err) { App.toast(App.describe(err), true); });
})();
