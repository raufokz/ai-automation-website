/* ============================================================
   Public site interactions — no dependencies, progressive.
   Everything degrades to plain HTML if JS fails.
   ============================================================ */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Scroll progress + sticky nav ─────────────────────── */
  var progress = document.getElementById('scrollProgress');
  var nav = document.getElementById('siteNav');
  var ticking = false;

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      var top = window.scrollY || document.documentElement.scrollTop || 0;
      var height = document.documentElement.scrollHeight - window.innerHeight;
      if (progress) {
        progress.style.width = (height > 0 ? Math.min(100, (top / height) * 100) : 0) + '%';
      }
      if (nav) nav.classList.toggle('scrolled', top > 12);
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ── Mobile nav ───────────────────────────────────────── */
  var burger = document.getElementById('navBurger');
  var links = document.getElementById('navLinks');
  function closeNav() {
    if (!links) return;
    links.classList.remove('open');
    if (burger) {
      burger.setAttribute('aria-expanded', 'false');
      burger.setAttribute('aria-label', 'Open menu');
      var use = burger.querySelector('use');
      if (use) use.setAttribute('href', '#i-menu');
    }
  }
  function toggleNav() {
    if (!links) return;
    var open = links.classList.toggle('open');
    if (burger) {
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      var use = burger.querySelector('use');
      if (use) use.setAttribute('href', open ? '#i-close' : '#i-menu');
    }
  }
  if (burger) burger.addEventListener('click', toggleNav);
  if (links) {
    links.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeNav();
    });
  }
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeNav();
  });
  document.addEventListener('click', function (event) {
    if (!links || !links.classList.contains('open')) return;
    if (!event.target.closest('.site-nav')) closeNav();
  });

  /* ── Scroll reveals ───────────────────────────────────── */
  var revealEls = document.querySelectorAll('[data-reveal]');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
  }

  /* ── Count-up for numeric stats ───────────────────────── */
  var counters = document.querySelectorAll('[data-count]');
  if (counters.length && !reduceMotion && 'IntersectionObserver' in window) {
    var countObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        countObserver.unobserve(el);
        var target = parseFloat(el.getAttribute('data-count')) || 0;
        var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
        var suffix = el.getAttribute('data-suffix') || '';
        var start = performance.now();
        var duration = 1100;
        function frame(now) {
          var t = Math.min(1, (now - start) / duration);
          var eased = 1 - Math.pow(1 - t, 3);
          el.textContent = (target * eased).toFixed(decimals) + suffix;
          if (t < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    }, { threshold: 0.4 });
    counters.forEach(function (el) { countObserver.observe(el); });
  }

  /* ── Spotlight hover ──────────────────────────────────── */
  var spotlights = document.querySelectorAll('.spotlight');
  spotlights.forEach(function (card) {
    card.addEventListener('pointermove', function (event) {
      var rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', ((event.clientX - rect.left) / rect.width) * 100 + '%');
      card.style.setProperty('--my', ((event.clientY - rect.top) / rect.height) * 100 + '%');
    });
  });

  /* ── Subtle tilt ──────────────────────────────────────── */
  if (!reduceMotion && window.matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.tilt').forEach(function (card) {
      var raf = null;
      card.addEventListener('pointermove', function (event) {
        if (raf) return;
        raf = requestAnimationFrame(function () {
          raf = null;
          var rect = card.getBoundingClientRect();
          var px = (event.clientX - rect.left) / rect.width - 0.5;
          var py = (event.clientY - rect.top) / rect.height - 0.5;
          card.style.transform = 'translateY(-4px) rotateX(' + (-py * 5).toFixed(2) +
            'deg) rotateY(' + (px * 6).toFixed(2) + 'deg)';
        });
      });
      card.addEventListener('pointerleave', function () {
        card.style.transform = '';
      });
    });
  }

  /* ── Magnetic buttons ─────────────────────────────────── */
  if (!reduceMotion && window.matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.magnetic').forEach(function (btn) {
      btn.addEventListener('pointermove', function (event) {
        var rect = btn.getBoundingClientRect();
        var dx = (event.clientX - rect.left - rect.width / 2) * 0.12;
        var dy = (event.clientY - rect.top - rect.height / 2) * 0.18;
        btn.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      });
      btn.addEventListener('pointerleave', function () {
        btn.style.transform = '';
      });
    });
  }

  /* ── Toast helper (exposed for inline page scripts) ───── */
  var toastTimer = null;
  window.siteToast = function (message) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 3800);
  };

  /* ── Smooth in-page anchors ───────────────────────────── */
  document.addEventListener('click', function (event) {
    var anchor = event.target.closest('a[href^="#"]');
    if (!anchor) return;
    var id = anchor.getAttribute('href');
    if (!id || id === '#') return;
    var target = document.querySelector(id);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    if (history.replaceState) history.replaceState(null, '', id);
  });

  /* ── Mark current year if a placeholder is present ───── */
  document.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* ── Dismiss setup notices for this session ───────────── */
  document.querySelectorAll('[data-dismiss-notice]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var notice = btn.closest('.notice, .notice-strip');
      if (notice) notice.remove();
    });
  });
})();
