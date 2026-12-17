#!/usr/bin/env node
// Builds src/generated/knowledge.json, the passages the Worker retrieves from.
//
// 1. Reads the write-ups in knowledge/pages/*.md (front matter + Markdown).
// 2. For each repo in knowledge/repos.yml, pulls description, topics,
//    languages and README from the GitHub REST API. Private repos are skipped.
// 3. Splits everything into short passages.
// 4. If CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are set, embeds each
//    passage with bge-small-en-v1.5 on Workers AI. Otherwise the Worker uses
//    keyword ranking only.
//
// Usage:
//   GITHUB_TOKEN=... node scripts/build-knowledge.mjs        (in GitHub Actions)
//   USE_GH_CLI=1 node scripts/build-knowledge.mjs            (locally, through the gh CLI)
//   OFFLINE=1 node scripts/build-knowledge.mjs               (write-ups only, no network)

import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { SECTIONS, NO_SECTION } from '../src/shared/sections.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = 'jontabiendo';
const EMBEDDING_MODEL = '@cf/baai/bge-small-en-v1.5';
const MAX_PASSAGE = 900;
const MAX_README = 7000;
const validSections = new Set([...SECTIONS.map((s) => s.id), NO_SECTION]);

export function parseFrontMatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw.trim() };
  return { meta: YAML.parse(m[1]) ?? {}, body: m[2].trim() };
}

