import { describe, expect, it } from 'vitest';
import { compareDepartures, rankOptions, scoreRoute, tripMinutes, zonesAt } from '../../src/engine/routes.js';
import {
  crewCall,
  intensityAdvice,
  inversionInsight,
  parkConcentration,
  rankRunSlots,
  runReport,
} from '../../src/engine/run.js';
import { alertFor, step } from '../../src/engine/geofence.js';
import { HOTSPOTS, PARKS, allZones } from '../../src/data/bengaluru.js';
import { makeDay, winterPm } from '../fixtures.js';

const silk = HOTSPOTS.find((h) => h.id === 'silk-board');
// Koramangala → HSR straight through Silk Board, and a detour avoiding it.
const viaSilk = {
  points: [
    { lat: 12.9352, lon: 77.6245 },
    { lat: 12.9177, lon: 77.6233 },
    { lat: 12.9116, lon: 77.6474 },
  ],
  distanceM: 5200,
  durationS: 900,
};
const detour = {
  points: [
    { lat: 12.9352, lon: 77.6245 },
    { lat: 12.93, lon: 77.645 },
    { lat: 12.9116, lon: 77.6474 },
  ],
  distanceM: 5600,
  durationS: 960,
};

describe('route scoring', () => {
  const ctx = { pm25: 60, hour: 9, mode: 'two_wheeler', zones: HOTSPOTS };

  it('detects hotspots crossed and colours segments', () => {
    const s = scoreRoute(viaSilk, ctx);
    expect(s.hotspots.map((h) => h.id)).toContain('silk-board');
    expect(s.segments.length).toBeGreaterThan(0);
    expect(s.units).toBeGreaterThan(0);
  });

  it('avoiding Silk Board lowers dose despite longer distance', () => {
    expect(scoreRoute(detour, ctx).units).toBeLessThan(scoreRoute(viaSilk, ctx).units);
  });

  it('closed car on recirc beats a two-wheeler on the same road', () => {
    expect(scoreRoute(viaSilk, { ...ctx, mode: 'car_ac' }).units).toBeLessThan(
      scoreRoute(viaSilk, ctx).units,
    );
  });

  it('peak hour takes longer than off-peak', () => {
    expect(tripMinutes({ ...viaSilk, mode: 'two_wheeler', hour: 9 })).toBeGreaterThan(
      tripMinutes({ ...viaSilk, mode: 'two_wheeler', hour: 14 }),
    );
    expect(tripMinutes({ ...viaSilk, mode: 'metro', hour: 9 })).toBe(
      tripMinutes({ ...viaSilk, mode: 'metro', hour: 14 }),
    );
  });

  it('rejects unknown modes', () =>
    expect(() => scoreRoute(viaSilk, { ...ctx, mode: 'rocket' })).toThrow(RangeError));

  it('compares departures', () => {
    const r = compareDepartures(viaSilk, {
      mode: 'two_wheeler',
      zones: HOTSPOTS,
      startHour: 9,
      pmForHour: (h) => winterPm(h),
    });
    expect(r.map((x) => x.hour)).toEqual([9, 10, 11]);
    expect(r[2].units).toBeLessThan(r[0].units);
  });

  it('ranks options with fastest/cleanest labels', () => {
    const ranked = rankOptions([
      { id: 'a', score: scoreRoute(viaSilk, ctx) },
      { id: 'b', score: scoreRoute(detour, ctx) },
    ]);
    expect(ranked[0]).toMatchObject({ id: 'b', cleanest: true });
    expect(ranked.find((o) => o.id === 'a').fastest).toBe(true);
    expect(ranked[0].deltaPct).toBeLessThan(0);
    expect(rankOptions([])).toEqual([]);
  });

  it('zonesAt finds containing zones', () => {
    expect(zonesAt(silk, HOTSPOTS).map((z) => z.id)).toContain('silk-board');
    expect(zonesAt({ lat: 12.8, lon: 77.4 }, HOTSPOTS)).toHaveLength(0);
  });
});

