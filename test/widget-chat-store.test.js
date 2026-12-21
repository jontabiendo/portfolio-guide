import { describe, it, expect } from 'vitest';
import { restoreChat, saveChat, historyFromEntries, MAX_SAVED_ENTRIES } from '../widget/guide-lib.js';

const answer = (text, extra = {}) => ({ role: 'assistant', text, guides: [], sources: [], ...extra });

describe('keeping the chat across pages', () => {
  it('round-trips a conversation, its open state and unsent text', () => {
    const entries = [
      { role: 'user', text: 'What is Crystal Ball?' },
      answer('A flight fare predictor.', {
        guides: [{ label: 'Crystal Ball', path: '/work/crystal-ball/', heading: null }],
        sources: [{ title: 'crystall-ball', url: 'https://github.com/jontabiendo/crystall-ball' }],
      }),
    ];
    const back = restoreChat(saveChat({ open: true, draft: 'And MUV?', entries }));
    expect(back).toEqual({ open: true, draft: 'And MUV?', entries: [{ ...entries[0] }, { ...entries[1], interrupted: false }] });
  });

  it('starts empty on missing, broken or old values', () => {
    const empty = { open: false, draft: '', entries: [] };
    expect(restoreChat(null)).toEqual(empty);
    expect(restoreChat('not json')).toEqual(empty);
    expect(restoreChat(JSON.stringify({ v: 0, entries: [] }))).toEqual(empty);
    expect(restoreChat(JSON.stringify({ v: 1, entries: 'nope' }))).toEqual(empty);
  });

  it('drops unsafe guide paths and non-https sources from a tampered value', () => {
    const raw = JSON.stringify({
      v: 1,
      entries: [
        { role: 'user', text: 'hi' },
        answer('hello', {
          guides: [{ label: 'Bad', path: 'javascript:alert(1)' }, { label: 'Far', path: '//evil.example/' }, { label: 'OK', path: '/work/' }],
          sources: [{ title: 'Bad', url: 'javascript:alert(1)' }, { title: 'Plain', url: 'http://example.com' }, { title: 'OK', url: 'https://github.com/' }],
        }),
      ],
    });
    const [, a] = restoreChat(raw).entries;
    expect(a.guides.map((g) => g.label)).toEqual(['OK']);
    expect(a.sources.map((s) => s.title)).toEqual(['OK']);
  });

  it('keeps only the newest entries, starting with a question', () => {
    const many = [];
    for (let i = 0; i < 15; i++) many.push({ role: 'user', text: `q${i}` }, answer(`a${i}`));
    const saved = JSON.parse(saveChat({ open: false, draft: '', entries: many }));
    expect(saved.entries).toHaveLength(MAX_SAVED_ENTRIES);
    // Cut so the first entry would be an answer: it is dropped.
    const raw = JSON.stringify({ v: 1, entries: many.slice(1, 6) });
    expect(restoreChat(raw).entries[0]).toEqual({ role: 'user', text: 'q1' });
  });

  it('sends only answered questions as history', () => {
    const entries = [
      { role: 'user', text: 'q1' },
      answer('a1'),
      { role: 'user', text: 'q2' },
      answer('', { interrupted: true }),
      { role: 'user', text: 'q3' },
      answer('partial', { interrupted: true }),
    ];
    expect(historyFromEntries(entries)).toEqual([
      { role: 'user', content: 'q1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'q3' },
      { role: 'assistant', content: 'partial' },
    ]);
  });
});
