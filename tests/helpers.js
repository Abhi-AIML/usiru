/** Test doubles: deterministic services, no network, no keys. */
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { makeDay, winterPm } from './fixtures.js';
import { AiUnavailableError } from '../src/services/gemini.js';

export const NOW = new Date('2026-11-29T01:30:00Z'); // 07:00 IST

export const fakeAir = (source = 'open-meteo') => ({
  getForecast: async () => ({
    source,
    fetchedAt: NOW.toISOString(),
    hours: [
      ...makeDay('2026-11-28', winterPm),
      ...makeDay('2026-11-29', winterPm),
      ...makeDay('2026-11-30', (h) => winterPm(h) - 10),
      ...makeDay('2026-12-01', winterPm),
    ],
  }),
});

export const fakeRouting = () => ({
  routes: async (from, to) => [
    { id: 'r0', points: [from, { lat: 12.9177, lon: 77.6233 }, to], distanceM: 9000, durationS: 1200 },
    { id: 'r1', points: [from, { lat: 12.94, lon: 77.66 }, to], distanceM: 10500, durationS: 1380 },
  ],
});

export const fakeGeocoder = () => ({
  search: async (q) => [{ name: `${q} place`, lat: 12.97, lon: 77.59, kind: 'place' }],
});

/** Gemini stub: `available` plus a scripted generateJson. */
export function fakeGemini(impl) {
  return {
    available: Boolean(impl),
    model: 'test',
    calls: [],
    async generateJson(args) {
      this.calls.push(args);
      if (!impl) throw new AiUnavailableError('unavailable');
      const out = await impl(args);
      const parsed = args.validator.safeParse(out);
      if (!parsed.success) throw new AiUnavailableError('invalid');
      return parsed.data;
    },
  };
}

export const silent = { info() {}, warn() {}, error() {} };

export function testApp({ gemini = fakeGemini(null), air = fakeAir(), ...rest } = {}) {
  return createApp({
    config: loadConfig({ GEMINI_API_KEY: '' }),
    overrides: { air, routing: fakeRouting(), geocoder: fakeGeocoder(), gemini, ...rest },
    logger: silent,
    now: () => NOW,
  });
}

export const profile = {
  lat: 12.9352,
  lon: 77.6245,
  areaName: 'Koramangala',
  persona: 'runner',
  household: ['child'],
  mode: 'two_wheeler',
  home: { cooking: 'gas', chimney: false, purifier: 'none', incense: true, coil: true },
};
