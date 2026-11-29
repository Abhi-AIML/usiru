/**
 * Place search: local Bengaluru gazetteer first (instant, offline), then Nominatim
 * bounded to the city, throttled to 1 request/second per its usage policy.
 */
import { getJson } from './http.js';
import { AREAS, PARKS } from '../data/bengaluru.js';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const TTL_MS = 24 * 60 * 60 * 1000;
const VIEWBOX = '77.3,13.25,77.9,12.7';

const LOCAL = [
  ...AREAS.map((a) => ({ name: a.name, lat: a.lat, lon: a.lon, kind: 'area' })),
  ...PARKS.map((p) => ({ name: p.name, lat: p.lat, lon: p.lon, kind: 'park' })),
];

export function searchLocal(q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  return LOCAL.filter((p) => p.name.toLowerCase().includes(needle)).slice(0, 5);
}

/**
 * @param {{ fetch: typeof fetch, cache: import('./cache.js').TtlCache, userAgent: string, minIntervalMs?: number, logger?: Console }} deps
 */
export function createGeocoder({
  fetch: fetchImpl,
  cache,
  userAgent,
  minIntervalMs = 1100,
  logger = console,
}) {
  let nextSlot = 0;
  const throttle = async () => {
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    nextSlot = Math.max(now, nextSlot) + minIntervalMs;
    if (wait) await new Promise((r) => setTimeout(r, wait));
  };

  async function search(q) {
    const local = searchLocal(q);
    if (local.length >= 3 || q.trim().length < 3) return local;
    const key = `geo:${q.trim().toLowerCase()}`;
    try {
      const remote = await cache.wrap(key, TTL_MS, async () => {
        await throttle();
        const url = `${NOMINATIM}?format=jsonv2&limit=5&countrycodes=in&bounded=1&viewbox=${VIEWBOX}&q=${encodeURIComponent(q)}`;
        const data = await getJson(fetchImpl, url, {
          service: 'nominatim',
          headers: { 'User-Agent': userAgent, 'Accept-Language': 'en' },
        });
        return data.map((r) => ({
          name: r.display_name.split(',').slice(0, 2).join(','),
          lat: Number(r.lat),
          lon: Number(r.lon),
          kind: 'place',
        }));
      });
      const seen = new Set(local.map((l) => l.name));
      return [...local, ...remote.filter((r) => !seen.has(r.name))].slice(0, 6);
    } catch (err) {
      logger.warn?.(`[geocode] ${err.message}`);
      return local;
    }
  }

  return { search };
}
