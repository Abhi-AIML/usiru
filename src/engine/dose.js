/**
 * Inhaled-dose maths. dose (µg) = concentration (µg/m³) × breathing rate (m³/h) × hours × exposure.
 */
import { BREATHING_RATE, CIGARETTE_PM25_EQ, DAILY_VENTILATION_M3, UG_PER_UNIT } from './constants.js';

const round = (n, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;

/**
 * @param {object} p
 * @param {number} p.concentration ambient PM2.5, µg/m³
 * @param {keyof typeof BREATHING_RATE} p.activity
 * @param {number} p.minutes
 * @param {number} [p.exposure=1] micro-environment / mode multiplier
 * @returns {number} inhaled PM2.5 in µg
 */
export function doseUg({ concentration, activity, minutes, exposure = 1 }) {
  const rate = BREATHING_RATE[activity];
  if (rate === undefined) throw new RangeError(`unknown activity: ${activity}`);
  if (![concentration, minutes, exposure].every((n) => Number.isFinite(n) && n >= 0)) {
    throw new RangeError('concentration, minutes and exposure must be non-negative numbers');
  }
  return concentration * exposure * rate * (minutes / 60);
}

/** µg → Usiru units (100 units = a standard adult's daily budget). */
export const toUnits = (ug) => round(ug / UG_PER_UNIT, 1);

/** µg → cigarette-equivalents (Berkeley Earth rule of thumb). */
export const toCigarettes = (ug) => round(ug / (CIGARETTE_PM25_EQ * DAILY_VENTILATION_M3), 2);

export { round };
