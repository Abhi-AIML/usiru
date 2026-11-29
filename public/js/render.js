/**
 * Catalog renderer (client side of the A2UI-style contract).
 * Each registered block type maps to a native component in ./components. Unknown types render nothing.
 * Props are treated as data: components use textContent and whitelisted attributes only.
 */
import { chips, heading, insight, text } from './components/basic.js';
import { airNow, setAura } from './components/air.js';
import { budget } from './components/budget.js';
import { timeline } from './components/timeline.js';
import { breakdown, runSlots, windows } from './components/lists.js';
import { swaps } from './components/swaps.js';
import { message, messageCard } from './components/message.js';

/** Block type → component. Must mirror the server catalog in src/ui/catalog.js. */
const COMPONENTS = Object.freeze({
  heading,
  text,
  insight,
  airNow,
  budget,
  timeline,
  windows,
  breakdown,
  swaps,
  runSlots,
  message,
  chips,
});

/**
 * Render a list of catalog blocks.
 * @param {Array<{type: string, props: object}>} blocks
 * @param {{ today?: string, onApplySwap?: Function, onSelectSlot?: Function, onPrompt?: Function }} [ctx]
 * @returns {HTMLElement[]}
 */
export function render(blocks, ctx = {}) {
  return blocks.map((b) => COMPONENTS[b.type]?.(b.props, ctx)).filter(Boolean);
}

export { messageCard, setAura, COMPONENTS };
