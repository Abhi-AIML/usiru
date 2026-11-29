/**
 * Usiru Run: rank park × time slots, intensity advice, post-run report and crew planning.
 * Park: { id, name, lat, lon, green (0-1), roadExposure (0-1), opens, closes, loopKm }.
 */
import { BREATHING_RATE, INVERSION_PENALTY, MODES, SETTINGS, TRAFFIC_INDEX } from './constants.js';
import { bandFor, bandIndex } from './aqi.js';
import { doseUg, round, toUnits } from './dose.js';
import { dateOf, hourOf } from './time.js';
import { haversine } from './geo.js';
import { isInversion } from './windows.js';
import { trafficBoost } from './budget.js';

export const RUN_HOURS = Object.freeze([5, 6, 7, 8, 9, 16, 17, 18, 19]);
const ROAD_DETOUR = 1.3; // straight-line → road distance
const TRIP_KMH = 22;

/** Concentration a runner breathes inside a park at a given hour. */
export function parkConcentration(park, rec) {
  const hour = hourOf(rec.time);
  const edgeLeak = park.roadExposure * TRAFFIC_INDEX[hour] * 0.5;
  const greenRelief = park.green * 0.1;
  const factor = Math.max(0.5, SETTINGS.park_inner + edgeLeak - greenRelief);
  return rec.pm25 * factor * (isInversion(rec) ? INVERSION_PENALTY : 1);
}

/** Dose of getting to the park and back (two trips). */
export function tripDoseUg(origin, park, rec, mode = 'two_wheeler') {
  if (!origin) return 0;
  const hour = hourOf(rec.time);
  const km = (haversine(origin, park) / 1000) * ROAD_DETOUR;
  const m = MODES[mode] ?? MODES.two_wheeler;
  if (km < 1.2)
    return doseUg({
      concentration: rec.pm25 * SETTINGS.road,
      activity: 'walking',
      minutes: (km / 4.5) * 60 * 2,
    });
  const minutes = (km / TRIP_KMH) * 60 * 2;
  return (
    rec.pm25 * SETTINGS.road * trafficBoost(hour) * m.exposure * BREATHING_RATE[m.activity] * (minutes / 60)
  );
}

/**
 * Intensity advice from the PM2.5 a runner will breathe. Sensitive runners shift one band stricter.
 * @param {number} pm25 µg/m³ on the paths
 * @param {boolean} [sensitive]
 * @returns {{ level: 'hard'|'steady'|'easy'|'indoors', label: string, activity: import('./types.js').BreathingActivity }}
 */
export function intensityAdvice(pm25, sensitive = false) {
  const idx = Math.min(5, bandIndex(pm25) + (sensitive ? 1 : 0));
  if (idx === 0) return { level: 'hard', label: 'Intervals OK', activity: 'intervals' };
  if (idx === 1) return { level: 'steady', label: 'Steady pace', activity: 'running' };
  if (idx === 2) return { level: 'easy', label: 'Easy & shorter', activity: 'easy_run' };
  return { level: 'indoors', label: 'Treadmill / indoors', activity: 'easy_run' };
}

const open = (park, hour) => hour >= park.opens && hour < park.closes;

/**
 * Rank run slots across parks for the forecast horizon.
 * @param {object} p
 * @param {ReadonlyArray<import('./types.js').Park>} p.parks
 * @param {import('./types.js').HourRecord[]} p.hours forecast records (already filtered to the future)
 * @param {{lat:number, lon:number}} [p.origin]
 * @param {number} [p.minutes=45]
 * @param {number} [p.limit=3] how many slots to return
 * @param {boolean} [p.sensitive=false]
 * @param {string} [p.mode] how the runner gets to the park
 */
