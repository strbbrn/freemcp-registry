import { expect, test } from '@playwright/test';
import { renderListing } from '../../lib/listing-renderer.js';
import { largeCandidate } from '../fixtures/large-candidate.js';

const repository='https://github.com/example/waymark-review-fixture';
const commit='a'.repeat(40);

for (const width of [390,1440]) test('review scope and commit are readable at '+width+'px',async ({page})=>{
  await page.setViewportSize({width,height:850});
  const detail=renderListing({...largeCandidate(),id:'waymark-review-fixture',name:'Waymark-style review fixture',
    github_url:repository,details:{editorialReview:{status:'source',repository,commit,date:'2026-01-01',notes:'Internal preview marker'}}});
  await page.route('**/listing-review-fixture',route=>route.fulfill({contentType:'text/html',body:detail}));
  await page.route('https://api.github.com/**',route=>route.fulfill({json:{stargazers_count:0,disabled:false,archived:false}}));
  await page.goto('/listing-review-fixture');
  await expect(page.getByText('Source reviewed',{exact:true})).toBeVisible();
  await expect(page.getByText('2026-01-01',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:commit})).toHaveAttribute('href',repository+'/commit/'+commit);
  await expect(page.getByText(/no safety guarantee or security certification/)).toBeVisible();
  await expect(page.getByText('Internal preview marker')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

test('registry and submission editors expose private review controls', async ({page,context})=>{
  test.skip(Boolean(process.env.FREEMCP_TEST_URL),'Requires the isolated local fixture session');
  await context.addCookies([{name:'__Host-freemcp-admin',value:'L'.repeat(43),url:'https://127.0.0.1:3011/',
    secure:true,httpOnly:true,sameSite:'Lax'}]);
  for (const path of ['/admin/servers/new/','/admin/submissions/901/']) {
    await page.goto(path);
    await page.getByText('Review status',{exact:true}).click();
    const select=page.getByLabel('Review level');
    await expect(select).toHaveValue('not-reviewed');
    await select.selectOption('runtime');
    await expect(page.getByLabel('Reviewed commit SHA')).toBeVisible();
    await expect(page.getByLabel('Review date')).toBeVisible();
    await expect(page.getByLabel('Private review notes')).toBeVisible();
    await expect(page.getByLabel('Private runtime test evidence')).toBeVisible();
    await expect(page.getByLabel('FreeMCP independently tested this revision')).toBeVisible();
  }
});
