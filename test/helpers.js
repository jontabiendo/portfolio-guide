// A stand-in for the Anthropic SDK's messages.stream(): yields the given text
// as text_delta events, then resolves finalMessage() with the given content.
export function fakeClient({ text = 'Jonathan built MUV Magazine.', toolInput, stopReason = 'end_turn', error } = {}) {
  const calls = [];
  return {
    calls,
    messages: {
      stream(params) {
        calls.push(params);
        const content = [{ type: 'text', text }];
        if (toolInput) content.push({ type: 'tool_use', id: 'tu_1', name: 'guide_visitor', input: toolInput });
        return {
          async *[Symbol.asyncIterator]() {
            if (error) throw error;
            for (const piece of text.match(/.{1,8}/gs) ?? []) {
              yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } };
            }
          },
          async finalMessage() {
            return { content, stop_reason: toolInput ? 'tool_use' : stopReason, usage: { input_tokens: 900, output_tokens: 40 } };
          },
        };
      },
    },
  };
}

export const tinyKnowledge = {
  passages: [
    { id: 'page:muv:0', title: 'MUV Magazine', text: 'MUV Magazine is a fitness magazine site built with Flask and React.', url: 'https://muv-magazine-web.onrender.com', section: 'muv-magazine' },
    { id: 'page:levelup:0', title: 'levelUp', text: 'levelUp tracks tasks and projects for teams. Built with Python Flask and React Redux.', url: 'https://levelup-lknw.onrender.com', section: 'levelup' },
    { id: 'repo:crystall-ball:0', title: 'Crystal Ball (GitHub)', text: 'Crystal Ball predicts airfare price quantiles with LightGBM.', url: 'https://github.com/jontabiendo/crystall-ball', section: 'none' },
    { id: 'page:cuckooclimb:0', title: 'CuckooClimb', text: 'CuckooClimb is a climbing game on itch.io.', url: 'https://thezas.itch.io/cuckoo-climb', section: 'cuckooclimb' },
  ],
};

/** Reads a server-sent-events Response into [{ event, data }]. */
export async function readEvents(res) {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const event = block.match(/^event: (.*)$/m)?.[1];
      const data = JSON.parse(block.match(/^data: (.*)$/m)?.[1] ?? 'null');
      return { event, data };
    });
}
