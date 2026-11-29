# Usiru (ಉಸಿರು): Bengaluru's breath co-pilot

> Google Maps tells you the fastest way. **Usiru tells you the cleanest breath.**

*Usiru* means "breath" in Kannada. It is a GenAI-assisted web app (installable PWA) that turns live air quality into a **personal daily breath budget**. It then helps a household spend less of that budget: cleaner routes, cleaner run slots, location alerts that also reach your watch, and community pollution reports. Every suggestion comes with its measured impact.

**Vertical:** Urban Air Quality Assistant (PromptWars Challenge 6)

---

## 1. The problem, in Bengaluru terms

Bengaluru's air problem is not one dramatic smog season. It is a **daily dose** that builds up from:
- Metro and flyover construction dust
- Junction traffic at Silk Board, ORR and Hebbal
- Evening garbage burning
- Winter inversions that trap the night's air until mid-morning
- Indoor sources people ignore: mosquito coils, agarbatti, and gas stoves without a chimney

A city AQI number says nothing about **what *you* breathe**, and that depends on *how*, *when*, *where* and *how hard* you are breathing. A runner at Cubbon Park inhales 4 to 6 times more air than someone at rest. A two-wheeler rider at Silk Board sits right at exhaust height.

## 2. What Usiru does

| Module | What the user gets |
|---|---|
| 📟 **Today: Breath Budget** | Live PM2.5 and its CPCB band (with the Kannada label). A minute-by-minute simulation of *your* day gives the % of your daily budget used, a cigarette-equivalent, and where the dose comes from. Ranked **swaps** show simulated savings, can be applied with one tap, and have a "Why?" explanation. |
| 🗺️ **Move: Breath Routes** | Up to 3 road routes plus a Metro estimate, scored by **inhaled dose, minutes, km and CO₂**. Each route is coloured by exposure and lists the hotspots it passes. A "best time to leave" comparison accounts for congestion. |
| ⌚ **Recirc Ping + Live Lung Meter** | During a trip (real GPS or simulated), entering a hotspot triggers *"Dust zone: windows up, AC to recirculate"* or *"Mask up"*. Leaving it triggers *"Clear"*. Alerts are system notifications plus vibration, which phones mirror to Wear OS, Galaxy and Apple watches. A live meter shows the dose rising. |
| 🏃 **Run: Usiru Run** | **Run Radar** ranks park and time slots for the next 48 h, counting the trip there too. It flags inversions (*"skip the 5 am start, by 9 it mixes out"*) and gives intensity advice. Simulated runs buzz when you drift onto a road edge (e.g. Kasturba Rd at Cubbon), and you get a run report (*"34% less than ORR at 9 am"*). **Crew Call** finds the best shared slot for a running club and writes the WhatsApp message. |
| 📸 **Snap: Namma Air Watch** | Gemini vision reads a photo. Outdoors it identifies the source and severity, tells you what to do now, and drafts a **complaint in English and Kannada** to the right authority (GBA / KSPCB / BTP). The report becomes a fading community pin that triggers Recirc Ping for others. Indoors it lists risks and low-cost fixes ranked by impact per rupee. |
| 💬 **Ask Usiru** | Grounded Q&A (*"Can my son play outside today?"*). Answers come as native widgets, such as clean time windows or run slots, not just text. |

## 3. Approach and logic

### 3.1 One equation powers everything

```
inhaled dose (µg) = PM2.5 (µg/m³) × breathing rate (m³/h) × time (h) × exposure factor
```

- **Breathing rate** depends on the activity: sleep 0.3, sitting 0.55, riding 0.7, walking 1.3, running 3.0, intervals 3.6 m³/h.
- **Exposure factor** depends on the micro-environment and travel mode. Examples: closed car on recirculation 0.55, two-wheeler 1.15, Metro 0.5, park inner path 0.8, road edge 1.15, arterial in traffic 1.6, home 0.7, home with HEPA 0.3.
- **Context modifiers:** an hourly traffic profile for Bengaluru (congestion lengthens trips and raises roadside PM), hotspot zones, community reports, and an **inversion penalty**. Inversions come from boundary-layer height when the forecast provides it, otherwise from calm early-morning wind.
- **Budget:** 100 units = WHO interim target IT-3 (37.5 µg/m³ over 24 h) × 14.4 m³/day. The most sensitive person at home sets the limit (asthma or heart condition ×0.7, child or pregnancy ×0.75, elderly ×0.8).

