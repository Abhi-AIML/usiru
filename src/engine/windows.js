/**
 * Time-window logic over an hourly forecast.
 * An hour record is { time: 'YYYY-MM-DDTHH:00', pm25, pm10?, blh?, wind? }.
 */
import { INVERSION_BLH_M, INVERSION_CALM_WIND, INVERSION_HOURS, INVERSION_PENALTY } from './constants.js';
import { bandFor } from './aqi.js';
import { hourOf } from './time.js';

/**
 * Inversion heuristic. Prefer boundary-layer height (BLH); fall back to calm early-morning air.
 * Cold, still Bengaluru winter mornings trap the night's pollution until the sun mixes it out.
 */
export function isInversion(h) {
  if (Number.isFinite(h.blh)) return h.blh < INVERSION_BLH_M;
  return Number.isFinite(h.wind) && h.wind < INVERSION_CALM_WIND && INVERSION_HOURS.includes(hourOf(h.time));
}

/** Effective PM2.5 for outdoor activity: inversion hours are penalised (pollution near the ground). */
export const effectivePm = (h) => h.pm25 * (isInversion(h) ? INVERSION_PENALTY : 1);

/** Adds hour, band id and inversion flag to each record (non-mutating). */
export function annotate(hours) {
  return hours.map((h) => ({
    ...h,
    hour: hourOf(h.time),
    band: bandFor(h.pm25).id,
    inversion: isInversion(h),
  }));
}

/**
 * Best non-overlapping windows of `durationH` consecutive hours, ranked by mean effective PM2.5.
 * @param {Array} hours forecast records (chronological)
 * @param {object} [opts]
 * @param {number} [opts.durationH=1]
 * @param {number} [opts.limit=3]
 * @param {(h:object)=>boolean} [opts.allow] filter on the window's first hour (e.g. daylight only)
 */
export function bestWindows(hours, { durationH = 1, limit = 3, allow = () => true } = {}) {
  const candidates = [];
  for (let i = 0; i + durationH <= hours.length; i += 1) {
    const slice = hours.slice(i, i + durationH);
    if (!allow(slice[0])) continue;
    const mean = slice.reduce((s, h) => s + effectivePm(h), 0) / durationH;
    candidates.push({
      startIndex: i,
      start: slice[0].time,
      end: slice[durationH - 1].time,
      meanPm25: mean,
      inversion: slice.some(isInversion),
    });
  }
  candidates.sort((a, b) => a.meanPm25 - b.meanPm25);
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= limit) break;
    const overlaps = picked.some((p) => Math.abs(p.startIndex - c.startIndex) < durationH);
    if (!overlaps) picked.push(c);
  }
  return picked.map(({ startIndex: _i, ...w }) => ({
    ...w,
    meanPm25: Math.round(w.meanPm25),
    band: bandFor(w.meanPm25).id,
  }));
}

/**
 * Contiguous stretches where PM2.5 stays at or below `threshold` – e.g. "air out the house 1–4 pm".
 */
export function cleanStretches(hours, threshold) {
  const out = [];
  let run = null;
  for (const h of hours) {
    if (h.pm25 <= threshold && !isInversion(h)) {
      run = run ?? { start: h.time, end: h.time, sum: 0, n: 0 };
      run.end = h.time;
      run.sum += h.pm25;
      run.n += 1;
    } else if (run) {
      out.push(run);
      run = null;
    }
  }
  if (run) out.push(run);
  return out.map((r) => ({ start: r.start, end: r.end, hours: r.n, meanPm25: Math.round(r.sum / r.n) }));
}

/** Records from `fromIso` (inclusive) for the next `count` hours. */
export function upcoming(hours, fromIso, count = 24) {
  const i = hours.findIndex((h) => h.time >= fromIso);
  return i === -1 ? [] : hours.slice(i, i + count);
}

/** PM2.5 at a given local hour on/after `fromIso`; falls back to the nearest known value. */
export function pmAt(hours, iso) {
  const exact = hours.find((h) => h.time === iso);
  if (exact) return exact.pm25;
  const after = hours.find((h) => h.time > iso);
  return (after ?? hours[hours.length - 1])?.pm25 ?? null;
}
