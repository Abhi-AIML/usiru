/** Swap suggestions: simulated savings, an expandable "Why?", and Apply. */
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { section } from './shared.js';

/** Pick an icon that matches what the swap changes. */
export function swapIcon({ patch }) {
  const c = patch.changes;
  if (patch.type === 'home') {
    if (c.purifier) return 'filter';
    if (c.coil === false) return 'coil';
    if (c.incense) return 'incense';
    return 'flame';
  }
  if (c.mode) return { metro: 'metro', bus: 'bus' }[c.mode] ?? 'car';
  if (c.setting) return 'leaf';
  if (c.route) return 'route';
  return 'clock';
}

function costPill(s) {
  if (s.costInr > 0) return h('span', { class: 'pill', text: `~₹${s.costInr.toLocaleString('en-IN')}` });
  return s.patch.type === 'home' ? h('span', { class: 'pill', text: 'Free' }) : null;
}

/** Disclosure button that toggles `panel` and keeps aria-expanded in sync. */
function disclosure(label, panel) {
  const btn = h(
    'button',
    { class: 'link-btn', type: 'button', aria: { expanded: 'false', controls: panel.id } },
    label,
  );
  btn.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
  return btn;
}

function swapRow(s, ctx) {
  const more = h(
    'div',
    { class: 'swap-more', id: `why-${s.id.replace(/[^a-z0-9]/gi, '-')}`, hidden: true },
    h('p', { class: 'swap-why', text: s.why ?? s.detail }),
    h(
      'div',
      { class: 'hstack' },
      s.co2SavedKg > 0
        ? h('span', { class: 'pill', data: { tone: 'good' }, text: `−${s.co2SavedKg} kg CO₂` })
        : null,
      costPill(s),
    ),
  );
  const apply = ctx.onApplySwap
    ? h('button', { class: 'link-btn', type: 'button', on: { click: () => ctx.onApplySwap(s) } }, 'Apply')
    : null;
  return h(
    'div',
    { class: 'row swap' },
    h('span', { class: 'swap-ico' }, icon(swapIcon(s))),
    h(
      'div',
      { class: 'stack', style: { gap: '2px' } },
      h('div', { class: 'row-title', text: s.title }),
      h('div', { class: 'row-sub', text: s.detail }),
      h('div', { class: 'hstack', style: { 'margin-top': '6px' } }, disclosure('Why?', more), apply),
    ),
    h(
      'div',
      { class: 'saved' },
      h('div', { class: 'v', text: `−${s.savedPct}%` }),
      h('div', { class: 'k', text: `${s.savedUnits} units` }),
    ),
    more,
  );
}

const nothingToFix = () =>
  h(
    'div',
    { class: 'insight', data: { tone: 'good' } },
    h(
      'div',
      {},
      h('h2', { text: 'Nothing big to fix' }),
      h('p', { text: "Your day is already well planned for today's air." }),
    ),
  );

export const swaps = ({ items }, ctx) =>
  items.length
    ? section(
        'Swaps that matter',
        'Simulated on your day',
        h(
          'div',
          { class: 'rows' },
          items.map((s) => swapRow(s, ctx)),
        ),
      )
    : nothingToFix();
