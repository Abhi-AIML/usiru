/**
 * Catalog renderer (client side of the A2UI-style contract).
 * Each registered block type maps to a native component. Unknown types render nothing.
 * Props are treated as data: only textContent and whitelisted attributes are used.
 */
import { h, svg, countTo } from './dom.js';
import { icon, KIND_ICON } from './icons.js';
import { dayLabel, hourLabel } from '/engine/time.js';
import { toast } from './ui.js';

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
const hourOf = (iso) => Number(iso.slice(11, 13));

export function setAura(band) {
  document.documentElement.style.setProperty('--aura', `var(--band-${band})`);
}

const C = {
  heading: ({ text, eyebrow }) =>
    h(
      'div',
      { class: 'section-head' },
      h('div', {}, eyebrow ? h('div', { class: 'eyebrow', text: eyebrow }) : null, h('h2', { text })),
    ),

  text: ({ text, tone }) => h('p', { class: 'text-block', data: tone ? { tone } : {} }, text),

  insight: ({ title, body, tone }) =>
    h(
      'article',
      { class: 'insight', data: { tone } },
      h('div', {}, h('h2', { text: title }), h('p', { text: body })),
    ),

  airNow: ({ pm25, band, label, kn, advice, source, area }) => {
    setAura(band);
    const value = h('span', { class: 'pm-value num', text: '0' });
    requestAnimationFrame(() => countTo(value, pm25));
    return h(
      'section',
      { class: 'air-hero', aria: { label: `Air now: PM2.5 ${pm25} micrograms per cubic metre, ${label}` } },
      h(
        'div',
        { class: 'where' },
        icon('pin', { width: '16', height: '16' }),
        area ?? 'Your area',
        h('span', { class: 'muted', text: '·' }),
        h('span', { class: 'muted', text: 'now' }),
      ),
      h('div', { class: 'pm' }, value, h('span', { class: 'pm-unit' }, 'µg/m³', h('br'), 'PM2.5')),
      h(
        'div',
        { class: 'band-pill', data: { band } },
        h('span', { class: 'glyph', aria: { hidden: 'true' }, text: '●' }),
        label,
        h('span', { class: 'muted', text: '·' }),
        h('span', { lang: 'kn', text: kn }),
      ),
      h('p', { class: 'advice', text: advice }),
      h(
        'span',
        { class: 'source-tag' },
        source === 'estimate'
          ? 'Live data unavailable · typical Bengaluru estimate'
          : 'Live · Open-Meteo / CAMS forecast',
      ),
    );
  },

  budget: ({ used, budget, pct, cigarettes, status, strictest }) => {
    const R = 60;
    const CIRC = 2 * Math.PI * R;
    const ringColor = status === 'over' ? 'var(--bad)' : status === 'near' ? 'var(--warn)' : 'var(--accent)';
    const ring = svg('0 0 148 148', [
      ['circle', { class: 'track', cx: '74', cy: '74', r: String(R), fill: 'none', 'stroke-width': '12' }],
      [
        'circle',
        {
          class: 'fill',
          cx: '74',
          cy: '74',
          r: String(R),
          fill: 'none',
          'stroke-width': '12',
          'stroke-dasharray': String(CIRC),
          'stroke-dashoffset': String(CIRC),
        },
      ],
      [
        'circle',
        {
          class: 'over',
          cx: '74',
          cy: '74',
          r: String(R - 14),
          fill: 'none',
          'stroke-width': '5',
          'stroke-dasharray': String(2 * Math.PI * (R - 14)),
          'stroke-dashoffset': String(2 * Math.PI * (R - 14)),
        },
      ],
    ]);
    const [, fill, over] = ring.children;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fill.style.stroke = ringColor;
        fill.setAttribute('stroke-dashoffset', String(CIRC * (1 - Math.min(pct, 100) / 100)));
        if (pct > 100)
          over.setAttribute(
            'stroke-dashoffset',
            String(2 * Math.PI * (R - 14) * (1 - Math.min(pct - 100, 100) / 100)),
          );
      }),
    );
    const big = h('div', { class: 'big', text: '0%' });
    requestAnimationFrame(() => countTo(big, pct, { suffix: '%' }));
    return h(
      'section',
      {
        class: 'card budget',
        aria: { label: `Breath budget: ${pct} percent used, ${used} of ${budget} units` },
      },
      h(
        'div',
        { class: 'ring' },
        ring,
        h('div', { class: 'ring-center' }, big, h('div', { class: 'small', text: "of today's budget" })),
      ),
      h(
        'div',
        { class: 'budget-stats' },
        h(
          'div',
          { class: 'stat' },
          h('div', { class: 'k', text: 'Inhaled today (est.)' }),
          h('div', { class: 'v', text: `${used} / ${budget} units` }),
        ),
        h(
          'div',
          { class: 'stat' },
          h('div', { class: 'k', text: 'Cigarette-equivalent' }),
          h('div', { class: 'v', text: `≈ ${cigarettes}` }),
        ),
        strictest
          ? h(
              'div',
              { class: 'stat' },
              h('div', { class: 'k', text: 'Budget set by' }),
              h('div', {
                class: 'v',
                style: { 'font-family': 'var(--font)', 'font-size': '15px' },
                text: `${strictest[0].toUpperCase()}${strictest.slice(1)} in the home`,
              }),
            )
          : null,
      ),
    );
  },

  timeline: ({ hours }) => {
    const max = Math.max(60, ...hours.map((x) => x.pm25));
    const peak = hours.reduce((a, b) => (b.pm25 > a.pm25 ? b : a));
    const low = hours.reduce((a, b) => (b.pm25 < a.pm25 ? b : a));
    const bars = h(
      'div',
      {
        class: 'bars',
        role: 'img',
        tabindex: '0',
        aria: {
          label: `Next ${hours.length} hours of PM2.5. Lowest ${low.pm25} at ${hourLabel(hourOf(low.time))}, highest ${peak.pm25} at ${hourLabel(hourOf(peak.time))}.`,
        },
      },
      hours.map((x, i) =>
        h(
          'div',
          {
            class: ['bar', i === 0 && 'now'],
            data: { band: x.band },
            title: `${hourLabel(hourOf(x.time))}: ${x.pm25} µg/m³${x.inversion ? ' · inversion' : ''}`,
          },
          x.inversion ? h('span', { class: 'inv', aria: { hidden: 'true' }, text: '▲' }) : null,
          h('i', { style: { height: `${Math.max(6, (x.pm25 / max) * 100)}%`, '--i': i } }),
        ),
      ),
    );
    const labels = h(
      'div',
      { class: 'bar-labels', aria: { hidden: 'true' } },
      hours.map((x, i) =>
        h('span', { text: i === 0 ? 'now' : i % 3 === 0 ? hourLabel(hourOf(x.time)).replace(' ', '') : '' }),
      ),
    );
    return h(
      'section',
      { class: 'card timeline' },
      h(
        'div',
        { class: 'section-head', style: { 'margin-top': '0' } },
        h('h2', { text: 'Next 24 hours' }),
        h('span', { class: 'source-tag', text: `Low ${low.pm25} · Peak ${peak.pm25}` }),
      ),
      bars,
      labels,
      h(
        'div',
        { class: 'legend' },
        ['good', 'satisfactory', 'moderate', 'poor'].map((b) =>
          h(
            'span',
            { data: { band: b } },
            h('i', { class: 'dot' }),
            b === 'satisfactory' ? 'OK' : b[0].toUpperCase() + b.slice(1),
          ),
        ),
        h('span', {}, h('b', { style: { color: 'var(--warn)' }, text: '▲' }), 'Inversion (trapped air)'),
      ),
    );
  },

  windows: ({ title, items }) =>
    h(
      'section',
      { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', { text: title })),
      h(
        'div',
        { class: 'rows' },
        items.map((w) =>
          h(
            'div',
            { class: 'row', data: { band: bandOf(w.meanPm25) } },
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
            h(
              'div',
              { class: 'hstack' },
              h('i', { class: 'dot' }),
              h('span', { class: 'num', text: `~${w.meanPm25}` }),
            ),
          ),
        ),
      ),
    ),

  breakdown: ({ items }) => {
    const color = (i) => CATEGORICAL[i % CATEGORICAL.length];
    return h(
      'section',
      { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', { text: 'Where your dose comes from' })),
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
              style: { 'flex-grow': Math.max(b.share, 1), '--c': color(i) },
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
                h('i', { class: 'dot', style: { '--c': color(i) } }),
                icon(KIND_ICON[b.kind] ?? 'home', { width: '15', height: '15' }),
                b.label,
              ),
              h('span', { class: 'num muted', text: `${b.units}u · ${b.share}%` }),
            ),
          ),
        ),
      ),
    );
  },

  swaps: ({ items }, ctx) => {
    if (!items.length)
      return h(
        'div',
        { class: 'insight', data: { tone: 'good' } },
        h(
          'div',
          {},
          h('h2', { text: 'Nothing big to fix' }),
          h('p', { text: "Your day is already well planned for today's air." }),
        ),
      );
    return h(
      'section',
      { class: 'section' },
      h(
        'div',
        { class: 'section-head' },
        h('h2', { text: 'Swaps that matter' }),
        h('span', { class: 'source-tag', text: 'Simulated on your day' }),
      ),
      h(
        'div',
        { class: 'rows' },
        items.map((s) => swapRow(s, ctx)),
      ),
    );
  },

  runSlots: ({ items }, ctx) =>
    h(
      'section',
      { class: 'section' },
      h(
        'div',
        { class: 'section-head' },
        h('h2', { text: 'Run Radar · next 48 h' }),
        h('span', { class: 'source-tag', text: 'incl. your trip there' }),
      ),
      h(
        'div',
        { class: 'rows' },
        items.map((s, i) =>
          h(
            'div',
            { class: 'row', data: { band: s.band } },
            h('span', {
              class: 'step-num',
              style:
                i === 0
                  ? {
                      background: 'var(--accent)',
                      color: 'var(--accent-ink)',
                      'border-color': 'var(--accent)',
                    }
                  : {},
              text: String(i + 1),
            }),
            h(
              'div',
              {},
              h('div', { class: 'row-title', text: s.parkName }),
              h('div', {
                class: 'row-sub',
                text: `${dayLabel(s.time.slice(0, 10), ctx.today ?? s.time.slice(0, 10))} · ${hourLabel(hourOf(s.time))} · ${s.advice.label}${s.inversion ? ' · inversion' : ''}`,
              }),
            ),
            h(
              'div',
              { class: 'stack', style: { 'justify-items': 'end' } },
              h(
                'span',
                { class: 'hstack' },
                h('i', { class: 'dot' }),
                h('span', { class: 'num', text: `${s.pm25}` }),
              ),
              ctx.onSelectSlot
                ? h(
                    'button',
                    { class: 'link-btn', type: 'button', on: { click: () => ctx.onSelectSlot(s) } },
                    'Show',
                  )
                : h('span', { class: 'row-sub num', text: `${s.totalUnits}u` }),
            ),
          ),
        ),
      ),
    ),

  message: ({ title, text }) => messageCard(title, text),

  chips: ({ items }, ctx) =>
    h(
      'div',
      { class: 'chips' },
      items.map((c) =>
        h(
          'button',
          { class: 'chip', type: 'button', on: { click: () => ctx.onPrompt?.(c.prompt) } },
          c.label,
        ),
      ),
    ),
};

