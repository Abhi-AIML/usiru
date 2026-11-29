import { describe, expect, it } from 'vitest';
import { computeDay, defaultDay, homeFactor, homeSources, personalBudget } from '../../src/engine/budget.js';
import { suggestSwaps, shiftedMinutes } from '../../src/engine/swaps.js';
import { baseProfile, makeDay, winterPm } from '../fixtures.js';

const day = makeDay('2026-11-29', winterPm);

describe('personal budget', () => {
  it('standard adult = 100 units', () => expect(personalBudget([]).units).toBe(100));
  it('strictest member wins', () => {
    const b = personalBudget(['elderly', 'asthma']);
    expect(b.units).toBe(70);
    expect(b.strictest).toBe('asthma');
  });
  it('ignores unknown members', () => expect(personalBudget(['cat']).units).toBe(100));
});

describe('home factors and sources', () => {
  it('purifier lowers indoor factor', () => {
    expect(homeFactor({ purifier: 'hepa' })).toBeLessThan(homeFactor({ purifier: 'diy' }));
    expect(homeFactor({ purifier: 'diy' })).toBeLessThan(homeFactor({}));
  });
  it('chimney reduces cooking increment; induction has none', () => {
    const none = homeSources({ cooking: 'gas', chimney: false })[0].extra;
    const with_ = homeSources({ cooking: 'gas', chimney: true })[0].extra;
    expect(with_).toBeLessThan(none);
    expect(homeSources({ cooking: 'induction' })).toHaveLength(0);
  });
});

describe('computeDay', () => {
  it('attributes dose to activities and sources and sums to the total', () => {
    const r = computeDay({
      profile: { ...baseProfile, home: { ...baseProfile.home, coil: true } },
      hours: day,
      activities: defaultDay('commuter'),
    });
    const ids = r.breakdown.map((b) => b.id);
    expect(ids).toEqual(
      expect.arrayContaining(['home', 'commute_am', 'commute_pm', 'office', 'cooking', 'coil']),
    );
    const sum = r.breakdown.reduce((s, b) => s + b.units, 0);
    expect(sum).toBeCloseTo(r.usedUnits, 0);
    expect(r.hourlyUnits).toHaveLength(24);
  });

  it('a mosquito coil costs more than the commute', () => {
    const r = computeDay({
      profile: { ...baseProfile, home: { ...baseProfile.home, coil: true } },
      hours: day,
      activities: defaultDay('commuter'),
    });
    const coil = r.breakdown.find((b) => b.id === 'coil').units;
    const commute = r.breakdown.find((b) => b.id === 'commute_am').units;
    expect(coil).toBeGreaterThan(commute);
  });

  it('sensitive households hit the budget sooner', () => {
    const a = computeDay({ profile: baseProfile, hours: day, activities: defaultDay('family') });
    const b = computeDay({
      profile: { ...baseProfile, household: ['asthma'] },
      hours: day,
      activities: defaultDay('family'),
    });
    expect(b.usedUnits).toBeCloseTo(a.usedUnits);
    expect(b.pct).toBeGreaterThan(a.pct);
  });

  it('dirtier air means more dose', () => {
    const clean = computeDay({
      profile: baseProfile,
      hours: makeDay('2026-11-29', () => 20),
      activities: [],
    });
    const dirty = computeDay({
      profile: baseProfile,
      hours: makeDay('2026-11-29', () => 80),
      activities: [],
    });
    expect(dirty.usedUnits).toBeGreaterThan(clean.usedUnits * 3);
  });

  it('flags status over/near/under', () => {
    const over = computeDay({
      profile: baseProfile,
      hours: makeDay('2026-11-29', () => 150),
      activities: defaultDay('gig'),
    });
    expect(over.status).toBe('over');
    const under = computeDay({
      profile: { ...baseProfile, home: { purifier: 'hepa' } },
      hours: makeDay('2026-11-29', () => 15),
      activities: [],
    });
    expect(under.status).toBe('under');
  });

  it('rejects a partial forecast', () => {
    expect(() => computeDay({ profile: baseProfile, hours: day.slice(0, 10), activities: [] })).toThrow(
      RangeError,
    );
  });

  it('default days exist for every persona', () => {
    for (const p of ['commuter', 'runner', 'family', 'gig']) expect(defaultDay(p).length).toBeGreaterThan(0);
  });
});

describe('swaps', () => {
  it('congestion-aware shifting shortens off-peak trips', () => {
    expect(shiftedMinutes(60, 9, 11)).toBeLessThan(60);
    expect(shiftedMinutes(40, 12, 9)).toBeGreaterThan(40);
  });

  it('every suggested swap genuinely lowers the simulated dose', () => {
    const profile = { ...baseProfile, home: { ...baseProfile.home, coil: true, incense: true } };
    const activities = defaultDay('runner');
    const swaps = suggestSwaps({ profile, hours: day, activities, limit: 10 });
    expect(swaps.length).toBeGreaterThan(2);
    for (const s of swaps) {
      expect(s.savedUnits).toBeGreaterThan(0);
      const patched =
        s.patch.type === 'home'
          ? computeDay({
              profile: { ...profile, home: { ...profile.home, ...s.patch.changes } },
              hours: day,
              activities,
            })
          : computeDay({
              profile,
              hours: day,
              activities: activities.map((a) => (a.id === s.patch.id ? { ...a, ...s.patch.changes } : a)),
            });
      const base = computeDay({ profile, hours: day, activities });
      expect(base.usedUnits - patched.usedUnits).toBeCloseTo(s.savedUnits, 0);
    }
  });

  it('is sorted by savings and reports CO2 for mode switches', () => {
    const swaps = suggestSwaps({
      profile: baseProfile,
      hours: day,
      activities: defaultDay('commuter'),
      limit: 10,
    });
    for (let i = 1; i < swaps.length; i += 1)
      expect(swaps[i - 1].savedUnits).toBeGreaterThanOrEqual(swaps[i].savedUnits);
    const mode = swaps.find((s) => s.patch.changes?.mode);
    expect(mode).toBeDefined();
    expect(mode.co2SavedKg).toBeGreaterThanOrEqual(0);
  });

  it('gives duplicate suggestions distinct titles (one per commute)', () => {
    const swaps = suggestSwaps({
      profile: baseProfile,
      hours: day,
      activities: defaultDay('commuter'),
      limit: 10,
    });
    const titles = swaps.map((s) => s.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.some((t) => / · commute (to work|home)$/.test(t))).toBe(true);
    expect(swaps.every((s) => !('activityLabel' in s))).toBe(true);
  });

  it('suggests moving a run into a park and to a cleaner slot', () => {
    const swaps = suggestSwaps({
      profile: baseProfile,
      hours: day,
      activities: [defaultDay('runner')[0]],
      limit: 10,
    });
    const keys = swaps.map((s) => s.id);
    expect(keys).toContain('run:inner_park');
  });
});