### 3.2 Decisions driven by the user's context

| Context | Decision |
|---|---|
| Household (kids, asthma, elderly…) | Smaller budget; run intensity drops one band; mask advice triggers sooner |
| Persona (commuter / runner / parent / gig rider) | Default day plan the user then edits |
| Home (cooking fuel, chimney, coil, agarbatti, purifier) | Indoor sources added to the right hours; home swaps such as a net, exhaust fan or DIY box filter |
| Hourly forecast and inversions | Best outdoor hours, "air out your home" windows, run slots, departure times |
| Location and route | Hotspots crossed, Recirc Ping zones, metro alternative when the trip is over 3 km |
| How you move | Breathing rate and exposure factor, and the alert wording (*recirculate* vs *mask up*) |

**Every swap is simulated, not hand-tuned.** Usiru patches the day (for example the departure time, the mode, or `coil: false`), runs the whole day simulation again, and reports the real difference in units, % of budget and kg CO₂.

### 3.3 Where the AI fits, and where it is kept out

> **Rules decide. Gemini explains, reads photos, and writes.**

| Deterministic engine (`src/engine`, unit-tested) | Gemini (`src/core`, schema-validated) |
|---|---|
| Dose, budget, swaps, route scores, run slots, inversion detection, geofences | Day narration and the "why" behind each swap |
| All numbers shown in the UI | Photo analysis (source, severity, fixes) |
| Safety calls (intensity, masks, windows) | Complaints in English and Kannada; Crew Call message |
| | Conversational answers grounded on computed FACTS |

If Gemini is missing, slow, or returns invalid JSON, every feature **falls back to rule-based output**. The app is fully usable with no API key.

### 3.4 A2UI-inspired generative UI (trusted component catalog)

