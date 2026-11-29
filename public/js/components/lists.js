/** Row-based catalog components: clean windows, dose breakdown, run slots. */
import { h } from '../dom.js';
import { icon, KIND_ICON } from '../icons.js';
import { dateOf, dayLabel, hourLabel, hourOf } from '/engine/time.js';
import { bandFor } from '/engine/aqi.js';
import { bandValue, section } from './shared.js';

/** Categorical palette for breakdown slices (distinct from the AQI band colours). */
const CATEGORICAL = [
  '#8fdc9a',
  '#8ab4ff',
  '#f2c14e',
  '#ff8f7a',
  '#c9a2f5',
  '#6fd3c7',
  '#e8b07a',
  '#b8c4bd',
  '#f59ac2',
  '#9fc96b',
];
const sliceColor = (i) => CATEGORICAL[i % CATEGORICAL.length];

export const windows = ({ title, items }) =>
  section(
    title,
    null,
    h(
      'div',
      { class: 'rows' },
      items.map((w) =>
        h(
          'div',
          { class: 'row', data: { band: bandFor(w.meanPm25).id } },
          h('span', { class: 'act-ico' }, icon('clock')),
          h(
            'div',
            {},
            h('div', { class: 'row-title', text: w.label ?? hourLabel(hourOf(w.start)) }),
            h('div', {
              class: 'row-sub',
              text: w.hours ? `${w.hours} clean hours in a row` : 'Cleanest hour',
            }),
          ),
          bandValue(`~${w.meanPm25}`),
        ),
      ),
    ),
  );

export const breakdown = ({ items }) =>
  section(
    'Where your dose comes from',
    null,
    h(
      'div',
      { class: 'card stack' },
      h(
        'div',
        {
          class: 'stackbar',
          role: 'img',
          aria: { label: items.map((b) => `${b.label} ${b.share}%`).join(', ') },
        },
        items.map((b, i) =>
          h('i', {
            style: { 'flex-grow': Math.max(b.share, 1), '--c': sliceColor(i) },
            title: `${b.label}: ${b.share}%`,
          }),
        ),
      ),
      h(
        'div',
        { class: 'stack' },
        items.map((b, i) =>
          h(
            'div',
            { class: 'hstack', style: { 'justify-content': 'space-between' } },
            h(
              'span',
              { class: 'hstack' },
              h('i', { class: 'dot', style: { '--c': sliceColor(i) } }),
              icon(KIND_ICON[b.kind] ?? 'home', { width: '15', height: '15' }),
              b.label,
            ),
            h('span', { class: 'num muted', text: `${b.units}u · ${b.share}%` }),
          ),
        ),
      ),
    ),
  );

const RANK_ONE_STYLE = {
  background: 'var(--accent)',
  color: 'var(--accent-ink)',
  'border-color': 'var(--accent)',
};

function slotRow(s, i, ctx) {
  const day = dayLabel(dateOf(s.time), ctx.today ?? dateOf(s.time));
  const meta = [day, hourLabel(hourOf(s.time)), s.advice.label, s.inversion ? 'inversion' : null]
    .filter(Boolean)
    .join(' · ');
  return h(
    'div',
    { class: 'row', data: { band: s.band } },
    h('span', { class: 'step-num', style: i === 0 ? RANK_ONE_STYLE : {}, text: String(i + 1) }),
    h(
      'div',
      {},
      h('div', { class: 'row-title', text: s.parkName }),
      h('div', { class: 'row-sub', text: meta }),
    ),
    h(
      'div',
      { class: 'stack', style: { 'justify-items': 'end' } },
      bandValue(`${s.pm25}`),
      ctx.onSelectSlot
        ? h('button', { class: 'link-btn', type: 'button', on: { click: () => ctx.onSelectSlot(s) } }, 'Show')
        : h('span', { class: 'row-sub num', text: `${s.totalUnits}u` }),
    ),
  );
}

export const runSlots = ({ items }, ctx) =>
  section(
    'Run Radar · next 48 h',
    'incl. your trip there',
    h(
      'div',
      { class: 'rows' },
      items.map((s, i) => slotRow(s, i, ctx)),
    ),
  );
