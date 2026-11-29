/**
 * Onboarding as an inline wizard: finished steps collapse to a one-line summary you can reopen.
 */
import { h, clear } from '../dom.js';
import { icon } from '../icons.js';
import { chipGroup, segmented, toggle, toast } from '../ui.js';
import { haversine, inBengaluru, roundCoord } from '/engine/geo.js';

const PERSONAS = [
  { value: 'commuter', label: 'Commuter', hint: 'Office trips, traffic', ico: 'route' },
  { value: 'runner', label: 'Runner', hint: 'Cubbon, Lalbagh, lakes', ico: 'run' },
  { value: 'family', label: 'Parent', hint: "School runs, kids' play", ico: 'child' },
  { value: 'gig', label: 'Gig rider', hint: 'Long shifts on the road', ico: 'bike' },
];
const MODES = [
  { value: 'two_wheeler', label: 'Bike' },
  { value: 'car_ac', label: 'Car' },
  { value: 'bus', label: 'Bus' },
  { value: 'metro', label: 'Metro' },
  { value: 'auto', label: 'Auto' },
  { value: 'cycle', label: 'Cycle' },
];
const HOUSEHOLD = [
  { value: 'child', label: 'Kids' },
  { value: 'elderly', label: 'Elderly' },
  { value: 'asthma', label: 'Asthma' },
  { value: 'heart', label: 'Heart condition' },
  { value: 'pregnant', label: 'Pregnancy' },
];

export function defaultDraft() {
  return {
    lat: null,
    lon: null,
    areaName: null,
    persona: 'commuter',
    mode: 'two_wheeler',
    household: [],
    home: { cooking: 'gas', chimney: false, purifier: 'none', incense: false, coil: false },
  };
}

/**
 * @param {HTMLElement} root
 * @param {{ meta: object, initial?: object, onDone: (profile: object) => void }} p
 */
