import { expect, test } from '@playwright/test';
import { renderListing } from '../../lib/listing-renderer.js';
import { largeCandidate } from '../fixtures/large-candidate.js';

const path='/tools-accordion-fixture';
const nameFor = number=>'operation_'+String(number).padStart(3,'0');

function fixture(count) {
  const listing=largeCandidate();
  listing.details.tools=Array.from({length:count},(_,i)=>({
    name:nameFor(i+1),
    description:i===count-1?'Unique Quartz phrase for the final tool.':'Handles synthetic records for '+(i+1)+'.',
  }));
  return listing;
}

async function openTools(page,count) {
  await page.route('**'+path,route=>route.fulfill({contentType:'text/html',body:renderListing(fixture(count),{path})}));
  await page.route('https://api.github.com/**',route=>route.fulfill({json:{stargazers_count:0,disabled:false,archived:false}}));
  return page.goto(path);
}

for (const count of [0,1,5,6,10,11,34,100]) test('compact disclosure, ordering and SSR for '+count+' tools',async ({page})=>{
  const response=await openTools(page,count);
  const tools=page.locator('#tools');
  if (count===0) {
    await expect(tools).toHaveCount(0);
    await expect(page.getByRole('link',{name:/Explore tools/})).toHaveCount(0);
    return;
  }
  await expect(tools.getByRole('heading',{name:'Documented tools '+count})).toBeVisible();
  await expect(tools.locator('.tool-item:visible')).toHaveCount(Math.min(count,5));
  await expect(tools.locator('.tool-item[open]')).toHaveCount(0);
  await expect(tools.getByRole('searchbox')).toHaveCount(count>10?1:0);
  const html=await response.text();
  expect(html).toContain(nameFor(count));
  expect(html).toContain('Unique Quartz phrase for the final tool.');
  if (count<=5) {
    await expect(tools.getByText(/View all/)).toHaveCount(0);
  } else {
    await tools.getByText('View all '+count+' tools (+'+(count-5)+')',{exact:true}).click();
    await expect(tools.locator('.tool-item:visible')).toHaveCount(count);
    await expect(tools.locator('.tool-item code')).toHaveText(Array.from({length:count},(_,i)=>nameFor(i+1)));
    const collapse=tools.getByRole('button',{name:'Show fewer tools',exact:true});
    await expect(collapse).toBeVisible();
    const last=await tools.locator('.tool-item').last().boundingBox();
    expect((await collapse.boundingBox()).y).toBeGreaterThanOrEqual(last.y+last.height);
    await collapse.click();
    await expect(tools.locator('.tool-item:visible')).toHaveCount(5);
    await expect(tools.locator('.tool-overflow>summary')).toBeFocused();
  }
});

test('mobile search reads hidden names and descriptions, restores both display states and can be cleared by keyboard',async ({page})=>{
  await page.setViewportSize({width:320,height:800});
  await openTools(page,34);
  const tools=page.locator('#tools');
  const input=tools.getByRole('searchbox');
  const count=tools.getByRole('status');
  const first=tools.locator('.tool-item').first();
  await first.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(first.locator('p')).toBeVisible();
  await input.fill('qUaRTz');
  await expect(count).toHaveText('1 of 34 tools match.');
  await expect(tools.locator('.tool-item:visible code')).toHaveText([nameFor(34)]);
  await expect(tools.locator('.tool-item:visible p:visible')).toHaveCount(0);
  await input.press('Tab');
  await expect(tools.getByRole('button',{name:'Clear search'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await expect(tools.locator('.tool-item:visible')).toHaveCount(5);
  await expect(first.locator('p')).toBeVisible();

  const expand=tools.locator('.tool-overflow>summary');
  await expand.focus();
  await page.keyboard.press('Enter');
  await expect(tools.locator('.tool-item').nth(5).locator('summary')).toBeFocused();
  await expect(expand).toBeHidden();
  await input.fill(nameFor(34).toUpperCase());
  await expect(tools.locator('.tool-item:visible code')).toHaveText([nameFor(34)]);
  await input.fill('no matching text');
  await expect(count).toHaveText('0 of 34 tools match. No tools match your search.');
  await expect(tools.locator('.tool-item:visible')).toHaveCount(0);
  await input.fill('');
  await expect(count).toBeEmpty();
  await expect(tools.locator('.tool-item:visible')).toHaveCount(34);
  const collapse=tools.getByRole('button',{name:'Show fewer tools'});
  await expect(collapse).toBeVisible();
  const last=tools.locator('.tool-item').last().locator('summary');
  await last.focus();
  await page.keyboard.press('Tab');
  await expect(collapse).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(expand).toBeFocused();
  await expect(tools.locator('.tool-item:visible')).toHaveCount(5);

  await page.getByRole('button',{name:'Toggle color theme'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('without JavaScript the first five tools and all native disclosures work',async ({browser,baseURL})=>{
  const context=await browser.newContext({baseURL,javaScriptEnabled:false});
  try {
    const page=await context.newPage();
    await openTools(page,11);
    const tools=page.locator('#tools');
    await expect(tools.getByRole('searchbox')).toHaveCount(0);
    await expect(tools.locator('.tool-item:visible')).toHaveCount(5);
    await tools.getByText('View all 11 tools (+6)',{exact:true}).click();
    await expect(tools.locator('.tool-item:visible')).toHaveCount(11);
    const last=tools.locator('.tool-item').last();
    await last.locator('summary').click();
    await expect(last.locator('p')).toBeVisible();
    const toggle=tools.locator('.tool-overflow>summary');
    const rowBounds=await last.boundingBox();
    expect((await toggle.boundingBox()).y).toBeGreaterThanOrEqual(rowBounds.y+rowBounds.height);
    await toggle.click();
    await expect(tools.locator('.tool-item:visible')).toHaveCount(5);
  } finally {
    await context.close();
  }
});

test('authenticated private listing uses the same search under a hash-only CSP',async ({page,context,request})=>{
  test.skip(Boolean(process.env.FREEMCP_TEST_URL),'Requires the isolated local D1 and fixture session');
  const origin='http://127.0.0.1:3011';
  const raw='L'.repeat(43);
  await context.addCookies([{name:'__Host-freemcp-admin',value:raw,url:'https://127.0.0.1:3011/',
    secure:true,httpOnly:true,sameSite:'Lax'}]);
  const headers={Cookie:'__Host-freemcp-admin='+raw,Origin:origin};
  const session=await request.get('/api/admin/session/',{headers});
  const {csrf}=await session.json();
  const id='private-accordion-fixture';
  const listing=fixture(34);
  const created=await request.post('/api/admin/servers/',{headers,data:{
    ...listing,id,github_url:'https://github.com/example/'+id,action:'create',csrf,reason:'Test private accordion',
  }});
  expect(created.status(),await created.text()).toBe(200);
  const response=await page.goto('/admin/servers/'+id+'/?preview=1');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-security-policy']).toMatch(/script-src 'sha256-[a-zA-Z0-9+/]+=+'; connect-src 'none'/);
  expect(response.headers()['x-freemcp-preview-script']).toBeUndefined();
  expect(response.headers()['cache-control']).toMatch(/private, no-store/);
  const tools=page.locator('#tools');
  await expect(tools.locator('.tool-item:visible')).toHaveCount(5);
  await tools.getByRole('searchbox').fill('Quartz');
  await expect(tools.locator('.tool-item:visible code')).toHaveText([nameFor(34)]);
  await tools.getByRole('button',{name:'Clear search'}).click();
  await expect(tools.locator('.tool-item:visible')).toHaveCount(5);
  expect((await request.get('/servers/'+id)).status()).toBe(404);
});
