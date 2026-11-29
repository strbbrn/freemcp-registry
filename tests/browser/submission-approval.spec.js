import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { admin } from '../../lib/admin/router.js';
import { digest, token } from '../../lib/admin/crypto.js';
import { version } from '../../lib/admin/audit.js';
import { reviewRow, savedCandidateRevision, submission } from '../../lib/admin/submissions.js';
import { issueContent } from '../../src/lib/submission.mjs';
import { adminFixture, preview } from '../fixtures/admin-db.js';
import { largeCandidate, number, repository } from '../fixtures/large-candidate.js';

test('the browser sends explicit confirmation and approval enforces GitHub eligibility',async ({page,context})=>{
  const {sqlite,config,env}=adminFixture();
  const originalFetch=globalThis.fetch;
  const sha='b'.repeat(40);
  const editor='/admin/submissions/'+number+'/';
  const endpoint='/api'+editor;
  const localIssue={number,title:'[MCP Submission] Browser approval fixture',state:'closed',locked:false,
    body:issueContent({repository,name:'Approval fixture',category:'Other',description:'Browser approval fixture',
      transport:'stdio',docs:repository+'#readme',installation:'fixture',permissions:'Use local test data'},[])};
  const direct=(path,opts={})=>admin({env,request:new Request(preview+path,opts)});
  globalThis.fetch=async(input,init)=>{
    const url=new URL(input);
    expect(url.origin).toBe('https://api.github.com');
    expect(init.method).toBe('GET');
    if (url.pathname.endsWith('/issues/'+number)) return Response.json(localIssue);
    if (url.pathname.endsWith('/comments')) return Response.json([]);
    if (url.pathname.endsWith('/readme')) return new Response(null,{status:404});
    if (url.pathname.endsWith('/commits/main')) return Response.json({sha});
    if (url.pathname.endsWith('/large-synthetic-candidate')) {
      return Response.json({id:101,full_name:'example/large-synthetic-candidate',default_branch:'main'});
    }
    throw Error('Unexpected fixture upstream request');
  };
  try {
    const now=Math.floor(Date.now()/1000), raw=token();
    sqlite.prepare('INSERT INTO admin_sessions VALUES(?,?,?,?,?,?)').run(
      await digest(config.secret+'\nsession\n'+raw),'12345','fixture','preview',now+1200,now+2400);
    const headers={Cookie:'__Host-freemcp-admin='+raw,Origin:preview,'Content-Type':'application/json'};
    const {csrf}=await (await direct('/api/admin/session/',{headers})).json();
    const draft=largeCandidate();
    draft.details.editorialReview={status:'source',commit:sha,date:'2026-01-01'};
    const evidence=await submission(number,{config});
    const save=await direct(endpoint,{method:'POST',headers,body:JSON.stringify({
      action:'save-candidate',version:await version(null),fingerprint:evidence.fingerprint,csrf,reason:'Prepare fixture',candidate:draft,
    })});
    expect(save.status,await save.text()).toBe(200);
    await context.addCookies([{name:'__Host-freemcp-admin',value:raw,url:preview+'/',secure:true,httpOnly:true,sameSite:'Lax'}]);
    const script=await readFile(new URL('../../public/admin-ui.js',import.meta.url),'utf8');
    await page.route(preview+'/**',async route=>{
      const request=route.request();
      const path=new URL(request.url()).pathname;
      if (path==='/admin-ui.js') return route.fulfill({contentType:'text/javascript',body:script});
      if (!path.startsWith('/admin/')&&!path.startsWith('/api/admin/')) return route.fulfill({status:404});
      const result=await admin({env,request:new Request(request.url(),{
        method:request.method(),headers:await request.allHeaders(),body:request.postDataBuffer(),
      })});
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()});
    });
    await page.goto(preview+editor);
    const approval=page.locator('#approval');
    const approve=approval.getByRole('button',{name:'Approve candidate'});
    const closedMessage='This GitHub issue is closed and has no linked listing in this environment. First-time approval requires an open issue.';
    await expect(approval.getByText(closedMessage)).toBeVisible();
    await expect(approve).toHaveCount(0);

    const saved=await reviewRow(config.db,number);
    const decision={action:'approved',version:await version(saved),revision:await savedCandidateRevision(saved),
      fingerprint:evidence.fingerprint,csrf,reason:'Fixture approval check'};
    const sendDecision=data=>direct(endpoint,{method:'POST',headers,body:JSON.stringify(data)});
    const missing=await sendDecision(decision);
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe('Select the approval confirmation checkbox before approving.');
    const closed=await sendDecision({...decision,confirm:'yes'});
    expect(closed.status).toBe(400);
    expect((await closed.json()).error).toBe(closedMessage);
    expect((await reviewRow(config.db,number)).status).toBe('clarification');

    localIssue.state='open';
    await page.getByRole('link',{name:'Refresh GitHub evidence'}).click();
    await expect(approval.getByText('GitHub evidence changed. Review it and save the candidate again.')).toBeVisible();
    await expect(approve).toHaveCount(0);
    const candidate=page.locator('#candidate');
    await candidate.getByLabel('Reason',{exact:true}).fill('Save candidate with refreshed evidence');
    await candidate.getByRole('button',{name:'Save candidate draft'}).click();
    await expect(approve).toBeVisible();

    const form=approval.locator('form').filter({has:page.getByRole('button',{name:'Approve candidate'})});
    const confirmation=form.getByLabel('Approve the saved candidate and its reviewed source.');
    await expect(confirmation).not.toBeChecked();
    await form.getByLabel('Reason',{exact:true}).fill('Review confirmed in Chromium');
    expect(await form.evaluate(element=>element.checkValidity())).toBe(false);
    await confirmation.check();
    const submitted=request=>request.url()===preview+endpoint&&request.method()==='POST';
    const sent=page.waitForRequest(submitted);
    const completed=page.waitForResponse(response=>submitted(response.request()));
    await approve.click();
    expect(new URLSearchParams((await sent).postData()).getAll('confirm')).toEqual(['yes']);
    expect((await completed).status()).toBe(200);
    await expect(page.getByRole('button',{name:'Publish listing'})).toBeVisible();
    expect((await reviewRow(config.db,number)).status).toBe('approved');
  } finally {
    globalThis.fetch=originalFetch;
    sqlite.close();
  }
});
