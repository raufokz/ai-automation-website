/* Live AI demo widget — talks to POST /api/demo/chat.
   Keyword triggers + LLM/rule fallback are handled server-side; this file only
   renders the conversation and reports real measured latency. */
(function () {
  const fab = document.getElementById('demoFab');
  const panel = document.getElementById('demoPanel');
  const closeBtn = document.getElementById('demoClose');
  const log = document.getElementById('demoLog');
  const form = document.getElementById('demoForm');
  const input = document.getElementById('demoInput');
  const send = document.getElementById('demoSend');
  const latency = document.getElementById('demoLatency');
  const chips = document.getElementById('demoChips');
  if (!fab || !panel || !form) return;

  const history = [];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function open() {
    panel.hidden = false;
    fab.setAttribute('aria-expanded', 'true');
    setTimeout(() => input.focus(), 50);
  }
  function close() {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
  }
  fab.addEventListener('click', () => (panel.hidden ? open() : close()));
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) close();
  });
  document.querySelectorAll('[data-open-demo]').forEach((b) => b.addEventListener('click', open));

  function bubble(text, who) {
    const div = document.createElement('div');
    div.className = 'demo-msg ' + who;
    div.innerHTML = esc(text).replace(/\n/g, '<br>');
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  async function ask(message) {
    const text = message.trim();
    if (!text) return;
    bubble(text, 'user');
    history.push({ role: 'user', content: text });
    input.value = '';
    send.disabled = true;
    const started = performance.now();
    const typing = bubble('…', 'bot typing');

    try {
      const res = await fetch('/api/demo/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: history.slice(-8) }),
      });
      const data = await res.json().catch(() => ({}));
      const ms = Math.round(performance.now() - started);
      typing.remove();
      if (!res.ok) throw new Error(data.error || 'Demo unavailable');
      bubble(data.reply, 'bot');
      history.push({ role: 'assistant', content: data.reply });
      latency.textContent = ms + 'ms';
      if (data.lead_created) {
        const note = bubble('✓ Lead captured in the admin dashboard (status: new). Our engine is now qualifying it.', 'bot meta');
        note.classList.add('meta');
      }
    } catch (err) {
      typing.remove();
      bubble('Sorry — the demo is offline right now. Use the audit form below and we\'ll reply within one business day.', 'bot');
      latency.textContent = 'offline';
    } finally {
      send.disabled = false;
      input.focus();
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });
  chips.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn) ask(btn.textContent);
  });
})();
