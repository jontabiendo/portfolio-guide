// A per-visitor daily message limit plus a site-wide daily cap.
//
// Visitors are counted by a salted hash of their IP address, so no raw IP is
// ever stored. Counts live in Workers KV, keyed by UTC day, and expire after
// two days. KV is eventually consistent, so a visitor sending many requests at
// once can slip a little past the limit; the Claude Console spend limit is the
// hard stop behind this.

const DAY_SECONDS = 86400;

/** @param {string} text */
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** @param {Date} now */
function dayKey(now) {
  return now.toISOString().slice(0, 10);
}

/**
 * Minimal KV shape used here, so tests can pass a Map-backed fake.
 * @typedef {{ get(key: string): Promise<string | null>, put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> }} KVLike
 */

/** In-memory store for local dev and tests (one Worker isolate only). */
export function memoryKV() {
  const m = new Map();
  return {
    async get(key) {
      return m.has(key) ? m.get(key) : null;
    },
    async put(key, value) {
      m.set(key, value);
    },
  };
}

/**
 * @param {{ kv: KVLike, ip: string, salt: string, perVisitor: number, sitewide: number, now?: Date }} opts
 * @returns {Promise<{ ok: true } | { ok: false, reason: 'visitor' | 'sitewide' }>}
 */
export async function checkAndCount({ kv, ip, salt, perVisitor, sitewide, now = new Date() }) {
  const day = dayKey(now);
  const visitor = await sha256Hex(`${salt}:${ip}`);
  const vKey = `rl:${day}:${visitor.slice(0, 32)}`;
  const sKey = `rl:${day}:site`;
  const [v, s] = await Promise.all([kv.get(vKey), kv.get(sKey)]);
  const vCount = Number(v ?? 0);
  const sCount = Number(s ?? 0);
  if (sCount >= sitewide) return { ok: false, reason: 'sitewide' };
  if (vCount >= perVisitor) return { ok: false, reason: 'visitor' };
  const ttl = { expirationTtl: 2 * DAY_SECONDS };
  await Promise.all([kv.put(vKey, String(vCount + 1), ttl), kv.put(sKey, String(sCount + 1), ttl)]);
  return { ok: true };
}
