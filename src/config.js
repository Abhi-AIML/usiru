/** Runtime configuration. Reads .env (if present) once, then freezes. */
import { existsSync } from 'node:fs';

if (existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadConfig(env = process.env) {
  return Object.freeze({
    port: Number(env.PORT) || 8080,
    isProd: env.NODE_ENV === 'production',
    geminiKey: env.GEMINI_API_KEY?.trim() || '',
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    // Identifies the app to OpenStreetMap services as their usage policies require.
    userAgent: 'Usiru/1.0 (PromptWars hackathon demo; air-quality assistant)',
  });
}
