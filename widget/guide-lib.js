// Small pure helpers for the chat widget, kept free of the DOM so they can be
// unit tested in Node.

/**
 * Incremental parser for the Worker's server-sent events. Feed it chunks of
 * text as they arrive; it returns every complete event so far.
 */
export function createSSEParser() {
  let buffer = '';
  return function push(chunk) {
    buffer += chunk.replace(/\r\n/g, '\n');
    const events = [];
    let cut;
    while ((cut = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      let event = 'message';
      const data = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (!data.length) continue;
      try {
        events.push({ event, data: JSON.parse(data.join('\n')) });
      } catch {
        // ignore a malformed event rather than breaking the whole answer
      }
    }
    return events;
  };
}

const LINK_HOSTS = [
  /^jontabiendo\.github\.io$/,
  /^github\.com$/,
  /^[a-z0-9-]+\.onrender\.com$/,
  /^[a-z0-9-]+\.itch\.io$/,
];

/** True for https links to Jonathan's own sites, which the chat may make clickable. */
export function isTrustedLink(href) {
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:') return false;
    if (url.hostname === 'github.com') return url.pathname.toLowerCase().startsWith('/jontabiendo');
    return LINK_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

/**
 * Splits answer text into plain-text and link pieces. Only trusted links
 * become links; everything is rendered as text nodes, never as HTML.
 * @returns {{ text: string, href?: string }[]}
 */
export function splitLinks(text) {
  const parts = [];
  const re = /https:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (!isTrustedLink(m[0])) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: m[0], href: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Conversation kept in the browser and sent with each question (trimmed to fit the Worker's limits). */
export function trimHistory(history, max = 8) {
  const out = history.slice(-max);
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

// ---- keeping the chat across pages ---------------------------------------
// The portfolio is a multi-page site, so each link loads a fresh copy of the
// widget. The conversation is saved in sessionStorage (this tab only, gone
// when the tab closes) and restored on the next page.

export const CHAT_KEY = 'pg-chat';
export const MAX_SAVED_ENTRIES = 20; // about ten questions and answers

const str = (s, max) => (typeof s === 'string' ? s.slice(0, max) : '');

/**
 * Reads a saved chat back, keeping only well-formed entries, so a damaged or
 * old value can never break the widget.
 * @param {string | null} raw
 * @returns {{ open: boolean, draft: string, entries: Array<object> }}
 */
export function restoreChat(raw) {
  const empty = { open: false, draft: '', entries: [] };
  let data;
  try {
    data = JSON.parse(raw ?? '');
  } catch {
    return empty;
  }
  if (!data || data.v !== 1 || !Array.isArray(data.entries)) return empty;
  const entries = [];
  for (const e of data.entries.slice(-MAX_SAVED_ENTRIES)) {
    if (e?.role === 'user') {
      const text = str(e.text, 600);
      if (text) entries.push({ role: 'user', text });
    } else if (e?.role === 'assistant') {
      entries.push({
        role: 'assistant',
        text: str(e.text, 4000),
        interrupted: e.interrupted === true,
        guides: (Array.isArray(e.guides) ? e.guides : [])
          .filter((g) => g && typeof g.label === 'string' && safePath(g.path))
          .slice(0, 3)
          .map((g) => ({ label: str(g.label, 80), path: g.path, heading: typeof g.heading === 'string' ? str(g.heading, 120) : null })),
        sources: (Array.isArray(e.sources) ? e.sources : [])
          .filter((s) => s && typeof s.title === 'string' && /^https:\/\//.test(str(s.url, 300)))
          .slice(0, 6)
          .map((s) => ({ title: str(s.title, 120), url: str(s.url, 300) })),
      });
    }
  }
  while (entries.length && entries[0].role !== 'user') entries.shift();
  return { open: data.open === true, draft: str(data.draft, 600), entries };
}

/** The value to save: the newest entries, the open/closed state and any unsent text. */
export function saveChat({ open, draft, entries }) {
  return JSON.stringify({ v: 1, open: Boolean(open), draft: str(draft, 600), entries: entries.slice(-MAX_SAVED_ENTRIES) });
}

/**
 * The conversation to send to the Worker, built from the saved entries: each
 * question with its answer. Questions without an answer are left out.
 */
export function historyFromEntries(entries) {
  const out = [];
  for (let i = 0; i < entries.length; i++) {
    const q = entries[i];
    const a = entries[i + 1];
    if (q.role !== 'user') continue;
    if (a?.role === 'assistant' && a.text) {
      out.push({ role: 'user', content: q.text }, { role: 'assistant', content: a.text.slice(0, 2000) });
      i++;
    }
  }
  return out;
}

/**
 * Returns the path when it is a plain site-relative page address such as
 * "/work/muv-magazine/", or null for anything else (full URLs, "//host",
 * "javascript:", query strings, dots). The guide only ever navigates to these.
 * @param {unknown} path
 * @returns {string | null}
 */
export function safePath(path) {
  if (typeof path !== 'string') return null;
  return /^\/(?:[A-Za-z0-9_-]+\/)*$/.test(path) ? path : null;
}

/** True when two page paths name the same page ("/work" = "/work/" = "/work/index.html"). */
export function samePath(a, b) {
  const norm = (p) => {
    const out = String(p).replace(/\/index\.html$/, '/');
    return out.endsWith('/') ? out : `${out}/`;
  };
  return norm(a) === norm(b);
}
