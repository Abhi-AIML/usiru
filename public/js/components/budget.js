/** Breath-budget ring: % of the personal daily budget, with an overflow arc beyond 100%. */
import { h, svg, countTo } from '../dom.js';
import { stat } from './shared.js';

const RING_R = 60;
const OVER_R = RING_R - 14;
const circumference = (r) => 2 * Math.PI * r;
const RING_COLOR = { over: 'var(--bad)', near: 'var(--warn)', under: 'var(--accent)' };

function ringSvg() {
  const circle = (cls, r, width) => [
    'circle',
    {
      class: cls,
      cx: '74',
      cy: '74',
      r: String(r),
      fill: 'none',
      'stroke-width': String(width),
      'stroke-dasharray': String(circumference(r)),
      'stroke-dashoffset': String(circumference(r)),
    },
  ];
  return svg('0 0 148 148', [
    circle('track', RING_R, 12),
    circle('fill', RING_R, 12),
    circle('over', OVER_R, 5),
  ]);
}

/** Animate the ring to `pct` on the next frames (after layout, so the transition runs). */
function animateRing(ring, pct, status) {
  const [, fill, over] = ring.children;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      fill.style.stroke = RING_COLOR[status];
      fill.setAttribute('stroke-dashoffset', String(circumference(RING_R) * (1 - Math.min(pct, 100) / 100)));
      if (pct > 100) {
        over.setAttribute(
          'stroke-dashoffset',
          String(circumference(OVER_R) * (1 - Math.min(pct - 100, 100) / 100)),
        );
      }
    }),
  );
}

const capitalise = (s) => `${s[0].toUpperCase()}${s.slice(1)}`;

export function budget({ used, budget: limit, pct, cigarettes, status, strictest }) {
  const ring = ringSvg();
  animateRing(ring, pct, status);
  const big = h('div', { class: 'big', text: '0%' });
  requestAnimationFrame(() => countTo(big, pct, { suffix: '%' }));
  return h(
    'section',
    {
      class: 'card budget',
      aria: { label: `Breath budget: ${pct} percent used, ${used} of ${limit} units` },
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
      stat('Inhaled today (est.)', `${used} / ${limit} units`),
      stat('Cigarette-equivalent', `≈ ${cigarettes}`),
      strictest
        ? stat('Budget set by', `${capitalise(strictest)} in the home`, {
            'font-family': 'var(--font)',
            'font-size': '15px',
          })
        : null,
    ),
  );
}
