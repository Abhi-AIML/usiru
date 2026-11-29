/**
 * Run: Run Radar (park × slot), inner-loop guidance with on-run buzzes, post-run report, Crew Call.
 */
import { h, clear } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { createMap } from '../map.js';
import { render, messageCard } from '../render.js';
import { startTrip, parkLoop } from '../trip.js';
import { lungMeter } from '../meter.js';
import { alertUser, ensurePermission } from '../notify.js';
import { chipGroup, errorCard, sectionHead, skeleton, toast } from '../ui.js';
import { dateOf, dayLabel, hourLabel, hourOf } from '/engine/time.js';
import { SETTINGS } from '/engine/constants.js';

const RUN_MINUTES = 45;

export function mountRun(main, { meta }) {
  const { profile } = store.get();
  const sensitive = profile.household.length > 0;
  let data = null;
  let mapApi = null;
  let trip = null;
  let meterEl = null;

  const left = h('div', { class: 'stack', style: { gap: '16px' } });
  const detail = h('div');
  const crewOut = h('div');
  const mapSummary = h(
    'p',
    { class: 'sr-only', id: 'parks-map-summary', aria: { live: 'polite' } },
    `Map of ${meta.parks.length} running spots: ${meta.parks.map((p) => p.name).join(', ')}. Dashed circles mark busy road edges.`,
  );
  const mapEl = h(
    'div',
    { class: 'map-pane', role: 'region', aria: { label: 'Parks map', describedby: 'parks-map-summary' } },
    mapSummary,
  );

  clear(main).classList.add('wide');
  main.append(h('div', { class: 'view split' }, left, mapEl));
  left.append(
    h(
      'div',
      { class: 'stack' },
      h('div', { class: 'eyebrow', text: 'Usiru Run' }),
      h('h1', { style: { 'font-size': '26px' }, text: 'Run where, and when, the air is kindest.' }),
      h('p', {
        class: 'row-sub',
        text: `Runners breathe 4–6× more air than at rest. Slots are ranked by the dose of the run plus your trip from ${profile.areaName ?? 'home'}.`,
      }),
    ),
    skeleton(90),
    skeleton(220),
  );

  createMap(mapEl, { center: [12.965, 77.6], zoom: 12 })
    .then((m) => {
      mapApi = m;
      for (const p of meta.parks) m.marker([p.lat, p.lon], p.name, () => selectPark(p));
      m.drawZones(meta.parks.flatMap((p) => p.edges.map((e) => ({ ...e, kind: 'park_edge' }))));
    })
    .catch(() => {});

  async function load() {
    try {
      data = await api.run({
        lat: profile.lat,
        lon: profile.lon,
        sensitive,
        minutes: RUN_MINUTES,
        mode: profile.mode,
      });
      paint();
    } catch (err) {
      left.lastChild.replaceWith(errorCard(err.message, load));
    }
  }

  function paint() {
    const header = left.firstChild;
    clear(left).append(
      header,
      ...render(data.blocks, { today: data.meta.today, onSelectSlot }),
      detail,
      crewCard(),
      crewOut,
    );
  }

  function onSelectSlot(slot) {
    selectPark(
      meta.parks.find((p) => p.id === slot.parkId),
      slot,
    );
  }

  function selectPark(park, slot) {
    mapApi?.map.flyTo([park.lat, park.lon], 15, { duration: 0.8 });
    mapSummary.textContent = `Map zoomed to ${park.name}. ${park.tip}`;
    const when = slot
      ? `${dayLabel(dateOf(slot.time), data?.meta.today ?? dateOf(slot.time))} · ${hourLabel(hourOf(slot.time))}`
      : 'Pick a slot from Run Radar';
    clear(detail).append(
      h(
        'section',
        { class: 'card stack', style: { gap: '12px' } },
        h(
          'div',
          { class: 'route-top' },
          h('h2', { style: { 'font-size': '20px' }, text: park.name }),
          slot
            ? h('span', {
                class: 'pill',
                data: {
                  tone:
                    slot.advice.level === 'indoors' ? 'bad' : slot.advice.level === 'easy' ? 'warn' : 'good',
                },
                text: slot.advice.label,
              })
            : null,
        ),
        h('div', {
          class: 'row-sub',
          text: `${when} · loop ~${park.loopKm} km · open ${hourLabel(park.opens)}–${hourLabel(park.closes)} (assumed)`,
        }),
        h('p', { class: 'swap-why', text: park.tip }),
        h(
          'div',
          { class: 'hstack' },
          h(
            'button',
            { class: 'btn btn-accent', type: 'button', on: { click: () => runIt(park, slot, true) } },
            icon('play'),
            'Simulate run',
          ),
          h(
            'button',
            { class: 'btn btn-ghost', type: 'button', on: { click: () => runIt(park, slot, false) } },
            icon('locate'),
            'Run with GPS',
          ),
        ),
        h('p', { class: 'row-sub', text: 'Your watch buzzes if you drift onto a road edge.' }),
      ),
    );
    detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function runIt(park, slot, simulate) {
    await ensurePermission();
    trip?.stop();
    meterEl?.remove();
    const { day } = store.get();
    const meter = lungMeter({
      title: `${park.name} · ${simulate ? 'simulated run' : 'live run'}`,
      budgetUnits: day?.budgetUnits ?? 100,
      usedBefore: day?.usedUnits ?? 0,
      onStop: () => trip?.stop(),
    });
    meterEl = meter.el;
    document.body.append(meterEl);
    const loop = parkLoop(park);
    mapApi?.clear('routes');
    mapApi?.drawLine(loop, { dashed: false, weight: 4 });
    const ambient = (slot?.pm25 ?? 40) / SETTINGS.park_inner;
    trip = startTrip({
      points: loop,
      mode: 'run',
      pm25: ambient,
      minutes: RUN_MINUTES,
      simulate,
      zones: park.edges.map((e) => ({ ...e, kind: 'park_edge', factor: 1.15 })),
      onTick: (t) => {
        meter.update(t);
        mapApi?.me([t.pos.lat, t.pos.lon]);
      },
      onAlert: (a) => alertUser(a),
      onEnd: async (s) => {
        trip = null;
        meter.done(s);
        try {
          const rep = await api.runReport({
            parkId: park.id,
            minutes: Math.max(5, s.minutes || RUN_MINUTES),
            km: park.loopKm * 2,
          });
          detail.append(
            h(
              'section',
              { class: 'card stack', style: { 'margin-top': '12px' } },
              h('div', { class: 'eyebrow', text: 'Run report' }),
              h('h2', { style: { 'font-size': '22px' }, text: `${rep.units} units at ${rep.park}` }),
              h('p', {
                class: 'row-sub',
                text: `The same run on ORR at 9 am: ${rep.orrUnits} units. You breathed ${rep.savedPct}% less.`,
              }),
              messageCard(
                'Share your run',
                `Ran ${park.name} with Usiru: ${rep.units} lung units vs ${rep.orrUnits} on ORR at rush hour (${rep.savedPct}% less). Breathe smarter, Bengaluru.`,
              ),
            ),
          );
        } catch {
          toast('Report unavailable', 'Your run still counted.', 'warn');
        }
      },
    });
  }

  function crewCard() {
    let members = [];
    return h(
      'section',
      { class: 'section' },
      sectionHead(
        'Crew Call',
        h('span', { class: 'source-tag' }, icon('users', { width: '14', height: '14' }), 'Best shared slot'),
      ),
      h(
        'div',
        { class: 'card stack', style: { gap: '12px' } },
        h('p', {
          class: 'row-sub',
          text: `Where is your crew coming from? You're in ${profile.areaName ?? 'your area'}.`,
        }),
        chipGroup({
          label: 'Crew areas',
          options: meta.areas.map((a) => ({ value: a.id, label: a.name })),
          values: [],
          onChange: (v) => {
            members = v.slice(0, 11);
          },
        }),
        h(
          'button',
          {
            class: 'btn btn-primary',
            type: 'button',
            style: { 'justify-self': 'start' },
            on: {
              click: async (e) => {
                const btn = e.currentTarget;
                btn.disabled = true;
                clear(crewOut).append(skeleton(160));
                try {
                  const pts = [
                    { lat: profile.lat, lon: profile.lon },
                    ...members
                      .map((id) => meta.areas.find((a) => a.id === id))
                      .map(({ lat, lon }) => ({ lat, lon })),
                  ];
                  const res = await api.crew({ members: pts, minutes: RUN_MINUTES, sensitive });
                  clear(crewOut).append(
                    res.best
                      ? messageCard(
                          `Crew Call · ${res.when}${res.meta.message === 'gemini' ? ' · written by Gemini' : ''}`,
                          res.text,
                        )
                      : errorCard(res.text),
                  );
                } catch (err) {
                  clear(crewOut).append(errorCard(err.message));
                } finally {
                  btn.disabled = false;
                }
              },
            },
          },
          icon('users'),
          'Find our slot',
        ),
      ),
    );
  }

  load();
  return () => {
    trip?.stop();
    meterEl?.remove();
    mapApi?.destroy();
    main.classList.remove('wide');
  };
}
