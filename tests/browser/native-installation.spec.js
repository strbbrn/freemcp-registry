import { expect, test } from '@playwright/test';
import { renderListing } from '../../lib/listing-renderer.js';
import { largeCandidate } from '../fixtures/large-candidate.js';

for (const width of [390,1440]) test('native installation display and clipboard agree at '+width+'px',async ({page})=>{
  await page.setViewportSize({width,height:900});
  const fixture=largeCandidate();
  const native={mcpServers:{waymark:{type:'http',url:'http://localhost:47101/mcp'}}};
  const cli='claude mcp add --transport http waymark http://localhost:47101/mcp';
  fixture.details.installations.unshift({title:'Claude Code',client:'Claude Code',config:native,notes:cli});
  const path='/native-installation-fixture';
  await page.route('**'+path,route=>route.fulfill({contentType:'text/html',body:renderListing(fixture,{path})}));
  await page.route('https://api.github.com/**',route=>route.fulfill({json:{archived:false,disabled:false,stargazers_count:1}}));
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copiedConfiguration=value;}}});
  });
  const privateRequests=[];
  page.on('request',request=>{
    const host=new URL(request.url()).hostname;
    if (host==='localhost'||host==='[::1]'||(host==='127.0.0.1'&&new URL(request.url()).port==='47101')) privateRequests.push(host);
  });
  await page.goto(path);
  const cards=page.locator('.install');
  for (const [i,installation] of fixture.details.installations.entries()) {
    const card=cards.nth(i);
    const expected=JSON.stringify(installation.config,null,2);
    expect(await card.locator('code').textContent()).toBe(expected);
    const button=card.locator('button[data-copy]');
    await expect(button).toHaveAccessibleName(i===3?'Copy example JSON':'Copy configuration');
    await button.click();
    await expect(button).toHaveText('Copied');
    expect(await page.evaluate(()=>window.copiedConfiguration)).toBe(expected);
  }
  await expect(cards.first()).toContainText(cli);
  await expect(cards.last()).toContainText('FreeMCP connection example');
  await expect(page.locator('a[href^="http://localhost:47101"]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(privateRequests).toEqual([]);
});
