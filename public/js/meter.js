/** Floating Live Lung Meter shown during trips and runs. */
import { h, svg } from './dom.js';
import { icon } from './icons.js';

const LUNG =
  'M11 4c-1 0-1.5 1-1.5 2v3.5C8 9 5 10 4 14c-.8 3 0 6 2.5 6S11 18 11 15zM13 4c1 0 1.5 1 1.5 2v3.5C16 9 19 10 20 14c.8 3 0 6-2.5 6S13 18 13 15zM12 2v9';

function mix(pct) {
  // green → amber → red as the trip eats into the remaining budget
  if (pct < 0.15) return 'var(--band-good)';
  if (pct < 0.3) return 'var(--band-moderate)';
  if (pct < 0.5) return 'var(--band-poor)';
  return 'var(--band-very_poor)';
}

/**
 * @param {{ title: string, budgetUnits: number, usedBefore: number, onStop: () => void }} p
 */
export function lungMeter({ title, budgetUnits, usedBefore, onStop }) {
  const lung = svg(
    '0 0 24 24',
    [['path', { d: LUNG, stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linejoin': 'round' }]],
    { class: 'lung' },
  );
  const lungPath = /** @type {SVGPathElement} */ (lung.firstChild);
  lungPath.style.fill = 'var(--band-good)';
  const value = h('span', { class: 'meter-value num', text: '0.0' });
  const day = h('span', { class: 'row-sub num' });
  const bar = h('i');
  const zone = h('div', { class: 'meter-zone', aria: { live: 'polite' } });
  const stopBtn = h(
    'button',
    { class: 'btn btn-primary', type: 'button', on: { click: onStop } },
    icon('stop'),
    'End',
  );
  const el = h(
    'aside',
    { class: 'meter', role: 'region', aria: { label: 'Live lung meter' } },
    h(
      'div',
      { class: 'meter-top' },
      lung,
      h(
        'div',
        { class: 'stack', style: { gap: '2px', flex: '1' } },
        h('span', { class: 'eyebrow', text: title }),
        h('div', { class: 'hstack' }, value, h('span', { class: 'muted', text: 'units this trip' })),
        day,
      ),
      stopBtn,
    ),
    h('div', { class: 'meter-progress', aria: { hidden: 'true' } }, bar),
    zone,
  );
  const remaining = Math.max(1, budgetUnits - usedBefore);

  return {
    el,
    update({ units, progress, zone: z, minutes }) {
      value.textContent = units.toFixed(1);
      day.textContent = `Today ${Math.round(usedBefore + units)} / ${budgetUnits} · ${minutes} min`;
      bar.style.width = `${Math.round(progress * 100)}%`;
      lungPath.style.fill = mix(units / remaining);
      zone.textContent = z ? `In: ${z.name}` : 'Clear air zone';
    },
    done({ units, minutes }, extra) {
      stopBtn.replaceWith(
        h(
          'button',
          { class: 'btn btn-ghost', type: 'button', on: { click: () => el.remove() } },
          icon('x'),
          'Close',
        ),
      );
      zone.textContent = `Done: ${units.toFixed(1)} units over ${minutes} min.${extra ? ` ${extra}` : ''}`;
      bar.style.width = '100%';
    },
  };
}
