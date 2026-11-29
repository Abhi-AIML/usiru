/**
 * App shell: boot, theme, hash routing between views, service worker.
 */
import { $, $$, clear, h } from './dom.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { store } from './store.js';
import { transition, errorCard } from './ui.js';
import { renderOnboarding } from './views/onboarding.js';
import { mountToday } from './views/today.js';
import { mountMove } from './views/move.js';
import { mountRun } from './views/run.js';
import { mountSnap } from './views/snap.js';
import { mountAsk } from './views/ask.js';

const VIEWS = { today: mountToday, move: mountMove, run: mountRun, snap: mountSnap, ask: mountAsk };
const TAB_ORDER = Object.keys(VIEWS);
let meta = null;
let unmount = null;

function applyTheme(theme) {
  const t = theme ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = t;
  $('meta[name="theme-color"]').setAttribute('content', t === 'light' ? '#f3f1ea' : '#0b0f0d');
  const btn = $('#theme-toggle');
  clear(btn).append(icon(t === 'light' ? 'moon' : 'sun'));
  btn.setAttribute('aria-label', `Switch to ${t === 'light' ? 'dark' : 'light'} theme`);
  document.dispatchEvent(new CustomEvent('usiru:theme'));
}

function route() {
  const name = location.hash.replace('#/', '') || 'today';
  const view = VIEWS[name] ? name : 'today';
  const main = $('#main');
  $$('.tabs a').forEach((a) =>
    a.dataset.tab === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
  );
  $('.tabs').style.setProperty('--tab-i', String(TAB_ORDER.indexOf(view)));
  transition(() => {
    unmount?.();
    main.classList.remove('wide');
    try {
      unmount = VIEWS[view](main, { meta }) ?? null;
    } catch (err) {
      clear(main).append(errorCard(err.message));
    }
  });
  window.scrollTo({ top: 0 });
  main.focus({ preventScroll: true });
  document.title = `${view[0].toUpperCase()}${view.slice(1)} · Usiru`;
}

function showApp() {
  const { profile } = store.get();
  $('#onboarding-root').replaceChildren();
  $('#shell').hidden = false;
  // Visible text first, then a hidden hint, so voice control ("click Koramangala") still works.
  $('#area-chip').replaceChildren(
    icon('pin'),
    profile.areaName ?? 'My area',
    h('span', { class: 'sr-only', text: ', change area and profile' }),
  );
  route();
}

function startOnboarding(initial) {
  unmount?.();
  unmount = null;
  $('#shell').hidden = true;
  renderOnboarding($('#onboarding-root'), {
    meta,
    initial,
    onDone(profile) {
      // Profile changes reset the planned day so defaults match the new persona.
      store.set({ profile, activities: null, chat: [] });
      if (!location.hash) location.hash = '#/today';
      showApp();
    },
  });
}

async function boot() {
  applyTheme(store.get().theme);
  $$('.tab-ico').forEach((el) => el.append(icon(el.dataset.icon)));
  $('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    store.set({ theme: next });
    applyTheme(next);
  });
  $('#area-chip').addEventListener('click', () => startOnboarding(store.get().profile));
  window.addEventListener('hashchange', () => {
    if (store.get().profile) route();
  });

  try {
    meta = await api.meta();
  } catch (err) {
    document.body.append(errorCard(`Usiru could not start: ${err.message}`, () => location.reload()));
    return;
  }

  if (store.get().profile) showApp();
  else startOnboarding();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

boot();
