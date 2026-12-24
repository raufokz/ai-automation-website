/* ============================================================
   Workspace apps — shared client helpers (window.App)
   Vanilla JS. Every call goes to the real API and reports the
   real result: setup_required, 402 credits and errors surface.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function toast(message, isError) {
    var el = document.getElementById('toast');
    if (!el) { if (window.siteToast) window.siteToast(message); return; }
    el.textContent = message;
    el.classList.toggle('is-err', !!isError);
    el.setAttribute('role', isError ? 'alert' : 'status');
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, isError ? 6500 : 3800);
  }

  function describe(err) {
    if (!err) return 'Something went wrong.';
    var d = err.data || {};
    if (d.code === 'setup_required') {
      return (d.error || 'Setup required.') + (d.missing && d.missing.length ? ' Missing: ' + d.missing.join(', ') : '');
    }
    if (err.status === 402) return d.error || 'AI credits exhausted. Top up in Billing & credits.';
    if (err.status === 401) {
      location.href = '/login?next=' + encodeURIComponent(location.pathname + location.hash);
      return 'Session expired — redirecting to sign in…';
    }
    if (err.status === 413) return 'That file is too large.';
    return err.message || 'Something went wrong.';
  }

  async function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) {
      if (opts.body instanceof FormData || opts.body instanceof Blob || opts.body instanceof ArrayBuffer) {
        init.body = opts.body;
      } else {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.body);
      }
    }
    var res = await fetch(path, init);
    var data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      var err = new Error(data.error || data.message || ('Request failed (' + res.status + ')'));
      err.status = res.status; err.data = data;
      throw err;
    }
    return data;
  }

  /* Run an API call with button busy state and toast on error. */
  async function run(button, fn, okMessage) {
    busy(button, true);
    try {
      var out = await fn();
      if (okMessage) toast(okMessage);
      return out;
    } catch (err) {
      toast(describe(err), true);
      return null;
    } finally {
      busy(button, false);
    }
  }

  function busy(button, on) {
    if (!button) return;
    button.disabled = !!on;
    button.classList.toggle('is-loading', !!on);
  }

  function fmtDate(v, withTime) {
    if (!v) return '—';
    var d = new Date(v);
    if (isNaN(d)) return String(v);
    var o = { month: 'short', day: 'numeric', year: 'numeric' };
    if (withTime) { o.hour = '2-digit'; o.minute = '2-digit'; }
    return d.toLocaleString(undefined, o);
  }
  function fmtTime(v) {
    var d = new Date(v);
    return isNaN(d) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  function ago(v) {
    if (!v) return '';
    var s = (Date.now() - new Date(v).getTime()) / 1000;
    if (isNaN(s)) return '';
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 604800) return Math.round(s / 86400) + 'd ago';
    return fmtDate(v);
  }
  function duration(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function bytes(n) {
    n = Number(n || 0);
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function pill(status, label) {
    var s = String(status || 'unknown').toLowerCase().replace(/\s+/g, '_');
    return '<span class="status-pill ' + esc(s) + '">' + esc(label || String(status || '').replace(/_/g, ' ')) + '</span>';
  }
  function initials(name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
  }
  function avatar(name, color) {
    return '<span class="avatar" style="' + (color ? 'background:' + esc(color) : '') + '">' + esc(initials(name)) + '</span>';
  }
  function empty(title, body, icon) {
    return '<div class="empty-state"><div class="card-icon"><svg class="icon"><use href="#' + (icon || 'i-layers') +
      '"/></svg></div><h3>' + esc(title) + '</h3><p>' + esc(body || '') + '</p></div>';
  }
  function setupNote(text, link) {
    return '<div class="notice-strip"><svg class="icon"><use href="#i-shield"/></svg><span>' + text +
      (link === false ? '' : ' <a href="/admin#integrations">Admin → Integrations</a>') + '</span></div>';
  }
  function debounce(fn, ms) {
    var t;
    return function () { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms || 300); };
  }
  async function copy(text, message) {
    try {
      await navigator.clipboard.writeText(text);
      toast(message || 'Copied to clipboard');
    } catch (e) {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(message || 'Copied to clipboard'); } catch (e2) { toast('Copy failed — select and copy manually.', true); }
      ta.remove();
    }
  }
  function download(url) {
    var a = document.createElement('a');
    a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove();
  }

  /* ── Dialogs ─────────────────────────────────────────── */
  var dialog, dialogResolve;
  function closeDialog(value) {
    if (!dialog) return;
    if (dialog.open) dialog.close();
    var r = dialogResolve; dialogResolve = null;
    if (r) r(value);
  }
  function openDialog(title, bodyHtml, buttons, wide) {
    dialog = dialog || $('#appDialog');
    if (!dialog) return Promise.resolve(null);
    if (dialogResolve) closeDialog(null);
    $('#appDialogTitle').textContent = title;
    $('#appDialogBody').innerHTML = bodyHtml;
    dialog.classList.toggle('wide', !!wide);
    var foot = $('#appDialogFoot');
    foot.innerHTML = '';
    (buttons || []).forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = b.submit ? 'submit' : 'button';
      btn.className = 'btn btn-sm ' + (b.cls || (b.submit ? 'btn-primary' : 'btn-ghost'));
      btn.textContent = b.label;
      if (!b.submit) btn.addEventListener('click', function () { closeDialog(b.value === undefined ? null : b.value); });
      foot.appendChild(btn);
    });
    return new Promise(function (resolve) {
      dialogResolve = resolve;
      dialog.showModal();
      var first = $('#appDialogBody input:not([type=hidden]), #appDialogBody textarea, #appDialogBody select');
      if (first) setTimeout(function () { first.focus(); }, 30);
    });
  }

  function fieldHtml(f) {
    var id = 'f_' + f.name;
    var req = f.required ? ' required' : '';
    var ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '';
    var val = f.value == null ? '' : f.value;
    var control;
    if (f.type === 'textarea') {
      control = '<textarea id="' + id + '" name="' + f.name + '" rows="' + (f.rows || 4) + '"' + req + ph + ' maxlength="' + (f.max || 20000) + '">' + esc(val) + '</textarea>';
    } else if (f.type === 'select') {
      control = '<select id="' + id + '" name="' + f.name + '"' + req + '>' + (f.options || []).map(function (o) {
        var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
        return '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(l) + '</option>';
      }).join('') + '</select>';
    } else if (f.type === 'checkbox') {
      return '<label class="check-row mb-3"><input type="checkbox" id="' + id + '" name="' + f.name + '"' + (val ? ' checked' : '') + ' /> <span>' + esc(f.label) + '</span></label>' +
        (f.hint ? '<div class="hint mb-3">' + esc(f.hint) + '</div>' : '');
    } else if (f.type === 'html') {
      return f.html;
    } else {
      control = '<input id="' + id + '" name="' + f.name + '" type="' + (f.type || 'text') + '" value="' + esc(val) + '"' + req + ph +
        (f.min != null ? ' min="' + f.min + '"' : '') + (f.maxv != null ? ' max="' + f.maxv + '"' : '') + (f.step != null ? ' step="' + f.step + '"' : '') +
        (f.accept ? ' accept="' + esc(f.accept) + '"' : '') + ' />';
    }
    return '<div class="field' + (f.half ? ' half' : '') + '"><label for="' + id + '">' + esc(f.label) + '</label>' + control +
      (f.hint ? '<div class="hint">' + esc(f.hint) + '</div>' : '') + '</div>';
  }

  /* form(title, fields, submitLabel) → Promise<values|null> */
  function form(title, fields, submitLabel, wide) {
    var html = '<div class="field-grid">' + fields.map(fieldHtml).join('') + '</div>';
    var promise = openDialog(title, html, [{ label: 'Cancel' }, { label: submitLabel || 'Save', submit: true }], wide);
    var f = $('#appDialogForm');
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var missing = fields.filter(function (fd) {
        var el = f.elements[fd.name];
        return fd.required && el && fd.type !== 'checkbox' && !String(el.value).trim();
      });
      if (missing.length) { toast(missing[0].label + ' is required.', true); return; }
      var out = {};
      fields.forEach(function (fd) {
        var el = f.elements[fd.name];
        if (!el) return;
        if (fd.type === 'checkbox') out[fd.name] = el.checked;
        else if (fd.type === 'file') out[fd.name] = el.files && el.files[0];
        else if (fd.type === 'number') out[fd.name] = el.value === '' ? '' : Number(el.value);
        else out[fd.name] = el.value;
      });
      closeDialog(out);
    };
    return promise;
  }

  function confirm(message, okLabel, danger) {
    return openDialog('Please confirm', '<p style="margin:0">' + esc(message) + '</p>',
      [{ label: 'Cancel', value: false }, { label: okLabel || 'Confirm', value: true, cls: danger === false ? 'btn-primary' : 'btn-danger' }]);
  }
  function show(title, html, wide) {
    return openDialog(title, html, [{ label: 'Close' }], wide);
  }

  document.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-dialog-close]')) closeDialog(null);
  });
  document.addEventListener('DOMContentLoaded', function () {
    var d = $('#appDialog');
    if (d) d.addEventListener('cancel', function () { closeDialog(null); });
  });

  /* ── Tabs: [data-tabs] container with buttons [data-tab] + panels [data-panel] ── */
  function tabs(root, onChange) {
    root = typeof root === 'string' ? $(root) : root;
    if (!root) return { set: function () {} };
    var buttons = $$('[data-tab]', root);
    function set(name, silent) {
      buttons.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === name); });
      $$('[data-panel]').forEach(function (p) {
        if (p.getAttribute('data-group') && p.getAttribute('data-group') !== root.getAttribute('data-tabs')) return;
        p.hidden = p.getAttribute('data-panel') !== name;
      });
      if (!silent && onChange) onChange(name);
    }
    buttons.forEach(function (b) { b.addEventListener('click', function () { set(b.getAttribute('data-tab')); }); });
    return { set: set };
  }

  /* ── Sidebar: workspace + credits ───────────────────── */
  async function loadMe() {
    try {
      var me = await api('/api/apps/me');
      App.me = me;
      var name = $('#appsOrgName'); if (name) name.textContent = me.org.name || 'Workspace';
      var badge = $('#appsOrgBadge'); if (badge) badge.textContent = initials(me.org.name);
      var cr = $('#appsCredits'); if (cr) cr.textContent = (me.org.credits_balance || 0).toLocaleString() + ' credits · ' + (me.org.plan || 'trial');
      document.dispatchEvent(new CustomEvent('app:me', { detail: me }));
      return me;
    } catch (err) {
      if (err.status === 401) location.href = '/login?next=' + encodeURIComponent(location.pathname);
      return null;
    }
  }
  function refreshCredits() {
    api('/api/apps/me').then(function (me) {
      var cr = $('#appsCredits'); if (cr) cr.textContent = (me.org.credits_balance || 0).toLocaleString() + ' credits · ' + (me.org.plan || 'trial');
    }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    var toggle = $('#portalMenuToggle');
    if (toggle) toggle.addEventListener('click', function () {
      var side = $('#portalSide');
      var open = side.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  window.App = {
    $: $, $$: $$, esc: esc, api: api, run: run, busy: busy, toast: toast, describe: describe,
    fmtDate: fmtDate, fmtTime: fmtTime, ago: ago, duration: duration, bytes: bytes, pill: pill,
    initials: initials, avatar: avatar, empty: empty, setupNote: setupNote, debounce: debounce,
    copy: copy, download: download, form: form, confirm: confirm, show: show, dialog: openDialog,
    closeDialog: closeDialog, tabs: tabs, loadMe: loadMe, refreshCredits: refreshCredits, me: null
  };
  App.ready = loadMe();
})();
