// The fixed list of places on jontabiendo.github.io that the guide can take a
// visitor to. The model may only pick an id from this list (the tool schema
// uses it as an enum) and the Worker checks the id again before sending it on.
//
// The portfolio is a multi-page Astro site. Each entry names the page it lives
// on (path, always a site-relative address ending in "/"). A "heading" picks
// one item on that page: the widget finds the h2 or h3 inside <main> whose
// text starts with it and highlights that item. Without a heading the widget
// highlights the page's main heading.
//
// When the target is on another page the widget saves it for a moment and
// loads that page; the widget on the new page finishes the highlight.
//
// live: false keeps an entry out of the model's choices while it has no place
// on the site yet. Every entry is live today.

/** @typedef {{ id: string, label: string, path: string, heading?: string, live: boolean }} Section */

/** @type {Section[]} */
export const SECTIONS = [
  { id: 'about', label: 'About', path: '/about/', live: true },
  { id: 'projects', label: 'All projects', path: '/work/', live: true },
  { id: 'resume', label: 'Resume', path: '/resume/', live: true },
  { id: 'contact', label: 'Contact', path: '/contact/', live: true },
  { id: 'muv-magazine', label: 'MUV Magazine', path: '/work/muv-magazine/', live: true },
  { id: 'crystal-ball', label: 'Crystal Ball', path: '/work/crystal-ball/', live: true },
  { id: '9-door-dungeon', label: '9 Door Dungeon', path: '/work/9-door-dungeon/', live: true },
  { id: 'tft-helper', label: 'TFT Helper', path: '/work/', heading: 'TFT Helper', live: true },
  { id: 'epiceats', label: 'EpicEats', path: '/work/', heading: 'EpicEats', live: true },
  { id: 'levelup', label: 'levelUp', path: '/work/', heading: 'levelUp', live: true },
  { id: 'cuckooclimb', label: 'CuckooClimb', path: '/work/', heading: 'CuckooClimb', live: true },
  { id: 'airbeenbee', label: "airbee'n'bee", path: '/work/', heading: "airbee'n'bee", live: true },
];

/** Sentinel the model returns when nothing on the page fits (talk-only repos). */
export const NO_SECTION = 'none';

/** @returns {Section[]} */
export function liveSections() {
  return SECTIONS.filter((s) => s.live);
}

/** Ids the model may choose from, including the "none" sentinel. */
export function guideIds() {
  return [...liveSections().map((s) => s.id), NO_SECTION];
}

/**
 * Returns the section for an id the model sent, or null when the id is
 * unknown, not live yet, or "none". Never trust the model's id unchecked.
 * @param {unknown} id
 * @returns {Section | null}
 */
export function checkSectionId(id) {
  if (typeof id !== 'string') return null;
  return liveSections().find((s) => s.id === id) ?? null;
}
