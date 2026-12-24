/* ============================================================
   Client portal — powered by /api/portal/*
   Vanilla JS, no dependencies. Every action calls the real API
   and reports what actually happened (no optimistic success).
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
  };
  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var VIEWS = ['overview', 'requests', 'projects', 'documents', 'agents',
               'bookings', 'support', 'billing', 'team', 'settings'];
  var state = {
    me: null,
    overview: null,
    agents: [],
    activeAgent: null,
    agentHistory: [],
    extractionsTimer: null,
    notifications: [],
  };

  /* ── Utilities ─────────────────────────────────────────── */
  function fmtDate(value, withTime) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    var opts = { month: 'short', day: 'numeric', year: 'numeric' };
    if (withTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return d.toLocaleString(undefined, opts);
  }
  function fmtDay(value) {
    if (!value) return '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      var parts = value.split('-');
      var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    }
    return fmtDate(value);
  }
  function money(amount, currency) {
    var n = Number(amount || 0);
    try {
      return n.toLocaleString(undefined, { style: 'currency', currency: currency || 'USD' });
    } catch (e) {
      return '$' + n.toFixed(2);
    }
  }
  function bytes(size) {
    var n = Number(size || 0);
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }
  function pill(status) {
    var s = String(status || 'unknown').toLowerCase();
    return '<span class="status-pill ' + esc(s) + '">' + esc(status || 'unknown') + '</span>';
  }
  function initials(name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2)
      .map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
  }
  function emptyState(title, body, icon) {
    return '<div class="empty-state"><div class="card-icon"><svg class="icon"><use href="#' +
      (icon || 'i-layers') + '"/></svg></div><h3>' + esc(title) + '</h3><p>' + esc(body) +
      '</p></div>';
  }
  function toast(message, isError) {
    if (window.siteToast) window.siteToast(message);
    var status = $('#portalStatus');
    if (status) {
      status.className = 'form-status show ' + (isError ? 'err' : 'ok');
      status.textContent = message;
      clearTimeout(toast._t);
      toast._t = setTimeout(function () {
        status.className = 'form-status';
        status.textContent = '';
      }, 5200);
    }
  }
  function busy(button, active) {
    if (!button) return;
    button.disabled = !!active;
    button.classList.toggle('is-loading', !!active);
  }

  async function api(path, options) {
    options = options || {};
    var init = { method: options.method || 'GET', credentials: 'same-origin' };
    if (options.body !== undefined) {
      if (options.body instanceof FormData) {
        init.body = options.body;
      } else {
        init.headers = { 'Content-Type': 'application/json' };
        init.body = JSON.stringify(options.body);
      }
    }
    var res = await fetch(path, init);
    var data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      var err = new Error(data.error || data.message || 'Request failed (' + res.status + ')');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function describeError(err) {
    if (err && err.data && err.data.code === 'setup_required') {
      var missing = (err.data.missing || []).join(', ');
      return (err.data.error || 'Setup required.') + (missing ? ' Missing: ' + missing : '');
    }
    if (err && err.status === 401) {
      location.href = '/login?next=' + encodeURIComponent('/portal');
      return 'Your session expired. Redirecting to sign in…';
    }
    if (err && err.status === 403) return err.message || 'You do not have permission for this action.';
    return (err && err.message) || 'Something went wrong. Please try again.';
  }

  /* ── Navigation ────────────────────────────────────────── */
  function setView(name) {
    if (VIEWS.indexOf(name) === -1) name = 'overview';
    $$('.portal-view').forEach(function (view) {
      view.hidden = view.id !== 'pview-' + name;
    });
    $$('#portalNav button[data-pview]').forEach(function (btn) {
      var active = btn.getAttribute('data-pview') === name;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    if (location.hash.slice(1) !== name) {
      history.replaceState(null, '', '#' + name);
    }
    $('#portalSide').classList.remove('open');
    $('#portalMenuToggle').setAttribute('aria-expanded', 'false');
    loadView(name);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function loadView(name) {
    if (name === 'overview') return loadOverview();
    if (name === 'requests') return loadRequests();
    if (name === 'projects') return loadProjects();
    if (name === 'documents') return loadExtractions();
    if (name === 'agents') return loadAgents();
    if (name === 'bookings') return loadBookings();
    if (name === 'support') return loadTickets();
    if (name === 'billing') return loadBilling();
    if (name === 'team') return loadTeam();
    if (name === 'settings') return loadSettings();
  }

  /* ── Auth / header ─────────────────────────────────────── */
  async function ensureSession() {
    try {
      state.me = await api('/api/auth/me');
    } catch (err) {
      location.href = '/login?next=' + encodeURIComponent('/portal');
      return false;
    }
    if (!state.me.authenticated || !state.me.org) {
      location.href = '/login?next=' + encodeURIComponent('/portal');
      return false;
    }
    var org = state.me.org;
    $('#portalOrgName').textContent = org.name || 'Workspace';
    $('#portalOrgPlan').textContent = (org.plan || 'trial') +
      ' · ' + Number(org.credits_balance || 0).toLocaleString() + ' credits';
    $('#portalOrgBadge').textContent = initials(org.name);
    $('#portalMobileOrg').textContent = org.name || '';
    var first = (state.me.user.name || '').trim().split(/\s+/)[0];
    $('#welcomeName').textContent = first ? 'Welcome back, ' + first : 'Welcome back';
    return true;
  }

  /* ── Overview ──────────────────────────────────────────── */
  async function loadOverview() {
    try {
      var data = await api('/api/portal/overview');
      state.overview = data;
      var counts = data.counts || {};
      $('#overviewMetrics').innerHTML = [
        metric(data.counts.projects, 'Active projects'),
        metric(counts.open_requests, 'Open requests'),
        metric(counts.open_tickets, 'Open tickets'),
        metric(Number(data.org.credits_balance || 0).toLocaleString(), 'Credits available'),
      ].join('');

      $('#overviewProjects').innerHTML = (data.projects || []).length
        ? data.projects.slice(0, 5).map(function (p) {
            var done = (p.milestones || []).filter(function (m) { return m.status === 'approved'; }).length;
            return '<div class="list-row"><div class="grow"><strong>' + esc(p.name) + '</strong>' +
              '<small>' + esc(p.status) + ' · ' + done + ' milestone' + (done === 1 ? '' : 's') +
              ' approved · due ' + esc(fmtDay(p.due_date)) + '</small>' +
              '<div class="progress mt-2"><span style="width:' + Math.max(0, Math.min(100, Number(p.progress || 0))) + '%"></span></div></div>' +
              '<button class="btn btn-sm btn-ghost" data-open-project="' + p.id + '">Open</button></div>';
          }).join('')
        : emptyState('No projects yet', 'Projects appear here once a quotation is accepted.', 'i-flow');

      $('#overviewRequests').innerHTML = (data.requests || []).length
        ? data.requests.slice(0, 5).map(function (r) {
            return '<div class="list-row"><div class="grow"><strong>' + esc(r.service) + '</strong>' +
              '<small>' + esc(fmtDate(r.created_at)) + ' · ' + esc(r.budget || 'Budget not set') + '</small></div>' +
              pill(r.status) + '</div>';
          }).join('')
        : emptyState('No requests yet', 'Describe what needs to change and we will scope it.', 'i-doc');

      var booking = data.next_booking;
      $('#overviewBooking').innerHTML = booking
        ? '<div class="list-row" style="padding-left:0;padding-right:0"><div class="grow"><strong>' +
          esc(booking.topic || 'Consultation') + '</strong><small>' + esc(fmtDay(booking.date)) + ' at ' +
          esc(booking.time) + ' · ' + esc(booking.timezone || 'UTC') + '</small></div>' + pill(booking.status) + '</div>' +
          '<a class="btn btn-sm btn-ghost mt-2" href="/book">Book another slot</a>'
        : '<p class="text-sm text-muted">No upcoming consultation.</p>' +
          '<a class="btn btn-sm btn-primary mt-2" href="/book">Book a consultation</a>';

      $('#overviewLedger').innerHTML = renderLedger(data.ledger || []);
      await loadNotificationsInto('#overviewNotifications', 6);

      if (data.counts.unread_notifications) {
        $('#noticePill').hidden = false;
        $('#noticePill').textContent = String(data.counts.unread_notifications);
      } else {
        $('#noticePill').hidden = true;
      }
      renderCapabilities(data.capabilities || {});
    } catch (err) {
      toast(describeError(err), true);
    }
  }

  function metric(value, label) {
    return '<div class="metric"><strong>' + esc(value) + '</strong><span>' + esc(label) + '</span></div>';
  }

  function renderCapabilities(caps) {
    var notes = [];
    if (!caps.ai) notes.push('AI provider not configured — agent tests and document extraction stop at setup_required.');
    if (!caps.smtp) notes.push('Email delivery not configured — notification emails are queued in the admin email log.');
    if (!caps.stripe) notes.push('Stripe not configured — plan checkout is unavailable.');
    var existing = $('#capabilityNote');
    if (existing) existing.remove();
    if (!notes.length) return;
    var el = document.createElement('div');
    el.id = 'capabilityNote';
    el.className = 'notice-strip';
    el.innerHTML = '<svg class="icon"><use href="#i-shield"/></svg><span>' + esc(notes.join(' ')) + '</span>';
    $('#pview-overview').insertBefore(el, $('#overviewMetrics'));
  }

  function renderLedger(rows) {
    if (!rows.length) {
      return '<div class="list-row"><div class="grow"><small>No credit activity yet.</small></div></div>';
    }
    return rows.map(function (row) {
      var credits = Number(row.credits || 0);
      return '<div class="list-row"><div class="grow"><strong>' + esc(row.kind) + '</strong><small>' +
        esc(row.detail || '') + ' · ' + esc(fmtDate(row.created_at, true)) + '</small></div>' +
        '<span class="' + (credits < 0 ? 'text-muted' : '') + '" style="font-variant-numeric:tabular-nums;color:' +
        (credits < 0 ? 'var(--muted)' : '#6ee7b7') + '">' + (credits > 0 ? '+' : '') + credits + '</span></div>';
    }).join('');
  }

  async function loadNotificationsInto(selector, limit) {
    try {
      var data = await api('/api/portal/notifications');
      state.notifications = data.notifications || [];
      var unread = data.unread || 0;
      if (unread) {
        $('#noticePill').hidden = false;
        $('#noticePill').textContent = String(unread);
      }
      var target = $(selector);
      if (!target) return;
      target.innerHTML = state.notifications.length
        ? state.notifications.slice(0, limit || 8).map(function (n) {
            return '<div class="list-row" data-notification="' + n.id + '" style="cursor:pointer;' +
              (n.read ? '' : 'background:rgba(34,211,238,.04);') + '">' +
              '<div class="grow"><strong>' + esc(n.title) + '</strong><small>' + esc(n.body || '') +
              ' · ' + esc(fmtDate(n.created_at, true)) + '</small></div>' +
              (n.read ? '' : '<span class="status-pill pending">new</span>') + '</div>';
          }).join('')
        : '<div class="list-row"><div class="grow"><small>No notifications.</small></div></div>';
    } catch (err) { /* overview already reports errors */ }
  }

  async function markNotificationsRead(id) {
    try {
      await api('/api/portal/notifications/read', {
        method: 'POST', body: id ? { id: id } : { all: true },
      });
      await loadNotificationsInto('#overviewNotifications', 6);
      if (id) {
        var row = $('[data-notification="' + id + '"]');
        if (row) row.removeAttribute('style');
      }
    } catch (err) { toast(describeError(err), true); }
  }

  /* ── Requests & quotes ─────────────────────────────────── */
  async function loadRequests() {
    try {
      var data = await api('/api/portal/requests');
      var list = data.requests || [];
      var open = list.filter(function (r) {
        return ['won', 'closed', 'rejected'].indexOf(r.status) === -1;
      }).length;
      $('#requestsList').innerHTML = list.length ? list.map(function (r) {
        var quotes = (r.quotes || []).map(function (q) {
          var actions = '';
          if (q.status === 'sent') {
            actions = '<div class="btn-row mt-2">' +
              '<button class="btn btn-sm btn-primary" data-quote="' + q.id + '" data-decision="accepted">Accept quotation</button>' +
              '<button class="btn btn-sm btn-ghost" data-quote="' + q.id + '" data-decision="rejected">Decline</button></div>';
          }
          return '<div class="quote-card">' +
            '<div class="panel-head" style="padding:12px 0;border-bottom:none">' +
            '<strong>' + money(q.amount, q.currency) + '</strong>' + pill(q.status) + '</div>' +
            '<p class="text-sm text-muted" style="margin:0">' + esc(q.scope || 'No scope note provided.') + '</p>' +
            '<small class="text-xs text-muted">Issued ' + esc(fmtDate(q.created_at)) +
            (q.decided_at ? ' · decided ' + esc(fmtDate(q.decided_at)) : '') + '</small>' + actions + '</div>';
        }).join('');
        var statusNote = r.status === 'submitted'
          ? '<p class="form-note" style="margin:8px 0 0">Submitted — the team has not scoped a quotation yet.</p>' : '';
        return '<div class="panel mb-3" data-request-card="' + r.id + '">' +
          '<div class="panel-head"><div><strong>' + esc(r.service) + '</strong>' +
          '<div class="text-xs text-muted">Request #' + r.id + ' · ' + esc(fmtDate(r.created_at)) + '</div></div>' +
          pill(r.status) + '</div>' +
          '<div class="panel-body"><p class="text-sm" style="white-space:pre-line">' + esc(r.problem) + '</p>' +
          '<div class="tag-list">' +
          (r.budget ? '<span class="tag">' + esc(r.budget) + '</span>' : '') +
          (r.timeline ? '<span class="tag">' + esc(r.timeline) + '</span>' : '') +
          '</div>' + statusNote + quotes + '</div></div>';
      }).join('') : emptyState('No requests yet', 'Use “New request” to describe the work.', 'i-doc');
      var pillEl = $('#noticePill');
      if (open) { pillEl.hidden = false; pillEl.textContent = String(open); }
      else pillEl.hidden = true;
    } catch (err) { toast(describeError(err), true); }
  }

  async function submitRequest(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var submit = $('#requestSubmit');
    if (!form.reportValidity()) return;
    busy(submit, true);
    try {
      await api('/api/portal/requests', {
        method: 'POST',
        body: {
          service: $('#reqService').value,
          budget: $('#reqBudget').value,
          problem: $('#reqProblem').value.trim(),
          timeline: $('#reqTimeline').value,
        },
      });
      form.reset();
      $('#requestFormPanel').hidden = true;
      toast('Request submitted. The team will review and send a quotation.');
      await loadRequests();
    } catch (err) {
      toast(describeError(err), true);
    } finally { busy(submit, false); }
  }

  async function decideQuote(button) {
    var quoteId = button.getAttribute('data-quote');
    var decision = button.getAttribute('data-decision');
    if (decision === 'accepted' &&
        !window.confirm('Accept this quotation? A project will be created in your workspace.')) return;
    busy(button, true);
    try {
      await api('/api/portal/quotes/' + quoteId + '/decision', {
        method: 'POST', body: { decision: decision },
      });
      toast(decision === 'accepted' ? 'Quotation accepted. A project was created.' : 'Quotation declined.');
      await loadRequests();
      if (decision === 'accepted') await loadProjects();
    } catch (err) {
      toast(describeError(err), true);
      busy(button, false);
    }
  }

  /* ── Projects ──────────────────────────────────────────── */
  async function loadProjects() {
    try {
      var data = await api('/api/portal/projects');
      var projects = data.projects || [];
      $('#projectsList').innerHTML = projects.length ? projects.map(function (p) {
        var total = (p.milestones || []).length;
        var done = (p.milestones || []).filter(function (m) { return m.status === 'approved'; }).length;
        return '<button class="list-row" data-open-project="' + p.id + '" style="width:100%;text-align:left;background:none;border-left:none;border-right:none;border-top:none;cursor:pointer">' +
          '<div class="grow"><strong>' + esc(p.name) + '</strong><small>' + esc(p.status) +
          ' · ' + done + '/' + total + ' milestones · due ' + esc(fmtDay(p.due_date)) + '</small>' +
          '<div class="progress mt-2"><span style="width:' + Math.max(0, Math.min(100, Number(p.progress || 0))) + '%"></span></div></div>' +
          '<svg class="icon"><use href="#i-arrow"/></svg></button>';
      }).join('') : emptyState('No projects yet', 'Accepted quotations become projects here.', 'i-flow');
      if (projects.length) {
        var preferred = new URLSearchParams(location.search).get('project');
        openProject(preferred || projects[0].id);
      } else {
        $('#projectDetail').innerHTML = emptyState('Nothing to show', 'Projects appear after a quotation is accepted.', 'i-flow');
      }
    } catch (err) { toast(describeError(err), true); }
  }

  async function openProject(id) {
    try {
      var data = await api('/api/portal/projects/' + id);
      var p = data.project;
      var milestones = (p.milestones || []).map(function (m) {
        var approve = m.status === 'approved' ? '<span class="status-pill approved">approved</span>' :
          '<button class="btn btn-sm btn-soft" data-approve-milestone="' + m.id + '">Approve</button>';
        return '<div class="list-row"><div class="grow"><strong>' + esc(m.title) + '</strong><small>' +
          esc(m.description || '') + ' · due ' + esc(fmtDay(m.due_date)) + '</small></div>' +
          pill(m.status) + approve + '</div>';
      }).join('') || '<div class="list-row"><div class="grow"><small>No milestones yet.</small></div></div>';

      var messages = (p.messages || []).map(function (m) {
        return '<div class="msg ' + (m.is_admin ? 'bot' : 'user') + '">' + esc(m.body) +
          '<small>' + esc(m.is_admin ? 'Team' : (m.user_name || 'You')) + ' · ' +
          esc(fmtDate(m.created_at, true)) + '</small></div>';
      }).join('') || '<p class="text-sm text-muted">No messages yet. Ask the team anything.</p>';

      var files = (p.files || []).map(function (f) {
        return '<div class="list-row"><div class="grow"><strong>' + esc(f.name) + '</strong><small>' +
          bytes(f.size) + ' · ' + esc(fmtDate(f.created_at)) + '</small></div>' +
          '<a class="btn btn-sm btn-ghost" href="/api/files/project/' + f.id + '">Download</a></div>';
      }).join('') || '<div class="list-row"><div class="grow"><small>No deliverables uploaded yet.</small></div></div>';

      $('#projectDetail').innerHTML =
        '<div class="panel mb-3"><div class="panel-head"><div><strong>' + esc(p.name) + '</strong>' +
        '<div class="text-xs text-muted">' + esc(p.status) + ' · ' + esc(fmtDay(p.start_date)) + ' → ' +
        esc(fmtDay(p.due_date)) + '</div></div>' + pill(p.status) + '</div>' +
        '<div class="panel-body"><p class="text-sm" style="white-space:pre-line">' + esc(p.description || '') + '</p>' +
        '<div class="progress"><span style="width:' + Math.max(0, Math.min(100, Number(p.progress || 0))) + '%"></span></div>' +
        '<small class="text-xs text-muted">' + Number(p.progress || 0) + '% complete</small></div></div>' +
        '<div class="panel mb-3"><div class="panel-head"><h3>Milestones</h3></div><div class="panel-body flush">' +
        milestones + '</div></div>' +
        '<div class="panel mb-3"><div class="panel-head"><h3>Messages</h3></div>' +
        '<div class="panel-body"><div class="chat-box" id="projectMessages">' + messages + '</div>' +
        '<form class="flex mt-2" id="projectMessageForm" data-project="' + p.id + '" style="gap:10px">' +
        '<input id="projectMessageInput" placeholder="Message the team…" maxlength="4000" required autocomplete="off" />' +
        '<button class="btn btn-primary" type="submit" id="projectMessageSubmit">Send</button></form></div></div>' +
        '<div class="panel"><div class="panel-head"><h3>Files</h3></div><div class="panel-body flush">' +
        files + '</div></div>';

      var box = $('#projectMessages');
      if (box) box.scrollTop = box.scrollHeight;
    } catch (err) { toast(describeError(err), true); }
  }

  async function approveMilestone(button) {
    var id = button.getAttribute('data-approve-milestone');
    if (!window.confirm('Approve this milestone?')) return;
    busy(button, true);
    try {
      await api('/api/portal/milestones/' + id + '/approve', { method: 'POST' });
      toast('Milestone approved.');
      var projectId = $('#projectMessageForm') ? $('#projectMessageForm').getAttribute('data-project') : null;
      if (projectId) await openProject(projectId);
      await loadProjects();
    } catch (err) { toast(describeError(err), true); busy(button, false); }
  }

  async function sendProjectMessage(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var input = $('#projectMessageInput');
    var button = $('#projectMessageSubmit');
    var body = input.value.trim();
    if (!body) return;
    busy(button, true);
    try {
      await api('/api/portal/projects/' + form.getAttribute('data-project') + '/messages', {
        method: 'POST', body: { body: body },
      });
      input.value = '';
      await openProject(form.getAttribute('data-project'));
      toast('Message sent.');
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  /* ── Document AI ───────────────────────────────────────── */
  async function loadExtractions() {
    try {
      var data = await api('/api/portal/extractions');
      var rows = data.extractions || [];
      $('#docSetupNote').hidden = !!data.ai_configured;
      $('#extractionsList').innerHTML = rows.length ? rows.map(function (x) {
        var canCsv = x.status === 'completed' || x.status === 'setup_required';
        return '<div class="list-row"><div class="grow"><strong>' + esc(x.name) + '</strong><small>' +
          bytes(x.size) + ' · ' + esc(fmtDate(x.created_at, true)) +
          (x.confidence ? ' · confidence ' + Math.round(Number(x.confidence) * 100) + '%' : '') +
          '</small>' + (x.error ? '<div class="text-xs" style="color:#fca5a5;margin-top:4px">' +
          esc(x.error) + '</div>' : '') + '</div>' + pill(x.status) +
          (canCsv ? '<a class="btn btn-sm btn-ghost" href="/api/portal/extractions/' + x.id + '/csv">CSV</a>' : '') +
          '</div>';
      }).join('') : emptyState('No documents yet', 'Upload an invoice, contract or report to extract structured fields.', 'i-spark');

      if (rows.some(function (x) { return x.status === 'processing'; })) {
        clearTimeout(state.extractionsTimer);
        state.extractionsTimer = setTimeout(function () {
          if (!$('#pview-documents').hidden) loadExtractions();
        }, 2200);
      }
    } catch (err) { toast(describeError(err), true); }
  }

  async function uploadExtraction(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var fileInput = $('#extractionFile');
    var button = $('#extractionSubmit');
    if (!fileInput.files.length) { toast('Choose a document first.', true); return; }
    var formData = new FormData();
    formData.append('file', fileInput.files[0]);
    busy(button, true);
    try {
      await api('/api/portal/extractions', { method: 'POST', body: formData });
      form.reset();
      toast('Uploaded. Extraction is queued — this list refreshes automatically.');
      await loadExtractions();
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  /* ── AI agents ─────────────────────────────────────────── */
  async function loadAgents() {
    try {
      var data = await api('/api/portal/agents');
      state.agents = data.agents || [];
      $('#agentSetupNote').hidden = !!data.ai_configured;
      $('#agentsList').innerHTML = state.agents.length ? state.agents.map(function (a) {
        return '<button class="list-row" data-agent="' + a.id + '" style="width:100%;text-align:left;background:none;border-left:none;border-right:none;border-top:none;cursor:pointer">' +
          '<span class="card-icon" style="width:34px;height:34px;margin:0;background:' +
          esc(a.color || '#00E5FF') + '22;border-color:' + esc(a.color || '#00E5FF') + '55">' +
          '<svg class="icon" style="color:' + esc(a.color || '#00E5FF') + '"><use href="#i-chat"/></svg></span>' +
          '<div class="grow"><strong>' + esc(a.name) + '</strong><small>' + esc(a.model) +
          ' · ' + (a.active ? 'active' : 'inactive') + '</small></div>' +
          '<svg class="icon"><use href="#i-arrow"/></svg></button>';
      }).join('') : emptyState('No agents yet', 'An administrator can create an agent and upload knowledge for it.', 'i-chat');
      if (state.agents.length) selectAgent(state.agents[0].id);
    } catch (err) { toast(describeError(err), true); }
  }

  function selectAgent(id) {
    var agent = state.agents.filter(function (a) { return String(a.id) === String(id); })[0];
    if (!agent) return;
    state.activeAgent = agent;
    state.agentHistory = [];
    $$('#agentsList [data-agent]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-agent') === String(id));
    });
    $('#agentTestTitle').textContent = agent.name;
    $('#agentTestMeta').textContent = agent.model + ' · temp ' + Number(agent.temperature || 0);
    $('#agentChat').innerHTML = '<p class="text-sm text-muted">Ask a test question. Answers come only from this agent\'s knowledge base and are metered in credits.</p>';
    $('#agentTestForm').hidden = false;
    $('#agentTestInput').focus();
  }

  async function testAgent(event) {
    event.preventDefault();
    var input = $('#agentTestInput');
    var button = $('#agentTestSubmit');
    var message = input.value.trim();
    if (!message || !state.activeAgent) return;
    var chat = $('#agentChat');
    if (chat.querySelector('p.text-muted')) chat.innerHTML = '';
    chat.insertAdjacentHTML('beforeend', '<div class="msg user">' + esc(message) + '</div>');
    input.value = '';
    busy(button, true);
    try {
      var data = await api('/api/portal/agents/' + state.activeAgent.id + '/test', {
        method: 'POST',
        body: { message: message, history: state.agentHistory.slice(-8) },
      });
      state.agentHistory.push({ role: 'user', content: message });
      state.agentHistory.push({ role: 'assistant', content: data.reply });
      var sourceNote = (data.sources || []).length
        ? '<small>Sources: ' + esc((data.sources || []).join(' · ').slice(0, 300)) + '</small>' : '';
      chat.insertAdjacentHTML('beforeend', '<div class="msg bot">' + esc(data.reply) + sourceNote +
        '<small>' + Number(data.credits || 0) + ' credit(s) · ' + Number(data.tokens || 0) + ' tokens</small></div>');
      chat.scrollTop = chat.scrollHeight;
      if (state.overview) state.overview.org.credits_balance =
        Math.max(0, Number(state.overview.org.credits_balance || 0) - Number(data.credits || 0));
    } catch (err) {
      var text = describeError(err);
      chat.insertAdjacentHTML('beforeend', '<div class="msg bot" style="border-color:rgba(248,113,113,.35)">' +
        esc(text) + '</div>');
      chat.scrollTop = chat.scrollHeight;
      toast(text, true);
    } finally { busy(button, false); }
  }

  /* ── Bookings ──────────────────────────────────────────── */
  async function loadBookings() {
    try {
      var data = await api('/api/portal/bookings');
      var rows = data.bookings || [];
      $('#bookingsList').innerHTML = rows.length ? rows.map(function (b) {
        var canCancel = ['pending', 'confirmed'].indexOf(b.status) !== -1;
        return '<div class="list-row"><div class="grow"><strong>' + esc(fmtDay(b.date)) + ' at ' +
          esc(b.time) + ' · ' + esc(b.timezone || 'UTC') + '</strong><small>' +
          esc(b.topic || 'Consultation') + (b.notes ? ' · ' + esc(b.notes) : '') + '</small></div>' +
          pill(b.status) + (canCancel ? '<button class="btn btn-sm btn-ghost" data-cancel-booking="' +
          b.id + '">Cancel</button>' : '') + '</div>';
      }).join('') : emptyState('No bookings yet', 'Consultations you book appear here.', 'i-clock');
    } catch (err) { toast(describeError(err), true); }
  }

  async function cancelBooking(button) {
    if (!window.confirm('Cancel this consultation?')) return;
    busy(button, true);
    try {
      await api('/api/portal/bookings/' + button.getAttribute('data-cancel-booking') + '/cancel',
        { method: 'POST' });
      toast('Booking cancelled.');
      await loadBookings();
    } catch (err) { toast(describeError(err), true); busy(button, false); }
  }

  /* ── Support ───────────────────────────────────────────── */
  async function loadTickets() {
    try {
      var data = await api('/api/portal/tickets');
      var rows = data.tickets || [];
      $('#ticketsList').innerHTML = rows.length ? rows.map(function (t) {
        return '<button class="list-row" data-ticket="' + t.id + '" style="width:100%;text-align:left;background:none;border-left:none;border-right:none;border-top:none;cursor:pointer">' +
          '<div class="grow"><strong>' + esc(t.subject) + '</strong><small>' + esc(t.priority) +
          ' priority · ' + esc(fmtDate(t.updated_at || t.created_at, true)) + '</small></div>' +
          pill(t.status) + '</button>';
      }).join('') : emptyState('No tickets', 'Open a ticket if something is broken or unclear.', 'i-chat');
      if (rows.length) openTicket(rows[0].id);
      else $('#ticketDetail').innerHTML = emptyState('Nothing selected', 'Open a ticket to read the thread.', 'i-chat');
    } catch (err) { toast(describeError(err), true); }
  }

  async function openTicket(id) {
    try {
      var data = await api('/api/portal/tickets/' + id);
      var t = data.ticket;
      var thread = '<div class="msg user">' + esc(t.message) +
        '<small>You · ' + esc(fmtDate(t.created_at, true)) + '</small></div>';
      thread += (t.replies || []).map(function (r) {
        return '<div class="msg ' + (r.is_admin ? 'bot' : 'user') + '">' + esc(r.body) +
          '<small>' + (r.is_admin ? 'Team' : 'You') + ' · ' + esc(fmtDate(r.created_at, true)) +
          '</small></div>';
      }).join('');
      $('#ticketDetail').innerHTML =
        '<div class="panel"><div class="panel-head"><div><strong>' + esc(t.subject) + '</strong>' +
        '<div class="text-xs text-muted">Ticket #' + t.id + ' · ' + esc(t.priority) + '</div></div>' +
        pill(t.status) + '</div><div class="panel-body">' +
        '<div class="chat-box" id="ticketThread">' + thread + '</div>' +
        (t.status === 'closed'
          ? '<p class="form-note mt-2">This ticket is closed. Open a new ticket if you need more help.</p>'
          : '<form class="flex mt-2" id="ticketReplyForm" data-ticket="' + t.id + '" style="gap:10px">' +
            '<input id="ticketReplyInput" placeholder="Reply…" maxlength="4000" required autocomplete="off" />' +
            '<button class="btn btn-primary" type="submit" id="ticketReplySubmit">Send</button></form>') +
        '</div></div>';
      var box = $('#ticketThread');
      if (box) box.scrollTop = box.scrollHeight;
    } catch (err) { toast(describeError(err), true); }
  }

  async function createTicket(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var button = $('#ticketSubmit');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      await api('/api/portal/tickets', {
        method: 'POST',
        body: {
          subject: $('#ticketSubject').value.trim(),
          priority: $('#ticketPriority').value,
          message: $('#ticketMessage').value.trim(),
        },
      });
      form.reset();
      $('#ticketFormPanel').hidden = true;
      toast('Ticket opened. The team replies in this thread.');
      await loadTickets();
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  async function replyTicket(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var input = $('#ticketReplyInput');
    var button = $('#ticketReplySubmit');
    var body = input.value.trim();
    if (!body) return;
    busy(button, true);
    try {
      await api('/api/portal/tickets/' + form.getAttribute('data-ticket') + '/reply', {
        method: 'POST', body: { body: body },
      });
      input.value = '';
      await openTicket(form.getAttribute('data-ticket'));
      toast('Reply sent.');
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  /* ── Billing ───────────────────────────────────────────── */
  async function loadBilling() {
    try {
      var data = await api('/api/portal/billing');
      var org = data.org || {};
      $('#billingMetrics').innerHTML = [
        metric(Number(org.credits_balance || 0).toLocaleString(), 'Credits available'),
        metric(Number(org.credits_monthly || 0).toLocaleString(), 'Monthly allowance'),
        metric(Number(org.credits_used || 0).toLocaleString(), 'Credits used'),
        metric(esc(org.plan || 'trial'), 'Current plan'),
      ].join('');
      $('#billingSetupNote').hidden = !!data.stripe_configured;
      var plans = data.plans || {};
      var current = org.plan;
      $('#billingPlans').innerHTML = Object.keys(plans).map(function (key) {
        var p = plans[key];
        var isCurrent = key === current;
        return '<div class="price-card card' + (isCurrent ? ' featured' : '') + '">' +
          '<div class="flex" style="justify-content:space-between"><span class="plan-name">' +
          esc(p.name) + '</span>' +
          (isCurrent ? '<span class="status-pill active">current</span>' : '') + '</div>' +
          '<div class="price-amount">' + (p.price == null ? 'Custom' : '$' + p.price) +
          (p.price == null ? '' : '<small>/mo</small>') + '</div>' +
          '<p class="text-sm text-muted">' + Number(p.credits || 0).toLocaleString() + ' credits/mo · ' +
          (p.agents ? p.agents + ' agent(s)' : 'unlimited agents') + '</p>' +
          (isCurrent ? '<button class="btn btn-sm btn-ghost btn-block" disabled>Current plan</button>'
            : '<button class="btn btn-sm btn-soft btn-block" data-checkout="' + key + '"' +
              (data.stripe_configured ? '' : ' disabled') + '>Choose ' + esc(p.name) + '</button>') +
          '</div>';
      }).join('');

      var usage = await api('/api/portal/usage');
      $('#usageByKind').innerHTML = (usage.by_kind || []).length
        ? usage.by_kind.map(function (u) {
            return '<div class="list-row"><div class="grow"><strong>' + esc(u.kind) + '</strong><small>' +
              Number(u.events || 0) + ' event(s) · ' + Number(u.tokens || 0).toLocaleString() +
              ' tokens</small></div><span>' + Number(u.credits || 0) + '</span></div>';
          }).join('')
        : '<div class="list-row"><div class="grow"><small>No usage recorded yet.</small></div></div>';
      $('#billingLedger').innerHTML = renderLedger(data.ledger || []);
      $('#billingInvoices').innerHTML = (data.invoices || []).length
        ? data.invoices.map(function (i) {
            return '<div class="list-row"><div class="grow"><strong>' + esc(i.number || i.id) + '</strong><small>' +
              esc(fmtDate((i.created || 0) * 1000)) + ' · ' + esc(i.status || '') + '</small></div>' +
              '<span>' + money(i.amount, i.currency) + '</span>' +
              (i.url ? '<a class="btn btn-sm btn-ghost" href="' + esc(i.url) + '" rel="noopener" target="_blank">Open</a>' : '') +
              '</div>';
          }).join('')
        : '<div class="list-row"><div class="grow"><small>' +
          esc(data.stripe_note || (data.stripe_configured ? 'No invoices yet.' : 'Stripe is not configured, so no invoices exist.')) +
          '</small></div></div>';

      var sub = data.subscription;
      $('#stripePortalBtn').disabled = !(data.stripe_configured && sub && sub.provider_ref);
    } catch (err) { toast(describeError(err), true); }
  }

  async function checkout(button) {
    var plan = button.getAttribute('data-checkout');
    busy(button, true);
    try {
      var data = await api('/api/portal/billing/checkout', { method: 'POST', body: { plan: plan } });
      if (data.url) location.href = data.url;
      else toast('Stripe did not return a checkout URL.', true);
    } catch (err) {
      toast(describeError(err), true);
      busy(button, false);
    }
  }

  async function openStripePortal(button) {
    busy(button, true);
    try {
      var data = await api('/api/portal/billing/portal', { method: 'POST' });
      if (data.url) location.href = data.url;
    } catch (err) {
      toast(describeError(err), true);
      busy(button, false);
    }
  }

  /* ── Team ──────────────────────────────────────────────── */
  async function loadTeam() {
    try {
      var data = await api('/api/portal/members');
      var role = data.role;
      var canManage = role === 'owner' || role === 'admin';
      $('#yourRole').textContent = 'Your role: ' + role;
      $('#toggleInviteForm').hidden = !canManage;
      $('#membersList').innerHTML = (data.members || []).map(function (m) {
        var controls = '';
        if (canManage && m.role !== 'owner' && m.user_id !== data.owner_user_id) {
          controls = '<select data-member-role="' + m.id + '" aria-label="Role for ' + esc(m.email) + '" style="max-width:130px">' +
            ['admin', 'member', 'client', 'viewer'].map(function (r) {
              return '<option value="' + r + '"' + (r === m.role ? ' selected' : '') + '>' + r + '</option>';
            }).join('') + '</select>' +
            '<button class="btn btn-sm btn-ghost" data-remove-member="' + m.id + '">Remove</button>';
          if (role === 'owner') {
            controls += '<button class="btn btn-sm btn-ghost" data-transfer-owner="' + m.id + '">Make owner</button>';
          }
        }
        return '<div class="list-row"><span class="card-icon" style="width:34px;height:34px;margin:0">' +
          esc(initials(m.name || m.email)) + '</span><div class="grow"><strong>' +
          esc(m.name || m.email) + '</strong><small>' + esc(m.email) + ' · joined ' +
          esc(fmtDate(m.created_at)) + '</small></div>' + pill(m.role) + controls + '</div>';
      }).join('') || '<div class="list-row"><div class="grow"><small>No members.</small></div></div>';

      $('#invitesList').innerHTML = (data.invitations || []).length
        ? data.invitations.map(function (i) {
            var expires = new Date(i.expires_at);
            var expired = !isNaN(expires.getTime()) && expires < new Date();
            return '<div class="list-row"><div class="grow"><strong>' + esc(i.email) + '</strong><small>as ' +
              esc(i.role) + ' · ' + (expired ? 'expired' : 'expires ' + esc(fmtDate(i.expires_at))) +
              '</small></div>' + pill(expired ? 'expired' : i.status) +
              (canManage && i.status === 'pending' ? '<button class="btn btn-sm btn-ghost" data-revoke-invite="' +
                i.id + '">Revoke</button>' : '') + '</div>';
          }).join('')
        : '<div class="list-row"><div class="grow"><small>No pending invitations.</small></div></div>';
    } catch (err) { toast(describeError(err), true); }
  }

  async function inviteMember(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var button = $('#inviteSubmit');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      var data = await api('/api/portal/invitations', {
        method: 'POST',
        body: { email: $('#inviteEmail').value.trim(), role: $('#inviteRole').value },
      });
      form.reset();
      var note = $('#inviteFormNote');
      if (data.email_delivery && data.email_delivery.status === 'sent') {
        note.textContent = 'Invitation emailed to ' + data.email_delivery.to + '.';
      } else {
        note.innerHTML = 'Email delivery is not configured, so share this link manually: ' +
          '<a href="' + esc(data.accept_url) + '">' + esc(location.origin + data.accept_url) + '</a>';
      }
      toast('Invitation created.');
      await loadTeam();
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  async function changeMemberRole(select) {
    try {
      await api('/api/portal/members/' + select.getAttribute('data-member-role'), {
        method: 'PUT', body: { role: select.value },
      });
      toast('Role updated.');
      await loadTeam();
    } catch (err) { toast(describeError(err), true); await loadTeam(); }
  }

  async function removeMember(button) {
    if (!window.confirm('Remove this member from the workspace?')) return;
    busy(button, true);
    try {
      await api('/api/portal/members/' + button.getAttribute('data-remove-member'), { method: 'DELETE' });
      toast('Member removed.');
      await loadTeam();
    } catch (err) { toast(describeError(err), true); busy(button, false); }
  }

  async function transferOwner(button) {
    if (!window.confirm('Transfer ownership? You will become an admin and cannot undo this yourself.')) return;
    busy(button, true);
    try {
      await api('/api/portal/transfer-owner', {
        method: 'POST', body: { member_id: Number(button.getAttribute('data-transfer-owner')) },
      });
      toast('Ownership transferred.');
      await ensureSession();
      await loadTeam();
    } catch (err) { toast(describeError(err), true); busy(button, false); }
  }

  async function revokeInvite(button) {
    busy(button, true);
    try {
      await api('/api/portal/invitations/' + button.getAttribute('data-revoke-invite'), { method: 'DELETE' });
      toast('Invitation revoked.');
      await loadTeam();
    } catch (err) { toast(describeError(err), true); busy(button, false); }
  }

  /* ── Settings ──────────────────────────────────────────── */
  async function loadSettings() {
    try {
      var data = await api('/api/portal/overview');
      var user = data.user;
      $('#profileName').value = user.name || '';
      $('#profileCompany').value = user.company || '';
      $('#profilePhone').value = user.phone || '';
      $('#profileEmail').value = user.email || '';
      $('#verifyNote').textContent = user.email_verified
        ? 'Email verified.'
        : 'Email not verified. Verification is sent when email delivery is configured.';
      var prefs = (user.prefs && user.prefs.notifications) || {};
      $('#prefInApp').checked = prefs.in_app !== false;
      $('#prefEmail').checked = !!prefs.email;
    } catch (err) { toast(describeError(err), true); }
  }

  async function saveProfile(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var button = $('#profileSubmit');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      await api('/api/auth/profile', {
        method: 'PUT',
        body: {
          name: $('#profileName').value.trim(),
          company: $('#profileCompany').value.trim(),
          phone: $('#profilePhone').value.trim(),
        },
      });
      toast('Profile saved.');
      await ensureSession();
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  async function changePassword(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var button = $('#passwordSubmit');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      await api('/api/auth/password', {
        method: 'POST',
        body: { current: $('#currentPassword').value, new: $('#newPassword').value },
      });
      form.reset();
      toast('Password updated.');
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  async function savePrefs() {
    var button = $('#prefsSubmit');
    busy(button, true);
    try {
      await api('/api/portal/notifications/preferences', {
        method: 'PUT',
        body: { in_app: $('#prefInApp').checked, email: $('#prefEmail').checked },
      });
      toast('Preferences saved.');
    } catch (err) { toast(describeError(err), true); }
    finally { busy(button, false); }
  }

  /* ── Events ────────────────────────────────────────────── */
  function bindEvents() {
    $('#portalNav').addEventListener('click', function (event) {
      var btn = event.target.closest('button[data-pview]');
      if (btn) setView(btn.getAttribute('data-pview'));
    });
    document.addEventListener('click', function (event) {
      var goto = event.target.closest('[data-pgoto]');
      if (goto) { setView(goto.getAttribute('data-pgoto')); return; }
      var project = event.target.closest('[data-open-project]');
      if (project) {
        setView('projects');
        var id = project.getAttribute('data-open-project');
        setTimeout(function () {
          $$('#projectsList [data-open-project]').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-open-project') === id);
          });
          openProject(id);
        }, 60);
        return;
      }
      var quote = event.target.closest('[data-quote]');
      if (quote) { decideQuote(quote); return; }
      var milestone = event.target.closest('[data-approve-milestone]');
      if (milestone) { approveMilestone(milestone); return; }
      var agent = event.target.closest('[data-agent]');
      if (agent) { selectAgent(agent.getAttribute('data-agent')); return; }
      var booking = event.target.closest('[data-cancel-booking]');
      if (booking) { cancelBooking(booking); return; }
      var ticket = event.target.closest('[data-ticket]');
      if (ticket) { openTicket(ticket.getAttribute('data-ticket')); return; }
      var checkoutBtn = event.target.closest('[data-checkout]');
      if (checkoutBtn) { checkout(checkoutBtn); return; }
      var removeBtn = event.target.closest('[data-remove-member]');
      if (removeBtn) { removeMember(removeBtn); return; }
      var transferBtn = event.target.closest('[data-transfer-owner]');
      if (transferBtn) { transferOwner(transferBtn); return; }
      var revokeBtn = event.target.closest('[data-revoke-invite]');
      if (revokeBtn) { revokeInvite(revokeBtn); return; }
      var note = event.target.closest('[data-notification]');
      if (note) { markNotificationsRead(Number(note.getAttribute('data-notification'))); return; }
    });
    $('#markAllRead').addEventListener('click', function () { markNotificationsRead(); });

    $('#portalLogout').addEventListener('click', async function () {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
      location.href = '/';
    });
    $('#portalMenuToggle').addEventListener('click', function () {
      var side = $('#portalSide');
      var open = side.classList.toggle('open');
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    $('#toggleRequestForm').addEventListener('click', function () {
      var panel = $('#requestFormPanel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) $('#reqService').focus();
    });
    $('#closeRequestForm').addEventListener('click', function () { $('#requestFormPanel').hidden = true; });
    $('#requestForm').addEventListener('submit', submitRequest);

    document.addEventListener('submit', function (event) {
      var form = event.target;
      if (form.id === 'projectMessageForm') sendProjectMessage(event);
      else if (form.id === 'extractionForm') uploadExtraction(event);
      else if (form.id === 'agentTestForm') testAgent(event);
      else if (form.id === 'ticketForm') createTicket(event);
      else if (form.id === 'ticketReplyForm') replyTicket(event);
      else if (form.id === 'inviteForm') inviteMember(event);
      else if (form.id === 'profileForm') saveProfile(event);
      else if (form.id === 'passwordForm') changePassword(event);
    });
    document.addEventListener('change', function (event) {
      var select = event.target.closest('[data-member-role]');
      if (select) changeMemberRole(select);
    });

    $('#toggleTicketForm').addEventListener('click', function () {
      var panel = $('#ticketFormPanel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) $('#ticketSubject').focus();
    });
    $('#closeTicketForm').addEventListener('click', function () { $('#ticketFormPanel').hidden = true; });

    $('#refreshExtractions').addEventListener('click', loadExtractions);
    $('#refreshBookings').addEventListener('click', loadBookings);
    $('#refreshBilling').addEventListener('click', loadBilling);
    $('#stripePortalBtn').addEventListener('click', function () { openStripePortal(this); });

    $('#toggleInviteForm').addEventListener('click', function () {
      var panel = $('#inviteFormPanel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) $('#inviteEmail').focus();
    });
    $('#closeInviteForm').addEventListener('click', function () { $('#inviteFormPanel').hidden = true; });
    $('#prefsSubmit').addEventListener('click', savePrefs);
  }

  /* ── Boot ──────────────────────────────────────────────── */
  async function init() {
    if (!(await ensureSession())) return;
    bindEvents();
    var initial = (location.hash || '').replace('#', '');
    if (VIEWS.indexOf(initial) === -1) initial = 'overview';
    setView(initial);

    var params = new URLSearchParams(location.search);
    if (params.get('billing') === 'success') toast('Stripe checkout completed. The subscription updates after the webhook is verified.');
    if (params.get('billing') === 'cancelled') toast('Checkout cancelled. No charge was made.', true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
