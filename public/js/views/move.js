/**
 * Move: Breath Routes + Recirc Ping + Live Lung Meter.
 */
import { h, clear, debounce } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { createMap } from '../map.js';
import { startTrip } from '../trip.js';
import { lungMeter } from '../meter.js';
import { alertUser, ensurePermission } from '../notify.js';
import { announce, errorCard, sectionHead, segmented, skeleton, toast } from '../ui.js';
import { hourLabel, istParts } from '/engine/time.js';

const MODES = [
  { value: 'two_wheeler', label: 'Bike' },
  { value: 'car_ac', label: 'Car' },
  { value: 'bus', label: 'Bus' },
  { value: 'auto', label: 'Auto' },
  { value: 'cycle', label: 'Cycle' },
];
const QUICK = ['Manyata Tech Park', 'MG Road', 'Whitefield', 'Electronic City', 'Cubbon Park'];

export function mountMove(main, { meta }) {
  const { profile } = store.get();
  const state = {
    from: { name: profile.areaName, lat: profile.lat, lon: profile.lon },
    to: null,
    mode: MODES.some((m) => m.value === profile.mode) ? profile.mode : 'two_wheeler',
    departHour: null,
    result: null,
    selected: null,
  };
  let mapApi = null;
  let trip = null;
  let meterEl = null;

  const results = h('div', { class: 'stack', style: { gap: '12px' } });
  // The map is visual; this live text tells screen-reader users what it currently shows.
  const mapSummary = h(
    'p',
    { class: 'sr-only', id: 'route-map-summary', aria: { live: 'polite' } },
    'No route drawn yet.',
  );
  const mapEl = h(
    'div',
    { class: 'map-pane', role: 'region', aria: { label: 'Route map', describedby: 'route-map-summary' } },
    mapSummary,
  );

  const toInput = placeInput('To', '', (p) => {
    state.to = p;
  });
  const fromInput = placeInput('From', state.from.name ?? '', (p) => {
    state.from = p;
  });
  const quick = h(
    'div',
    { class: 'chips scroll' },
    QUICK.map((name) =>
      h(
        'button',
        {
          class: 'chip',
          type: 'button',
          on: {
            click: () => {
              const hit = [...meta.areas, ...meta.parks].find((a) => a.name === name);
              state.to = { name, lat: hit.lat, lon: hit.lon };
              toInput.set(name);
              find();
            },
          },
        },
        name,
      ),
    ),
  );

  const nowH = istParts().hour;
  const depart = h(
    'select',
    {
      class: 'select',
      id: 'depart',
      on: {
        change: (e) => {
          state.departHour = e.target.value === 'now' ? null : Number(e.target.value);
        },
      },
    },
    h('option', { value: 'now', text: 'Leave now' }),
    Array.from({ length: 23 - nowH }, (_, i) => nowH + 1 + i).map((hr) =>
      h('option', { value: String(hr), text: `Leave at ${hourLabel(hr)}` }),
    ),
  );

  const form = h(
    'form',
    {
      class: 'card stack',
      style: { gap: '14px' },
      on: {
        submit: (e) => {
          e.preventDefault();
          find();
        },
      },
    },
    h('div', { class: 'eyebrow', text: 'Breath Routes' }),
    h('h1', { style: { 'font-size': '26px' }, text: 'The cleanest way there, not just the fastest.' }),
    fromInput.el,
    toInput.el,
    quick,
    h(
      'div',
      { class: 'field' },
      h('label', { text: "How you're going" }),
      segmented({
        label: 'Travel mode',
        options: MODES,
        value: state.mode,
        onChange: (v) => {
          state.mode = v;
        },
      }),
    ),
    h('div', { class: 'field' }, h('label', { for: 'depart', text: 'When' }), depart),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, icon('route'), 'Find breath routes'),
  );

  clear(main).classList.add('wide');
  main.append(
    h(
      'div',
      { class: 'view split' },
      h('div', { class: 'stack', style: { gap: '16px' } }, form, results),
      mapEl,
    ),
  );

  createMap(mapEl, { center: [profile.lat, profile.lon], zoom: 12 })
    .then((m) => {
      mapApi = m;
      m.drawZones(meta.hotspots);
      m.marker([profile.lat, profile.lon], profile.areaName ?? 'Home');
    })
    .catch(() =>
      mapEl.append(
        h('p', {
          class: 'row-sub',
          style: { padding: '16px' },
          text: 'Map unavailable offline. Routes still work.',
        }),
      ),
    );

  async function find() {
    if (!state.to) return toast('Where to?', 'Pick a destination from the list.', 'warn');
    clear(results).append(skeleton(130), skeleton(130));
    try {
      state.result = await api.routes({
        from: pick(state.from),
        to: pick(state.to),
        mode: state.mode,
        departHour: state.departHour ?? undefined,
      });
      state.selected = state.result.options[0].id;
      paintResults();
      drawAll();
      announce(
        `${state.result.options.length} routes found. Cleanest: ${state.result.options[0].title}, ${state.result.options[0].score.units} units.`,
      );
    } catch (err) {
      clear(results).append(errorCard(err.message, find));
    }
  }

  function paintResults() {
    const r = state.result;
    const best = r.bestDeparture;
    clear(results).append(
      sectionHead(
        `Leaving ${hourLabel(r.hour)} · area PM2.5 ${r.pm25}`,
        h('span', { class: 'source-tag', text: r.meta.routing === 'osrm' ? 'OSRM roads' : 'Estimated path' }),
      ),
      ...r.options.map((o) => routeCard(o)),
      sectionHead('Best time to leave'),
      h(
        'div',
        { class: 'dep-row' },
        r.departures.map((d) =>
          h(
            'div',
            { class: ['dep', d.hour === best.hour && 'best'] },
            h('div', { class: 'h', text: hourLabel(d.hour) }),
            h('div', { class: 'u', text: `${d.units}u` }),
            h('div', { class: 'h', text: `${d.minutes} min` }),
          ),
        ),
      ),
      h(
        'div',
        { class: 'hstack' },
        h(
          'button',
          { class: 'btn btn-accent', type: 'button', on: { click: () => go(true) } },
          icon('play'),
          'Simulate trip',
        ),
        h(
          'button',
          { class: 'btn btn-ghost', type: 'button', on: { click: () => go(false) } },
          icon('locate'),
          'Start with GPS',
        ),
      ),
      h('p', {
        class: 'row-sub',
        text: 'Recirc Ping alerts you (and your paired watch) when you enter or leave a hotspot.',
      }),
    );
  }

  function routeCard(o) {
    const sel = o.id === state.selected;
    const btn = h(
      'button',
      {
        class: 'route-card',
        type: 'button',
        aria: { pressed: String(sel) },
        on: {
          click: () => {
            state.selected = o.id;
            paintResults();
            drawAll();
          },
        },
      },
      h(
        'div',
        { class: 'route-top' },
        h(
          'span',
          { class: 'hstack' },
          icon(o.kind === 'metro' ? 'metro' : o.cleanest ? 'leaf' : 'route', { width: '18', height: '18' }),
          h('span', { class: 'route-title', text: o.title }),
        ),
        o.deltaPct < 0
          ? h('span', { class: 'pill', data: { tone: 'good' }, text: `${o.deltaPct}% dose` })
          : o.fastest
            ? h('span', { class: 'pill', text: 'Fastest' })
            : h('span', { class: 'pill', data: { tone: 'warn' }, text: `+${o.deltaPct}% dose` }),
      ),
      h(
        'div',
        { class: 'route-metrics' },
        metric(`${o.score.minutes}`, 'min'),
        metric(`${o.score.units}`, 'lung units'),
        metric(`${o.score.km}`, 'km'),
        metric(`${o.score.co2Kg}`, 'kg CO₂'),
      ),
      o.score.hotspots.length
        ? h('div', { class: 'route-hot' }, `Passes: ${o.score.hotspots.map((z) => z.name).join(', ')}`)
        : h('div', {
            class: 'route-hot',
            text: o.estimated
              ? 'Estimate: assumes a metro line covers most of your trip'
              : 'Avoids known hotspots',
          }),
    );
    return btn;
  }

  function drawAll() {
    if (!mapApi || !state.result) return;
    mapApi.clear('routes');
    for (const o of state.result.options) {
      if (o.id === state.selected) continue;
      if (o.kind === 'metro') mapApi.drawLine(o.points);
      else mapApi.drawRoute(o.score.segments, { selected: false });
    }
    const sel = state.result.options.find((o) => o.id === state.selected);
    const drawn =
      sel.kind === 'metro'
        ? mapApi.drawLine(sel.points, { dashed: true, weight: 5 })
        : mapApi.drawRoute(sel.score.segments);
    mapApi.fit(drawn.getBounds());
    const passes = sel.score.hotspots.map((z) => z.name).join(', ');
    mapSummary.textContent = `Map shows ${sel.title}: ${sel.score.minutes} minutes, ${sel.score.units} lung units${passes ? `, passing ${passes}` : ''}.`;
  }

  async function go(simulate) {
    const sel = state.result.options.find((o) => o.id === state.selected);
    await ensurePermission();
    trip?.stop();
    meterEl?.remove();
    const { day } = store.get();
    const meter = lungMeter({
      title: `${sel.title} · ${simulate ? 'simulated' : 'live GPS'}`,
      budgetUnits: day?.budgetUnits ?? 100,
      usedBefore: day?.usedUnits ?? 0,
      onStop: () => trip?.stop(),
    });
    meterEl = meter.el;
    document.body.append(meterEl);
    if (!matchMedia('(min-width: 960px)').matches)
      mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const path = sel.kind === 'metro' ? sel.points : sel.score.segments.flatMap((s) => s.points);
    trip = startTrip({
      points: path,
      mode: sel.mode,
      pm25: state.result.pm25,
      zones: state.result.zones,
      minutes: sel.score.minutes,
      simulate,
      onTick: (t) => {
        meter.update(t);
        mapApi?.me([t.pos.lat, t.pos.lon]);
      },
      onAlert: (a) => alertUser(a),
      onEnd: (s) => {
        meter.done(s, `Planned ${sel.score.units}.`);
        trip = null;
      },
    });
  }

  return () => {
    trip?.stop();
    meterEl?.remove();
    mapApi?.destroy();
    main.classList.remove('wide');
  };
}

