/** Shareable message card: Copy, WhatsApp, and the native share sheet when available. */
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { toast } from '../ui.js';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied', 'Paste it anywhere.', 'good', 2000);
  } catch {
    toast('Copy failed', 'Select the text and copy it manually.', 'warn');
  }
}

export function messageCard(title, text) {
  const whatsapp = h(
    'a',
    {
      class: 'btn btn-accent',
      href: `https://wa.me/?text=${encodeURIComponent(text)}`,
      target: '_blank',
      rel: 'noopener noreferrer',
    },
    icon('share'),
    'WhatsApp',
  );
  const nativeShare = navigator.share
    ? h(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          on: { click: () => navigator.share({ text }).catch(() => {}) },
        },
        'Share…',
      )
    : null;
  return h(
    'section',
    { class: 'card message-card' },
    h('div', { class: 'eyebrow', text: title }),
    h('div', { class: 'message-text', text }),
    h(
      'div',
      { class: 'hstack' },
      h(
        'button',
        { class: 'btn btn-ghost', type: 'button', on: { click: () => copyText(text) } },
        icon('copy'),
        'Copy',
      ),
      whatsapp,
      nativeShare,
    ),
  );
}

export const message = ({ title, text }) => messageCard(title, text);