export function renderOnboarding(root, { meta, initial, onDone }) {
  const draft = structuredClone(initial ?? defaultDraft());
  let active = initial ? -1 : 0;
  const done = new Set(initial ? [0, 1, 2, 3] : []);

  const steps = [
    {
      title: 'Where in Bengaluru do you live?',
      summary: () => draft.areaName ?? '',
      valid: () => draft.lat !== null,
      body: () => {
        const locate = h('button', { class: 'chip', type: 'button' }, icon('locate'), 'Use my location');
        locate.addEventListener('click', () => {
          if (!navigator.geolocation) return toast('Location unavailable', 'Pick your area instead.', 'warn');
          locate.disabled = true;
          navigator.geolocation.getCurrentPosition(
            (g) => {
              const pos = { lat: g.coords.latitude, lon: g.coords.longitude };
              locate.disabled = false;
              if (!inBengaluru(pos))
                return toast(
                  'Outside Bengaluru',
                  'Usiru is tuned for Bengaluru. Pick an area to try it.',
                  'warn',
                );
              const nearest = meta.areas.reduce((a, b) => (haversine(pos, b) < haversine(pos, a) ? b : a));
              Object.assign(draft, {
                lat: roundCoord(pos.lat),
                lon: roundCoord(pos.lon),
                areaName: `Near ${nearest.name}`,
              });
              next();
            },
            () => {
              locate.disabled = false;
              toast('Location blocked', 'No problem, pick your area below.', 'info');
            },
            { timeout: 10000 },
          );
        });
        return [
          h(
            'div',
            { class: 'hstack' },
            locate,
            h('span', { class: 'row-sub', text: 'Rounded to ~100 m and kept on your device.' }),
          ),
          chipGroup({
            label: 'Areas',
            multi: false,
            values: draft.areaName ? [draft.areaName] : [],
            options: meta.areas.map((a) => ({ value: a.name, label: a.name })),
            onChange: ([name]) => {
              const a = meta.areas.find((x) => x.name === name);
              Object.assign(draft, { lat: a.lat, lon: a.lon, areaName: a.name });
              next();
            },
          }),
        ];
      },
    },
    {
      title: 'How do you move through the city?',
      summary: () =>
        `${PERSONAS.find((p) => p.value === draft.persona).label} · ${MODES.find((m) => m.value === draft.mode)?.label ?? ''}`,
      valid: () => true,
      body: () => {
        const cards = PERSONAS.map((p) =>
          h(
            'button',
            {
              type: 'button',
              class: 'persona',
              role: 'radio',
              aria: { checked: String(draft.persona === p.value) },
              on: {
                click: () => {
                  draft.persona = p.value;
                  cards.forEach((c, i) =>
                    c.setAttribute('aria-checked', String(PERSONAS[i].value === p.value)),
                  );
                },
              },
            },
            icon(p.ico),
            h('strong', { text: p.label }),
            h('span', { text: p.hint }),
          ),
        );
        return [
          h(
            'div',
            { class: 'persona-grid', role: 'radiogroup', aria: { label: 'What describes you best' } },
            cards,
          ),
          h(
            'div',
            { class: 'field' },
            h('label', { text: 'Usual way to get around' }),
            segmented({
              label: 'Usual mode',
              options: MODES,
              value: draft.mode,
              onChange: (v) => {
                draft.mode = v;
              },
            }),
          ),
          continueBtn(),
        ];
      },
    },
    {
      title: "Who's at home?",
      summary: () =>
        draft.household.length
          ? draft.household.map((v) => HOUSEHOLD.find((x) => x.value === v).label).join(', ')
          : 'Healthy adults',
      valid: () => true,
      body: () => [
        h('p', {
          class: 'row-sub',
          text: "The most sensitive person sets your daily breath budget. Skip if it's just healthy adults.",
        }),
        chipGroup({
          label: 'Household members',
          options: HOUSEHOLD,
          values: draft.household,
          onChange: (v) => {
            draft.household = v;
          },
        }),
        continueBtn(),
      ],
    },
    {
      title: 'A few home habits',
      summary: () =>
        [
          draft.home.cooking === 'induction'
            ? 'Induction'
            : draft.home.chimney
              ? 'Gas + chimney'
              : 'Gas, no chimney',
          draft.home.coil && 'coil',
          draft.home.incense && 'agarbatti',
          draft.home.purifier !== 'none' && 'purifier',
        ]
          .filter(Boolean)
          .join(' · '),
      valid: () => true,
      body: () => [
        h(
          'div',
          { class: 'field' },
          h('label', { text: 'Cooking' }),
          segmented({
            label: 'Cooking fuel',
            value: draft.home.cooking,
            options: [
              { value: 'gas', label: 'LPG / gas' },
              { value: 'induction', label: 'Induction' },
              { value: 'wood', label: 'Wood / chulha' },
            ],
            onChange: (v) => {
              draft.home.cooking = v;
            },
          }),
        ),
        h(
          'div',
          {},
          toggle({
            label: 'Chimney or exhaust fan',
            hint: 'Used while cooking',
            checked: draft.home.chimney,
            onChange: (v) => {
              draft.home.chimney = v;
            },
          }),
          toggle({
            label: 'Agarbatti daily',
            checked: Boolean(draft.home.incense),
            onChange: (v) => {
              draft.home.incense = v;
            },
          }),
          toggle({
            label: 'Mosquito coil at night',
            checked: draft.home.coil,
            onChange: (v) => {
              draft.home.coil = v;
            },
          }),
        ),
        h(
          'div',
          { class: 'field' },
          h('label', { text: 'Air purifier' }),
          segmented({
            label: 'Air purifier',
            value: draft.home.purifier,
            options: [
              { value: 'none', label: 'None' },
              { value: 'diy', label: 'DIY box fan' },
              { value: 'hepa', label: 'HEPA' },
            ],
            onChange: (v) => {
              draft.home.purifier = v;
            },
          }),
        ),
      ],
    },
  ];

  function continueBtn() {
    return h(
      'button',
      { class: 'btn btn-primary', type: 'button', style: { 'justify-self': 'start' }, on: { click: next } },
      'Continue',
      icon('chevron'),
    );
  }

  function next() {
    done.add(active);
    active = steps.findIndex((_, i) => !done.has(i));
    paint();
  }

  function paint() {
    const allDone = steps.every((s, i) => done.has(i) && s.valid());
    clear(root).append(
      h(
        'main',
        { class: 'onboard' },
        h(
          'div',
          { class: 'onboard-inner' },
          h(
            'div',
            { class: 'brand' },
            h('span', { class: 'brand-word', text: 'usiru' }),
            h('span', { class: 'brand-kn', lang: 'kn', text: 'ಉಸಿರು · breath' }),
          ),
          h('h1', {}, "AQI is the city's number. ", h('em', { text: 'Usiru is yours.' })),
          h('p', {
            class: 'lede',
            text: "A breath co-pilot for Bengaluru: what you're about to inhale, and the cleaner way to do your day, your commute and your run.",
          }),
          h(
            'div',
            { class: 'wizard' },
            steps.map((s, i) => {
              const state = i === active ? 'active' : done.has(i) ? 'done' : 'todo';
              const head = h(
                'button',
                {
                  class: 'step-head',
                  type: 'button',
                  aria: { expanded: String(state === 'active') },
                  disabled: state === 'todo' && !done.has(i - 1) && i !== 0,
                  on: {
                    click: () => {
                      active = i;
                      paint();
                    },
                  },
                },
                h(
                  'span',
                  { class: 'step-num' },
                  state === 'done' ? icon('check', { width: '14', height: '14' }) : String(i + 1),
                ),
                h(
                  'span',
                  {},
                  h('div', { class: 'step-title', text: s.title }),
                  state === 'done' ? h('div', { class: 'step-summary', text: s.summary() }) : null,
                ),
                state === 'done' ? h('span', { class: 'link-btn', text: 'Edit' }) : null,
              );
              return h(
                'section',
                { class: 'step', data: { state } },
                head,
                state === 'active' ? h('div', { class: 'step-body' }, s.body()) : null,
              );
            }),
          ),
          h(
            'button',
            {
              class: 'btn btn-accent btn-block',
              type: 'button',
              disabled: !allDone && !(done.has(0) && active === 3),
              on: { click: finish },
            },
            'See my day',
            icon('chevron'),
          ),
          h('p', {
            class: 'row-sub',
            text: 'Guidance, not medical advice. Your profile stays on this device.',
          }),
        ),
      ),
    );
    /** @type {HTMLElement|null} */ (
      root.querySelector('.step[data-state="active"] button, .step[data-state="active"] .chip')
    )?.focus({ preventScroll: true });
  }

  function finish() {
    if (draft.lat === null) {
      active = 0;
      paint();
      return toast('Pick your area first', '', 'warn');
    }
    onDone(draft);
  }

  paint();
}
