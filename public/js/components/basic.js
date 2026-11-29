/** Text-only catalog components: heading, text, insight, chips. */
import { h } from '../dom.js';

export const heading = ({ text, eyebrow }) =>
  h(
    'div',
    { class: 'section-head' },
    h('div', {}, eyebrow ? h('div', { class: 'eyebrow', text: eyebrow }) : null, h('h2', { text })),
  );

export const text = ({ text: body, tone }) =>
  h('p', { class: 'text-block', data: tone ? { tone } : {} }, body);

export const insight = ({ title, body, tone }) =>
  h(
    'article',
    { class: 'insight', data: { tone } },
    h('div', {}, h('h2', { text: title }), h('p', { text: body })),
  );

/** Follow-up prompts; each chip sends its prompt back through ctx.onPrompt. */
export const chips = ({ items }, ctx) =>
  h(
    'div',
    { class: 'chips' },
    items.map((c) =>
      h('button', { class: 'chip', type: 'button', on: { click: () => ctx.onPrompt?.(c.prompt) } }, c.label),
    ),
  );
