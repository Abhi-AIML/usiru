/**
 * Namma Air Watch: photo → Gemini vision → validated analysis → community report.
 * Photos are analysed in memory and never stored. A manual (rule-based) path works without AI.
 */
import { SNAP_SCHEMA, SNAP_SYSTEM, snapValidator } from './prompts.js';
import { REPORT_KINDS } from '../services/reports.js';

/** Map a detected source to a community report kind (indoor sources are never published). */
const TO_REPORT = {
  construction_dust: 'construction_dust',
  road_dust: 'road_dust',
  garbage_burning: 'garbage_burning',
  vehicle_exhaust: 'vehicle_exhaust',
  industrial: 'industrial',
};

const AUTHORITY = {
  garbage_burning: 'GBA',
  construction_dust: 'GBA',
  road_dust: 'GBA',
  vehicle_exhaust: 'BTP',
  industrial: 'KSPCB',
  other: 'GBA',
};

export const AUTHORITY_NAMES = Object.freeze({
  GBA: 'Greater Bengaluru Authority (formerly BBMP)',
  KSPCB: 'Karnataka State Pollution Control Board',
  BTP: 'Bengaluru Traffic Police',
  none: 'No complaint needed',
});

const PROTECT = {
  garbage_burning: [
    'Move upwind and away from the smoke.',
    'Wear an N95 if you must pass by.',
    'Close windows facing the fire.',
  ],
  construction_dust: [
    'Wear an N95 while passing the site.',
    'Car: windows up, AC on recirculate.',
    'Keep kids away from the site boundary.',
  ],
  road_dust: [
    'Wear an N95 on two-wheelers.',
    'Avoid this stretch on windy afternoons.',
    'Wipe surfaces at home with a damp cloth, not a dry broom.',
  ],
  vehicle_exhaust: [
    'Keep a gap from buses and trucks at signals.',
    'Car: recirculate mode.',
    'Two-wheeler: mask up and avoid riding behind tailpipes.',
  ],
  industrial: [
    'Limit outdoor time nearby.',
    'Keep windows closed when the plume blows your way.',
    'Run a purifier indoors.',
  ],
  other: ['Limit time near the source.', 'Wear an N95 outdoors.', 'Close windows facing the source.'],
};

/** Rule-based guidance + English complaint template for a manual report. */
export function manualGuidance(kind) {
  const k = kind in REPORT_KINDS ? kind : 'other';
  const label = REPORT_KINDS[k].label.toLowerCase();
  const authority = AUTHORITY[k];
  return {
    protect: PROTECT[k],
    complaint: {
      authority,
      authorityName: AUTHORITY_NAMES[authority],
      subject: `Complaint: ${label} at [LOCATION]`,
      bodyEn: `Dear Sir/Madam,\n\nI would like to report ${label} at [LOCATION], observed today. It is affecting air quality for residents, children and commuters nearby. Kindly inspect and take action as per the applicable rules.\n\nThank you,\nA concerned resident`,
      bodyKn: null,
    },
  };
}

/**
 * @param {{ gemini, reports, logger?: Console }} deps
 */
export function createSnap({ gemini, reports, logger = console }) {
  /**
   * @param {{ image: string, mimeType: string, lat?: number, lon?: number }} input base64 image (no data: prefix)
   */
  async function analyze({ image, mimeType, lat, lon }) {
    const analysis = await gemini.generateJson({
      system: SNAP_SYSTEM,
      parts: [{ inlineData: { mimeType, data: image } }, { text: 'Analyse this photo.' }],
      responseSchema: SNAP_SCHEMA,
      validator: snapValidator,
      temperature: 0.2,
      maxOutputTokens: 1500,
      timeoutMs: 20000,
    });
    const top = [...analysis.sources].sort((a, b) => b.confidence - a.confidence)[0];
    let report = null;
    const kind = top && TO_REPORT[top.type];
    if (
      analysis.scene === 'outdoor' &&
      kind &&
      top.confidence >= 0.5 &&
      Number.isFinite(lat) &&
      Number.isFinite(lon)
    ) {
      report = reports.add({ lat, lon, kind, severity: analysis.severity });
    }
    logger.info?.(`[snap] analysed: ${analysis.scene}/${top?.type ?? 'none'}`);
    return {
      analysis: {
        ...analysis,
        complaint: { ...analysis.complaint, authorityName: AUTHORITY_NAMES[analysis.complaint.authority] },
      },
      report,
      source: 'gemini',
    };
  }

  function manual({ kind, severity, lat, lon }) {
    const report = reports.add({ lat, lon, kind, severity });
    return { ...manualGuidance(kind), report, source: 'rules' };
  }

  return { analyze, manual };
}
