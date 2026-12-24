# WIREFRAMES.md — ai-automation-services.io (one-page)

## Desktop (≥1200px), top → bottom

```
┌──────────────────────────────────────────────────────────────┐
│ LOGO  AI Automation Services   Services Process Results      │
│                                            Pricing  [Book →] │  sticky glass nav, blur 14px
├──────────────────────────────────────────────────────────────┤
│ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│ ░  [● 140+ automations · 3.2× ROI]                         ░  │  HERO (full-bleed bg image,
│ ░  STOP PAYING HUMANS                                      ░  │  dark overlay 78→92%)
│ ░  TO DO ROBOT WORK.  ← cyan→violet gradient               ░  │  min-height 88vh
│ ░  We audit… pilot in 14 days…                             ░  │
│ ░  [ Book Your Free Automation Audit → ] [ See case studies ]░  │
│ ░  20+ hrs/wk   3.2× ROI   14 days to pilot                ░  │  stats row w/ divider
│ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
├──────────────────────────────────────────────────────────────┤
│ Trusted by:  Meridian Dental · Northgate Realty · Vistro …   │  trust strip
├─────────────────── WHAT WE BUILD ────────────────────────────┤
│              kicker: WHAT WE BUILD                           │
│        Six automation systems, fixed scopes, fixed prices    │
│  ┌────────┐ ┌────────┐ ┌────────┐                            │
│  │ icon   │ │ icon   │ │ icon   │   6 cards in 3×2 grid      │
│  │ title  │ │ title  │ │ title  │   icon 84px, price tag     │
│  │ blurb  │ │ blurb  │ │ blurb  │   cyan + muted sub-line    │
│  │ $price │ │ $price │ │ $price │                            │
│  └────────┘ └────────┘ └────────┘                            │
│  ┌────────┐ ┌────────┐ ┌────────┐                            │
│  └────────┘ └────────┘ └────────┘                            │
├─────────────────── HOW IT WORKS ─────────────────────────────┤
│  ┌──────────────────────────────────────────────┐            │
│  │   [ PIPELINE IMAGE — audit→pilot→rollout ]   │  rounded   │
│  └──────────────────────────────────────────────┘            │
│  ┌─────┐ ┌─────┐ ┌─────┐ ┌─────┐                              │
│  │ 1   │ │ 2   │ │ 3   │ │ 4   │  4 step cards w/ numbered    │
│  │Audit│ │Pilot│ │Roll │ │Maint│  gradient badge              │
│  └─────┘ └─────┘ └─────┘ └─────┘                              │
├─────────────────── PROOF, NOT PROMISES ──────────────────────┤
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐             │
│  │ 68% fewer   │ │ 3.1× faster │ │ $214K saved │  metric-    │
│  │ no-shows    │ │ lead→close  │ │ invoice err │  first      │
│  │ “quote…”    │ │ “quote…”    │ │ “quote…”    │  case cards │
│  │ (avatar) SM │ │ (avatar) JR │ │ (avatar) AK │             │
│  └─────────────┘ └─────────────┘ └─────────────┘             │
├─────────────────── PRICING ──────────────────────────────────┤
│  ┌─────────┐ ┌───────────┐ ┌─────────┐                       │
│  │ STARTER │ │  GROWTH   │ │ENTERPRISE│  Growth card:        │
│  │ $4.5K   │ │ [MOST POP]│ │ Custom  │  glow border,         │
│  │ one-time│ │ $9.5K+1.5K│ │ annual  │  gradient bg tint     │
│  │ ✓ ✓ ✓   │ │ ✓ ✓ ✓ ✓ ✓ │ │ ✓ ✓ ✓ ✓ │  CTA: cyan gradient     │
│  │ [ btn ] │ │ [ btn ]   │ │ [ btn ] │                        │
│  └─────────┘ └───────────┘ └─────────┘                       │
├─────────────────── FAQ ──────────────────────────────────────┤
│  ┌──────────────────────────────────────────┐                │
│  │ ▸ Question one…                      +   │  accordion,    │
│  │ ▾ Question two…                      ×   │  first open    │
│  │   Answer text…                           │  max-width 820 │
│  └──────────────────────────────────────────┘                │
├─────────────────── FREE AUDIT (CTA BAND) ────────────────────┤
│ ░░░░░░ aurora bg, centered ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│        Get your free Automation Audit                        │
│   [ name      ] [ work email ]                               │
│   [ company   ] [ team size  ]                               │
│   [ textarea: biggest bottleneck…              ]              │
│   [        Get My Free Audit →        ]                      │
├─────────────────── FOOTER ───────────────────────────────────┤
│ Logo + blurb     Company    Contact        Legal             │
│                              hello@…                           │
│ © 2026 AI Automation Services Ltd. · ai-automation-services.io│
└──────────────────────────────────────────────────────────────┘
```

## Mobile (≤880px) stacking order
1. Nav collapses to hamburger → dropdown panel
2. Hero copy left-aligned; CTAs full-width; stats wrap 2-up
3. Trust strip wraps
4. Services: 3-col → 2-col (1024px) → 1-col (600px)
5. Process steps: 4-col → 2-col → 1-col
6. Case cards & pricing: stack 1-col; featured card keeps glow
7. Form rows stack; button full-width

## Layout tokens
- Container: `min(1200px, 100% − 3rem)`; narrow: `820px`
- Section padding: `5.5rem 0`
- Card radius 18px; card bg: `linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.02))`
- Breakpoints: 1024 / 880 / 600 px
- Motion: reveal on scroll (translateY 28px + fade, .7s), respects `prefers-reduced-motion`

## Asset map
| File | Used in |
|---|---|
| images/hero.jpg | Hero background (w/ dark overlay) |
| images/workflow.jpg | Process section figure |
| images/cta-bg.jpg | CTA band background |
| images/logo.png | Nav, footer, favicon |
| images/icon-*.png | 6 service cards |
| images/avatar1–3.png | Case-study attribution |
