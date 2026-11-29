/**
 * Shared JSDoc types for the Usiru engine. Type-only module (no runtime exports);
 * `npm run typecheck` validates every annotation against these shapes.
 */

/**
 * One forecast hour (Asia/Kolkata local time).
 * @typedef {object} HourRecord
 * @property {string} time  local ISO hour, e.g. "2026-11-29T06:00"
 * @property {number} pm25  µg/m³
 * @property {number|null} [pm10]
 * @property {number|null} [blh]   boundary-layer height, m (inversion detection)
 * @property {number|null} [wind]  10 m wind speed, m/s
 */

/**
 * @typedef {object} HomeProfile
 * @property {'gas'|'induction'|'wood'} [cooking]
 * @property {boolean} [chimney]
 * @property {'none'|'hepa'|'diy'} [purifier]
 * @property {boolean|'half'} [incense]
 * @property {boolean} [coil]
 */

/**
 * @typedef {object} Profile
 * @property {number} lat
 * @property {number} lon
 * @property {string} [areaName]
 * @property {'commuter'|'family'|'runner'|'gig'} [persona]
 * @property {string[]} household  sensitive members, e.g. ['child', 'asthma']
 * @property {string} [mode]       usual travel mode
 * @property {HomeProfile} home
 */

/**
 * A block of the user's day that the simulation attributes dose to.
 * @typedef {object} Activity
 * @property {string} id
 * @property {'commute'|'run'|'walk'|'play'|'office'} kind
 * @property {string} label
 * @property {number} startHour
 * @property {number} [startMinute]
 * @property {number} minutes
 * @property {string} [mode]
 * @property {'road'|'arterial'} [route]
 * @property {string} [setting]
 * @property {string} [intensity]
 */

/**
 * A circular geofence: hotspot, park road-edge or community report.
 * @typedef {object} Zone
 * @property {string} id
 * @property {string} name
 * @property {string} kind
 * @property {number} lat
 * @property {number} lon
 * @property {number} radiusM
 * @property {number} [factor] multiplier on roadside PM inside the zone
 */

/**
 * @typedef {object} Park
 * @property {string} id
 * @property {string} name
 * @property {number} lat
 * @property {number} lon
 * @property {number} green         tree cover 0–1
 * @property {number} roadExposure  how much traffic leaks in 0–1
 * @property {number} opens         local hour
 * @property {number} closes        local hour
 * @property {number} loopKm
 * @property {string} tip
 * @property {ReadonlyArray<{ id: string, name: string, lat: number, lon: number, radiusM: number }>} edges
 */

/**
 * @typedef {'sleep'|'rest'|'sitting'|'riding'|'walking'|'cycling'|'easy_run'|'running'|'intervals'} BreathingActivity
 */

export {};