const pick = (p) => ({ lat: p.lat, lon: p.lon });
const metric = (v, k) =>
  h('div', { class: 'metric' }, h('div', { class: 'v', text: v }), h('div', { class: 'k', text: k }));

/** Accessible combobox with debounced place search. */
function placeInput(label, initial, onPick) {
  const id = `place-${label.toLowerCase()}`;
  const listId = `${id}-list`;
  const input = h('input', {
    class: 'input',
    id,
    type: 'text',
    value: initial,
    autocomplete: 'off',
    role: 'combobox',
    placeholder: label === 'To' ? 'Office, park, area…' : 'Your start',
    aria: { autocomplete: 'list', expanded: 'false', controls: listId },
  });
  const list = h('ul', { class: 'suggest-list', id: listId, role: 'listbox', hidden: true });
  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };
  const search = debounce(async (q) => {
    if (q.trim().length < 2) return close();
    try {
      const { results } = await api.geocode(q);
      clear(list).append(
        ...results.map((r) =>
          h(
            'li',
            { role: 'option' },
            h(
              'button',
              {
                type: 'button',
                on: {
                  click: () => {
                    input.value = r.name;
                    onPick(r);
                    close();
                  },
                },
              },
              r.name,
              ' ',
              h('small', { text: r.kind }),
            ),
          ),
        ),
      );
      list.hidden = !results.length;
      input.setAttribute('aria-expanded', String(!list.hidden));
    } catch {
      close();
    }
  }, 350);
  input.addEventListener('input', () => search(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown' && !list.hidden) {
      list.querySelector('button')?.focus();
      e.preventDefault();
    }
  });
  list.addEventListener('keydown', (e) => {
    const items = [...list.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') items[Math.min(items.length - 1, i + 1)]?.focus();
    if (e.key === 'ArrowUp') (i <= 0 ? input : items[i - 1]).focus();
    if (e.key === 'Escape') {
      close();
      input.focus();
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) e.preventDefault();
  });
  document.addEventListener('click', (e) => {
    if (!el.contains(e.target)) close();
  });
  const el = h('div', { class: 'field suggest' }, h('label', { for: id, text: label }), input, list);
  return {
    el,
    set: (v) => {
      input.value = v;
    },
  };
}
