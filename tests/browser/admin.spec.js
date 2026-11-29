import { mkdir } from 'node:fs/promises';
import { candidateForm, largeCandidate, number as largeIssue } from '../fixtures/large-candidate.js';
import { test, expect } from '@playwright/test';

const local = !process.env.FREEMCP_TEST_URL;
const origin = 'http://127.0.0.1:3011';
const session = '__Host-freemcp-admin=' + 'L'.repeat(43);

test('admin Pages routes fail closed and carry security headers', async ({ request }) => {
  for (const path of ['/admin','/admin/','/admin/servers/new/','/admin/servers/sqlite-mcp/','/admin/import/',
    '/admin/submissions/','/admin/submissions/42/','/admin/promotions/','/admin/sponsors/','/admin/activity/','/admin/settings/']) {
    const response = await request.get(path,{maxRedirects:0});
    expect([303,404,503], path).toContain(response.status());
    expect(response.headers()['cache-control'],path).toMatch(/no-store/);
    expect(response.headers()['x-robots-tag'],path).toMatch(/noindex/);
  }
  const response = await request.get('/api/admin/servers/',{maxRedirects:0});
  expect([401,404,503]).toContain(response.status());
  expect(response.headers()['cache-control']).toMatch(/no-store/);
});

async function authenticated(context) {
  await context.addCookies([{name:'__Host-freemcp-admin',value:'L'.repeat(43),url:'https://127.0.0.1:3011/',
    secure:true,httpOnly:true,sameSite:'Lax'}]);
}
test('real D1 rolls back changes when the audit insert fails', async ({request})=>{
  test.skip(!local,'Requires isolated test D1 and a seeded fixture session');
  const headers={Cookie:session,Origin:origin};
  const identity=await request.get('/api/admin/session/',{headers});
  expect(identity.status(),await identity.text()).toBe(200);
  const {csrf}=await identity.json();
  const draft={csrf,action:'create',reason:'Fixture audit rejected',id:'admin-audit-rollback',
    name:'Atomic fixture',description:'This change is expected to roll back.',category:'Other',author:'Fixture',
    tags:['synthetic'],github_url:'https://github.com/example/admin-audit-rollback'};
  const response=await request.post('/api/admin/servers/',{headers,data:draft});
  expect(response.status()).toBe(503);
  expect((await request.get('/api/admin/servers/admin-audit-rollback/',{headers})).status()).toBe(404);
  const omitted={...draft,id:'admin-audit-omitted',github_url:'https://github.com/example/admin-audit-omitted',reason:'Fixture audit omitted'};
  expect((await request.post('/api/admin/servers/',{headers,data:omitted})).status()).toBe(409);
  expect((await request.get('/api/admin/servers/admin-audit-omitted/',{headers})).status()).toBe(404);
  const promotion={csrf,action:'create',reason:'Fixture placement audit omitted',id:'admin-omit-promo',headline:'Omitted',
    eyebrow:'Fixture',description:'Rollback',cta_text:'Visit',target_url:'https://example.com/',theme:'violet',
    weight:1,rotation_seconds:7,status:'draft',placements:['home/primary','detail/bottom']};
  expect((await request.post('/api/admin/promotions/',{headers,data:promotion})).status()).toBe(409);
  for (const slot of ['home-primary','detail-bottom']) {
    expect((await request.get('/api/admin/promotions/admin-omit-promo-'+slot+'/',{headers})).status()).toBe(404);
  }
  const noCsrf=await request.post('/api/admin/servers/',{headers,data:{...draft,csrf:'invalid'}});
  expect(noCsrf.status()).toBe(403);
  const badOrigin=await request.post('/api/admin/servers/',{headers:{...headers,Origin:'https://example.com'},data:draft});
  expect(badOrigin.status()).toBe(403);
});

