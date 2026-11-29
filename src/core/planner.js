/**
 * Today surface: forecast → day simulation → swaps → (optional) Gemini narration → UI blocks.
 */
import { createHash } from 'node:crypto';
import { computeDay, defaultDay } from '../engine/budget.js';
import { suggestSwaps } from '../engine/swaps.js';
import { bandFor } from '../engine/aqi.js';
import { cleanStretches } from '../engine/windows.js';
import { hourLabel } from '../engine/time.js';
import { sliceForecast } from '../services/airQuality.js';
import {
  airNowBlock,
  breakdownBlock,
  budgetBlock,
  insight,
  swapsBlock,
  timelineBlock,
  windowsBlocks,
} from '../ui/compose.js';
import { surface } from '../ui/catalog.js';
import { NARRATE_SCHEMA, VOICE, factsPart, narrateValidator } from './prompts.js';

const NARRATION_TTL = 30 * 60 * 1000;

/** Rule-based narration: always available, used when AI is off or fails. */
export function fallbackNarration(facts) {
  const top = facts.breakdown[0];
  const best = facts.swaps[0];
  const headline = {
    over: `Today is on track to cross your breath budget (${facts.pct}%)`,
    near: `Close to your breath budget today (${facts.pct}%)`,
    under: `You're within budget today (${facts.pct}%)`,
  }[facts.status];
  const summary = [
    top ? `${top.label} is your biggest share at ${top.share}%.` : '',
    best
      ? `Best single change: ${best.title.toLowerCase()}, saving ${best.savedPct}% of your budget.`
      : 'Keep doing what you are doing.',
  ]
    .join(' ')
    .trim();
  const why = facts.swaps.map((s) => ({
    id: s.id,
    text: `${s.detail} Saves ${s.savedUnits} units (${s.savedPct}% of today's budget)${s.co2SavedKg > 0 ? ` and ${s.co2SavedKg} kg CO₂` : ''}.`,
  }));
  return { headline, summary, why };
}

/**
 * @param {{ air, gemini, cache, now?: () => Date, logger?: Console }} deps
 */
export function createPlanner({ air, gemini, cache, now = () => new Date(), logger = console }) {
  async function narrate(facts) {
    if (!gemini.available) return { ...fallbackNarration(facts), source: 'rules' };
    const key = `narr:${createHash('sha1').update(JSON.stringify(facts)).digest('hex')}`;
    try {
      const out = await cache.wrap(key, NARRATION_TTL, () =>
        gemini.generateJson({
          system: `${VOICE}\nYou narrate a household's daily air-exposure plan.`,
          parts: [
            factsPart(facts),
            { text: 'Write the headline, the summary and one "why" per swap id in FACTS.swaps.' },
          ],
          responseSchema: NARRATE_SCHEMA,
          validator: narrateValidator,
          temperature: 0.5,
          timeoutMs: 9000,
        }),
      );
      const ids = new Set(facts.swaps.map((s) => s.id));
      return { ...out, why: out.why.filter((w) => ids.has(w.id)), source: 'gemini' };
    } catch (err) {
      logger.warn?.(`[planner] narration fallback: ${err.message}`);
      return { ...fallbackNarration(facts), source: 'rules' };
    }
  }

  /**
   * @param {{ profile: object, activities?: Array }} input
   */
  async function plan({ profile, activities }) {
    const forecast = await air.getForecast(profile);
    const s = sliceForecast(forecast.hours, now());
    const acts = activities?.length ? activities : defaultDay(profile.persona);
    const day = computeDay({ profile, hours: s.day, activities: acts });
    const swaps = suggestSwaps({ profile, hours: s.day, activities: acts, base: day, limit: 5 });
    const next24 = s.future.slice(0, 24);
    const stretch = cleanStretches(next24, 45)[0];

    const facts = {
      area: profile.areaName ?? null,
      persona: profile.persona,
      household: profile.household,
      airNow: { pm25: Math.round(s.current.pm25), band: bandFor(s.current.pm25).label },
      pct: day.pct,
      status: day.status,
      cigarettes: day.cigarettes,
      breakdown: day.breakdown.slice(0, 4).map(({ label, share, units }) => ({ label, share, units })),
      swaps: swaps.map(({ id, title, detail, savedUnits, savedPct, co2SavedKg }) => ({
        id,
        title,
        detail,
        savedUnits,
        savedPct,
        co2SavedKg,
      })),
      cleanStretch: stretch
        ? `${hourLabel(Number(stretch.start.slice(11, 13)))} to ${hourLabel(Number(stretch.end.slice(11, 13)) + 1)}`
        : null,
    };
    const narration = await narrate(facts);
    const why = Object.fromEntries(narration.why.map((w) => [w.id, w.text]));
    const tone = { over: 'bad', near: 'warn', under: 'good' }[day.status];

    const blocks = [
      airNowBlock(s.current, forecast.source, profile.areaName),
      insight(narration.headline, narration.summary, tone),
      budgetBlock(day),
      timelineBlock(next24),
      ...windowsBlocks(next24),
      breakdownBlock(day),
      swapsBlock(swaps, why),
    ];

    return {
      ...surface('today', blocks),
      activities: acts,
      day: {
        pct: day.pct,
        usedUnits: day.usedUnits,
        budgetUnits: day.budgetUnits,
        hourlyUnits: day.hourlyUnits,
        status: day.status,
      },
      meta: { forecast: forecast.source, narration: narration.source, today: s.today, now: s.nowIso },
    };
  }

  return { plan };
}
