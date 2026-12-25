/*! Privacy-friendly page view counter: no cookies, no local storage. */
(function () {
  var script = document.currentScript;
  var site = script && script.getAttribute("data-site");
  if (!site || navigator.doNotTrack === "1") return;
  var endpoint = new URL("/api/public/analytics", script.src).href;
  var last = "";

  function send(event) {
    var body = JSON.stringify({ s: site, p: location.pathname, r: document.referrer, e: event || "" });
    // A plain-text body needs no CORS preflight.
    if (!navigator.sendBeacon || !navigator.sendBeacon(endpoint, body)) {
      fetch(endpoint, { method: "POST", mode: "no-cors", keepalive: true, body: body });
    }
  }

  function view() {
    if (location.pathname === last) return;
    last = location.pathname;
    send();
  }

  // Single-page apps change the address without loading a new page.
  var push = history.pushState;
  history.pushState = function () {
    push.apply(this, arguments);
    view();
  };
  addEventListener("popstate", view);
  window.aiTrack = function (name) {
    if (name) send(String(name));
  };
  view();
})();
