/**
 * Swap generator. Every suggestion is *simulated*: we patch the day or home profile,
 * re-run computeDay, and report the real difference. No hand-tuned "saves 20%" claims.
 */
import { MAX_CONGESTION_DELAY, MODES, TRAFFIC_INDEX } from './constants.js';
import { computeDay } from './budget.js';
import { bestWindows } from './windows.js';
import { hourLabel } from './time.js';
import { round } from './dose.js';

const AVG_FREE_FLOW_KMH = 24;
const RUN_HOURS = new Set([5, 6, 7, 8, 9, 16, 17, 18, 19]);
const PLAY_HOURS = new Set([15, 16, 17, 18]);

/** Door-to-door minutes after moving a trip from one hour to another (congestion-aware). */
export function shiftedMinutes(minutes, fromHour, toHour) {
  const freeFlow = minutes / (1 + MAX_CONGESTION_DELAY * TRAFFIC_INDEX[fromHour]);
  return Math.round(freeFlow * (1 + MAX_CONGESTION_DELAY * TRAFFIC_INDEX[toHour]));
}

function tripKm(act) {
  const freeFlow = act.minutes / (1 + MAX_CONGESTION_DELAY * TRAFFIC_INDEX[act.startHour]);
  return (freeFlow / 60) * AVG_FREE_FLOW_KMH;
}

/** Candidate patches for a single activity. */
function activityCandidates(act, hours) {
  const out = [];
  if (act.kind === 'commute') {
    for (const dh of [-1, 1, 2]) {
      const to = act.startHour + dh;
      if (to < 5 || to > 22) continue;
      const minutes = shiftedMinutes(act.minutes, act.startHour, to);
      out.push({
        key: `shift_${dh}`,
        title: `${dh < 0 ? 'Leave earlier' : 'Leave later'}: ${hourLabel(to)}`,
        detail: `${act.label} at ${hourLabel(to)} takes ~${minutes} min instead of ${act.minutes}.`,
        changes: { startHour: to, minutes },
        group: 'timing',
      });
    }
    if (['two_wheeler', 'auto', 'car_open'].includes(act.mode)) {
      for (const mode of ['metro', 'bus', 'car_ac']) {
        const km = tripKm(act);
        out.push({
          key: `mode_${mode}`,
          title: `Switch to ${MODES[mode].label}`,
          detail:
            mode === 'car_ac'
              ? 'Windows up, AC on recirculate. Filters a good share of road PM.'
              : `${MODES[mode].label} keeps you out of the exhaust plume.`,
          changes: {
            mode,
            minutes: Math.round(act.minutes * (mode === 'metro' ? 1.1 : mode === 'bus' ? 1.2 : 1)),
          },
          co2SavedKg: round(km * (MODES[act.mode].co2PerKm - MODES[mode].co2PerKm), 2),
          group: 'mode',
        });
      }
    }
    if (act.route === 'arterial' && act.mode !== 'metro') {
      out.push({
        key: 'route_side',
        title: 'Take the Usiru route',
        detail: 'Side roads around junction hotspots. About 10% longer, much less exhaust.',
        changes: { route: 'road', minutes: Math.round(act.minutes * 1.1) },
        group: 'route',
      });
    }
  }
  if (act.kind === 'run' || act.kind === 'walk' || act.kind === 'play') {
    const allowedHours = act.kind === 'play' ? PLAY_HOURS : RUN_HOURS;
    const [best] = bestWindows(hours, {
      durationH: Math.max(1, Math.ceil(act.minutes / 60)),
      limit: 1,
      allow: (h) => allowedHours.has(Number(h.time.slice(11, 13))),
    });
    const bestHour = best ? Number(best.start.slice(11, 13)) : null;
    if (bestHour !== null && bestHour !== act.startHour) {
      out.push({
        key: 'move_window',
        title: `Move to ${hourLabel(bestHour)}`,
        detail: `${act.label} at ${hourLabel(bestHour)}: cleanest slot today${best.inversion ? '' : ', no inversion'}.`,
        changes: { startHour: bestHour, startMinute: 0 },
        group: 'timing',
      });
    }
    if (act.setting === 'road' || act.setting === 'park_edge' || act.setting === 'arterial') {
      out.push({
        key: 'inner_park',
        title: act.kind === 'run' ? 'Run the inner loop' : 'Move it into a park',
        detail: 'Tree cover and distance from traffic cut what you breathe at the same effort.',
        changes: { setting: 'park_inner' },
        group: 'place',
      });
    }
  }
  return out;
}

