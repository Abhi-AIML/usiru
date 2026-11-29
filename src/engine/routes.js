/**
 * Route exposure scoring. A route is a polyline + distance + free-flow duration (from OSRM).
 * We resample it, apply traffic, hotspot zones and the travel mode, and integrate inhaled dose.
 */
import { BREATHING_RATE, MAX_CONGESTION_DELAY, MODES, SETTINGS, TRAFFIC_INDEX } from './constants.js';
import { bandIndex } from './aqi.js';
import { trafficBoost } from './budget.js';
import { haversine, resample } from './geo.js';
import { round, toCigarettes, toUnits } from './dose.js';

/** Zones containing a point. Zone: { id, name, lat, lon, radiusM, factor, kind }. */
export function zonesAt(point, zones) {
  return zones.filter((z) => haversine(point, z) <= z.radiusM);
}

/** Door-to-door minutes for a mode, from road distance and free-flow time. */
export function tripMinutes({ distanceM, durationS, mode, hour }) {
  const m = MODES[mode];
  if (!m) throw new RangeError(`unknown mode: ${mode}`);
  if (m.kmh) return Math.round((distanceM / 1000 / m.kmh) * 60 + (mode === 'metro' ? 14 : 0));
  return Math.round((durationS / 60) * m.speedFactor * (1 + MAX_CONGESTION_DELAY * TRAFFIC_INDEX[hour]));
}

/**
 * Score one route.
 * @param {object} route { points: [{lat, lon}], distanceM, durationS }
 * @param {object} ctx { pm25, hour, mode, zones }
 */
export function scoreRoute(route, { pm25, hour, mode, zones = [] }) {
  const m = MODES[mode];
  if (!m) throw new RangeError(`unknown mode: ${mode}`);
  const minutes = tripMinutes({ ...route, mode, hour });
  const samples = resample(route.points, 300);
  const segCount = Math.max(1, samples.length - 1);
  const minPerSeg = minutes / segCount;
  const rate = BREATHING_RATE[m.activity];
  const isRoad = mode !== 'metro';
  const hit = new Map();
  const segments = [];
  let ug = 0;

  for (let i = 0; i < segCount; i += 1) {
    const a = samples[i];
    const b = samples[i + 1] ?? a;
    const mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
    let zoneFactor = 1;
    for (const z of isRoad ? zonesAt(mid, zones) : []) {
      zoneFactor = Math.max(zoneFactor, z.factor);
      hit.set(z.id, z);
    }
    const ambient = pm25 * (isRoad ? SETTINGS.road * trafficBoost(hour) : 1) * zoneFactor;
    ug += ambient * m.exposure * rate * (minPerSeg / 60);
    const level = bandIndex(ambient);
    const last = segments[segments.length - 1];
    if (last && last.level === level) last.points.push([b.lat, b.lon]);
    else
      segments.push({
        level,
        points: [
          [a.lat, a.lon],
          [b.lat, b.lon],
        ],
      });
  }

  const km = route.distanceM / 1000;
  return {
    minutes,
    km: round(km, 1),
    doseUg: Math.round(ug),
    units: toUnits(ug),
    cigarettes: toCigarettes(ug),
    co2Kg: round(km * m.co2PerKm, 2),
    hotspots: [...hit.values()].map((z) => ({ id: z.id, name: z.name, kind: z.kind })),
    segments,
  };
}

/**
 * Compare departure hours for the same route + mode.
 * @param {{ points: Array<{lat: number, lon: number}>, distanceM: number, durationS: number }} route
 * @param {object} opts
 * @param {string} opts.mode
 * @param {import('./types.js').Zone[]} opts.zones
 * @param {number} opts.startHour
 * @param {(hour: number) => number} opts.pmForHour PM2.5 at a given local hour
 * @param {number[]} [opts.offsets] hours relative to startHour
 */
export function compareDepartures(route, { mode, zones, startHour, pmForHour, offsets = [0, 1, 2] }) {
  return offsets
    .map((dh) => startHour + dh)
    .filter((h) => h >= 0 && h <= 23)
    .map((hour) => {
      const s = scoreRoute(route, { pm25: pmForHour(hour), hour, mode, zones });
      return { hour, minutes: s.minutes, units: s.units };
    });
}

/**
 * Rank scored options: label the fastest, the cleanest and give each a delta vs fastest.
 * Extra fields on each option (kind, mode, points…) are preserved.
 * @template {{ id: string, score: { minutes: number, units: number } }} T
 * @param {T[]} options
 * @returns {Array<T & { fastest: boolean, cleanest: boolean, deltaPct: number, extraMin: number }>}
 */
export function rankOptions(options) {
  if (!options.length) return [];
  const fastest = options.reduce((a, b) => (b.score.minutes < a.score.minutes ? b : a));
  const cleanest = options.reduce((a, b) => (b.score.units < a.score.units ? b : a));
  return options
    .map((o) => ({
      ...o,
      fastest: o === fastest,
      cleanest: o === cleanest,
      deltaPct: fastest.score.units
        ? Math.round(((o.score.units - fastest.score.units) / fastest.score.units) * 100)
        : 0,
      extraMin: o.score.minutes - fastest.score.minutes,
    }))
    .sort((a, b) => a.score.units - b.score.units);
}
