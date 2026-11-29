/**
 * Ask Usiru: grounded chat. Replies arrive as catalog blocks (text + bound widgets + follow-ups).
 */
import { h, clear } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store, apiProfile } from '../store.js';
import { render } from '../render.js';
import { announce, errorCard } from '../ui.js';

const STARTERS = [
  'Can my kids play outside today?',
  'When should I run this weekend?',
  'Should I open the windows now?',
  'Do I need a mask for my commute?',
];

export function mountAsk(main) {
  const history = store.get().chat ?? [];
  const log = h('div', {
    class: 'chat',
    role: 'log',
    aria: { live: 'polite', label: 'Conversation with Usiru' },
  });
  const input = h('input', {
    class: 'input',
    type: 'text',
    maxlength: '500',
    placeholder: 'Ask about your air, run or commute…',
    aria: { label: 'Your question' },
    autocomplete: 'off',
  });
  const send = h(
    'button',
    { class: 'btn btn-primary', type: 'submit', aria: { label: 'Send' } },
    icon('send'),
  );
  const composer = h(
    'form',
    {
      class: 'composer',
      on: {
        submit: (e) => {
          e.preventDefault();
          ask(input.value);
        },
      },
    },
    input,
    send,
  );

  const intro = h(
    'div',
    { class: 'chat-intro' },
    h('div', { class: 'eyebrow', text: 'Ask Usiru' }),
    h('h1', { text: "Ask about the air you're about to breathe." }),
    h('p', {
      class: 'row-sub',
      text: "Answers use today's forecast, your household and your plan. Not medical advice.",
    }),
    h(
      'div',
      { class: 'chips' },
      STARTERS.map((q) => h('button', { class: 'chip', type: 'button', on: { click: () => ask(q) } }, q)),
    ),
  );

  clear(main).append(h('div', { class: 'view' }, history.length ? null : intro, log));
  document.body.append(composer);
  for (const m of history)
    log.append(
      m.role === 'user'
        ? userMsg(m.text)
        : h('div', { class: 'msg msg-bot' }, render(m.blocks, { onPrompt: ask })),
    );

  async function ask(q) {
    const text = q.trim();
    if (!text) return;
    intro.remove();
    input.value = '';
    log.append(userMsg(text));
    const typing = h(
      'div',
      { class: 'typing', aria: { label: 'Usiru is thinking' } },
      h('i'),
      h('i'),
      h('i'),
    );
    log.append(typing);
    typing.scrollIntoView({ behavior: 'smooth', block: 'end' });
    send.disabled = true;
    try {
      const { profile, activities } = store.get();
      const res = await api.chat({
        message: text,
        profile: apiProfile(profile),
        activities: activities ?? undefined,
        history: history.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      });
      const reply = res.blocks.find((b) => b.type === 'text')?.props.text ?? '';
      history.push({ role: 'user', text }, { role: 'assistant', text: reply, blocks: res.blocks });
      store.set({ chat: history.slice(-20) });
      typing.replaceWith(
        h(
          'div',
          { class: 'msg msg-bot' },
          render(res.blocks, { onPrompt: ask }),
          h('span', {
            class: 'source-tag',
            text: res.meta.source === 'gemini' ? 'Gemini · grounded on Usiru data' : 'Rule-based answer',
          }),
        ),
      );
      announce(reply);
    } catch (err) {
      typing.replaceWith(errorCard(err.message));
    } finally {
      send.disabled = false;
      input.focus();
      log.lastChild?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  input.focus();
  return () => composer.remove();
}

const userMsg = (text) => h('div', { class: 'msg msg-user', text });
