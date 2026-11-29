/**
 * Geofence state machine for Recirc Ping. Pure: feed it positions, get enter/exit events.
 * Runs in the browser on every GPS fix (or simulated fix in demo mode).
 */
import { zonesAt } from './routes.js';

/**
 * @param {{lat:number, lon:number}} point
 * @param {Array<import('./types.js').Zone>} zones
 * @param {Set<string>} inside ids currently inside
 * @returns {{ inside: Set<string>, entered: Array, exited: Array }}
 */
export function step(point, zones, inside = new Set()) {
  const now = zonesAt(point, zones);
  const nowIds = new Set(now.map((z) => z.id));
  const entered = now.filter((z) => !inside.has(z.id));
  const exited = zones.filter((z) => inside.has(z.id) && !nowIds.has(z.id));
  return { inside: nowIds, entered, exited };
}

const OPEN_MODES = new Set(['two_wheeler', 'auto', 'cycle', 'walk', 'run']);

/**
 * Human alert for a zone event, tailored to how the user is moving.
 * @param {'enter'|'exit'} event
 * @param {{ name: string, kind: string }} zone
 * @param {string} mode travel mode id, or 'run'
 * @returns {{ title: string, body: string, tone: 'good'|'warn'|'bad' }}
 */
export function alertFor(event, zone, mode) {
  if (event === 'exit') {
    if (zone.kind === 'park_edge')
      return { title: 'Back on the inner path', body: 'Cleaner air here. Hold this line.', tone: 'good' };
    return {
      title: `Clear of ${zone.name}`,
      body: OPEN_MODES.has(mode)
        ? 'Air eases from here.'
        : 'Windows can come down if the air outside is fine.',
      tone: 'good',
    };
  }
  if (zone.kind === 'park_edge')
    return {
      title: 'Road edge ahead',
      body: `${zone.name}: traffic exhaust drifts in. Move to the inner path.`,
      tone: 'warn',
    };
  const what =
    {
      construction: 'Construction dust',
      burning: 'Smoke from burning',
      junction: 'Traffic hotspot',
      industrial: 'Industrial emissions',
      dust: 'Road dust',
    }[zone.kind] ?? 'Pollution hotspot';
  const action = OPEN_MODES.has(mode)
    ? 'Mask up (N95) and breathe through your nose.'
    : 'Windows up, AC to recirculate.';
  return { title: `${what}: ${zone.name}`, body: action, tone: 'bad' };
}
