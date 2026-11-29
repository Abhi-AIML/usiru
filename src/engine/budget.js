/**
 * Daily breath budget: simulates the day minute-by-minute and attributes inhaled PM2.5 to
 * each activity and household source. Pure function of (profile, forecast, activities).
 */
import {
  BREATHING_RATE,
  INDOOR_SOURCES,
  INVERSION_PENALTY,
  MAX_TRAFFIC_CONC_BOOST,
  MODES,
  SENSITIVITY,
  SETTINGS,
  TRAFFIC_INDEX,
} from './constants.js';
import { round, toCigarettes, toUnits } from './dose.js';
import { hourOf } from './time.js';
import { isInversion } from './windows.js';

export const MINUTES_PER_DAY = 1440;

/**
 * Personal budget in units. The most sensitive household member sets the limit.
 * @param {string[]} household e.g. ['child', 'asthma']
 */
export function personalBudget(household = []) {
  let multiplier = 1;
  let strictest = null;
  for (const member of household) {
    const m = SENSITIVITY[member];
    if (m !== undefined && m < multiplier) {
      multiplier = m;
      strictest = member;
    }
  }
  return { units: round(100 * multiplier, 0), multiplier, strictest };
}

/** Indoor micro-environment factor for the home. */
export function homeFactor(home = {}) {
  if (home.purifier === 'hepa') return SETTINGS.indoor_purifier;
  if (home.purifier === 'diy') return SETTINGS.indoor_diy_filter;
  return SETTINGS.indoor;
}

/**
 * Household source windows (minute ranges) implied by the home profile.
 * @returns {Array<{ id: string, label: string, from: number, to: number, extra: number }>}
 */
export function homeSources(home = {}) {
  const src = [];
  if (home.cooking === 'gas' || home.cooking === 'wood') {
    const extra =
      (home.chimney ? INDOOR_SOURCES.cooking_chimney : INDOOR_SOURCES.cooking_no_chimney) *
      (home.cooking === 'wood' ? 2 : 1);
    src.push({
      id: 'cooking',
      label: home.chimney ? 'Cooking (with chimney)' : 'Cooking (no chimney)',
      from: 7 * 60 + 30,
      to: 8 * 60,
      extra,
    });
    src.push({
      id: 'cooking',
      label: home.chimney ? 'Cooking (with chimney)' : 'Cooking (no chimney)',
      from: 19 * 60,
      to: 20 * 60,
      extra,
    });
  }
  if (home.incense) {
    src.push({
      id: 'incense',
      label: 'Agarbatti',
      from: 6 * 60 + 30,
      to: 7 * 60,
      extra: INDOOR_SOURCES.incense * (home.incense === 'half' ? 0.5 : 1),
    });
  }
  if (home.coil) {
    src.push({
      id: 'coil',
      label: 'Mosquito coil',
      from: 22 * 60,
      to: MINUTES_PER_DAY,
      extra: INDOOR_SOURCES.mosquito_coil,
    });
    src.push({
      id: 'coil',
      label: 'Mosquito coil',
      from: 0,
      to: 6 * 60,
      extra: INDOOR_SOURCES.mosquito_coil,
    });
  }
  return src;
}

/** Traffic boost on roadside concentration at a given hour. */
export const trafficBoost = (hour) => 1 + MAX_TRAFFIC_CONC_BOOST * TRAFFIC_INDEX[hour];

/**
 * Concentration, exposure and breathing for one minute of an activity.
 * @returns {{ conc: number, rate: number }}
 */
export function activityMinute(act, hourRec) {
  const hour = hourOf(hourRec.time);
  const pm = hourRec.pm25;
  switch (act.kind) {
    case 'commute': {
      const mode = MODES[act.mode] ?? MODES.two_wheeler;
      const setting = act.mode === 'metro' ? 1 : SETTINGS[act.route ?? 'road'];
      return {
        conc: pm * setting * (act.mode === 'metro' ? 1 : trafficBoost(hour)) * mode.exposure,
        rate: BREATHING_RATE[mode.activity],
      };
    }
    case 'run':
    case 'walk':
    case 'play': {
      const setting = SETTINGS[act.setting ?? 'road'];
      const inv = isInversion(hourRec) ? INVERSION_PENALTY : 1;
      const roadBoost = act.setting === 'road' || act.setting === 'arterial' ? trafficBoost(hour) : 1;
      const activity = act.intensity ?? (act.kind === 'run' ? 'running' : 'walking');
      return { conc: pm * setting * inv * roadBoost, rate: BREATHING_RATE[activity] };
    }
    case 'office':
      return { conc: pm * SETTINGS.office, rate: BREATHING_RATE.sitting };
    default:
      throw new RangeError(`unknown activity kind: ${act.kind}`);
  }
}

