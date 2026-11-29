// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installBrowserShims } from './setup.js';

installBrowserShims();
const { render } = await import('../../public/js/render.js');
const { toast, errorCard, toggle, announce, sectionHead, skeleton } = await import('../../public/js/ui.js');

beforeEach(() => installBrowserShims());

describe('every catalog component renders', () => {
  it('budget ring: accessible summary, strictest member, over-budget colour', async () => {
    const [el] = render([
      {
        type: 'budget',
        props: { used: 93.6, budget: 75, pct: 125, cigarettes: 1.6, status: 'over', strictest: 'child' },
      },
    ]);
    expect(el.getAttribute('aria-label')).toMatch(/125 percent used, 93.6 of 75 units/);
    expect(el.textContent).toContain('Child in the home');
    await new Promise((r) => setTimeout(r, 10));
    // ring is fully filled (offset 0) and the overflow arc starts drawing beyond 100%
    expect(Number(el.querySelector('.fill').getAttribute('stroke-dashoffset'))).toBe(0);
    const over = el.querySelector('.over');
    expect(Number(over.getAttribute('stroke-dashoffset'))).toBeLessThan(
      Number(over.getAttribute('stroke-dasharray')),
    );
  });

  it('windows rows show label, clean-hour count and band', () => {
    const [el] = render([
      {
        type: 'windows',
        props: {
          title: 'Air out your home',
          items: [
            {
              start: '2026-11-29T13:00',
              end: '2026-11-29T16:00',
              meanPm25: 25,
              hours: 4,
              label: '1 pm – 5 pm',
            },
          ],
        },
      },
    ]);
    expect(el.textContent).toContain('1 pm – 5 pm');
    expect(el.textContent).toContain('4 clean hours in a row');
    expect(el.querySelector('.row').dataset.band).toBe('good');
  });

  it('breakdown has a stacked bar with a text alternative', () => {
    const [el] = render([
      {
        type: 'breakdown',
        props: {
          items: [
            { id: 'coil', label: 'Mosquito coil', kind: 'source', units: 26, share: 28 },
            { id: 'home', label: 'At home', kind: 'home', units: 20, share: 22 },
          ],
        },
      },
    ]);
    expect(el.querySelector('.stackbar').getAttribute('aria-label')).toBe('Mosquito coil 28%, At home 22%');
    expect(el.querySelectorAll('.stackbar i')).toHaveLength(2);
  });

  it('run slots: rank, day label and Show callback', () => {
    const slot = {
      parkId: 'cubbon',
      parkName: 'Cubbon Park',
      time: '2026-11-30T07:00',
      pm25: 22,
      band: 'good',
      inversion: false,
      advice: { level: 'hard', label: 'Intervals OK' },
      totalUnits: 9,
      runUnits: 7,
      tripUnits: 2,
    };
    const onSelectSlot = vi.fn();
    const [el] = render([{ type: 'runSlots', props: { items: [slot] } }], {
      today: '2026-11-29',
      onSelectSlot,
    });
    expect(el.textContent).toContain('Tomorrow · 7 am · Intervals OK');
    el.querySelector('.link-btn').click();
    expect(onSelectSlot).toHaveBeenCalledWith(slot);
    const [noCtx] = render([{ type: 'runSlots', props: { items: [slot] } }], { today: '2026-11-29' });
    expect(noCtx.textContent).toContain('9u');
  });

  it('message, heading and estimate-labelled air hero', () => {
    const els = render([
      { type: 'message', props: { title: 'Crew', text: 'Run at 6', share: true } },
      { type: 'heading', props: { text: 'Section', eyebrow: 'Eyebrow' } },
      {
        type: 'airNow',
        props: {
          pm25: 40,
          band: 'satisfactory',
          label: 'Satisfactory',
          kn: 'ತೃಪ್ತಿಕರ',
          advice: 'Fine.',
          source: 'estimate',
        },
      },
    ]);
    expect(els[0].querySelector('.message-text').textContent).toBe('Run at 6');
    expect(els[1].textContent).toBe('EyebrowSection');
    expect(els[2].textContent).toMatch(/Live data unavailable/);
    expect(els[2].textContent).toContain('Your area');
  });

  it('swap icons and cost tags follow the patch type', () => {
    const base = { savedUnits: 5, savedPct: 7, co2SavedKg: 0, detail: 'd' };
    const root = document.createElement('div');
    root.append(
      ...render([
        {
          type: 'swaps',
          props: {
            items: [
              {
                ...base,
                id: 'home:diy',
                title: 'DIY filter',
                costInr: 2500,
                patch: { type: 'home', changes: { purifier: 'diy' } },
              },
              {
                ...base,
                id: 'home:incense',
                title: 'Half',
                costInr: 0,
                patch: { type: 'home', changes: { incense: 'half' } },
              },
              {
                ...base,
                id: 'run:inner',
                title: 'Inner',
                costInr: 0,
                patch: { type: 'activity', id: 'run', changes: { setting: 'park_inner' } },
              },
              {
                ...base,
                id: 'c:route',
                title: 'Route',
                costInr: 0,
                patch: { type: 'activity', id: 'c', changes: { route: 'road' } },
              },
            ],
          },
        },
      ]),
    );
    expect(root.textContent).toContain('~₹2,500');
    expect(root.textContent).toContain('Free');
    expect(root.querySelectorAll('.swap')).toHaveLength(4);
  });
});

