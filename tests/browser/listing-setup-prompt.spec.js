import { expect, test } from '@playwright/test';
import { renderListing } from '../../lib/listing-renderer.js';
import { listingSetupPrompt } from '../../lib/listing-setup-prompt.js';
import { largeCandidate } from '../fixtures/large-candidate.js';

const path = '/listing-setup-prompt-fixture';

async function openListing(page, fixture, { clipboard = true, theme = 'dark' } = {}) {
  await page.route('**' + path, route => route.fulfill({ contentType: 'text/html', body: renderListing(fixture) }));
  await page.route('https://api.github.com/**', route => route.fulfill({ json: { archived: false, disabled: false } }));
  await page.addInitScript(({ clipboard, theme }) => {
    localStorage.setItem('freemcp-theme', theme);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async value => {
        if (!clipboard) throw new Error('Clipboard denied');
        window.copiedText = value;
      } },
    });
  }, { clipboard, theme });
  await page.goto(path);
}

for (const { width, theme } of [{ width: 320, theme: 'dark' }, { width: 1440, theme: 'light' }]) {
  test('setup prompt and configuration copy at ' + width + 'px in ' + theme + ' mode', async ({ page }) => {
    const fixture = largeCandidate();
    fixture.details.documentationUrl = 'https://docs.example.org/' + 'long'.repeat(100);
    const publishedConfig = fixture.details.installations[0].config;
    const spec = publishedConfig.mcpServers.fixture;
    spec.env = { GRAFANA_URL: '<YOUR_GRAFANA_URL>', GRAFANA_SERVICE_ACCOUNT_TOKEN: '<YOUR_GRAFANA_TOKEN>' };
    fixture.details.installations[0].notes = '</code><script>window.setupInjected=true</script><img src=x onerror="window.setupInjected=true">';
    fixture.details.editorialReview = { notes: 'private review notes fixture' };
    await page.setViewportSize({ width, height: 900 });
    await openListing(page, fixture, { theme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const installation = page.getByRole('region', { name: 'Set up with your AI agent' });
    await expect(installation.getByText('Copy this prompt into your preferred AI agent for guided installation and configuration.')).toBeVisible();
    const agents = installation.getByRole('list', { name: 'Example AI agents' });
    await expect(agents).toBeVisible();
    await expect(agents.getByRole('listitem')).toHaveText(['Codex', 'Claude Code', 'GitHub Copilot']);
    const preview = installation.locator('details');
    await expect(preview.locator('code')).toBeHidden();
    await installation.getByRole('button', { name: 'Copy setup prompt' }).click();
    await expect(installation.getByRole('status')).toHaveText('Setup prompt copied.');
    const copiedPrompt = await page.evaluate(() => window.copiedText);
    expect(copiedPrompt).toBe(listingSetupPrompt(fixture));
    expect(copiedPrompt).toContain('"GRAFANA_URL": "<YOUR_GRAFANA_URL>"');
    expect(copiedPrompt).toContain('"GRAFANA_SERVICE_ACCOUNT_TOKEN": "<YOUR_GRAFANA_TOKEN>"');
    expect(copiedPrompt).not.toContain('\\u003c');
    expect(copiedPrompt).not.toContain('private review notes fixture');
    const references = JSON.parse(copiedPrompt.slice(copiedPrompt.indexOf('\n\n{') + 2));
    const summary = preview.locator('summary');
    await summary.focus();
    await summary.press('Enter');
    await expect(preview.locator('code')).toBeVisible();
    expect(await preview.locator('code').textContent()).toBe(listingSetupPrompt(fixture));
    await expect(preview.locator('img, script')).toHaveCount(0);
    expect(await page.evaluate(() => window.setupInjected)).toBeUndefined();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await preview.locator('pre').evaluate(pre => pre.scrollWidth)).toBeLessThanOrEqual(
      await preview.locator('pre').evaluate(pre => pre.clientWidth));
    await summary.press('Enter');
    await expect(preview.locator('code')).toBeHidden();
    const config = page.locator('button[data-copy="install-0"]');
    await expect(config).toHaveAccessibleName('Copy configuration');
    await config.click();
    await expect(config).toHaveText('Copied');
    const copiedConfiguration = await page.evaluate(() => window.copiedText);
    expect(copiedConfiguration).toBe(JSON.stringify(publishedConfig, null, 2));
    expect(references.installations[0].configurationExample).toEqual(JSON.parse(copiedConfiguration));
  });
}

test('clipboard denial opens a selectable prompt even without installation metadata', async ({ page }) => {
  const fixture = largeCandidate();
  fixture.details = {};
  await openListing(page, fixture, { clipboard: false });
  await page.getByRole('button', { name: 'Copy setup prompt' }).click();
  await expect(page.locator('#setup-prompt-status')).toHaveText('Clipboard unavailable. Copy the prompt from the preview.');
  await expect(page.locator('#setup-prompt-text')).toBeVisible();
  expect(await page.evaluate(() => window.getSelection().toString())).toBe(listingSetupPrompt(fixture));
});
