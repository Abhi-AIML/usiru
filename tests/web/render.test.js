// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installBrowserShims } from './setup.js';

installBrowserShims();
const { render, messageCard } = await import('../../public/js/render.js');
const { h, debounce } = await import('../../public/js/dom.js');
const { segmented, chipGroup } = await import('../../public/js/ui.js');

const mount = (els) => {
  const root = document.createElement('div');
  root.append(...els);
  document.body.append(root);
  return root;
};

beforeEach(() => installBrowserShims());

describe('h() DOM helper', () => {
  it('treats strings as text, never markup', () => {
    const el = h(
      'p',
      { class: ['a', false, 'b'], data: { band: 'good' }, aria: { label: 'x' } },
      '<img src=x onerror=alert(1)>',
    );
    expect(el.className).toBe('a b');
    expect(el.dataset.band).toBe('good');
    expect(el.getAttribute('aria-label')).toBe('x');
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('wires events and skips null children', () => {
    const fn = vi.fn();
    const btn = h('button', { on: { click: fn } }, null, 'Go', false);
    btn.click();
    expect(fn).toHaveBeenCalledOnce();
    expect(btn.textContent).toBe('Go');
  });

  it('debounce collapses bursts', async () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d(1);
    d(2);
    d(3);
    vi.advanceTimersByTime(120);
    expect(fn).toHaveBeenCalledExactlyOnceWith(3);
    vi.useRealTimers();
  });
});

describe('catalog renderer', () => {
  it('renders known blocks and ignores unknown types', () => {
    const els = render([
      { type: 'insight', props: { title: 'Hi', body: 'There', tone: 'good' } },
      { type: 'script', props: { src: 'evil.js' } },
    ]);
    expect(els).toHaveLength(1);
    expect(els[0].dataset.tone).toBe('good');
  });

  it('is XSS-safe: model text never becomes elements', () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const root = mount(
      render([
        { type: 'text', props: { text: evil } },
        { type: 'insight', props: { title: evil, body: evil, tone: 'bad' } },
        { type: 'chips', props: { items: [{ label: evil, prompt: evil }] } },
      ]),
    );
    expect(root.querySelector('script, img')).toBeNull();
    expect(root.textContent).toContain('<script>');
  });

  it('air hero exposes an accessible summary and sets the aura', () => {
    const [el] = render([
      {
        type: 'airNow',
        props: {
          pm25: 72,
          band: 'moderate',
          label: 'Moderate',
          kn: 'ಮಧ್ಯಮ',
          advice: 'Go easy.',
          source: 'open-meteo',
          area: 'Koramangala',
        },
      },
    ]);
    expect(el.getAttribute('aria-label')).toMatch(/PM2.5 72.*Moderate/);
    expect(el.querySelector('[lang="kn"]').textContent).toBe('ಮಧ್ಯಮ');
    expect(document.documentElement.style.getPropertyValue('--aura')).toBe('var(--band-moderate)');
  });

  it('timeline is keyboard-focusable with a text alternative', () => {
    const hours = Array.from({ length: 6 }, (_, i) => ({
      time: `2026-11-29T0${i}:00`,
      pm25: 30 + i * 10,
      band: 'satisfactory',
      inversion: i < 2,
    }));
    const [el] = render([{ type: 'timeline', props: { hours } }]);
    const bars = el.querySelector('.bars');
    expect(bars.getAttribute('tabindex')).toBe('0');
    expect(bars.getAttribute('aria-label')).toMatch(/Lowest 30 at 12 am, highest 80 at 5 am/);
    expect(el.querySelectorAll('.inv')).toHaveLength(2);
  });

  it('swaps: Why toggles aria-expanded, Apply hands back the swap', () => {
    const swap = {
      id: 'commute:mode_metro',
      title: 'Switch to Namma Metro',
      detail: 'Out of the plume.',
      why: 'Because.',
      savedUnits: 6,
      savedPct: 8,
      co2SavedKg: 1.2,
      costInr: 0,
      patch: { type: 'activity', id: 'commute', changes: { mode: 'metro' } },
    };
    const onApplySwap = vi.fn();
    const root = mount(render([{ type: 'swaps', props: { items: [swap] } }], { onApplySwap }));
    const [why, apply] = root.querySelectorAll('.link-btn');
    const panel = document.getElementById(why.getAttribute('aria-controls'));
    expect(panel.hidden).toBe(true);
    why.click();
    expect(why.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain('−1.2 kg CO₂');
    apply.click();
    expect(onApplySwap).toHaveBeenCalledWith(swap);
  });

  it('empty swaps show a positive message', () => {
    const [el] = render([{ type: 'swaps', props: { items: [] } }]);
    expect(el.textContent).toMatch(/Nothing big to fix/);
  });

  it('chips send their prompt', () => {
    const onPrompt = vi.fn();
    const root = mount(
      render([{ type: 'chips', props: { items: [{ label: 'Run?', prompt: 'When should I run?' }] } }], {
        onPrompt,
      }),
    );
    root.querySelector('button').click();
    expect(onPrompt).toHaveBeenCalledWith('When should I run?');
  });

  it('message card builds an encoded WhatsApp link', () => {
    const card = messageCard('Crew', 'Run at 6 & bring water');
    expect(card.querySelector('a').href).toBe('https://wa.me/?text=Run%20at%206%20%26%20bring%20water');
    expect(card.querySelector('a').rel).toBe('noopener noreferrer');
  });
});

describe('accessible controls', () => {
  it('segmented control is a radiogroup with arrow-key support', () => {
    const onChange = vi.fn();
    const seg = segmented({
      label: 'Mode',
      value: 'a',
      options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ],
      onChange,
    });
    document.body.append(seg);
    expect(seg.getAttribute('role')).toBe('radiogroup');
    seg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(seg.querySelectorAll('[aria-checked="true"]')).toHaveLength(1);
    expect(seg.querySelector('[aria-checked="true"]').textContent).toBe('B');
  });

  it('chip group toggles aria-pressed', () => {
    const onChange = vi.fn();
    const g = chipGroup({
      label: 'Who',
      values: [],
      options: [
        { value: 'child', label: 'Kids' },
        { value: 'asthma', label: 'Asthma' },
      ],
      onChange,
    });
    const [kids] = g.querySelectorAll('button');
    kids.click();
    expect(kids.getAttribute('aria-pressed')).toBe('true');
    expect(onChange).toHaveBeenLastCalledWith(['child']);
    kids.click();
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});
