import { toolControlsScript, toolControlsTag } from '../listing-tools.js';
import { isSlug } from '../registry.js';
import { failureReference } from './diagnostics.js';
import { assertVersion, version } from './audit.js';
import { beginOAuth, changeSession, configuration, finishOAuth, rateLimit, requireCsrf, requireOrigin, sessionFor } from './auth.js';
import { AdminError, body, e, hardened, methodNotAllowed, redirect, invalid } from './http.js';
import { activityPage, changePreview, importPage, listingEditor, login, overview, pageNumber, promotionsPage, registryForm, registryList, settingsPage,
  shell, sponsorsPage, submissionPage, submissionsList } from './pages.js';
import { editPromotion, getPromotion } from './promotions.js';
import { createImportedDrafts, editListingCandidate, editServer, listingDocument, listServers, prepareImport, protectedDetails, publicServer, serverRow } from './servers.js';
import { editSponsor, sponsorRow } from './sponsors.js';
import { checkEditableCandidate, displaySubmission, listSubmissions, reviewAction, reviewDuplicate, reviewRow, retryIssue,
  savedCandidateRevision, savedSubmissionPreview } from './submissions.js';
import { assertNoDuplicate } from './duplicates.js';
import { assertPublicationReady } from './publication.js';
import { object, options, parsed } from './validation.js';
import { renderListing } from '../../functions/servers/[id].js';

const wantsJson = request => request.headers.get('Content-Type')?.startsWith('application/json') ||
  request.headers.get('Accept')?.includes('application/json');
const notFound = () => { throw new AdminError(404,'Page not found.'); };
const issueNumber = id => /^[1-9][0-9]{0,8}$/.test(id || '') ? Number(id) : notFound();
async function privateListing(row,back,previewLabel='Saved listing') {
  const html=renderListing(publicServer(row),{privatePreview:true,back,previewLabel});
  const style=html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const hash=async value=>btoa(String.fromCharCode(...new Uint8Array(
    await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))));
  const headers={'Content-Type':'text/html; charset=utf-8','X-FreeMCP-Preview-Style':await hash(style)};
  if (html.includes(toolControlsTag)) headers['X-FreeMCP-Preview-Script']=await hash(toolControlsScript);
  return new Response(html,{headers});
}
const syncActions=['sync-json','sync-structured'];
function syncInput(data) {
  const useJson=data.action==='sync-json';
  return {...data,useAdvanced:useJson?'yes':undefined,candidateJson:useJson?data.candidateJson:undefined};
}
function syncResult(row, baseline, lockedId) {
  const document=listingDocument(row);
  const structured=listingEditor(document,{lockedId,keepTransport:true});
  const details=document.details;
  const before=baseline.details;
  if (JSON.stringify(details.review?.sharedEndpoints)!==JSON.stringify(before.review?.sharedEndpoints)) {
    document.sharedEndpoints=details.review?.sharedEndpoints??{};
  }
  for (const key of Object.keys(details).filter(protectedDetails)) delete details[key];
  for (const key of Object.keys(before).filter(protectedDetails)) details[key]=before[key];
  const removed=Object.keys(before).filter(key=>!protectedDetails(key)&&!Object.hasOwn(details,key));
  if (removed.length) document.removeDetails=removed;
  return Response.json({document,structured});
}

