/*
 * Website chat widget.
 * <script src="https://your-app.example/embed.js" data-bot="EMBED_KEY" async></script>
 * Runs in a shadow root so the host page's styles and the widget never collide.
 * All message text is inserted with textContent, never as HTML.
 */
(function () {
  "use strict";

  var script = document.currentScript || document.querySelector("script[data-bot][src*='embed.js']");
  if (!script) return;
  var key = script.getAttribute("data-bot");
  if (!key || document.getElementById("aa-chat-widget")) return;

  var api = new URL(script.src, location.href).origin + "/api/public/chat/" + encodeURIComponent(key);
  var history = [];
  var conversationId = null;

  fetch(api)
    .then(function (response) {
      return response.ok ? response.json() : null;
    })
    .then(function (bot) {
      // Draft, deleted or unknown bot: leave the page untouched.
      if (bot) mount(bot);
    })
    .catch(function () {});

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function mount(bot) {
    var host = document.createElement("div");
    host.id = "aa-chat-widget";
    var root = host.attachShadow({ mode: "open" });

    var style = el("style");
    style.textContent = [
      ":host{all:initial}",
      "*{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}",
      "[hidden]{display:none!important}",
      ".toggle{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:#3f7bf7;color:#fff;font-size:24px;box-shadow:0 10px 30px rgba(31,42,71,.3);z-index:2147483000}",
      ".panel{position:fixed;right:20px;bottom:88px;width:360px;max-width:calc(100vw - 40px);height:480px;max-height:calc(100vh - 120px);display:flex;flex-direction:column;background:#fff;color:#1f2a47;border:1px solid rgba(0,0,0,.08);border-radius:18px;overflow:hidden;box-shadow:0 20px 60px rgba(31,42,71,.25);z-index:2147483000}",
      ".head{padding:14px 16px;background:#1f2a47;color:#fff;font-size:14px;font-weight:600}",
      ".log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px}",
      ".msg{max-width:85%;padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}",
      ".bot{align-self:flex-start;background:#f1f3f8}",
      ".me{align-self:flex-end;background:#3f7bf7;color:#fff}",
      ".src{display:block;margin-top:6px;font-size:11px;opacity:.65}",
      "form{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(0,0,0,.07)}",
      "input{flex:1;min-width:0;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:9px 11px;font-size:13.5px;color:#1f2a47;background:#fff}",
      "form button{border:0;border-radius:10px;padding:0 14px;background:#3f7bf7;color:#fff;font-weight:600;cursor:pointer}",
      "form button:disabled{opacity:.5;cursor:default}",
    ].join("");

    var panel = el("div", "panel");
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", bot.name + " chat");

    var log = el("div", "log");
    log.setAttribute("aria-live", "polite");

    var form = el("form");
    var input = el("input");
    input.placeholder = "Type your message…";
    input.maxLength = 2000;
    input.setAttribute("aria-label", "Your message");
    var send = el("button", "", "Send");
    send.type = "submit";
    form.append(input, send);

    panel.append(el("div", "head", bot.name), log, form);

    var toggle = el("button", "toggle", "💬");
    toggle.type = "button";
    toggle.setAttribute("aria-label", "Open chat");
    toggle.onclick = function () {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-label", panel.hidden ? "Open chat" : "Close chat");
      if (!panel.hidden) input.focus();
    };

    function add(text, who, sources) {
      var bubble = el("div", "msg " + who, text);
      if (sources && sources.length) bubble.appendChild(el("span", "src", "Sources: " + sources.join(", ")));
      log.appendChild(bubble);
      log.scrollTop = log.scrollHeight;
      return bubble;
    }

    add("Hi! I'm " + bot.name + ". How can I help?", "bot");

    form.onsubmit = function (event) {
      event.preventDefault();
      var message = input.value.trim();
      if (!message || send.disabled) return;
      input.value = "";
      add(message, "me");
      send.disabled = true;
      var waiting = add("…", "bot");

      fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message, history: history.slice(-10), conversationId: conversationId }),
      })
        .then(function (response) {
          return response.json().then(function (data) {
            return { ok: response.ok, data: data };
          });
        })
        .then(function (result) {
          waiting.remove();
          if (!result.ok) {
            add(result.data.message || "Something went wrong.", "bot");
            return;
          }
          conversationId = result.data.conversationId;
          history.push({ role: "user", content: message }, { role: "assistant", content: result.data.reply });
          add(result.data.reply, "bot", result.data.sources);
        })
        .catch(function () {
          waiting.remove();
          add("Could not reach the assistant. Please try again.", "bot");
        })
        .then(function () {
          send.disabled = false;
          input.focus();
        });
    };

    root.append(style, panel, toggle);
    document.body.appendChild(host);
  }
})();
