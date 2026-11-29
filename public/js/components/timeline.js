/** Next-24-hours PM2.5 bar chart with inversion markers and a text alternative. */
import { h } from '../dom.js';
import { hourLabel, hourOf } from '/engine/time.js';

const LEGEND = [
  ['good', 'Good'],
  ['satisfactory', 'OK'],
  ['moderate', 'Moderate'],
  ['poor', 'Poor'],
];
const MIN_SCALE = 60; // µg/m³: keeps clean days from looking alarming
const LABEL_EVERY = 3; // hours

const extreme = (hours, better) => hours.reduce((a, b) => (better(b.pm25, a.pm25) ? b : a));

function bar(x, i, max) {
  return h(
    'div',
    {
      class: ['bar', i === 0 && 'now'],
      data: { band: x.band },
      title: `${hourLabel(hourOf(x.time))}: ${x.pm25} µg/m³${x.inversion ? ' · inversion' : ''}`,
    },
    x.inversion ? h('span', { class: 'inv', aria: { hidden: 'true' }, text: '▲' }) : null,
    h('i', { style: { height: `${Math.max(6, (x.pm25 / max) * 100)}%`, '--i': i } }),
  );
}

export function timeline({ hours }) {
  const max = Math.max(MIN_SCALE, ...hours.map((x) => x.pm25));
  const peak = extreme(hours, (a, b) => a > b);
  const low = extreme(hours, (a, b) => a < b);
  const summary = `Next ${hours.length} hours of PM2.5. Lowest ${low.pm25} at ${hourLabel(hourOf(low.time))}, highest ${peak.pm25} at ${hourLabel(hourOf(peak.time))}.`;
  return h(
    'section',
    { class: 'card timeline' },
    h(
      'div',
      { class: 'section-head', style: { 'margin-top': '0' } },
      h('h2', { text: 'Next 24 hours' }),
      h('span', { class: 'source-tag', text: `Low ${low.pm25} · Peak ${peak.pm25}` }),
    ),
    h(
      'div',
      { class: 'bars', role: 'img', tabindex: '0', aria: { label: summary } },
      hours.map((x, i) => bar(x, i, max)),
    ),
    h(
      'div',
      { class: 'bar-labels', aria: { hidden: 'true' } },
      hours.map((x, i) =>
        h('span', {
          text: i === 0 ? 'now' : i % LABEL_EVERY === 0 ? hourLabel(hourOf(x.time)).replace(' ', '') : '',
        }),
      ),
    ),
    h(
      'div',
      { class: 'legend' },
      LEGEND.map(([band, label]) => h('span', { data: { band } }, h('i', { class: 'dot' }), label)),
      h('span', {}, h('b', { style: { color: 'var(--warn)' }, text: '▲' }), 'Inversion (trapped air)'),
    ),
  );
}
