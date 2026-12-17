#!/usr/bin/env node
// Builds the GitHub Pages site in dist/: the widget files the portfolio loads,
// plus the demo page. The chat server's address comes from the GUIDE_API_URL
// repository variable; without it the widget stays hidden.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

const api = (process.env.GUIDE_API_URL ?? '').trim().replace(/\/$/, '');
if (api && !/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(api)) {
  console.error('GUIDE_API_URL must be an https address');
  process.exit(1);
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(path.join(root, 'widget'), dist, { recursive: true });

const config = JSON.parse(await readFile(path.join(root, 'widget/config.json'), 'utf8'));
config.api = api;
await writeFile(path.join(dist, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);

// The demo page loads the widget from the same folder once published.
const demo = (await readFile(path.join(root, 'demo/index.html'), 'utf8'))
  .replace('../widget/portfolio-guide.js', './portfolio-guide.js')
  .replace(/ data-portfolio-guide-api="[^"]*"/, '');
await writeFile(path.join(dist, 'demo.html'), demo);
await writeFile(
  path.join(dist, 'index.html'),
  '<!doctype html><meta charset="utf-8"><title>Portfolio guide</title>' +
    '<p>This site hosts the chat guide for <a href="https://jontabiendo.github.io/">jontabiendo.github.io</a>. ' +
    '<a href="demo.html">Try the demo page</a>.</p>\n',
);
console.log(`dist/ built${api ? ` for ${api}` : ' with no chat server set (widget stays hidden)'}`);
