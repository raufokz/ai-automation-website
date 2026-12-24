/* Embeddable live-chat widget for the workspace Inbox.
   <script src="https://YOUR-HOST/inbox-widget.js" data-inbox="CHANNEL_TOKEN" async></script>
   Runs in a shadow root so the host page's CSS cannot break it. */
(function () {
  'use strict';
  var script = document.currentScript || (function () {
    var list = document.querySelectorAll('script[data-inbox]');
    return list[list.length - 1];
  })();
  if (!script) return;
  var token = script.getAttribute('data-inbox');
  if (!token || window['__aasInbox_' + token]) return;
  window['__aasInbox_' + token] = true;
  var base = new URL(script.src, location.href).origin;
  var api = base + '/api/inbox-public/' + encodeURIComponent(token);
  var storeKey = 'aas_inbox_vt_' + token;
  var vt = '';
  try { vt = localStorage.getItem(storeKey) || ''; } catch (e) {}
  var cfg = null, open = false, lastId = 0, unread = 0, timer = null, contact = {};

  function req(path, method, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (vt) headers['X-Visitor-Token'] = vt;
    return fetch(api + path, { method: method || 'GET', headers: headers, body: body ? JSON.stringify(body) : undefined, credentials: 'omit' })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) { var e = new Error(d.error || 'Error'); e.data = d; e.status = r.status; throw e; } return d; }); });
  }

  var host = document.createElement('div');
  host.setAttribute('data-aas-inbox', '');
  host.style.cssText = 'position:fixed;z-index:2147483000;right:20px;bottom:20px;';
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function build() {
    var color = /^#[0-9a-f]{6}$/i.test(cfg.color) ? cfg.color : '#22d3ee';
    root.innerHTML =
      '<style>' +
      ':host{all:initial}*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}' +
      '.btn{width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;background:' + color + ';color:#04121a;box-shadow:0 12px 30px -8px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;position:relative;transition:transform .2s}' +
      '.btn:hover{transform:scale(1.06)}.btn svg{width:26px;height:26px}' +
      '.badge{position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;border-radius:10px;background:#ef4444;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;justify-content:center;padding:0 5px}' +
      '.panel{position:absolute;right:0;bottom:72px;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 110px);background:#0b1226;color:#eaf0ff;border:1px solid rgba(126,156,226,.25);border-radius:18px;box-shadow:0 30px 70px -20px rgba(0,0,0,.7);display:none;flex-direction:column;overflow:hidden}' +
      '.panel.open{display:flex}' +
      '.head{padding:18px;background:' + color + ';color:#04121a}.head b{display:block;font-size:16px}.head span{font-size:13px;opacity:.85}' +
      '.msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#070c1d}' +
      '.m{max-width:80%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}' +
      '.m.me{align-self:flex-end;background:' + color + ';color:#04121a;border-bottom-right-radius:4px}' +
      '.m.them{align-self:flex-start;background:rgba(148,163,184,.14);border-bottom-left-radius:4px}' +
      '.m small{display:block;font-size:10.5px;opacity:.65;margin-top:3px}' +
      '.note{font-size:12px;color:#94a3c4;text-align:center;padding:4px}' +
      '.foot{border-top:1px solid rgba(126,156,226,.18);padding:10px;display:flex;gap:8px;background:#0b1226}' +
      'textarea,input{flex:1;resize:none;height:42px;border-radius:12px;border:1px solid rgba(126,156,226,.3);background:#050814;color:#eaf0ff;padding:10px 12px;font-size:14px;outline:none}' +
      'textarea:focus,input:focus{border-color:' + color + '}' +
      '.send{border:0;border-radius:12px;background:' + color + ';color:#04121a;font-weight:700;padding:0 14px;cursor:pointer}' +
      '.idf{padding:12px;border-top:1px solid rgba(126,156,226,.18);display:flex;flex-direction:column;gap:8px;background:#0b1226}.idf input{height:38px}.idf p{margin:0;font-size:12.5px;color:#94a3c4}' +
      '.err{color:#fca5a5;font-size:12px;padding:0 12px 8px}.brand{font-size:10.5px;text-align:center;color:#6b7a9c;padding:4px 0 8px;background:#0b1226}' +
      '</style>' +
      '<div class="panel" part="panel"><div class="head"><b>' + esc(cfg.name) + '</b><span>' + esc(cfg.away_message || '') + '</span></div>' +
      '<div class="msgs"></div><div class="idf" hidden><p>Leave your details so we can follow up:</p><input class="nm" placeholder="Your name" maxlength="120"/><input class="em" type="email" placeholder="you@example.com" maxlength="160"/><button class="send save" style="height:36px">Continue</button></div>' +
      '<div class="err" hidden></div><div class="foot"><textarea placeholder="Type your message…" maxlength="4000"></textarea><button class="send go">Send</button></div><div class="brand">Live chat · ' + esc(cfg.org || '') + '</div></div>' +
      '<button class="btn" aria-label="Open chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 016.5 3h11A2.5 2.5 0 0120 5.5v7a2.5 2.5 0 01-2.5 2.5H9l-5 4V5.5z"/></svg><span class="badge"></span></button>';
    var q = function (s) { return root.querySelector(s); };
    q('.btn').addEventListener('click', toggle);
    q('.go').addEventListener('click', send);
    q('textarea').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    q('.save').addEventListener('click', identify);
    if (cfg.greeting) addMsg({ id: 0, sender_type: 'agent', body: cfg.greeting, agent_name: cfg.name }, true);
  }

  function q(s) { return root.querySelector(s); }

  function addMsg(m, greeting) {
    var box = q('.msgs');
    var div = document.createElement('div');
    var mine = m.sender_type === 'contact';
    div.className = 'm ' + (mine ? 'me' : 'them');
    var when = m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    div.innerHTML = esc(m.body) + (greeting ? '' : '<small>' + (mine ? '' : esc(m.agent_name || 'Team') + ' · ') + when + '</small>');
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function showErr(text) { var e = q('.err'); e.textContent = text || ''; e.hidden = !text; }

  function ensureSession() {
    return req('/session', 'POST', {}).then(function (d) {
      vt = d.visitor_token; contact = d;
      try { localStorage.setItem(storeKey, vt); } catch (e) {}
      return d;
    });
  }

  function poll() {
    if (!vt) return;
    req('/messages?after=' + lastId + (open ? '&read=1' : ''), 'GET').then(function (d) {
      (d.messages || []).forEach(function (m) {
        lastId = Math.max(lastId, m.id);
        addMsg(m);
        if (!open && m.sender_type !== 'contact') unread++;
      });
      var b = q('.badge');
      b.textContent = unread; b.style.display = unread && !open ? 'flex' : 'none';
    }).catch(function (e) { if (e.status === 401) { vt = ''; try { localStorage.removeItem(storeKey); } catch (x) {} } });
  }

  function schedule() {
    clearInterval(timer);
    timer = setInterval(poll, open ? 4000 : 15000);
  }

  function toggle() {
    open = !open;
    q('.panel').classList.toggle('open', open);
    if (open) {
      unread = 0; q('.badge').style.display = 'none';
      var start = vt ? Promise.resolve() : ensureSession();
      start.then(function () {
        poll();
        if (cfg.require_email && !contact.email) q('.idf').hidden = false;
        q('textarea').focus();
      }).catch(function (e) { showErr(e.message); });
    }
    schedule();
  }

  function identify() {
    var name = q('.nm').value.trim(), email = q('.em').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { showErr('Please enter a valid email.'); return; }
    req('/contact', 'PUT', { name: name, email: email }).then(function () {
      contact.email = email; q('.idf').hidden = true; showErr('');
    }).catch(function (e) { showErr(e.message); });
  }

  function send() {
    var ta = q('textarea');
    var text = ta.value.trim();
    if (!text) return;
    var go = function () {
      return req('/messages', 'POST', { body: text }).then(function () { ta.value = ''; showErr(''); poll(); });
    };
    (vt ? go() : ensureSession().then(go)).catch(function (e) {
      if (e.data && e.data.code === 'email_required') q('.idf').hidden = false;
      showErr(e.message);
    });
  }

  fetch(api + '/config', { credentials: 'omit' }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error); return d; }); })
    .then(function (d) {
      cfg = d;
      (document.body || document.documentElement).appendChild(host);
      build();
      if (vt) { req('/session', 'POST', {}).then(function (s) { contact = s; }).catch(function () {}); poll(); }
      schedule();
    }).catch(function (e) { if (window.console) console.warn('[inbox widget]', e.message); });
})();
