/* Scheduling — event types, availability and bookings (Cal.diy-style). */
(function () {
  'use strict';
  var $ = App.$, $$ = App.$$, esc = App.esc, api = App.api;
  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var LOC = { jitsi: 'Jitsi video (link generated per booking)', link: 'Custom meeting link', phone: 'Phone call', in_person: 'In person', custom: 'Other (describe)' };
  var S = { data: null, sched: null, bookingScope: 'upcoming' };
  var ZONES = (function () {
    try { return Intl.supportedValuesOf('timeZone'); } catch (e) {
      return ['UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];
    }
  })();
  if (ZONES.indexOf('UTC') === -1) ZONES.unshift('UTC');
  function tzOptions(sel, value) {
    sel.innerHTML = ZONES.map(function (z) { return '<option' + (z === value ? ' selected' : '') + '>' + esc(z) + '</option>'; }).join('');
  }

  async function load() {
    S.data = await api('/api/apps/scheduling/state');
    var p = S.data.profile;
    $('#profileLink').href = '/meet/' + p.slug;
    $('#smtpNote').innerHTML = S.data.smtp ? '' : App.setupNote('Email is not configured, so booking confirmations are queued instead of sent. Bookings still work and appear here.', false);
    renderEvents(); renderProfile();
    if (!S.sched || !S.data.schedules.some(function (s) { return s.id === S.sched.id; })) S.sched = S.data.schedules[0];
    else S.sched = S.data.schedules.find(function (s) { return s.id === S.sched.id; });
    renderSchedules();
  }

  /* ── event types ───────────────────────────────────── */
  function renderEvents() {
    var base = S.data.base_url + '/meet/' + S.data.profile.slug + '/';
    var list = S.data.event_types;
    $('#eventsList').innerHTML = list.length ? list.map(function (e) {
      return '<div class="event-card"><span class="bar" style="background:' + esc(e.color) + '"></span><div class="grow"><strong>' + esc(e.title) +
        '</strong> ' + (e.hidden ? '<span class="tag">Hidden</span>' : '') + (e.requires_confirmation ? ' <span class="tag">Requires confirmation</span>' : '') +
        '<div class="text-sm text-muted">' + e.duration + ' min · ' + esc(LOC[e.location_type] || e.location_type) + ' · /' + esc(e.slug) +
        (e.upcoming ? ' · <b style="color:var(--cyan)">' + e.upcoming + ' upcoming</b>' : '') + '</div></div>' +
        '<button class="btn btn-xs btn-ghost" data-copy="' + esc(base + e.slug) + '"><svg class="icon no-move"><use href="#i-copy"/></svg> Copy link</button>' +
        '<a class="btn btn-xs btn-ghost" href="/meet/' + esc(S.data.profile.slug) + '/' + esc(e.slug) + '" target="_blank" rel="noopener">Preview</a>' +
        '<button class="btn btn-xs btn-soft" data-edit="' + e.id + '">Edit</button>' +
        '<button class="icon-btn sm" data-del="' + e.id + '" title="Delete"><svg class="icon"><use href="#i-trash"/></svg></button></div>';
    }).join('') : App.empty('No event types', 'Create one to start taking bookings.', 'i-cal');
    $$('#eventsList [data-copy]').forEach(function (b) { b.addEventListener('click', function () { App.copy(b.getAttribute('data-copy'), 'Booking link copied'); }); });
    $$('#eventsList [data-edit]').forEach(function (b) { b.addEventListener('click', function () { editEvent(list.find(function (e) { return String(e.id) === b.getAttribute('data-edit'); })); }); });
    $$('#eventsList [data-del]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!(await App.confirm('Delete this event type?', 'Delete'))) return;
        if (await App.run(b, function () { return api('/api/apps/scheduling/event-types/' + b.getAttribute('data-del'), { method: 'DELETE' }); }, 'Deleted')) load();
      });
    });
  }

  async function editEvent(e) {
    e = e || {};
    var v = await App.form(e.id ? 'Edit event type' : 'New event type', [
      { name: 'title', label: 'Title', value: e.title || '', required: true, half: true },
      { name: 'slug', label: 'URL slug', value: e.slug || '', placeholder: 'auto from title', half: true },
      { name: 'description', label: 'Description', type: 'textarea', rows: 3, value: e.description || '' },
      { name: 'duration', label: 'Duration (minutes)', type: 'number', value: e.duration || 30, min: 5, maxv: 720, half: true },
      { name: 'slot_interval', label: 'Start times every (min, 0 = duration)', type: 'number', value: e.slot_interval || 0, min: 0, half: true },
      { name: 'location_type', label: 'Location', type: 'select', value: e.location_type || 'jitsi', options: Object.keys(LOC).map(function (k) { return [k, LOC[k]]; }), half: true },
      { name: 'location_value', label: 'Link / address / phone', value: e.location_value || '', half: true, placeholder: 'https://zoom.us/j/…' },
      { name: 'buffer_before', label: 'Buffer before (min)', type: 'number', value: e.buffer_before || 0, min: 0, half: true },
      { name: 'buffer_after', label: 'Buffer after (min)', type: 'number', value: e.buffer_after || 0, min: 0, half: true },
      { name: 'min_notice', label: 'Minimum notice (min)', type: 'number', value: e.min_notice == null ? 120 : e.min_notice, min: 0, half: true },
      { name: 'max_days_ahead', label: 'Bookable days ahead', type: 'number', value: e.max_days_ahead || 60, min: 1, maxv: 365, half: true },
      { name: 'schedule_id', label: 'Availability schedule', type: 'select', value: e.schedule_id || '', options: [['', 'Default schedule']].concat(S.data.schedules.map(function (s) { return [s.id, s.name + ' (' + s.timezone + ')']; })), half: true },
      { name: 'color', label: 'Colour', type: 'color', value: e.color || '#22d3ee', half: true },
      { name: 'requires_confirmation', label: 'Requires my confirmation before it is booked', type: 'checkbox', value: !!e.requires_confirmation },
      { name: 'hidden', label: 'Hide from my public profile (link still works)', type: 'checkbox', value: !!e.hidden }
    ], e.id ? 'Save' : 'Create', true);
    if (!v) return;
    var r = await App.run(null, function () {
      return e.id ? api('/api/apps/scheduling/event-types/' + e.id, { method: 'PUT', body: v }) : api('/api/apps/scheduling/event-types', { method: 'POST', body: v });
    }, 'Event type saved');
    if (r) load();
  }
  $('#newEventBtn').addEventListener('click', function () { editEvent(null); });

  /* ── bookings ──────────────────────────────────────── */
  async function loadBookings() {
    var data = await api('/api/apps/scheduling/bookings?scope=' + S.bookingScope);
    var tz = S.data.profile.timezone;
    var fmt = function (iso, opts) { try { return new Date(iso).toLocaleString(undefined, Object.assign({ timeZone: tz }, opts)); } catch (e) { return iso; } };
    $('#bookingsList').innerHTML = data.bookings.length ? data.bookings.map(function (b) {
      var actions = '';
      if (b.status === 'pending' && S.bookingScope !== 'past') actions += '<button class="btn btn-xs btn-primary" data-act="confirm" data-id="' + b.id + '">Confirm</button><button class="btn btn-xs btn-ghost" data-act="reject" data-id="' + b.id + '">Decline</button>';
      if (b.status === 'accepted' && S.bookingScope === 'upcoming') actions += '<button class="btn btn-xs btn-ghost" data-act="cancel" data-id="' + b.id + '">Cancel</button>';
      return '<div class="booking-item"><span class="bar" style="width:4px;align-self:stretch;border-radius:4px;background:' + esc(b.color || '#22d3ee') + '"></span><div class="when"><strong>' +
        fmt(b.start_utc, { weekday: 'short', day: 'numeric', month: 'short' }) + '</strong><span class="text-sm text-muted">' + fmt(b.start_utc, { hour: '2-digit', minute: '2-digit' }) + ' – ' +
        fmt(b.end_utc, { hour: '2-digit', minute: '2-digit' }) + '</span></div><div class="grow"><strong>' + esc(b.title) + '</strong><div class="text-sm text-muted">' +
        esc(b.attendee_name) + ' · <a href="mailto:' + esc(b.attendee_email) + '">' + esc(b.attendee_email) + '</a>' + (b.notes ? ' · “' + esc(b.notes.slice(0, 120)) + '”' : '') + '</div>' +
        (b.location ? '<div class="text-xs mt-1"><a href="' + (/^https?:/.test(b.location) ? esc(b.location) : '#') + '" target="_blank" rel="noopener">' + esc(b.location) + '</a></div>' : '') +
        (b.cancel_reason ? '<div class="text-xs text-muted">Reason: ' + esc(b.cancel_reason) + '</div>' : '') + '</div>' + App.pill(b.status) +
        '<a class="icon-btn sm" title="Calendar file" href="/meet/booking/' + esc(b.uid) + '.ics"><svg class="icon"><use href="#i-download"/></svg></a>' + actions + '</div>';
    }).join('') : App.empty('No bookings here', S.bookingScope === 'upcoming' ? 'Share your booking link to get your first booking.' : 'Nothing in this list.', 'i-cal');
    $$('#bookingsList [data-act]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var act = b.getAttribute('data-act'), body = {};
        if (act !== 'confirm') {
          var v = await App.form(act === 'reject' ? 'Decline booking' : 'Cancel booking', [{ name: 'reason', label: 'Reason (sent to the attendee)', type: 'textarea', rows: 3 }], act === 'reject' ? 'Decline' : 'Cancel booking');
          if (!v) return; body = v;
        }
        if (await App.run(b, function () { return api('/api/apps/scheduling/bookings/' + b.getAttribute('data-id') + '/' + act, { method: 'POST', body: body }); }, 'Booking updated')) loadBookings();
      });
    });
  }
  $$('#bookingSeg button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.bookingScope = b.getAttribute('data-s');
      $$('#bookingSeg button').forEach(function (x) { x.classList.toggle('active', x === b); });
      loadBookings();
    });
  });

  /* ── availability ──────────────────────────────────── */
  function renderSchedules() {
    var sel = $('#schedSelect');
    sel.innerHTML = S.data.schedules.map(function (s) { return '<option value="' + s.id + '"' + (S.sched && s.id === S.sched.id ? ' selected' : '') + '>' + esc(s.name) + (s.is_default ? ' (default)' : '') + '</option>'; }).join('');
    if (!S.sched) return;
    $('#schedName').value = S.sched.name;
    tzOptions($('#schedTz'), S.sched.timezone);
    $('#schedDefault').checked = !!S.sched.is_default;
    S.weekly = JSON.parse(JSON.stringify(S.sched.weekly || {}));
    S.overrides = JSON.parse(JSON.stringify(S.sched.overrides || {}));
    renderWeek(); renderOverrides();
  }

  function rangeHtml(r, day, idx) {
    return '<div class="range"><input type="time" value="' + esc(r[0]) + '" data-day="' + day + '" data-i="' + idx + '" data-k="0" /><span class="text-muted">–</span>' +
      '<input type="time" value="' + esc(r[1] === '24:00' ? '23:59' : r[1]) + '" data-day="' + day + '" data-i="' + idx + '" data-k="1" />' +
      '<button class="icon-btn sm" data-rm="' + day + ':' + idx + '" title="Remove">✕</button></div>';
  }

  function renderWeek() {
    $('#weekEditor').innerHTML = DAYS.map(function (name, d) {
      var ranges = S.weekly[String(d)] || [];
      return '<div class="week-row"><label class="check-row"><input type="checkbox" data-toggle="' + d + '"' + (ranges.length ? ' checked' : '') + ' /> <strong style="color:var(--text)">' + name + '</strong></label>' +
        '<div class="ranges">' + (ranges.length ? ranges.map(function (r, i) { return rangeHtml(r, d, i); }).join('') + '<button class="btn btn-xs btn-ghost" style="align-self:flex-start" data-add="' + d + '">+ Add hours</button>' : '<span class="text-sm text-muted">Unavailable</span>') + '</div></div>';
    }).join('');
    $$('#weekEditor [data-toggle]').forEach(function (cb) {
      cb.addEventListener('change', function () { var d = cb.getAttribute('data-toggle'); S.weekly[d] = cb.checked ? [['09:00', '17:00']] : []; renderWeek(); });
    });
    $$('#weekEditor [data-add]').forEach(function (b) {
      b.addEventListener('click', function () { var d = b.getAttribute('data-add'); S.weekly[d].push(['18:00', '20:00']); renderWeek(); });
    });
    $$('#weekEditor [data-rm]').forEach(function (b) {
      b.addEventListener('click', function () { var p = b.getAttribute('data-rm').split(':'); S.weekly[p[0]].splice(Number(p[1]), 1); renderWeek(); });
    });
    $$('#weekEditor input[type=time]').forEach(function (inp) {
      inp.addEventListener('change', function () { S.weekly[inp.getAttribute('data-day')][Number(inp.getAttribute('data-i'))][Number(inp.getAttribute('data-k'))] = inp.value; });
    });
  }

  function renderOverrides() {
    var keys = Object.keys(S.overrides).sort();
    $('#overridesList').innerHTML = keys.length ? keys.map(function (k) {
      var r = S.overrides[k];
      return '<div class="list-row" style="padding:10px 0"><div class="grow"><strong>' + App.fmtDate(k + 'T12:00:00') + '</strong><small>' +
        (r.length ? r.map(function (x) { return x[0] + '–' + x[1]; }).join(', ') : 'Unavailable all day') + '</small></div><button class="icon-btn sm" data-rmo="' + k + '">✕</button></div>';
    }).join('') : '<p class="text-sm text-muted">No overrides.</p>';
    $$('#overridesList [data-rmo]').forEach(function (b) { b.addEventListener('click', function () { delete S.overrides[b.getAttribute('data-rmo')]; renderOverrides(); }); });
  }

  $('#addOverrideBtn').addEventListener('click', async function () {
    var v = await App.form('Date override', [
      { name: 'date', label: 'Date', type: 'date', required: true, value: new Date().toISOString().slice(0, 10) },
      { name: 'off', label: 'Unavailable all day', type: 'checkbox', value: true },
      { name: 'start', label: 'Or available from', type: 'time', value: '10:00', half: true },
      { name: 'end', label: 'until', type: 'time', value: '14:00', half: true }
    ], 'Add');
    if (!v || !v.date) return;
    S.overrides[v.date] = v.off ? [] : [[v.start, v.end]];
    renderOverrides();
    App.toast('Override added — click “Save availability” to apply.');
  });

  $('#schedSelect').addEventListener('change', function (ev) {
    S.sched = S.data.schedules.find(function (s) { return String(s.id) === ev.target.value; });
    renderSchedules();
  });
  $('#saveSchedBtn').addEventListener('click', function (ev) {
    App.run(ev.currentTarget, function () {
      return api('/api/apps/scheduling/schedules/' + S.sched.id, { method: 'PUT', body: {
        name: $('#schedName').value, timezone: $('#schedTz').value, weekly: S.weekly, overrides: S.overrides, is_default: $('#schedDefault').checked } });
    }, 'Availability saved').then(function (r) { if (r) load(); });
  });
  $('#newSchedBtn').addEventListener('click', async function () {
    var v = await App.form('New schedule', [{ name: 'name', label: 'Name', required: true, placeholder: 'Evenings' }]);
    if (!v) return;
    var r = await App.run(null, function () {
      return api('/api/apps/scheduling/schedules', { method: 'POST', body: { name: v.name, timezone: S.data.profile.timezone, weekly: { 0: [['09:00', '17:00']], 1: [['09:00', '17:00']], 2: [['09:00', '17:00']], 3: [['09:00', '17:00']], 4: [['09:00', '17:00']] } } });
    }, 'Schedule created');
    if (r) { S.sched = { id: r.id }; load(); }
  });
  $('#delSchedBtn').addEventListener('click', async function () {
    if (!(await App.confirm('Delete schedule “' + S.sched.name + '”?', 'Delete'))) return;
    if (await App.run(null, function () { return api('/api/apps/scheduling/schedules/' + S.sched.id, { method: 'DELETE' }); }, 'Deleted')) { S.sched = null; load(); }
  });

  /* ── profile ───────────────────────────────────────── */
  function renderProfile() {
    var p = S.data.profile;
    $('#pfBase').textContent = S.data.base_url.replace(/^https?:\/\//, '') + '/meet/';
    $('#pfSlug').value = p.slug; $('#pfName').value = p.display_name || ''; $('#pfBio').value = p.bio || '';
    $('#pfColor').value = p.brand_color || '#22d3ee';
    tzOptions($('#pfTz'), p.timezone);
  }
  $('#profileForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    App.run($('#pfSave'), function () {
      return api('/api/apps/scheduling/profile', { method: 'PUT', body: { slug: $('#pfSlug').value, display_name: $('#pfName').value, bio: $('#pfBio').value, timezone: $('#pfTz').value, brand_color: $('#pfColor').value } });
    }, 'Profile saved').then(function (r) { if (r) load(); });
  });

  App.tabs('[data-tabs="sched"]', function (name) { if (name === 'bookings') loadBookings(); });
  load().then(function () {
    if (location.hash === '#bookings') { App.$('[data-tab="bookings"]').click(); }
    var p = S.data.profile;
    var guess = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (p.timezone === 'UTC' && guess && guess !== 'UTC' && !localStorage.getItem('sched_tz_prompted')) {
      localStorage.setItem('sched_tz_prompted', '1');
      App.confirm('Your browser timezone is ' + guess + '. Use it for your profile and default schedule?', 'Use ' + guess, false).then(async function (yes) {
        if (!yes) return;
        await api('/api/apps/scheduling/profile', { method: 'PUT', body: { slug: p.slug, display_name: p.display_name, bio: p.bio, timezone: guess, brand_color: p.brand_color } });
        var d = S.data.schedules.find(function (s) { return s.is_default; }) || S.data.schedules[0];
        if (d) await api('/api/apps/scheduling/schedules/' + d.id, { method: 'PUT', body: { name: d.name, timezone: guess, weekly: d.weekly, overrides: d.overrides } });
        App.toast('Timezone set to ' + guess); load();
      });
    }
  }).catch(function (err) { App.toast(App.describe(err), true); });
})();
