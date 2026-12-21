import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkAndCount, memoryKV } from '../src/worker/ratelimit.js';

const base = { salt: 's', perVisitor: 2, sitewide: 3, now: new Date('2026-12-17T12:00:00Z') };

describe('checkAndCount', () => {
  it('stops one visitor after their daily limit', async () => {
    const kv = memoryKV();
    expect((await checkAndCount({ ...base, kv, ip: '1.1.1.1' })).ok).toBe(true);
    expect((await checkAndCount({ ...base, kv, ip: '1.1.1.1' })).ok).toBe(true);
    expect(await checkAndCount({ ...base, kv, ip: '1.1.1.1' })).toEqual({ ok: false, reason: 'visitor' });
  });

  it('stops everyone after the site-wide limit', async () => {
    const kv = memoryKV();
    for (const ip of ['a', 'b', 'c']) expect((await checkAndCount({ ...base, kv, ip })).ok).toBe(true);
    expect(await checkAndCount({ ...base, kv, ip: 'd' })).toEqual({ ok: false, reason: 'sitewide' });
  });

  it('starts fresh the next day', async () => {
    const kv = memoryKV();
    await checkAndCount({ ...base, kv, ip: 'x' });
    await checkAndCount({ ...base, kv, ip: 'x' });
    const tomorrow = new Date('2026-12-18T12:00:00Z');
    expect((await checkAndCount({ ...base, kv, ip: 'x', now: tomorrow })).ok).toBe(true);
  });

  it('never stores the raw IP address', async () => {
    const kv = memoryKV();
    const puts = [];
    const spy = { get: kv.get, put: (k, v, o) => (puts.push(k), kv.put(k, v, o)) };
    await checkAndCount({ ...base, kv: spy, ip: '203.0.113.9' });
    expect(puts.join(' ')).not.toContain('203.0.113.9');
  });
});

describe('deploy settings', () => {
  // Without this binding the Worker silently counts in short-lived memory.
  it('links the RATE_LIMITS storage and sets both daily limits', () => {
    const toml = readFileSync('wrangler.toml', 'utf8');
    expect(toml).toMatch(/^\[\[kv_namespaces\]\]\nbinding = "RATE_LIMITS"\nid = "[0-9a-f]{32}"$/m);
    expect(toml).toMatch(/^PER_VISITOR_DAILY = "\d+"$/m);
    expect(toml).toMatch(/^SITEWIDE_DAILY = "\d+"$/m);
  });
});
