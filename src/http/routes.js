/** API routes. Thin: validate → call a core service → respond. */
import { Router } from 'express';
import { BANDS, bandFor } from '../engine/aqi.js';
import { annotate, cleanStretches } from '../engine/windows.js';
import { MODES } from '../engine/constants.js';
import { AREAS, HOTSPOTS, PARKS, allZones } from '../data/bengaluru.js';
import { REPORT_KINDS } from '../services/reports.js';
import { sliceForecast } from '../services/airQuality.js';
import { COMPONENT_TYPES } from '../ui/catalog.js';
import { HttpError, aiLimiter, geocodeLimiter, handle, validate } from './middleware.js';
import * as S from './schemas.js';

/**
 * @param {object} deps services + core modules
 */
export function createApiRouter({
  air,
  geocoder,
  reports,
  planner,
  mover,
  runner,
  snap,
  assistant,
  gemini,
  now = () => new Date(),
}) {
  const r = Router();

  r.get('/health', (_req, res) => res.json({ ok: true, ai: gemini.available }));

  r.get('/meta', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=3600');
    res.json({
      areas: AREAS,
      parks: PARKS,
      hotspots: HOTSPOTS,
      bands: BANDS.map(({ id, label, kn, max, advice }) => ({
        id,
        label,
        kn,
        max: Number.isFinite(max) ? max : null,
        advice,
      })),
      modes: Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.label])),
      reportKinds: Object.fromEntries(Object.entries(REPORT_KINDS).map(([k, v]) => [k, v.label])),
      components: COMPONENT_TYPES,
      ai: gemini.available,
    });
  });

  r.get(
    '/air',
    validate(S.airQuery, 'query'),
    handle(async (req, res) => {
      const forecast = await air.getForecast(req.valid);
      const s = sliceForecast(forecast.hours, now());
      const next24 = s.future.slice(0, 24);
      res.json({
        source: forecast.source,
        now: s.nowIso,
        current: { ...s.current, band: bandFor(s.current.pm25).id },
        next24: annotate(next24),
        cleanStretches: cleanStretches(next24, 45),
      });
    }),
  );

  r.get(
    '/geocode',
    geocodeLimiter,
    validate(S.geocodeQuery, 'query'),
    handle(async (req, res) => {
      res.json({ results: await geocoder.search(req.valid.q) });
    }),
  );

  r.post(
    '/plan',
    validate(S.planBody),
    handle(async (req, res) => {
      res.json(await planner.plan(req.valid));
    }),
  );

  r.post(
    '/routes',
    validate(S.routesBody),
    handle(async (req, res) => {
      res.json(await mover.plan(req.valid));
    }),
  );

  r.get('/zones', (_req, res) => res.json({ zones: allZones(reports.zones()) }));

  r.get(
    '/run',
    validate(S.runQuery, 'query'),
    handle(async (req, res) => {
      res.json(await runner.radar(req.valid));
    }),
  );

  r.post(
    '/run/crew',
    aiLimiter,
    validate(S.crewBody),
    handle(async (req, res) => {
      res.json(await runner.crew(req.valid));
    }),
  );

  r.post(
    '/run/report',
    validate(S.runReportBody),
    handle(async (req, res) => {
      const out = await runner.report(req.valid);
      if (!out) throw new HttpError(404, 'Unknown park');
      res.json(out);
    }),
  );

  r.post(
    '/snap',
    aiLimiter,
    validate(S.snapBody),
    handle(async (req, res) => {
      res.json(await snap.analyze(req.valid));
    }),
  );

  r.get('/reports', (_req, res) => res.json({ reports: reports.list() }));

  r.post(
    '/reports',
    validate(S.reportBody),
    handle(async (req, res) => {
      res.status(201).json(snap.manual(req.valid));
    }),
  );

  r.post(
    '/chat',
    aiLimiter,
    validate(S.chatBody),
    handle(async (req, res) => {
      res.json(await assistant.answer(req.valid));
    }),
  );

  r.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
  return r;
}
