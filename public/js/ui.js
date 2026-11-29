/** Shared UI pieces: toasts, announcements, segmented controls, chip groups, skeletons. */
import { $, h } from './dom.js';

/** Screen-reader announcement (polite). */
export function announce(msg) {
  const el = $('#announcer');
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = msg;
  });
}

/** Toast (also read out by the assertive live region it lives in). */
export function toast(title, body = '', tone = 'info', ms = 4200) {
  const el = h(
    'div',
    { class: 'toast', role: 'status', data: { tone } },
    h('i', { class: 'dot' }),
    h('div', {}, h('strong', { text: title }), body ? h('span', { text: body }) : null),
  );
  $('#toasts').append(el);
  setTimeout(() => {
    el.classList.add('leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, ms);
}

/**
 * Accessible segmented control (radiogroup).
 * @param {{ label: string, options: Array<{ value: string, label: string }>, value: string, onChange: (v:string)=>void }} p
 */
export function segmented({ label, options, value, onChange }) {
  const group = h('div', { class: 'seg', role: 'radiogroup', aria: { label } });
  const buttons = options.map((o) =>
    h(
      'button',
      {
        type: 'button',
        role: 'radio',
        aria: { checked: String(o.value === value) },
        tabindex: o.value === value ? '0' : '-1',
        on: { click: () => select(o.value) },
      },
      o.label,
    ),
  );
  function select(v, focus = false) {
    buttons.forEach((b, i) => {
      const on = options[i].value === v;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    onChange(v);
  }
  group.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = buttons.findIndex((b) => b.getAttribute('aria-checked') === 'true');
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
    select(options[n].value, true);
    e.preventDefault();
  });
  group.append(...buttons);
  return group;
}

/**
 * Toggle chip group (multi or single select).
 * @param {{ label: string, options: Array<{ value: string, label: string }>, values: string[], multi?: boolean, onChange: (v:string[])=>void }} p
 */
export function chipGroup({ label, options, values, multi = true, onChange }) {
  let current = new Set(values);
  const wrap = h('div', { class: 'chips', role: 'group', aria: { label } });
  const chips = options.map((o) =>
    h(
      'button',
      {
        type: 'button',
        class: 'chip',
        aria: { pressed: String(current.has(o.value)) },
        on: {
          click: () => {
            if (multi) current.has(o.value) ? current.delete(o.value) : current.add(o.value);
            else current = new Set([o.value]);
            chips.forEach((c, i) => c.setAttribute('aria-pressed', String(current.has(options[i].value))));
            onChange([...current]);
          },
        },
      },
      o.label,
    ),
  );
  wrap.append(...chips);
  return wrap;
}

/**
 * Accessible switch (role="switch", labelled by its visible text).
 * @param {{ label: string, checked: boolean, onChange: (value: boolean) => void, hint?: string }} p
 */
export function toggle({ label, checked, onChange, hint }) {
  const id = `sw-${Math.random().toString(36).slice(2, 8)}`;
  const btn = h('button', {
    class: 'switch',
    type: 'button',
    role: 'switch',
    id,
    aria: { checked: String(checked), labelledby: `${id}-l` },
  });
  btn.addEventListener('click', () => {
    const v = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(v));
    onChange(v);
  });
  return h(
    'div',
    { class: 'toggle-row' },
    h(
      'div',
      {},
      h('div', { id: `${id}-l`, class: 'row-title', text: label }),
      hint ? h('div', { class: 'row-sub', text: hint }) : null,
    ),
    btn,
  );
}

export const skeleton = (height = 120) =>
  h('div', { class: 'skeleton', style: { height: `${height}px` }, aria: { hidden: 'true' } });

export const sectionHead = (title, extra) =>
  h('div', { class: 'section-head' }, h('h2', { text: title }), extra ?? null);

export function errorCard(message, retry) {
  return h(
    'div',
    { class: 'insight', data: { tone: 'bad' }, role: 'alert' },
    h(
      'div',
      {},
      h('h2', { text: "That didn't work" }),
      h('p', { text: message }),
      retry
        ? h(
            'button',
            { class: 'btn btn-ghost', type: 'button', style: { 'margin-top': '10px' }, on: { click: retry } },
            'Try again',
          )
        : null,
    ),
  );
}

/** Run a DOM update inside a View Transition when supported. */
export function transition(fn) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const vt = document.startViewTransition(fn);
    // A newer navigation can skip this transition; that's expected, not an error.
    vt.ready.catch(() => {});
    vt.finished.catch(() => {});
    return vt;
  }
  fn();
  return null;
}
