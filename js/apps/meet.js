/* Public booking page: month calendar, slots in the visitor's timezone, booking form. */
(function () {
  'use strict';
  var root = document.getElementById('meetRoot');
  if (!root) return;
  var slug = root.dataset.slug, event = root.dataset.event, reschedule = root.dataset.reschedule || '';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  var now = new Date();
  var view = { y: now.getFullYear(), m: now.getMonth() };
  var byDay = {}, selectedDay = null, selectedSlot = null, loading = false;
  var ZONES;
  try { ZONES = Intl.supportedValuesOf('timeZone'); } catch (e) { ZONES = [tz, 'UTC']; }
  if (ZONES.indexOf(tz) === -1) ZONES.unshift(tz);

  var tzSel = document.getElementById('tzSelect');
  tzSel.innerHTML = ZONES.map(function (z) { return '<option' + (z === tz ? ' selected' : '') + '>' + esc(z) + '</option>'; }).join('');
  tzSel.addEventListener('change', function () { tz = tzSel.value; group(); renderCal(); renderSlots(); });

  var dayKey = function (d) {
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    var get = function (t) { return p.find(function (x) { return x.type === t; }).value; };
    return get('year') + '-' + get('month') + '-' + get('day');
  };
  var raw = [];
  function group() {
    byDay = {};
    raw.forEach(function (iso) { var d = new Date(iso); var k = dayKey(d); (byDay[k] = byDay[k] || []).push(d); });
  }

  async function load() {
    loading = true; renderCal();
    var start = new Date(Date.UTC(view.y, view.m, 1) - 86400000 * 2);
    var end = new Date(Date.UTC(view.y, view.m + 1, 1) + 86400000 * 2);
    if (start < now) start = now;
    var q = new URLSearchParams({ start: start.toISOString(), end: end.toISOString() });
    if (reschedule) q.set('reschedule', reschedule);
    try {
      var r = await fetch('/api/meet/' + encodeURIComponent(slug) + '/' + encodeURIComponent(event) + '/slots?' + q);
      var d = await r.json();
      raw = d.slots || [];
      document.getElementById('calNote').textContent = raw.length ? '' : 'No free times this month — try the next one.';
    } catch (e) { raw = []; document.getElementById('calNote').textContent = 'Could not load availability.'; }
    loading = false; group(); renderCal();
  }

  function renderCal() {
    var first = new Date(view.y, view.m, 1);
    document.getElementById('monthLabel').textContent = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    var lead = (first.getDay() + 6) % 7;
    var days = new Date(view.y, view.m + 1, 0).getDate();
    var todayKey = dayKey(new Date());
    var html = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (d) { return '<div class="dow">' + d + '</div>'; }).join('');
    for (var i = 0; i < lead; i++) html += '<div></div>';
    for (var dnum = 1; dnum <= days; dnum++) {
      var key = view.y + '-' + String(view.m + 1).padStart(2, '0') + '-' + String(dnum).padStart(2, '0');
      var avail = !!byDay[key];
      html += '<button class="cal-day' + (avail ? ' avail' : '') + (key === selectedDay ? ' sel' : '') + (key === todayKey ? ' today' : '') +
        '" data-day="' + key + '"' + (avail ? '' : ' disabled') + '>' + dnum + '</button>';
    }
    var grid = document.getElementById('calGrid');
    grid.innerHTML = html;
    grid.style.opacity = loading ? '.5' : '1';
    grid.querySelectorAll('.cal-day.avail').forEach(function (b) {
      b.addEventListener('click', function () { selectedDay = b.dataset.day; renderCal(); renderSlots(); });
    });
    var prev = document.getElementById('prevMonth');
    prev.disabled = view.y === now.getFullYear() && view.m === now.getMonth();
  }

  function renderSlots() {
    var pane = document.getElementById('slotPane');
    if (!selectedDay || !byDay[selectedDay]) { pane.innerHTML = '<p class="text-sm text-muted">Pick a highlighted day to see available times.</p>'; return; }
    var label = byDay[selectedDay][0].toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
    pane.innerHTML = '<strong style="display:block;margin-bottom:12px">' + esc(label) + '</strong>' + byDay[selectedDay].map(function (d) {
      return '<button class="slot-btn" data-iso="' + d.toISOString() + '">' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: tz }) + '</button>';
    }).join('');
    pane.querySelectorAll('.slot-btn').forEach(function (b) {
      b.addEventListener('click', function () { selectedSlot = new Date(b.dataset.iso); showForm(); });
    });
  }

  function showForm() {
    var cal = document.getElementById('calPane'), slots = document.getElementById('slotPane');
    slots.hidden = true;
    var end = new Date(selectedSlot.getTime() + Number(root.dataset.duration) * 60000);
    var when = selectedSlot.toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: tz }) +
      ' – ' + end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: tz });
    cal.innerHTML = '<button class="btn btn-ghost btn-sm mb-3" id="backBtn">← Back</button><h3 style="margin:0 0 4px">Confirm your details</h3><p class="text-sm text-muted">' + esc(when) + ' · ' + esc(tz) + '</p>' +
      '<form id="bookForm" novalidate><div class="field"><label for="bkName">Your name</label><input id="bkName" required maxlength="120" autocomplete="name" /></div>' +
      '<div class="field"><label for="bkEmail">Email</label><input id="bkEmail" type="email" required maxlength="160" autocomplete="email" /></div>' +
      '<div class="field"><label for="bkNotes">Anything to share before the meeting?</label><textarea id="bkNotes" maxlength="2000" class="sm"></textarea></div>' +
      '<div class="form-status" id="bkStatus"></div><button class="btn btn-primary btn-block" type="submit" id="bkSubmit">' + (reschedule ? 'Confirm new time' : 'Confirm booking') + '</button></form>';
    document.getElementById('backBtn').addEventListener('click', function () { location.reload(); });
    document.getElementById('bookForm').addEventListener('submit', submit);
    document.getElementById('meetCard').classList.remove('two');
  }

  async function submit(ev) {
    ev.preventDefault();
    var st = document.getElementById('bkStatus'), btn = document.getElementById('bkSubmit');
    var name = document.getElementById('bkName').value.trim(), email = document.getElementById('bkEmail').value.trim();
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { st.className = 'form-status show err'; st.textContent = 'Please enter your name and a valid email.'; return; }
    btn.disabled = true; btn.classList.add('is-loading');
    try {
      var r = await fetch('/api/meet/' + encodeURIComponent(slug) + '/' + encodeURIComponent(event) + '/book', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start: selectedSlot.toISOString(), name: name, email: email, notes: document.getElementById('bkNotes').value, timezone: tz, reschedule_uid: reschedule }) });
      var d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Booking failed');
      location.href = d.manage_url;
    } catch (e) {
      st.className = 'form-status show err'; st.textContent = e.message;
      btn.disabled = false; btn.classList.remove('is-loading');
    }
  }

  document.getElementById('prevMonth').addEventListener('click', function () { view.m--; if (view.m < 0) { view.m = 11; view.y--; } selectedDay = null; renderSlots(); load(); });
  document.getElementById('nextMonth').addEventListener('click', function () { view.m++; if (view.m > 11) { view.m = 0; view.y++; } selectedDay = null; renderSlots(); load(); });
  load().then(function () {
    var keys = Object.keys(byDay).sort();
    if (keys.length) { selectedDay = keys[0]; renderCal(); renderSlots(); }
  });
})();
