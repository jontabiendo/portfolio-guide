// Retrieval over the passages in src/generated/knowledge.json.
//
// Two ways to rank passages:
// - embeddings: when the knowledge file was built with vectors and the Worker
//   has its Workers AI binding, the question is embedded with the same model
//   (bge-small-en-v1.5) and passages are ranked by cosine similarity.
// - keywords (BM25): always available, needs no network, and is what the unit
//   tests and local runs use. It is also the fallback if Workers AI fails.

const STOPWORDS = new Set(
  ('a an and are as at be but by can did do does for from has have he his how i if in is it its ' +
    'jonathan me my of on or so tell that the their them there these they this to use used was ' +
    'what when where which who why will with you your about any some').split(' '),
);

/** @param {string} text */
export function tokenize(text) {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*/g) ?? [])
    .map((t) => t.replace(/[.-]+$/, ''))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/**
 * @typedef {{ id: string, title: string, text: string, url?: string, section?: string, vector?: number[] }} Passage
 */

/**
 * BM25 ranking. Small enough to build on every request for a few hundred passages.
 * @param {Passage[]} passages
 * @param {string} query
 * @param {{ k1?: number, b?: number }} [opts]
 * @returns {{ passage: Passage, score: number }[]}
 */
export function bm25Rank(passages, query, { k1 = 1.2, b = 0.75 } = {}) {
  const qTerms = [...new Set(tokenize(query))];
  if (qTerms.length === 0 || passages.length === 0) return [];
  const docs = passages.map((p) => tokenize(`${p.title} ${p.title} ${p.text}`));
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const N = docs.length;
  return passages
    .map((passage, i) => {
      const d = docs[i];
      const tf = new Map();
      for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
      let score = 0;
      for (const t of qTerms) {
        const f = tf.get(t);
        if (!f) continue;
        const n = df.get(t) ?? 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen)));
      }
      return { passage, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b2) => b2.score - a.score);
}

/** @param {number[]} a @param {number[]} b */
export function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * @param {Passage[]} passages
 * @param {number[]} queryVector
 */
export function vectorRank(passages, queryVector) {
  return passages
    .filter((p) => Array.isArray(p.vector))
    .map((passage) => ({ passage, score: cosine(/** @type {number[]} */ (passage.vector), queryVector) }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Picks the passages to send to the model.
 * @param {{ passages: Passage[], embeddingModel?: string }} knowledge
 * @param {string} query
 * @param {{ k?: number, embed?: (text: string) => Promise<number[] | null> }} [opts]
 * @returns {Promise<{ passages: Passage[], method: 'embeddings' | 'keywords' | 'none' }>}
 */
export async function retrieve(knowledge, query, { k = 4, embed } = {}) {
  const passages = knowledge.passages ?? [];
  const hasVectors = passages.some((p) => Array.isArray(p.vector));
  if (hasVectors && embed) {
    try {
      const qv = await embed(query);
      if (qv && qv.length) {
        const ranked = vectorRank(passages, qv);
        // Keyword hits on exact names (for example "Crystal Ball") are merged in
        // so a project named outright is never missed by the vector search.
        const kw = bm25Rank(passages, query).slice(0, 2).map((r) => r.passage);
        const picked = dedupe([...kw, ...ranked.slice(0, k).map((r) => r.passage)]).slice(0, k + 1);
        return { passages: picked, method: 'embeddings' };
      }
    } catch {
      // fall through to keywords
    }
  }
  const ranked = bm25Rank(passages, query).slice(0, k).map((r) => r.passage);
  return { passages: ranked, method: ranked.length ? 'keywords' : 'none' };
}

/** @param {Passage[]} list */
function dedupe(list) {
  const seen = new Set();
  return list.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}
