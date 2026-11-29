import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { onRequestGet as server } from '../../functions/servers/[id].js';

const missingServer = '/servers/freemcp-synthetic-missing-server';
const missingPage = '/freemcp-synthetic-missing-page';

for (const width of [320, 360, 390, 414, 768, 1024, 1280, 1440]) {
  test(`branded 404 pages fit light and dark themes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    const problems = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      // Chromium logs the expected document 404 as a failed resource.
      if (message.type() === 'error' &&
          !(message.text().includes('404') && [missingPage, missingServer].includes(new URL(message.location().url || page.url()).pathname))) {
        problems.push(message.text());
      }
    });
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin === new URL(page.url()).origin && response.status() >= 400 &&
          ![missingPage, missingServer].includes(url.pathname)) problems.push(response.url());
    });

    for (const [path, heading, title] of [
      [missingServer, 'Server not found', 'Server Not Found | FreeMCP'],
      [missingPage, 'Page not found', 'Page Not Found | FreeMCP'],
    ]) {
      expect((await page.goto(path)).status()).toBe(404);
      await expect(page).toHaveTitle(title);
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
      await expect(page.getByRole('contentinfo')).toContainText('strbbrn');
      await expect(page.locator('link[rel=canonical], script[type="application/ld+json"], meta[property^="og:"]')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Explore MCP servers' })).toHaveAttribute('href', '/servers/');
      await expect(page.getByRole('link', { name: 'Back to homepage' })).toHaveAttribute('href', '/');

      const toggle = page.getByRole('button', { name: 'Toggle color theme' });
      for (const theme of ['light', 'dark']) {
        await toggle.click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const action = await page.getByRole('link', { name: 'Explore MCP servers' }).boundingBox();
        expect(action.height).toBeGreaterThanOrEqual(44);
      }
      await page.reload();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    }
    expect(problems).toEqual([]);
    if (width === 390) {
      await page.getByRole('link', { name: 'Explore MCP servers' }).click();
      await expect(page).toHaveURL(/\/servers\/$/);
      await expect(page.getByRole('searchbox')).toBeVisible();
    }
  });
}

test('Pages gives 404 for direct error document access and unsafe paths', async ({ request }) => {
  for (const path of ['/404', '/404.html', '/servers/?page=0', '/servers/%3Csvg%20onload%3Dalert(123)%3E']) {
    const result = await request.get(path);
    expect(result.status(), path).toBe(404);
    expect(result.headers()['content-type']).toMatch(/^text\/html/);
    expect(await result.text()).not.toMatch(/alert\(123\)|SoftwareApplication|rel="canonical"/);
  }
});

test('a controlled missing-binding response is retryable and stays index-neutral', async ({ page }) => {
  test.skip(Boolean(process.env.FREEMCP_TEST_URL), 'Only the local fixture supplies a missing D1 binding');
  const path = '/servers/local-outage-fixture';
  const shell = await readFile('dist/404.html', 'utf8');
  await page.route('**' + path, async route => {
    const response = await server({
      env: { ASSETS: { fetch: async () => new Response(shell) } },
      request: new Request(route.request().url()), params: { id: 'local-outage-fixture' },
    });
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
  const response = await page.goto(path);
  expect(response.status()).toBe(503);
  expect(response.headers()['retry-after']).toBe('60');
  expect(response.headers()['cache-control']).toBe('no-store');
  await expect(page.getByRole('heading', { name: 'Registry temporarily unavailable' })).toBeVisible();
  await expect(page.locator('meta[name=robots]')).toHaveCount(0);
  const retry = page.waitForResponse(candidate => candidate.url().endsWith(path));
  await page.getByRole('link', { name: 'Try again' }).click();
  expect((await retry).status()).toBe(503);
});
