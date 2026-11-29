/** Small building blocks shared by catalog components. */
import { h } from '../dom.js';

/** Section heading with an optional right-aligned source tag. */
export const sectionHead = (title, tag) =>
  h(
    'div',
    { class: 'section-head' },
    h('h2', { text: title }),
    tag ? h('span', { class: 'source-tag', text: tag }) : null,
  );

/** A titled section wrapping children. */
export const section = (title, tag, ...children) =>
  h('section', { class: 'section' }, sectionHead(title, tag), ...children);

/** Label/value pair used in stat blocks. */
export const stat = (label, value, valueStyle) =>
  h(
    'div',
    { class: 'stat' },
    h('div', { class: 'k', text: label }),
    h('div', { class: 'v', style: valueStyle, text: value }),
  );

/** Coloured status dot + number, coloured by the parent's data-band. */
export const bandValue = (value) =>
  h('span', { class: 'hstack' }, h('i', { class: 'dot' }), h('span', { class: 'num', text: value }));
