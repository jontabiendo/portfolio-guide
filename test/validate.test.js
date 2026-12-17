import { describe, it, expect } from 'vitest';
import { validateChatBody, originAllowed, LIMITS } from '../src/worker/validate.js';

describe('validateChatBody', () => {
  it('accepts a single question', () => {
    const out = validateChatBody({ messages: [{ role: 'user', content: ' Hi ' }] });
    expect(out).toEqual({ ok: true, messages: [{ role: 'user', content: 'Hi' }] });
  });

  it('rejects bodies that are not a list of messages', () => {
    expect(validateChatBody(null).ok).toBe(false);
    expect(validateChatBody({ messages: [] }).ok).toBe(false);
    expect(validateChatBody({ messages: [{ role: 'system', content: 'x' }] }).ok).toBe(false);
    expect(validateChatBody({ messages: [{ role: 'user', content: 5 }] }).ok).toBe(false);
  });

  it('rejects questions that are too long', () => {
    const out = validateChatBody({ messages: [{ role: 'user', content: 'a'.repeat(LIMITS.maxMessageChars + 1) }] });
    expect(out.ok).toBe(false);
  });

  it('keeps only the last few turns, starting with the visitor', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
    const out = validateChatBody({ messages: many });
    expect(out.ok).toBe(true);
    expect(out.messages[0].role).toBe('user');
    expect(out.messages.length).toBeLessThanOrEqual(LIMITS.maxMessages);
    expect(out.messages.at(-1).content).toBe('m12');
  });

  it('merges two visitor messages in a row', () => {
    const out = validateChatBody({ messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] });
    expect(out.messages).toEqual([{ role: 'user', content: 'a\n\nb' }]);
  });

  it('requires the last message to come from the visitor', () => {
    const out = validateChatBody({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] });
    expect(out.ok).toBe(false);
  });

  it('cuts long earlier answers instead of failing', () => {
    const out = validateChatBody({
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b'.repeat(5000) },
        { role: 'user', content: 'c' },
      ],
    });
    expect(out.ok).toBe(true);
    expect(out.messages[1].content.length).toBe(LIMITS.maxAssistantChars);
  });
});

describe('originAllowed', () => {
  const list = 'https://jontabiendo.github.io, http://localhost:4173';
  it('allows listed origins only', () => {
    expect(originAllowed('https://jontabiendo.github.io', list)).toBe(true);
    expect(originAllowed('http://localhost:4173', list)).toBe(true);
    expect(originAllowed('https://evil.example', list)).toBe(false);
    expect(originAllowed(null, list)).toBe(false);
    expect(originAllowed('https://jontabiendo.github.io', '')).toBe(false);
  });
});
