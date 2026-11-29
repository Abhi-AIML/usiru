/** Deterministic forecast fixtures for tests. */

/**
 * Build hourly records.
 * @param {string} date YYYY-MM-DD
 * @param {(hour:number)=>number} pm PM2.5 for each hour
 * @param {object} [extra] fields merged into every record, or a function of hour
 */
export function makeDay(date, pm = () => 40, extra = {}) {
  return Array.from({ length: 24 }, (_, h) => ({
    time: `${date}T${String(h).padStart(2, '0')}:00`,
    pm25: pm(h),
    pm10: pm(h) * 1.8,
    blh: null,
    wind: 3,
    ...(typeof extra === 'function' ? extra(h) : extra),
  }));
}

/** A realistic Bengaluru winter weekday: morning + evening peaks, cleaner afternoon. */
export const winterPm = (h) => {
  if (h <= 5) return 55;
  if (h <= 7) return 62;
  if (h <= 10) return 70;
  if (h <= 13) return 45;
  if (h <= 16) return 32;
  if (h <= 21) return 66;
  return 58;
};

export const baseProfile = {
  household: [],
  home: { cooking: 'gas', chimney: false, purifier: 'none', incense: false, coil: false },
};
