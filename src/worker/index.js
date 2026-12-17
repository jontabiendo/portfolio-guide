// Cloudflare Worker: holds the Anthropic API key and answers the portfolio
// chat. The browser never sees the key.
//
// Routes
//   GET  /status  -> { enabled }            the widget hides itself when false
//   POST /chat    -> text/event-stream      events: delta, guide, sources, done, error
//
// Settings (wrangler.toml [vars] and secrets)
//   ANTHROPIC_API_KEY   secret
//   RATE_LIMIT_SALT     secret, any random string
//   CHAT_ENABLED        "true" or "false": your off switch for every visitor
//   ALLOWED_ORIGINS     comma-separated origins allowed to call the Worker
//   PER_VISITOR_DAILY   messages per visitor per day (default 20)
//   SITEWIDE_DAILY      messages for the whole site per day (default 400)

import Anthropic, { APIError, AuthenticationError, RateLimitError } from '@anthropic-ai/sdk';
import knowledge from '../generated/knowledge.json';
import { runChat } from './chat.js';
import { validateChatBody, originAllowed, LIMITS } from './validate.js';
import { checkAndCount, memoryKV } from './ratelimit.js';

const EMBEDDING_MODEL = '@cf/baai/bge-small-en-v1.5';
const fallbackKV = memoryKV();

export default {
  /** @param {Request} request @param {any} env @param {any} ctx */
  async fetch(request, env, ctx) {
    return handle(request, env, ctx, {});
  },
};

/**
 * Exported for tests: deps can replace the Anthropic client and knowledge.
 * @param {Request} request
 * @param {any} env
 * @param {any} ctx
 * @param {{ client?: any, knowledge?: any }} deps
 */
export async function handle(request, env, ctx, deps) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const cors = corsHeaders(origin, env.ALLOWED_ORIGINS);
  const enabled = env.CHAT_ENABLED === 'true';

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: cors ? 204 : 403, headers: cors ?? {} });
  }

  if (url.pathname === '/status' && request.method === 'GET') {
    return json({ enabled }, 200, cors);
  }

  if (url.pathname !== '/chat') return json({ error: 'Not found' }, 404, cors);
  if (request.method !== 'POST') return json({ error: 'Use POST' }, 405, cors);
  if (!cors) return json({ error: 'This origin is not allowed.' }, 403, null);
  if (!enabled) return json({ error: 'The chat is turned off right now.' }, 503, cors);

  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > LIMITS.maxBodyBytes) return json({ error: 'Message too long.' }, 413, cors);

  let body;
  try {
    const text = await request.text();
    if (text.length > LIMITS.maxBodyBytes) return json({ error: 'Message too long.' }, 413, cors);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Expected JSON.' }, 400, cors);
  }
  const checked = validateChatBody(body);
  if (!checked.ok) return json({ error: checked.error }, 400, cors);

  const limit = await checkAndCount({
    kv: env.RATE_LIMITS ?? fallbackKV,
    ip: request.headers.get('CF-Connecting-IP') ?? 'local',
    salt: env.RATE_LIMIT_SALT ?? 'dev-salt',
    perVisitor: Number(env.PER_VISITOR_DAILY ?? 20),
    sitewide: Number(env.SITEWIDE_DAILY ?? 400),
  });
  if (!limit.ok) {
    const msg =
      limit.reason === 'visitor'
        ? "You've reached today's message limit. Thanks for chatting! The Contact section has other ways to reach Jonathan."
        : 'The chat is resting for today. The Contact section has other ways to reach Jonathan.';
    return json({ error: msg }, 429, cors);
  }

  const client = deps.client ?? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 30_000 });
  const embed = env.AI
    ? async (/** @type {string} */ text) => {
        const out = await env.AI.run(EMBEDDING_MODEL, { text: [text] });
        return out?.data?.[0] ?? null;
      }
    : undefined;

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  /** @param {string} event @param {unknown} data */
  const send = (event, data) => {
    writer.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => {});
  };

  const work = (async () => {
    try {
      await runChat({
        client,
        knowledge: deps.knowledge ?? knowledge,
        messages: checked.messages,
        embed,
        send,
        log: (entry) => console.log(JSON.stringify(entry)),
      });
    } catch (err) {
      console.log(JSON.stringify({ event: 'chat_error', type: errorType(err), status: err?.status }));
      send('error', { message: friendlyError(err) });
    } finally {
      writer.close().catch(() => {});
    }
  })();
  ctx?.waitUntil?.(work);

  return new Response(readable, {
    status: 200,
    headers: {
      ...cors,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** @param {unknown} err */
function errorType(err) {
  if (err instanceof RateLimitError) return 'rate_limit';
  if (err instanceof AuthenticationError) return 'auth';
  if (err instanceof APIError) return 'api';
  return 'other';
}

/** @param {unknown} err */
function friendlyError(err) {
  if (err instanceof RateLimitError) return 'The guide is busy right now. Please try again in a minute.';
  // A spent monthly limit in the Claude Console also lands here.
  if (err instanceof APIError) return "The guide can't answer right now. Please try again later.";
  return 'Something went wrong. Please try again.';
}

/** @param {string | null} origin @param {string | undefined} allowed */
function corsHeaders(origin, allowed) {
  if (!originAllowed(origin, allowed)) return null;
  return {
    'Access-Control-Allow-Origin': /** @type {string} */ (origin),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** @param {unknown} data @param {number} status @param {Record<string, string> | null} cors */
function json(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...(cors ?? {}), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
