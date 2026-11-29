/**
 * India National AQI (CPCB) bands for 24-h PM2.5, with bilingual labels.
 * Colour is never the only signal: every band has a label, a glyph and advice.
 */

export const BANDS = Object.freeze([
  { id: 'good', max: 30, label: 'Good', kn: 'ಉತ್ತಮ', glyph: '●', advice: 'Great air. Go all out.' },
  {
    id: 'satisfactory',
    max: 60,
    label: 'Satisfactory',
    kn: 'ತೃಪ್ತಿಕರ',
    glyph: '◐',
    advice: 'Fine for most. Sensitive people go easy on long efforts.',
  },
  {
    id: 'moderate',
    max: 90,
    label: 'Moderate',
    kn: 'ಮಧ್ಯಮ',
    glyph: '◑',
    advice: 'Shorten hard outdoor efforts. Kids and asthma: take it indoors.',
  },
  {
    id: 'poor',
    max: 120,
    label: 'Poor',
    kn: 'ಕಳಪೆ',
    glyph: '◒',
    advice: 'Limit time outdoors. Wear an N95 on the road.',
  },
  {
    id: 'very_poor',
    max: 250,
    label: 'Very poor',
    kn: 'ಅತಿ ಕಳಪೆ',
    glyph: '◓',
    advice: 'Stay indoors with windows shut. Run the purifier.',
  },
  {
    id: 'severe',
    max: Infinity,
    label: 'Severe',
    kn: 'ತೀವ್ರ',
    glyph: '■',
    advice: 'Health emergency. Avoid all outdoor exposure.',
  },
]);

/**
 * @param {number} pm25 µg/m³
 * @returns {typeof BANDS[number]}
 */
export function bandFor(pm25) {
  if (!Number.isFinite(pm25) || pm25 < 0) throw new RangeError('pm25 must be a non-negative number');
  return BANDS.find((b) => pm25 <= b.max);
}

/** Index of the band (0 = good … 5 = severe). Useful for comparisons. */
export function bandIndex(pm25) {
  return BANDS.indexOf(bandFor(pm25));
}
