/**
 * Data binding: turn engine results into catalog blocks.
 * Numbers in blocks always come from here (the engine), never from the language model.
 */
import { bandFor } from '../engine/aqi.js';
import { annotate, bestWindows, cleanStretches } from '../engine/windows.js';
import { hourLabel } from '../engine/time.js';

export function airNowBlock(current, source, area) {
  const b = bandFor(current.pm25);
  return {
    type: 'airNow',
    props: {
      pm25: Math.round(current.pm25),
      band: b.id,
      label: b.label,
      kn: b.kn,
      advice: b.advice,
      source,
      ...(area ? { area } : {}),
    },
  };
}

export function budgetBlock(day) {
  return {
    type: 'budget',
    props: {
      used: day.usedUnits,
      budget: day.budgetUnits,
      pct: day.pct,
      cigarettes: day.cigarettes,
      status: day.status,
      strictest: day.strictest,
    },
  };
}

export function timelineBlock(hours) {
  return {
    type: 'timeline',
    props: {
      hours: annotate(hours).map((h) => ({
        time: h.time,
        pm25: Math.round(h.pm25),
        band: h.band,
        inversion: h.inversion,
      })),
    },
  };
}

/** "Open your windows" stretches + best 1-hour outdoor slots. */
export function windowsBlocks(future24) {
  const blocks = [];
  const stretches = cleanStretches(future24, 45)
    .filter((s) => s.hours >= 2)
    .slice(0, 3);
  if (stretches.length) {
    blocks.push({
      type: 'windows',
      props: {
        title: 'Air out your home',
        items: stretches.map((s) => ({
          ...s,
          label: `${hourLabel(Number(s.start.slice(11, 13)))} – ${hourLabel(Number(s.end.slice(11, 13)) + 1)}`,
        })),
      },
    });
  }
  const daylight = (h) => {
    const hr = Number(h.time.slice(11, 13));
    return hr >= 6 && hr <= 19;
  };
  const best = bestWindows(future24, { durationH: 1, limit: 3, allow: daylight });
  if (best.length) {
    blocks.push({
      type: 'windows',
      props: {
        title: 'Best hours to be outside',
        items: best.map((w) => ({
          start: w.start,
          end: w.end,
          meanPm25: w.meanPm25,
          label: hourLabel(Number(w.start.slice(11, 13))),
        })),
      },
    });
  }
  return blocks;
}

export function breakdownBlock(day) {
  return { type: 'breakdown', props: { items: day.breakdown.filter((b) => b.units > 0).slice(0, 10) } };
}

export function swapsBlock(swaps, why = {}) {
  return {
    type: 'swaps',
    props: { items: swaps.map((s) => ({ ...s, ...(why[s.id] ? { why: why[s.id] } : {}) })) },
  };
}

export function runSlotsBlock(slots) {
  return { type: 'runSlots', props: { items: slots } };
}

export const insight = (title, body, tone = 'info') => ({ type: 'insight', props: { title, body, tone } });
export const text = (t, tone) => ({ type: 'text', props: { text: t, ...(tone ? { tone } : {}) } });
export const chips = (items) => ({ type: 'chips', props: { items } });
export const message = (title, t) => ({ type: 'message', props: { title, text: t, share: true } });
