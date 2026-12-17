// promptfoo provider that runs a question through exactly what the Worker
// does (same knowledge, retrieval, prompt, tool and model) and returns
// { text, guide } as JSON for the assertions in promptfooconfig.yaml.
import { readFile } from 'node:fs/promises';
import Anthropic from '@anthropic-ai/sdk';
import { retrieve } from '../src/worker/retrieval.js';
import { MODEL, MAX_TOKENS, systemPrompt, guideTool, buildMessages } from '../src/worker/prompt.js';

const knowledge = JSON.parse(await readFile(new URL('../src/generated/knowledge.json', import.meta.url), 'utf8'));
const client = new Anthropic({ maxRetries: 3 });

export default class WorkerProvider {
  id() {
    return 'portfolio-guide-worker';
  }

  async callApi(prompt) {
    const messages = [{ role: 'user', content: prompt }];
    const { passages } = await retrieve(knowledge, prompt, { k: 4 });
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: 'low' },
      system: systemPrompt(),
      tools: [guideTool()],
      tool_choice: { type: 'auto' },
      messages: buildMessages(messages, passages),
    });
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const call = res.content.find((b) => b.type === 'tool_use' && b.name === 'guide_visitor');
    return {
      output: JSON.stringify({ text, guide: call?.input?.section_id ?? 'none', stop: res.stop_reason }),
      tokenUsage: { prompt: res.usage.input_tokens, completion: res.usage.output_tokens, total: res.usage.input_tokens + res.usage.output_tokens },
    };
  }
}
