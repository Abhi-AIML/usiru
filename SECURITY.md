# Security

Usiru handles sensitive household health data (asthma, pregnancy, children) and calls an LLM. This page lists the threats we considered and the control that addresses each one. Each control is covered by an automated test in `tests/`.

## Threat model

| Threat | Control | Where |
|---|---|---|
| **XSS through model or user text** | No `innerHTML` anywhere in the app. Every string is set with `textContent`. Model output can only describe blocks from a fixed component catalog, and anything else is dropped. | `public/js/dom.js`, `src/ui/catalog.js`, `tests/web/render.test.js` (XSS test) |
| **Prompt injection** | User text is fenced in `<user>` tags, and the system prompt tells the model to treat it as data. The model can't produce HTML, actions or numbers. All numbers come from the rules engine. | `src/core/prompts.js`, `tests/api/api.test.js` |
| **Malformed or hostile LLM output** | Every Gemini response is parsed as JSON and validated with zod. If it fails, we fall back to the rule-based output. | `src/services/gemini.js` |
| **Leaked API key** | `GEMINI_API_KEY` exists only on the server. It's sent in a request header (never in a URL), `.env` is git-ignored, and on Render it lives in the dashboard. | `src/services/gemini.js`, `.gitignore`, `render.yaml` |
| **Injection or abuse through inputs** | Every request body and query is validated with zod. Coordinates must fall inside the Bengaluru bounding box, angle brackets are rejected in free text, and place search accepts only letters, digits and basic punctuation in any script. | `src/http/schemas.js` |
| **Denial of service** | Rate limits: 120/min for the API, 12/min for AI routes and 30/min for place search. JSON bodies are capped at 32 KB (2 MB only for photo uploads). Collections have maximum sizes. Every upstream call has a timeout. | `src/http/middleware.js`, `src/services/http.js` |
| **Clickjacking and content injection** | helmet sets a strict CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), `X-Content-Type-Options`, a Referrer-Policy and HSTS. A Permissions-Policy limits access to geolocation and camera. | `src/http/middleware.js` |
| **Caching personal context** | API responses are sent with `Cache-Control: no-store`. The service worker never caches `/api`. | `src/http/middleware.js`, `public/sw.js` |
| **Leaking internals** | The error handler returns generic messages with no stack traces or upstream details. `x-powered-by` is disabled. | `src/http/middleware.js` |
| **Privacy** | The profile is stored only in the browser's localStorage. Photos are resized in the browser, which also strips EXIF/GPS data, analysed in memory and never stored. Community reports keep no user ID, and their locations are rounded to about 110 m. | `public/js/store.js`, `public/js/views/snap.js`, `src/services/reports.js` |
| **Vulnerable dependencies** | `npm audit --omit=dev --audit-level=high` runs in CI. zod was upgraded to v4 to fix GHSA-mrhx-c7xc-m3w5. | `.github/workflows/ci.yml` |

## Reporting

If you find a vulnerability, please open a private security advisory on the GitHub repository instead of a public issue.
