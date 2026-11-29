/**
 * Live trip session: GPS (watchPosition) or simulated movement along a path.
 * Each fix runs the shared engine: geofence step → alerts, and dose integration → Lung Meter.
 */
import { step, alertFor } from '/engine/geofence.js';
import { zonesAt } from '/engine/routes.js';
import { doseUg, toUnits } from '/engine/dose.js';
import { MODES, SETTINGS } from '/engine/constants.js';
import { trafficBoost } from '/engine/budget.js';
import { resample, haversine } from '/engine/geo.js';
import { istParts } from '/engine/time.js';

const TICK_MS = 250;

/**
 * @param {object} p
 * @param {number[][]} p.points path as [lat, lon] pairs
 * @param {string} p.mode travel mode id, or 'run'
 * @param {number} p.pm25 area PM2.5 now
 * @param {Array<import('/engine/types.js').Zone>} p.zones geofence zones
 * @param {number} p.minutes expected duration (for simulation pacing)
 * @param {boolean} p.simulate true = replay the path, false = live GPS
 * @param {(s: { pos: {lat: number, lon: number}, units: number, progress: number, zone: object|null, minutes: number }) => void} p.onTick
 * @param {(a: { title: string, body: string, tone: 'good'|'info'|'warn'|'bad', tag?: string }) => void} p.onAlert
 * @param {(s: { units: number, minutes: number }) => void} p.onEnd
 */
export function startTrip({ points, mode, pm25, zones, minutes, simulate, onTick, onAlert, onEnd }) {
  const isRun = mode === 'run';
  const m = MODES[mode] ?? { exposure: 1, activity: isRun ? 'running' : 'walking' };
  const hour = istParts().hour;
  let inside = new Set();
  let ug = 0;
  let elapsedMin = 0;
  let stopped = false;
  let timer = null;
  let watchId = null;
  let last = null;

  const concAt = (pos) => {
    const hits = zonesAt(pos, zones);
    if (isRun)
      return pm25 * (hits.some((z) => z.kind === 'park_edge') ? SETTINGS.park_edge : SETTINGS.park_inner);
    if (mode === 'metro') return pm25;
    const zoneFactor = hits.reduce((f, z) => Math.max(f, z.factor ?? 1.3), 1);
    return pm25 * SETTINGS.road * trafficBoost(hour) * zoneFactor;
  };

  function fix(pos, dtMin, progress) {
    if (stopped) return;
    ug += doseUg({ concentration: concAt(pos), activity: m.activity, minutes: dtMin, exposure: m.exposure });
    elapsedMin += dtMin;
    const s = step(pos, zones, inside);
    inside = s.inside;
    for (const z of s.entered) onAlert({ ...alertFor('enter', z, isRun ? 'run' : mode), tag: z.id });
    for (const z of s.exited) onAlert({ ...alertFor('exit', z, isRun ? 'run' : mode), tag: z.id });
    const current = zones.find((z) => inside.has(z.id));
    onTick({ pos, units: toUnits(ug), progress, zone: current ?? null, minutes: Math.round(elapsedMin) });
  }

  if (simulate) {
    const path = resample(
      points.map(([lat, lon]) => ({ lat, lon })),
      60,
    );
    const steps = Math.max(40, Math.min(240, path.length));
    const dtMin = minutes / steps;
    let i = 0;
    timer = setInterval(() => {
      const idx = Math.min(path.length - 1, Math.round((i / steps) * (path.length - 1)));
      fix(path[idx], dtMin, i / steps);
      i += 1;
      if (i > steps) stop();
    }, TICK_MS);
  } else if ('geolocation' in navigator) {
    const total =
      points.length > 1
        ? haversine(
            { lat: points[0][0], lon: points[0][1] },
            { lat: points.at(-1)[0], lon: points.at(-1)[1] },
          )
        : 1;
    watchId = navigator.geolocation.watchPosition(
      (g) => {
        const pos = { lat: g.coords.latitude, lon: g.coords.longitude };
        const now = performance.now();
        const dtMin = last ? (now - last) / 60000 : 0;
        last = now;
        const remaining = haversine(pos, { lat: points.at(-1)[0], lon: points.at(-1)[1] });
        fix(pos, dtMin, Math.max(0, Math.min(1, 1 - remaining / total)));
      },
      () =>
        onAlert({
          title: 'Location unavailable',
          body: 'Allow location access, or use Simulate.',
          tone: 'warn',
          tag: 'gps',
        }),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    onEnd({ units: toUnits(ug), minutes: Math.round(elapsedMin) });
  }

  return { stop };
}

/** A loop around a park that passes through its first road edge (for simulated runs). */
export function parkLoop(park, n = 48) {
  const edge = park.edges[0];
  const r = edge ? haversine(park, edge) : 400;
  const phase = edge
    ? Math.atan2(edge.lat - park.lat, (edge.lon - park.lon) * Math.cos((park.lat * Math.PI) / 180))
    : 0;
  const dLat = r / 111_320;
  const dLon = r / (111_320 * Math.cos((park.lat * Math.PI) / 180));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = phase + Math.PI + (i / n) * 2 * Math.PI;
    return [park.lat + dLat * Math.sin(a), park.lon + dLon * Math.cos(a)];
  });
}
