import { describe, it, expect } from 'vitest';
import { runChat } from '../src/worker/chat.js';
import { fakeClient, tinyKnowledge } from './helpers.js';

async function run(opts, messages = [{ role: 'user', content: 'Tell me about MUV Magazine' }]) {
  const events = [];
  const logs = [];
  const client = fakeClient(opts);
  await runChat({ client, knowledge: tinyKnowledge, messages, send: (event, data) => events.push({ event, data }), log: (e) => logs.push(e) });
  return { events, logs, client };
}

describe('runChat', () => {
  it('streams the answer, then the guide target, sources and done', async () => {
    const { events } = await run({ toolInput: { section_id: 'muv-magazine' } });
    const text = events.filter((e) => e.event === 'delta').map((e) => e.data.text).join('');
    expect(text).toBe('Jonathan built MUV Magazine.');
    const guide = events.find((e) => e.event === 'guide');
    expect(guide.data).toEqual({ id: 'muv-magazine', label: 'MUV Magazine', path: '/work/muv-magazine/', heading: null });
    expect(events.find((e) => e.event === 'sources').data[0].url).toBe('https://muv-magazine-web.onrender.com');
    expect(events.at(-1).event).toBe('done');
  });

  it('sends the request with the expected model settings', async () => {
    const { client } = await run({});
    const params = client.calls[0];
    expect(params.model).toBe('claude-haiku-5-5');
    expect(params.max_tokens).toBe(1024);
    expect(params.output_config).toEqual({ effort: 'low' });
    expect(params.tool_choice).toEqual({ type: 'auto' });
    expect(params.tools[0].name).toBe('guide_visitor');
    expect(params).not.toHaveProperty('temperature');
  });

  it('drops a guide id that is not on the list', async () => {
    const { events } = await run({ toolInput: { section_id: 'https://evil.example' } });
    expect(events.find((e) => e.event === 'guide')).toBeUndefined();
  });

  it('sends no guide for "none" or an id that is no longer on the site', async () => {
    for (const id of ['none', 'skills', 'games']) {
      const { events } = await run({ toolInput: { section_id: id } });
      expect(events.find((e) => e.event === 'guide')).toBeUndefined();
    }
  });

  it('answers with a short apology when Claude declines', async () => {
    const { events } = await run({ text: '', stopReason: 'refusal' });
    expect(events.find((e) => e.event === 'delta').data.text).toMatch(/can't help/);
  });

  it('uses the previous question to find passages for a follow-up', async () => {
    const { client } = await run({}, [
      { role: 'user', content: 'What is levelUp?' },
      { role: 'assistant', content: 'A task tracker.' },
      { role: 'user', content: 'What stack did it use?' },
    ]);
    expect(client.calls[0].messages.at(-1).content).toContain('levelUp tracks tasks');
  });

  it('logs token use and how passages were found', async () => {
    const { logs } = await run({});
    expect(logs[0]).toMatchObject({ event: 'chat', retrieval: 'keywords', input_tokens: 900, output_tokens: 40 });
  });
});
