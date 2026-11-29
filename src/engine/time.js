/** Time helpers. Everything is in Asia/Kolkata local time. */

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Local IST parts for a Date.
 * @param {Date} [date]
 * @returns {{ date: string, hour: number, minute: number, month: number, iso: string }}
 */
export function istParts(date = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  const hour = Number(p.hour);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour,
    minute: Number(p.minute),
    month: Number(p.month),
    iso: `${p.year}-${p.month}-${p.day}T${String(hour).padStart(2, '0')}:00`,
  };
}

/** Hour (0-23) of an Open-Meteo local ISO string like "2026-11-29T06:00". */
export const hourOf = (iso) => Number(iso.slice(11, 13));

/** Date part ("2026-11-29") of a local ISO hour string. */
export const dateOf = (iso) => iso.slice(0, 10);

/** "06:00" → "6 am", 13 → "1 pm". */
export function hourLabel(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 am';
  if (h === 12) return '12 pm';
  return h < 12 ? `${h} am` : `${h - 12} pm`;
}

/** "Tomorrow 7 am" for a local ISO hour, relative to `today` (YYYY-MM-DD). */
export const whenLabel = (iso, today) => `${dayLabel(dateOf(iso), today)} ${hourLabel(hourOf(iso))}`;

/**
 * Label for an inclusive run of hours, e.g. { start: …T13:00, end: …T16:00 } → "1 pm to 5 pm".
 * @param {{ start: string, end: string }} span
 * @param {string} [sep]
 */
export const spanLabel = ({ start, end }, sep = ' to ') =>
  `${hourLabel(hourOf(start))}${sep}${hourLabel(hourOf(end) + 1)}`;

/** Day label relative to a reference date string (YYYY-MM-DD). */
export function dayLabel(isoDate, todayDate) {
  if (isoDate === todayDate) return 'Today';
  const diff = Math.round((Date.parse(isoDate) - Date.parse(todayDate)) / 86_400_000);
  if (diff === 1) return 'Tomorrow';
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
}
