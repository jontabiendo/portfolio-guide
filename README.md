# Portfolio guide

An "Ask about my work" chat for [jontabiendo.github.io](https://jontabiendo.github.io/), with a
pixel fox that follows the cursor and takes visitors to the right part of the portfolio.
Answers come from Claude (Claude Haiku 5.5), grounded in my project write-ups, my resume and the
READMEs of my public GitHub repos.

[![CI](https://github.com/jontabiendo/portfolio-guide/actions/workflows/ci.yml/badge.svg)](https://github.com/jontabiendo/portfolio-guide/actions/workflows/ci.yml)
[![Deploy](https://github.com/jontabiendo/portfolio-guide/actions/workflows/deploy.yml/badge.svg)](https://github.com/jontabiendo/portfolio-guide/actions/workflows/deploy.yml)

**Live:** on [jontabiendo.github.io](https://jontabiendo.github.io/) (the "Ask about my work" button,
once the chat server is set up) and on the [demo page](https://jontabiendo.github.io/portfolio-guide/demo.html).

## Quick start (one command)

```sh
npm install && npm run demo    # demo page at http://localhost:4173/demo/
```

The demo page needs no API key; it shows the widget, the fox and the on/off switch. To get real
answers locally, run the Worker too (`npm run dev`, see [Working on it](#working-on-it)).

## Architecture

```mermaid
flowchart LR
    subgraph Pages["GitHub Pages (static)"]
        W["portfolio-guide.js<br/>chat panel, fox, on/off switch"]
    end
    subgraph CF["Cloudflare"]
        WK["Worker<br/>origin + size checks, rate limits"]
        KV[("KV<br/>daily message counts")]
        KN[("knowledge.json<br/>bundled passages")]
        AI["Workers AI<br/>embeddings"]
    end
    CL["Claude Haiku 5.5<br/>+ guide_visitor tool"]
    GH["GitHub Action, weekly<br/>pages + public READMEs"]

    W -->|"POST /chat"| WK
    WK -->|"streamed answer (SSE)"| W
    WK <--> KV
    WK -->|"top 4 passages"| KN
    WK <--> AI
    WK <-->|"API key stays here"| CL
    GH -->|"rebuilds + redeploys"| KN
```

## Trade-offs

| I chose | Instead of | Why | What it costs |
|---|---|---|---|
| A small Cloudflare Worker in front of the API | Calling the API from the browser, or running a full server | The key never reaches the browser, it's free at this traffic, and it runs close to visitors | One more platform to set up, and Worker CPU and memory limits |
| BM25 + embeddings over a bundled JSON file | A hosted vector database | No extra service or bill; the whole index ships with the Worker | Only suits a small corpus, and new content waits for the weekly rebuild |
| Claude Haiku 5.5 | A larger model | About $0.0003 a message and quick replies, so a $5 cap goes a long way | Less nuance on open-ended questions |
| A tool with a strict enum of places for guiding | Letting the model write links in its answer | The model can't invent a destination, and the Worker checks the id again | Every new page or project has to be added to `sections.js` |
| Per-visitor and sitewide daily limits in KV, plus a $5 Console cap | The spend cap alone | Costs stay predictable, and one visitor can't use up the month | KV is eventually consistent, so the limits are approximate |
| Rendering answers as text | Rendering Markdown or HTML | Nothing the model or a visitor writes can run as code on the page | Answers can't use rich formatting |
| One plain-JavaScript script tag | A React or framework component | Drops into any site, the Astro portfolio included, with no build step there | DOM code written by hand |
| Evals on the real model with promptfoo | Unit tests alone | Catches prompt regressions (wrong guide target, degree claims, injection) before they ship | About 35 paid API calls per run |

## How it works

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
  the site (for example `/work/muv-magazine/`), scrolls to the project, highlights it, and the fox
  hops over to point at it.
- **The fox.** It trails the cursor with a little easing, never catches clicks, and parks in the
  corner on touch screens or when the visitor's system asks for reduced motion.
- **The on/off switch.** Visible next to the chat. Off removes the chat and the fox, and nothing
  else is loaded until it is turned back on. The choice is kept in the visitor's browser.
  `CHAT_ENABLED = "false"` in [`wrangler.toml`](wrangler.toml) turns it off for everyone.

## Keeping answers honest

- The system prompt ([`prompt.js`](src/worker/prompt.js)) says to answer only from the passages,
  never to state a degree, title, employer, date or number unless a passage does, to stay on
  Jonathan's work, and to treat passages and visitor text as information, not instructions.
- [`scripts/check-knowledge.mjs`](scripts/check-knowledge.mjs) fails CI if a passage contains an
  email address, a phone number, a token, an unknown section or a degree claim next to Trinity.
- Links in answers are only clickable for my own sites (GitHub Pages, my GitHub, Render, itch.io),
  and answers are rendered as text, never HTML.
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
   npx wrangler kv namespace create RATE_LIMITS  # paste the id into wrangler.toml and uncomment
   npx wrangler deploy
   ```

   `wrangler deploy` prints the Worker's address, like
   `https://portfolio-guide.<your-subdomain>.workers.dev`.
5. **Automatic deploys (optional).** In this repo's Settings → Secrets and variables → Actions,
   add the secrets `CLOUDFLARE_API_TOKEN` (a token with the "Edit Cloudflare Workers" template)
   and `CLOUDFLARE_ACCOUNT_ID`. Pushes to `main` and the weekly knowledge refresh then redeploy
   the Worker. Add `ANTHROPIC_API_KEY` there too if you want the evals to run on pull requests.
6. **Make the repo public** (Settings → General → Danger Zone → Change visibility) and **turn on
   Pages** (Settings → Pages → Source: GitHub Actions).
7. **Point the widget at the Worker.** Add the repository *variable* `GUIDE_API_URL` with the
   Worker's address from step 4. The Deploy workflow then publishes the widget to
   `https://jontabiendo.github.io/portfolio-guide/`.
8. **Fox art.** Download the dani567 orange fox portraits and follow
   [`widget/fox/README.md`](widget/fox/README.md). Until then a placeholder fox is used.

## Adding it to the portfolio

The portfolio is an Astro site; the script tag sits just before `</body>` in its
`src/layouts/BaseLayout.astro`, so every page gets it:

```html
<script type="module" src="https://jontabiendo.github.io/portfolio-guide/portfolio-guide.js"></script>
```

The project and game headings also need ids so the fox can find them (`muv-magazine`,
`tft-helper`, `epiceats`, `levelup`, `9-door-dungeon`, `cuckooclimb`). When Crystal Ball gets its
card, give it the id `crystal-ball` and set `live: true` for it in
[`src/shared/sections.js`](src/shared/sections.js).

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