/** Removes badges, images, HTML and link syntax so passages read as plain text. */
export function cleanMarkdown(md) {
  return md
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, (block) => (block.length > 400 ? '' : block.replace(/```\w*/g, '')))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_]{1,3}([^*_\n]+)[*_]{1,3}/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Splits text on paragraph boundaries into passages of at most `max` characters. */
export function chunk(text, max = MAX_PASSAGE) {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out = [];
  let cur = '';
  for (const p of paras) {
    if (p.length > max) {
      if (cur) out.push(cur), (cur = '');
      const sentences = p.match(/[^.!?\n]+[.!?]?\s*/g) ?? [p];
      for (const s of sentences) {
        if ((cur + s).length > max && cur) out.push(cur.trim()), (cur = '');
        cur += s;
      }
      continue;
    }
    if ((cur ? `${cur}\n\n${p}` : p).length > max) out.push(cur), (cur = p);
    else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Local mode: some sandboxes only allow GitHub's search API and raw file host,
// so repo details come from one search call and READMEs from raw.githubusercontent.com.
let searchCache;
function localRepoInfo(name) {
  if (!searchCache) {
    const out = execFileSync(
      'gh',
      ['api', '-X', 'GET', 'search/repositories', '-f', `q=user:${OWNER}`, '-f', 'per_page=100'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    searchCache = new Map(JSON.parse(out).items.map((r) => [r.name.toLowerCase(), r]));
  }
  return searchCache.get(name.toLowerCase()) ?? null;
}
function localReadme(info) {
  for (const file of ['README.md', 'readme.md', 'README.MD', 'Readme.md', 'README']) {
    try {
      const url = `https://raw.githubusercontent.com/${OWNER}/${info.name}/${info.default_branch}/${file}`;
      return execFileSync('curl', ['-sfL', url], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {}
  }
  return '';
}

async function githubJson(apiPath, { raw = false } = {}) {
  if (process.env.USE_GH_CLI) {
    const m = apiPath.match(/^repos\/[^/]+\/([^/]+)(\/.*)?$/);
    if (m) {
      const info = localRepoInfo(m[1]);
      if (!info) return null;
      if (!m[2]) return info;
      if (m[2] === '/languages') return info.language ? { [info.language]: 1 } : {};
      if (m[2] === '/readme') return localReadme(info);
    }
    const args = ['api', apiPath];
    if (raw) args.push('-H', 'Accept: application/vnd.github.raw');
    try {
      const out = execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      return raw ? out : JSON.parse(out);
    } catch {
      return null;
    }
  }
  const headers = {
    Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'portfolio-guide-knowledge-build',
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/${apiPath}`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${apiPath}: HTTP ${res.status}`);
  return raw ? res.text() : res.json();
}

async function loadPages() {
  const dir = path.join(root, 'knowledge/pages');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  const passages = [];
  for (const f of files) {
    const { meta, body } = parseFrontMatter(await readFile(path.join(dir, f), 'utf8'));
    const section = meta.section ?? NO_SECTION;
    if (!validSections.has(section)) throw new Error(`${f}: unknown section "${section}"`);
    const pieces = chunk(cleanMarkdown(body));
    pieces.forEach((text, i) =>
      passages.push({
        id: `page:${path.basename(f, '.md')}:${i}`,
        title: pieces.length > 1 ? `${meta.title} — part ${i + 1}` : meta.title,
        text,
        url: meta.url ?? (meta.repo ? `https://github.com/${OWNER}/${meta.repo}` : undefined),
        section,
        source: 'write-up',
      }),
    );
  }
  return passages;
}

async function loadRepos() {
  const { repos = [] } = YAML.parse(await readFile(path.join(root, 'knowledge/repos.yml'), 'utf8')) ?? {};
  const passages = [];
  const skipped = [];
  for (const r of repos) {
    if (!validSections.has(r.section ?? NO_SECTION)) throw new Error(`repos.yml ${r.name}: unknown section "${r.section}"`);
    const info = await githubJson(`repos/${OWNER}/${r.name}`);
    if (!info || info.private) {
      skipped.push(r.name);
      continue;
    }
    const languages = Object.keys((await githubJson(`repos/${OWNER}/${r.name}/languages`)) ?? {});
    let readme = r.readme === false ? '' : ((await githubJson(`repos/${OWNER}/${r.name}/readme`, { raw: true })) ?? '');
    readme = cleanMarkdown(String(readme)).slice(0, MAX_README);
    const url = info.html_url;
    const header = [
      `${r.title} is a public GitHub repository (${url}).`,
      info.description ? `Description: ${info.description}` : '',
      languages.length ? `Languages: ${languages.join(', ')}.` : '',
      info.topics?.length ? `Topics: ${info.topics.join(', ')}.` : '',
      info.homepage ? `Live link: ${info.homepage}` : '',
      `Last updated: ${String(info.pushed_at ?? '').slice(0, 10)}.`,
      r.note ?? '',
    ]
      .filter(Boolean)
      .join('\n');
    const pieces = chunk(`${header}\n\n${readme}`);
    pieces.forEach((text, i) =>
      passages.push({
        id: `repo:${r.name}:${i}`,
        title: pieces.length > 1 ? `${r.title} (GitHub) — part ${i + 1}` : `${r.title} (GitHub)`,
        text,
        url,
        section: r.section ?? NO_SECTION,
        source: 'github',
      }),
    );
  }
  return { passages, skipped };
}

async function embedAll(passages) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !token) return false;
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${EMBEDDING_MODEL}`;
  for (let i = 0; i < passages.length; i += 50) {
    const batch = passages.slice(i, i + 50);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: batch.map((p) => `${p.title}\n${p.text}`) }),
    });
    if (!res.ok) throw new Error(`Workers AI embeddings: HTTP ${res.status}`);
    const { result } = await res.json();
    result.data.forEach((v, j) => (batch[j].vector = v.map((x) => Math.round(x * 1e4) / 1e4)));
  }
  return true;
}

async function main() {
  const pages = await loadPages();
  const { passages: repoPassages, skipped } = process.env.OFFLINE ? { passages: [], skipped: [] } : await loadRepos();
  const passages = [...pages, ...repoPassages];
  const embedded = await embedAll(passages);
  const out = {
    builtAt: new Date().toISOString(),
    embeddingModel: embedded ? EMBEDDING_MODEL : null,
    passages,
  };
  await mkdir(path.join(root, 'src/generated'), { recursive: true });
  await writeFile(path.join(root, 'src/generated/knowledge.json'), `${JSON.stringify(out, null, 1)}\n`);
  console.log(
    `knowledge.json: ${pages.length} write-up passages, ${repoPassages.length} GitHub passages` +
      `${skipped.length ? `, skipped ${skipped.join(', ')} (private or missing)` : ''}` +
      `, embeddings ${embedded ? 'on' : 'off'}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
