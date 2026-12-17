// Checks on what a visitor's browser sends before anything reaches the model.

export const LIMITS = {
  maxMessages: 8, // the last few turns of the conversation
  maxMessageChars: 600, // per visitor message
  maxAssistantChars: 2000, // earlier answers echoed back by the widget
  maxBodyBytes: 20_000,
};

/**
 * @typedef {{ role: 'user' | 'assistant', content: string }} ChatMessage
 * @param {unknown} body
 * @returns {{ ok: true, messages: ChatMessage[] } | { ok: false, error: string }}
 */
export function validateChatBody(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Expected a JSON object.' };
  const raw = /** @type {any} */ (body).messages;
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'messages must be a non-empty array.' };

  /** @type {ChatMessage[]} */
  const messages = [];
  for (const m of raw.slice(-LIMITS.maxMessages)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') {
      return { ok: false, error: 'Each message needs a role (user or assistant) and text content.' };
    }
    const text = m.content.replace(/\u0000/g, '').trim();
    if (!text) return { ok: false, error: 'Messages cannot be empty.' };
    const max = m.role === 'user' ? LIMITS.maxMessageChars : LIMITS.maxAssistantChars;
    if (m.role === 'user' && text.length > max) {
      return { ok: false, error: `Please keep questions under ${max} characters.` };
    }
    messages.push({ role: m.role, content: text.slice(0, max) });
  }

  // The API needs the conversation to start with the visitor and alternate.
  while (messages.length && messages[0].role !== 'user') messages.shift();
  const merged = [];
  for (const m of messages) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else merged.push({ ...m });
  }
  if (!merged.length || merged[merged.length - 1].role !== 'user') {
    return { ok: false, error: 'The last message must be from the visitor.' };
  }
  return { ok: true, messages: merged };
}

/**
 * Origins allowed to call the Worker. ALLOWED_ORIGINS is a comma-separated
 * list from wrangler.toml.
 * @param {string | null} origin
 * @param {string | undefined} allowed
 */
export function originAllowed(origin, allowed) {
  if (!origin) return false;
  const list = (allowed ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(origin);
}
