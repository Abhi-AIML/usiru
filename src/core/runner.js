/**
 * Usiru Run: Run Radar, Crew Call and post-run reports.
 */
import { crewCall, inversionInsight, rankRunSlots, runReport } from '../engine/run.js';
import { dayLabel, hourLabel, istParts } from '../engine/time.js';
import { PARKS } from '../data/bengaluru.js';
import { sliceForecast } from '../services/airQuality.js';
import { insight, runSlotsBlock } from '../ui/compose.js';
import { surface } from '../ui/catalog.js';
import { CREW_SCHEMA, VOICE, crewValidator, factsPart } from './prompts.js';

const slotLabel = (time, today) =>
  `${dayLabel(time.slice(0, 10), today)} ${hourLabel(Number(time.slice(11, 13)))}`;

export function crewTemplate(c, today) {
  const park = PARKS.find((p) => p.id === c.parkId);
  return [
    `Run call: ${c.parkName}, ${slotLabel(c.time, today)}.`,
    `Air there: PM2.5 ~${c.pm25} µg/m³, ${c.advice.label.toLowerCase()}.`,
    park?.tip ? `Route tip: ${park.tip}` : '',
    "Planned with Usiru, Bengaluru's breath co-pilot.",
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * @param {{ air, gemini, now?: () => Date, logger?: Console }} deps
 */
export function createRunner({ air, gemini, now = () => new Date(), logger = console }) {
  async function horizon(at) {
    const forecast = await air.getForecast(at);
    const s = sliceForecast(forecast.hours, now());
    return { s, source: forecast.source, next48: s.future.slice(0, 48) };
  }

  async function radar({ lat, lon, minutes = 45, sensitive = false, mode = 'two_wheeler' }) {
    const { s, source, next48 } = await horizon({ lat, lon });
    const ranked = rankRunSlots({
      parks: PARKS,
      hours: next48,
      origin: { lat, lon },
      minutes,
      sensitive,
      mode,
      limit: 3,
    });
    const inv = inversionInsight(next48);
    const blocks = [];
    if (inv) {
      blocks.push(
        insight(
          `${dayLabel(inv.day, s.today)}: skip the ${hourLabel(Number(inv.earlyTime.slice(11, 13)))} start`,
          `A low inversion traps the night's pollution near the ground (~${inv.earlyPm} µg/m³ effective). By ${hourLabel(Number(inv.betterTime.slice(11, 13)))} it mixes out to ~${inv.betterPm}. Earlier isn't always cleaner.`,
          'warn',
        ),
      );
    }
    blocks.push(runSlotsBlock(ranked.best));
    if (ranked.avoid) {
      blocks.push(
        insight(
          `Avoid: ${ranked.avoid.parkName}, ${slotLabel(ranked.avoid.time, s.today)}`,
          `The worst slot in the next 48 h: ~${ranked.avoid.pm25} µg/m³ on the paths.`,
          'bad',
        ),
      );
    }
    return {
      ...surface('run', blocks),
      parks: PARKS.map(({ id, name, lat: pLat, lon: pLon, tip, loopKm, edges, opens, closes }) => ({
        id,
        name,
        lat: pLat,
        lon: pLon,
        tip,
        loopKm,
        edges,
        opens,
        closes,
      })),
      meta: { forecast: source, today: s.today },
    };
  }

  async function crew({ members, minutes = 45, sensitive = false }) {
    const { s, source, next48 } = await horizon(members[0]);
    const best = crewCall({ parks: PARKS, hours: next48, members, minutes, sensitive });
    if (!best)
      return {
        best: null,
        text: 'No open morning slot in the next 48 hours.',
        meta: { forecast: source, message: 'rules' },
      };
    const fallback = crewTemplate(best, s.today);
    let text = fallback;
    let messageSource = 'rules';
    if (gemini.available) {
      try {
        const park = PARKS.find((p) => p.id === best.parkId);
        const out = await gemini.generateJson({
          system: `${VOICE}\nWrite a short, upbeat WhatsApp message announcing a group run. Max 5 lines. Up to 2 emojis.`,
          parts: [
            factsPart({
              park: best.parkName,
              when: slotLabel(best.time, s.today),
              pm25: best.pm25,
              intensity: best.advice.label,
              routeTip: park?.tip,
              crewSize: members.length,
            }),
          ],
          responseSchema: CREW_SCHEMA,
          validator: crewValidator,
          temperature: 0.8,
          timeoutMs: 8000,
        });
        text = out.text;
        messageSource = 'gemini';
      } catch (err) {
        logger.warn?.(`[runner] crew message fallback: ${err.message}`);
      }
    }
    return {
      best,
      text,
      when: slotLabel(best.time, s.today),
      meta: { forecast: source, message: messageSource },
    };
  }

  async function report({ parkId, minutes, km, lat, lon }) {
    const park = PARKS.find((p) => p.id === parkId);
    if (!park) return null;
    const { s } = await horizon({ lat: lat ?? park.lat, lon: lon ?? park.lon });
    const { hour } = istParts(now());
    return { park: park.name, ...runReport({ park, rec: s.day[hour], minutes, km, peakRec: s.day[9] }) };
  }

  return { radar, crew, report };
}
