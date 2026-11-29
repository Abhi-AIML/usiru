/** Cross-cutting HTTP concerns: validation, async errors, rate limits, security headers. */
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

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, slow down a little.' },
});
export const aiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'AI requests are limited to 12 per minute.' },
});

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
