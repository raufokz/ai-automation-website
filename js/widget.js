/* ============================================================
   Embeds a public AI assistant on any page.
   Usage:
     <script src="https://your-host/widget.js"
             data-agent="PUBLIC_AGENT_ID" async></script>
   Optional: data-position="left|right", data-api="https://your-host"
   No credentials live in this file. Answers come from /api/chat,
   which enforces domain allow-lists, rate limits and credits.
   ============================================================ */
(function () {
  'use strict';
  if (window.__aiaWidgetLoaded) return;
  window.__aiaWidgetLoaded = true;

  var script = document.currentScript || (function () {
    var all = document.getElementsByTagName('script');
    return all[all.length - 1];
  })();
  var agentId = script && (script.getAttribute('data-agent') || script.getAttribute('data-id'));
  if (!agentId) {
    console.warn('[AI widget] Missing data-agent attribute on the script tag.');
    return;
  }
  var base = (script.getAttribute('data-api') || '').replace(/\/+$/, '');
  var position = script.getAttribute('data-position') === 'left' ? 'left' : 'right';
  var storeKey = 'aia-widget-' + agentId;

  function loadState() {
    try { return JSON.parse(sessionStorage.getItem(storeKey) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function saveState(value) {
    try { sessionStorage.setItem(storeKey, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }
  var saved = loadState();
  var history = Array.isArray(saved.history) ? saved.history.slice(-16) : [];
  var conversationId = saved.conversation_id || null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function injectStyles() {
    if (document.getElementById('aia-widget-style')) return;
    var style = document.createElement('style');
    style.id = 'aia-widget-style';
    style.textContent = [
      '#aia-widget,#aia-widget *{box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}',
      '#aia-widget{position:fixed;bottom:22px;z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end;gap:12px;max-width:calc(100vw - 24px)}',
      '#aia-widget[data-pos="left"]{left:22px;align-items:flex-start}',
      '#aia-widget[data-pos="right"]{right:22px}',
      '#aia-launcher{display:inline-flex;align-items:center;gap:9px;padding:13px 18px;border:0;border-radius:999px;cursor:pointer;color:#041018;font-weight:650;font-size:14px;line-height:1;box-shadow:0 18px 44px -14px rgba(0,0,0,.65);transition:transform .22s cubic-bezier(.2,.8,.2,1),box-shadow .22s}',
      '#aia-launcher:hover{transform:translateY(-2px);box-shadow:0 22px 50px -14px rgba(0,0,0,.75)}',
      '#aia-launcher svg{width:19px;height:19px;flex:none}',
      '#aia-panel{width:376px;max-width:calc(100vw - 24px);height:540px;max-height:calc(100vh - 120px);display:none;flex-direction:column;border-radius:18px;overflow:hidden;border:1px solid rgba(148,163,184,.28);background:#0a1020;color:#e6edf7;box-shadow:0 30px 80px -24px rgba(0,0,0,.85)}',
      '#aia-panel.open{display:flex}',
      '#aia-head{display:flex;align-items:center;gap:11px;padding:14px 16px;border-bottom:1px solid rgba(148,163,184,.18)}',
      '#aia-head .aia-dot{width:9px;height:9px;border-radius:50%;flex:none;box-shadow:0 0 0 4px rgba(52,211,153,.12)}',
      '#aia-head .aia-title{font-weight:650;font-size:14px;line-height:1.2}',
      '#aia-head .aia-sub{font-size:11px;color:#94a3b8;margin-top:2px}',
      '#aia-close{margin-left:auto;width:32px;height:32px;border-radius:9px;border:1px solid rgba(148,163,184,.22);background:transparent;color:#94a3b8;cursor:pointer;font-size:16px;line-height:1}',
      '#aia-close:hover{color:#e6edf7;border-color:rgba(148,163,184,.45)}',
      '#aia-log{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;scrollbar-width:thin}',
      '#aia-log .aia-msg{max-width:86%;padding:10px 13px;border-radius:14px;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}',
      '#aia-log .aia-msg.user{align-self:flex-end;background:rgba(34,211,238,.16);border:1px solid rgba(34,211,238,.3)}',
      '#aia-log .aia-msg.bot{align-self:flex-start;background:rgba(148,163,184,.1);border:1px solid rgba(148,163,184,.18)}',
      '#aia-log .aia-msg.note{align-self:stretch;max-width:100%;font-size:12px;color:#fca5a5;background:rgba(248,113,113,.08);border:1px solid rgba(248,113,113,.25)}',
      '#aia-log .aia-msg small{display:block;margin-top:6px;color:#94a3b8;font-size:10.5px}',
      '#aia-log .aia-intro{font-size:12px;color:#94a3b8;line-height:1.5}',
      '#aia-typing{align-self:flex-start;display:none;gap:4px;padding:11px 14px;border-radius:14px;background:rgba(148,163,184,.1);border:1px solid rgba(148,163,184,.18)}',
      '#aia-typing.on{display:inline-flex}',
      '#aia-typing i{width:6px;height:6px;border-radius:50%;background:#94a3b8;animation:aia-bounce 1s infinite}',
      '#aia-typing i:nth-child(2){animation-delay:.15s}#aia-typing i:nth-child(3){animation-delay:.3s}',
      '@keyframes aia-bounce{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}',
      '#aia-form{display:flex;gap:8px;padding:12px;border-top:1px solid rgba(148,163,184,.18)}',
      '#aia-input{flex:1;min-width:0;padding:11px 13px;border-radius:11px;border:1px solid rgba(148,163,184,.25);background:rgba(4,8,20,.55);color:#e6edf7;font-size:13px;outline:none}',
      '#aia-input:focus{border-color:rgba(34,211,238,.55);box-shadow:0 0 0 3px rgba(34,211,238,.12)}',
      '#aia-send{width:42px;height:42px;flex:none;border:0;border-radius:11px;cursor:pointer;display:grid;place-items:center;color:#041018}',
      '#aia-send:disabled{opacity:.45;cursor:not-allowed}',
      '#aia-send svg{width:17px;height:17px}',
      '#aia-foot{padding:0 14px 12px;display:flex;justify-content:space-between;gap:10px;font-size:10.5px;color:#64748b}',
      '#aia-foot a{color:#7dd3fc;text-decoration:none}',
      '#aia-reset{border:0;background:transparent;color:#64748b;cursor:pointer;font-size:10.5px;padding:0;text-decoration:underline}',
      '#aia-reset:hover{color:#94a3b8}',
      '@media(max-width:480px){#aia-widget{bottom:14px}#aia-panel{height:min(70vh,520px)}#aia-widget[data-pos="left"]{left:12px}#aia-widget[data-pos="right"]{right:12px}}',
      '@media(prefers-reduced-motion:reduce){#aia-launcher,#aia-launcher:hover{transition:none;transform:none}#aia-typing i{animation:none}}'
    ].join('');
    document.head.appendChild(style);
  }

  function iconChat() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z');
    svg.appendChild(path);
    return svg;
  }
  function iconSend() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z');
    svg.appendChild(path);
    return svg;
  }

  function build(config) {
    injectStyles();
    var root = el('div');
    root.id = 'aia-widget';
    root.setAttribute('data-pos', position);

    var panel = el('div');
    panel.id = 'aia-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', config.name + ' assistant');

    var head = el('div');
    head.id = 'aia-head';
    var dot = el('span', 'aia-dot');
    dot.style.background = config.color || '#34d399';
    var titles = el('div');
    titles.appendChild(el('div', 'aia-title', config.name || 'Assistant'));
    titles.appendChild(el('div', 'aia-sub', 'AI assistant · replies may be imperfect'));
    var close = el('button', null, '✕');
    close.id = 'aia-close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close chat');
    head.appendChild(dot);
    head.appendChild(titles);
    head.appendChild(close);

    var log = el('div');
    log.id = 'aia-log';
    log.setAttribute('aria-live', 'polite');

    var typing = el('div');
    typing.id = 'aia-typing';
    typing.appendChild(el('i'));
    typing.appendChild(el('i'));
    typing.appendChild(el('i'));
    log.appendChild(typing);

    var form = el('form');
    form.id = 'aia-form';
    var input = el('input');
    input.id = 'aia-input';
    input.type = 'text';
    input.maxLength = 2000;
    input.autocomplete = 'off';
    input.placeholder = 'Ask a question…';
    input.setAttribute('aria-label', 'Message');
    var send = el('button');
    send.id = 'aia-send';
    send.type = 'submit';
    send.setAttribute('aria-label', 'Send message');
    send.style.background = config.color || '#22d3ee';
    send.appendChild(iconSend());
    form.appendChild(input);
    form.appendChild(send);

    var foot = el('div');
    foot.id = 'aia-foot';
    var reset = el('button', null, 'New chat');
    reset.id = 'aia-reset';
    reset.type = 'button';
    var powered = el('span');
    powered.innerHTML = 'AI can make mistakes · <a href="/contact" target="_blank" rel="noopener">Contact a human</a>';
    foot.appendChild(reset);
    foot.appendChild(powered);

    panel.appendChild(head);
    panel.appendChild(log);
    panel.appendChild(form);
    panel.appendChild(foot);

    var launcher = el('button');
    launcher.id = 'aia-launcher';
    launcher.type = 'button';
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-controls', 'aia-panel');
    launcher.style.background = config.color || '#22d3ee';
    launcher.appendChild(iconChat());
    launcher.appendChild(el('span', null, 'Chat with us'));

    root.appendChild(panel);
    root.appendChild(launcher);
    document.body.appendChild(root);

    function addMessage(role, text, meta) {
      var node = el('div', 'aia-msg ' + role, text);
      if (meta) node.appendChild(el('small', null, meta));
      log.insertBefore(node, typing);
      log.scrollTop = log.scrollHeight;
      return node;
    }
    function clearMessages() {
      Array.prototype.slice.call(log.querySelectorAll('.aia-msg')).forEach(function (n) { n.remove(); });
    }
    function welcome() {
      clearMessages();
      if (!history.length) addMessage('bot', config.greeting || 'Hi! How can I help?');
      else history.forEach(function (turn) {
        addMessage(turn.role === 'user' ? 'user' : 'bot', turn.content);
      });
    }
    function open() {
      panel.classList.add('open');
      launcher.setAttribute('aria-expanded', 'true');
      launcher.style.display = 'none';
      welcome();
      setTimeout(function () { input.focus(); }, 60);
    }
    function close() {
      panel.classList.remove('open');
      launcher.setAttribute('aria-expanded', 'false');
      launcher.style.display = '';
      launcher.focus();
    }

    launcher.addEventListener('click', open);
    close.addEventListener('click', close);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && panel.classList.contains('open')) close();
    });
    reset.addEventListener('click', function () {
      history = [];
      conversationId = null;
      saveState({ history: [], conversation_id: null });
      welcome();
      input.focus();
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var message = input.value.trim();
      if (!message) return;
      input.value = '';
      send.disabled = true;
      addMessage('user', message);
      history.push({ role: 'user', content: message });
      typing.classList.add('on');
      log.scrollTop = log.scrollHeight;
      try {
        var res = await fetch(base + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agent_id: agentId,
            message: message,
            history: history.slice(-8),
            conversation_id: conversationId,
          }),
        });
        var data = {};
        try { data = await res.json(); } catch (e) { data = {}; }
        typing.classList.remove('on');
        if (!res.ok) {
          var friendly;
          if (data.code === 'setup_required') {
            friendly = 'This assistant is not fully configured yet, so it cannot answer. ' +
              'Please use the contact page and a human will help.';
          } else if (res.status === 402) {
            friendly = 'This assistant has reached its usage limit. Please contact us directly.';
          } else if (res.status === 429) {
            friendly = data.error || 'Too many messages. Please wait a moment and try again.';
          } else if (res.status === 403) {
            friendly = 'This assistant is not enabled on this website.';
          } else {
            friendly = data.error || 'The assistant is unavailable right now. Please try again later.';
          }
          addMessage('note', friendly);
          history.pop();
          saveState({ history: history, conversation_id: conversationId });
          return;
        }
        conversationId = data.conversation_id || conversationId;
        var sources = (data.sources || []).length
          ? 'Based on ' + data.sources.length + ' matching knowledge passage(s)'
          : '';
        addMessage('bot', data.reply || 'I do not have an answer for that.', sources || null);
        history.push({ role: 'assistant', content: data.reply || '' });
        saveState({ history: history.slice(-16), conversation_id: conversationId });
      } catch (err) {
        typing.classList.remove('on');
        addMessage('note', 'Network error. Please check your connection and try again.');
        history.pop();
      } finally {
        send.disabled = false;
        input.focus();
      }
    });

    welcome();
  }

  fetch(base + '/api/widget/config/' + encodeURIComponent(agentId), {
    credentials: 'omit',
    headers: { Accept: 'application/json' },
  }).then(function (res) {
    if (!res.ok) throw new Error('config ' + res.status);
    return res.json();
  }).then(function (config) {
    if (!config || !config.id) throw new Error('invalid config');
    build(config);
  }).catch(function (err) {
    console.warn('[AI widget] Assistant unavailable:', err.message);
  });
})();