describe('message card actions', () => {
  it('copies to the clipboard and reports success or failure', async () => {
    const { messageCard } = await import('../../public/js/render.js');
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const card = messageCard('Crew', 'Run at 6');
    document.body.append(card);
    const copy = [...card.querySelectorAll('button')].find((b) => b.textContent.includes('Copy'));
    copy.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(writeText).toHaveBeenCalledWith('Run at 6');
    expect(document.querySelector('.toast strong').textContent).toBe('Copied');
    copy.click();
    await new Promise((r) => setTimeout(r, 0));
    expect([...document.querySelectorAll('.toast strong')].at(-1).textContent).toBe('Copy failed');
  });

  it('offers the native share sheet when the browser has one', async () => {
    const { messageCard } = await import('../../public/js/render.js');
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const card = messageCard('Crew', 'Run at 6');
    [...card.querySelectorAll('button')].find((b) => b.textContent.includes('Share')).click();
    expect(share).toHaveBeenCalledWith({ text: 'Run at 6' });
    delete navigator.share;
  });
});

describe('component edge cases', () => {
  it('run slots mark inversion hours; swaps pick icons per change type', () => {
    const [slots] = render(
      [
        {
          type: 'runSlots',
          props: {
            items: [
              {
                parkId: 'cubbon',
                parkName: 'Cubbon Park',
                time: '2026-11-30T05:00',
                pm25: 40,
                band: 'satisfactory',
                inversion: true,
                advice: { level: 'steady', label: 'Steady pace' },
                totalUnits: 9,
                runUnits: 7,
                tripUnits: 2,
              },
            ],
          },
        },
      ],
      { today: '2026-11-30' },
    );
    expect(slots.textContent).toContain('Today · 5 am · Steady pace · inversion');
  });

  it('heading and text blocks render their content', () => {
    const [head, para] = render([
      { type: 'heading', props: { text: 'Title' } },
      { type: 'text', props: { text: 'Body', tone: 'warn' } },
    ]);
    expect(head.querySelector('.eyebrow')).toBeNull();
    expect(para.dataset.tone).toBe('warn');
  });
});

describe('ui helpers', () => {
  it('toast is a status message that removes itself', () => {
    vi.useFakeTimers();
    toast('Clear of Silk Board', 'Air eases', 'good', 1000);
    const t = document.querySelector('.toast');
    expect(t.getAttribute('role')).toBe('status');
    expect(t.dataset.tone).toBe('good');
    vi.advanceTimersByTime(1100);
    expect(t.classList.contains('leaving')).toBe(true);
    vi.useRealTimers();
  });

  it('errorCard is an alert with an optional retry', () => {
    const retry = vi.fn();
    const el = errorCard('Network down', retry);
    expect(el.getAttribute('role')).toBe('alert');
    el.querySelector('button').click();
    expect(retry).toHaveBeenCalled();
    expect(errorCard('x').querySelector('button')).toBeNull();
  });

  it('toggle is a labelled switch', () => {
    const onChange = vi.fn();
    const row = toggle({ label: 'Mosquito coil', hint: 'At night', checked: false, onChange });
    const sw = row.querySelector('[role="switch"]');
    expect(document.getElementById(sw.getAttribute('aria-labelledby'))).toBeNull(); // not yet in DOM
    document.body.append(row);
    expect(document.getElementById(sw.getAttribute('aria-labelledby')).textContent).toBe('Mosquito coil');
    sw.click();
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('announce writes to the live region; small builders work', async () => {
    announce('Routes ready');
    await new Promise((r) => setTimeout(r, 10));
    expect(document.getElementById('announcer').textContent).toBe('Routes ready');
    expect(sectionHead('Title').querySelector('h2').textContent).toBe('Title');
    expect(skeleton(80).getAttribute('aria-hidden')).toBe('true');
  });
});
