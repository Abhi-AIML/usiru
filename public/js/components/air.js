/** Air-now hero: live PM2.5, bilingual band, advice and data source. */
import { h, countTo } from '../dom.js';
import { icon } from '../icons.js';

/** Tint the ambient background with the current air band. */
export function setAura(band) {
  document.documentElement.style.setProperty('--aura', `var(--band-${band})`);
}

const SOURCE_TEXT = {
  estimate: 'Live data unavailable · typical Bengaluru estimate',
  'open-meteo': 'Live · Open-Meteo / CAMS forecast',
};

export function airNow({ pm25, band, label, kn, advice, source, area }) {
  setAura(band);
  const value = h('span', { class: 'pm-value num', text: '0' });
  requestAnimationFrame(() => countTo(value, pm25));
  const dot = () => h('span', { class: 'muted', text: '·' });
  return h(
    'section',
    { class: 'air-hero', aria: { label: `Air now: PM2.5 ${pm25} micrograms per cubic metre, ${label}` } },
    h(
      'div',
      { class: 'where' },
      icon('pin', { width: '16', height: '16' }),
      area ?? 'Your area',
      dot(),
      h('span', { class: 'muted', text: 'now' }),
    ),
    h('div', { class: 'pm' }, value, h('span', { class: 'pm-unit' }, 'µg/m³', h('br'), 'PM2.5')),
    h(
      'div',
      { class: 'band-pill', data: { band } },
      h('span', { class: 'glyph', aria: { hidden: 'true' }, text: '●' }),
      label,
      dot(),
      h('span', { lang: 'kn', text: kn }),
    ),
    h('p', { class: 'advice', text: advice }),
    h('span', { class: 'source-tag' }, SOURCE_TEXT[source]),
  );
}
