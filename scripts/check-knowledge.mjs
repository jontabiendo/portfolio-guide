#!/usr/bin/env node
// Fails the build if knowledge.json would leak private details or point the
// fox at a section that does not exist.
import { readFile } from 'node:fs/promises';
import { SECTIONS, NO_SECTION } from '../src/shared/sections.js';

const PRIVATE_PATTERNS = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/, 'an email address'],
  [/\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/, 'a phone number'],
  [/\b(sk-ant-|ghp_|github_pat_)[A-Za-z0-9_-]+/, 'a secret token'],
];
const valid = new Set([...SECTIONS.map((s) => s.id), NO_SECTION]);

export function checkKnowledge(knowledge) {
  const problems = [];
  if (!Array.isArray(knowledge?.passages) || knowledge.passages.length === 0) {
    return ['knowledge.json has no passages'];
  }
  const ids = new Set();
  for (const p of knowledge.passages) {
    if (ids.has(p.id)) problems.push(`${p.id}: duplicate id`);
    ids.add(p.id);
    if (!p.title || !p.text) problems.push(`${p.id}: missing title or text`);
    if (!valid.has(p.section)) problems.push(`${p.id}: unknown section "${p.section}"`);
    if (p.url && !/^https:\/\//.test(p.url)) problems.push(`${p.id}: url is not https`);
    for (const [re, what] of PRIVATE_PATTERNS) {
      if (re.test(p.text) || re.test(p.title)) problems.push(`${p.id}: contains ${what}`);
    }
    if (/\b(graduated|bachelor'?s|B\.A\.|degree in)\b/i.test(p.text) && /trinity/i.test(p.text)) {
      problems.push(`${p.id}: mentions a degree next to Trinity; Jonathan studied there but did not graduate`);
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = new URL('../src/generated/knowledge.json', import.meta.url);
  const problems = checkKnowledge(JSON.parse(await readFile(file, 'utf8')));
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('knowledge.json looks fine');
}