function homeCandidates(home = {}) {
  const out = [];
  if ((home.cooking === 'gas' || home.cooking === 'wood') && !home.chimney) {
    out.push({
      key: 'chimney',
      title: 'Exhaust fan on while cooking',
      detail: 'Venting cooking smoke outside removes most of the spike. Run it 10 min after too.',
      changes: { chimney: true },
      costInr: 1500,
    });
  }
  if (home.coil) {
    out.push({
      key: 'coil',
      title: 'Swap the mosquito coil for a net',
      detail: 'One coil can release as much fine PM as dozens of cigarettes, all night, next to your pillow.',
      changes: { coil: false },
      costInr: 400,
    });
  }
  if (home.incense && home.incense !== 'half') {
    out.push({
      key: 'incense',
      title: 'One agarbatti, by an open window',
      detail: 'Halving the smoke and venting it keeps the ritual and drops the dose.',
      changes: { incense: 'half' },
      costInr: 0,
    });
  }
  if (!home.purifier || home.purifier === 'none') {
    out.push({
      key: 'diy_filter',
      title: 'Build a DIY box-fan filter',
      detail:
        'Corsi–Rosenthal box: 4 MERV-13 filters + a box fan, ~₹2,500. Close to a HEPA purifier for one room.',
      changes: { purifier: 'diy' },
      costInr: 2500,
    });
  }
  return out;
}

/**
 * Ranked swaps with simulated savings.
 * @returns {Array<{ id, title, detail, savedUnits, savedPct, co2SavedKg, costInr, patch }>}
 */
export function suggestSwaps({ profile, hours, activities, base, limit = 5 }) {
  const baseline = base ?? computeDay({ profile, hours, activities });
  const results = [];

  for (const act of activities) {
    const bestPerGroup = new Map();
    for (const c of activityCandidates(act, hours)) {
      const patched = activities.map((a) => (a.id === act.id ? { ...a, ...c.changes } : a));
      const r = computeDay({ profile, hours, activities: patched });
      const saved = round(baseline.usedUnits - r.usedUnits, 1);
      const prev = bestPerGroup.get(c.group);
      if (saved > 0 && (!prev || saved > prev.savedUnits)) {
        bestPerGroup.set(c.group, {
          id: `${act.id}:${c.key}`,
          title: c.title,
          activityLabel: act.label,
          detail: c.detail,
          savedUnits: saved,
          co2SavedKg: c.co2SavedKg ?? 0,
          costInr: 0,
          patch: { type: 'activity', id: act.id, changes: c.changes },
        });
      }
    }
    results.push(...bestPerGroup.values());
  }

  for (const c of homeCandidates(profile.home)) {
    const r = computeDay({
      profile: { ...profile, home: { ...profile.home, ...c.changes } },
      hours,
      activities,
    });
    const saved = round(baseline.usedUnits - r.usedUnits, 1);
    if (saved > 0)
      results.push({
        id: `home:${c.key}`,
        title: c.title,
        detail: c.detail,
        savedUnits: saved,
        co2SavedKg: 0,
        costInr: c.costInr,
        patch: { type: 'home', changes: c.changes },
      });
  }

  const ranked = results
    .filter((s) => s.savedUnits >= 0.5)
    .sort((a, b) => b.savedUnits - a.savedUnits)
    .slice(0, limit);
  // Two commutes can yield the same suggestion ("Switch to Namma Metro"); name the trip to tell them apart.
  const seen = new Map();
  for (const s of ranked) seen.set(s.title, (seen.get(s.title) ?? 0) + 1);
  return ranked.map(({ activityLabel, ...s }) => ({
    ...s,
    title: seen.get(s.title) > 1 && activityLabel ? `${s.title} · ${activityLabel.toLowerCase()}` : s.title,
    savedPct: Math.round((s.savedUnits / baseline.budgetUnits) * 100),
  }));
}
