/**
 * Road routing via the public OSRM server (returns up to 3 alternatives).
 * Falls back to a straight-line estimate so the feature never hard-fails in a demo.
 */
import { getJson } from './http.js';
import { haversine } from '../engine/geo.js';

const OSRM = 'https://router.project-osrm.org/route/v1/driving';
const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_POINTS = 400;

/** Thin a long polyline so we never ship thousands of vertices to the client. */
export function thin(points, max = MAX_POINTS) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

export function straightLine(from, to) {
  const d = haversine(from, to);
  return {
    id: 'direct',
    points: [from, to],
    distanceM: Math.round(d * 1.35),
    durationS: Math.round(((d * 1.35) / 1000 / 20) * 3600),
    estimated: true,
  };
}

/**
 * @param {{ fetch: typeof fetch, cache: import('./cache.js').TtlCache, userAgent: string, logger?: Console }} deps
 */
export function createRoutingService({ fetch: fetchImpl, cache, userAgent, logger = console }) {
  /**
   * @returns {Promise<Array<{ id: string, points: Array<{lat:number, lon:number}>, distanceM: number, durationS: number, estimated?: boolean }>>}
   */
  async function routes(from, to) {
    const key = `route:${from.lat.toFixed(4)},${from.lon.toFixed(4)}>${to.lat.toFixed(4)},${to.lon.toFixed(4)}`;
    try {
      return await cache.wrap(key, TTL_MS, async () => {
        const url = `${OSRM}/${from.lon},${from.lat};${to.lon},${to.lat}?alternatives=3&overview=full&geometries=geojson&steps=false`;
        const data = await getJson(fetchImpl, url, { service: 'osrm', headers: { 'User-Agent': userAgent } });
        if (data.code !== 'Ok' || !data.routes?.length) throw new Error(`osrm: ${data.code}`);
        return data.routes.map((r, i) => ({
          id: `r${i}`,
          points: thin(r.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }))),
          distanceM: Math.round(r.distance),
          durationS: Math.round(r.duration),
        }));
      });
    } catch (err) {
      logger.warn?.(`[routing] falling back to straight line: ${err.message}`);
      return [straightLine(from, to)];
    }
  }

  return { routes };
}
