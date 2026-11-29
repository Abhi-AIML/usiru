/**
 * Ask Usiru: grounded Q&A. The model answers from computed FACTS and may *request* widgets
 * by id from a fixed list; the server binds real data into those widgets (A2UI-style).
 * Without AI, a transparent intent matcher answers from the same facts.
 */
import { computeDay, defaultDay } from '../engine/budget.js';
import { suggestSwaps } from '../engine/swaps.js';
import { bandFor } from '../engine/aqi.js';
import { bestWindows, cleanStretches } from '../engine/windows.js';
import { rankRunSlots } from '../engine/run.js';
import { hourOf, spanLabel, whenLabel } from '../engine/time.js';
import { PARKS } from '../data/bengaluru.js';
import { sliceForecast } from '../services/airQuality.js';
import {
  airNowBlock,
  budgetBlock,
  chips,
  runSlotsBlock,
  swapsBlock,
  text,
  windowsBlocks,
} from '../ui/compose.js';
import { surface } from '../ui/catalog.js';
import { CHAT_SCHEMA, VOICE, chatValidator, factsPart, userPart } from './prompts.js';

const DEFAULT_FOLLOWUPS = [
  'Can my kids play outside today?',
  'When should I run tomorrow?',
  'Should I open the windows now?',
];

const INTENTS = [
  { id: 'play', re: /\b(kid|child|son|daughter|play|school|cricket|football)\b/i },
  { id: 'run', re: /\b(run|jog|cycle|exercise|workout|walk|cubbon|lalbagh|park)\b/i },
  { id: 'windows', re: /\b(window|ventilat|air out|open)\b/i },
  { id: 'mask', re: /\b(mask|n95)\b/i },
  { id: 'commute', re: /\b(commute|office|leave|traffic|route|drive|ride|bike)\b/i },
  { id: 'purifier', re: /\b(purifier|filter|hepa|indoor)\b/i },
];

/** Answer from facts with plain rules (no AI). */
export function ruleAnswer(message, facts) {
  const intent = INTENTS.find((i) => i.re.test(message))?.id ?? 'air';
  const w = facts.bestOutdoor[0];
  const sensitive = facts.household.length > 0;
  switch (intent) {
    case 'play':
      return {
        reply: w
          ? `The cleanest outdoor hour is ${w.label.toLowerCase()} (PM2.5 ~${w.meanPm25}). ${['good', 'satisfactory'].includes(bandFor(w.meanPm25).id) ? 'Outdoor play is fine then.' : 'Keep it short and gentle, or play indoors.'}`
          : 'No clean outdoor slot left today; indoor play is the better call.',
        widgets: ['clean_windows'],
      };
    case 'run': {
      const r = facts.runSlots[0];
      return {
        reply: r
          ? `Your best run: ${r.parkName}, ${r.when}. Expect ~${r.pm25} µg/m³ on the paths. ${r.advice}.`
          : 'No good run slot in the next 48 hours; consider a treadmill.',
        widgets: ['run_slots'],
      };
    }
    case 'windows':
      return {
        reply: facts.cleanStretch
          ? `Open up from ${facts.cleanStretch}. Outside that, keep windows shut.`
          : `Air stays ${facts.airNow.band.toLowerCase()} for the next day. Keep windows mostly shut and ventilate briefly in the afternoon.`,
        widgets: ['clean_windows'],
      };
    case 'mask':
      return {
        reply:
          facts.airNow.pm25 > 60 || sensitive
            ? 'Yes: wear a well-fitted N95 outdoors today, especially on a two-wheeler or near traffic. Cloth masks do little for PM2.5.'
            : 'Air is fairly okay right now. An N95 still helps at junctions like Silk Board or near construction.',
        widgets: ['air_now'],
      };
    case 'commute':
      return {
        reply: facts.topSwap
          ? `Biggest win today: ${facts.topSwap.title}. It saves ${facts.topSwap.savedPct}% of your budget.`
          : 'Your commute is already reasonably clean today.',
        widgets: ['swaps'],
      };
    case 'purifier':
      return {
        reply:
          'A HEPA purifier sized to your room cuts indoor PM2.5 by roughly 60%. On a budget, a DIY box-fan filter (4 MERV-13 filters + a fan, ~₹2,500) gets close.',
        widgets: ['budget'],
      };
    default:
      return {
        reply: `Right now PM2.5 is ~${facts.airNow.pm25} µg/m³ (${facts.airNow.band}). ${bandFor(facts.airNow.pm25).advice}`,
        widgets: ['air_now'],
      };
  }
}