function bandOf(pm) {
  if (pm <= 30) return 'good';
  if (pm <= 60) return 'satisfactory';
  if (pm <= 90) return 'moderate';
  if (pm <= 120) return 'poor';
  if (pm <= 250) return 'very_poor';
  return 'severe';
}

const SWAP_ICON = (s) => {
  const c = s.patch.changes;
  if (s.patch.type === 'home')
    return c.purifier ? 'filter' : c.coil === false ? 'coil' : c.incense ? 'incense' : 'flame';
  if (c.mode) return c.mode === 'metro' ? 'metro' : c.mode === 'bus' ? 'bus' : 'car';
  if (c.setting) return 'leaf';
  if (c.route) return 'route';
  return 'clock';
};

function swapRow(s, ctx) {
  const whyId = `why-${s.id.replace(/[^a-z0-9]/gi, '-')}`;
  const more = h(
    'div',
    { class: 'swap-more', id: whyId, hidden: true },
    h('p', { class: 'swap-why', text: s.why ?? s.detail }),
    h(
      'div',
      { class: 'hstack' },
      s.co2SavedKg > 0
        ? h('span', { class: 'pill', data: { tone: 'good' }, text: `−${s.co2SavedKg} kg CO₂` })
        : null,
      s.costInr > 0
        ? h('span', { class: 'pill', text: `~₹${s.costInr.toLocaleString('en-IN')}` })
        : s.patch.type === 'home'
          ? h('span', { class: 'pill', text: 'Free' })
          : null,
    ),
  );
  const whyBtn = h(
    'button',
    { class: 'link-btn', type: 'button', aria: { expanded: 'false', controls: whyId } },
    'Why?',
  );
  whyBtn.addEventListener('click', () => {
    const open = more.hidden;
    more.hidden = !open;
    whyBtn.setAttribute('aria-expanded', String(open));
  });
  return h(
    'div',
    { class: 'row swap' },
    h('span', { class: 'swap-ico' }, icon(SWAP_ICON(s))),
    h(
      'div',
      { class: 'stack', style: { gap: '2px' } },
      h('div', { class: 'row-title', text: s.title }),
      h('div', { class: 'row-sub', text: s.detail }),
      h(
        'div',
        { class: 'hstack', style: { 'margin-top': '6px' } },
        whyBtn,
        ctx.onApplySwap
          ? h(
              'button',
              { class: 'link-btn', type: 'button', on: { click: () => ctx.onApplySwap(s) } },
              'Apply',
            )
          : null,
      ),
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

/** Message card with copy / WhatsApp / native share. */
export function messageCard(title, text) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied', 'Paste it anywhere.', 'good', 2000);
    } catch {
      toast('Copy failed', 'Select the text and copy it manually.', 'warn');
    }
  };
  return h(
    'section',
    { class: 'card message-card' },
    h('div', { class: 'eyebrow', text: title }),
    h('div', { class: 'message-text', text }),
    h(
      'div',
      { class: 'hstack' },
      h('button', { class: 'btn btn-ghost', type: 'button', on: { click: copy } }, icon('copy'), 'Copy'),
      h(
        'a',
        {
          class: 'btn btn-accent',
          href: `https://wa.me/?text=${encodeURIComponent(text)}`,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        icon('share'),
        'WhatsApp',
      ),
      navigator.share
        ? h(
            'button',
            {
              class: 'btn btn-ghost',
              type: 'button',
              on: { click: () => navigator.share({ text }).catch(() => {}) },
            },
            'Share…',
          )
        : null,
    ),
  );
}

/**
 * Render a list of catalog blocks.
 * @param {Array<{type: string, props: object}>} blocks
 * @param {{ today?: string, onApplySwap?: Function, onSelectSlot?: Function, onPrompt?: Function }} [ctx]
 */
export function render(blocks, ctx = {}) {
  return blocks.map((b) => C[b.type]?.(b.props, ctx)).filter(Boolean);
}