async function page(config,session,env,pathname,params) {
  const parts=pathname.split('/').slice(2,-1);
  const [area,id] = parts;
  if (parts.length>2) return notFound();
  let title, content;
  switch (area) {
    case undefined: title='Overview'; content=await overview(config,env); break;
    case 'servers':
      title='Registry';
      if (id && !isSlug(id)) return notFound();
      if (id && id!=='new' && params.get('preview')==='1') {
        const row=await serverRow(config.db,id);
        if (!row) return notFound();
        return privateListing(row,'/admin/servers/'+id+'/');
      }
      content=!id?await registryList(config,params):await registryForm(config,session,id==='new'?null:id);
      break;
    case 'import': title='Import candidates'; if (id) return notFound(); content=importPage(session); break;
    case 'submissions':
      title='Submissions';
      if (id&&params.has('preview')) {
        const number=issueNumber(id), revision=params.get('preview');
        const row=await savedSubmissionPreview(config,number,revision);
        return privateListing(row,'/admin/submissions/'+number+'/#candidate','Saved candidate revision '+revision.slice(0,12));
      }
      content=id?await submissionPage(config,session,issueNumber(id),params,env):await submissionsList(config,params,env);
      break;
    case 'promotions': title='Promotions'; if (id) return notFound(); content=await promotionsPage(config,session,params); break;
    case 'sponsors': title='Sponsorships'; if (id) return notFound(); content=await sponsorsPage(config,session); break;
    case 'activity': title='Activity'; if (id) return notFound(); content=await activityPage(config,session,env,params); break;
    case 'settings': title='Settings'; if (id) return notFound(); content=await settingsPage(config,session,env); break;
    default: return notFound();
  }
  if (!content) return notFound();
  return shell(config,session,title,content,pathname);
}