describe('Usiru Run', () => {
  const hours = [...makeDay('2026-11-29', winterPm), ...makeDay('2026-11-30', (h) => winterPm(h) - 15)];
  const cubbon = PARKS.find((p) => p.id === 'cubbon');

  it('park air is cleaner than the road, worse at rush hour', () => {
    const rec7 = hours[7];
    const rec9 = { ...hours[7], time: '2026-11-29T09:00' };
    expect(parkConcentration(cubbon, rec7)).toBeLessThan(rec7.pm25 * 1.3);
    expect(parkConcentration(cubbon, rec9)).toBeGreaterThan(parkConcentration(cubbon, rec7));
  });

  it('intensity advice tightens for sensitive runners', () => {
    expect(intensityAdvice(20).level).toBe('hard');
    expect(intensityAdvice(20, true).level).toBe('steady');
    expect(intensityAdvice(75).level).toBe('easy');
    expect(intensityAdvice(150).level).toBe('indoors');
  });

  it('ranks slots cleanest first, with distinct parks and varied times', () => {
    const r = rankRunSlots({ parks: PARKS, hours, origin: { lat: 12.9352, lon: 77.6245 } });
    expect(r.best).toHaveLength(3);
    expect(r.best[0].time.startsWith('2026-11-30')).toBe(true); // cleaner day wins
    expect(r.best[0].totalUnits).toBeLessThanOrEqual(r.best[1].totalUnits);
    expect(new Set(r.best.map((s) => s.parkId)).size).toBe(3);
    expect(new Set(r.best.map((s) => s.time)).size).toBe(3);
    expect(r.avoid).not.toBeNull();
  });

  it('relaxes the distinct-time rule when there is only one slot', () => {
    const one = makeDay('2026-11-29', () => 40).filter((x) => x.time.endsWith('T07:00'));
    const r = rankRunSlots({ parks: PARKS, hours: one, limit: 3 });
    expect(r.best).toHaveLength(3);
  });

  it('respects park opening hours', () => {
    const r = rankRunSlots({ parks: [PARKS.find((p) => p.id === 'lalbagh')], hours, limit: 50 });
    expect(r.best.every((s) => Number(s.time.slice(11, 13)) >= 6)).toBe(true);
  });

  it('spots the inversion insight', () => {
    const calm = makeDay(
      '2026-12-01',
      (h) => (h <= 6 ? 50 : h === 8 ? 40 : 70),
      (h) => ({ wind: h <= 7 ? 0.6 : 3 }),
    );
    const ins = inversionInsight(calm);
    expect(ins).toMatchObject({ earlyTime: '2026-12-01T05:00', betterTime: '2026-12-01T08:00' });
    expect(inversionInsight(makeDay('2026-12-01', () => 40))).toBeNull();
  });

  it('run report compares against ORR at 9 am', () => {
    const r = runReport({ park: cubbon, rec: hours[6], minutes: 50, km: 8, peakRec: hours[9] });
    expect(r.units).toBeLessThan(r.orrUnits);
    expect(r.savedPct).toBeGreaterThan(30);
    expect(r.pace).toBe(6.3);
  });

  it('crew call picks a shared morning slot', () => {
    const c = crewCall({
      parks: PARKS,
      hours,
      members: [
        { lat: 12.9352, lon: 77.6245 },
        { lat: 13.0035, lon: 77.5709 },
      ],
    });
    expect(c.perMember).toHaveLength(2);
    expect(Number(c.time.slice(11, 13))).toBeLessThanOrEqual(8);
  });
});

describe('geofence', () => {
  const zones = allZones();

  it('emits enter then exit', () => {
    let s = step({ lat: 12.95, lon: 77.62 }, zones);
    expect(s.entered).toHaveLength(0);
    s = step(silk, zones, s.inside);
    expect(s.entered.map((z) => z.id)).toEqual(['silk-board']);
    const again = step(silk, zones, s.inside);
    expect(again.entered).toHaveLength(0);
    const out = step({ lat: 12.95, lon: 77.62 }, zones, again.inside);
    expect(out.exited.map((z) => z.id)).toEqual(['silk-board']);
  });

  it('includes park edges as zones', () => expect(zones.some((z) => z.kind === 'park_edge')).toBe(true));

  it('tailors alerts to the mode', () => {
    expect(alertFor('enter', silk, 'two_wheeler').body).toMatch(/Mask/);
    expect(alertFor('enter', silk, 'car_ac').body).toMatch(/recirculate/);
    expect(alertFor('enter', { name: 'Kasturba Rd edge', kind: 'park_edge' }, 'run').title).toMatch(
      /Road edge/,
    );
    expect(alertFor('exit', silk, 'car_ac').tone).toBe('good');
  });
});