export function rankRunSlots({
  parks,
  hours,
  origin,
  minutes = 45,
  sensitive = false,
  mode = 'two_wheeler',
  limit = 3,
}) {
  const slots = [];
  for (const rec of hours) {
    const hour = hourOf(rec.time);
    if (!RUN_HOURS.includes(hour)) continue;
    for (const park of parks) {
      if (!open(park, hour)) continue;
      const conc = parkConcentration(park, rec);
      const advice = intensityAdvice(conc, sensitive);
      const runUg = doseUg({ concentration: conc, activity: advice.activity, minutes });
      const tripUg = tripDoseUg(origin, park, rec, mode);
      slots.push({
        parkId: park.id,
        parkName: park.name,
        time: rec.time,
        pm25: Math.round(conc),
        band: bandFor(conc).id,
        inversion: isInversion(rec),
        advice,
        runUnits: toUnits(runUg),
        tripUnits: toUnits(tripUg),
        totalUnits: toUnits(runUg + tripUg),
      });
    }
  }
  slots.sort((a, b) => a.totalUnits - b.totalUnits);
  // Prefer variety: distinct parks AND distinct times first, then relax the time rule.
  const best = [];
  const usedParks = new Set();
  const usedTimes = new Set();
  for (const distinctTime of [true, false]) {
    for (const s of slots) {
      if (best.length >= limit) break;
      if (usedParks.has(s.parkId) || (distinctTime && usedTimes.has(s.time))) continue;
      usedParks.add(s.parkId);
      usedTimes.add(s.time);
      best.push(s);
    }
  }
  best.sort((a, b) => a.totalUnits - b.totalUnits);
  const worst = slots.length ? slots[slots.length - 1] : null;
  return { best, avoid: worst && !best.includes(worst) ? worst : null, considered: slots.length };
}

/** Is the earliest morning slot actually worse than a slightly later one? (the inversion insight) */
export function inversionInsight(hours) {
  const byDay = new Map();
  for (const rec of hours) {
    const hour = hourOf(rec.time);
    if (hour < 5 || hour > 9) continue;
    const day = dateOf(rec.time);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(rec);
  }
  for (const [day, recs] of byDay) {
    const early = recs.find((r) => r.time.endsWith('T05:00') || r.time.endsWith('T06:00'));
    const later = recs
      .filter((r) => r.time > (early?.time ?? ''))
      .sort(
        (a, b) =>
          a.pm25 * (isInversion(a) ? INVERSION_PENALTY : 1) -
          b.pm25 * (isInversion(b) ? INVERSION_PENALTY : 1),
      )[0];
    if (early && later && isInversion(early) && !isInversion(later)) {
      const e = early.pm25 * INVERSION_PENALTY;
      if (later.pm25 < e)
        return {
          day,
          earlyTime: early.time,
          betterTime: later.time,
          earlyPm: Math.round(e),
          betterPm: Math.round(later.pm25),
        };
    }
  }
  return null;
}

/**
 * Post-run report: your run vs the same effort on an arterial road at 9 am.
 * @param {object} p { park, rec (hour record of the run), minutes, km, peakRec (9 am record) }
 */
export function runReport({ park, rec, minutes, km, peakRec }) {
  const conc = parkConcentration(park, rec);
  const ug = doseUg({ concentration: conc, activity: 'running', minutes });
  const orrConc = (peakRec ?? rec).pm25 * SETTINGS.arterial * trafficBoost(9);
  const orrUg = doseUg({ concentration: orrConc, activity: 'running', minutes });
  return {
    units: toUnits(ug),
    orrUnits: toUnits(orrUg),
    savedPct: Math.round((1 - ug / orrUg) * 100),
    pace: km ? round(minutes / km, 1) : null,
    pm25: Math.round(conc),
  };
}

/**
 * Crew Call: the park + slot with the lowest total dose summed across every member's trip.
 * @param {object} p
 * @param {ReadonlyArray<import('./types.js').Park>} p.parks
 * @param {import('./types.js').HourRecord[]} p.hours
 * @param {Array<{lat: number, lon: number}>} p.members where each runner starts from
 * @param {number} [p.minutes=45]
 * @param {boolean} [p.sensitive=false]
 */
export function crewCall({ parks, hours, members, minutes = 45, sensitive = false }) {
  let best = null;
  for (const rec of hours) {
    const hour = hourOf(rec.time);
    if (!RUN_HOURS.includes(hour) || hour > 8) continue; // crew runs are mornings
    for (const park of parks) {
      if (!open(park, hour)) continue;
      const conc = parkConcentration(park, rec);
      const advice = intensityAdvice(conc, sensitive);
      const runUg = doseUg({ concentration: conc, activity: advice.activity, minutes });
      const perMember = members.map((m) => toUnits(runUg + tripDoseUg(m, park, rec)));
      const total = perMember.reduce((s, u) => s + u, 0);
      if (!best || total < best.total) {
        best = {
          parkId: park.id,
          parkName: park.name,
          time: rec.time,
          pm25: Math.round(conc),
          band: bandFor(conc).id,
          advice,
          perMember,
          total: round(total, 1),
        };
      }
    }
  }
  return best;
}
