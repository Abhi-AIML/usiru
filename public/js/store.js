/**
 * App state. The profile lives only on this device (localStorage) and is sent per request;
 * the server never stores it.
 */
const KEY = 'usiru:v1';
const listeners = new Set();

const initial = () => ({ profile: null, activities: null, theme: null, chat: [] });

function load() {
  try {
    return { ...initial(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return initial();
  }
}

let state = load();

export const store = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch };
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ profile: state.profile, activities: state.activities, theme: state.theme }),
      );
    } catch {
      /* storage full or disabled: keep in memory */
    }
    for (const fn of listeners) fn(state);
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  reset() {
    localStorage.removeItem(KEY);
    state = initial();
  },
};

/** Profile shape sent to the API (strips UI-only fields). */
export function apiProfile(p = state.profile) {
  if (!p) return null;
  const { lat, lon, areaName, persona, household, mode, home } = p;
  return { lat, lon, areaName, persona, household, mode, home };
}