const covers = (act, minute) => {
  const start = act.startHour * 60 + (act.startMinute ?? 0);
  const end = start + act.minutes;
  return minute >= start && minute < end;
};

/**
 * Simulate a full day.
 * @param {object} p
 * @param {object} p.profile { household, home }
 * @param {Array} p.hours 24 hourly records for the day (00:00 … 23:00)
 * @param {Array} p.activities [{ id, kind, label, startHour, minutes, ... }]
 */
export function computeDay({ profile, hours, activities }) {
  if (!Array.isArray(hours) || hours.length < 24) throw new RangeError('need 24 hourly records');
  const budget = personalBudget(profile.household);
  const hf = homeFactor(profile.home);
  const sources = homeSources(profile.home);
  const buckets = new Map();
  const add = (id, label, kind, ug) => {
    const b = buckets.get(id) ?? { id, label, kind, ug: 0 };
    b.ug += ug;
    buckets.set(id, b);
  };
  const hourly = new Array(24).fill(0);

  for (let m = 0; m < MINUTES_PER_DAY; m += 1) {
    const h = Math.floor(m / 60);
    const rec = hours[h];
    const act = activities.find((a) => covers(a, m));
    if (act) {
      const { conc, rate } = activityMinute(act, rec);
      const ug = (conc * rate) / 60;
      add(act.id, act.label, act.kind, ug);
      hourly[h] += ug;
      continue;
    }
    const asleep = h >= 23 || h < 6;
    const rate = BREATHING_RATE[asleep ? 'sleep' : 'rest'];
    const baseUg = (rec.pm25 * hf * rate) / 60;
    add('home', 'At home', 'home', baseUg);
    hourly[h] += baseUg;
    for (const s of sources) {
      if (m >= s.from && m < s.to) {
        const ug = (s.extra * rate) / 60;
        add(s.id, s.label, 'source', ug);
        hourly[h] += ug;
      }
    }
  }

  const totalUg = [...buckets.values()].reduce((s, b) => s + b.ug, 0);
  const usedUnits = toUnits(totalUg);
  const pct = Math.round((usedUnits / budget.units) * 100);
  const breakdown = [...buckets.values()]
    .map((b) => ({
      id: b.id,
      label: b.label,
      kind: b.kind,
      units: toUnits(b.ug),
      share: totalUg ? Math.round((b.ug / totalUg) * 100) : 0,
    }))
    .sort((a, b) => b.units - a.units);
  const peakHour = hourly.indexOf(Math.max(...hourly));
  return {
    budgetUnits: budget.units,
    strictest: budget.strictest,
    usedUnits,
    pct,
    cigarettes: toCigarettes(totalUg),
    status: pct > 100 ? 'over' : pct >= 85 ? 'near' : 'under',
    breakdown,
    hourlyUnits: hourly.map((ug) => toUnits(ug)),
    peakHour,
  };
}

/** Sensible starting day for each persona – the user edits it in the app. */
export function defaultDay(persona = 'commuter') {
  const commute = (id, label, startHour, minutes, startMinute = 0) => ({
    id,
    kind: 'commute',
    label,
    startHour,
    startMinute,
    minutes,
    mode: 'two_wheeler',
    route: 'arterial',
  });
  switch (persona) {
    case 'runner':
      return [
        {
          id: 'run',
          kind: 'run',
          label: 'Morning run',
          startHour: 6,
          minutes: 45,
          setting: 'park_edge',
          intensity: 'running',
        },
        commute('commute_am', 'Commute to work', 9, 45),
        { id: 'office', kind: 'office', label: 'Office', startHour: 10, minutes: 480 },
        commute('commute_pm', 'Commute home', 18, 50),
      ];
    case 'family':
      return [
        commute('school_run', 'School drop', 8, 25),
        {
          id: 'play',
          kind: 'play',
          label: 'Kids outdoor play',
          startHour: 17,
          minutes: 60,
          setting: 'road',
          intensity: 'walking',
        },
        {
          id: 'walk',
          kind: 'walk',
          label: 'Evening walk',
          startHour: 19,
          startMinute: 30,
          minutes: 30,
          setting: 'road',
          intensity: 'walking',
        },
      ];
    case 'gig':
      return [
        {
          id: 'shift_1',
          kind: 'commute',
          label: 'Delivery shift 1',
          startHour: 11,
          minutes: 240,
          mode: 'two_wheeler',
          route: 'arterial',
        },
        {
          id: 'shift_2',
          kind: 'commute',
          label: 'Delivery shift 2',
          startHour: 18,
          minutes: 240,
          mode: 'two_wheeler',
          route: 'arterial',
        },
      ];
    default:
      return [
        commute('commute_am', 'Commute to work', 9, 50),
        { id: 'office', kind: 'office', label: 'Office', startHour: 10, minutes: 480 },
        commute('commute_pm', 'Commute home', 18, 55, 30),
      ];
  }
}