test('real Pages and local D1 save and update a Waymark-sized form', async ({request})=>{
  test.skip(!local,'Requires isolated test D1 and fixture evidence');
  const headers={Cookie:session,Origin:origin,Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'};
  const identity=await request.get('/api/admin/session/',{headers});
  expect(identity.status()).toBe(200);
  const {csrf}=await identity.json();
  const path='/api/admin/submissions/'+largeIssue+'/';
  const review=async()=>{
    const response=await request.get(path,{headers});
    expect(response.status(),await response.text()).toBe(200);
    return response.json();
  };
  const initial=await review();
  expect(initial.review).toBeNull();
  const draft=largeCandidate();
  const send=(action,data,version,reason='Large preview fixture')=>{
    const form=candidateForm(data,{action,csrf,version,reason,fingerprint:initial.evidence.fingerprint});
    expect(Buffer.byteLength(form)).toBe(57504);
    return request.post(path,{headers,data:form});
  };
  const validated=await send('validate-candidate',draft,initial.version);
  expect(validated.status(),await validated.text()).toBe(200);
  const rolledBack=await send('save-candidate',draft,initial.version,'Fixture audit rejected');
  expect(rolledBack.status()).toBe(503);
  expect(rolledBack.headers()['x-freemcp-error-reference']).toMatch(/^[0-9a-f-]{36}$/);
  expect((await review()).review).toBeNull();
  const saved=await send('save-candidate',draft,initial.version);
  expect(saved.status(),await saved.text()).toBe(200);
  const first=await review();
  const revised={...draft,description:'Updated synthetic browser candidate'};
  revised.details={...draft.details,installations:[
    ...draft.details.installations.slice(0,2),{title:'Native loopback',config:{mcpServers:{waymark:{type:'http',url:'http://localhost:47101/mcp'}}}},
  ]};
  const savedAgain=await send('save-candidate',revised,first.version);
  expect(savedAgain.status(),await savedAgain.text()).toBe(200);
  const latest=await review();
  expect(latest.review.revision).not.toBe(first.review.revision);
  const preview=await request.get('/admin/submissions/'+largeIssue+'/?preview='+latest.review.revision,{headers});
  expect(preview.status()).toBe(200);
  const html=await preview.text();
  expect(html).toContain('Updated synthetic browser candidate');
  expect(html).toContain('synthetic_tool_33');
  expect(html).toContain('http://localhost:47101/mcp');
  expect((await request.get('/servers/'+draft.id)).status()).toBe(404);
});

for (const [device,width,height] of [['mobile',390,844],['desktop',1440,900]]) {
  test(`admin registry and promotions flow on ${device}`, async ({page,context,request})=>{
    test.skip(!local,'Authenticated browser testing uses isolated local D1 fixtures');
    test.setTimeout(55000);
    const id='admin-ui-'+device, title='Maintainer\'s <em>listing</em> '+device;
    await page.setViewportSize({width,height});
    await authenticated(context);
    await page.goto('/admin/');
    await expect(page.getByRole('heading',{name:'Overview'})).toBeVisible();
    await expect(page.locator('.environment')).toHaveText('Local fixture');
    await expect(page.locator('.metric')).toHaveCount(8);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.FREEMCP_ADMIN_SCREENSHOTS) {
      await mkdir(process.env.FREEMCP_ADMIN_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:process.env.FREEMCP_ADMIN_SCREENSHOTS+'/'+device+'-overview.png', animations:'disabled'});
    }
    await page.getByRole('link',{name:'Registry',exact:true}).click();
    await page.getByRole('link',{name:'New listing'}).click();
    await page.getByLabel('Listing ID',{exact:true}).fill(id);
    await page.getByLabel('Name',{exact:true}).fill(title);
    await page.getByLabel('Category',{exact:true}).fill('Other');
    await page.getByLabel('Maintainer',{exact:true}).fill('Fixture');
    await page.getByLabel('Repository URL').fill('https://github.com/example/'+id);
    await page.getByLabel('Description',{exact:true}).fill('A synthetic fixture.');
    await page.locator('details.editor-section').filter({has:page.locator('summary',{hasText:/^Installation$/})}).locator('summary').first().click();
    await page.getByRole('combobox',{name:'Transport',exact:true}).selectOption('stdio');
    await page.getByLabel('Primary documentation URL',{exact:true}).fill('https://github.com/example/'+id+'#readme');
    await page.getByRole('button',{name:'Add installation',exact:true}).click();
    const installation=page.getByRole('group',{name:'Installations 1'});
    await installation.getByLabel('Title',{exact:true}).fill('Fixture installation');
    await installation.getByLabel('Executable for Server').fill('fixture-command');
    await installation.getByLabel('Arguments for Server (one per line)').fill('--dry-run');
    await page.getByLabel('Prerequisites, one per line').fill('Compatible fixture runtime');
    await page.locator('summary',{hasText:/^Security$/}).click();
    await page.getByLabel('Security considerations, one per line').fill('Only use synthetic fixture data.');
    await page.locator('summary',{hasText:/^Tools$/}).click();
    await page.getByRole('button',{name:'Add tool',exact:true}).click();
    const entry=page.getByRole('group',{name:'Tools 1'});
    await entry.getByLabel('Tool name',{exact:true}).fill('fixture_tool');
    await entry.getByLabel('Tool description',{exact:true}).fill('Returns a synthetic result.');
    await page.getByLabel('Reason',{exact:true}).fill('Browser fixture');
    await page.getByRole('button',{name:'Create draft'}).click();
    await expect(page).toHaveURL(new RegExp('/admin/servers/'+id+'/$'));
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    expect(await page.locator('h1 em').count()).toBe(0);
    if (process.env.FREEMCP_ADMIN_SCREENSHOTS) {
      await page.screenshot({path:process.env.FREEMCP_ADMIN_SCREENSHOTS+'/'+device+'-registry.png', animations:'disabled'});
    }
    expect((await request.get('/servers/'+id)).status()).toBe(404);
    await page.getByLabel('Name',{exact:true}).fill(title+' proposed');
    const popupEvent=page.waitForEvent('popup');
    await page.getByRole('button',{name:'Preview unsaved listing'}).click();
    const popup=await popupEvent;
    await expect(popup.getByRole('heading',{name:title+' proposed',exact:true})).toBeVisible();
    await expect(popup.getByText('fixture_tool',{exact:true})).toBeVisible();
    await expect(popup.locator('link[rel=canonical]')).toHaveCount(0);
    await popup.close();
    await page.getByRole('button',{name:'Review proposed edits'}).click();
    await expect(page.getByRole('heading',{name:'Review proposed edits'})).toBeVisible();
    await expect(page.getByText(title+' proposed',{exact:false})).toBeVisible();
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('link',{name:'Back to editor'}).click();
    await expect(page.getByLabel('Name',{exact:true})).toHaveValue(title);
    await page.getByRole('link',{name:'Preview saved listing',exact:true}).click();
    await expect(page.getByText('fixture_tool',{exact:true})).toBeVisible();
    await page.getByRole('link',{name:'Back to the listing editor'}).click();
    await page.locator('summary',{hasText:/^Publication and lifecycle$/}).click();
    const publish=page.locator('form').filter({has:page.getByRole('button',{name:'Publish listing',exact:true})});
    await publish.getByLabel('Reason',{exact:true}).fill('Publish test candidate');
    await publish.getByLabel('Confirm this publication change.').check();
    await publish.getByRole('button',{name:'Publish listing'}).click();
    await expect(page.locator('input[name="action"][value="unpublish"]')).toHaveCount(1);
    await page.locator('summary',{hasText:/^Publication and lifecycle$/}).click();
    const unpublish=page.locator('form').filter({has:page.getByRole('button',{name:'Unpublish listing',exact:true})});
    await expect(unpublish).toBeVisible();
    const publicPath='/servers/'+id;
    const publicPage=await context.newPage();
    const discovery = async visible => {
      // Revisit the exact URL from another page, using the browser's normal HTTP cache.
      await publicPage.goto('/about/');
      const [detail,sitemap,home,search,category,api]=await Promise.all([
        publicPage.goto(publicPath),
        request.get('/sitemap.xml'),
        request.get('/'),
        request.get('/servers/?q='+encodeURIComponent(title)),
        request.get('/servers/?category=Other&sort=newest'),
        request.get('/api/servers?q='+encodeURIComponent(title)),
      ]);
      expect(detail.status()).toBe(visible?200:404);
      const html=await detail.text();
      if (visible) {
        expect(html).toContain('SoftwareApplication');
        expect(detail.headers()['cache-control']).toMatch(/no-cache|no-store/);
      } else {
        expect(html).toContain('Server not found');
        expect(html).not.toContain('SoftwareApplication');
        expect(detail.headers()['cache-control']).toBe('no-store');
      }
      for (const response of [sitemap,home,search,category,api]) {
        expect(response.status()).toBe(200);
        expect(response.headers()['cache-control']).toMatch(/no-cache|no-store/);
        expect((await response.text()).includes(id),response.url()).toBe(visible);
      }
    };
    await discovery(true);
    await unpublish.getByLabel('Reason',{exact:true}).fill('Unpublish test candidate');
    await unpublish.getByLabel('Confirm this publication change.').check();
    await unpublish.getByRole('button',{name:'Unpublish listing'}).click();
    await expect(page.locator('input[name="action"][value="publish"]')).toHaveCount(1);
    await page.locator('summary',{hasText:/^Publication and lifecycle$/}).click();
    await expect(page.getByRole('button',{name:'Publish listing',exact:true})).toBeVisible();
    await discovery(false);
    const adminListing=await request.get('/api/admin/servers/'+id+'/',{headers:{Cookie:session}});
    expect(adminListing.status()).toBe(200);
    expect(await adminListing.text()).toContain('fixture_tool');
    const republish=page.locator('form').filter({has:page.getByRole('button',{name:'Publish listing',exact:true})});
    await republish.getByLabel('Reason',{exact:true}).fill('Republish test candidate');
    await republish.getByLabel('Confirm this publication change.').check();
    await republish.getByRole('button',{name:'Publish listing',exact:true}).click();
    await expect(page.locator('input[name="action"][value="unpublish"]')).toHaveCount(1);
    await discovery(true);
    await publicPage.close();

    await page.getByRole('link',{name:'Promotions',exact:true}).click();
    await page.getByRole('link',{name:'New promotion'}).click();
    await page.getByLabel('Promotion ID').fill(id+'-promo');
    await page.getByLabel('Headline').fill('Fixture promotion '+device);
    await page.getByLabel('HTTPS destination').fill('https://example.com/');
    await page.getByLabel('home · primary').check();
    await page.getByLabel('detail · bottom').check();
    await page.getByLabel('Reason',{exact:true}).fill('Promotion layout test');
    await page.getByRole('button',{name:'Create promotion'}).click();
    await expect(page.getByRole('link',{name:'Fixture promotion '+device,exact:true})).toHaveCount(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button',{name:'Toggle color theme'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  });
}

test('sponsorship edits preserve the public three-tier layout', async ({page,context,request})=>{
  test.skip(!local,'Requires isolated test D1 and a seeded fixture session');
  await authenticated(context);
  await page.goto('/admin/sponsors/');
  const gold=page.locator('#sponsorship-gold');
  await gold.locator('summary').first().click();
  await page.setViewportSize({width:360,height:800});
  await page.getByRole('button',{name:'Toggle color theme'}).click();
  const preview=gold.locator('[data-sponsor-preview]');
  await gold.getByLabel('Tier name').fill('Gold fixture <img src=x>');
  await gold.getByLabel('Description').fill('Unsaved description');
  await gold.getByLabel('Button text').fill('Review <b>now</b>');
  await expect(preview.getByRole('heading')).toHaveText('Gold fixture <img src=x>');
  await expect(preview.locator('p')).toHaveText('Unsaved description');
  await expect(preview.getByRole('link')).toHaveAccessibleName('Preview of Review <b>now</b>');
  await expect(preview.locator('img,b')).toHaveCount(0);
  await expect(preview.locator('.tier-label')).toHaveCSS('color','rgb(115, 80, 0)');
  const diamond=page.locator('#sponsorship-diamond');
  await diamond.locator('summary').first().click();
  await expect(diamond.locator('.tier-label')).toHaveCSS('color','rgb(0, 87, 117)');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(await (await request.get('/')).text()).not.toContain('Unsaved description');
  const before=await request.get('/api/admin/sponsors/gold/',{headers:{Cookie:session}});
  expect((await before.json()).sponsor).toBeNull();
  await gold.getByLabel('Tier name').fill('Gold fixture');
  await gold.getByLabel('Status').selectOption('active');
  await gold.getByLabel('Reason',{exact:true}).fill('Sponsorship browser fixture');
  await gold.getByLabel('Confirm changes to the public homepage').check();
  const [saved]=await Promise.all([
    page.waitForResponse(response=>response.url().endsWith('/api/admin/sponsors/gold/')),
    page.waitForEvent('framenavigated',{predicate:frame=>frame===page.mainFrame()}),
    gold.getByRole('button',{name:'Save tier'}).click(),
  ]);
  expect(saved.ok()).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  const publicPage=await request.get('/');
  const text=await publicPage.text();
  expect(text).toContain('Gold fixture');
  expect(text).toMatch(/sponsor-tier (gold|diamond|platinum)/);
  expect((text.match(/class="sponsor-tier (?:gold|diamond|platinum)"/g)||[]).length).toBe(3);
});

test('mobile bulk import validates, selects and confirms private drafts', async ({page,context,request})=>{
  test.skip(!local,'Requires isolated test D1 and a seeded fixture session');
  await page.setViewportSize({width:390,height:844});
  await authenticated(context);
  await page.goto('/admin/import/');
  const entry=id=>({id,name:id,description:'Isolated bulk browser fixture',category:'Other',author:'Fixture',
    github_url:'https://github.com/example/'+id});
  await page.getByLabel('Candidate JSON').fill(JSON.stringify([entry('mobile-bulk-a'),entry('mobile-bulk-b'),entry('mobile-bulk-c'),{id:'invalid'}]));
  await page.getByRole('button',{name:'Validate candidates'}).click();
  await expect(page.getByText('3 of 4 candidates can be selected.')).toBeVisible();
  await page.getByLabel('mobile-bulk-a · mobile-bulk-a').check();
  await page.getByLabel('mobile-bulk-c · mobile-bulk-c').check();
  await page.getByLabel('Reason',{exact:true}).fill('Mobile bulk fixture');
  await page.getByLabel('Create the selected listings as private drafts.').check();
  await page.getByRole('button',{name:'Create selected drafts'}).click();
  await expect(page.getByRole('heading',{name:'Import results',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'mobile-bulk-a',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'mobile-bulk-c',exact:true})).toBeVisible();
  expect((await request.get('/api/admin/servers/mobile-bulk-b/',{headers:{Cookie:session}})).status()).toBe(404);
  expect((await request.get('/servers/mobile-bulk-a/')).status()).toBe(404);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const width of [320,360,390,430,768,1440]) {
  test('dashboard stays usable at '+width+' CSS pixels',async ({page,context})=>{
    test.skip(!local,'Requires the isolated authenticated fixture');
    await authenticated(context);
    await page.setViewportSize({width,height:850});
    await page.goto('/admin/');
    await expect(page.getByRole('heading',{name:'Recent administrative activity'})).toBeVisible();
    const nav=page.getByRole('navigation',{name:'Quick navigation'});
    if (width<=760) {
      await expect(nav).toBeVisible();
      for(const link of await nav.getByRole('link').all()) expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    } else await expect(nav).toBeHidden();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.FREEMCP_ADMIN_SCREENSHOTS) {
      await mkdir(process.env.FREEMCP_ADMIN_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:process.env.FREEMCP_ADMIN_SCREENSHOTS+'/'+width+'-overview.png',animations:'disabled'});
    }
    await page.getByRole('link',{name:'Add MCP server',exact:true}).click();
    await page.waitForURL('**/admin/servers/new/',{waitUntil:'domcontentloaded'});
    const installation=page.locator('summary',{hasText:/^Installation$/});
    await expect(installation).toBeVisible();
    await expect(page.getByRole('button',{name:'Add installation',exact:true})).toBeHidden();
    await page.getByLabel('Name',{exact:true}).fill('Unsaved fixture');
    await expect(page.locator('.unsaved')).toBeVisible();
    await installation.click();
    await expect(page.getByRole('button',{name:'Add installation',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button',{name:'Toggle color theme'}).click();
    const theme=await page.locator('html').getAttribute('data-theme');
    expect(theme).toBe('light');
    if (process.env.FREEMCP_ADMIN_SCREENSHOTS) {
      await page.screenshot({path:process.env.FREEMCP_ADMIN_SCREENSHOTS+'/'+width+'-editor.png',animations:'disabled'});
    }
  });
}

for (const width of [320,390,430,1440]) {
  test('saved submission keeps inline validation and layout at '+width+' CSS pixels',async ({page,context})=>{
    test.skip(!local,'Requires the isolated authenticated fixture');
    await authenticated(context);
    await page.setViewportSize({width,height:850});
    await page.goto('/admin/submissions/901/');
    await expect(page.getByText('Cached evidence may be stale.',{exact:false})).toBeVisible();
    await expect(page.locator('meta[name="viewport"]')).toHaveCount(1);
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('width=device-width');
    await page.locator('summary',{hasText:/^Advanced JSON editor$/}).click();
    const json=page.getByRole('textbox',{name:'Listing JSON',exact:true});
    const savedJSON=await json.inputValue();
    await json.fill('{ invalid advanced JSON');
    await page.getByRole('button',{name:'Validate candidate',exact:true}).click();
    await expect(page.getByText('Both editors can contain unsaved work.',{exact:false})).toBeVisible();
    await page.getByLabel('Use JSON instead of structured fields').check();
    await page.getByRole('button',{name:'Validate candidate',exact:true}).click();
    await expect(page.getByRole('button',{name:/Listing JSON must be valid JSON/})).toBeVisible();
    await expect(json).toHaveValue('{ invalid advanced JSON');
    await json.fill(savedJSON);
    await page.getByLabel('Use JSON instead of structured fields').uncheck();
    await page.getByLabel('Name',{exact:true}).fill('Unsaved text survives validation');
    await page.getByRole('button',{name:'Validate candidate',exact:true}).click();
    await expect(page.getByRole('button',{name:/provide a maintainer documentation URL/})).toBeVisible();
    await expect(page.getByRole('button',{name:/select a documented transport/})).toBeVisible();
    await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Unsaved text survives validation');
    await expect(json).toHaveValue(savedJSON);
    await expect(page.locator('.unsaved')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(process.env.FREEMCP_ADMIN_SCREENSHOTS) {
      await mkdir(process.env.FREEMCP_ADMIN_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:process.env.FREEMCP_ADMIN_SCREENSHOTS+'/'+width+'-inline-validation.png',animations:'disabled'});
    }
    page.once('dialog',dialog=>dialog.accept());
    await page.goto('/admin/unknown-fixture/');
    await expect(page.getByRole('heading',{name:'Page not found.'})).toBeVisible();
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('width=device-width');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('mobile campaign editor keeps restored placements available for a synchronized pause',async ({page,context,request})=>{
  test.skip(!local,'Requires isolated D1 campaigns and a seeded session');
  await page.setViewportSize({width:390,height:850});
  await authenticated(context);
  const headers={Cookie:session,Origin:origin};
  const {csrf}=await (await request.get('/api/admin/session/',{headers})).json();
  const fixture={action:'create',id:'browser-campaign',headline:'Original campaign',description:'Original description',cta_text:'Open original',eyebrow:'Fixture',
    target_url:'https://example.org/',theme:'violet',status:'active',weight:1,rotation_seconds:7,confirm:'yes',reason:'Mobile campaign fixture',
    placements:['home/primary','directory/primary','detail/primary']};
  const post=async (id,data)=>{
    const res=await request.post('/api/admin/promotions/'+(id?id+'/':''),{headers,data:{csrf,...data}});
    expect(res.status(),await res.text()).toBe(200);
    return res.json();
  };
  const {data:{ids:[home,directory,detail]}}=await post(null,fixture);
  const revision=async id=>(await (await request.get('/api/admin/promotions/'+id+'/',{headers})).json()).version;
  await post(home,{...fixture,action:'save',headline:'Edited campaign',description:'Edited description',cta_text:'Open edited',
    version:await revision(home),['also_'+directory]:'yes',['version_'+directory]:await revision(directory),
    ['also_'+detail]:'yes',['version_'+detail]:await revision(detail)});
  await page.goto('/admin/promotions/?id='+detail);
  await page.locator('summary',{hasText:/^History$/}).click();
  await page.locator('summary',{hasText:/^Restore previous values$/}).first().click();
  const restore=page.locator('form').filter({has:page.getByRole('button',{name:'Restore revision',exact:true})});
  await restore.getByLabel('Reason',{exact:true}).fill('Restore only detail');
  await restore.getByRole('checkbox').check();
  await restore.getByRole('button',{name:'Restore revision',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Original campaign',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Campaign placements',exact:true})).toBeVisible();
  const pause=page.locator('form').filter({has:page.getByRole('button',{name:'Pause promotion',exact:true})});
  await pause.locator('summary',{hasText:'Select associated placements'}).click();
  for(const label of ['Pause home / primary · active','Pause directory / primary · active']) await pause.getByLabel(label,{exact:true}).check();
  await pause.getByLabel('Reason',{exact:true}).fill('Pause the complete UAT fixture');
  await pause.getByLabel('Pause the selected placements.',{exact:true}).check();
  await pause.getByRole('button',{name:'Pause promotion',exact:true}).click();
  await page.waitForURL(/\/admin\/promotions\/$/);
  for(const id of [home,directory,detail]) {
    const result=await request.get('/api/admin/promotions/'+id+'/',{headers});
    expect((await result.json()).promotion.status).toBe('paused');
  }
});

test('mobile registry editor synchronizes JSON, previews unsaved changes and saves the public listing',async ({page,context,request})=>{
  test.skip(!local,'Requires an isolated D1 listing and fixture session');
  test.setTimeout(50_000);
  await page.setViewportSize({width:360,height:850});
  await authenticated(context);
  const headers={Cookie:session,Origin:origin};
  const {csrf}=await (await request.get('/api/admin/session/',{headers})).json();
  const id='mobile-registry-json';
  const tools=length=>Array.from({length},(_,index)=>({name:'demo_tool_'+index,description:'Documented synthetic tool '+index}));
  const candidate={id,name:'JSON editing fixture',description:'Original public description',category:'Other',author:'Fixture',
    github_url:'https://github.com/example/mobile-registry-json',tags:['fixture'],
    details:{transport:'stdio',documentationUrl:'https://example.org/docs',installations:[{title:'Local fixture',config:{command:'synthetic-mcp'}}],
      tools:tools(7),prerequisites:['Synthetic setup'],security:['Synthetic data only']}};
  const initial=await request.post('/api/admin/servers/',{headers,data:{...candidate,action:'create',reason:'Browser JSON draft',csrf}});
  expect(initial.ok()).toBeTruthy();
  const {data:{version}}=await initial.json();
  const publication=await request.post('/api/admin/servers/'+id+'/',{headers,data:{action:'publish',confirm:'yes',version,reason:'Browser fixture publication',csrf}});
  expect(publication.ok()).toBeTruthy();
  await page.goto('/admin/servers/'+id+'/');
  await page.locator('summary',{hasText:/^Advanced JSON editor$/}).click();
  const json=page.getByRole('textbox',{name:'Listing JSON',exact:true});
  const exported=JSON.parse(await json.inputValue());
  expect(exported.details.tools).toHaveLength(7);
  exported.details.tools=tools(15);
  exported.details.customFixture={value:42};
  exported.description='JSON-updated description';
  await json.fill(JSON.stringify(exported));
  await page.getByRole('button',{name:'Load JSON into structured fields',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Description',exact:true})).toHaveValue(exported.description);
  await expect(page.getByLabel('Use JSON instead of structured fields')).toBeChecked();
  await page.getByRole('textbox',{name:'Description',exact:true}).fill('Synced structured description');
  await page.getByRole('button',{name:'Load structured values into JSON',exact:true}).click();
  await expect(json).toHaveValue(/Synced structured description/);
  expect(JSON.parse(await json.inputValue()).details.customFixture).toEqual({value:42});
  await page.getByRole('button',{name:'Validate listing',exact:true}).click();
  await expect(page.getByText('Validation and duplicate checks passed for the current edits.')).toBeVisible();
  const [popup]=await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button',{name:'Preview unsaved listing',exact:true}).click(),
  ]);
  await expect(popup.getByText(/Unsaved listing changes/)).toBeVisible();
  await expect(popup.getByRole('link',{name:/Explore tools \(15\)/})).toBeVisible();
  await expect(popup.getByText('Synced structured description',{exact:true}).first()).toBeVisible();
  await popup.close();
  const before=await request.get('/servers/'+id);
  expect(await before.text()).toContain('Explore tools (7)');
  await page.getByLabel('Reason',{exact:true}).first().fill('Update listing through the JSON editor');
  await page.getByLabel('Apply these edits to the public listing.').check();
  const [response]=await Promise.all([
    page.waitForResponse(res=>res.url().endsWith('/api/admin/servers/'+id+'/')&&res.request().method()==='POST'),
    page.waitForEvent('framenavigated',{predicate:frame=>frame===page.mainFrame()}),
    page.getByRole('button',{name:'Save changes',exact:true}).click(),
  ]);
  expect(response.status()).toBe(200);
  await page.waitForLoadState('domcontentloaded');
  const after=await request.get('/servers/'+id);
  expect(await after.text()).toContain('Explore tools (15)');
  expect(await after.text()).toContain('Synced structured description');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