/**
 * @param {{ air, gemini, now?: () => Date, logger?: Console }} deps
 */
export function createAssistant({ air, gemini, now = () => new Date(), logger = console }) {
  async function gather(profile, activities) {
    const forecast = await air.getForecast(profile);
    const s = sliceForecast(forecast.hours, now());
    const acts = activities?.length ? activities : defaultDay(profile.persona);
    const day = computeDay({ profile, hours: s.day, activities: acts });
    const swaps = suggestSwaps({ profile, hours: s.day, activities: acts, base: day, limit: 3 });
    const next24 = s.future.slice(0, 24);
    const sensitive = profile.household.length > 0;
    const runs = rankRunSlots({
      parks: PARKS,
      hours: s.future.slice(0, 48),
      origin: profile,
      sensitive,
      limit: 3,
    });
    const stretch = cleanStretches(next24, 45)[0];
    const outdoor = bestWindows(next24, {
      durationH: 1,
      limit: 3,
      allow: (h) => hourOf(h.time) >= 6 && hourOf(h.time) <= 19,
    });
    const facts = {
      nowLocal: s.nowIso,
      area: profile.areaName ?? null,
      household: profile.household,
      airNow: { pm25: Math.round(s.current.pm25), band: bandFor(s.current.pm25).label },
      budget: { pct: day.pct, status: day.status, cigarettes: day.cigarettes },
      bestOutdoor: outdoor.map((o) => ({
        label: whenLabel(o.start, s.today),
        meanPm25: o.meanPm25,
      })),
      cleanStretch: stretch ? `${spanLabel(stretch)}` : null,
      runSlots: runs.best.map((r) => ({
        parkName: r.parkName,
        when: whenLabel(r.time, s.today),
        pm25: r.pm25,
        advice: r.advice.label,
      })),
      topSwap: swaps[0] ? { title: swaps[0].title, savedPct: swaps[0].savedPct } : null,
    };
    return { facts, s, day, swaps, runs, next24, source: forecast.source };
  }

  /**
   * Bind real data into a widget the model asked for (A2UI-style: the model names it, we fill it).
   * @param {string} id one of WIDGETS
   * @param {Awaited<ReturnType<typeof gather>>} ctx
   * @returns {Array<{ type: string, props: object }>}
   */
  const widgetBlocks = (id, ctx) => {
    switch (id) {
      case 'air_now':
        return [airNowBlock(ctx.s.current, ctx.source, ctx.facts.area ?? undefined)];
      case 'clean_windows':
        return windowsBlocks(ctx.next24);
      case 'run_slots':
        return [runSlotsBlock(ctx.runs.best)];
      case 'budget':
        return [budgetBlock(ctx.day)];
      case 'swaps':
        return ctx.swaps.length ? [swapsBlock(ctx.swaps)] : [];
      default:
        return [];
    }
  };

  /**
   * @param {{ message: string, profile: object, activities?: Array, history?: Array<{role:string, text:string}> }} input
   */
  async function answer({ message, profile, activities, history = [] }) {
    const ctx = await gather(profile, activities);
    let out;
    let source = 'rules';
    if (gemini.available) {
      try {
        const convo = history
          .slice(-6)
          .map((h) => `${h.role === 'user' ? 'User' : 'Usiru'}: ${h.text}`)
          .join('\n');
        out = await gemini.generateJson({
          system: `${VOICE}\nAnswer the user's question about air and their day. Pick at most 2 widgets that show the supporting data.`,
          parts: [
            factsPart(ctx.facts),
            ...(convo ? [{ text: `Recent conversation:\n${convo}` }] : []),
            userPart(message),
          ],
          responseSchema: CHAT_SCHEMA,
          validator: chatValidator,
          temperature: 0.4,
          timeoutMs: 12000,
        });
        source = 'gemini';
      } catch (err) {
        logger.warn?.(`[assistant] fallback: ${err.message}`);
      }
    }
    out = out ?? { ...ruleAnswer(message, ctx.facts), followUps: DEFAULT_FOLLOWUPS };
    const widgets = [...new Set(out.widgets)].slice(0, 2);
    const blocks = [
      text(out.reply),
      ...widgets.flatMap((w) => widgetBlocks(w, ctx)),
      chips((out.followUps.length ? out.followUps : DEFAULT_FOLLOWUPS).map((q) => ({ label: q, prompt: q }))),
    ];
    return { ...surface('chat', blocks), meta: { source, forecast: ctx.source } };
  }

  return { answer };
}
