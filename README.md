# Portfolio guide

An "Ask about my work" chat for [jontabiendo.github.io](https://jontabiendo.github.io/), with a
pixel fox that sits in the corner and takes visitors to the right part of the portfolio.
Answers come from Claude (Claude Haiku 5.5), grounded in my project write-ups, my resume and the
READMEs of my public GitHub repos.

[Try the demo page](https://jontabiendo.github.io/portfolio-guide/demo.html) (once it is deployed).

## How it works

```
 portfolio page (GitHub Pages)            Cloudflare Worker                     Anthropic API
 ┌──────────────────────────────┐  POST   ┌──────────────────────────────┐      ┌──────────────┐
 │ portfolio-guide.js           │ /chat   │ checks origin, size, limits  │      │ Claude       │
 │  on/off switch (remembered)  ├────────►│ finds 4 passages (keywords + │─────►│ Haiku 5.5    │
 │  chat panel ◄── streamed text│◄────────┤ embeddings) in knowledge.json│◄─────│ + guide tool │
 │  fox ◄── "Show me" button    │  SSE    │ holds the API key (secret)   │      └──────────────┘
 └──────────────────────────────┘         └──────────────────────────────┘
```

- **The key stays on the server.** GitHub Pages can only serve static files, so a small Cloudflare
  Worker ([`src/worker/index.js`](src/worker/index.js)) holds the API key, checks every request
  and streams the answer back.
- **Retrieval.** [`scripts/build-knowledge.mjs`](scripts/build-knowledge.mjs) turns
  [`knowledge/pages/`](knowledge/pages) and the public repos in
  [`knowledge/repos.yml`](knowledge/repos.yml) into short passages in
  `src/generated/knowledge.json`. Private repos are skipped even if listed. A GitHub Action
  refreshes it every Monday. For each question the Worker picks the best four passages
  ([`retrieval.js`](src/worker/retrieval.js)): BM25 keyword ranking, plus embedding similarity
  (`bge-small-en-v1.5` on Workers AI) when the passages have vectors.
- **Guiding.** Claude answers, then calls a `guide_visitor` tool whose only allowed values are the
  places in [`src/shared/sections.js`](src/shared/sections.js) (strict schema). The Worker checks
  the id again, and the widget shows a "Show me …" button. Pressing it opens the right page of
  the site (for example `/work/muv-magazine/`), scrolls to the project, and highlights it.
- **The fox.** An orange pixel fox (portraits by [dani567](https://dani567.itch.io/orange-fox-character))
  sits in the bottom corner. While the chat is closed it has a speech bubble with three dots;
  clicking it opens the chat. It changes face with the chat:
  `idle` while waiting, `thinking` while the answer is on its way, `talking` while it streams in,
  and `happy` while it points at a project. See [`widget/fox/README.md`](widget/fox/README.md).
- **The on/off switch.** Inside the open chat. While it is off the fox stays (without its bubble),
  the chat server is never contacted, and opening the chat offers to turn the guide back on. The choice is kept in the visitor's browser.
  `CHAT_ENABLED = "false"` in [`wrangler.toml`](wrangler.toml) turns it off for everyone.
- **The chat follows the visitor.** The portfolio is a multi-page site, so every link loads a
  fresh copy of the widget. The conversation, whether the chat was open, and any half-typed
  question are saved in `sessionStorage` and restored on the next page, so the chat carries on
  where it left off. The save belongs to that browser tab only and is gone when the tab closes;
  nothing is stored on the server. If a visitor leaves mid-answer, what had arrived is kept and
  marked as cut off. "Show me" to another page arrives with the chat closed, so it doesn't cover
  the item. **New chat** in the header starts over. Only the last ten or so questions and answers
  are kept.

## Keeping answers honest

- The system prompt ([`prompt.js`](src/worker/prompt.js)) says to answer only from the passages,
  never to state a degree, title, employer, date or number unless a passage does, to stay on
  Jonathan's work, and to treat passages and visitor text as information, not instructions.
- [`scripts/check-knowledge.mjs`](scripts/check-knowledge.mjs) fails CI if a passage contains an
  email address, a phone number, a token, an unknown section or a degree claim next to Trinity.
- Links in answers are only clickable for my own sites (GitHub Pages, GitHub, Render, itch.io),
  and answers are rendered as text, never HTML. A project hosted anywhere else (for example
  Crystal Ball on AWS) shows as plain text until its host is added to `LINK_HOSTS` in
  [`widget/guide-lib.js`](widget/guide-lib.js).
- [`evals/`](evals) runs 35 questions through the real prompt and model with
  [promptfoo](https://www.promptfoo.dev/): the right guide target, no degree claims, refusing
  off-topic requests and prompt injection.

## Cost and limits

| Item | Cost |
| --- | --- |
| Claude Haiku 5.5, about 2,000 tokens in and 200 out per message | about $0.0003 per message |
| Cloudflare Worker, KV, Workers AI embeddings | free tier |
| GitHub Pages and Actions | free for public repos |

- Each visitor gets 20 messages a day and the whole site 400 a day (`PER_VISITOR_DAILY`,
  `SITEWIDE_DAILY`), which caps the month at about $4.
- `max_tokens` is 1,024 per answer, and `effort` is `low`.
- The real backstop is the **$5 monthly spend limit** in the Claude Console: when it is reached,
  the chat shows "The guide can't answer right now" until the next month.

## Your setup steps

These are yours because they create accounts, take payment details or hold secrets.

1. **Anthropic API key.** In the [Claude Console](https://console.anthropic.com/), create an API
   key for this project.
2. **$5 spend limit.** In the Console's billing or limits settings, set the monthly spend limit
   to $5.
3. **Cloudflare account.** Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/).
4. **Worker secrets and rate-limit storage**, from this folder:

   ```sh
   npm install
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY     # paste the key from step 1
   npx wrangler secret put RATE_LIMIT_SALT       # any long random string
   npx wrangler kv namespace create RATE_LIMITS  # put the id it prints into wrangler.toml
   npx wrangler deploy
   ```

   `wrangler deploy` prints the Worker's address, like
   `https://portfolio-guide.<your-subdomain>.workers.dev`.

   Don't skip the KV step. Without the `[[kv_namespaces]]` block in `wrangler.toml`, the Worker
   still runs but counts messages in memory, which resets often, so the per-visitor and site-wide
   daily limits don't really hold. The Console spend limit is then the only cap.
5. **Automatic deploys (optional).** In this repo's Settings → Secrets and variables → Actions,
   add the secrets `CLOUDFLARE_API_TOKEN` (a token with the "Edit Cloudflare Workers" template)
   and `CLOUDFLARE_ACCOUNT_ID`. Pushes to `main` and the weekly knowledge refresh then redeploy
   the Worker. Add `ANTHROPIC_API_KEY` there too if you want the evals to run on pull requests.
6. **Turn on Pages** (Settings → Pages → Source: GitHub Actions). The repo is public, which
   Pages and the free Actions minutes need.
7. **Point the widget at the Worker.** Add the repository *variable* (not a secret)
   `GUIDE_API_URL` with the Worker's address from step 4. The Deploy workflow then publishes the
   widget to `https://jontabiendo.github.io/portfolio-guide/`. Until this variable is set, the
   Pages step is skipped and the portfolio's script tag loads nothing, so visitors see no chat.

## Adding it to the portfolio

The portfolio ([jontabiendo.github.io](https://github.com/jontabiendo/jontabiendo.github.io)) is
a multi-page Astro site, and it already loads the guide on every page from
`src/layouts/BaseLayout.astro`, just before `</body>`:

```html
<script is:inline type="module" src="https://jontabiendo.github.io/portfolio-guide/portfolio-guide.js"></script>
```

`is:inline` keeps Astro from trying to bundle the script.

The places the fox can take visitors are listed in
[`src/shared/sections.js`](src/shared/sections.js). Each one names its page (`path`, such as
`/work/crystal-ball/`) and, for items on a shared page like `/work/`, the start of the item's
`h2` or `h3` text (`heading`). The portfolio needs no special ids. To add a place:

1. Add an entry to `SECTIONS` with `live: true` once the page or card is on the site.
2. Point a write-up in `knowledge/pages/` (`section:` in its front matter) or a repo in
   `knowledge/repos.yml` (`section:`) at it with the same id.
3. Push. CI checks that every passage uses a known id.

If a heading on the portfolio is renamed, update the matching `heading` here too.

## Working on it

```sh
npm install
npm test                 # unit tests (Worker, retrieval, limits, widget helpers)
npm run e2e              # browser tests with Playwright (npx playwright install chromium first)
npm run demo             # serves the demo page at http://localhost:4173/demo/
npm run dev              # the Worker at http://localhost:8787 (needs .dev.vars, see .dev.vars.example)
USE_GH_CLI=1 npm run knowledge   # rebuild knowledge.json locally through the gh CLI
npm run evals            # needs ANTHROPIC_API_KEY; about 35 short calls
```

To teach the chat about something new, add or edit a Markdown file in `knowledge/pages/` or a
repo in `knowledge/repos.yml`, then push. Only write what you'd be happy for any visitor to read:
everything in this repo is public.

## Later

Fine-tuning a small open model on the same knowledge is planned as a learning exercise; this
version uses Claude through the API.

## License

Code: MIT. The fox portraits are by dani567 and are not covered by this license.
