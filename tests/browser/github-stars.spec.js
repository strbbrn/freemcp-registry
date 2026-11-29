import { expect, test } from '@playwright/test';

const repository = 'https://github.com/strbbrn/freemcp-registry';

test('GitHub star links show the same count in the desktop header and mobile footer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.route('**/api/github-stars', route => route.fulfill({ json: { stars: 42 } }));
  await page.goto('/');
  const header = page.getByRole('navigation', { name: 'Main navigation' });
  const footer = page.getByRole('navigation', { name: 'Footer' });
  const link = section => section.getByRole('link', { name: 'Star on GitHub, 42 stars' });
  await expect(link(header)).toBeVisible();
  await expect(link(footer)).toHaveAttribute('href', repository);
  await page.setViewportSize({ width: 320, height: 780 });
  await expect(link(footer)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('missing GitHub star data leaves the repository link usable', async ({ page }) => {
  await page.route('**/api/github-stars', route => route.fulfill({ status: 503 }));
  await page.goto('/');
  const link = page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Star on GitHub', exact: true });
  await expect(link).toHaveAttribute('href', repository);
  await expect(link.locator('[data-repository-stars]')).toBeHidden();
});
