/**
 * Usiru engine constants.
 *
 * Every number here is a documented modelling assumption (see README → Assumptions).
 * Values are rounded published averages, chosen to be defensible rather than precise.
 * The engine is pure and isomorphic: it runs in Node (API) and in the browser (live meter).
 */

/** WHO 2021 interim target IT-3 for 24-h PM2.5 (µg/m³). Used as the daily budget basis. */
export const BUDGET_BASIS_PM25 = 37.5;

/** Typical adult daily inhaled volume (m³/day) – US EPA Exposure Factors Handbook, ch. 6. */
export const DAILY_VENTILATION_M3 = 14.4;

/** 1 cigarette/day ≈ 22 µg/m³ of 24-h PM2.5 (Berkeley Earth, Muller & Muller 2015). */
export const CIGARETTE_PM25_EQ = 22;

/** Standard adult budget in µg of inhaled PM2.5 (= 100 units). */
export const STANDARD_BUDGET_UG = BUDGET_BASIS_PM25 * DAILY_VENTILATION_M3; // 540 µg
export const UG_PER_UNIT = STANDARD_BUDGET_UG / 100; // 5.4 µg

/** Inhalation rates by activity (m³/h), rounded adult means (US EPA EFH ch. 6). */
export const BREATHING_RATE = Object.freeze({
  sleep: 0.3,
  rest: 0.5,
  sitting: 0.55,
  riding: 0.7, // two-wheeler rider: light effort plus wind
  walking: 1.3,
  cycling: 2.0,
  easy_run: 2.6,
  running: 3.0,
  intervals: 3.6,
});

/**
 * Travel modes. `exposure` is the ratio of in-mode concentration to roadside ambient.
 * Ranges are from in-vehicle exposure literature (e.g. Apte et al.; Kumar & Goel, Delhi/Bengaluru):
 * two-wheelers and open autos sit at exhaust height; a closed car on recirculation filters some.
 */
export const MODES = Object.freeze({
  two_wheeler: { label: 'Two-wheeler', exposure: 1.15, activity: 'riding', co2PerKm: 0.045, speedFactor: 1 },
  car_ac: { label: 'Car (AC, recirc)', exposure: 0.55, activity: 'sitting', co2PerKm: 0.17, speedFactor: 1 },
  car_open: {
    label: 'Car (windows open)',
    exposure: 1.0,
    activity: 'sitting',
    co2PerKm: 0.17,
    speedFactor: 1,
  },
  auto: { label: 'Auto-rickshaw', exposure: 1.2, activity: 'sitting', co2PerKm: 0.07, speedFactor: 1.05 },
  bus: { label: 'BMTC bus', exposure: 0.9, activity: 'sitting', co2PerKm: 0.03, speedFactor: 1.35 },
  metro: { label: 'Namma Metro', exposure: 0.5, activity: 'sitting', co2PerKm: 0.012, kmh: 32 },
  cycle: { label: 'Cycle', exposure: 1.05, activity: 'cycling', co2PerKm: 0, kmh: 14 },
  walk: { label: 'Walk', exposure: 1.0, activity: 'walking', co2PerKm: 0, kmh: 4.5 },
});

/** Micro-environment multipliers relative to the area (model) concentration. */
export const SETTINGS = Object.freeze({
  indoor: 0.7, // closed home, no purifier (indoor/outdoor ratio)
  indoor_purifier: 0.3, // HEPA purifier sized to the room
  indoor_diy_filter: 0.4, // Corsi–Rosenthal box fan
  office: 0.5, // sealed office with central HVAC
  park_inner: 0.8, // inner paths, tree cover, away from traffic
  park_edge: 1.15, // paths along a busy road
  road: 1.3, // general roadside
  arterial: 1.6, // ORR / junctions in traffic
});

/** Additional indoor PM2.5 (µg/m³) from household sources while active. */
export const INDOOR_SOURCES = Object.freeze({
  cooking_no_chimney: 90,
  cooking_chimney: 25,
  incense: 45, // agarbatti, ~30 min in a closed room
  mosquito_coil: 55, // burning through the night in the bedroom
});

/**
 * Bengaluru weekday traffic index by hour (0 = free flow, 1 = worst).
 * Shape follows public congestion-index curves: twin peaks 8–11 and 17–21.
 */
export const TRAFFIC_INDEX = Object.freeze([
  0.05, 0.03, 0.02, 0.02, 0.05, 0.15, 0.35, 0.6, 0.9, 1.0, 0.85, 0.6, 0.5, 0.5, 0.5, 0.55, 0.7, 0.9, 1.0,
  0.95, 0.8, 0.55, 0.3, 0.12,
]);

/** Congestion stretches travel time up to this factor at traffic index 1. */
export const MAX_CONGESTION_DELAY = 0.7;
/** Roadside concentration rises up to this fraction at traffic index 1. */
export const MAX_TRAFFIC_CONC_BOOST = 0.35;

/** Inversion: boundary layer below this height (m) traps pollution near the ground. */
export const INVERSION_BLH_M = 300;
/** Inversion fallback when BLH is missing: calm wind (m/s) during these hours. */
export const INVERSION_CALM_WIND = 1.5;
export const INVERSION_HOURS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]);
export const INVERSION_PENALTY = 1.25;

/** Budget multipliers for sensitive household members (smallest one wins). */
export const SENSITIVITY = Object.freeze({
  child: 0.75,
  elderly: 0.8,
  asthma: 0.7,
  heart: 0.7,
  pregnant: 0.75,
});

/** Bengaluru bounding box – the API only accepts coordinates in here. */
export const BLR_BBOX = Object.freeze({ minLat: 12.7, maxLat: 13.25, minLon: 77.3, maxLon: 77.9 });
export const BLR_CENTER = Object.freeze({ lat: 12.9716, lon: 77.5946 });
