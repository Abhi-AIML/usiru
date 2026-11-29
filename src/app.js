/**
 * Composition root. `createApp` wires services → core → HTTP and accepts overrides,
 * so tests inject fakes (no network, no keys) and production uses real adapters.
 */
import express from 'express';
import compression from 'compression';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TtlCache } from './services/cache.js';
import { createAirService } from './services/airQuality.js';
import { createRoutingService } from './services/routing.js';
import { createGeocoder } from './services/geocode.js';
import { createGemini } from './services/gemini.js';
import { createReportStore } from './services/reports.js';
import { createPlanner } from './core/planner.js';
import { createMover } from './core/mover.js';
import { createRunner } from './core/runner.js';
import { createSnap } from './core/snap.js';
import { createAssistant } from './core/assistant.js';
import { createApiRouter } from './http/routes.js';
import {
  apiLimiter,
  errorHandler,
  jsonBody,
  noStore,
  permissionsPolicy,
  securityHeaders,
} from './http/middleware.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Dependencies the composition root accepts. Tests pass fakes through `overrides`.
 * @typedef {object} AppOptions
 * @property {ReturnType<import('./config.js').loadConfig>} config
 * @property {Record<string, any>} [overrides] replace any service by name (air, routing, gemini, …)
 * @property {typeof fetch} [fetchImpl] HTTP client for upstream services
 * @property {Console} [logger]
 * @property {() => Date} [now] clock (injectable for deterministic tests)
 */

/**
 * Build every service and core module.
 * @param {AppOptions} opts
 */
export function createServices({
  config,
  overrides = {},
  fetchImpl = fetch,
  logger = console,
  now = () => new Date(),
}) {
  const cache = overrides.cache ?? new TtlCache({ max: 1000 });
  const air = overrides.air ?? createAirService({ fetch: fetchImpl, cache, now, logger });
  const routing =
    overrides.routing ??
    createRoutingService({ fetch: fetchImpl, cache, userAgent: config.userAgent, logger });
  const geocoder =
    overrides.geocoder ?? createGeocoder({ fetch: fetchImpl, cache, userAgent: config.userAgent, logger });
  const gemini =
    overrides.gemini ??
    createGemini({ apiKey: config.geminiKey, model: config.geminiModel, fetch: fetchImpl, logger });
  const reports = overrides.reports ?? createReportStore();
  return {
    air,
    routing,
    geocoder,
    gemini,
    reports,
    now,
    planner: createPlanner({ air, gemini, cache, now, logger }),
    mover: createMover({ air, routing, reports, now }),
    runner: createRunner({ air, gemini, now, logger }),
    snap: createSnap({ gemini, reports, logger }),
    assistant: createAssistant({ air, gemini, now, logger }),
  };
}

/**
 * Build the Express app (and expose its services for tests).
 * @param {AppOptions} opts
 */
export function createApp({ config, overrides, fetchImpl, logger = console, now }) {
  const services = createServices({ config, overrides, fetchImpl, logger, now });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Render's proxy: rate-limit by real client IP

  app.use(securityHeaders({ isProd: config.isProd }));
  app.use(permissionsPolicy);
  app.use(compression());

  const staticOpts = (maxAge) => ({ maxAge, etag: true, index: 'index.html' });
  app.use('/engine', express.static(path.join(root, 'src/engine'), staticOpts('1h')));
  app.use('/vendor/leaflet', express.static(path.join(root, 'node_modules/leaflet/dist'), staticOpts('7d')));
  app.use(express.static(path.join(root, 'public'), staticOpts(config.isProd ? '1h' : 0)));

  app.use('/api', apiLimiter, noStore, jsonBody, createApiRouter(services));
  app.use(errorHandler(logger));
  return { app, services };
}