Following the [A2UI](https://developers.googleblog.com/a2ui-10-build-delightful-fast-reliable-agentic-experiences/) model:
- The server describes UI as **blocks** (`airNow`, `budget`, `timeline`, `windows`, `swaps`, `runSlots`, `message`, …). Each block is checked against a zod schema in [`src/ui/catalog.js`](src/ui/catalog.js). Unknown or invalid blocks are dropped.
- In chat, Gemini can only *request* widgets by id (`run_slots`, `clean_windows`, …). **The server binds the real data** into them, so the model never produces the numbers.
- The browser renders each block with its own native component, using `textContent` only. No HTML or code crosses the wire.

## 4. How it works

```mermaid
flowchart LR
  subgraph Browser["PWA (vanilla JS)"]
    V[Views: Today · Move · Run · Snap · Ask] --> R[Catalog renderer]
    T[Trip / run session] --> E1[Shared engine<br/>geofence + dose]
    T --> N[Notifications → watch]
  end
  subgraph Server["Node + Express"]
    H[HTTP: helmet CSP · zod validation · rate limits] --> C[Core: planner · mover · runner · snap · assistant]
    C --> E2[Engine: pure functions]
    C --> U[UI catalog validator]
    C --> S[Services + TTL cache]
  end
  S --> OM[Open-Meteo AQ + weather]
  S --> OSRM[OSRM routes]
  S --> NOM[Nominatim search]
  S --> G[Gemini 2.5 Flash]
  V <-->|JSON blocks| H
```

- **The engine is isomorphic.** The same `src/engine/*.js` files run in Node for planning and in the browser for the live Lung Meter and geofencing. Express serves them at `/engine`.
- **Layering:** `engine` (pure maths) → `services` (I/O plus cache) → `core` (orchestration plus AI fallbacks) → `http` (validation and routing) → `ui` (catalog). `app.js` is the composition root. It accepts overrides, so the tests inject fakes with no network.

### Project structure

```
src/
  engine/     dose, budget, swaps, routes, run, windows, geofence, aqi, time, geo + types (pure, isomorphic)
  data/       Bengaluru areas, hotspots, parks with road edges
  services/   airQuality (Open-Meteo), routing (OSRM), geocode (Nominatim), gemini, reports, cache
  core/       planner, mover, runner, snap, assistant, prompts (all prompts and AI schemas in one file)
  ui/         catalog (component schemas), compose (data binding)
  http/       schemas (zod), middleware (security, errors), routes
  app.js      composition root · server.js entry
public/       PWA: index.html, css/, js/ (dom, render, components/, views/, map, trip, meter), sw.js, manifest
tests/        engine/, services/, api/ (Vitest + Supertest, no network)
```

## 5. Quality, security, efficiency, testing, accessibility

**Security**
- The Gemini key lives on the server only and is sent in a header, never in a URL.
- helmet with a strict CSP (`script-src 'self'`, `frame-ancestors 'none'`) and a Permissions-Policy.
- zod validation on every input. Coordinates are restricted to the Bengaluru bounding box, and markup is rejected in free text.
- JSON bodies are capped at 32 KB (2 MB only for photo uploads). Rate limits: 120/min for the API, 12/min for AI routes, 30/min for place search.
- API responses are sent with `Cache-Control: no-store`, since they carry household context.
- Full threat model: [SECURITY.md](SECURITY.md).
- No stack traces are returned to clients. Model output is schema-validated before use.
- The prompt-injection boundary (`<user>` tags plus a rule in the system prompt) and the component catalog mean model output can never become markup.
- **Privacy:** the profile stays in localStorage. Photos are downscaled in the browser, which also strips EXIF/GPS, analysed in memory and never stored. Report locations are rounded to about 110 m, and no user IDs are kept.

**Efficiency**
- A TTL plus LRU cache with in-flight de-duplication. Air data is cached per ~10 km model cell for 30 min, routes for 6 h, geocoding for 24 h, and narration by a hash of its facts.
- Nominatim is throttled to 1 request/s.
- Route geometry is thinned to 400 points and resampled every 300 m for scoring.
- Leaflet is lazy-loaded only on map views. There is no frontend framework and no build step. A service worker caches the app shell.

**Testing**
- **159 tests, 98.8% line coverage** (`npm run coverage`), with no network and no API key needed.
- **Server:** the engine, services (mocked fetch), API and security headers, AI fallbacks, catalog validation, prompt-injection boundaries and privacy rounding.
- **Browser (jsdom):** every catalog component, an XSS-safety check (model text never becomes elements), accessible controls, and the trip simulator (Recirc Ping enter/exit alerts and dose accumulation).
- **End-to-end:** views and the Leaflet map were verified in headless Chrome on mobile and desktop, dark and light, with no console errors.
- **Accessibility:** an axe-core WCAG 2.1 AA audit of every screen in both themes found **0 violations**.
- **CI:** a GitHub Actions workflow runs lint, the format check, type-checking, tests, coverage and `npm audit` on every push.

**Accessibility**
- Semantic landmarks, a skip link, and `aria-current` tabs.
- Air bands always show a **label and glyph plus a Kannada name**, never colour alone.
- Charts have text alternatives. A live region announces updates, and an assertive one is used for trip alerts.
- Keyboard-operable segmented controls (arrow keys), comboboxes and switches.
- 44 px touch targets, `prefers-reduced-motion`, `prefers-color-scheme` plus a manual theme toggle, and WCAG-AA contrast tokens in both themes.
- `prefers-contrast: more` and Windows High Contrast (`forced-colors`) support. The maps have live text summaries of what they show.

**Code quality**
- **Type-checked JavaScript:** TypeScript checks every JSDoc annotation in the server and browser code (`npm run typecheck`, 0 errors). Shared domain types are in [`src/engine/types.js`](src/engine/types.js).
- ESLint (flat config) and Prettier, both enforced by `npm run check` and CI.
- The engine's isomorphism is enforced by a lint rule: no Node or browser globals.
- Small single-purpose modules: the UI catalog renderer is a 40-line registry over `public/js/components/*`. Dependency injection is used throughout, and there's no `innerHTML` anywhere in the app.
- `npm audit`: 0 vulnerabilities (zod upgraded to v4 for GHSA-mrhx-c7xc-m3w5).

## 6. Run it

```bash
npm install
cp .env.example .env        # optional: add GEMINI_API_KEY (free at https://aistudio.google.com/apikey)
npm start                   # http://localhost:8080
npm test                    # 159 tests
npm run coverage
npm run typecheck           # TypeScript checks the JSDoc types (server + browser)
npm run check               # lint + format + typecheck + tests (same as CI)
```

Without a key, Usiru runs in **rule-based mode**: plans, routes, runs, manual reports and chat all work. With a key you also get Gemini narration, photo analysis, Kannada complaints and conversational answers.

**Deploy (free):** push to GitHub, then on Render choose **New → Blueprint** and pick the repo. It reads `render.yaml`. Add `GEMINI_API_KEY` in the dashboard.

## 7. 90-second demo script

1. **Onboarding:** pick Koramangala, Runner, Kids, gas without a chimney, mosquito coil on. The budget comes out at about 125%, and the coil is a bigger share than the commute.
2. Tap **Apply** on "Swap the mosquito coil for a net" and the ring animates down live.
3. **Move:** Koramangala → Manyata. Compare dose, minutes and CO₂ across routes, plus the best time to leave. Tap **Simulate trip** and watch the Lung Meter. Recirc Ping fires at hotspots (allow notifications to see it mirrored on a watch).
4. **Run:** read the inversion insight, pick a slot, and tap **Simulate run** at Cubbon. You get a buzz on the Kasturba Rd edge, then a run report. Use **Crew Call** to generate the WhatsApp message.
5. **Snap:** upload a garbage-burning photo to get the source, severity, Kannada complaint and a community pin.
6. **Ask:** "Can my kids play outside today?" The answer comes with the clean-hours widget.

## 8. Assumptions and limits

- **Air data** is the Open-Meteo / CAMS global forecast. It is a **model at roughly 10–40 km resolution, not street sensors**. Street-level differences come from published exposure-factor ranges, the hourly traffic profile, a curated hotspot list and community reports. If the API is unreachable, a clearly labelled typical Bengaluru profile is used.
- **Exposure factors and breathing rates** are rounded published averages (US EPA Exposure Factors Handbook, ch. 6; in-vehicle exposure studies from Delhi and Bengaluru). The cigarette equivalence is Berkeley Earth's 22 µg/m³ per cigarette. These are **estimates for comparing choices, not medical measurements**. Usiru is guidance, not medical advice.
- **Seed data:** hotspot, park and road-edge coordinates are hand-curated and approximate (±200 m). Park opening hours are assumptions to verify on the ground.
- **Metro option:** there is no metro network graph. It is labelled as an estimate (metro speed over 1.2× the straight-line distance plus two 8-minute walks).
- **Routing and search:** public OSRM and Nominatim demo servers under fair-use limits. Results are cached, and routing falls back to a straight-line estimate if they fail.
- **Community reports** are kept in memory and expire by type (burning 3 h, construction 48 h). They reset when the server restarts, which is acceptable for a demo; production would use a datastore.
- **Watches:** alerts reach watches through the OS mirroring phone notifications from the installed PWA. There is no native watch app.
- **Authorities:** civic complaints go to the Greater Bengaluru Authority (formerly BBMP), KSPCB for industrial smoke, and Bengaluru Traffic Police for jams.
- **Map tiles:** © OpenStreetMap contributors, used under the OSM tile usage policy.
