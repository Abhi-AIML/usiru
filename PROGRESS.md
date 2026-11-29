# Usiru: build progress

Living log for the PromptWars Challenge 6 build. Newest first.

## Status: feature-complete, verified locally, not yet pushed

| Area | State |
|---|---|
| Engine (dose, budget, swaps, routes, run, windows, geofence) | ✅ done, unit-tested |
| Services (Open-Meteo, OSRM, Nominatim, Gemini, reports, cache) | ✅ done, with fallbacks |
| Core orchestration + AI fallbacks | ✅ done |
| A2UI-style catalog + renderer | ✅ done |
| HTTP (validation, CSP, rate limits, errors) | ✅ done |
| PWA UI: Today, Move, Run, Snap, Ask, onboarding | ✅ done, browser-verified |
| Tests | ✅ 139 passing (server + browser/jsdom), 96.5% coverage, lint + Prettier clean |
| Accessibility | ✅ axe-core WCAG 2.1 AA: 0 violations on every screen, both themes |
| Security | ✅ npm audit 0 vulnerabilities (zod 3 → 4) |
| CI | ✅ GitHub Actions: lint, format, tests, coverage, audit |
| README | ✅ done |
| Git repo + GitHub push | ⏳ blocked: Git is not installed on this machine |
| Gemini key (live AI paths) | ⏳ needs a key from aistudio.google.com |
| Render deploy | ⏳ after the push |

## Log

### 2026-11-29: quality pass (before upload)
- `npm audit` found a **high-severity zod 3 vulnerability** (memory exhaustion on oversized collections). Upgraded to zod 4 and adapted the code (`z.record` key schema, `.prefault({})` for nested defaults, `z.looseObject`). Added regression tests.
- axe-core audit found mismatched accessible names (logo, area chip), a missing `h1` on Today, a timeline that couldn't be scrolled by keyboard, a skipped heading level, and no `<main>` on onboarding. All fixed: **0 violations**.
- Added frontend tests (jsdom) for the renderer, XSS safety, controls and the trip simulator: 129 → 139 tests.
- Added Prettier and `npm run check`; added a GitHub Actions CI workflow and a LICENSE.
- The map's "you" dot now uses a DOM node instead of an HTML string, so "no innerHTML" is strictly true.

### 2026-11-29: build day
- Brainstormed and settled on **Usiru**: a Bengaluru breath budget plus Breath Routes, Recirc Ping (watch alerts), Usiru Run (Cubbon/Lalbagh), Namma Air Watch (snap → complaint) and Ask.
- Read the references: **A2UI 1.0** (agent describes UI from a trusted catalog, client renders natively) and **Astryx templates** (inline wizard, sticky right rail, rows not cards). Both shaped the architecture and the UI.
- Built the pure, isomorphic engine first and tested it before any I/O.
- Live smoke test against Open-Meteo (BLH available, so inversion detection runs on real data) and OSRM (alternatives returned).
- Drove the UI end to end in headless Chrome (mobile 390 px and desktop 1440 px, dark and light). Fixes from that pass:
  - Mobile horizontal overflow (grid `minmax(0, 1fr)`).
  - The `windows` catalog schema was stripping `hours`.
  - **CARTO tiles now need an API key**, so switched to OSM tiles with a CSS dark filter.
  - Unhandled `AbortError` from skipped view transitions.
  - Run Radar now prefers distinct parks *and* times.
  - SVG fill set via `style` (CSS variables).
  - `upgrade-insecure-requests` limited to production.
- Final browser pass: all 5 views plus the trip and run simulations, **no console errors**.

## Next steps
1. Install Git for Windows, create the public repo `usiru` (single `main` branch), then commit and push.
2. Add `GEMINI_API_KEY` to `.env` and test snap, chat and narration with real Gemini.
3. Deploy on Render (Blueprint → `render.yaml`), set the key, and warm the instance before judging.
4. Optional extras: gig-rider shift planner view, full Kannada UI toggle, shareable run-report image.
