/* AI Automation Services — public site (fully data-driven from the backend API) */

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

document.getElementById('year').textContent = new Date().getFullYear();

/* ── Mobile nav ───────────────────────────────────────────── */
const burger = document.getElementById('hamburger');
const navLinks = document.getElementById('navLinks');
burger.addEventListener('click', () => {
  const open = navLinks.classList.toggle('open');
  burger.setAttribute('aria-expanded', String(open));
});
navLinks.addEventListener('click', (e) => {
  if (e.target.tagName === 'A') { navLinks.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }
});

/* ── Scroll reveal ────────────────────────────────────────── */
const io = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
  }
}, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
const observeReveals = () => $$('.reveal:not(.in)').forEach((el) => io.observe(el));

/* ── Renderers ────────────────────────────────────────────── */
function renderSettings(s) {
  const set = (id, value) => { const el = document.getElementById(id); if (el && value != null) el.textContent = value; };
  set('heroLine1', s.hero_line1);
  set('heroHighlight', s.hero_highlight);
  set('heroSub', s.hero_sub);
  set('heroProof', s.hero_proof);
  set('statHours', s.stat_hours); set('statHoursLabel', s.stat_hours_label);
  set('statRoi', s.stat_roi);     set('statRoiLabel', s.stat_roi_label);
  set('statDays', s.stat_days);   set('statDaysLabel', s.stat_days_label);
  set('sectionKicker', s.section_kicker); set('sectionTitle', s.section_title);
  set('ctaSub', s.cta_sub);
  if (s.cta_title) $('#ctaTitle').textContent = s.cta_title;
  const footEmail = $('#footEmail');
  if (s.contact_email) { footEmail.textContent = s.contact_email; footEmail.href = 'mailto:' + s.contact_email; }
  const footPhone = $('#footPhone');
  if (s.contact_phone) { footPhone.textContent = s.contact_phone; footPhone.href = 'tel:' + s.contact_phone.replace(/[^+\d]/g, ''); }
  $('#trustLogos').innerHTML = String(s.trust_logos || '').split(',').map((t) => t.trim()).filter(Boolean)
    .map((t) => `<span>${esc(t)}</span>`).join('');
}

function renderServices(items) {
  $('#servicesGrid').innerHTML = items.map((s) => `
    <article class="card service-card reveal">
      <img src="${esc(s.icon)}" alt="${esc(s.title)} icon" class="service-icon" loading="lazy" onerror="this.onerror=null;this.src='images/logo.png'" />
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.blurb)}</p>
      <div class="service-foot"><span class="price-tag">${esc(s.price)}</span><span class="price-sub">${esc(s.price_sub)}</span></div>
    </article>`).join('');
}

function renderCases(items) {
  $('#caseGrid').innerHTML = items.map((c) => `
    <figure class="card case-card reveal">
      <div class="case-metric">${esc(c.metric)} <span>${esc(c.metric_label)}</span></div>
      <blockquote>“${esc(c.quote)}”</blockquote>
      <figcaption class="case-foot">
        <img src="${esc(c.avatar)}" alt="Portrait of ${esc(c.name)}" class="avatar" loading="lazy" onerror="this.onerror=null;this.src='images/logo.png'" />
        <span><strong>${esc(c.name)}</strong><small>${esc(c.role)}</small></span>
      </figcaption>
    </figure>`).join('');
}

function renderPlans(items) {
  $('#pricingGrid').innerHTML = items.map((p) => `
    <article class="card pricing-card ${p.featured ? 'featured' : ''} reveal">
      ${p.featured ? '<span class="badge">Most popular</span>' : ''}
      <h3>${esc(p.name)}</h3>
      <p class="plan-for">${esc(p.tagline)}</p>
      <div class="plan-price">${esc(p.price)}<span> ${esc(p.price_suffix)}</span></div>
      <ul class="plan-list">${(p.features || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      <a class="btn ${p.featured ? 'btn-primary' : 'btn-ghost'} btn-block" href="#book">${esc(p.cta || 'Get started')}</a>
    </article>`).join('');
}

function renderFaqs(items) {
  $('#faqList').innerHTML = items.map((f, i) => `
    <div class="faq-item${i === 0 ? ' open' : ''}">
      <button class="faq-q" aria-expanded="${i === 0}" aria-controls="faq-a-${i}" id="faq-q-${i}">
        <span>${esc(f.question)}</span>
        <svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
      <div class="faq-a" id="faq-a-${i}" role="region" aria-labelledby="faq-q-${i}"><p>${esc(f.answer)}</p></div>
    </div>`).join('');
  $$('.faq-q', $('#faqList')).forEach((btn) => btn.addEventListener('click', () => {
    const item = btn.closest('.faq-item');
    const isOpen = item.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(isOpen));
  }));
}

/* ── Load content from the backend ────────────────────────── */
(async function boot() {
  try {
    const res = await fetch('/api/public/content');
    if (!res.ok) throw new Error('content API ' + res.status);
    const data = await res.json();
    renderSettings(data.settings || {});
    renderServices(data.services || []);
    renderCases(data.case_studies || []);
    renderPlans(data.plans || []);
    renderFaqs(data.faqs || []);
  } catch (err) {
    console.error('Could not load site content:', err);
    $('#servicesGrid').innerHTML = '<p style="color:#9aa6c8">Content failed to load — please refresh.</p>';
  } finally {
    observeReveals();
  }
})();

/* ── Lead form → real backend ─────────────────────────────── */
const form = document.getElementById('auditForm');
const note = document.getElementById('formNote');
const submitBtn = document.getElementById('submitBtn');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  note.textContent = '';
  if (!form.checkValidity()) { note.style.color = '#ff8a8a'; note.textContent = 'Please fill in the required fields (valid email).'; return; }

  const payload = Object.fromEntries(new FormData(form).entries());
  submitBtn.disabled = true;
  const original = submitBtn.textContent;
  submitBtn.textContent = 'Submitting…';

  try {
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Submission failed');
    form.reset();
    note.style.color = '#00e5ff';
    note.textContent = '✓ Got it — your request is in. We will reach out within one business day.';
  } catch (err) {
    note.style.color = '#ff8a8a';
    note.textContent = '⚠ ' + (err.message || 'Something went wrong. Please try again.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = original;
  }
});
