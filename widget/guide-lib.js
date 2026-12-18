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

/** One step of the fox's soft follow: move a fraction of the way to the target. */
export function ease(current, target, factor = 0.12) {
  return { x: current.x + (target.x - current.x) * factor, y: current.y + (target.y - current.y) * factor };
}

/** Conversation kept in the browser and sent with each question (trimmed to fit the Worker's limits). */
export function trimHistory(history, max = 8) {
  const out = history.slice(-max);
  while (out.length && out[0].role !== 'user') out.shift();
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
