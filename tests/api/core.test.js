import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { fakeAir, fakeGemini, fakeRouting, profile, testApp } from '../helpers.js';
import { loadConfig } from '../../src/config.js';
import { createReportStore } from '../../src/services/reports.js';
import { getJson, UpstreamError } from '../../src/services/http.js';
import { AiUnavailableError } from '../../src/services/gemini.js';

describe('GET /api/air', () => {
  it('returns current air, a 24 h annotated forecast and clean stretches', async () => {
    const { app } = testApp();
    const res = await request(app).get('/api/air?lat=12.9352&lon=77.6245');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('open-meteo');
    expect(res.body.current.band).toBeDefined();
    expect(res.body.next24).toHaveLength(24);
    expect(res.body.next24[0]).toHaveProperty('inversion');
    expect(Array.isArray(res.body.cleanStretches)).toBe(true);
  });
});

describe('Crew Call with Gemini', () => {
  it('uses the Gemini-written message when valid', async () => {
    const gemini = fakeGemini(async () => ({
      text: 'Crew! Cubbon at 6 am, air looks kind. See you at Bal Bhavan gate.',
    }));
    const { app } = testApp({ gemini });
    const res = await request(app)
      .post('/api/run/crew')
      .send({ members: [{ lat: 12.93, lon: 77.62 }] });
    expect(res.body.meta.message).toBe('gemini');
    expect(res.body.text).toMatch(/^Crew!/);
    expect(gemini.calls[0].parts[0].text).toMatch(/FACTS/);
  });

  it('falls back to the template when Gemini output is invalid', async () => {
    const { app } = testApp({ gemini: fakeGemini(async () => ({ text: 'short' })) });
    const res = await request(app)
      .post('/api/run/crew')
      .send({ members: [{ lat: 12.93, lon: 77.62 }] });
    expect(res.body.meta.message).toBe('rules');
    expect(res.body.text).toMatch(/Run call/);
  });

  it('says so when no morning slot exists', async () => {
    const empty = { getForecast: async () => ({ source: 'open-meteo', fetchedAt: '', hours: [] }) };
    const { app } = testApp({ air: empty });
    const res = await request(app)
      .post('/api/run/crew')
      .send({ members: [{ lat: 12.93, lon: 77.62 }] });
    expect(res.body.best).toBeNull();
    expect(res.body.text).toMatch(/No open morning slot/);
  });
});

describe('Ask Usiru with Gemini', () => {
  it('sends trimmed history and binds every requested widget', async () => {
    const gemini = fakeGemini(async () => ({
      reply: 'Here is today.',
      widgets: ['air_now', 'budget'],
      followUps: [],
    }));
    const { app } = testApp({ gemini });
    const history = Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      text: `turn ${i}`,
    }));
    const res = await request(app).post('/api/chat').send({ message: 'How is the air?', profile, history });
    expect(res.body.blocks.map((b) => b.type)).toEqual(['text', 'airNow', 'budget', 'chips']);
    const convo = gemini.calls[0].parts.find((p) => p.text?.startsWith('Recent conversation'));
    expect(convo.text).not.toMatch(/turn 1\b/); // only the last 6 turns are sent
    expect(convo.text).toMatch(/turn 7/);
  });

  it('binds the swaps widget and falls back on AI errors', async () => {
    const ok = testApp({
      gemini: fakeGemini(async () => ({ reply: 'Try these.', widgets: ['swaps'], followUps: ['Why?'] })),
    });
    const res = await request(ok.app).post('/api/chat').send({ message: 'what should I change', profile });
    expect(res.body.blocks.some((b) => b.type === 'swaps')).toBe(true);
    const failing = testApp({
      gemini: fakeGemini(async () => {
        throw new AiUnavailableError('down');
      }),
    });
    const fb = await request(failing.app)
      .post('/api/chat')
      .send({ message: 'is a purifier worth it', profile });
    expect(fb.body.meta.source).toBe('rules');
    expect(fb.body.blocks[0].props.text).toMatch(/HEPA/);
  });
});

describe('Breath Routes edge cases', () => {
  it('skips the metro estimate when already travelling by metro, and flags estimated routing', async () => {
    const estimated = {
      routes: async (from, to) => [{ ...(await fakeRouting().routes(from, to))[0], estimated: true }],
    };
    const { app } = testApp({ routing: estimated });
    const res = await request(app)
      .post('/api/routes')
      .send({ from: { lat: 12.9352, lon: 77.6245 }, to: { lat: 13.0475, lon: 77.6206 }, mode: 'metro' });
    expect(res.body.options.some((o) => o.kind === 'metro')).toBe(false);
    expect(res.body.meta.routing).toBe('estimate');
  });
});

describe('Today narration cache', () => {
  it('asks Gemini once for identical facts (cached)', async () => {
    const gemini = fakeGemini(async () => ({ headline: 'Calm day', summary: 'Little to change.', why: [] }));
    const { app } = testApp({ gemini, air: fakeAir() });
    await request(app).post('/api/plan').send({ profile });
    await request(app).post('/api/plan').send({ profile });
    expect(gemini.calls).toHaveLength(1);
  });
});

describe('config and small services', () => {
  it('loadConfig reads env with safe defaults', () => {
    expect(loadConfig({})).toMatchObject({
      port: 8080,
      isProd: false,
      geminiKey: '',
      geminiModel: 'gemini-2.5-flash',
    });
    expect(
      loadConfig({ PORT: '9000', NODE_ENV: 'production', GEMINI_API_KEY: ' k ', GEMINI_MODEL: 'm' }),
    ).toMatchObject({
      port: 9000,
      isProd: true,
      geminiKey: 'k',
      geminiModel: 'm',
    });
  });

  it('report store maps unknown kinds to "other"', () => {
    const r = createReportStore().add({ lat: 12.93, lon: 77.62, kind: 'volcano', severity: 2 });
    expect(r.kind).toBe('other');
  });

  it('getJson wraps network, HTTP and JSON failures in UpstreamError', async () => {
    await expect(
      getJson(
        async () => {
          throw new Error('offline');
        },
        'u',
        { service: 's' },
      ),
    ).rejects.toBeInstanceOf(UpstreamError);
    await expect(getJson(async () => ({ ok: false, status: 502 }), 'u')).rejects.toMatchObject({
      status: 502,
    });
    await expect(
      getJson(
        async () => ({
          ok: true,
          json: async () => {
            throw new SyntaxError('bad');
          },
        }),
        'u',
      ),
    ).rejects.toThrow(/invalid JSON/);
  });
});
