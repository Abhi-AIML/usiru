/**
 * Air-quality + weather forecast from Open-Meteo (free, no key).
 * Merges PM2.5/PM10/NO₂/O₃ with wind and boundary-layer height (for inversion detection).
 * Falls back to a clearly-labelled typical Bengaluru profile if the API is unreachable.
 */
import { getJson } from './http.js';
import { istParts } from '../engine/time.js';

const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const WX_URL = 'https://api.open-meteo.com/v1/forecast';
const TTL_MS = 30 * 60 * 1000;
const CELL = 0.1; // the CAMS global model is coarse, so ~10 km cells share a cache entry

/** Typical Bengaluru winter diurnal PM2.5 shape (µg/m³), used only when live data fails. */
export const TYPICAL_BLR = Object.freeze([
  48, 46, 45, 44, 46, 52, 60, 66, 70, 66, 56, 46, 40, 36, 34, 35, 40, 50, 60, 64, 62, 58, 54, 50,
]);

const cellKey = (lat, lon) =>
  `${(Math.round(lat / CELL) * CELL).toFixed(1)},${(Math.round(lon / CELL) * CELL).toFixed(1)}`;

/** Build a synthetic forecast (yesterday → +2 days). */
export function estimateForecast(now = new Date()) {
  const hours = [];
  for (let d = -1; d <= 2; d += 1) {
    const { date } = istParts(new Date(now.getTime() + d * 86_400_000));
    for (let h = 0; h < 24; h += 1) {
      hours.push({
        time: `${date}T${String(h).padStart(2, '0')}:00`,
        pm25: TYPICAL_BLR[h],
        pm10: Math.round(TYPICAL_BLR[h] * 1.9),
        no2: null,
        o3: null,
        blh: null,
        wind: h < 8 ? 1.2 : 2.8,
        temp: null,
      });
    }
  }
  return hours;
}

/** Merge Open-Meteo AQ + weather payloads into hour records, dropping hours without PM2.5. */
export function mergeHourly(aq, wx) {
  const t = aq?.hourly?.time ?? [];
  const wxIndex = new Map((wx?.hourly?.time ?? []).map((time, i) => [time, i]));
  const out = [];
  for (let i = 0; i < t.length; i += 1) {
    const pm25 = aq.hourly.pm2_5?.[i];
    if (!Number.isFinite(pm25)) continue;
    const j = wxIndex.get(t[i]);
    const w = (k) => (j === undefined ? null : (wx.hourly[k]?.[j] ?? null));
    out.push({
      time: t[i],
      pm25: Math.round(pm25 * 10) / 10,
      pm10: aq.hourly.pm10?.[i] ?? null,
      no2: aq.hourly.nitrogen_dioxide?.[i] ?? null,
      o3: aq.hourly.ozone?.[i] ?? null,
      blh: w('boundary_layer_height'),
      wind: w('wind_speed_10m'),
      temp: w('temperature_2m'),
    });
  }
  return out;
}

/**
 * @param {{ fetch: typeof fetch, cache: import('./cache.js').TtlCache, now?: () => Date, logger?: Console }} deps
 */
export function createAirService({ fetch: fetchImpl, cache, now = () => new Date(), logger = console }) {
  async function fetchLive(lat, lon) {
    const common = `latitude=${lat}&longitude=${lon}&timezone=Asia%2FKolkata&past_days=1&forecast_days=3`;
    const aqP = getJson(fetchImpl, `${AQ_URL}?${common}&hourly=pm2_5,pm10,nitrogen_dioxide,ozone`, {
      service: 'open-meteo-aq',
    });
    const wxP = getJson(
      fetchImpl,
      `${WX_URL}?${common}&hourly=wind_speed_10m,temperature_2m,boundary_layer_height&wind_speed_unit=ms`,
      { service: 'open-meteo-wx' },
    )
      .catch(() =>
        getJson(fetchImpl, `${WX_URL}?${common}&hourly=wind_speed_10m,temperature_2m&wind_speed_unit=ms`, {
          service: 'open-meteo-wx',
        }),
      )
      .catch(() => null); // weather is optional: inversion falls back to heuristics
    const [aq, wx] = await Promise.all([aqP, wxP]);
    const hours = mergeHourly(aq, wx);
    if (hours.length < 48) throw new Error('forecast too short');
    return hours;
  }

  /**
   * @returns {Promise<{ source: 'open-meteo'|'estimate', hours: Array, fetchedAt: string }>}
   */
  async function getForecast({ lat, lon }) {
    const key = `air:${cellKey(lat, lon)}`;
    try {
      return await cache.wrap(key, TTL_MS, async () => {
        const [cLat, cLon] = cellKey(lat, lon).split(',').map(Number);
        const hours = await fetchLive(cLat, cLon);
        return { source: 'open-meteo', hours, fetchedAt: now().toISOString() };
      });
    } catch (err) {
      logger.warn?.(`[air] live forecast failed, using estimate: ${err.message}`);
      return { source: 'estimate', hours: estimateForecast(now()), fetchedAt: now().toISOString() };
    }
  }

  return { getForecast };
}

/**
 * Slice a forecast for "today" (24 records, gaps filled from the typical profile) and "from now".
 */
export function sliceForecast(hours, date = new Date()) {
  const { date: today, iso } = istParts(date);
  const byTime = new Map(hours.map((h) => [h.time, h]));
  const day = Array.from({ length: 24 }, (_, h) => {
    const time = `${today}T${String(h).padStart(2, '0')}:00`;
    return (
      byTime.get(time) ?? { time, pm25: TYPICAL_BLR[h], pm10: null, blh: null, wind: null, estimated: true }
    );
  });
  const future = hours.filter((h) => h.time >= iso);
  const current = byTime.get(iso) ?? future[0] ?? day[istParts(date).hour];
  return { today, nowIso: iso, day, future, current };
}
