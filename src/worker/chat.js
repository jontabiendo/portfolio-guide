// Runs one chat turn: retrieve passages, call Claude, stream the answer back
// as server-sent events, then send the checked guide target.

import { retrieve } from './retrieval.js';
import { MODEL, MAX_TOKENS, systemPrompt, guideTool, buildMessages } from './prompt.js';
import { checkSectionId } from '../shared/sections.js';

/**
 * @typedef {(event: string, data: unknown) => void} Send
 * @param {{
 *   client: { messages: { stream: (params: any) => AsyncIterable<any> & { finalMessage(): Promise<any> } } },
 *   knowledge: { passages: any[] },
 *   messages: { role: 'user' | 'assistant', content: string }[],
 *   embed?: (text: string) => Promise<number[] | null>,
 *   send: Send,
 *   log?: (entry: Record<string, unknown>) => void,
 * }} opts
 */
export async function runChat({ client, knowledge, messages, embed, send, log = () => {} }) {
  const question = messages[messages.length - 1].content;
  // Include the previous visitor question so follow-ups ("what stack did it use?")
  // still find the right project.
  const prevUser = [...messages].slice(0, -1).reverse().find((m) => m.role === 'user');
  const query = prevUser ? `${question}\n${prevUser.content}` : question;
  const { passages, method } = await retrieve(knowledge, query, { k: 4, embed });

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    // A chat answer from given passages needs little reasoning; low effort keeps
    // replies quick and cheap. Haiku 5.5 thinks adaptively by default.
    output_config: { effort: 'low' },
    system: systemPrompt(),
    tools: [guideTool()],
    tool_choice: { type: 'auto' },
    messages: buildMessages(messages, passages),
  });

  let wroteText = false;
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
      wroteText = true;
      send('delta', { text: event.delta.text });
    }
  }
  const final = await stream.finalMessage();

  if (final.stop_reason === 'refusal') {
    send('delta', { text: "Sorry, I can't help with that one. Ask me about Jonathan's projects instead." });
    send('done', {});
    return;
  }
  if (!wroteText) {
    send('delta', { text: "I don't have an answer for that. Try asking about one of Jonathan's projects." });
  }

  let guide = null;
  if (final.stop_reason !== 'max_tokens') {
    const call = (final.content ?? []).find((b) => b.type === 'tool_use' && b.name === 'guide_visitor');
    const section = checkSectionId(call?.input?.section_id);
    if (section) guide = { id: section.id, label: section.label, article: section.article, card: section.card ?? null };
  }
  if (guide) send('guide', guide);

  const sources = dedupeSources(passages);
  if (sources.length) send('sources', sources);
  send('done', {});

  log({
    event: 'chat',
    retrieval: method,
    passages: passages.length,
    guide: guide?.id ?? 'none',
    input_tokens: final.usage?.input_tokens,
    output_tokens: final.usage?.output_tokens,
    stop_reason: final.stop_reason,
  });
}

/** @param {{ title: string, url?: string }[]} passages */
function dedupeSources(passages) {
  const seen = new Set();
  const out = [];
  for (const p of passages) {
    if (!p.url || seen.has(p.url)) continue;
    seen.add(p.url);
    out.push({ title: p.title.split(' — ')[0], url: p.url });
  }
  return out.slice(0, 3);
}
