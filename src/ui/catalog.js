/**
 * Usiru UI catalog – inspired by A2UI's "trusted component catalog" model.
 *
 * The server (and, indirectly, the model) can only describe UI as a list of blocks whose
 * `type` is registered here and whose props pass the schema. The browser renders each type with
 * its own native component using textContent only. No HTML or code ever crosses the wire,
 * so a prompt-injected model cannot inject markup or scripts.
 */
import { z } from 'zod';

const str = (max = 400) => z.string().trim().min(1).max(max);
const tone = z.enum(['good', 'info', 'warn', 'bad']);
const band = z.enum(['good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe']);
const isoHour = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:00$/);

export const CATALOG = {
  heading: z.object({ text: str(120), eyebrow: str(60).optional() }),
  text: z.object({ text: str(1200), tone: tone.optional() }),
  insight: z.object({ title: str(120), body: str(600), tone }),
  airNow: z.object({
    pm25: z.number().nonnegative(),
    band,
    label: str(40),
    kn: str(40),
    advice: str(200),
    source: z.enum(['open-meteo', 'estimate']),
    area: str(60).optional(),
  }),
  budget: z.object({
    used: z.number().nonnegative(),
    budget: z.number().positive(),
    pct: z.number().nonnegative(),
    cigarettes: z.number().nonnegative(),
    status: z.enum(['under', 'near', 'over']),
    strictest: str(20).nullable().optional(),
  }),
  timeline: z.object({
    hours: z
      .array(z.object({ time: isoHour, pm25: z.number().nonnegative(), band, inversion: z.boolean() }))
      .max(72),
  }),
  windows: z.object({
    title: str(80),
    items: z
      .array(
        z.object({
          start: isoHour,
          end: isoHour,
          meanPm25: z.number().nonnegative(),
          hours: z.number().int().positive().optional(),
          label: str(80).optional(),
        }),
      )
      .max(6),
  }),
  breakdown: z.object({
    items: z
      .array(
        z.object({
          id: str(60),
          label: str(60),
          kind: str(20),
          units: z.number().nonnegative(),
          share: z.number().min(0).max(100),
        }),
      )
      .max(16),
  }),
  swaps: z.object({
    items: z
      .array(
        z.object({
          id: str(80),
          title: str(120),
          detail: str(300),
          why: str(400).optional(),
          savedUnits: z.number().nonnegative(),
          savedPct: z.number().nonnegative(),
          co2SavedKg: z.number(),
          costInr: z.number().nonnegative(),
          patch: z.object({
            type: z.enum(['activity', 'home']),
            id: str(60).optional(),
            changes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
          }),
        }),
      )
      .max(8),
  }),
  runSlots: z.object({
    items: z
      .array(
        z.object({
          parkId: str(40),
          parkName: str(60),
          time: isoHour,
          pm25: z.number(),
          band,
          inversion: z.boolean(),
          advice: z.looseObject({ level: str(20), label: str(40) }),
          totalUnits: z.number(),
          runUnits: z.number(),
          tripUnits: z.number(),
        }),
      )
      .max(5),
  }),
  message: z.object({ title: str(80), text: str(1500), share: z.boolean().default(true) }),
  chips: z.object({ items: z.array(z.object({ label: str(60), prompt: str(200) })).max(6) }),
};

export const COMPONENT_TYPES = Object.freeze(Object.keys(CATALOG));

/**
 * Validate blocks against the catalog. Invalid or unknown blocks are dropped, never "fixed".
 * @param {Array<{ type: string, props: object }>} blocks
 * @returns {{ blocks: Array<{ type: string, props: object }>, dropped: number }}
 */
export function validateBlocks(blocks) {
  const out = [];
  let dropped = 0;
  for (const b of Array.isArray(blocks) ? blocks : []) {
    const schema = CATALOG[b?.type];
    const parsed = schema?.safeParse(b.props);
    if (parsed?.success) out.push({ type: b.type, props: parsed.data });
    else dropped += 1;
  }
  return { blocks: out, dropped };
}

/** A surface = a named, ordered list of validated blocks (A2UI's unit of rendering). */
export function surface(id, blocks) {
  const { blocks: valid, dropped } = validateBlocks(blocks);
  return { surface: id, blocks: valid, ...(dropped ? { dropped } : {}) };
}
