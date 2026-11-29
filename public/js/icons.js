/** Line icons (24px grid, 1.8 stroke). Static path data only. */
import { svg } from './dom.js';

const P = (d) => ['path', { d }];
const C = (cx, cy, r) => ['circle', { cx, cy, r }];

const ICONS = {
  sun: [
    C(12, 12, 4),
    P('M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'),
  ],
  moon: [P('M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z')],
  route: [C(6, 19, 2.2), C(18, 5, 2.2), P('M8.2 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.8')],
  run: [C(14.5, 4.5, 1.8), P('M7 21l3-6 3 2v4M6 11l3-3.5 4 1 2.5 3.5H19M10 15l-1.5-3.5')],
  camera: [P('M4 8h3l2-3h6l2 3h3v11H4z'), C(12, 13, 3.5)],
  chat: [P('M4 5h16v11H9l-5 4z')],
  pin: [P('M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z'), C(12, 9.5, 2.5)],
  locate: [C(12, 12, 3), P('M12 2v3M12 19v3M2 12h3M19 12h3'), C(12, 12, 7.5)],
  clock: [C(12, 12, 9), P('M12 7v5l3 2')],
  bike: [C(5.5, 16.5, 3.5), C(18.5, 16.5, 3.5), P('M5.5 16.5 9 9h6l3.5 7.5M9 9 7.5 6H5M15 9l-3 7.5')],
  car: [P('M3 16v-4l2-5h14l2 5v4H3ZM3 16v2M21 16v2'), C(7, 14, 1), C(17, 14, 1)],
  bus: [P('M5 4h14v13H5zM5 11h14M8 20v-3M16 20v-3'), C(8, 14.5, 0.8), C(16, 14.5, 0.8)],
  metro: [
    P('M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2ZM5 10h14M8 21l2-4M16 21l-2-4'),
  ],
  walk: [C(13, 4.5, 1.8), P('M10 21l2-6 3 3v3M9 12l2-4 3 1 2 3M11 8 8 10v3')],
  home: [P('M4 11 12 4l8 7v9H4zM10 20v-5h4v5')],
  flame: [P('M12 21c4 0 6-2.6 6-6 0-4-3-6-4-9-1.5 2-2 3.5-2 5-1-1-2-2-2-4-2 2-4 4.5-4 8 0 3.4 2 6 6 6Z')],
  leaf: [P('M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l7-7')],
  wind: [P('M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8')],
  check: [P('M5 12.5 10 17l9-10')],
  x: [P('M6 6l12 12M18 6 6 18')],
  chevron: [P('M9 6l6 6-6 6')],
  share: [C(6, 12, 2.5), C(18, 6, 2.5), C(18, 18, 2.5), P('M8.2 10.8 15.8 7.2M8.2 13.2l7.6 3.6')],
  copy: [P('M9 9h11v11H9zM5 15H4V4h11v1')],
  play: [P('M8 5v14l11-7z')],
  stop: [P('M7 7h10v10H7z')],
  alert: [P('M12 3 2 20h20L12 3ZM12 10v4M12 17v.5')],
  users: [C(9, 8, 3.2), P('M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6'), C(17, 9, 2.5), P('M16 14c2.8 0 5 2.2 5 5')],
  plus: [P('M12 5v14M5 12h14')],
  edit: [P('M4 20h4L19 9l-4-4L4 16zM13 7l4 4')],
  office: [P('M4 21V4h10v17M14 9h6v12M7 8h4M7 12h4M7 16h4M17 13h1M17 17h1')],
  child: [C(12, 5, 2.5), P('M8 22v-6l-2-5 6-1 6 1-2 5v6M10 22v-4h4v4')],
  coil: [P('M12 12m-1 0a1 1 0 1 0 2 0 3 3 0 1 0-6 0 5 5 0 1 0 10 0 7 7 0 1 0-14 0')],
  incense: [P('M12 21V10M8 21h8M12 10c-2-2 1-3 0-5M14 8c1-1 0-2 1-3')],
  filter: [P('M4 5h16l-6 8v6l-4-2v-4z')],
  send: [P('M4 12 20 4l-6 16-3-7z')],
  trash: [P('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13')],
  sliders: [P('M4 7h10M18 7h2M4 17h4M12 17h8'), C(16, 7, 2), C(10, 17, 2)],
};

/**
 * @param {string} name icon id; unknown ids fall back to the alert glyph
 * @param {Record<string,string>} [attrs]
 */
export function icon(name, attrs = {}) {
  const nodes = ICONS[name] ?? ICONS.alert;
  return svg('0 0 24 24', nodes, {
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    ...attrs,
  });
}

export const MODE_ICON = {
  two_wheeler: 'bike',
  car_ac: 'car',
  car_open: 'car',
  auto: 'car',
  bus: 'bus',
  metro: 'metro',
  cycle: 'bike',
  walk: 'walk',
};
export const KIND_ICON = {
  commute: 'route',
  run: 'run',
  walk: 'walk',
  play: 'child',
  office: 'office',
  home: 'home',
  source: 'flame',
};
