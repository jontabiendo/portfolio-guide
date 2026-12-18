import { test, expect } from '@playwright/test';

const API = 'http://localhost:8787';

/** Fakes the Worker so the tests never call Claude. */
async function fakeApi(page, { enabled = true, guide = { id: 'muv-magazine', label: 'MUV Magazine', path: '/demo/', heading: 'MUV Magazine' } } = {}) {
  const calls = [];
  await page.route(`${API}/**`, async (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    if (url.pathname === '/status') return route.fulfill({ json: { enabled }, headers: { 'Access-Control-Allow-Origin': '*' } });
    const events = [
      ['delta', { text: 'MUV Magazine is a fitness magazine site. ' }],
      ['delta', { text: 'See https://muv-magazine-web.onrender.com and https://evil.example' }],
      ['guide', guide],
      ['sources', [{ title: 'MUV Magazine', url: 'https://muv-magazine-web.onrender.com' }]],
      ['done', {}],
    ];
    return route.fulfill({
      headers: { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' },
      body: events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''),
    });
  });
  return calls;
}

test('the switch turns the chat and the fox off, and remembers it', async ({ page }) => {
  const calls = await fakeApi(page);
  await page.goto('/demo/');
  const toggle = page.getByRole('button', { name: /Guide: on/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pg-launcher')).toBeVisible();
  await expect(page.locator('.pg-fox')).toHaveCount(1);

  await toggle.click();
  await expect(page.getByRole('button', { name: /Guide: off/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.pg-launcher')).toHaveCount(0);
  await expect(page.locator('.pg-fox')).toHaveCount(0);

  calls.length = 0;
  await page.reload();
  await expect(page.getByRole('button', { name: /Guide: off/ })).toBeVisible();
  await expect(page.locator('.pg-fox')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(calls).toEqual([]); // nothing is loaded while the guide is off

  await page.getByRole('button', { name: /Guide: off/ }).click();
  await expect(page.locator('.pg-launcher')).toBeVisible();
});

test('the guide stays hidden when the chat is switched off on the server', async ({ page }) => {
  await fakeApi(page, { enabled: false });
  await page.goto('/demo/');
  await expect(page.locator('.pg-root')).toBeHidden();
  await expect(page.locator('.pg-fox')).toHaveCount(0);
});

test('an answer streams in, links only trusted sites, and "Show me" guides to the card', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await expect(page.getByText(/An AI assistant \(Claude\)/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Your question' }).fill('What is MUV Magazine?');
  await page.getByRole('button', { name: 'Send' }).click();

  const answer = page.locator('.pg-assistant').last();
  await expect(answer).toContainText('fitness magazine');
  await expect(answer.getByRole('link')).toHaveCount(1);
  await expect(answer.getByRole('link')).toHaveAttribute('href', 'https://muv-magazine-web.onrender.com');

  await page.getByRole('button', { name: 'Show me MUV Magazine' }).click();
  const card = page.locator('li', { has: page.getByRole('heading', { name: /^MUV Magazine/ }) });
  await expect(card).toHaveClass(/pg-highlight/);
  await expect(card).toBeInViewport();
});

test('"Show me" opens another page and highlights it there', async ({ page }) => {
  await fakeApi(page, { guide: { id: 'crystal-ball', label: 'Crystal Ball', path: '/demo/crystal-ball/', heading: null } });
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await page.getByRole('textbox', { name: 'Your question' }).fill('What is Crystal Ball?');
  await page.getByRole('button', { name: 'Send' }).click();

  await page.getByRole('button', { name: 'Show me Crystal Ball' }).click();
  await expect(page).toHaveURL(/\/demo\/crystal-ball\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Crystal Ball' })).toHaveClass(/pg-highlight/);
});

test('the fox stays parked when the visitor prefers less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeApi(page);
  await page.goto('/demo/');
  const fox = page.locator('.pg-fox');
  await expect(fox).toHaveClass(/pg-fox-parked/);
  const before = await fox.evaluate((el) => el.style.transform);
  await page.mouse.move(50, 50);
  await page.mouse.move(300, 200);
  await page.waitForTimeout(300);
  expect(await fox.evaluate((el) => el.style.transform)).toBe(before);
});

test('the fox never blocks clicks on the page', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/demo/');
  await expect(page.locator('.pg-fox')).toHaveCSS('pointer-events', 'none');
});