async function api(config,session,env,request,pathname,params) {
  const {diagnostics}=config;
  const parts=pathname.split('/').slice(3,-1);
  if (parts.length>2) return notFound();
  const [area,id] = parts;
  const read = request.method==='GET';
  const getAllowed = ['servers','submissions','promotions','sponsors','session'].includes(area);
  const postAllowed = ['servers','submissions','promotions','sponsors','session','outbox','import'].includes(area);
  if (!getAllowed && !postAllowed) return notFound();
  if (read && !getAllowed || !read && (request.method!=='POST'||!postAllowed)) {
    return methodNotAllowed(...(getAllowed?['GET']:[]),...(postAllowed?['POST']:[]));
  }
  if (read) {
    switch (area) {
      case 'session': if (id) return notFound(); return Response.json({actor:session.actor,login:session.login,csrf:session.csrf,expiresAt:session.expires_at});
      case 'servers': {
        if (!id) return Response.json(await listServers(config.db,params));
        const row=await serverRow(config.db,id);
        if (!row) return notFound();
        return Response.json({listing:publicServer(row),version:await version(row)});
      }
      case 'submissions': {
        if (!id) return Response.json(await listSubmissions(pageNumber(params),env.ADMIN_GITHUB_REVIEW_TOKEN,config,params.get('state')));
        const number=issueNumber(id), row=await reviewRow(config.db,number);
        const evidence=await displaySubmission(config,number,row,{commentsPage:pageNumber(params),readme:true,readToken:env.ADMIN_GITHUB_REVIEW_TOKEN,refresh:params.get('refresh')==='1'});
        return Response.json({evidence,duplicate:await reviewDuplicate(config,evidence,row),
          review:row && {status:row.status,sourceCommit:row.source_commit,serverId:row.server_id,revision:await savedCandidateRevision(row)},version:await version(row)});
      }
      case 'promotions': {
        if (!id) return Response.json((await config.db.prepare('SELECT * FROM promotions ORDER BY id LIMIT 25 OFFSET ?').bind((pageNumber(params)-1)*25).all()).results);
        const row=await getPromotion(config.db,id);
        if (!row) return notFound();
        return Response.json({promotion:row,version:await version(row)});
      }
      case 'sponsors': {
        if (!id) return Response.json((await config.db.prepare('SELECT * FROM sponsorships ORDER BY tier').all()).results);
        if (!['gold','diamond','platinum'].includes(id)) return notFound();
        const row=await sponsorRow(config.db,id);
        return Response.json({sponsor:row,version:await version(row)});
      }
      default: return notFound();
    }
  }
  diagnostics.stage='origin';
  requireOrigin(config,request);
  diagnostics.stage='request-body';
  const data=await body(request);
  diagnostics.stage='csrf';
  requireCsrf(session,request.headers.get('X-CSRF-Token') || data.csrf);
  diagnostics.stage='rate-limit';
  await rateLimit(config,session.actor,'mutation',60,60);
  diagnostics.stage='dispatch';
  const result=(location,data)=>wantsJson(request)?Response.json({location,data}):redirect(location);
  switch (area) {
    case 'servers': {
      if (id && !isSlug(id) || (!id && !['create','preview-listing','validate-listing',...syncActions].includes(data.action)) || id && data.action==='create') return notFound();
      if (['preview-listing','validate-listing',...syncActions].includes(data.action)) {
        const prior=id?await serverRow(config.db,id):null;
        if (id && !prior) return notFound();
        await assertVersion(prior,data.version);
        const input=syncActions.includes(data.action)?syncInput(data):data;
        const proposed=editListingCandidate(input,prior);
        if (syncActions.includes(data.action)) return syncResult(proposed,listingDocument(prior),id);
        if (data.action==='validate-listing') {
          assertPublicationReady(proposed);
          await assertNoDuplicate(config.db,proposed,Boolean(prior));
          return Response.json({ready:true,id:proposed.id});
        }
        return privateListing(proposed,id?'/admin/servers/'+id+'/':'/admin/servers/new/','Unsaved listing changes');
      }
      if (data.action==='preview-edit' && id) {
        const current=await serverRow(config.db,id);
        if (!current) return notFound();
        await assertVersion(current,data.version);
        const proposed=editListingCandidate(data,current);
        return shell(config,session,'Review proposed edits',await changePreview(session,current,proposed,data),'/admin/servers/'+id+'/');
      }
      if (data.reviewed !== undefined) {
        const reviewed=parsed(data.reviewed,'reviewed edits');
        if (!object(reviewed)) invalid('Expected reviewed edit values.');
        for (const key of ['name','description','category','author','github_url','stars','tags','summary','documentationUrl',
          'listingForm','reviewStatus','reviewCommit','reviewDate','reviewNotes','reviewIndependent','reviewRuntimeEvidence','editorialReview','clearImplementationKey','transport','transports','documentationUrls','pricing','serviceDependencies','implementationKey','installations','tools','endpoints','prerequisites','security','sharedEndpoints','confirmSharedEndpoints','useAdvanced','candidateJson','baseJson']) {
          if (Object.hasOwn(reviewed,key)) data[key]=reviewed[key];
        }
      }
      const row=await editServer(config,session.actor,id,data);
      return result('/admin/servers/'+row.id+'/',{id:row.id,version:await version(row)});
    }
    case 'submissions': {
      const number=issueNumber(id);
      if (['save-candidate','restore-candidate-review','preview-candidate','validate-candidate','approved','publish','clarification','rejected'].includes(data.action)) {
        diagnostics.operation='submission.'+data.action;
      }
      if (['preview-candidate','validate-candidate',...syncActions].includes(data.action)) {
        const row=await checkEditableCandidate(config,number,syncActions.includes(data.action)?syncInput(data):data);
        const back='/admin/submissions/'+number+'/#candidate';
        if (syncActions.includes(data.action)) return syncResult(row.row,row.baseline,row.linked?.id);
        if (data.action==='preview-candidate') return privateListing(row,back,'Unsaved candidate changes');
        return wantsJson(request)?Response.json({ready:true,id:row.id}):shell(config,session,'Candidate validation',
          `<section class="panel"><h1>Candidate validation passed</h1><p>Publication fields and live duplicate checks passed. Save the candidate before approval.</p><a href="${e(back)}">Return to candidate</a></section>`,'/admin/submissions/');
      }
      const review=await reviewAction(config,session.actor,number,data,env);
      return result(review.serverId?'/admin/servers/'+review.serverId+'/':'/admin/submissions/'+number+'/',review);
    }
    case 'import': {
      if (id) return notFound();
      const action=options(data.action,['validate','create'],'import action');
      const items=await prepareImport(config.db,data.input);
      if (action==='validate') return wantsJson(request)?Response.json({items}):shell(config,session,'Import candidates',importPage(session,typeof data.input==='string'?data.input:JSON.stringify(data.input),items),'/admin/import/');
      const selection=data.selection??items.filter(({index})=>data['candidate_'+index]==='yes').map(({index})=>index);
      const outcomes=await createImportedDrafts(config,session.actor,items,selection,data);
      return wantsJson(request)?Response.json({outcomes}):shell(config,session,'Import results',importPage(session,'',null,outcomes),'/admin/import/');
    }
    case 'promotions': {
      if (id && !isSlug(id) || (!id && data.action!=='create') || id && data.action==='create') return notFound();
      const ids=await editPromotion(config,session.actor,id,data);
      return result(ids.length===1?'/admin/promotions/?id='+encodeURIComponent(ids[0]):'/admin/promotions/',{ids});
    }
    case 'sponsors':
      if (!id) return notFound();
      await editSponsor(config,session.actor,id,data);
      return result('/admin/sponsors/',{tier:id});
    case 'outbox':
      if (!/^[A-Za-z0-9_-]{43}$/.test(id||'') || data.action!=='retry') return notFound();
      return result('/admin/activity/',await retryIssue(config,env,session.actor,id,data.reason));
    case 'session':
      if (id) return notFound();
      options(data.action,['rotate','logout','revoke'],'session action');
      if (data.action==='revoke' && data.confirm!=='yes') invalid('Confirm revocation of all sessions.');
      return changeSession(config,session,data.action);
    default: return notFound();
  }
}

