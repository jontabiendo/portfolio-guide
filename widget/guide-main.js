// The chat panel and the fox. Loaded by portfolio-guide.js only while the
// guide is switched on; unmount() removes everything it added.

import { createSSEParser, splitLinks, ease, trimHistory } from './guide-lib.js';

const SUGGESTIONS = [
  'What has Jonathan built?',
  'Which project shows his backend work?',
  'Can I play one of his games?',
  'How do I contact him?',
];

// File names inside widget/fox/ for each expression. Drop the dani567 fox
// portraits in that folder and list them in config.json under "fox" to use them.
const DEFAULT_FOX = { idle: 'placeholder.svg', thinking: 'placeholder.svg', talking: 'placeholder.svg', happy: 'placeholder.svg' };

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of children) node.append(c);
  return node;
};

export function mount({ root, api, foxBase, foxFiles }) {
  const fox = { ...DEFAULT_FOX, ...(foxFiles ?? {}) };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const noHover = window.matchMedia('(hover: none), (pointer: coarse)');
  const cleanups = [];
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };

  // ---- fox -------------------------------------------------------------
  const foxImg = el('img', { className: 'pg-fox-img', alt: '', src: foxBase + fox.idle, draggable: false });
  const foxEl = el('div', { className: 'pg-fox' }, foxImg);
  foxEl.setAttribute('aria-hidden', 'true');
  document.body.append(foxEl);
  cleanups.push(() => foxEl.remove());

  const setMood = (mood) => {
    foxImg.src = foxBase + (fox[mood] ?? fox.idle);
    foxEl.dataset.mood = mood;
  };

  let pos = { x: window.innerWidth - 120, y: window.innerHeight - 140 };
  let target = { ...pos };
  let pinned = null; // element the fox is pointing at while guiding
  let raf = 0;

  const parked = () => noHover.matches || reducedMotion.matches;
  const place = () => {
    foxEl.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
  };
  const parkSpot = () => ({ x: window.innerWidth - 96, y: window.innerHeight - 150 });

  const tick = () => {
    if (pinned) {
      const r = pinned.getBoundingClientRect();
      target = { x: Math.min(r.right + 8, window.innerWidth - 72), y: Math.max(r.top - 8, 8) };
    }
    pos = ease(pos, target, 0.12);
    place();
    raf = requestAnimationFrame(tick);
  };
  const startLoop = () => {
    cancelAnimationFrame(raf);
    if (parked()) {
      pos = pinned ? target : parkSpot();
      place();
      foxEl.classList.add('pg-fox-parked');
      return;
    }
    foxEl.classList.remove('pg-fox-parked');
    raf = requestAnimationFrame(tick);
  };
  on(window, 'pointermove', (e) => {
    if (pinned || parked() || e.pointerType === 'touch') return;
    // trail a little behind and to the side of the cursor, never under it
    target = { x: Math.min(e.clientX + 24, window.innerWidth - 72), y: Math.min(e.clientY + 18, window.innerHeight - 72) };
  });
  on(window, 'resize', () => {
    if (parked() && !pinned) startLoop();
  });
  for (const mq of [reducedMotion, noHover]) on(mq, 'change', startLoop);
  cleanups.push(() => cancelAnimationFrame(raf));
  startLoop();

  // ---- chat panel --------------------------------------------------------
  const launcher = el('button', { type: 'button', className: 'pg-launcher' }, el('img', { src: foxBase + fox.idle, alt: '' }), el('span', { textContent: 'Ask about my work' }));
  launcher.setAttribute('aria-expanded', 'false');
  launcher.setAttribute('aria-controls', 'pg-panel');

  const log = el('div', { className: 'pg-log' });
  log.setAttribute('aria-live', 'polite');
  log.setAttribute('aria-relevant', 'additions text');
  const input = el('textarea', { className: 'pg-input', rows: 1, maxLength: 600, placeholder: 'Ask about Jonathan’s projects…' });
  input.setAttribute('aria-label', 'Your question');
  const send = el('button', { type: 'submit', className: 'pg-send', textContent: 'Send' });
  const form = el('form', { className: 'pg-form' }, input, send);
  const close = el('button', { type: 'button', className: 'pg-close', textContent: '×' });
  close.setAttribute('aria-label', 'Close the chat');
  const chips = el('div', { className: 'pg-chips' }, ...SUGGESTIONS.map((q) => el('button', { type: 'button', className: 'pg-chip', textContent: q, onclick: () => ask(q) })));
  const panel = el(
    'section',
    { className: 'pg-panel', id: 'pg-panel', hidden: true },
    el('header', { className: 'pg-head' }, el('strong', { textContent: 'Ask about Jonathan’s work' }), close),
    el('p', { className: 'pg-note', textContent: 'An AI assistant (Claude) answers from Jonathan’s portfolio and public GitHub repos. It can be wrong, so check the linked project.' }),
    log,
    chips,
    form,
  );
  panel.setAttribute('aria-label', 'Chat about Jonathan’s work');
  root.append(launcher, panel);
  cleanups.push(() => {
    launcher.remove();
    panel.remove();
  });

  const setOpen = (open) => {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    root.classList.toggle('pg-open', open);
    if (open) input.focus();
    else launcher.focus();
  };
  on(launcher, 'click', () => setOpen(panel.hidden));
  on(close, 'click', () => setOpen(false));
  on(panel, 'keydown', (e) => {
    if (e.key === 'Escape') setOpen(false);
  });
  on(input, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  on(form, 'submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });

  // ---- guiding -----------------------------------------------------------
  // The template fades articles in over about half a second; wait until the
  // article is showing before scrolling to the card (give up after 3 seconds).
  const whenOpen = (articleId, fn) => {
    const started = Date.now();
    const check = () => {
      const article = document.getElementById(articleId);
      const open = article && article.classList.contains('active') && article.getBoundingClientRect().height > 0;
      if (open || Date.now() - started > 3000) setTimeout(fn, 100);
      else setTimeout(check, 100);
    };
    check();
  };
  const guideTo = (section) => {
    if (!parked() || window.innerWidth < 700) setOpen(false);
    const go = () => {
      const node = (section.card && document.getElementById(section.card)) || document.getElementById(section.article);
      if (!node) return;
      node.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
      node.classList.add('pg-highlight');
      setTimeout(() => node.classList.remove('pg-highlight'), 2600);
      pinned = node;
      setMood('happy');
      if (parked()) startLoop();
      setTimeout(() => {
        pinned = null;
        setMood('idle');
        if (parked()) startLoop();
      }, 4000);
    };
    if (location.hash !== `#${section.article}`) {
      location.hash = section.article; // the Dimension template opens the article on hashchange
      whenOpen(section.article, go);
    } else go();
  };

  // ---- asking ------------------------------------------------------------
  let history = [];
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

  async function ask(raw) {
    const question = raw.trim().slice(0, 600);
    if (!question || controller) return;
    chips.hidden = true;
    input.value = '';
    send.disabled = true;
    bubble('user', question);
    const answerNode = bubble('assistant');
    answerNode.classList.add('pg-pending');
    setMood('thinking');
    history.push({ role: 'user', content: question });
    controller = new AbortController();
    let answer = '';
    const extras = el('div', { className: 'pg-extras' });
    try {
      const res = await fetch(`${api}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: trimHistory(history) }),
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
            answerNode.classList.remove('pg-pending');
            renderAnswer(answerNode, answer);
            log.scrollTop = log.scrollHeight;
          } else if (event === 'guide') {
            extras.append(el('button', { type: 'button', className: 'pg-go', textContent: `Show me ${data.label}`, onclick: () => guideTo(data) }));
          } else if (event === 'sources' && (Array.isArray(data) ? data : data.sources)?.length) {
            const list = el('ul', { className: 'pg-sources' });
            for (const s of Array.isArray(data) ? data : data.sources) list.append(el('li', {}, el('a', { href: s.url, textContent: s.title, target: '_blank', rel: 'noopener' })));
            extras.append(el('span', { className: 'pg-sources-label', textContent: 'Sources' }), list);
          } else if (event === 'error') {
            throw new Error(data.message);
          }
        }
      }
      history.push({ role: 'assistant', content: answer.slice(0, 2000) || '…' });
    } catch (err) {
      history.pop();
      answerNode.classList.remove('pg-pending');
      answerNode.classList.add('pg-error');
      answerNode.textContent = err.name === 'AbortError' ? 'Stopped.' : err.message;
    } finally {
      if (extras.childElementCount) answerNode.after(extras);
      controller = null;
      send.disabled = false;
      setMood('idle');
      log.scrollTop = log.scrollHeight;
    }
  }

  return {
    unmount() {
      controller?.abort();
      for (const fn of cleanups.splice(0)) fn();
      root.classList.remove('pg-open');
    },
    ask,
    guideTo,
  };
}
