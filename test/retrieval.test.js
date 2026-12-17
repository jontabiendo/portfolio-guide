import { describe, it, expect } from 'vitest';
import { tokenize, bm25Rank, cosine, retrieve } from '../src/worker/retrieval.js';
import { tinyKnowledge } from './helpers.js';

describe('retrieval', () => {
  it('tokenizes into lowercase words without stopwords', () => {
    const words = tokenize('What did Jonathan build with Flask?');
    expect(words).toContain('flask');
    expect(words).not.toContain('what');
  });

  it('ranks the passage that names the project first', () => {
    const ranked = bm25Rank(tinyKnowledge.passages, 'tell me about crystal ball');
    expect(ranked[0].passage.id).toBe('repo:crystall-ball:0');
  });

  it('returns nothing for a question with no matching words', () => {
    expect(bm25Rank(tinyKnowledge.passages, 'zebra')).toHaveLength(0);
  });

  it('computes cosine similarity', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it('uses keywords when the knowledge has no vectors', async () => {
    const out = await retrieve(tinyKnowledge, 'teams tasks', { embed: async () => [1, 0] });
    expect(out.method).toBe('keywords');
    expect(out.passages[0].id).toBe('page:levelup:0');
  });

  it('uses embeddings when vectors exist, and still merges exact keyword hits', async () => {
    const withVectors = {
      passages: tinyKnowledge.passages.map((p, i) => ({ ...p, vector: i === 3 ? [1, 0] : [0, 1] })),
    };
    const out = await retrieve(withVectors, 'crystal ball', { k: 2, embed: async () => [1, 0] });
    expect(out.method).toBe('embeddings');
    const ids = out.passages.map((p) => p.id);
    expect(ids[0]).toBe('repo:crystall-ball:0');
    expect(ids).toContain('page:cuckooclimb:0');
  });

  it('falls back to keywords when the embedding call fails', async () => {
    const withVectors = { passages: tinyKnowledge.passages.map((p) => ({ ...p, vector: [1, 0] })) };
    const out = await retrieve(withVectors, 'levelUp', {
      embed: async () => {
        throw new Error('down');
      },
    });
    expect(out.method).toBe('keywords');
  });
});
