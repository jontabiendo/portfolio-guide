import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { checkKnowledge } from '../scripts/check-knowledge.mjs';
import { chunk, cleanMarkdown, parseFrontMatter } from '../scripts/build-knowledge.mjs';

describe('knowledge build', () => {
  it('parses front matter', () => {
    const { meta, body } = parseFrontMatter('---\ntitle: X\nsection: levelup\n---\nHello');
    expect(meta).toEqual({ title: 'X', section: 'levelup' });
    expect(body).toBe('Hello');
  });

  it('strips badges, images, HTML and link syntax', () => {
    const out = cleanMarkdown('# Title\n![badge](https://x/y.svg) <b>bold</b> [site](https://a.dev)');
    expect(out).toBe('Title\n bold site');
  });

  it('chunks long text into passages under the limit', () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${'word '.repeat(20)}`).join('\n\n');
    const pieces = chunk(text, 300);
    expect(pieces.length).toBeGreaterThan(5);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(300);
  });
});

describe('knowledge check', () => {
  const ok = { id: 'a', title: 'A', text: 'fine', url: 'https://a.dev', section: 'none' };
  it('passes clean passages', () => {
    expect(checkKnowledge({ passages: [ok] })).toEqual([]);
  });
  it('catches emails, phone numbers, unknown sections and degree claims', () => {
    const problems = checkKnowledge({
      passages: [
        { ...ok, id: 'b', text: 'mail me at someone@example.com' },
        { ...ok, id: 'c', text: 'call 555-123-4567' },
        { ...ok, id: 'd', section: 'nowhere' },
        { ...ok, id: 'e', text: 'He graduated from Trinity College.' },
      ],
    });
    expect(problems).toHaveLength(4);
  });
  it('approves the committed knowledge.json', async () => {
    const knowledge = JSON.parse(await readFile(new URL('../src/generated/knowledge.json', import.meta.url), 'utf8'));
    expect(checkKnowledge(knowledge)).toEqual([]);
  });
});
