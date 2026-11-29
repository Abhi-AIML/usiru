import { describe, expect, it, vi } from 'vitest';
import { TtlCache } from '../../src/services/cache.js';
import {
  createAirService,
  estimateForecast,
  mergeHourly,
  sliceForecast,
} from '../../src/services/airQuality.js';
import { createRoutingService, thin } from '../../src/services/routing.js';
import { createGeocoder, searchLocal } from '../../src/services/geocode.js';
import { createGemini, AiUnavailableError } from '../../src/services/gemini.js';
import { createReportStore } from '../../src/services/reports.js';
import { validateBlocks, surface } from '../../src/ui/catalog.js';
import { ruleAnswer } from '../../src/core/assistant.js';
import { fallbackNarration } from '../../src/core/planner.js';
import { z } from 'zod';
import { silent } from '../helpers.js';

const jsonRes = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

describe('TtlCache', () => {
  it('expires, evicts LRU and de-duplicates in-flight work', async () => {
    let t = 0;
    const c = new TtlCache({ max: 2, now: () => t });
    c.set('a', 1, 10);
    c.set('b', 2, 10);
    c.get('a');
    c.set('c', 3, 10);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    t = 11;
    expect(c.get('a')).toBeUndefined();

    const fn = vi.fn(async () => 42);
    const [x, y] = await Promise.all([c.wrap('k', 100, fn), c.wrap('k', 100, fn)]);
    expect([x, y]).toEqual([42, 42]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const c = new TtlCache();
    await expect(
      c.wrap('k', 100, async () => {
        throw new Error('x');
      }),
    ).rejects.toThrow('x');
    expect(await c.wrap('k', 100, async () => 1)).toBe(1);
  });
});

describe('air quality service', () => {
  const times = Array.from(
    { length: 96 },
    (_, i) =>
      `2026-11-${String(28 + Math.floor(i / 24)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00`,
  );
  const aq = {
    hourly: {
      time: times,
      pm2_5: times.map((_, i) => (i === 5 ? null : 40 + (i % 24))),
      pm10: times.map(() => 80),
      nitrogen_dioxide: times.map(() => 20),
      ozone: times.map(() => 30),
    },
  };
  const wx = {
    hourly: {
      time: times,
      wind_speed_10m: times.map(() => 2),
      temperature_2m: times.map(() => 18),
      boundary_layer_height: times.map(() => 400),
    },
  };

  it('merges AQ + weather and drops hours without PM2.5', () => {
    const m = mergeHourly(aq, wx);
    expect(m).toHaveLength(95);
    expect(m[0]).toMatchObject({ time: times[0], pm25: 40, blh: 400, wind: 2 });
  });

  it('fetches once per cell, then serves from cache', async () => {
    const fetch = vi.fn(async (url) => jsonRes(url.includes('air-quality') ? aq : wx));
    const svc = createAirService({ fetch, cache: new TtlCache(), logger: silent });
    const a = await svc.getForecast({ lat: 12.9352, lon: 77.6245 });
    const b = await svc.getForecast({ lat: 12.94, lon: 77.63 }); // same 0.1° cell
    expect(a.source).toBe('open-meteo');
    expect(b).toBe(a);
    expect(fetch).toHaveBeenCalledTimes(2); // AQ + weather
    expect(fetch.mock.calls[0][0]).toMatch(/timezone=Asia%2FKolkata/);
  });

  it('falls back to a labelled estimate when the API fails', async () => {
    const svc = createAirService({
      fetch: async () => jsonRes({}, false, 500),
      cache: new TtlCache(),
      logger: silent,
      now: () => new Date('2026-11-29T06:00:00Z'),
    });
    const f = await svc.getForecast({ lat: 12.97, lon: 77.59 });
    expect(f.source).toBe('estimate');
    expect(f.hours.length).toBe(96);
  });

  it('slices today (24 h, gap-filled) and the future', () => {
    const s = sliceForecast(
      estimateForecast(new Date('2026-11-29T06:00:00Z')).filter((h) => h.time !== '2026-11-29T03:00'),
      new Date('2026-11-29T06:00:00Z'),
    );
    expect(s.today).toBe('2026-11-29');
    expect(s.day).toHaveLength(24);
    expect(s.day[3].estimated).toBe(true);
    expect(s.nowIso).toBe('2026-11-29T11:00');
    expect(s.future[0].time).toBe('2026-11-29T11:00');
  });
});

describe('routing service', () => {
  it('maps OSRM alternatives and thins geometry', async () => {
    const coords = Array.from({ length: 1000 }, (_, i) => [77.6 + i * 0.0001, 12.9 + i * 0.0001]);
    const fetch = vi.fn(async () =>
      jsonRes({ code: 'Ok', routes: [{ distance: 5000, duration: 900, geometry: { coordinates: coords } }] }),
    );
    const svc = createRoutingService({ fetch, cache: new TtlCache(), userAgent: 'test', logger: silent });
    const [r] = await svc.routes({ lat: 12.9, lon: 77.6 }, { lat: 13, lon: 77.7 });
    expect(r.points.length).toBe(400);
    expect(r.points[0]).toEqual({ lat: 12.9, lon: 77.6 });
    expect(fetch.mock.calls[0][1].headers['User-Agent']).toBe('test');
  });

  it('falls back to a straight-line estimate', async () => {
    const svc = createRoutingService({
      fetch: async () => {
        throw new Error('down');
      },
      cache: new TtlCache(),
      userAgent: 't',
      logger: silent,
    });
    const [r] = await svc.routes({ lat: 12.9, lon: 77.6 }, { lat: 13, lon: 77.7 });
    expect(r.estimated).toBe(true);
    expect(thin([1, 2, 3], 10)).toEqual([1, 2, 3]);
  });
});

describe('geocoder', () => {
  it('answers locally first', async () => {
    expect(searchLocal('cubbon')[0].name).toBe('Cubbon Park');
    const fetch = vi.fn();
    const g = createGeocoder({ fetch, cache: new TtlCache(), userAgent: 't', logger: silent });
    await g.search('la');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('queries Nominatim bounded to Bengaluru', async () => {
    const fetch = vi.fn(async () =>
      jsonRes([{ display_name: 'Forum Mall, Koramangala, Bengaluru', lat: '12.93', lon: '77.61' }]),
    );
    const g = createGeocoder({
      fetch,
      cache: new TtlCache(),
      userAgent: 't',
      minIntervalMs: 0,
      logger: silent,
    });
    const r = await g.search('forum mall');
    expect(r[0]).toMatchObject({ name: 'Forum Mall, Koramangala', lat: 12.93 });
    expect(fetch.mock.calls[0][0]).toMatch(/bounded=1/);
  });
});

describe('gemini client', () => {
  const args = {
    system: 's',
    parts: [{ text: 'x' }],
    responseSchema: {},
    validator: z.object({ a: z.number() }),
  };

  it('is unavailable without a key', async () => {
    const g = createGemini({ apiKey: '', model: 'm', fetch: vi.fn(), logger: silent });
    expect(g.available).toBe(false);
    await expect(g.generateJson(args)).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it('sends the key in a header, parses and validates JSON', async () => {
    const fetch = vi.fn(async () => jsonRes({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }));
    const g = createGemini({ apiKey: 'k', model: 'gemini-x', fetch, logger: silent });
    expect(await g.generateJson(args)).toEqual({ a: 1 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).not.toMatch(/key=/);
    expect(init.headers['x-goog-api-key']).toBe('k');
    expect(JSON.parse(init.body).generationConfig.responseMimeType).toBe('application/json');
  });

  it('rejects schema-invalid or non-JSON output', async () => {
    const bad = createGemini({
      apiKey: 'k',
      model: 'm',
      fetch: async () => jsonRes({ candidates: [{ content: { parts: [{ text: '{"a":"no"}' }] } }] }),
      logger: silent,
    });
    await expect(bad.generateJson(args)).rejects.toBeInstanceOf(AiUnavailableError);
    const junk = createGemini({
      apiKey: 'k',
      model: 'm',
      fetch: async () => jsonRes({ candidates: [{ content: { parts: [{ text: 'hello' }] } }] }),
      logger: silent,
    });
    await expect(junk.generateJson(args)).rejects.toBeInstanceOf(AiUnavailableError);
    const down = createGemini({
      apiKey: 'k',
      model: 'm',
      fetch: async () => jsonRes({}, false, 429),
      logger: silent,
    });
    await expect(down.generateJson(args)).rejects.toBeInstanceOf(AiUnavailableError);
  });
});

describe('report store', () => {
  it('rounds locations, expires by kind and exposes zones', () => {
    let t = 0;
    const s = createReportStore({ now: () => t });
    s.add({ lat: 12.934567, lon: 77.623456, kind: 'garbage_burning', severity: 5 });
    s.add({ lat: 12.9, lon: 77.6, kind: 'construction_dust', severity: 2 });
    expect(s.list()[0]).toMatchObject({ lat: 12.935, lon: 77.623 });
    expect(s.zones()[0].factor).toBeCloseTo(1.6);
    t = 4 * 3_600_000; // burning expires after 3 h, dust after 48 h
    expect(s.list().map((r) => r.kind)).toEqual(['construction_dust']);
  });
});

describe('UI catalog', () => {
  it('drops unknown types and invalid props', () => {
    const { blocks, dropped } = validateBlocks([
      { type: 'insight', props: { title: 'Hi', body: 'There', tone: 'good' } },
      { type: 'script', props: { src: 'evil.js' } },
      { type: 'insight', props: { title: 'Hi', body: 'There', tone: 'rainbow' } },
      null,
    ]);
    expect(blocks).toHaveLength(1);
    expect(dropped).toBe(3);
    expect(surface('x', []).blocks).toEqual([]);
  });
});

describe('rule fallbacks', () => {
  const facts = {
    household: ['child'],
    airNow: { pm25: 72, band: 'Moderate' },
    cleanStretch: '1 pm to 5 pm',
    bestOutdoor: [{ label: 'Today 3 pm', meanPm25: 32 }],
    runSlots: [{ parkName: 'Cubbon Park', when: 'Tomorrow 7 am', pm25: 28, advice: 'Steady pace' }],
    topSwap: { title: 'Switch to Namma Metro', savedPct: 9 },
  };
  it.each([
    ['Can my kid play outside?', 'clean_windows', /3 pm/],
    ['When do I run?', 'run_slots', /Cubbon/],
    ['Should I open windows?', 'clean_windows', /1 pm to 5 pm/],
    ['Do I need a mask', 'air_now', /N95/],
    ['best time to leave for office', 'swaps', /Metro/],
    ['what is the air like', 'air_now', /72/],
  ])('%s', (q, widget, re) => {
    const a = ruleAnswer(q, facts);
    expect(a.widgets).toContain(widget);
    expect(a.reply).toMatch(re);
  });

  it('narration fallback cites the top source and swap', () => {
    const n = fallbackNarration({
      status: 'over',
      pct: 120,
      breakdown: [{ label: 'Mosquito coil', share: 30 }],
      swaps: [{ id: 's', title: 'Swap the coil', detail: 'd', savedUnits: 20, savedPct: 25, co2SavedKg: 0 }],
    });
    expect(n.headline).toMatch(/120%/);
    expect(n.summary).toMatch(/Mosquito coil/);
    expect(n.why[0].id).toBe('s');
  });
});
