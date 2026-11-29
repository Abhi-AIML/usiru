/**
 * Today: server-composed surface (air, budget, timeline, windows, breakdown, swaps)
 * plus an inline "My day" editor. Applying a swap or editing an activity re-plans instantly.
 */
import { h, clear, debounce } from '../dom.js';
import { icon, KIND_ICON, MODE_ICON } from '../icons.js';
import { render } from '../render.js';
import { api } from '../api.js';
import { store, apiProfile } from '../store.js';
import { announce, errorCard, sectionHead, skeleton, toast } from '../ui.js';
import { hourLabel } from '/engine/time.js';

const MODE_OPTS = [
  ['two_wheeler', 'Bike'],
  ['car_ac', 'Car (AC)'],
  ['car_open', 'Car (windows open)'],
  ['auto', 'Auto'],
  ['bus', 'Bus'],
  ['metro', 'Metro'],
  ['cycle', 'Cycle'],
  ['walk', 'Walk'],
];
const SETTING_OPTS = [
  ['park_inner', 'Park, inner paths'],
  ['park_edge', 'Park, road edge'],
  ['road', 'Streets'],
];

export function mountToday(main) {
  let last = null;

  async function load({ quiet = false } = {}) {
    const { profile, activities } = store.get();
    if (!quiet || !last) paintLoading();
    try {
      last = await api.plan(apiProfile(profile), activities ?? undefined);
      store.set({ day: last.day, ...(activities ? {} : { activities: last.activities }) });
      paint(last);
    } catch (err) {
      clear(main).append(
        h(
          'div',
          { class: 'view' },
          errorCard(err.message, () => load()),
        ),
      );
    }
  }

  function paintLoading() {
    clear(main).append(
      h(
        'div',
        { class: 'view', aria: { busy: 'true' } },
        skeleton(220),
        skeleton(80),
        skeleton(170),
        skeleton(160),
      ),
    );
  }

  function applySwap(s) {
    const { profile, activities } = store.get();
    if (s.patch.type === 'home')
      store.set({ profile: { ...profile, home: { ...profile.home, ...s.patch.changes } } });
    else
      store.set({
        activities: activities.map((a) => (a.id === s.patch.id ? { ...a, ...s.patch.changes } : a)),
      });
    toast(`Applied: ${s.title}`, `−${s.savedPct}% of today's budget`, 'good', 2600);
    announce(`Applied ${s.title}. Re-planning your day.`);
    load({ quiet: true });
  }

  const replan = debounce(() => load({ quiet: true }), 450);

  function paint(plan) {
    const scrollY = window.scrollY;
    const blocks = render(plan.blocks, { today: plan.meta.today, onApplySwap: applySwap });
    const byType = (t) => plan.blocks.map((b, i) => (b.type === t ? i : -1)).filter((i) => i >= 0);
    const insertAt = byType('breakdown')[0] ?? blocks.length;
    blocks.splice(insertAt, 0, myDay(plan));
    const title = h('h1', {
      class: 'sr-only',
      text: `Today's air${store.get().profile.areaName ? ` in ${store.get().profile.areaName}` : ''}`,
    });
    clear(main).append(
      h(
        'div',
        { class: 'view' },
        title,
        blocks,
        h('p', {
          class: 'source-tag',
          text: `Narration: ${plan.meta.narration === 'gemini' ? "Gemini, grounded on Usiru's numbers" : 'rule-based'} · Forecast: ${plan.meta.forecast === 'open-meteo' ? 'Open-Meteo (CAMS)' : 'typical estimate'}`,
        }),
      ),
    );
    window.scrollTo({ top: scrollY });
  }

  function myDay(plan) {
    const { activities } = store.get();
    const units = Object.fromEntries(
      (plan.blocks.find((b) => b.type === 'breakdown')?.props.items ?? []).map((b) => [b.id, b.units]),
    );
    return h(
      'section',
      { class: 'section' },
      sectionHead('My day', h('span', { class: 'source-tag', text: 'Tap to edit' })),
      h(
        'div',
        { class: 'rows' },
        (activities ?? plan.activities).map((a) => activityRow(a, units[a.id])),
      ),
    );
  }

  function activityRow(a, units) {
    const sub = `${hourLabel(a.startHour)}${a.startMinute ? `:${String(a.startMinute).padStart(2, '0')}` : ''} · ${a.minutes} min${a.mode ? ` · ${MODE_OPTS.find(([v]) => v === a.mode)?.[1] ?? ''}` : ''}${a.setting ? ` · ${SETTING_OPTS.find(([v]) => v === a.setting)?.[1] ?? ''}` : ''}`;
    const editId = `edit-${a.id}`;
    const edit = h(
      'div',
      { class: 'act-edit', id: editId, hidden: true, style: { padding: '0 16px 14px' } },
      field(
        'Start',
        select(
          Array.from({ length: 19 }, (_, i) => [String(i + 5), hourLabel(i + 5)]),
          String(a.startHour),
          (v) => update(a.id, { startHour: Number(v), startMinute: 0 }),
        ),
      ),
      field(
        'Minutes',
        h('input', {
          class: 'input',
          type: 'number',
          min: '5',
          max: '600',
          step: '5',
          value: String(a.minutes),
          inputmode: 'numeric',
          on: {
            change: (e) =>
              update(a.id, { minutes: Math.max(5, Math.min(600, Number(e.target.value) || a.minutes)) }),
          },
        }),
      ),
      a.kind === 'commute'
        ? field(
            'Mode',
            select(MODE_OPTS, a.mode, (v) => update(a.id, { mode: v })),
          )
        : null,
      a.kind === 'commute' && a.mode !== 'metro'
        ? field(
            'Route',
            select(
              [
                ['arterial', 'Main roads / ORR'],
                ['road', 'Side roads'],
              ],
              a.route ?? 'road',
              (v) => update(a.id, { route: v }),
            ),
          )
        : null,
      ['run', 'walk', 'play'].includes(a.kind)
        ? field(
            'Where',
            select(SETTING_OPTS, a.setting ?? 'road', (v) => update(a.id, { setting: v })),
          )
        : null,
    );
    const head = h(
      'button',
      {
        class: 'row act',
        type: 'button',
        style: { width: '100%', border: '0', background: 'none', 'text-align': 'left' },
        aria: { expanded: 'false', controls: editId },
      },
      h('span', { class: 'act-ico' }, icon(a.mode ? MODE_ICON[a.mode] : (KIND_ICON[a.kind] ?? 'home'))),
      h(
        'div',
        {},
        h('div', { class: 'row-title', text: a.label }),
        h('div', { class: 'row-sub', text: sub }),
      ),
      h('span', { class: 'act-units', text: units !== undefined ? `${units}u` : '' }),
    );
    head.addEventListener('click', () => {
      edit.hidden = !edit.hidden;
      head.setAttribute('aria-expanded', String(!edit.hidden));
    });
    return h('div', { class: 'act-wrap' }, head, edit);
  }

  function update(id, changes) {
    const { activities } = store.get();
    store.set({ activities: activities.map((a) => (a.id === id ? { ...a, ...changes } : a)) });
    replan();
  }

  load();
  return () => {};
}

function field(label, control) {
  const id = `f-${Math.random().toString(36).slice(2, 8)}`;
  control.id = id;
  return h('div', { class: 'field' }, h('label', { for: id, text: label }), control);
}

function select(options, value, onChange) {
  return h(
    'select',
    { class: 'select', on: { change: (e) => onChange(e.target.value) } },
    options.map(([v, l]) => h('option', { value: v, selected: v === value, text: l })),
  );
}
