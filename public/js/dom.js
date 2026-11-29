/**
 * Tiny hyperscript helper. Text is always set via text nodes, so data can never become markup.
 * Usage: h('button', { class: 'btn', on: { click } , aria: { pressed: 'true' } }, 'Go')
 */
const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  applyAttrs(el, attrs);
  append(el, children);
  return el;
}

function applyAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'aria') for (const [a, av] of Object.entries(v)) el.setAttribute(`aria-${a}`, String(av));
    else if (k === 'data') for (const [d, dv] of Object.entries(v)) el.dataset[d] = String(dv);
    else if (k === 'style') for (const [s, sv] of Object.entries(v)) el.style.setProperty(s, String(sv));
    else if (k === 'ref') v(el);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Build an SVG element from trusted, static path data. */
export function svg(viewBox, nodes, attrs = {}) {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const [tag, a] of nodes) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(a)) n.setAttribute(k, v);
    el.append(n);
  }
  return el;
}

export const clear = (el) => {
  el.replaceChildren();
  return el;
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Debounce for inputs (geocoding, re-planning). */
export function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** Animate a number from its current text to `to`. */
export function countTo(el, to, { dp = 0, ms = 900, suffix = '' } = {}) {
  const from = Number.parseFloat(el.textContent) || 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || from === to) {
    el.textContent = `${to.toFixed(dp)}${suffix}`;
    return;
  }
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - p) ** 3;
    el.textContent = `${(from + (to - from) * e).toFixed(dp)}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
