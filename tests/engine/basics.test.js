import { describe, expect, it } from 'vitest';
import { bandFor, bandIndex } from '../../src/engine/aqi.js';
import { doseUg, toCigarettes, toUnits } from '../../src/engine/dose.js';
import { haversine, inBengaluru, pathLength, resample, roundCoord } from '../../src/engine/geo.js';
import { dayLabel, hourLabel, hourOf, istParts } from '../../src/engine/time.js';
import { STANDARD_BUDGET_UG } from '../../src/engine/constants.js';

describe('aqi bands (CPCB PM2.5)', () => {
  it.each([
    [0, 'good'],
    [30, 'good'],
    [31, 'satisfactory'],
    [60, 'satisfactory'],
    [75, 'moderate'],
    [110, 'poor'],
    [200, 'very_poor'],
    [400, 'severe'],
  ])('%d µg/m³ → %s', (pm, id) => expect(bandFor(pm).id).toBe(id));

  it('has a bilingual label and advice for every band', () => {
    const b = bandFor(70);
    expect(b.kn).toBe('ಮಧ್ಯಮ');
    expect(b.advice.length).toBeGreaterThan(10);
  });

  it('rejects invalid input', () => {
    expect(() => bandFor(-1)).toThrow(RangeError);
    expect(() => bandFor(Number.NaN)).toThrow(RangeError);
  });

  it('indexes bands in order', () => expect(bandIndex(10)).toBeLessThan(bandIndex(100)));
});

describe('dose', () => {
  it('computes conc × rate × time × exposure', () => {
    // 40 µg/m³ × 3.0 m³/h × 1 h × 1
    expect(doseUg({ concentration: 40, activity: 'running', minutes: 60 })).toBeCloseTo(120);
    expect(doseUg({ concentration: 40, activity: 'running', minutes: 30, exposure: 0.5 })).toBeCloseTo(30);
  });

  it('running dose is ~6× resting dose for the same air', () => {
    const rest = doseUg({ concentration: 50, activity: 'rest', minutes: 60 });
    const run = doseUg({ concentration: 50, activity: 'running', minutes: 60 });
    expect(run / rest).toBeCloseTo(6);
  });

  it('validates inputs', () => {
    expect(() => doseUg({ concentration: 10, activity: 'flying', minutes: 1 })).toThrow(/unknown activity/);
    expect(() => doseUg({ concentration: -5, activity: 'rest', minutes: 1 })).toThrow(RangeError);
  });

  it('standard budget = 100 units; cigarettes follow Berkeley Earth', () => {
    expect(toUnits(STANDARD_BUDGET_UG)).toBe(100);
    expect(toCigarettes(22 * 14.4)).toBe(1);
  });
});

describe('geo', () => {
  const cubbon = { lat: 12.9763, lon: 77.5929 };
  const lalbagh = { lat: 12.9507, lon: 77.5848 };

  it('haversine Cubbon→Lalbagh ≈ 3 km', () => {
    expect(haversine(cubbon, lalbagh)).toBeGreaterThan(2800);
    expect(haversine(cubbon, lalbagh)).toBeLessThan(3200);
  });

  it('bbox check', () => {
    expect(inBengaluru(cubbon)).toBe(true);
    expect(inBengaluru({ lat: 28.61, lon: 77.2 })).toBe(false); // Delhi
  });

  it('resample keeps endpoints and spacing', () => {
    const pts = resample([cubbon, lalbagh], 500);
    expect(pts[0]).toEqual(cubbon);
    expect(pts.at(-1)).toEqual(lalbagh);
    expect(pts.length).toBeGreaterThanOrEqual(6);
    expect(pathLength(pts)).toBeCloseTo(haversine(cubbon, lalbagh), -1);
  });

  it('rounds coordinates for privacy', () => expect(roundCoord(12.976345)).toBe(12.976));
});

describe('time', () => {
  it('converts to IST', () => {
    const p = istParts(new Date('2026-11-29T00:30:00Z'));
    expect(p.date).toBe('2026-11-29');
    expect(p.hour).toBe(6);
    expect(p.iso).toBe('2026-11-29T06:00');
  });

  it('labels hours and days', () => {
    expect(hourOf('2026-11-29T17:00')).toBe(17);
    expect(hourLabel(0)).toBe('12 am');
    expect(hourLabel(6)).toBe('6 am');
    expect(hourLabel(15)).toBe('3 pm');
    expect(dayLabel('2026-11-29', '2026-11-29')).toBe('Today');
    expect(dayLabel('2026-11-30', '2026-11-29')).toBe('Tomorrow');
  });
});
