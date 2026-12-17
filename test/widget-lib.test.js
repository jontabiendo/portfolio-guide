import { describe, it, expect } from 'vitest';
import { createSSEParser, isTrustedLink, splitLinks, ease, trimHistory } from '../widget/guide-lib.js';

describe('widget helpers', () => {
  it('parses server-sent events split across chunks', () => {
    const push = createSSEParser();
    expect(push('event: delta\ndata: {"te')).toEqual([]);
    expect(push('xt":"Hi"}\n\nevent: done\ndata: {}\n\n')).toEqual([
      { event: 'delta', data: { text: 'Hi' } },
      { event: 'done', data: {} },
    ]);
  });

  it('links only to Jonathan’s own sites', () => {
    expect(isTrustedLink('https://jontabiendo.github.io/9DoorDungeon-Play/')).toBe(true);
    expect(isTrustedLink('https://github.com/jontabiendo/crystall-ball')).toBe(true);
    expect(isTrustedLink('https://github.com/someone-else/repo')).toBe(false);
    expect(isTrustedLink('https://levelup-lknw.onrender.com')).toBe(true);
    expect(isTrustedLink('http://jontabiendo.github.io')).toBe(false);
    expect(isTrustedLink('https://evil.example')).toBe(false);
    expect(isTrustedLink('javascript:alert(1)')).toBe(false);
  });

  it('splits text into plain text and trusted links', () => {
    expect(splitLinks('Play it at https://thezas.itch.io/cuckoo-climb. Or https://evil.example')).toEqual([
      { text: 'Play it at ' },
      { text: 'https://thezas.itch.io/cuckoo-climb', href: 'https://thezas.itch.io/cuckoo-climb' },
      { text: '. Or https://evil.example' },
    ]);
  });

  it('eases toward the target', () => {
    expect(ease({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.5)).toEqual({ x: 50, y: 25 });
  });

  it('trims history so it starts with the visitor', () => {
    const h = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) }));
    expect(trimHistory(h, 8)).toHaveLength(8);
    const odd = trimHistory(h, 7); // would start with an answer, so that one is dropped
    expect(odd[0].role).toBe('user');
    expect(odd).toHaveLength(6);
  });
});
