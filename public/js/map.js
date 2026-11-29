/**
 * Leaflet wrapper. Leaflet is loaded lazily (only on views with a map) to keep first paint light.
 * Tiles: standard OpenStreetMap (no key needed); the dark theme is a CSS filter on the tile pane.
 */
import { h } from './dom.js';

let loading;
/** Leaflet attaches itself as the global `L` (loaded lazily from /vendor). */
const leafletGlobal = () => /** @type {any} */ (window).L;

/** @returns {Promise<any>} the Leaflet namespace */
export function loadLeaflet() {
  if (leafletGlobal()) return Promise.resolve(leafletGlobal());
  loading ??= new Promise((resolve, reject) => {
    const css = h('link', { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css' });
    const js = h('script', { src: '/vendor/leaflet/leaflet.js' });
    js.addEventListener('load', () => resolve(leafletGlobal()));
    js.addEventListener('error', () => reject(new Error('map failed to load')));
    document.head.append(css, js);
  });
  return loading;
}

const BAND_VAR = [
  '--band-good',
  '--band-satisfactory',
  '--band-moderate',
  '--band-poor',
  '--band-very_poor',
  '--band-severe',
];
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const levelColor = (level) => cssVar(BAND_VAR[Math.max(0, Math.min(5, level))]);

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * @param {HTMLElement} el
 * @param {{ center: [number, number], zoom?: number }} opts
 */
export async function createMap(el, { center, zoom = 12 }) {
  const L = await loadLeaflet();
  const map = L.map(el, { zoomControl: true, attributionControl: true, preferCanvas: true }).setView(
    center,
    zoom,
  );
  L.tileLayer(TILE_URL, {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const layers = {
    routes: L.layerGroup().addTo(map),
    zones: L.layerGroup().addTo(map),
    markers: L.layerGroup().addTo(map),
    me: L.layerGroup().addTo(map),
  };
  // Route colours are read from CSS variables, so redraw-sensitive bits listen for theme changes.
  const onTheme = () => map.invalidateSize();
  document.addEventListener('usiru:theme', onTheme);
  // Leaflet needs a size recalculation after the container is laid out / animated in.
  setTimeout(() => map.invalidateSize(), 350);

  return {
    map,
    L,
    clear(name) {
      layers[name].clearLayers();
    },
    /** Draw a route as band-coloured segments. */
    drawRoute(segments, { selected = true, dashed = false } = {}) {
      const group = L.featureGroup();
      for (const s of segments) {
        L.polyline(s.points, {
          color: levelColor(s.level),
          weight: selected ? 6 : 4,
          opacity: selected ? 0.95 : 0.35,
          dashArray: dashed ? '6 8' : null,
          lineCap: 'round',
        }).addTo(group);
      }
      group.addTo(layers.routes);
      return group;
    },
    drawLine(points, { color = cssVar('--muted'), weight = 3, dashed = true } = {}) {
      return L.polyline(points, { color, weight, opacity: 0.6, dashArray: dashed ? '4 8' : null }).addTo(
        layers.routes,
      );
    },
    drawZones(zones) {
      for (const z of zones) {
        const color =
          z.kind === 'park_edge'
            ? cssVar('--band-moderate')
            : z.community
              ? cssVar('--band-poor')
              : cssVar('--band-very_poor');
        const c = L.circle([z.lat, z.lon], {
          radius: z.radiusM,
          color,
          weight: 1,
          fillOpacity: 0.12,
          dashArray: z.kind === 'park_edge' ? '3 5' : null,
        });
        c.bindTooltip(h('span', { class: 'zone-label', text: z.name }), { direction: 'top' });
        c.addTo(layers.zones);
      }
    },
    marker(latlng, label, onClick) {
      const m = L.circleMarker(latlng, {
        radius: 7,
        color: cssVar('--accent'),
        weight: 2,
        fillColor: cssVar('--bg'),
        fillOpacity: 1,
      });
      if (label) m.bindTooltip(h('span', { class: 'zone-label', text: label }), { direction: 'top' });
      if (onClick) m.on('click', onClick);
      return m.addTo(layers.markers);
    },
    /** The moving "you" dot during a trip or run. */
    me(latlng) {
      if (!this._me)
        this._me = L.marker(latlng, {
          icon: L.divIcon({
            className: '',
            html: h('div', { class: 'you-dot' }),
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
          interactive: false,
          keyboard: false,
        }).addTo(layers.me);
      else this._me.setLatLng(latlng);
    },
    clearMe() {
      layers.me.clearLayers();
      this._me = null;
    },
    fit(bounds) {
      if (bounds?.isValid?.()) map.fitBounds(bounds, { padding: [28, 28] });
    },
    destroy() {
      document.removeEventListener('usiru:theme', onTheme);
      map.remove();
    },
  };
}
