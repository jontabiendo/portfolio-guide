// The fox in the corner and the chat panel it opens. The fox is the button: with
// the chat closed it shows a speech bubble, and its face follows the chat
// (idle, thinking, talking, happy). The on/off switch lives inside the panel.

import {
  createSSEParser, splitLinks, trimHistory, safePath, samePath,
  CHAT_KEY, restoreChat, saveChat, historyFromEntries,
} from './guide-lib.js';

const SUGGESTIONS = [
  'What has Jonathan built?',
  'Which project shows his backend work?',
  'Can I play one of his games?',
  'How do I contact him?',
];

// Fallback file names inside widget/fox/ for each expression. The real dani567
// portraits are listed in config.json under "fox"; any mood missing there uses these.
const DEFAULT_FOX = { idle: 'placeholder.svg', thinking: 'placeholder.svg', talking: 'placeholder.svg', happy: 'placeholder.svg' };

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of children) node.append(c);
  return node;
};

/**
 * @param {{ root: HTMLElement, api: string, foxBase: string, foxFiles?: Record<string, string>,
 *   enabled: boolean, onToggle: (on: boolean) => Promise<boolean> }} opts
 *   onToggle saves the choice; it resolves to false if the guide could not be turned on.
 */
export function mount({ root, api, foxBase, foxFiles, enabled, onToggle }) {
  const fox = { ...DEFAULT_FOX, ...(foxFiles ?? {}) };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---- fox -------------------------------------------------------------
  const foxImg = el('img', { className: 'pg-fox-img', alt: '', draggable: false });
  const dots = el('span', { className: 'pg-bubble' }, el('i'), el('i'), el('i'));
  dots.setAttribute('aria-hidden', 'true');
  const launcher = el('button', { type: 'button', className: 'pg-launcher' }, dots, foxImg);
  launcher.setAttribute('aria-expanded', 'false');
  launcher.setAttribute('aria-controls', 'pg-panel');

  const setMood = (mood) => {
    foxImg.src = foxBase + (fox[mood] ?? fox.idle);
    launcher.dataset.mood = mood;
  };
  setMood('idle');

  // ---- chat panel --------------------------------------------------------
  const log = el('div', { className: 'pg-log' });
  log.setAttribute('aria-live', 'polite');
  log.setAttribute('aria-relevant', 'additions text');
  const input = el('textarea', { className: 'pg-input', rows: 1, maxLength: 600, placeholder: 'Type a question…' });
  input.setAttribute('aria-label', 'Your question');
  const send = el('button', { type: 'submit', className: 'pg-send', textContent: 'Send' });
  const form = el('form', { className: 'pg-form' }, input, send);
  const clear = el('button', { type: 'button', className: 'pg-clear', textContent: 'New chat', hidden: true });
  clear.setAttribute('aria-label', 'Start a new chat');
  const close = el('button', { type: 'button', className: 'pg-close', textContent: '×' });
  close.setAttribute('aria-label', 'Close the chat');
  const chips = el('div', { className: 'pg-chips' }, ...SUGGESTIONS.map((q) => el('button', { type: 'button', className: 'pg-chip', textContent: q, onclick: () => ask(q) })));
  const toggle = el('button', { type: 'button', className: 'pg-toggle' });
  const offText = el('p');
  offText.setAttribute('role', 'status');
  const turnOn = el('button', { type: 'button', className: 'pg-go', textContent: 'Turn the guide on' });
  const offView = el('div', { className: 'pg-offview' }, offText, turnOn);
  const chatView = el(
    'div',
    { className: 'pg-chatview' },
    el('p', { className: 'pg-note', textContent: 'An AI assistant (Claude) answers from Jonathan’s portfolio and public GitHub repos. It can be wrong, so check the linked project.' }),
    log,
    chips,
    form,
  );
  const panel = el(
    'section',
    { className: 'pg-panel', id: 'pg-panel', hidden: true },
    el('header', { className: 'pg-head' }, el('strong', { textContent: 'Ask about my work' }), clear, toggle, close),
    chatView,
    offView,
  );
  panel.setAttribute('aria-label', 'Chat about Jonathan’s work');
  root.append(panel, launcher);

  // ---- saved chat (see guide-lib.js) ------------------------------------
  const saved = (() => {
    try {
      return restoreChat(sessionStorage.getItem(CHAT_KEY));
    } catch {
      return restoreChat(null); // storage blocked: the chat just won't follow the visitor
    }
  })();
  let entries = saved.entries;
  let isOpen = false;
  let streaming = null; // the answer arriving right now, if any
  let leaving = false; // set on pagehide: the request being cancelled must not overwrite the save
  const save = () => {
    if (leaving) return;
    const keep = streaming ? [...entries, { ...streaming, interrupted: true }] : entries;
    try {
      sessionStorage.setItem(CHAT_KEY, saveChat({ open: isOpen, draft: input.value, entries: keep }));
    } catch {
      // storage full or blocked: nothing else to do
    }
  };

  // focus=false when reopening on page load, so the page doesn't jump to the
  // chat or pop up the phone keyboard.
  const setOpen = (open, focus = true) => {
    panel.hidden = !open;
    isOpen = open;
    launcher.setAttribute('aria-expanded', String(open));
    root.classList.toggle('pg-open', open);
    save();
    if (!focus) return;
    const target = open ? (enabled ? input : turnOn) : launcher;
    target.focus({ preventScroll: true });
  };
  launcher.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) setOpen(false);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener('input', save);
  // Leaving mid-answer: keep what has arrived so far (save() marks it cut off).
  window.addEventListener('pagehide', () => {
    save();
    leaving = true;
  });
  // Back/forward cache: the same page can come back to life.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) leaving = false;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });

  // ---- on/off switch -----------------------------------------------------
  const renderEnabled = () => {
    root.classList.toggle('pg-off', !enabled);
    toggle.textContent = enabled ? 'Guide: on' : 'Guide: off';
    toggle.setAttribute('aria-pressed', String(enabled));
    launcher.setAttribute('aria-label', enabled ? 'Ask about my work' : 'Ask about my work (the guide is off)');
    chatView.hidden = !enabled;
    offView.hidden = enabled;
    offText.textContent = 'The guide is off. Want to turn it back on and ask about my work?';
  };
  let switching = false;
  const setEnabled = async (on) => {
    if (switching) return;
    switching = true;
    try {
      if (await onToggle(on)) {
        enabled = on;
        if (!on) controller?.abort();
        renderEnabled();
        if (!panel.hidden) (on ? input : turnOn).focus({ preventScroll: true });
      } else {
        offText.textContent = 'The guide isn’t available right now. Please try again later.';
      }
    } finally {
      switching = false;
    }
  };
  toggle.addEventListener('click', () => setEnabled(!enabled));
  turnOn.addEventListener('click', () => setEnabled(true));
  renderEnabled();

  // ---- guiding -----------------------------------------------------------
  // Each guide target names a page (path) and, for items on a list page, the
  // start of the item's heading. On the right page the widget scrolls to the
  // item and highlights it. On another page it saves the target for a moment
  // and loads that page; the widget there picks it up on mount.
  const PENDING_KEY = 'pg-guide';
  const findTarget = (heading) => {
    const main = document.querySelector('main') ?? document.body;
    if (heading) {
      const want = heading.toLowerCase();
      const hit = [...main.querySelectorAll('h2, h3')].find((h) => h.textContent.trim().toLowerCase().startsWith(want));
      if (hit) return hit.closest('li, article, section') ?? hit;
    }
    return main.querySelector('h1') ?? main;
  };
  let happyTimer = 0;
  const highlight = (heading) => {
    const node = findTarget(heading);
    if (!node) return;
    node.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
    node.classList.add('pg-highlight');
    setTimeout(() => node.classList.remove('pg-highlight'), 2600);
    setMood('happy');
    clearTimeout(happyTimer);
    happyTimer = setTimeout(() => {
      if (!controller) setMood('idle');
    }, 4000);
  };
  const guideTo = (section) => {
    const path = safePath(section?.path);
    if (!path) return;
    const heading = typeof section.heading === 'string' ? section.heading : null;
    if (samePath(location.pathname, path)) {
      setOpen(false); // the panel could cover the item
      highlight(heading);
      return;
    }
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ path, heading, at: Date.now() }));
    } catch {
      // storage blocked: the visitor still lands on the right page
    }
    isOpen = false; // arrive with the chat closed so it doesn't cover the item
    save();
    location.assign(path);
  };
  // Finish a guide that started on another page (only if it is fresh and for this page).
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (raw) {
      sessionStorage.removeItem(PENDING_KEY);
      const pending = JSON.parse(raw);
      const path = safePath(pending?.path);
      if (path && samePath(location.pathname, path) && Date.now() - Number(pending.at) < 30_000) {
        setTimeout(() => highlight(typeof pending.heading === 'string' ? pending.heading : null), 300);
      }
    }
  } catch {
    // ignore unreadable storage
  }

  // ---- asking ------------------------------------------------------------
  let controller = null;

  const bubble = (role, text = '') => {
    const node = el('div', { className: `pg-msg pg-${role}` });
    node.textContent = text;
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
  };
  const renderAnswer = (node, text) => {
    node.replaceChildren(...splitLinks(text).map((p) => (p.href ? el('a', { href: p.href, textContent: p.text, target: '_blank', rel: 'noopener' }) : document.createTextNode(p.text))));
  };
  const guideButton = (g) => el('button', { type: 'button', className: 'pg-go', textContent: `Show me ${g.label}`, onclick: () => guideTo(g) });
  const sourceList = (sources) => {
    const list = el('ul', { className: 'pg-sources' });
    for (const s of sources) list.append(el('li', {}, el('a', { href: s.url, textContent: s.title, target: '_blank', rel: 'noopener' })));
    return [el('span', { className: 'pg-sources-label', textContent: 'Sources' }), list];
  };
  const CUT_OFF = 'The page changed before this answer finished. Ask again for the full answer.';

  // Rebuild the conversation saved on the previous page.
  const restore = () => {
    for (const e of entries) {
      if (e.role === 'user') {
        bubble('user', e.text);
        continue;
      }
      const node = bubble('assistant');
      if (e.text) renderAnswer(node, e.text);
      if (e.interrupted) node.append(el('span', { className: 'pg-cutoff', textContent: e.text ? ` (${CUT_OFF})` : CUT_OFF }));
      const extras = el('div', { className: 'pg-extras' });
      for (const g of e.guides) extras.append(guideButton(g));
      if (e.sources.length) extras.append(...sourceList(e.sources));
      if (extras.childElementCount) node.after(extras);
    }
    chips.hidden = entries.length > 0;
    clear.hidden = entries.length === 0;
    input.value = saved.draft;
    log.scrollTop = log.scrollHeight;
  };

  clear.addEventListener('click', () => {
    controller?.abort();
    entries = [];
    log.replaceChildren();
    chips.hidden = false;
    clear.hidden = true;
    save();
    input.focus({ preventScroll: true });
  });

  async function ask(raw) {
    const question = raw.trim().slice(0, 600);
    if (!question || controller) return;
    const past = historyFromEntries(entries);
    chips.hidden = true;
    clear.hidden = false;
    input.value = '';
    send.disabled = true;
    bubble('user', question);
    const answerNode = bubble('assistant');
    answerNode.classList.add('pg-pending');
    setMood('thinking');
    entries.push({ role: 'user', text: question });
    streaming = { role: 'assistant', text: '', guides: [], sources: [] };
    save();
    controller = new AbortController();
    let answer = '';
    const extras = el('div', { className: 'pg-extras' });
    try {
      const res = await fetch(`${api}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: trimHistory([...past, { role: 'user', content: question }]) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'The guide is unavailable right now. Please try again later.');
      }
      const parse = createSSEParser();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const { event, data } of parse(value)) {
          if (event === 'delta') {
            if (!answer) setMood('talking');
            answer += data.text;
            streaming.text = answer;
            answerNode.classList.remove('pg-pending');
            renderAnswer(answerNode, answer);
            log.scrollTop = log.scrollHeight;
          } else if (event === 'guide') {
            const g = { label: String(data.label ?? ''), path: data.path, heading: typeof data.heading === 'string' ? data.heading : null };
            streaming.guides.push(g);
            extras.append(guideButton(g));
          } else if (event === 'sources' && (Array.isArray(data) ? data : data.sources)?.length) {
            const sources = (Array.isArray(data) ? data : data.sources).map((s) => ({ title: String(s.title ?? ''), url: String(s.url ?? '') }));
            streaming.sources.push(...sources);
            extras.append(...sourceList(sources));
          } else if (event === 'error') {
            throw new Error(data.message);
          }
        }
      }
      entries.push({ ...streaming, text: answer.slice(0, 2000) || '…' });
    } catch (err) {
      // A failed question isn't kept: drop it so the next page starts clean.
      entries.pop();
      answerNode.classList.remove('pg-pending');
      answerNode.classList.add('pg-error');
      answerNode.textContent = err.name === 'AbortError' ? 'Stopped.' : err.message;
      clear.hidden = entries.length === 0;
    } finally {
      streaming = null;
      save();
      if (extras.childElementCount) answerNode.after(extras);
      controller = null;
      send.disabled = false;
      setMood('idle');
      log.scrollTop = log.scrollHeight;
    }
  }

  restore();
  if (saved.open) setOpen(true, false);
}
