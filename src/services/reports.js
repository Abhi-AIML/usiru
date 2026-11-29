/**
 * Community air reports ("Namma Air Watch"). In-memory, self-expiring, privacy-first:
 * no photos, no user ids, locations rounded to ~110 m. Reports become geofence zones.
 */
import { randomUUID } from 'node:crypto';
import { roundCoord } from '../engine/geo.js';

export const REPORT_KINDS = Object.freeze({
  garbage_burning: { label: 'Garbage burning', ttlH: 3, zoneKind: 'burning' },
  construction_dust: { label: 'Construction dust', ttlH: 48, zoneKind: 'construction' },
  road_dust: { label: 'Road dust', ttlH: 24, zoneKind: 'dust' },
  vehicle_exhaust: { label: 'Heavy exhaust / jam', ttlH: 2, zoneKind: 'junction' },
  industrial: { label: 'Industrial smoke', ttlH: 12, zoneKind: 'industrial' },
  other: { label: 'Other pollution', ttlH: 6, zoneKind: 'dust' },
});

/**
 * @param {{ now?: () => number, max?: number }} [opts]
 */
export function createReportStore({ now = Date.now, max = 500 } = {}) {
  /** @type {Array<{id:string, kind:string, severity:number, lat:number, lon:number, createdAt:number, expiresAt:number}>} */
  let items = [];

  const prune = () => {
    const t = now();
    items = items.filter((r) => r.expiresAt > t);
  };

  function add({ lat, lon, kind, severity }) {
    const spec = REPORT_KINDS[kind] ?? REPORT_KINDS.other;
    const t = now();
    const report = {
      id: randomUUID(),
      kind: kind in REPORT_KINDS ? kind : 'other',
      severity,
      lat: roundCoord(lat),
      lon: roundCoord(lon),
      createdAt: t,
      expiresAt: t + spec.ttlH * 3_600_000,
    };
    prune();
    items.push(report);
    if (items.length > max) items = items.slice(-max);
    return report;
  }

  function list() {
    prune();
    const t = now();
    return items.map((r) => ({
      ...r,
      label: REPORT_KINDS[r.kind].label,
      ageMin: Math.round((t - r.createdAt) / 60_000),
    }));
  }

  /** Reports as geofence zones. Severity 1-5 → factor 1.2-1.6; fresher = stronger. */
  function zones() {
    return list().map((r) => ({
      id: `report-${r.id}`,
      name: `${r.label} (reported ${r.ageMin < 60 ? `${r.ageMin} min` : `${Math.round(r.ageMin / 60)} h`} ago)`,
      kind: REPORT_KINDS[r.kind].zoneKind,
      lat: r.lat,
      lon: r.lon,
      radiusM: 250,
      factor: 1.1 + r.severity * 0.1,
      community: true,
    }));
  }

  return { add, list, zones };
}
