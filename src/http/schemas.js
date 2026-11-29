/** Request schemas. Everything entering the API is validated here first. */
import { z } from 'zod';
import { BLR_BBOX, MODES, SENSITIVITY, SETTINGS, BREATHING_RATE } from '../engine/constants.js';
import { REPORT_KINDS } from '../services/reports.js';

const lat = z.coerce
  .number()
  .min(BLR_BBOX.minLat, 'Usiru covers Bengaluru only')
  .max(BLR_BBOX.maxLat, 'Usiru covers Bengaluru only');
const lon = z.coerce
  .number()
  .min(BLR_BBOX.minLon, 'Usiru covers Bengaluru only')
  .max(BLR_BBOX.maxLon, 'Usiru covers Bengaluru only');
export const coord = z.object({ lat, lon });

const modeEnum = z.enum(Object.keys(MODES));
const safeText = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^<>]*$/, 'angle brackets are not allowed');

export const profileSchema = z.object({
  lat,
  lon,
  areaName: safeText(60).optional(),
  persona: z.enum(['commuter', 'family', 'runner', 'gig']).default('commuter'),
  household: z
    .array(z.enum(Object.keys(SENSITIVITY)))
    .max(5)
    .default([]),
  mode: modeEnum.default('two_wheeler'),
  home: z
    .object({
      cooking: z.enum(['gas', 'induction', 'wood']).default('gas'),
      chimney: z.boolean().default(false),
      purifier: z.enum(['none', 'hepa', 'diy']).default('none'),
      incense: z.union([z.boolean(), z.literal('half')]).default(false),
      coil: z.boolean().default(false),
    })
    .prefault({}), // zod 4: prefault parses {} so the inner defaults apply
});

export const activitySchema = z.object({
  id: z.string().regex(/^[a-z0-9_:-]{1,40}$/),
  kind: z.enum(['commute', 'run', 'walk', 'play', 'office']),
  label: safeText(60),
  startHour: z.number().int().min(0).max(23),
  startMinute: z.number().int().min(0).max(59).optional(),
  minutes: z.number().int().min(1).max(600),
  mode: modeEnum.optional(),
  route: z.enum(['road', 'arterial']).optional(),
  setting: z.enum(Object.keys(SETTINGS)).optional(),
  intensity: z.enum(Object.keys(BREATHING_RATE)).optional(),
});

export const planBody = z.object({
  profile: profileSchema,
  activities: z.array(activitySchema).max(12).optional(),
});

export const routesBody = z.object({
  from: coord,
  to: coord,
  mode: modeEnum.default('two_wheeler'),
  departHour: z.number().int().min(0).max(23).optional(),
});

export const airQuery = coord;
/** Place names: letters (any script), digits, spaces and common punctuation only. */
export const geocodeQuery = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[\p{L}\p{M}\p{N} .,'()&/-]+$/u, 'use letters, numbers and basic punctuation'),
});

export const runQuery = coord.extend({
  minutes: z.coerce.number().int().min(10).max(240).default(45),
  sensitive: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  mode: modeEnum.default('two_wheeler'),
});

export const crewBody = z.object({
  members: z.array(coord).min(1).max(12),
  minutes: z.number().int().min(10).max(240).default(45),
  sensitive: z.boolean().default(false),
});

export const runReportBody = z.object({
  parkId: z.string().regex(/^[a-z-]{2,30}$/),
  minutes: z.number().int().min(5).max(300),
  km: z.number().min(0).max(60).optional(),
});

const MAX_IMAGE_B64 = 1_500_000; // ~1.1 MB binary; the client downsizes to 1024 px first
export const snapBody = z.object({
  image: z
    .string()
    .min(100)
    .max(MAX_IMAGE_B64)
    .regex(/^[A-Za-z0-9+/=]+$/, 'image must be base64 without a data: prefix'),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  lat: lat.optional(),
  lon: lon.optional(),
});

export const reportBody = coord.extend({
  kind: z.enum(Object.keys(REPORT_KINDS)),
  severity: z.number().int().min(1).max(5).default(3),
});

export const chatBody = z.object({
  message: z.string().trim().min(1).max(500),
  profile: profileSchema,
  activities: z.array(activitySchema).max(12).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(900) }))
    .max(10)
    .optional(),
});
