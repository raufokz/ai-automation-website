/* ============================================================
   Admin platform modules — clients, bookings, requests,
   projects, support, agents, flows, integrations, billing,
   audit and health. Extends admin.js globals (loaders, api,
   showToast, switchView, updatePills). Every action calls the
   real API and reports what actually happened.
   ============================================================ */
(function () {
  'use strict';
  if (window.__platformJsLoaded) return;
  window.__platformJsLoaded = true;

  const state = {
    orgs: [],
    agents: [],
    flows: [],
    nodeTypes: {},
    editingFlowId: null,
    editingFlowDraft: null,
    tickets: [],
    ticketId: null,
  };

  /* ── Small helpers ─────────────────────────────────────── */
  const money = (n, currency) => {
    const value = Number(n || 0);
    try {
      return value.toLocaleString(undefined, { style: 'currency', currency: currency || 'USD' });
    } catch (e) {
      return '$' + value.toFixed(2);
    }
  };
  const bytes = (n) => {
    const size = Number(n || 0);
    if (size < 1024) return size + ' B';
    if (size < 1048576) return (size / 1024).toFixed(1) + ' KB';
    return (size / 1048576).toFixed(1) + ' MB';
  };
  const pill = (status) => '<span class="status-pill st-' + esc(String(status || 'none')) +
    '">' + esc(status || 'none') + '</span>';
  const small = (text) => '<span class="muted-sm">' + esc(text) + '</span>';
  const emptyRow = (cols, text) => '<tr><td colspan="' + cols + '"><span class="hint">' +
    esc(text) + '</span></td></tr>';
  const statCards = (items) => items.map(([label, value, sub]) =>
    '<div class="stat-card"><div class="label">' + esc(label) + '</div>' +
    '<div class="value">' + esc(value) + '</div>' +
    '<div class="sub">' + esc(sub || '') + '</div></div>').join('');
  const options = (values, selected) => values.map((value) =>
    '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' +
    esc(value) + '</option>').join('');
  const debounce = (fn, wait) => {
    let timer;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  };

  async function request(path, opts) {
    opts = opts || {};
    const init = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
    };
    if (opts.body !== undefined) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(opts.body);
    }
    const res = await fetch(path, init);
    let data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (res.status === 401) {
      if (window.showLogin) window.showLogin();
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!res.ok) {
      const err = new Error(data.error || ('Request failed (' + res.status + ')'));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function upload(path, formData) {
    const res = await fetch(path, { method: 'POST', body: formData, credentials: 'same-origin' });
    let data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (res.status === 401) {
      if (window.showLogin) window.showLogin();
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!res.ok) throw new Error(data.error || ('Upload failed (' + res.status + ')'));
    return data;
  }

  function errorText(err) {
    if (err && err.data && Array.isArray(err.data.details) && err.data.details.length) {
      return err.message + ' ' + err.data.details.join(' ');
    }
    return (err && err.message) || 'Something went wrong.';
  }

  function busy(button, active) {
    if (!button) return;
    button.disabled = !!active;
    button.classList.toggle('is-loading', !!active);
  }

  async function run(button, label, fn) {
    busy(button, true);
    try {
      await fn();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  /* ── Workspace selects shared by several forms ─────────── */
  function fillOrgSelects(orgs) {
    [['#newProjectOrg', true], ['#agentOrg', true], ['#flowBuilderOrg', false]].forEach(function (pair) {
      const select = $(pair[0]);
      if (!select) return;
      const keep = select.value;
      const first = pair[1] ? '<option value="">Workspace…</option>'
                            : '<option value="">Global (no workspace)</option>';
      select.innerHTML = first + orgs.map((org) =>
        '<option value="' + org.id + '">' + esc(org.name || ('Workspace #' + org.id)) + '</option>').join('');
      if (keep && select.querySelector('option[value="' + keep + '"]')) select.value = keep;
    });
  }

  /* ══════════════════════ CLIENTS & WORKSPACES ══════════════════════ */
  async function loadClients() {
    const [orgData, userData] = await Promise.all([
      request('/api/admin/platform/orgs'),
      request('/api/admin/platform/users'),
    ]);
    state.orgs = orgData.orgs || [];
    fillOrgSelects(state.orgs);
    const totalCredits = state.orgs.reduce((sum, org) => sum + Number(org.credits_balance || 0), 0);
    const activeSubs = state.orgs.filter((org) =>
      ['active', 'trialing'].includes(org.subscription_status)).length;
    $('#clientStats').innerHTML = statCards([
      ['Workspaces', state.orgs.length, 'isolated tenants'],
      ['User accounts', (userData.users || []).length, 'all accounts'],
      ['Active subscriptions', activeSubs, 'paid or trialing'],
      ['Credits held', totalCredits.toLocaleString(), 'sum of balances'],
    ]);
    renderOrgRows();
    renderUserRows(userData.users || []);
  }

  function renderOrgRows() {
    const plans = ['trial', 'free', 'starter', 'growth', 'enterprise'];
    $('#orgsTable tbody').innerHTML = state.orgs.map((org) => `
      <tr>
        <td><strong>${esc(org.name || ('Workspace #' + org.id))}</strong><br>${small('#' + org.id + ' · ' + (org.slug || ''))}</td>
        <td>${esc(org.owner_email || '—')}</td>
        <td><select class="status-select" data-org-plan="${org.id}">${options(plans, org.plan)}</select></td>
        <td>${Number(org.members || 0)}</td>
        <td>${Number(org.projects || 0)}</td>
        <td><input class="inline-num" type="number" min="0" step="1" value="${Number(org.credits_balance || 0)}" data-org-credits="${org.id}" aria-label="Credits balance" /></td>
        <td>${pill(org.subscription_status || 'none')}</td>
        <td><div class="row-actions">
          <button class="btn-ghost btn-xs" data-save-org="${org.id}">Save</button>
          <button class="btn-ghost btn-xs" data-grant-org="${org.id}">Adjust</button>
          <button class="btn-ghost btn-xs danger" data-del-org="${org.id}">Delete</button>
        </div></td>
      </tr>`).join('') || emptyRow(8, 'No workspaces yet.');
  }

  function renderUserRows(users) {
    const roles = ['client', 'staff', 'admin'];
    const statuses = ['active', 'suspended'];
    $('#usersTable tbody').innerHTML = users.map((user) => `
      <tr>
        <td><strong>${esc(user.name || user.email)}</strong><br>${small(user.email + (user.email_verified ? ' · verified' : ' · unverified'))}</td>
        <td>${esc(user.company || '—')}</td>
        <td>${esc(user.workspace_role || '—')}</td>
        <td><select class="status-select" data-user-role="${user.id}">${options(roles, user.role)}</select></td>
        <td><select class="status-select" data-user-status="${user.id}">${options(statuses, user.status)}</select></td>
        <td>${esc(user.last_login ? fmtTs(user.last_login) : '—')}</td>
        <td><div class="row-actions">
          <button class="btn-ghost btn-xs" data-save-user="${user.id}">Save</button>
          <button class="btn-ghost btn-xs danger" data-del-user="${user.id}">Delete</button>
        </div></td>
      </tr>`).join('') || emptyRow(7, 'No user accounts yet.');
  }

  async function saveOrg(button) {
    const id = Number(button.getAttribute('data-save-org'));
    const org = state.orgs.find((row) => Number(row.id) === id);
    if (!org) return;
    const plan = $('[data-org-plan="' + id + '"]').value;
    const credits = Number($('[data-org-credits="' + id + '"]').value || 0);
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/orgs/' + id, {
        method: 'PUT', body: { name: org.name, plan: plan, credits_balance: credits },
      });
      showToast('Workspace saved. Credit changes are written to the ledger.');
      await loadClients();
    });
  }

  function grantOrg(button) {
    const id = Number(button.getAttribute('data-grant-org'));
    const raw = window.prompt('Credits to add (use a negative number to debit):', '100');
    if (raw === null || raw === '') return;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || !amount) { showToast('Enter a non-zero whole number.', true); return; }
    const note = window.prompt('Reason for this adjustment:', 'Goodwill credit') || 'Admin adjustment';
    run(button, 'Adjust', async () => {
      await request('/api/admin/platform/orgs/' + id + '/credits', {
        method: 'POST', body: { amount: Math.trunc(amount), note: note },
      });
      showToast('Credits adjusted.');
      await loadClients();
    });
  }

  function deleteOrg(button) {
    const id = Number(button.getAttribute('data-del-org'));
    const org = state.orgs.find((row) => Number(row.id) === id);
    if (!window.confirm('Delete "' + (org ? org.name : 'this workspace') + '" and all of its projects, requests, tickets and agents?')) return;
    if (!window.confirm('This cannot be undone. Delete the workspace permanently?')) return;
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/orgs/' + id, { method: 'DELETE', body: { confirm: true } });
      showToast('Workspace deleted.');
      await loadClients();
    });
  }

  async function saveUser(button) {
    const id = Number(button.getAttribute('data-save-user'));
    const role = $('[data-user-role="' + id + '"]').value;
    const status = $('[data-user-status="' + id + '"]').value;
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/users/' + id, { method: 'PUT', body: { role: role, status: status } });
      showToast('User updated.');
      await loadClients();
    });
  }

  function deleteUser(button) {
    const id = Number(button.getAttribute('data-del-user'));
    if (!window.confirm('Delete this user account? Workspaces they own must be transferred first.')) return;
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/users/' + id, { method: 'DELETE' });
      showToast('User deleted.');
      await loadClients();
    });
  }

  /* ══════════════════════ BOOKINGS ══════════════════════ */
  async function loadBookings() {
    const filter = $('#bookingFilter') ? $('#bookingFilter').value : '';
    const data = await request('/api/admin/platform/bookings' +
      (filter ? '?status=' + encodeURIComponent(filter) : ''));
    const statuses = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];
    $('#bookingsTable tbody').innerHTML = (data.bookings || []).map((booking) => `
      <tr>
        <td>${esc(booking.date)} ${esc(booking.time)}<br>${small(booking.timezone || '')}</td>
        <td><strong>${esc(booking.name)}</strong><br>${small(booking.email)}</td>
        <td>${esc(booking.topic || '—')}</td>
        <td>${esc(booking.notes || '—')}</td>
        <td><select class="status-select" data-booking-status="${booking.id}">${options(statuses, booking.status)}</select></td>
        <td>${esc(booking.created_at ? fmtTs(booking.created_at) : '—')}</td>
      </tr>`).join('') || emptyRow(6, 'No bookings match this filter.');
    updatePlatformPills();
  }

  async function changeBookingStatus(select) {
    const id = select.getAttribute('data-booking-status');
    try {
      await request('/api/admin/platform/bookings/' + id, {
        method: 'PUT', body: { status: select.value },
      });
      showToast('Booking marked ' + select.value + '.');
      await loadBookings();
    } catch (err) {
      showToast(errorText(err), true);
      await loadBookings();
    }
  }

  /* ══════════════════════ REQUESTS & QUOTES ══════════════════════ */
  async function loadRequests() {
    const data = await request('/api/admin/platform/requests');
    const statuses = ['submitted', 'reviewing', 'quoted', 'won', 'lost', 'closed'];
    $('#requestsList').innerHTML = (data.requests || []).map((row) => {
      const quotes = (row.quotes || []).map((quote) => `
        <div class="quote-line">
          <strong>${esc(money(quote.amount, quote.currency))}</strong> ${pill(quote.status)}
          <span>${esc(quote.scope || 'No scope note.')}</span>
          <small>${esc(fmtTs(quote.created_at))}${quote.decided_at ? ' · decided ' + esc(fmtTs(quote.decided_at)) : ''}</small>
        </div>`).join('') || '<p class="hint">No quotation has been sent yet.</p>';
      return `
        <div class="admin-card">
          <div class="admin-card-head">
            <div><strong>${esc(row.service)}</strong>
              <div class="muted-sm">#${row.id} · ${esc(row.name)} · ${esc(row.email)} · ${esc(fmtTs(row.created_at))}</div>
            </div>
            ${pill(row.status)}
          </div>
          <p class="admin-body">${esc(row.problem)}</p>
          <div class="tag-row">
            ${row.budget ? '<span class="tag">' + esc(row.budget) + '</span>' : ''}
            ${row.timeline ? '<span class="tag">' + esc(row.timeline) + '</span>' : ''}
            ${row.company ? '<span class="tag">' + esc(row.company) + '</span>' : ''}
          </div>
          <div class="inline-actions">
            <select class="status-select" data-request-status="${row.id}">${options(statuses, row.status)}</select>
            <button class="btn-ghost btn-xs" data-save-request="${row.id}">Save status</button>
          </div>
          <div class="quote-list">${quotes}</div>
          <form class="form-grid quote-form" data-quote-form="${row.id}">
            <div class="form-row-3">
              <input type="number" name="amount" min="1" step="0.01" placeholder="Amount" required />
              <input name="currency" value="USD" maxlength="8" aria-label="Currency" />
              <button class="btn-primary btn-xs" type="submit">Send quotation</button>
            </div>
            <textarea name="scope" rows="2" placeholder="Scope summary sent to the client" maxlength="4000"></textarea>
          </form>
        </div>`;
    }).join('') || '<div class="panel"><p class="hint">No requests yet. Public quote forms land here.</p></div>';
    updatePlatformPills();
  }

  async function saveRequestStatus(button) {
    const id = button.getAttribute('data-save-request');
    const status = $('[data-request-status="' + id + '"]').value;
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/requests/' + id, { method: 'PUT', body: { status: status } });
      showToast('Request status saved.');
      await loadRequests();
    });
  }

  async function submitQuote(form) {
    const id = form.getAttribute('data-quote-form');
    const button = form.querySelector('button[type="submit"]');
    const amount = Number(form.elements.amount.value);
    if (!amount || amount <= 0) { showToast('Enter an amount greater than zero.', true); return; }
    busy(button, true);
    try {
      await request('/api/admin/platform/requests/' + id + '/quotes', {
        method: 'POST',
        body: {
          amount: amount,
          currency: form.elements.currency.value.trim() || 'USD',
          scope: form.elements.scope.value.trim(),
        },
      });
      showToast('Quotation sent. The client can accept it in their portal.');
      await loadRequests();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  /* ══════════════════════ PROJECTS ══════════════════════ */
  async function loadProjects() {
    const data = await request('/api/admin/platform/projects');
    const statuses = ['planning', 'in_progress', 'review', 'completed', 'on_hold'];
    const milestoneStatuses = ['pending', 'in_progress', 'submitted', 'approved', 'rejected'];
    $('#projectsList').innerHTML = (data.projects || []).map((project) => {
      const milestones = (project.milestones || []).map((milestone) => `
        <div class="mini-row">
          <div class="grow"><strong>${esc(milestone.title)}</strong><br>${small('due ' + (milestone.due_date || '—') + (milestone.description ? ' · ' + milestone.description : ''))}</div>
          <select class="status-select" data-milestone-status="${milestone.id}">${options(milestoneStatuses, milestone.status)}</select>
          <button class="icon-btn danger" data-del-milestone="${milestone.id}" title="Delete milestone">×</button>
        </div>`).join('') || '<p class="hint">No milestones yet.</p>';
      const files = (project.files || []).map((file) => `
        <div class="mini-row">
          <div class="grow"><a href="/api/admin/platform/files/${file.id}">${esc(file.name)}</a><br>${small(bytes(file.size) + ' · ' + fmtTs(file.created_at))}</div>
        </div>`).join('') || '<p class="hint">No deliverables uploaded.</p>';
      return `
        <div class="admin-card">
          <div class="admin-card-head">
            <div><strong>${esc(project.name)}</strong>
              <div class="muted-sm">${esc(project.org_name || '—')} · ${esc(project.client_email || 'no client')} · ${esc(fmtTs(project.created_at))}</div>
            </div>
            ${pill(project.status)}
          </div>
          <div class="inline-actions">
            <select class="status-select" data-project-status="${project.id}">${options(statuses, project.status)}</select>
            <input class="inline-num" type="number" min="0" max="100" value="${Number(project.progress || 0)}" data-project-progress="${project.id}" aria-label="Progress percent" />
            <button class="btn-ghost btn-xs" data-save-project="${project.id}">Save</button>
            <button class="btn-ghost btn-xs danger" data-del-project="${project.id}">Delete project</button>
          </div>
          <div class="split-inner">
            <div>
              <h4>Milestones</h4>
              <div class="mini-list">${milestones}</div>
              <form class="form-grid" data-milestone-form="${project.id}">
                <div class="form-row-3">
                  <input name="title" placeholder="Milestone title" required maxlength="200" />
                  <input name="due_date" type="date" aria-label="Milestone due date" />
                  <button class="btn-ghost btn-xs" type="submit">Add</button>
                </div>
              </form>
            </div>
            <div>
              <h4>Deliverables</h4>
              <div class="mini-list">${files}</div>
              <form class="form-grid" data-file-form="${project.id}">
                <div class="form-row-3">
                  <input type="file" name="file" required aria-label="Deliverable file" />
                  <button class="btn-ghost btn-xs" type="submit">Upload</button>
                </div>
              </form>
            </div>
          </div>
          <form class="form-grid" data-project-message="${project.id}">
            <div class="form-row-3">
              <input name="body" placeholder="Message the client in the portal" required maxlength="4000" />
              <button class="btn-ghost btn-xs" type="submit">Send</button>
            </div>
          </form>
        </div>`;
    }).join('') || '<div class="panel"><p class="hint">No projects yet. Create one above or accept a quotation.</p></div>';
  }

  async function createProject(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      await request('/api/admin/platform/projects', {
        method: 'POST',
        body: {
          org_id: Number($('#newProjectOrg').value),
          name: $('#newProjectName').value.trim(),
          description: $('#newProjectDesc').value.trim(),
          status: $('#newProjectStatus').value,
          start_date: $('#newProjectStart').value,
          due_date: $('#newProjectDue').value,
        },
      });
      form.reset();
      showToast('Project created.');
      await loadProjects();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  async function saveProject(button) {
    const id = button.getAttribute('data-save-project');
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/projects/' + id, {
        method: 'PUT',
        body: {
          status: $('[data-project-status="' + id + '"]').value,
          progress: Number($('[data-project-progress="' + id + '"]').value || 0),
        },
      });
      showToast('Project updated.');
      await loadProjects();
    });
  }

  function deleteProject(button) {
    const id = button.getAttribute('data-del-project');
    if (!window.confirm('Delete this project and its milestones, messages and files?')) return;
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/projects/' + id, { method: 'DELETE' });
      showToast('Project deleted.');
      await loadProjects();
    });
  }

  async function changeMilestoneStatus(select) {
    const id = select.getAttribute('data-milestone-status');
    try {
      await request('/api/admin/platform/milestones/' + id, {
        method: 'PUT', body: { status: select.value },
      });
      showToast('Milestone marked ' + select.value + '.');
      await loadProjects();
    } catch (err) {
      showToast(errorText(err), true);
      await loadProjects();
    }
  }

  function deleteMilestone(button) {
    const id = button.getAttribute('data-del-milestone');
    if (!window.confirm('Delete this milestone?')) return;
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/milestones/' + id, { method: 'DELETE' });
      showToast('Milestone deleted.');
      await loadProjects();
    });
  }

  async function addMilestone(form) {
    const id = form.getAttribute('data-milestone-form');
    const button = form.querySelector('button[type="submit"]');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      await request('/api/admin/platform/projects/' + id + '/milestones', {
        method: 'POST',
        body: { title: form.elements.title.value.trim(), due_date: form.elements.due_date.value },
      });
      form.reset();
      showToast('Milestone added.');
      await loadProjects();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  async function uploadDeliverable(form) {
    const id = form.getAttribute('data-file-form');
    const input = form.querySelector('input[type="file"]');
    const button = form.querySelector('button[type="submit"]');
    if (!input.files.length) { showToast('Choose a file first.', true); return; }
    const body = new FormData();
    body.append('file', input.files[0]);
    busy(button, true);
    try {
      await upload('/api/admin/platform/projects/' + id + '/files', body);
      form.reset();
      showToast('Deliverable uploaded.');
      await loadProjects();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  async function sendProjectMessage(form) {
    const id = form.getAttribute('data-project-message');
    const input = form.querySelector('input[name="body"]');
    const button = form.querySelector('button[type="submit"]');
    const body = input.value.trim();
    if (!body) return;
    busy(button, true);
    try {
      await request('/api/admin/platform/projects/' + id + '/messages', {
        method: 'POST', body: { body: body },
      });
      input.value = '';
      showToast('Message sent to the client.');
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  /* ══════════════════════ SUPPORT ══════════════════════ */
  async function loadTickets() {
    const filter = $('#ticketFilter') ? $('#ticketFilter').value : '';
    const data = await request('/api/admin/platform/tickets' +
      (filter ? '?status=' + encodeURIComponent(filter) : ''));
    state.tickets = data.tickets || [];
    $('#supportList').innerHTML = state.tickets.map((ticket) => `
      <button class="mini-item${Number(ticket.id) === Number(state.ticketId) ? ' active' : ''}" data-ticket="${ticket.id}">
        <div class="grow"><strong>${esc(ticket.subject)}</strong><br>${small((ticket.user_email || '') + ' · ' + ticket.priority + ' · ' + fmtTs(ticket.updated_at || ticket.created_at))}</div>
        ${pill(ticket.status)}
      </button>`).join('') || '<p class="hint">No tickets match this filter.</p>';
    if (state.tickets.length) {
      const keep = state.tickets.find((ticket) => Number(ticket.id) === Number(state.ticketId));
      openTicket((keep || state.tickets[0]).id);
    } else {
      state.ticketId = null;
      $('#supportDetail').innerHTML = '<div class="panel"><p class="hint">No ticket selected.</p></div>';
    }
    updatePlatformPills();
  }

  function openTicket(id) {
    const ticket = state.tickets.find((row) => Number(row.id) === Number(id));
    if (!ticket) return;
    state.ticketId = ticket.id;
    $$('#supportList [data-ticket]').forEach((button) => {
      button.classList.toggle('active', Number(button.getAttribute('data-ticket')) === Number(id));
    });
    const statuses = ['open', 'answered', 'resolved', 'closed'];
    const priorities = ['low', 'normal', 'high', 'urgent'];
    const thread = `
      <div class="thread-msg in">${esc(ticket.message)}<small>${esc(ticket.name || ticket.user_email || 'Client')} · ${esc(fmtTs(ticket.created_at))}</small></div>` +
      (ticket.replies || []).map((reply) => `
        <div class="thread-msg ${reply.is_admin ? 'out' : 'in'}">${esc(reply.body)}<small>${reply.is_admin ? 'Team' : 'Client'} · ${esc(fmtTs(reply.created_at))}</small></div>`).join('');
    $('#supportDetail').innerHTML = `
      <div class="panel">
        <div class="admin-card-head">
          <div><strong>${esc(ticket.subject)}</strong><div class="muted-sm">#${ticket.id} · ${esc(ticket.user_email || '')} · ${esc(ticket.org_name || '')}</div></div>
          ${pill(ticket.status)}
        </div>
        <div class="inline-actions">
          <select class="status-select" data-ticket-status="${ticket.id}">${options(statuses, ticket.status)}</select>
          <select class="status-select" data-ticket-priority="${ticket.id}">${options(priorities, ticket.priority)}</select>
          <button class="btn-ghost btn-xs" data-save-ticket="${ticket.id}">Save</button>
        </div>
        <div class="wa-thread mt-1"><div class="thread-scroll">${thread}</div></div>
        ${ticket.status === 'closed'
          ? '<p class="hint mt-1">This ticket is closed. Reopen it before replying.</p>'
          : `<form class="form-grid" data-reply-form="${ticket.id}">
               <div class="form-row-3">
                 <input name="body" placeholder="Reply to the client" required maxlength="4000" />
                 <button class="btn-primary btn-xs" type="submit">Send reply</button>
               </div>
             </form>`}
      </div>`;
    const box = $('#supportDetail .thread-scroll');
    if (box) box.scrollTop = box.scrollHeight;
  }

  async function saveTicket(button) {
    const id = button.getAttribute('data-save-ticket');
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/tickets/' + id, {
        method: 'PUT',
        body: {
          status: $('[data-ticket-status="' + id + '"]').value,
          priority: $('[data-ticket-priority="' + id + '"]').value,
        },
      });
      showToast('Ticket updated.');
      await loadTickets();
    });
  }

  async function replyTicket(form) {
    const id = form.getAttribute('data-reply-form');
    const input = form.querySelector('input[name="body"]');
    const button = form.querySelector('button[type="submit"]');
    const body = input.value.trim();
    if (!body) return;
    busy(button, true);
    try {
      const data = await request('/api/admin/platform/tickets/' + id + '/reply', {
        method: 'POST', body: { body: body },
      });
      showToast(data.email_status && data.email_status !== 'sent'
        ? 'Reply saved. Email delivery is not configured, so it is queued only.'
        : 'Reply sent.');
      await loadTickets();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  /* ══════════════════════ AI AGENTS ══════════════════════ */
  async function loadAgents() {
    const data = await request('/api/admin/platform/agents');
    state.agents = data.agents || [];
    $('#agentAiNote').hidden = !!data.ai_configured;
    $('#agentsList').innerHTML = state.agents.map((agent) => `
      <div class="admin-card" data-agent-card="${agent.id}">
        <div class="admin-card-head">
          <div>
            <strong><span class="agent-dot" style="background:${esc(agent.color || '#00e5ff')}"></span>${esc(agent.name)}</strong>
            <div class="muted-sm">${esc(agent.org_name || '—')} · ${esc(agent.model)} · ${Number(agent.docs || 0)} docs · ${Number(agent.conversations || 0)} conversations</div>
            <div class="muted-sm mono">public_id: ${esc(agent.public_id)}</div>
          </div>
          <div class="row-actions">
            ${pill(agent.active ? 'active' : 'inactive')}
            <button class="btn-ghost btn-xs" data-agent-toggle="${agent.id}" data-active="${agent.active ? 1 : 0}">${agent.active ? 'Disable' : 'Enable'}</button>
            <button class="btn-ghost btn-xs danger" data-agent-delete="${agent.id}">Delete</button>
          </div>
        </div>
        <div class="inline-actions">
          <button class="btn-ghost btn-xs" data-agent-docs="${agent.id}">Knowledge</button>
          <button class="btn-ghost btn-xs" data-agent-convs="${agent.id}">Conversations</button>
          <button class="btn-ghost btn-xs" data-agent-test-toggle="${agent.id}">Test</button>
          <button class="btn-ghost btn-xs" data-agent-embed="${agent.id}">Embed code</button>
        </div>
        <div class="agent-extra" id="agentExtra-${agent.id}" hidden></div>
        <details class="agent-edit">
          <summary>Edit settings</summary>
          <form class="form-grid" data-agent-form="${agent.id}">
            <div class="form-row-3">
              <input name="name" value="${esc(agent.name)}" required maxlength="120" aria-label="Agent name" />
              <input name="model" value="${esc(agent.model)}" maxlength="120" aria-label="Model" />
              <input name="temperature" type="number" min="0" max="2" step="0.1" value="${Number(agent.temperature || 0.2)}" aria-label="Temperature" />
            </div>
            <div class="form-row-3">
              <input name="color" type="color" value="${esc(agent.color || '#00e5ff')}" aria-label="Agent colour" />
              <input name="allowed_domains" value="${esc(agent.allowed_domains || '')}" placeholder="Allowed domains (blank = any)" maxlength="500" />
              <label class="check-row"><input type="checkbox" name="active" ${agent.active ? 'checked' : ''} /> Active</label>
            </div>
            <textarea name="instructions" rows="3" placeholder="System instructions" maxlength="8000">${esc(agent.instructions || '')}</textarea>
            <button class="btn-primary btn-xs" type="submit">Save agent</button>
          </form>
        </details>
      </div>`).join('') || '<div class="panel"><p class="hint">No agents yet. Create one above to publish a public assistant.</p></div>';
  }

  async function createAgent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      const data = await request('/api/admin/platform/agents', {
        method: 'POST',
        body: {
          org_id: Number($('#agentOrg').value),
          name: $('#agentName').value.trim(),
          color: $('#agentColor').value,
          model: $('#agentModel').value.trim(),
          temperature: Number($('#agentTemp').value || 0.2),
          allowed_domains: $('#agentDomains').value.trim(),
          instructions: $('#agentInstructions').value.trim(),
        },
      });
      form.reset();
      showToast('Agent created. Public id: ' + data.public_id);
      await loadAgents();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  async function updateAgent(form) {
    const id = form.getAttribute('data-agent-form');
    const button = form.querySelector('button[type="submit"]');
    busy(button, true);
    try {
      await request('/api/admin/platform/agents/' + id, {
        method: 'PUT',
        body: {
          name: form.elements.name.value.trim(),
          model: form.elements.model.value.trim(),
          temperature: Number(form.elements.temperature.value || 0.2),
          color: form.elements.color.value,
          allowed_domains: form.elements.allowed_domains.value.trim(),
          instructions: form.elements.instructions.value.trim(),
          active: form.elements.active.checked,
        },
      });
      showToast('Agent saved.');
      await loadAgents();
    } catch (err) {
      showToast(errorText(err), true);
      busy(button, false);
    }
  }

  async function toggleAgent(button) {
    const id = button.getAttribute('data-agent-toggle');
    const next = button.getAttribute('data-active') === '1' ? false : true;
    busy(button, true);
    try {
      await request('/api/admin/platform/agents/' + id, { method: 'PUT', body: { active: next } });
      showToast(next ? 'Agent enabled.' : 'Agent disabled.');
      await loadAgents();
    } catch (err) {
      showToast(errorText(err), true);
      busy(button, false);
    }
  }

  function deleteAgent(button) {
    const id = button.getAttribute('data-agent-delete');
    if (!window.confirm('Delete this agent, its knowledge documents and conversation history?')) return;
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/agents/' + id, { method: 'DELETE' });
      showToast('Agent deleted.');
      await loadAgents();
    });
  }

  function agentExtra(id) {
    return $('#agentExtra-' + id);
  }

  function showExtra(id) {
    $$('.agent-extra').forEach((box) => {
      if (box.id !== 'agentExtra-' + id) box.hidden = true;
    });
    const box = agentExtra(id);
    if (box) box.hidden = false;
    return box;
  }

  async function showAgentDocs(button) {
    const id = button.getAttribute('data-agent-docs');
    const box = showExtra(id);
    if (!box) return;
    box.innerHTML = '<p class="hint">Loading knowledge…</p>';
    try {
      const data = await request('/api/admin/platform/agents/' + id + '/docs');
      const docs = (data.docs || []).map((doc) => `
        <div class="mini-row">
          <div class="grow"><strong>${esc(doc.name)}</strong><br>${small(bytes(doc.size) + ' · ' + doc.status + ' · ' + Number(doc.chunks || 0) + ' chunks' + (doc.error ? ' · ' + doc.error : ''))}</div>
          ${pill(doc.status)}
          <button class="icon-btn danger" data-del-doc="${doc.id}" data-agent="${id}" title="Delete document">×</button>
        </div>`).join('') || '<p class="hint">No knowledge uploaded.</p>';
      box.innerHTML = `
        <h4>Knowledge base</h4>
        <div class="mini-list">${docs}</div>
        <form class="form-grid" data-doc-form="${id}">
          <div class="form-row-3">
            <input type="file" name="file" required aria-label="Knowledge document" />
            <button class="btn-ghost btn-xs" type="submit">Upload &amp; process</button>
          </div>
        </form>
        ${data.ai_configured ? '' : '<p class="hint">Embeddings are off without an OpenAI key; retrieval falls back to keyword matching.</p>'}`;
    } catch (err) {
      box.innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    }
  }

  async function uploadDoc(form) {
    const id = form.getAttribute('data-doc-form');
    const input = form.querySelector('input[type="file"]');
    const button = form.querySelector('button[type="submit"]');
    if (!input.files.length) { showToast('Choose a document first.', true); return; }
    const body = new FormData();
    body.append('file', input.files[0]);
    busy(button, true);
    try {
      await upload('/api/admin/platform/agents/' + id + '/docs', body);
      showToast('Uploaded. Processing is queued.');
      const box = agentExtra(id);
      if (box) box.innerHTML = '<p class="hint">Processing. Reopen Knowledge in a moment.</p>';
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  function deleteDoc(button) {
    const docId = button.getAttribute('data-del-doc');
    const agentId = button.getAttribute('data-agent');
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/knowledge/' + docId, { method: 'DELETE' });
      showToast('Document deleted.');
      const box = agentExtra(agentId);
      if (box) {
        box.hidden = true;
        box.innerHTML = '';
      }
    });
  }

  async function showAgentConversations(button) {
    const id = button.getAttribute('data-agent-convs');
    const box = showExtra(id);
    if (!box) return;
    box.innerHTML = '<p class="hint">Loading conversations…</p>';
    try {
      const data = await request('/api/admin/platform/agents/' + id + '/conversations');
      box.innerHTML = '<h4>Conversations</h4><div class="mini-list">' +
        ((data.conversations || []).map((conv) => `
          <button class="mini-item" data-conversation="${conv.id}">
            <div class="grow"><strong>${esc(conv.visitor_name || 'Anonymous')}</strong><br>${small((conv.visitor_email || 'no email') + ' · ' + Number(conv.messages || 0) + ' messages · ' + fmtTs(conv.last_message_at || conv.created_at))}</div>
            <span class="icon-btn">→</span>
          </button>`).join('') || '<p class="hint">No conversations yet.</p>') +
        '</div><div id="conversationDetail"></div>';
    } catch (err) {
      box.innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    }
  }

  async function openConversation(id) {
    const target = $('#conversationDetail');
    if (!target) return;
    target.innerHTML = '<p class="hint">Loading…</p>';
    try {
      const data = await request('/api/admin/platform/conversations/' + id);
      const conv = data.conversation || {};
      const messages = (conv.messages || []).map((message) => `
        <div class="thread-msg ${message.role === 'user' ? 'in' : 'out'}">${esc(message.content)}<small>${esc(message.role)} · ${esc(fmtTs(message.created_at))}</small></div>`).join('');
      target.innerHTML = '<div class="wa-thread mt-1"><div class="thread-scroll">' +
        (messages || '<p class="hint">No messages.</p>') + '</div></div>';
    } catch (err) {
      target.innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    }
  }

  function showAgentTest(button) {
    const id = button.getAttribute('data-agent-test-toggle');
    const box = showExtra(id);
    if (!box) return;
    const agent = state.agents.find((row) => Number(row.id) === Number(id));
    box.innerHTML = `
      <h4>Test ${esc(agent ? agent.name : 'agent')}</h4>
      <div class="wa-thread" id="agentTestLog-${id}"><div class="thread-scroll"><p class="hint">Answers come only from this agent's knowledge base and are metered in credits.</p></div></div>
      <form class="form-grid" data-agent-test="${id}">
        <div class="form-row-3">
          <input name="message" placeholder="Ask a test question" required maxlength="4000" />
          <button class="btn-primary btn-xs" type="submit">Send</button>
        </div>
      </form>`;
  }

  async function testAgent(form) {
    const id = form.getAttribute('data-agent-test');
    const input = form.querySelector('input[name="message"]');
    const button = form.querySelector('button[type="submit"]');
    const message = input.value.trim();
    if (!message) return;
    const log = $('#agentTestLog-' + id + ' .thread-scroll');
    if (log) {
      if (log.querySelector('p.hint')) log.innerHTML = '';
      log.insertAdjacentHTML('beforeend', '<div class="thread-msg in">' + esc(message) + '</div>');
    }
    input.value = '';
    busy(button, true);
    try {
      const data = await request('/api/admin/platform/agents/' + id + '/test', {
        method: 'POST', body: { message: message, history: [] },
      });
      const sources = (data.sources || []).length
        ? '<small>Sources: ' + esc((data.sources || []).join(' · ').slice(0, 240)) + '</small>' : '';
      if (log) log.insertAdjacentHTML('beforeend', '<div class="thread-msg out">' +
        esc(data.reply) + sources + '<small>' + Number(data.credits || 0) + ' credits · ' +
        Number(data.tokens || 0) + ' tokens</small></div>');
      updatePlatformPills();
    } catch (err) {
      const text = err.data && err.data.code === 'setup_required'
        ? 'Setup required: add an AI provider key in Integrations. Missing: ' +
          (err.data.missing || []).join(', ')
        : errorText(err);
      if (log) log.insertAdjacentHTML('beforeend', '<div class="thread-msg in error-text">' + esc(text) + '</div>');
      showToast(text, true);
    } finally {
      busy(button, false);
    }
  }

  function showEmbed(button) {
    const id = button.getAttribute('data-agent-embed');
    const agent = state.agents.find((row) => Number(row.id) === Number(id));
    if (!agent) return;
    const box = showExtra(id);
    if (!box) return;
    const snippet = '<script src="' + location.origin + '/widget.js" data-agent="' +
      agent.public_id + '" async></' + 'script>';
    box.innerHTML = `
      <h4>Embed on any site</h4>
      <p class="hint">Paste this before <code>&lt;/body&gt;</code>. The widget only loads if the domain is allowed and the assistant is active.</p>
      <textarea class="mono" rows="3" readonly id="embedSnippet-${id}">${esc(snippet)}</textarea>
      <button class="btn-ghost btn-xs" data-copy-embed="${id}">Copy snippet</button>`;
  }

  function copyEmbed(button) {
    const area = $('#embedSnippet-' + button.getAttribute('data-copy-embed'));
    if (!area) return;
    area.select();
    try {
      navigator.clipboard.writeText(area.value);
      showToast('Embed snippet copied.');
    } catch (e) {
      showToast('Select the snippet and copy it manually.', true);
    }
  }

  /* ══════════════════════ FLOW BUILDER ══════════════════════ */
  async function loadFlows() {
    const data = await request('/api/admin/platform/flows');
    state.flows = data.flows || [];
    state.nodeTypes = data.node_types || {};
    $('#flowsList').innerHTML = state.flows.map((flow) => `
      <button class="mini-item${Number(flow.id) === Number(state.editingFlowId) ? ' active' : ''}" data-flow="${flow.id}">
        <div class="grow"><strong>${esc(flow.name)}</strong><br>${small((flow.org_name || 'Global') + ' · ' + flow.status + ' · ' + Number(flow.runs || 0) + ' runs · v' + flow.version)}</div>
        ${pill(flow.status)}
      </button>`).join('') || '<p class="hint">No workflows yet.</p>';

    await loadApprovals();

    if (state.editingFlowId) {
      const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
      if (flow) renderFlowEditor(flow, state.editingFlowDraft);
    } else if (state.flows.length) {
      selectFlow(state.flows[0].id);
    }
    state.editingFlowDraft = null;
  }

  function nodeLabel(type) {
    const meta = state.nodeTypes[type];
    return meta ? meta.label : type;
  }

  function nodeRow(node, index) {
    const typeOptions = Object.keys(state.nodeTypes).map((type) =>
      '<option value="' + esc(type) + '"' + (type === node.type ? ' selected' : '') + '>' +
      esc(nodeLabel(type)) + '</option>').join('');
    return `
      <div class="flow-node" data-node-index="${index}">
        <div class="flow-node-head">
          <span class="node-index">${index + 1}</span>
          <input class="flow-node-name" value="${esc(node.name || node.id)}" placeholder="Step name" aria-label="Step name" />
          <select class="flow-node-type" aria-label="Step type">${typeOptions}</select>
          <div class="row-actions">
            <button class="icon-btn" data-node-up="${index}" title="Move up">↑</button>
            <button class="icon-btn" data-node-down="${index}" title="Move down">↓</button>
            <button class="icon-btn danger" data-node-del="${index}" title="Remove">×</button>
          </div>
        </div>
        <input class="flow-node-id mono" value="${esc(node.id)}" placeholder="node_id" aria-label="Node id" />
        <textarea class="flow-node-config mono" rows="3" placeholder='{"prompt":"..."}' aria-label="Node config JSON">${esc(JSON.stringify(node.config || {}, null, 2))}</textarea>
      </div>`;
  }

  function renderFlowEditor(flow, draft) {
    const graph = draft && Array.isArray(draft.graph)
      ? draft.graph
      : (Array.isArray(flow.graph) ? JSON.parse(JSON.stringify(flow.graph)) : []);
    const name = draft && draft.name !== undefined ? draft.name : flow.name;
    const description = draft && draft.desc !== undefined ? draft.desc : (flow.description || '');
    const status = draft && draft.status !== undefined ? draft.status : flow.status;
    const statusOptions = options(['draft', 'active', 'paused'], status);

    $('#flowEditor').innerHTML = `
      <div class="panel">
        <div class="admin-card-head">
          <div><strong>${esc(flow.name)}</strong><div class="muted-sm">#${flow.id} · ${esc(flow.org_name || 'Global')} · v${flow.version}</div></div>
          ${pill(flow.status)}
        </div>
        <div class="form-row-3">
          <input id="flowEditName" value="${esc(name)}" maxlength="160" aria-label="Workflow name" />
          <select id="flowEditStatus" aria-label="Workflow status">${statusOptions}</select>
          <button class="btn-primary btn-xs" data-flow-save>Save workflow</button>
        </div>
        <textarea id="flowEditDesc" rows="2" placeholder="What this workflow does" maxlength="2000">${esc(description)}</textarea>

        <h4>Nodes</h4>
        <div id="flowNodes">${graph.map(nodeRow).join('') || '<p class="hint">No nodes yet. Add a trigger and at least one action.</p>'}</div>
        <div class="inline-actions">
          <button class="btn-ghost btn-xs" data-flow-add-node>+ Add node</button>
          <button class="btn-ghost btn-xs" data-flow-validate>Validate</button>
          <button class="btn-ghost btn-xs" data-flow-run>Run now</button>
        </div>
        <div id="flowRunInputWrap" hidden class="form-grid">
          <textarea id="flowRunInput" class="mono" rows="3" placeholder='{"input":{}}' aria-label="Run input JSON">{}</textarea>
          <button class="btn-primary btn-xs" data-flow-run-submit>Queue run</button>
        </div>
        <div id="flowValidation"></div>

        <div class="flow-meta">
          <div>Webhook endpoint: <code>POST ${esc(location.origin)}/api/v1/webhook/${flow.id}</code></div>
          <div>Signing secret: <code id="flowSecret">${esc(flow.webhook_secret || '—')}</code>
            <button class="btn-ghost btn-xs" data-flow-rotate>Rotate secret</button></div>
        </div>
        <div class="inline-actions">
          <button class="btn-ghost btn-xs danger" data-flow-delete>Delete workflow</button>
        </div>

        <h4>Recent runs</h4>
        <div id="flowRuns"><p class="hint">Loading runs…</p></div>
        <div id="flowRunDetail"></div>
      </div>`;
    loadFlowRuns(flow.id);
  }

  function selectFlow(id) {
    state.editingFlowId = Number(id);
    state.editingFlowDraft = null;
    $$('#flowsList [data-flow]').forEach((button) => {
      button.classList.toggle('active', Number(button.getAttribute('data-flow')) === Number(id));
    });
    const flow = state.flows.find((row) => Number(row.id) === Number(id));
    if (flow) renderFlowEditor(flow, null);
  }

  function readGraph() {
    return $$('#flowNodes .flow-node').map((row, index) => {
      const id = row.querySelector('.flow-node-id').value.trim();
      const name = row.querySelector('.flow-node-name').value.trim();
      const type = row.querySelector('.flow-node-type').value;
      const raw = row.querySelector('.flow-node-config').value.trim();
      let config = {};
      if (raw) {
        try { config = JSON.parse(raw); }
        catch (e) { throw new Error('Step ' + (index + 1) + ' config is not valid JSON: ' + e.message); }
      }
      if (!id) throw new Error('Step ' + (index + 1) + ' needs a node id.');
      return { id: id, name: name || id, type: type, config: config };
    });
  }

  function draftFromEditor(graph) {
    return {
      graph: graph,
      name: $('#flowEditName') ? $('#flowEditName').value : undefined,
      desc: $('#flowEditDesc') ? $('#flowEditDesc').value : undefined,
      status: $('#flowEditStatus') ? $('#flowEditStatus').value : undefined,
    };
  }

  function rerenderEditor(graph) {
    const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
    if (!flow) return;
    renderFlowEditor(flow, draftFromEditor(graph));
  }

  function addFlowNode() {
    let graph;
    try { graph = readGraph(); } catch (err) { showToast(errorText(err), true); return; }
    graph.push({
      id: 'node_' + Math.random().toString(36).slice(2, 8),
      name: 'New step',
      type: 'ai.generate',
      config: { prompt: '' },
    });
    rerenderEditor(graph);
  }

  function moveFlowNode(index, delta) {
    let graph;
    try { graph = readGraph(); } catch (err) { showToast(errorText(err), true); return; }
    const target = index + delta;
    if (target < 0 || target >= graph.length) return;
    const temp = graph[index];
    graph[index] = graph[target];
    graph[target] = temp;
    rerenderEditor(graph);
  }

  function deleteFlowNode(index) {
    let graph;
    try { graph = readGraph(); } catch (err) { showToast(errorText(err), true); return; }
    graph.splice(index, 1);
    rerenderEditor(graph);
  }

  async function saveFlow(button) {
    const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
    if (!flow) return;
    let graph;
    try { graph = readGraph(); } catch (err) { showToast(errorText(err), true); return; }
    const status = $('#flowEditStatus').value;
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/flows/' + flow.id, {
        method: 'PUT',
        body: {
          name: $('#flowEditName').value.trim(),
          description: $('#flowEditDesc').value,
          status: status,
          graph: graph,
        },
      });
      showToast(status === 'active' ? 'Workflow published.' : 'Workflow saved.');
      state.editingFlowDraft = null;
      await loadFlows();
    });
  }

  async function validateFlow(button) {
    const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
    if (!flow) return;
    let graph;
    try { graph = readGraph(); } catch (err) { $('#flowValidation').innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>'; return; }
    busy(button, true);
    try {
      const data = await request('/api/admin/platform/flows/' + flow.id + '/validate', {
        method: 'POST', body: { graph: graph },
      });
      $('#flowValidation').innerHTML = data.errors && data.errors.length
        ? '<div class="notice-admin error"><strong>Fix these before publishing:</strong><ul>' +
          data.errors.map((item) => '<li>' + esc(item) + '</li>').join('') + '</ul></div>'
        : '<div class="notice-admin ok">Validation passed. The workflow can be published and run.</div>';
    } catch (err) {
      $('#flowValidation').innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    } finally {
      busy(button, false);
    }
  }

  function toggleRunInput() {
    const wrap = $('#flowRunInputWrap');
    if (wrap) wrap.hidden = !wrap.hidden;
  }

  async function queueFlowRun(button) {
    const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
    if (!flow) return;
    let input = {};
    const raw = $('#flowRunInput').value.trim();
    if (raw) {
      try { input = JSON.parse(raw); }
      catch (e) { showToast('Run input must be valid JSON: ' + e.message, true); return; }
    }
    await run(button, 'Run', async () => {
      const data = await request('/api/admin/platform/flows/' + flow.id + '/run', {
        method: 'POST', body: { input: input },
      });
      showToast('Run #' + data.run_id + ' queued.');
      await loadFlowRuns(flow.id);
    });
  }

  async function rotateFlowSecret(button) {
    const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
    if (!flow) return;
    if (!window.confirm('Rotate the webhook signing secret? Existing callers must be updated.')) return;
    await run(button, 'Rotate', async () => {
      const data = await request('/api/admin/platform/flows/' + flow.id + '/rotate-secret', { method: 'POST' });
      flow.webhook_secret = data.webhook_secret;
      const code = $('#flowSecret');
      if (code) code.textContent = data.webhook_secret;
      showToast('Webhook secret rotated.');
    });
  }

  function deleteFlow(button) {
    const flow = state.flows.find((row) => Number(row.id) === Number(state.editingFlowId));
    if (!flow) return;
    if (!window.confirm('Delete "' + flow.name + '" and all of its runs?')) return;
    run(button, 'Delete', async () => {
      await request('/api/admin/platform/flows/' + flow.id, { method: 'DELETE' });
      state.editingFlowId = null;
      showToast('Workflow deleted.');
      $('#flowEditor').innerHTML = '<div class="panel"><p class="hint">Select a workflow to edit nodes, run it or inspect its runs.</p></div>';
      await loadFlows();
    });
  }

  async function loadFlowRuns(flowId) {
    const target = $('#flowRuns');
    if (!target) return;
    try {
      const data = await request('/api/admin/platform/flows/' + flowId + '/runs');
      target.innerHTML = (data.runs || []).map((run) => `
        <button class="mini-item" data-flow-run-open="${run.id}">
          <div class="grow"><strong>Run #${run.id}</strong><br>${small(run.trigger + ' · ' + fmtTs(run.created_at) + (run.error ? ' · ' + run.error : ''))}</div>
          ${pill(run.status)}
        </button>`).join('') || '<p class="hint">No runs yet.</p>';
    } catch (err) {
      target.innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    }
  }

  async function openRun(button) {
    const id = button.getAttribute('data-flow-run-open');
    const target = $('#flowRunDetail');
    if (!target) return;
    target.innerHTML = '<p class="hint">Loading run…</p>';
    try {
      const data = await request('/api/admin/platform/runs/' + id);
      const run = data.run || {};
      const steps = (run.steps || []).map((step) => `
        <div class="run-step">
          <div class="admin-card-head">
            <div><strong>${step.step_index + 1}. ${esc(step.name)}</strong><br>${small(step.type)}</div>
            ${pill(step.status)}
          </div>
          ${step.error ? '<p class="error-text">' + esc(step.error) + '</p>' : ''}
          ${step.output_json && step.output_json !== '{}' ? '<pre class="run-json">' + esc(step.output_json) + '</pre>' : ''}
        </div>`).join('') || '<p class="hint">No steps recorded.</p>';
      const approvals = (run.approvals || []).map((approval) => `
        <div class="mini-row"><div class="grow"><strong>${esc(approval.title)}</strong><br>${small(approval.status + (approval.decided_at ? ' · ' + fmtTs(approval.decided_at) : ''))}</div>${pill(approval.status)}</div>`).join('');
      const cancellable = !['succeeded', 'failed', 'cancelled'].includes(run.status);
      target.innerHTML = `
        <div class="panel run-detail">
          <div class="admin-card-head">
            <div><strong>Run #${run.id} · ${esc(run.flow_name || '')}</strong><br>${small(run.trigger + ' · ' + fmtTs(run.created_at) + (run.finished_at ? ' → ' + fmtTs(run.finished_at) : ''))}</div>
            ${pill(run.status)}
          </div>
          ${run.error ? '<p class="error-text">' + esc(run.error) + '</p>' : ''}
          ${cancellable ? '<button class="btn-ghost btn-xs danger" data-run-cancel="' + run.id + '">Cancel run</button>' : ''}
          <h4>Steps</h4>${steps}
          ${approvals ? '<h4>Approvals</h4>' + approvals : ''}
          <h4>Output</h4><pre class="run-json">${esc(run.output_json || '{}')}</pre>
        </div>`;
    } catch (err) {
      target.innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    }
  }

  async function cancelRun(button) {
    const id = button.getAttribute('data-run-cancel');
    if (!window.confirm('Cancel this run?')) return;
    await run(button, 'Cancel', async () => {
      await request('/api/admin/platform/runs/' + id + '/cancel', { method: 'POST' });
      showToast('Run cancelled.');
      const flowId = state.editingFlowId;
      if (flowId) await loadFlowRuns(flowId);
      $('#flowRunDetail').innerHTML = '';
    });
  }

  async function loadApprovals() {
    const target = $('#approvalList');
    if (!target) return;
    try {
      const data = await request('/api/admin/platform/approvals');
      target.innerHTML = (data.approvals || []).map((approval) => `
        <div class="admin-card approval-card">
          <div class="admin-card-head">
            <div><strong>${esc(approval.title)}</strong><br>${small((approval.flow_name || 'Workflow') + ' · run #' + approval.run_id + ' · ' + fmtTs(approval.created_at))}</div>
            ${pill(approval.status)}
          </div>
          <pre class="run-json">${esc(approval.payload || '{}')}</pre>
          <div class="row-actions">
            <button class="btn-primary btn-xs" data-approval="${approval.id}" data-decision="approved">Approve &amp; resume</button>
            <button class="btn-ghost btn-xs danger" data-approval="${approval.id}" data-decision="rejected">Reject</button>
          </div>
        </div>`).join('') || '<p class="hint">No approvals waiting.</p>';
    } catch (err) {
      target.innerHTML = '<p class="error-text">' + esc(errorText(err)) + '</p>';
    }
  }

  async function decideApproval(button) {
    const id = button.getAttribute('data-approval');
    const decision = button.getAttribute('data-decision');
    if (!window.confirm(decision === 'approved' ? 'Approve and resume this run?' : 'Reject this run?')) return;
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/approvals/' + id, { method: 'POST', body: { decision: decision } });
      showToast(decision === 'approved' ? 'Approved. The run resumes.' : 'Rejected. The run is stopped.');
      await loadApprovals();
      if (state.editingFlowId) await loadFlowRuns(state.editingFlowId);
    });
  }

  async function createFlow(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    if (!form.reportValidity()) return;
    busy(button, true);
    try {
      const data = await request('/api/admin/platform/flows', {
        method: 'POST',
        body: {
          org_id: Number($('#flowBuilderOrg').value || 0),
          name: $('#flowBuilderName').value.trim(),
          description: $('#flowBuilderDesc').value.trim(),
          graph: [],
        },
      });
      form.reset();
      state.editingFlowId = data.id;
      showToast('Workflow created. Add a trigger and actions.');
      await loadFlows();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  /* ══════════════════════ INTEGRATIONS ══════════════════════ */
  async function loadIntegrations() {
    const data = await request('/api/admin/platform/integrations');
    $('#integrationsList').innerHTML = (data.integrations || []).map((integration) => {
      const fields = (integration.fields || []).map((field) => {
        const meta = (integration.config || {})[field] || { configured: false, value: '' };
        const isSecret = (integration.secrets || []).includes(field);
        const placeholder = isSecret
          ? (meta.configured ? 'Configured — leave blank to keep' : 'Enter secret')
          : (meta.value || '');
        return `<label class="field-label">${esc(field)}${meta.configured && isSecret ? ' <span class="ok-dot">set</span>' : ''}
          <input data-int-field="${esc(field)}" data-int-key="${esc(integration.key)}"
            type="${isSecret ? 'password' : 'text'}"
            value="${isSecret ? '' : esc(meta.value || '')}"
            placeholder="${esc(placeholder)}" autocomplete="off" /></label>`;
      }).join('');
      const env = (integration.env_configured || []).length
        ? `<p class="muted-sm">Environment variables set: ${esc((integration.env_configured || []).join(', '))}</p>` : '';
      return `
        <div class="admin-card integration-card" data-int-card="${esc(integration.key)}">
          <div class="admin-card-head">
            <div><strong>${esc(integration.name)}</strong><div class="muted-sm">${esc(integration.category)} · ${esc(integration.key)}</div></div>
            ${pill(integration.status)}
          </div>
          ${integration.last_error ? '<p class="error-text">' + esc(integration.last_error) + '</p>' : ''}
          <div class="integration-fields">${fields}</div>
          ${env}
          <div class="inline-actions">
            <button class="btn-primary btn-xs" data-int-save="${esc(integration.key)}">Save</button>
            <button class="btn-ghost btn-xs" data-int-test="${esc(integration.key)}">Test connection</button>
            <button class="btn-ghost btn-xs danger" data-int-disconnect="${esc(integration.key)}">Disconnect</button>
            <span class="muted-sm">Last verified: ${integration.last_verified ? esc(fmtTs(integration.last_verified)) : 'never'}</span>
          </div>
        </div>`;
    }).join('');
  }

  async function saveIntegration(button) {
    const key = button.getAttribute('data-int-save');
    const card = $('[data-int-card="' + key + '"]');
    if (!card) return;
    const body = {};
    $$('[data-int-field][data-int-key="' + key + '"]', card).forEach((input) => {
      const field = input.getAttribute('data-int-field');
      if (input.type === 'password' && !input.value.trim()) return;
      body[field] = input.value.trim();
    });
    await run(button, 'Save', async () => {
      await request('/api/admin/platform/integrations/' + encodeURIComponent(key), {
        method: 'PUT', body: body,
      });
      showToast('Saved. Status stays configured until a live test succeeds.');
      await loadIntegrations();
    });
  }

  async function testIntegration(button) {
    const key = button.getAttribute('data-int-test');
    busy(button, true);
    showToast('Testing ' + key + '…');
    try {
      const data = await request('/api/admin/platform/integrations/' + encodeURIComponent(key) + '/test', {
        method: 'POST',
      });
      showToast(data.ok ? key + ' connected.' : key + ' failed: ' + (data.detail || 'unknown error'), !data.ok);
      await loadIntegrations();
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      busy(button, false);
    }
  }

  function disconnectIntegration(button) {
    const key = button.getAttribute('data-int-disconnect');
    if (!window.confirm('Remove stored credentials for ' + key + '? Environment variables are unaffected.')) return;
    run(button, 'Disconnect', async () => {
      const data = await request('/api/admin/platform/integrations/' + encodeURIComponent(key) + '/disconnect', {
        method: 'POST',
      });
      showToast(data.note || 'Disconnected.');
      await loadIntegrations();
    });
  }

  /* ══════════════════════ BILLING ══════════════════════ */
  async function loadBilling() {
    const data = await request('/api/admin/platform/billing');
    const orgs = data.orgs || [];
    const plans = data.plans || {};
    const planKeys = ['trial', 'free'].concat(Object.keys(plans));
    $('#billingStripeNote').hidden = !!data.stripe_configured;
    const totalCredits = orgs.reduce((sum, org) => sum + Number(org.credits_balance || 0), 0);
    $('#billingStats').innerHTML = statCards([
      ['Recorded revenue', money(data.recorded_revenue_usd), 'verified Stripe events only'],
      ['Subscriptions', orgs.filter((org) => ['active', 'trialing'].includes(org.subscription_status)).length, 'active or trialing'],
      ['Credits held', totalCredits.toLocaleString(), 'across workspaces'],
      ['Payment events', (data.payment_events || []).length, 'recorded by webhook'],
    ]);

    $('#billingOrgsTable tbody').innerHTML = orgs.map((org) => `
      <tr>
        <td><strong>${esc(org.name)}</strong><br>${small('#' + org.id)}</td>
        <td><select class="status-select" data-bill-plan="${org.id}">${planKeys.map((key) =>
          '<option value="' + esc(key) + '"' + (key === org.plan ? ' selected' : '') + '>' +
          esc((plans[key] && plans[key].name) || key) + '</option>').join('')}</select></td>
        <td><select class="status-select" data-bill-status="${org.id}">${options(['trialing', 'active', 'past_due', 'canceled', 'paused'], org.subscription_status || 'trialing')}</select></td>
        <td>${Number(org.credits_balance || 0).toLocaleString()}</td>
        <td>${Number(org.credits_used || 0).toLocaleString()}</td>
        <td><input class="inline-date" type="date" value="${esc((org.current_period_end || '').slice(0, 10))}" data-bill-period="${org.id}" aria-label="Period end" /></td>
        <td><button class="btn-ghost btn-xs" data-bill-save="${org.id}">Update</button></td>
      </tr>`).join('') || emptyRow(7, 'No workspaces yet.');

    $('#paymentEventsTable tbody').innerHTML = (data.payment_events || []).map((event) => {
      let amount = '';
      try {
        const payload = JSON.parse(event.payload || '{}');
        if (payload.amount_paid != null) amount = money(Number(payload.amount_paid) / 100, payload.currency || 'USD');
      } catch (e) { /* leave blank */ }
      return `<tr><td>${esc(fmtTs(event.created_at))}</td><td>${esc(event.type)}</td><td>${esc(event.provider || '—')}</td><td>${esc(amount || '—')}</td></tr>`;
    }).join('') || emptyRow(4, 'No payment events recorded.');

    const orgNames = {};
    orgs.forEach((org) => { orgNames[org.id] = org.name; });
    $('#usageTable tbody').innerHTML = (data.usage || []).map((row) => `
      <tr><td>${esc(orgNames[row.org_id] || ('#' + row.org_id))}</td><td>${esc(row.kind)}</td>
      <td>${Number(row.credits || 0).toLocaleString()}</td><td>${Number(row.tokens || 0).toLocaleString()}</td></tr>`).join('') || emptyRow(4, 'No usage recorded yet.');
  }

  async function saveSubscription(button) {
    const id = button.getAttribute('data-bill-save');
    const plan = $('[data-bill-plan="' + id + '"]').value;
    const status = $('[data-bill-status="' + id + '"]').value;
    const period = $('[data-bill-period="' + id + '"]').value;
    await run(button, 'Update', async () => {
      await request('/api/admin/platform/subscriptions/' + id, {
        method: 'PUT',
        body: {
          plan: plan,
          status: status,
          current_period_end: period ? period + 'T23:59:59+00:00' : '',
        },
      });
      showToast('Subscription updated.');
      await loadBilling();
    });
  }

  /* ══════════════════════ AUDIT ══════════════════════ */
  async function loadAudit() {
    const search = $('#auditSearch') ? $('#auditSearch').value.trim() : '';
    const data = await request('/api/admin/platform/audit' +
      (search ? '?q=' + encodeURIComponent(search) : ''));
    $('#auditTable tbody').innerHTML = (data.logs || []).map((log) => `
      <tr>
        <td>${esc(fmtTs(log.ts))}</td>
        <td>${esc((log.actor_type || '') + ' ' + (log.actor_id == null ? '' : '#' + log.actor_id))}</td>
        <td><strong>${esc(log.action)}</strong></td>
        <td>${esc((log.entity || '') + (log.entity_id == null ? '' : ' #' + log.entity_id))}</td>
        <td>${esc(log.detail || '—')}</td>
        <td>${esc(log.ip || '—')}</td>
      </tr>`).join('') || emptyRow(6, 'No audit entries match this search.');
  }

  /* ══════════════════════ HEALTH ══════════════════════ */
  async function loadHealth() {
    const data = await request('/api/admin/platform/health');
    const jobs = Object.keys(data.jobs || {}).map((key) => key + ': ' + data.jobs[key]).join(' · ') || 'none';
    const runs = Object.keys(data.flow_runs || {}).map((key) => key + ': ' + data.flow_runs[key]).join(' · ') || 'none';
    $('#healthCards').innerHTML = statCards([
      ['Overall', data.healthy ? 'Healthy' : 'Attention', data.healthy ? 'all checks pass' : 'see failing checks'],
      ['Database', data.database && data.database.ok ? 'OK' : 'Error', (data.database && data.database.path) || ''],
      ['Uploads', data.uploads && data.uploads.ok ? 'Writable' : 'Not writable', (data.uploads && data.uploads.path) || ''],
      ['Background jobs', jobs, 'queued / running / done'],
      ['Flow runs', runs, 'by status'],
      ['Records', Object.keys(data.counts || {}).map((key) => data.counts[key]).reduce((a, b) => a + Number(b || 0), 0), Object.keys(data.counts || {}).join(', ')],
    ]);

    const caps = data.capabilities || {};
    $('#healthCapabilities').innerHTML = Object.keys(caps).map((key) =>
      '<div class="kv-row"><span>' + esc(key) + '</span><strong class="' +
      (caps[key] ? 'ok' : 'warn') + '">' + (caps[key] ? 'configured' : 'not configured') +
      '</strong></div>').join('');

    $('#healthIntegrations tbody').innerHTML = (data.integrations || []).map((row) => `
      <tr><td>${esc(row.key)}</td><td>${pill(row.status)}</td>
      <td>${esc(row.last_verified ? fmtTs(row.last_verified) : 'never')}</td>
      <td>${esc(row.last_error || '—')}</td></tr>`).join('') || emptyRow(4, 'No integration rows.');

    const last = data.last_automation_error;
    $('#healthError').innerHTML = last
      ? '<div class="kv-row"><span>' + esc(fmtTs(last.ts)) + '</span><strong>' + esc(last.kind) + '</strong></div><p class="error-text">' + esc(last.detail) + '</p>'
      : '<p class="hint">No automation errors recorded.</p>' +
        (data.worker_note ? '<p class="muted-sm">' + esc(data.worker_note) + '</p>' : '');
  }

  /* ══════════════════════ PILLS & ROUTING ══════════════════════ */
  function setPill(id, value) {
    const el = $('#' + id);
    if (!el) return;
    const count = Number(value || 0);
    el.hidden = !count;
    el.textContent = String(count);
  }

  async function updatePlatformPills() {
    try {
      const results = await Promise.all([
        request('/api/admin/platform/bookings?status=pending'),
        request('/api/admin/platform/requests'),
        request('/api/admin/platform/tickets?status=open'),
      ]);
      setPill('bookingsPill', (results[0].bookings || []).length);
      setPill('requestsPill', (results[1].requests || []).filter((row) =>
        ['submitted', 'reviewing'].includes(row.status)).length);
      setPill('supportPill', (results[2].tickets || []).length);
    } catch (e) { /* non-critical */ }
  }

  function routeFromHash() {
    const app = $('#appView');
    if (!app || app.hidden) return;
    const name = (location.hash || '').replace(/^#/, '');
    if (!name) return;
    const button = $$('#sideNav button[data-view]').find((btn) => btn.dataset.view === name);
    if (button && window.switchView) window.switchView(name);
  }

  /* ══════════════════════ EVENT DELEGATION ══════════════════════ */
  document.addEventListener('click', function (event) {
    const target = event.target;
    const pick = (attr) => {
      const el = target.closest('[' + attr + ']');
      return el ? { el: el, value: el.getAttribute(attr) } : null;
    };

    let hit = pick('data-save-org'); if (hit) { saveOrg(hit.el); return; }
    hit = pick('data-grant-org'); if (hit) { grantOrg(hit.el); return; }
    hit = pick('data-del-org'); if (hit) { deleteOrg(hit.el); return; }
    hit = pick('data-save-user'); if (hit) { saveUser(hit.el); return; }
    hit = pick('data-del-user'); if (hit) { deleteUser(hit.el); return; }

    hit = pick('data-save-request'); if (hit) { saveRequestStatus(hit.el); return; }

    hit = pick('data-save-project'); if (hit) { saveProject(hit.el); return; }
    hit = pick('data-del-project'); if (hit) { deleteProject(hit.el); return; }
    hit = pick('data-del-milestone'); if (hit) { deleteMilestone(hit.el); return; }

    hit = pick('data-ticket'); if (hit) { openTicket(hit.value); return; }
    hit = pick('data-save-ticket'); if (hit) { saveTicket(hit.el); return; }

    hit = pick('data-agent-toggle'); if (hit) { toggleAgent(hit.el); return; }
    hit = pick('data-agent-delete'); if (hit) { deleteAgent(hit.el); return; }
    hit = pick('data-agent-docs'); if (hit) { showAgentDocs(hit.el); return; }
    hit = pick('data-agent-convs'); if (hit) { showAgentConversations(hit.el); return; }
    hit = pick('data-agent-test-toggle'); if (hit) { showAgentTest(hit.el); return; }
    hit = pick('data-agent-embed'); if (hit) { showEmbed(hit.el); return; }
    hit = pick('data-copy-embed'); if (hit) { copyEmbed(hit.el); return; }
    hit = pick('data-del-doc'); if (hit) { deleteDoc(hit.el); return; }
    hit = pick('data-conversation'); if (hit) { openConversation(hit.value); return; }

    hit = pick('data-flow'); if (hit) { selectFlow(hit.value); return; }
    hit = pick('data-flow-save'); if (hit) { saveFlow(hit.el); return; }
    hit = pick('data-flow-add-node'); if (hit) { addFlowNode(); return; }
    hit = pick('data-flow-validate'); if (hit) { validateFlow(hit.el); return; }
    hit = pick('data-flow-run'); if (hit) { toggleRunInput(); return; }
    hit = pick('data-flow-run-submit'); if (hit) { queueFlowRun(hit.el); return; }
    hit = pick('data-flow-rotate'); if (hit) { rotateFlowSecret(hit.el); return; }
    hit = pick('data-flow-delete'); if (hit) { deleteFlow(hit.el); return; }
    hit = pick('data-node-up'); if (hit) { moveFlowNode(Number(hit.value), -1); return; }
    hit = pick('data-node-down'); if (hit) { moveFlowNode(Number(hit.value), 1); return; }
    hit = pick('data-node-del'); if (hit) { deleteFlowNode(Number(hit.value)); return; }
    hit = pick('data-flow-run-open'); if (hit) { openRun(hit.el); return; }
    hit = pick('data-run-cancel'); if (hit) { cancelRun(hit.el); return; }
    hit = pick('data-approval'); if (hit) { decideApproval(hit.el); return; }

    hit = pick('data-int-save'); if (hit) { saveIntegration(hit.el); return; }
    hit = pick('data-int-test'); if (hit) { testIntegration(hit.el); return; }
    hit = pick('data-int-disconnect'); if (hit) { disconnectIntegration(hit.el); return; }

    hit = pick('data-bill-save'); if (hit) { saveSubscription(hit.el); return; }

    const refresh = target.closest('[data-refresh]');
    if (refresh) {
      const map = {
        clients: loadClients, bookings: loadBookings, requests: loadRequests,
        projects: loadProjects, support: loadTickets, agents: loadAgents,
        flows: loadFlows, integrations: loadIntegrations, billing: loadBilling,
        audit: loadAudit, health: loadHealth,
      };
      const fn = map[refresh.getAttribute('data-refresh')];
      if (fn) fn().catch((err) => showToast(errorText(err), true));
    }
  });

  document.addEventListener('submit', function (event) {
    const form = event.target;
    if (!form || !form.getAttribute) return;
    if (form.id === 'projectCreateForm') { createProject(event); return; }
    if (form.id === 'agentForm') { createAgent(event); return; }
    if (form.id === 'flowCreateForm') { createFlow(event); return; }

    if (form.hasAttribute('data-quote-form')) { event.preventDefault(); submitQuote(form); return; }
    if (form.hasAttribute('data-milestone-form')) { event.preventDefault(); addMilestone(form); return; }
    if (form.hasAttribute('data-file-form')) { event.preventDefault(); uploadDeliverable(form); return; }
    if (form.hasAttribute('data-project-message')) { event.preventDefault(); sendProjectMessage(form); return; }
    if (form.hasAttribute('data-reply-form')) { event.preventDefault(); replyTicket(form); return; }
    if (form.hasAttribute('data-agent-form')) { event.preventDefault(); updateAgent(form); return; }
    if (form.hasAttribute('data-agent-test')) { event.preventDefault(); testAgent(form); return; }
    if (form.hasAttribute('data-doc-form')) { event.preventDefault(); uploadDoc(form); return; }
  });

  document.addEventListener('change', function (event) {
    const target = event.target;
    if (target.matches('[data-booking-status]')) { changeBookingStatus(target); return; }
    if (target.matches('[data-milestone-status]')) { changeMilestoneStatus(target); return; }
    if (target.matches('#bookingFilter') || target.matches('#ticketFilter')) {
      if (target.matches('#bookingFilter')) loadBookings().catch((err) => showToast(errorText(err), true));
      else loadTickets().catch((err) => showToast(errorText(err), true));
    }
  });

  const onUserSearch = debounce(function () {
    loadClients().catch((err) => showToast(errorText(err), true));
  }, 350);
  document.addEventListener('input', function (event) {
    if (event.target.matches('#userSearch')) onUserSearch();
  });

  const onAuditSearch = debounce(function () {
    loadAudit().catch((err) => showToast(errorText(err), true));
  }, 350);
  document.addEventListener('input', function (event) {
    if (event.target.matches('#auditSearch')) onAuditSearch();
  });

  /* ══════════════════════ BOOT / EXTEND ADMIN ══════════════════════ */
  Object.assign(loaders, {
    clients: loadClients,
    bookings: loadBookings,
    requests: loadRequests,
    projects: loadProjects,
    support: loadTickets,
    agents: loadAgents,
    flows: loadFlows,
    integrations: loadIntegrations,
    billing: loadBilling,
    audit: loadAudit,
    health: loadHealth,
  });

  const baseSwitchView = window.switchView;
  if (typeof baseSwitchView === 'function') {
    window.switchView = function (name) {
      baseSwitchView(name);
      if (location.hash !== '#' + name) {
        try { history.replaceState(null, '', '#' + name); } catch (e) { /* file protocol */ }
      }
    };
  }

  const baseUpdatePills = window.updatePills;
  if (typeof baseUpdatePills === 'function') {
    window.updatePills = async function () {
      try { await baseUpdatePills(); } catch (e) { /* ignore */ }
      updatePlatformPills();
    };
  }

  const baseShowApp = window.showApp;
  if (typeof baseShowApp === 'function') {
    window.showApp = function (email) {
      baseShowApp(email);
      updatePlatformPills();
      setTimeout(routeFromHash, 0);
    };
  }

  window.addEventListener('hashchange', routeFromHash);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(routeFromHash, 50); });
  } else {
    setTimeout(routeFromHash, 50);
  }
})();
