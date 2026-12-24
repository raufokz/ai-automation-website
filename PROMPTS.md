# PROMPTS.md — Prompt Library for ai-automation-services.io

Two sets of prompts: (A) image-generation prompts to produce premium assets, and (B) copy/build prompts for AI coding assistants.

---

## A. Image-generation prompts (Midjourney / DALL·E / Flux)

All prompts assume a consistent art direction: **deep navy (#0a0e1a) + cyan (#00e5ff) + violet (#7c4dff), cinematic, no text unless noted, 16:9 for heros**.

### A1. Hero background
> Ultra-wide cinematic hero illustration for a premium AI automation agency website. Deep navy background, a luminous neural-network mesh of cyan and violet nodes stretching across the frame, flowing streams of glowing data particles along circuit-like pathways, faint translucent glass UI panels floating in depth of field, volumetric glow, subtle film grain, high contrast, photoreal 3D-render style. No text. --ar 16:9 --style raw

### A2. Automation pipeline diagram (Process section)
> Wide dark illustration of an AI automation pipeline, horizontal flow of four glowing stages connected by luminous data streams: a magnifying glass analyzing a holographic document, a prototype rocket launch, interconnected gears rolling out at scale, a circular infinity loop. Deep navy background, cyan-to-violet gradient lighting, soft volumetric glow, sleek futuristic product-diagram aesthetic. No text. --ar 21:9

### A3. CTA band background
> Abstract dark wide banner background, deep navy with soft swirling aurora ribbons of cyan and violet light sweeping diagonally, delicate particle field, gentle lens flare, large smooth gradients, very dark overall so white text can sit on top. No text, no objects. --ar 21:9

### A4. Service icon set (flat, consistent)
> Flat minimal line-icon on a deep navy rounded-square tile with a subtle cyan→violet gradient border glow: `<subject>` in cyan (#00e5ff) and violet (#7c4dff) strokes, 2px stroke, centered, generous padding, dark-mode UI icon, no text. Subjects: (1) chat bubble head with antenna, (2) three nodes connected in a pipeline, (3) document with folded corner and text lines, (4) microphone with sound arcs, (5) target with dart, (6) play button inside orbit ring. --ar 1:1

### A5. Testimonial avatars
> Stylized flat vector portrait avatar, head-and-shoulders, gradient background in cyan→violet / coral→violet / teal→blue, simple confident smile, minimal detail, centered circle crop, no text. --ar 1:1 (generate one per persona; or use pravatar.cc / randomuser.me in dev only)

### A6. Logo mark
> Minimal geometric logo mark for "AI Automation Services": a hexagonal orbital ring in cyan intersecting a second ring in violet, surrounding a small glowing core dot, flat vector, transparent background, works on dark, no text. --ar 1:1

---

## B. Copy & build prompts (ChatGPT / Claude / Cursor)

### B1. Whole-site rebuild prompt (paste into a coding assistant)
> Build a single-page marketing site for "AI Automation Services" (domain ai-automation-services.io), a done-for-you AI automation agency. Stack: vanilla HTML/CSS/JS, no framework, no build step. Sections in order: sticky glass nav → hero (headline "Stop paying humans to do robot work", sub, dual CTA, 3 stats: 20+ hrs saved/wk, 3.2× ROI, 14 days to pilot) → trust strip of 5 client names → 6 service cards (AI chatbots $3.5K, workflow automation $4.5K, document AI $5K, voice agents $6K, lead enrichment $1.8K/mo, content repurposing $2.2K/mo) with icons → process section (Audit→Pilot→Rollout→Maintain, 4 steps + pipeline image) → 3 case-study cards with metric-first headlines → 3-tier pricing (Starter $4.5K one-time / Growth $9.5K + $1.5K/mo, featured / Enterprise custom) → FAQ accordion (5 questions) → "Free Automation Audit" lead form → footer. Design tokens: bg #0a0e1a, accents #00e5ff and #7c4dff, radius 18px, Inter font, glassmorphism nav, IntersectionObserver scroll reveals, responsive breakpoints 1024/880/600px, prefers-reduced-motion respected. Semantic HTML, alt text everywhere, FAQ with aria-expanded. No external network dependencies.

### B2. Service-card copy prompt
> Write 3 variants of a service card for `<SERVICE>` targeting `<NICHE>` SMBs. Constraints: headline ≤ 5 words, one-line value prop ≤ 18 words, price anchor line, and one micro-proof metric. Tone: confident, concrete, zero buzzwords (ban "revolutionize", "unlock", "seamless", "leverage").

### B3. Case-study extraction prompt (interview notes → metric-first story)
> Turn these raw client notes into a metric-first case study: (1) one number headline (e.g., "68% fewer no-shows"), (2) a 2-sentence client quote in their voice, (3) context line (industry, size). Flag any claim that isn't directly supported by the notes instead of inventing numbers.

### B4. FAQ objection prompt
> You are a skeptical operations director at a 50–500 person company considering an AI automation agency. List your 10 hardest objections (security, breakage, cost, lock-in, hype). Then write concise, honest answers for each; if the honest answer is "we're not a fit for X", say so.

### B5. Lead-magnet audit deliverable prompt
> Generate the structure of a one-page "Automation Audit" deliverable for a prospect: ranked table of 5–8 candidate workflows with columns [Workflow | Hours/wk reclaimed | Build complexity (S/M/L) | Payback months | Recommended first]. Include a 30-60-90 day rollout sketch and a one-paragraph executive summary. Keep it under 900 words.

### B6. SEO meta prompt
> Write title tag ≤ 60 chars and meta description ≤ 155 chars for the homepage and each of: /services, /process, /pricing, /case-studies. Primary keyword: "ai automation services". Include one differentiator (audit-first pricing or 14-day pilot) in each description.

---

## C. Notes & gotchas
- Keep hero/CTA text-free in the image so copy can change without regenerating assets.
- Export icons as SVG when finalizing; the PNG placeholders in this package are intentionally flat and grid-aligned.
- Replace demo client names/metrics with real ones before launch, or label them clearly as illustrative.
