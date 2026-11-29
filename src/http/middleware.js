/** Cross-cutting HTTP concerns: validation, async errors, rate limits, security headers. */
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { AiUnavailableError } from '../services/gemini.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/**
 * Validate `req[source]` with a zod schema; the parsed value replaces nothing on req
 * (Express 5 makes req.query read-only) and is exposed as `req.valid`.
 */
export const validate =
  (schema, source = 'body') =>
  (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues
        .slice(0, 5)
        .map((i) => ({ path: i.path.join('.'), message: i.message }));
      return next(new HttpError(400, 'Invalid request', details));
    }
    req.valid = result.data;
    return next();
  };

/** Wrap an async handler so rejections reach the error handler. */
export const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (err) {
    next(err);
  }
};

export function securityHeaders({ isProd = false } = {}) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
        'connect-src': ["'self'"],
        'worker-src': ["'self'"],
        'manifest-src': ["'self'"],
        'object-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        // Upgrading breaks plain-http localhost; production runs behind HTTPS.
        'upgrade-insecure-requests': isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  });
}

/** Geolocation and camera are needed for trips and snaps; everything else is off. */
export const permissionsPolicy = (_req, res, next) => {
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(), payment=(), usb=()');
  next();
};

const limiter = (limit, error) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error },
  });

export const apiLimiter = limiter(120, 'Too many requests, slow down a little.');
export const aiLimiter = limiter(12, 'AI requests are limited to 12 per minute.');
/** Place search proxies the shared OpenStreetMap Nominatim service: keep our footprint small. */
export const geocodeLimiter = limiter(30, 'Place search is limited to 30 per minute.');

/** Request-size limits: tiny JSON everywhere, larger only where a downsized photo is uploaded. */
export const JSON_LIMIT = '32kb';
export const PHOTO_JSON_LIMIT = '2mb';
const smallJson = express.json({ limit: JSON_LIMIT });
const photoJson = express.json({ limit: PHOTO_JSON_LIMIT });
export const jsonBody = (req, res, next) => (req.path === '/snap' ? photoJson : smallJson)(req, res, next);

/** API responses carry household context: never let browsers or proxies cache them by default. */
export const noStore = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Final error handler: no stack traces or upstream details leak to clients. */
export function errorHandler(logger = console) {
  return (err, _req, res, _next) => {
    if (err instanceof HttpError)
      return res.status(err.status).json({ error: err.message, details: err.details });
    if (err instanceof AiUnavailableError)
      return res.status(503).json({
        error: 'AI analysis is unavailable right now. You can still file a manual report.',
        fallback: 'manual',
      });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Payload too large' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON' });
    logger.error?.('[http] unhandled', err);
    return res.status(500).json({ error: 'Something went wrong' });
  };
}
