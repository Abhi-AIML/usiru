/**
 * Breath Routes: road alternatives (OSRM) + a metro estimate, scored by inhaled dose.
 */
import { rankOptions, scoreRoute, compareDepartures } from '../engine/routes.js';
import { doseUg, toUnits, toCigarettes, round } from '../engine/dose.js';
import { haversine } from '../engine/geo.js';
import { istParts } from '../engine/time.js';
import { SETTINGS } from '../engine/constants.js';
import { trafficBoost } from '../engine/budget.js';
import { allZones } from '../data/bengaluru.js';
import { sliceForecast } from '../services/airQuality.js';

const METRO_MIN_KM = 3;
const WALK_LEG_MIN = 8;

/**
 * Metro + walk estimate. We do not have a metro network graph, so this is a labelled estimate:
 * ride at metro speed for ~1.2× the straight-line distance plus two 8-minute walking legs.
 */
export function metroEstimate(from, to, { pm25, hour }) {
  const km = (haversine(from, to) / 1000) * 1.2;
  const ride = scoreRoute(
    { points: [from, to], distanceM: km * 1000, durationS: 0 },
    { pm25, hour, mode: 'metro', zones: [] },
  );
  const walkUg = doseUg({
    concentration: pm25 * SETTINGS.road * trafficBoost(hour),
    activity: 'walking',
    minutes: WALK_LEG_MIN * 2,
  });
  const ug = ride.doseUg + walkUg;
  return {
    ...ride,
    minutes: ride.minutes + WALK_LEG_MIN * 2,
    doseUg: Math.round(ug),
    units: toUnits(ug),
    cigarettes: toCigarettes(ug),
    co2Kg: round(ride.co2Kg, 2),
  };
}

/**
 * @param {{ air, routing, reports, now?: () => Date }} deps
 */
export function createMover({ air, routing, reports, now = () => new Date() }) {
  async function plan({ from, to, mode, departHour }) {
    const [roads, forecast] = await Promise.all([routing.routes(from, to), air.getForecast(from)]);
    const s = sliceForecast(forecast.hours, now());
    const hour = departHour ?? istParts(now()).hour;
    const pmForHour = (h) => s.day[Math.min(23, Math.max(0, h))].pm25;
    const zones = allZones(reports.zones());
    const pm25 = pmForHour(hour);

    /** @type {Array<{ id: string, kind: 'road'|'metro', mode: string, estimated: boolean, points: number[][], score: ReturnType<typeof scoreRoute> }>} */
    const options = roads.map((r) => ({
      id: r.id,
      kind: 'road',
      mode,
      estimated: Boolean(r.estimated),
      points: r.points.map((p) => [p.lat, p.lon]),
      score: scoreRoute(r, { pm25, hour, mode, zones }),
    }));
    if (mode !== 'metro' && haversine(from, to) / 1000 >= METRO_MIN_KM) {
      options.push({
        id: 'metro',
        kind: 'metro',
        mode: 'metro',
        estimated: true,
        points: [
          [from.lat, from.lon],
          [to.lat, to.lon],
        ],
        score: metroEstimate(from, to, { pm25, hour }),
      });
    }

    const ranked = rankOptions(options).map((o) => ({
      ...o,
      title:
        o.kind === 'metro'
          ? 'Metro + walk'
          : o.cleanest && o.fastest
            ? 'Fastest & cleanest'
            : o.cleanest
              ? 'Usiru route'
              : o.fastest
                ? 'Fastest'
                : 'Alternative',
    }));

    const fastestRoad = roads.reduce((a, b) => (b.durationS < a.durationS ? b : a));
    const departures = compareDepartures(fastestRoad, {
      mode,
      zones,
      startHour: hour,
      pmForHour,
      offsets: [-1, 0, 1, 2],
    });
    const bestDeparture = departures.reduce((a, b) => (b.units < a.units ? b : a));

    return {
      options: ranked,
      departures,
      bestDeparture,
      hour,
      pm25: Math.round(pm25),
      zones: zones.map(({ id, name, kind, lat, lon, radiusM }) => ({ id, name, kind, lat, lon, radiusM })),
      meta: { forecast: forecast.source, routing: roads[0]?.estimated ? 'estimate' : 'osrm' },
    };
  }

  return { plan };
}
