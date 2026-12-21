// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';

beforeEach(() => {
  document.body.innerHTML = '';
  // pretend the stylesheet is already there so the test doesn't try to load it
  document.head.innerHTML = '<link data-portfolio-guide>';
  localStorage.clear();
  window.__portfolioGuideStarted = true; // tests call start() themselves
  vi.resetModules();
});

describe('on/off switch', () => {
  it('while off, asks to turn it back on and never contacts the chat server', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ api: 'https://guide.example' })));
    vi.stubGlobal('fetch', fetchSpy);
    localStorage.setItem('portfolio-guide:enabled', 'off');
    const { start } = await import('../widget/portfolio-guide.js');
    const root = await start();
    expect(root.hidden).toBe(false);
    root.querySelector('.pg-launcher').click();
    expect(root.querySelector('.pg-panel').hidden).toBe(false);
    expect(root.querySelector('.pg-offview').hidden).toBe(false);
    expect(root.querySelector('.pg-chatview').hidden).toBe(true);
    expect(root.querySelector('.pg-toggle').getAttribute('aria-pressed')).toBe('false');
    expect(fetchSpy.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('guide.example'))).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('hides itself when no chat server is set up', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ api: '' }))));
    const { start } = await import('../widget/portfolio-guide.js');
    const root = await start();
    expect(root.hidden).toBe(true);
    vi.unstubAllGlobals();
  });

  it('stores off and on when the switch is pressed', async () => {
    const { readPreference, writePreference } = await import('../widget/portfolio-guide.js');
    expect(readPreference()).toBe(true); // on by default
    writePreference(false);
    expect(localStorage.getItem('portfolio-guide:enabled')).toBe('off');
    expect(readPreference()).toBe(false);
    writePreference(true);
    expect(readPreference()).toBe(true);
  });
});
