import { describe, it, expect } from 'vitest';
import { handle } from '../src/worker/index.js';
import { memoryKV } from '../src/worker/ratelimit.js';
import { fakeClient, tinyKnowledge, readEvents } from './helpers.js';

const ORIGIN = 'https://jontabiendo.github.io';
const env = (over = {}) => ({
  CHAT_ENABLED: 'true',
  ALLOWED_ORIGINS: `${ORIGIN},http://localhost:4173`,
  PER_VISITOR_DAILY: '20',
  SITEWIDE_DAILY: '400',
  RATE_LIMIT_SALT: 'test',
  RATE_LIMITS: memoryKV(),
  ...over,
});
const post = (body, headers = {}) =>
  new Request('https://guide.example/chat', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.7', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const question = { messages: [{ role: 'user', content: 'What is MUV Magazine?' }] };

describe('worker', () => {
  it('reports whether the chat is on', async () => {
    const on = await handle(new Request('https://guide.example/status', { headers: { Origin: ORIGIN } }), env(), null, {});
    expect(await on.json()).toEqual({ enabled: true });
    const off = await handle(new Request('https://guide.example/status'), env({ CHAT_ENABLED: 'false' }), null, {});
    expect(await off.json()).toEqual({ enabled: false });
  });

  it('streams an answer for an allowed origin', async () => {
    const client = fakeClient({ toolInput: { section_id: 'muv-magazine' } });
    const res = await handle(post(question), env(), null, { client, knowledge: tinyKnowledge });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toMatch(/text\/event-stream/);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const events = await readEvents(res);
    expect(events.map((e) => e.event)).toEqual(expect.arrayContaining(['delta', 'guide', 'sources', 'done']));
  });

  it('refuses other websites', async () => {
    const res = await handle(post(question, { Origin: 'https://evil.example' }), env(), null, { client: fakeClient() });
    expect(res.status).toBe(403);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('answers the CORS preflight only for allowed origins', async () => {
    const pre = (origin) => new Request('https://guide.example/chat', { method: 'OPTIONS', headers: { Origin: origin } });
    expect((await handle(pre(ORIGIN), env(), null, {})).status).toBe(204);
    expect((await handle(pre('https://evil.example'), env(), null, {})).status).toBe(403);
  });

  it('turns the chat off for everyone with CHAT_ENABLED=false', async () => {
    const client = fakeClient();
    const res = await handle(post(question), env({ CHAT_ENABLED: 'false' }), null, { client });
    expect(res.status).toBe(503);
    expect(client.calls).toHaveLength(0);
  });

  it('rejects bad or oversized requests before calling Claude', async () => {
    const client = fakeClient();
    expect((await handle(post('not json'), env(), null, { client })).status).toBe(400);
    expect((await handle(post({ messages: [] }), env(), null, { client })).status).toBe(400);
    expect((await handle(post('x'.repeat(30000)), env(), null, { client })).status).toBe(413);
    expect(client.calls).toHaveLength(0);
  });

  it('stops a visitor at the daily limit', async () => {
    const e = env({ PER_VISITOR_DAILY: '1' });
    const deps = { client: fakeClient(), knowledge: tinyKnowledge };
    expect((await handle(post(question), e, null, deps)).status).toBe(200);
    const second = await handle(post(question), e, null, deps);
    expect(second.status).toBe(429);
    expect((await second.json()).error).toMatch(/limit/);
  });

  it('turns an API failure into a friendly error event', async () => {
    const client = fakeClient({ error: new Error('boom') });
    const res = await handle(post(question), env(), null, { client, knowledge: tinyKnowledge });
    const events = await readEvents(res);
    expect(events.find((e) => e.event === 'error').data.message).toMatch(/went wrong/);
  });

  it('returns 404 for other paths', async () => {
    const res = await handle(new Request('https://guide.example/secret', { headers: { Origin: ORIGIN } }), env(), null, {});
    expect(res.status).toBe(404);
  });
});
