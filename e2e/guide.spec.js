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

test('closed, there is only the fox and its bubble; the switch is inside the chat and is remembered', async ({ page }) => {
  const calls = await fakeApi(page);
  await page.goto('/demo/');
  const fox = page.locator('.pg-launcher');
  await expect(fox).toBeVisible();
  await expect(page.locator('.pg-bubble')).toBeVisible();
  await expect(page.locator('.pg-toggle')).toBeHidden();

  await fox.click();
  await expect(page.locator('.pg-bubble')).toBeHidden();
  await page.getByRole('button', { name: 'Guide: on' }).click();
  await expect(page.getByText('The guide is off.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeHidden();

  calls.length = 0;
  await page.reload();
  await expect(fox).toBeVisible();
  await expect(page.locator('.pg-bubble')).toBeHidden();
  // The chat was left open, so it opens again by itself after the reload.
  await expect(page.getByText('The guide is off.')).toBeVisible();
  expect(calls).toEqual([]); // the chat server is not contacted while the guide is off

  await page.getByRole('button', { name: 'Turn the guide on' }).click();
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeFocused();
  await page.getByRole('button', { name: 'Close the chat' }).click();
  await expect(page.locator('.pg-bubble')).toBeVisible();
});

test('turning it on explains when the chat is unavailable', async ({ page }) => {
  await fakeApi(page, { enabled: false });
  await page.addInitScript(() => localStorage.setItem('portfolio-guide:enabled', 'off'));
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await page.getByRole('button', { name: 'Turn the guide on' }).click();
  await expect(page.getByText(/isn’t available right now/)).toBeVisible();
});

test('the guide stays hidden when the chat is switched off on the server', async ({ page }) => {
  await fakeApi(page, { enabled: false });
  await page.goto('/demo/');
  await expect(page.locator('.pg-root')).toBeHidden();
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

test('the fox stays in the corner and changes mood while thinking', async ({ page }) => {
  await fakeApi(page);
  let release;
  const held = new Promise((r) => (release = r));
  await page.route(`${API}/chat`, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/demo/');
  const fox = page.locator('.pg-launcher');
  const img = page.locator('.pg-fox-img');
  await expect(img).toHaveAttribute('src', /fox-idle/);
  const before = await img.boundingBox();
  await page.mouse.move(50, 50);
  await page.mouse.move(300, 200, { steps: 5 });
  await page.waitForTimeout(200);
  expect(await img.boundingBox()).toEqual(before);

  await fox.click();
  await page.getByRole('button', { name: 'What has Jonathan built?' }).click();
  await expect(img).toHaveAttribute('src', /fox-thinking/);
  await expect(img).toBeInViewport();
  release();
  await expect(page.locator('.pg-assistant')).toContainText('fitness magazine');
  await expect(img).toHaveAttribute('src', /fox-idle/);
});

test('the chat follows the visitor to another page', async ({ page }) => {
  const calls = [];
  await fakeApi(page);
  page.on('request', (r) => r.url().endsWith('/chat') && calls.push(r.postDataJSON()));
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await page.getByRole('textbox', { name: 'Your question' }).fill('What is MUV Magazine?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.pg-assistant').last()).toContainText('fitness magazine');
  await page.getByRole('textbox', { name: 'Your question' }).fill('half-typed');

  await page.goto('/demo/crystal-ball/');
  await expect(page.locator('#pg-panel')).toBeVisible();
  await expect(page.locator('.pg-user')).toHaveText(['What is MUV Magazine?']);
  await expect(page.locator('.pg-assistant')).toContainText('fitness magazine');
  await expect(page.getByRole('button', { name: 'Show me MUV Magazine' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('half-typed');
  await expect(page.locator('.pg-chips')).toBeHidden();

  // The next question carries the earlier exchange.
  await page.getByRole('textbox', { name: 'Your question' }).fill('Who built it?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.pg-assistant')).toHaveCount(2);
  expect(calls.at(-1).messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  expect(calls.at(-1).messages[0].content).toBe('What is MUV Magazine?');
});

test('a closed chat stays closed, and "New chat" starts over on every page', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await page.getByRole('button', { name: 'What has Jonathan built?' }).click();
  await expect(page.locator('.pg-assistant')).toContainText('fitness magazine');
  await page.getByRole('button', { name: 'Close the chat' }).click();

  await page.goto('/demo/crystal-ball/');
  await expect(page.locator('#pg-panel')).toBeHidden();
  await page.locator('.pg-launcher').click();
  await expect(page.locator('.pg-user')).toHaveCount(1);

  await page.getByRole('button', { name: 'Start a new chat' }).click();
  await expect(page.locator('.pg-msg')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'What has Jonathan built?' })).toBeVisible();
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await expect(page.locator('.pg-msg')).toHaveCount(0);
});

test('"Show me" on another page arrives with the chat closed but kept', async ({ page }) => {
  await fakeApi(page, { guide: { id: 'crystal-ball', label: 'Crystal Ball', path: '/demo/crystal-ball/', heading: null } });
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await page.getByRole('button', { name: 'What has Jonathan built?' }).click();
  await page.getByRole('button', { name: 'Show me Crystal Ball' }).click();
  await expect(page).toHaveURL(/\/demo\/crystal-ball\/$/);
  await expect(page.locator('#pg-panel')).toBeHidden();
  await page.locator('.pg-launcher').click();
  await expect(page.locator('.pg-user')).toHaveText(['What has Jonathan built?']);
});

test('leaving mid-answer keeps the question and marks the answer as cut off', async ({ page }) => {
  await fakeApi(page);
  await page.route(`${API}/chat`, () => {}); // never answers
  await page.goto('/demo/');
  await page.locator('.pg-launcher').click();
  await page.getByRole('button', { name: 'What has Jonathan built?' }).click();
  await expect(page.locator('.pg-pending')).toBeVisible();

  await page.goto('/demo/crystal-ball/');
  await expect(page.locator('.pg-user')).toHaveText(['What has Jonathan built?']);
  await expect(page.locator('.pg-cutoff')).toContainText('The page changed before this answer finished');
});
