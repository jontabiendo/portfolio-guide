// The fixed list of places on jontabiendo.github.io that the guide can take a
// visitor to. The model may only pick an id from this list (the tool schema
// uses it as an enum) and the Worker checks the id again before sending it on.
//
// The portfolio is built on the HTML5 UP "Dimension" template: each top-level
// section is an <article> that opens when the URL hash names it (#projects).
// A "card" id points at a project heading inside one of those articles; the
// widget opens the article first, then scrolls to the card.
//
// live: false keeps an entry out of the model's choices until its card is on
// the page (Crystal Ball's card is planned but not up yet).

/** @typedef {{ id: string, label: string, article: string, card?: string, live: boolean }} Section */

/** @type {Section[]} */
export const SECTIONS = [
  { id: 'about', label: 'About', article: 'about', live: true },
  { id: 'skills', label: 'Skills', article: 'skills', live: true },
  { id: 'projects', label: 'Projects', article: 'projects', live: true },
  { id: 'games', label: 'Games', article: 'games', live: true },
  { id: 'resume', label: 'Resume', article: 'resume', live: true },
  { id: 'contact', label: 'Contact', article: 'contact', live: true },
  { id: 'muv-magazine', label: 'MUV Magazine', article: 'projects', card: 'muv-magazine', live: true },
  { id: 'tft-helper', label: 'TFT Helper', article: 'projects', card: 'tft-helper', live: true },
  { id: 'epiceats', label: 'EpicEats', article: 'projects', card: 'epiceats', live: true },
  { id: 'levelup', label: 'levelUp', article: 'projects', card: 'levelup', live: true },
  { id: 'crystal-ball', label: 'Crystal Ball', article: 'projects', card: 'crystal-ball', live: false },
  { id: '9-door-dungeon', label: '9 Door Dungeon', article: 'games', card: '9-door-dungeon', live: true },
  { id: 'cuckooclimb', label: 'CuckooClimb', article: 'games', card: 'cuckooclimb', live: true },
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