export async function admin(context) {
  const { request,env }=context;
  const url=new URL(request.url);
  const path=url.pathname.endsWith('/')?url.pathname:url.pathname+'/';
  const isApi=path.startsWith('/api/admin/');
  let config,session,response,reference;
  const diagnostics={operation:isApi?'admin-api':'admin-page',stage:'configuration'};
  try {
    config=configuration(env,request);
    config.diagnostics=diagnostics;
    diagnostics.stage='authentication';
    if (path==='/admin/oauth/start/') {
      response=request.method==='POST'?await beginOAuth(config,request):methodNotAllowed('POST');
    } else if (url.pathname==='/admin/oauth/callback/') {
      response=request.method==='GET'?await finishOAuth(config,request):methodNotAllowed('GET');
    } else {
      session=await sessionFor(config,request);
      if (path==='/admin/login/') {
        response=request.method!=='GET'?methodNotAllowed('GET'):session?redirect('/admin/'):login(config);
      } else if (!session) {
        response=isApi?Response.json({error:'Sign-in required.'},{status:401}):request.method==='GET'?redirect('/admin/login/'):new Response('Sign-in required.',{status:401});
      } else {
        diagnostics.stage='dispatch';
        response=isApi?await api(config,session,env,request,path,url.searchParams)
          :request.method==='GET'?await page(config,session,env,path,url.searchParams):methodNotAllowed('GET');
      }
    }
  } catch (error) {
    const handled=error instanceof AdminError;
    const status=handled?error.status:503;
    const message=handled?error.message:'Administration is temporarily unavailable.';
    if (!handled) reference=failureReference(error,diagnostics);
    response=isApi&&(!config||wantsJson(request)||request.method==='GET')
      ?Response.json({error:message,...(handled&&error.issues?{issues:error.issues}:{})},{status})
      :shell(config||{},session,'Administration',`<section class="panel"><h1>${e(message)}</h1>${reference?`<p>Reference ${reference}</p>`:''}<p><a href="/admin/">Return to administration</a></p></section>`,path,status);
  }
  const result=hardened(response,{oauth:path==='/admin/login/',oauthEndpoint:path.startsWith('/admin/oauth/')});
  if (reference) result.headers.set('X-FreeMCP-Error-Reference',reference);
  return result;
}
