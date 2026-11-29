import { describe, expect, it } from 'vitest';
import {
  annotate,
  bestWindows,
  cleanStretches,
  isInversion,
  pmAt,
  upcoming,
} from '../../src/engine/windows.js';
import { makeDay, winterPm } from '../fixtures.js';

const day = makeDay('2026-11-29', winterPm);

describe('inversion detection', () => {
  it('uses boundary layer height when available', () => {
    expect(isInversion({ time: '2026-11-29T13:00', pm25: 30, blh: 150 })).toBe(true);
    expect(isInversion({ time: '2026-11-29T06:00', pm25: 30, blh: 900, wind: 0.5 })).toBe(false);
  });
  it('falls back to calm early-morning air', () => {
    expect(isInversion({ time: '2026-11-29T06:00', pm25: 30, blh: null, wind: 0.8 })).toBe(true);
    expect(isInversion({ time: '2026-11-29T14:00', pm25: 30, blh: null, wind: 0.8 })).toBe(false);
    expect(isInversion({ time: '2026-11-29T06:00', pm25: 30, blh: null, wind: 4 })).toBe(false);
  });
});

describe('windows', () => {
  it('finds the cleanest afternoon slots, non-overlapping', () => {
    const w = bestWindows(day, { durationH: 2, limit: 2 });
    expect(w[0].start).toBe('2026-11-29T14:00');
    expect(w[0].meanPm25).toBe(32);
    expect(Math.abs(Number(w[1].start.slice(11, 13)) - 14)).toBeGreaterThanOrEqual(2);
  });

  it('penalises inversion hours so 5 am is not "best" by default', () => {
    const calm = makeDay(
      '2026-11-29',
      (h) => (h === 5 ? 34 : h === 8 ? 38 : 70),
      (h) => ({ wind: h < 8 ? 0.5 : 3 }),
    );
    const [best] = bestWindows(calm, {
      limit: 1,
      allow: (r) => [5, 8].includes(Number(r.time.slice(11, 13))),
    });
    expect(best.start).toBe('2026-11-29T08:00');
  });

  it('respects the allow filter', () => {
    const w = bestWindows(day, { limit: 3, allow: (r) => Number(r.time.slice(11, 13)) >= 17 });
    for (const x of w) expect(Number(x.start.slice(11, 13))).toBeGreaterThanOrEqual(17);
  });

  it('clean stretches are contiguous runs under threshold', () => {
    const s = cleanStretches(day, 45);
    expect(s).toEqual([{ start: '2026-11-29T11:00', end: '2026-11-29T16:00', hours: 6, meanPm25: 39 }]);
  });

  it('annotates band and inversion', () => {
    const a = annotate(day);
    expect(a[15]).toMatchObject({ hour: 15, band: 'satisfactory', inversion: false });
  });

  it('upcoming and pmAt', () => {
    expect(upcoming(day, '2026-11-29T20:00', 10)).toHaveLength(4);
    expect(pmAt(day, '2026-11-29T15:00')).toBe(32);
    expect(pmAt(day, '2026-11-30T03:00')).toBe(58);
  });
});
