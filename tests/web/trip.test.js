// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startTrip, parkLoop } from '../../public/js/trip.js';
import { HOTSPOTS, PARKS } from '../../src/data/bengaluru.js';
import { haversine } from '../../src/engine/geo.js';

const silk = HOTSPOTS.find((z) => z.id === 'silk-board');
// Koramangala → straight through Silk Board → HSR
const path = [
  [12.9352, 77.6245],
  [12.9177, 77.6233],
  [12.9116, 77.6474],
];

afterEach(() => vi.useRealTimers());

describe('simulated trip (Recirc Ping + Lung Meter)', () => {
  it('fires enter then exit alerts, accumulates dose and ends', () => {
    vi.useFakeTimers();
    const alerts = [];
    const ticks = [];
    const onEnd = vi.fn();
    startTrip({
      points: path,
      mode: 'two_wheeler',
      pm25: 50,
      zones: [silk],
      minutes: 30,
      simulate: true,
      onTick: (t) => ticks.push(t),
      onAlert: (a) => alerts.push(a),
      onEnd,
    });
    vi.advanceTimersByTime(250 * 400);
    expect(alerts.map((a) => a.tone)).toEqual(['bad', 'good']);
    expect(alerts[0].body).toMatch(/Mask up/);
    expect(onEnd).toHaveBeenCalledOnce();
    const { units, minutes } = onEnd.mock.calls[0][0];
    expect(units).toBeGreaterThan(0);
    expect(minutes).toBeGreaterThanOrEqual(29);
    // the meter's progress only moves forward
    expect(ticks.every((t, i) => i === 0 || t.progress >= ticks[i - 1].progress)).toBe(true);
  });

  it('a closed car breathes less than a two-wheeler on the same path', () => {
    vi.useFakeTimers();
    const run = (mode) => {
      const onEnd = vi.fn();
      startTrip({
        points: path,
        mode,
        pm25: 50,
        zones: [silk],
        minutes: 30,
        simulate: true,
        onTick() {},
        onAlert() {},
        onEnd,
      });
      vi.advanceTimersByTime(250 * 400);
      return onEnd.mock.calls[0][0].units;
    };
    expect(run('car_ac')).toBeLessThan(run('two_wheeler'));
  });

  it('stop() ends early exactly once', () => {
    vi.useFakeTimers();
    const onEnd = vi.fn();
    const trip = startTrip({
      points: path,
      mode: 'bus',
      pm25: 40,
      zones: [],
      minutes: 20,
      simulate: true,
      onTick() {},
      onAlert() {},
      onEnd,
    });
    vi.advanceTimersByTime(1000);
    trip.stop();
    trip.stop();
    vi.advanceTimersByTime(60_000);
    expect(onEnd).toHaveBeenCalledOnce();
  });
});

describe('live GPS trip', () => {
  it('feeds real position fixes through the same geofence + dose pipeline', () => {
    let onFix;
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: (ok) => ((onFix = ok), 7), clearWatch },
    });
    const alerts = [];
    const ticks = [];
    const onEnd = vi.fn();
    const trip = startTrip({
      points: path,
      mode: 'car_ac',
      pm25: 50,
      zones: [silk],
      minutes: 30,
      simulate: false,
      onTick: (t) => ticks.push(t),
      onAlert: (a) => alerts.push(a),
      onEnd,
    });
    const fix = (lat, lon) => onFix({ coords: { latitude: lat, longitude: lon } });
    fix(12.9352, 77.6245);
    fix(silk.lat, silk.lon);
    fix(12.9116, 77.6474);
    expect(alerts.map((a) => a.tone)).toEqual(['bad', 'good']);
    expect(alerts[0].body).toMatch(/recirculate/);
    expect(ticks.at(-1).progress).toBeCloseTo(1, 1);
    trip.stop();
    expect(clearWatch).toHaveBeenCalledWith(7);
    expect(onEnd).toHaveBeenCalledOnce();
  });
});

describe('park loop for simulated runs', () => {
  it('passes through the first road edge of the park', () => {
    const cubbon = PARKS.find((p) => p.id === 'cubbon');
    const loop = parkLoop(cubbon);
    const edge = cubbon.edges[0];
    const closest = Math.min(...loop.map(([lat, lon]) => haversine({ lat, lon }, edge)));
    expect(closest).toBeLessThan(edge.radiusM);
    // closed loop: ends where it starts
    expect(loop.at(-1)[0]).toBeCloseTo(loop[0][0], 9);
    expect(loop.at(-1)[1]).toBeCloseTo(loop[0][1], 9);
  });

  it('run mode alerts on the road edge with runner advice', () => {
    vi.useFakeTimers();
    const cubbon = PARKS.find((p) => p.id === 'cubbon');
    const alerts = [];
    startTrip({
      points: parkLoop(cubbon),
      mode: 'run',
      pm25: 40,
      zones: cubbon.edges.map((e) => ({ ...e, kind: 'park_edge' })),
      minutes: 45,
      simulate: true,
      onTick() {},
      onAlert: (a) => alerts.push(a),
      onEnd() {},
    });
    vi.advanceTimersByTime(250 * 400);
    expect(alerts[0].title).toMatch(/Road edge ahead/);
    expect(alerts.some((a) => /inner path/.test(a.title))).toBe(true);
  });
});
