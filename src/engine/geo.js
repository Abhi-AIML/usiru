/** Geometry helpers on WGS84 coordinates. Points are { lat, lon }. */
import { BLR_BBOX } from './constants.js';

const R = 6_371_000; // Earth radius, metres
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** True when the point is inside the Bengaluru bounding box. */
export function inBengaluru({ lat, lon }) {
  return lat >= BLR_BBOX.minLat && lat <= BLR_BBOX.maxLat && lon >= BLR_BBOX.minLon && lon <= BLR_BBOX.maxLon;
}

/** Total length of a polyline in metres. */
export function pathLength(points) {
  let d = 0;
  for (let i = 1; i < points.length; i += 1) d += haversine(points[i - 1], points[i]);
  return d;
}

/**
 * Resample a polyline into points roughly `stepM` apart (keeps first and last).
 * Keeps scoring cost linear in route length, not in raw vertex count.
 */
export function resample(points, stepM = 400) {
  if (points.length < 2) return points.slice();
  const out = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const seg = haversine(a, b);
    let pos = stepM - carry;
    while (pos < seg) {
      const t = pos / seg;
      out.push({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });
      pos += stepM;
    }
    carry = (carry + seg) % stepM;
  }
  const last = points[points.length - 1];
  const tail = out[out.length - 1];
  if (tail.lat !== last.lat || tail.lon !== last.lon) out.push(last);
  return out;
}

/** Round coordinates to `dp` decimals (privacy + cache keys). 3dp ≈ 110 m. */
export const roundCoord = (n, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;
