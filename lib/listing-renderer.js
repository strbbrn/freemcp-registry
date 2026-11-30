import { renderTools, toolsHaveDisclosure, toolsHaveSearch, toolControlsTag, toolStyles } from './listing-tools.js';
import { documentedInstallations, listingSetupPrompt } from './listing-setup-prompt.js';
import { publicListingReview } from './listing-review.js';
import { installationSpecs } from './admin/transport.js';
import { lifecycleDisplay } from '../public/lifecycle-display.js';
import { registryLifecycle, storedRepositoryStatus } from './lifecycle.js';
import { resolveTransport, transportLabels } from './admin/transport.js';
import { ARD_PATH, breadcrumbs, directoryPath, escapeHtml as esc, jsonLd, listingPath, metadata, safeHttps, schema, serializeJson } from './seo.js';

const list = value => Array.isArray(value) ? value : [];
const fallback = (url, name) => `<div class="notice"><strong>Installation not yet verified</strong><p>FreeMCP has not verified installation commands for ${esc(name)}. Follow the maintainer's instructions to obtain the actual executable, arguments, environment variables and supported clients.</p>${url ? `<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">Read maintainer documentation</a>` : ''}<ol><li>Review the upstream README and prerequisites.</li><li>Install the runtime and dependencies specified by the maintainer.</li><li>Configure the MCP client using its documented format.</li><li>Grant only the minimum required permissions.</li><li>Restart the client and verify the server connects.</li></ol></div>`;

const publicPromotion = slot => `<aside data-detail-promo="${slot}" aria-label="FreeMCP promotions" hidden><div class="dp-card" data-theme="violet"><div class="dp-inner"><div class="dp-top"><span class="dp-sponsored">FreeMCP promotion</span><span class="dp-eyebrow"></span></div><h2 class="dp-title"></h2><p class="dp-desc"></p><a class="dp-link" target="_blank" rel="noopener noreferrer sponsored"></a></div><div class="dp-controls"><span class="dp-counter"></span><button class="dp-next" type="button" aria-label="Next promotion">→</button></div></div></aside>`;

export function renderListing(s,{path=listingPath(s.id),related=[],privatePreview=false,submissionPreview=false,theme='dark',back='/admin/servers/',previewLabel='Saved listing'}={}) {
 const preview=privatePreview||submissionPreview;
 if (submissionPreview) related=[];
 const stars=submissionPreview?(s.stars??'Unverified'):s.stars;
 const transport=submissionPreview?resolveTransport(s.details).modes.map(mode=>transportLabels[mode]).join(', '):'';
 const promotion = slot => preview ? '' : publicPromotion(slot);
 const { details: d, tags } = s;
 const storedStatus = storedRepositoryStatus(d);
 const registryArchived = registryLifecycle(d, storedStatus) === 'archived';
 const lifecycle = lifecycleDisplay(registryArchived, storedStatus, Boolean(storedStatus));
 const repo = safeHttps(s.github_url);
 const review=publicListingReview(submissionPreview?undefined:d.editorialReview,s.github_url);
 const reviewHtml=`<dt>Review status</dt><dd><strong>${esc(review.label)}</strong><p class="muted">${esc(review.scope)} Reviews cover the listed revision only and provide no safety guarantee or security certification.</p></dd>${review.commit?
  `<dt>Review date</dt><dd><time datetime="${esc(review.date)}">${esc(review.date)}</time></dd><dt>Reviewed commit</dt><dd><a href="${esc(review.commitUrl)}" rel="noopener noreferrer"><code>${esc(review.commit)}</code></a></dd>`:''}`;
 const docs = safeHttps(d.documentationUrl) || repo;
 const installations = documentedInstallations(d);
 const tools = list(d.tools).filter(t => t && typeof t === 'object' && typeof t.name === 'string' && t.name.trim());
 const supportedClients = [...new Set(installations.map(x => String(x.client || '').trim()).filter(x => x && !/^(generic|any|unknown|mcp client)$/i.test(x)))].slice(0,12);
 const prerequisites = list(d.prerequisites).filter(x=>typeof x==='string'&&x.trim()).slice(0,30);
 const prerequisitesHtml = prerequisites.length ? '<section class="panel" id="prerequisites"><h2 class="panel-head">Before you install</h2><div class="panel-body"><ul>'+prerequisites.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div></section>' : '';
 const additionalDocs=[...new Set(list(d.documentationUrls).map(safeHttps).filter(url=>url && url!==docs))];
 const services=list(d.serviceDependencies).filter(value=>typeof value==='string'&&value.trim()).slice(0,20);
 const pricing=typeof d.pricing==='string'?d.pricing.trim():'';
 const serviceHtml=services.length||pricing?`<section class="panel" id="service-requirements"><h2 class="panel-head">Pricing and services</h2><div class="panel-body">${pricing?'<p>'+esc(pricing)+'</p>':''}
  ${services.length?'<ul>'+services.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':''}</div></section>`:'';
 const docsHtml=additionalDocs.length?`<section class="panel" id="more-documentation"><h2 class="panel-head">More documentation</h2><div class="panel-body"><ul>${additionalDocs
  .map(link=>'<li><a href="'+esc(link)+'" rel="noopener noreferrer">'+esc(link)+'</a></li>').join('')}</ul></div></section>`:'';
 const interactiveTools=!submissionPreview&&toolsHaveDisclosure(tools);
 const searchableTools=toolsHaveSearch(tools,submissionPreview);
 const toolsHtml=renderTools(tools,searchableTools);
 const installHtml = installations.length ? installations.map((x,i) => {
  const legacy=installationSpecs(x.config).some(spec=>Object.hasOwn(spec,'localEndpoint'));
  const guidance=legacy?'<p class="muted">FreeMCP connection example. Follow the maintainer’s instructions to configure your client.</p>':'';
  const copy=preview?'':`<button type="button" data-copy="install-${i}">${legacy?'Copy example JSON':'Copy configuration'}</button>`;
  return `<article class="install"><h3>${esc(x.title || 'Installation')}</h3><p class="muted">${esc(x.client || 'MCP client')}${x.os ? ' · '+esc(x.os) : ''}</p>${guidance}<pre><code id="install-${i}">${esc(JSON.stringify(x.config,null,2))}</code></pre><p>${esc(x.notes || '')}</p>${copy}</article>`;
 }).join('') : fallback(docs,s.name);
 const setupPromptHtml = preview ? '' : `<section class="setup-prompt" aria-labelledby="setup-prompt-heading">
  <div class="setup-prompt-actions">
   <div><h3 id="setup-prompt-heading">Set up with your AI agent</h3>
    <p class="muted setup-prompt-guidance">Copy this prompt into your preferred AI agent for guided installation and configuration.</p>
    <ul class="setup-agent-labels" role="list" aria-label="Example AI agents"><li class="tag">Codex</li><li class="tag">Claude Code</li><li class="tag">GitHub Copilot</li></ul>
   </div>
   <button type="button" data-copy="setup-prompt-text">Copy setup prompt</button><span class="muted" id="setup-prompt-status" role="status"></span>
  </div>
  <details id="setup-prompt-preview"><summary>Preview setup prompt</summary><pre><code id="setup-prompt-text">${esc(listingSetupPrompt(s))}</code></pre></details>
 </section>`;
 const relatedHtml = related.length ? '<section class="panel" id="related"><h2 class="panel-head">Explore similar servers</h2><div class="panel-body"><div class="related-grid">'+related.map(x=>'<a class="related-item" href="/servers/'+encodeURIComponent(x.id)+'"><strong>'+esc(x.name)+'</strong><span>'+esc(x.description)+'</span></a>').join('')+'</div></div></section>' : '';
 const meta = metadata({ title: s.name + ' — FreeMCP', description: s.description, path });
 const listingUrl = meta.canonical;
 const structuredData = schema('WebPage', {
  name: s.name, description: s.description, url: listingUrl,
  breadcrumb: breadcrumbs([['FreeMCP', '/'], ['MCP servers', '/servers/'], [s.name, path]]),
  mainEntity: {
   '@type': 'SoftwareApplication', name: s.name, description: s.description,
   applicationCategory: s.category, ...(repo ? { sameAs: repo } : {}),
  },
 });
 const badgeImageUrl = 'https://freemcp.in/badges/listed.svg';
 const badgeMarkdown = '[![Listed on FreeMCP](' + badgeImageUrl + ')](' + listingUrl + ')';
 const badgeHtml = '<section class="panel" id="freemcp-badge"><h2 class="panel-head">Listed on FreeMCP badge</h2><div class="panel-body"><p>Maintaining this MCP server? Add this optional badge to your GitHub README so visitors can find its FreeMCP listing. Listing is not a security certification or independent verification.</p><p><a href="' + esc(listingUrl) + '"><img src="' + esc(badgeImageUrl) + '" alt="MCP — Listed on FreeMCP" loading="lazy" width="224" height="36"></a></p><pre><code id="freemcp-badge-markdown">' + esc(badgeMarkdown) + '</code></pre><button type="button" data-copy="freemcp-badge-markdown">Copy README badge</button></div></section>';
 const security = list(d.security).length ? '<ul>'+list(d.security).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>' : '<p>Review the maintainer\'s permissions, required credentials and security guidance before enabling this server.</p>';
 const html = `<!doctype html><html lang="en" data-theme="${submissionPreview&&theme==='light'?'light':'dark'}"><head><meta charset="utf-8">${submissionPreview?`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`:''}<meta name="viewport" content="width=device-width,initial-scale=1${privatePreview?',viewport-fit=cover':''}">${preview?'<meta name="robots" content="noindex,nofollow,noarchive">':`<meta name="description" content="${esc(meta.description)}"><link rel="canonical" href="${esc(listingUrl)}"><link rel="ard" href="${ARD_PATH}"><meta property="og:type" content="website"><meta property="og:title" content="${esc(meta.title)}"><meta property="og:description" content="${esc(meta.description)}"><meta property="og:url" content="${esc(listingUrl)}"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(meta.title)}"><meta name="twitter:description" content="${esc(meta.description)}">${jsonLd(structuredData)}`}${preview?`<title>${submissionPreview?'Submission':'Private listing'} preview · FreeMCP</title>`:`<title>${esc(meta.title)}</title>`}${submissionPreview?'':'<link rel="icon" type="image/svg+xml" href="/favicon.svg">'}${preview?'':'<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">'}<style>:root{color-scheme:dark;--bg:#0b0d12;--surface:#151922;--border:#303644;--text:#f4f5f8;--muted:#a5aebb;--accent:#98a7ff}html[data-theme=light]{color-scheme:light;--bg:#f8f9fc;--surface:#fff;--border:#dce1e9;--text:#18202d;--muted:#586579;--accent:#3c4fca}*[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.65 Inter,system-ui,sans-serif}a{color:var(--accent)}a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}.site-header{border-bottom:1px solid var(--border);position:sticky;top:0;background:var(--bg);z-index:2}.nav{max-width:1160px;margin:auto;min-height:66px;padding:0 20px;display:flex;justify-content:space-between;align-items:center;gap:20px}.brand{font-size:19px;font-weight:800;letter-spacing:-.05em;color:var(--text);text-decoration:none}.brand span{color:var(--accent)}.nav-actions{display:flex;align-items:center;gap:12px}.theme-toggle{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:9px 12px;color:var(--text);cursor:pointer}.submit-link{background:var(--text);color:var(--bg);border-radius:8px;padding:10px 14px;text-decoration:none;font-size:12px;font-weight:700}.nav a:not(.brand){font-size:12px;color:var(--muted);text-decoration:none}.container{max-width:1160px;margin:auto;padding:32px 20px 100px}.breadcrumb{font-size:12px;color:var(--muted);margin-bottom:25px}.breadcrumb a{text-decoration:none}.hero{display:flex;align-items:flex-start;gap:17px}.mark{flex:0 0 56px;height:56px;display:grid;place-items:center;border:1px solid var(--border);background:var(--surface);border-radius:12px;color:var(--accent);font-size:25px;font-weight:800}.hero-main{min-width:0;flex:1}.meta{display:flex;flex-wrap:wrap;align-items:center;gap:9px;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.07em;font-weight:700}.badge{border:1px solid #b98b50;color:#f3c887;border-radius:5px;padding:2px 8px;text-transform:none;letter-spacing:0}.hero h1{font-size:clamp(27px,4vw,40px);letter-spacing:-.04em;line-height:1.2;margin:7px 0}.hero p{color:var(--muted);margin:0;max-width:790px}.hero-actions{display:flex;gap:10px;flex-wrap:wrap;margin:20px 0 0}.button,button{display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text);padding:9px 13px;font:600 12px Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer}.button.primary{background:var(--text);color:var(--bg);border-color:var(--text)}button:hover,.button:hover{border-color:var(--accent)}.notice{border:1px solid #a07739;border-radius:9px;background:#261f15;padding:15px 18px;margin:20px 0;color:#f3d8ad}.notice p{margin:5px 0 0}.notice a{color:#f3d8ad}.content{display:grid;grid-template-columns:minmax(0,1fr) 275px;gap:28px;margin-top:32px}.main-column,.side-column{min-width:0}.panel{border:1px solid var(--border);border-radius:10px;background:var(--surface);margin-bottom:18px;overflow:hidden}.panel-head{margin:0;padding:14px 19px;border-bottom:1px solid var(--border);font-size:13px;font-weight:800}.panel-body{padding:19px}.panel-body>p:first-child{margin-top:0}.panel-body>p:last-child{margin-bottom:0}.muted{color:var(--muted)}.tag{display:inline-block;padding:4px 9px;margin:4px 5px 4px 0;border:1px solid var(--border);border-radius:5px;color:var(--muted);font-size:11px}.install{padding:0 0 18px;margin:0 0 18px;border-bottom:1px solid var(--border)}.install:last-child{padding-bottom:0;margin-bottom:0;border-bottom:0}.install h3{font-size:14px;margin:0 0 4px}.install .muted{font-size:12px;margin:0 0 12px}pre{overflow:auto;max-width:100%;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:15px;font-size:12px;line-height:1.55}code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}.install button{margin-top:5px}.install p{overflow-wrap:anywhere}.facts{margin:0}.facts dt{color:var(--muted);font-size:11px;margin:15px 0 2px}.facts dt:first-child{margin-top:0}.facts dd{margin:0;overflow-wrap:anywhere;font-size:13px}.facts dd a{word-break:break-all}.panel ul,.panel ol{padding-left:20px}.panel li{margin:7px 0}.site-footer{border-top:1px solid var(--border);color:var(--muted);font-size:12px;padding:25px 20px}.footer-inner{max-width:1200px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.footer-inner a{color:inherit;text-decoration:none}.footer-inner a:hover{color:var(--accent);text-decoration:underline}.footer-inner strong{color:var(--text)}@media(max-width:700px){.footer-inner{flex-direction:column;text-align:center;gap:12px}}@media(max-width:800px){.content{grid-template-columns:1fr}.side-column{grid-row:1}.container{padding-top:23px}.hero{gap:12px}.mark{flex-basis:46px;height:46px;font-size:20px}}:root{--bg:oklch(.155 .012 250);--surface:oklch(.19 .014 250);--border:oklch(1 0 0 / 8%);--text:oklch(.96 .005 240);--muted:oklch(.68 .02 245);--accent:oklch(.82 .13 210);--glow:oklch(.65 .15 230 / 22%)}html[data-theme=light]{--bg:oklch(.96 .005 240);--surface:#fff;--border:oklch(.2 .01 240 / 12%);--text:oklch(.16 .02 240);--muted:oklch(.43 .02 245);--accent:oklch(.5 .12 210);--glow:oklch(.65 .15 230 / 12%)}body{font-family:Geist,system-ui,sans-serif;-webkit-font-smoothing:antialiased}.site-header{background:color-mix(in srgb,var(--bg) 85%,transparent);backdrop-filter:blur(16px)}.nav{min-height:56px}.brand{font-size:15px;letter-spacing:-.025em}.brand span{display:none}.submit-link{background:transparent;color:var(--text);border:1px solid var(--border);border-radius:6px}.button.primary{background:var(--accent);color:var(--bg);border-color:var(--accent)}.container{position:relative;isolation:isolate}.container:before{content:'';position:absolute;z-index:-1;pointer-events:none;top:0;left:0;right:0;height:320px;background:radial-gradient(ellipse 60% 55% at 50% 0,var(--glow),transparent 75%)}.breadcrumb{font:12px 'Geist Mono',monospace}.hero{padding:24px 0 16px}.mark{border-radius:8px;background:var(--glow);color:var(--accent)}.hero h1{font-size:clamp(32px,5vw,54px);font-weight:650;letter-spacing:-.055em}.hero p{font-size:15px;line-height:1.75}.meta{color:var(--accent)}.button,button{border-radius:8px;padding:10px 14px;font-family:Geist,system-ui,sans-serif}.content{gap:20px}.panel{border-radius:12px;background:linear-gradient(180deg,oklch(1 0 0 / 4%),oklch(1 0 0 / 1%))}.panel-head{padding:17px 21px;font-size:14px}.panel-body{padding:22px;line-height:1.8}.tag{border-radius:100px;padding:5px 11px;background:var(--surface)}pre{border-radius:8px;padding:18px;background:var(--bg)}.facts dt{font-family:'Geist Mono',monospace}.install{padding-bottom:24px;margin-bottom:24px}.detail-eyebrow{font:700 11px 'Geist Mono',monospace;letter-spacing:.16em;color:var(--accent);margin-top:26px}.detail-eyebrow span{padding:0 7px;color:var(--muted)}.detail-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0 20px}.summary-item{border:1px solid var(--border);background:var(--surface);border-radius:12px;padding:16px;min-width:0}.summary-item span{display:block;color:var(--muted);font-size:11px;margin-bottom:8px}.summary-item strong{font-size:16px;overflow-wrap:anywhere}.detail-tabs{display:flex;gap:8px;overflow-x:auto;border-bottom:1px solid var(--border);margin:16px 0 24px;padding-bottom:10px;position:sticky;top:56px;background:var(--bg);z-index:2}.detail-tabs a{padding:9px 14px;text-decoration:none;white-space:nowrap;border-radius:7px;color:var(--muted);font-size:12px;font-weight:700}.detail-tabs a:hover,.detail-tabs a:focus-visible{background:var(--surface);color:var(--text)}section[id]{scroll-margin-top:125px}.related-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.related-item{display:flex;flex-direction:column;gap:6px;text-decoration:none;border:1px solid var(--border);border-radius:9px;padding:14px}.related-item:hover{border-color:var(--accent)}.related-item strong{font-size:13px}.related-item span{font-size:12px;color:var(--muted);line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}@media(max-width:650px){.detail-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.related-grid{grid-template-columns:1fr}.detail-tabs{top:55px}}.install h3{font-size:16px}.section-count{float:right;font-size:11px;color:var(--muted);font-weight:500}@media(max-width:800px){.content{grid-template-columns:1fr}.side-column{grid-row:auto}.hero{padding-top:8px}}
.breadcrumb,.detail-eyebrow,.hero-main,#overview .panel-body,#prerequisites li,
#service-requirements .panel-body,#more-documentation a,#security li,.install h3,.tool-item p,.tag,.facts code{overflow-wrap:anywhere}
.tag{max-width:100%}
.setup-prompt{border:1px solid var(--border);border-radius:8px;padding:12px;margin:0 0 18px;min-width:0}
.setup-prompt-actions{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap}
.setup-prompt h3{font-size:14px;margin:0}
.setup-prompt .setup-prompt-guidance{font-size:12px;margin:4px 0 0;max-width:46ch}
.setup-prompt .setup-agent-labels{display:flex;flex-wrap:wrap;gap:5px;list-style:none;margin:6px 0 0;padding:0}
.setup-agent-labels .tag{margin:0;padding:2px 8px}
.setup-prompt [role=status]{font-size:12px}
.setup-prompt [role=status]:empty{position:absolute}
.setup-prompt summary{color:var(--accent);cursor:pointer;font-size:13px;padding:8px 0 2px}
.setup-prompt pre{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:0}
@media(max-width:360px){.site-header .nav{gap:8px;padding-inline:12px}}
.submission-preview .detail-tabs{top:0}
.submission-preview .detail-tabs a{display:inline-flex;align-items:center;min-height:44px}
.submission-preview section[id]{scroll-margin-top:62px}
${tools.length?toolStyles:''}</style></head><body${submissionPreview?' class="submission-preview"':''}>${submissionPreview?'':`<header class="site-header"><nav class="nav"><a class="brand" href="/"><img src="/freemcp-mark.svg" alt="" aria-hidden="true" width="32" height="32" style="vertical-align:middle;margin-right:8px"/>FreeMCP<span>.</span></a><div class="nav-actions"><a href="/servers/">Explore servers</a><button id="theme-toggle" class="theme-toggle" type="button" aria-label="Toggle color theme" aria-pressed="false">☾ Theme</button><a class="submit-link" href="/submit/">+ Submit server</a></div></nav></header>`}<main class="container">${submissionPreview?'<div class="notice" role="note"><strong>Unpublished submission preview — not verified by FreeMCP.</strong></div>':privatePreview?`<div class="notice"><strong>Private listing preview</strong><p>${esc(previewLabel)} · Visible only to FreeMCP administrators.</p><a href="${esc(back)}">Back to the listing editor</a></div>`:''}<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">FreeMCP</a> / <a href="/servers/">MCP servers</a> / <a href="${esc(directoryPath(1, {category:s.category}))}">${esc(s.category)}</a> / <span aria-current="page">${esc(s.name)}</span></nav><div class="detail-eyebrow">MCP SERVER PROFILE <span>·</span> ${esc(s.category)}</div><div class="hero"><div class="mark" aria-hidden="true">${esc(s.name.trim().charAt(0).toUpperCase())}</div><div class="hero-main"><div class="meta"><span>${esc(s.category)}</span><span id="lifecycle-badge" class="badge" ${lifecycle.badge ? '' : 'hidden'}>${lifecycle.badge}</span></div><h1>${esc(s.name)}</h1><p>${esc(s.description)}</p><div class="hero-actions">${repo ? `<a class="button primary" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">View repository ↗</a>` : ''}${docs && docs !== repo ? `<a class="button" href="${esc(docs)}" target="_blank" rel="noopener noreferrer">${submissionPreview?esc(docs):'Documentation ↗'}</a>` : ''}<a class="button" href="#installation">Installation ↓</a>${tools.length ? '<a class="button" href="#tools">Explore tools ('+tools.length+') ↓</a>' : ''}</div></div></div><div id="lifecycle-warning" class="notice" role="note" ${lifecycle.warning ? '' : 'hidden'}><strong>${lifecycle.warningTitle}</strong><p>${lifecycle.warning}</p></div><div class="detail-summary"><div class="summary-item"><span>GitHub stars</span><strong id="summary-stars">${esc(stars)}</strong></div><div class="summary-item"><span>Setup options</span><strong>${installations.length || 'Not verified'}</strong></div><div class="summary-item"><span>Documented tools</span><strong>${tools.length || 'Not listed'}</strong></div><div class="summary-item"><span>Maintained by</span><strong>${esc(s.author)}</strong></div></div>${promotion('primary')}<nav class="detail-tabs" aria-label="Server page sections"><a href="#overview">Overview</a><a href="#installation">Install</a>${prerequisites.length ? '<a href="#prerequisites">Prerequisites</a>' : ''}${tools.length ? '<a href="#tools">Tools</a>' : ''}<a href="#security">Security</a>${related.length ? '<a href="#related">Alternatives</a>' : ''}</nav><div class="content"><div class="main-column"><section class="panel" id="overview"><h2 class="panel-head">Overview</h2><div class="panel-body"><p>${esc(d.summary || s.description)}</p>${tags.length ? `<div>${tags.map(t=>'<span class="tag">'+esc(t)+'</span>').join('')}</div>` : ''}</div></section><section class="panel" id="installation"><h2 class="panel-head">Installation &amp; configuration <span class="section-count">${installations.length ? installations.length+' documented '+(installations.length===1?'option':'options') : 'Not verified'}</span></h2><div class="panel-body">${installations.length ? '<p class="muted">Choose the configuration documented for your client. Replace placeholders with your own values, and review the maintainer documentation before connecting.</p>' : ''}${setupPromptHtml}${installHtml}${installations.length && docs ? `<p><a href="${esc(docs)}" target="_blank" rel="noopener noreferrer">${submissionPreview?esc(docs):'Read maintainer installation documentation ↗'}</a></p>` : ''}</div></section>${prerequisitesHtml}${serviceHtml}${docsHtml}${toolsHtml}${relatedHtml}${preview?'':badgeHtml}<section class="panel" id="security"><h2 class="panel-head">Security &amp; permissions</h2><div class="panel-body">${security}<p>See the <a href="/guides/install-mcp-server/">installation and security guide</a> for a setup checklist.</p></div></section></div><aside class="side-column"><section class="panel"><h2 class="panel-head">Server details</h2><div class="panel-body"><dl class="facts"><dt>Category</dt><dd>${esc(s.category)}</dd><dt>Maintainer</dt><dd>${esc(s.author)}</dd><dt>GitHub stars</dt><dd id="github-stars" aria-live="polite">${esc(stars)}</dd>${reviewHtml}${submissionPreview&&transport?`<dt>Supported transports</dt><dd>${esc(transport)}</dd>`:''}<dt>GitHub repository status</dt><dd id="github-lifecycle-value" aria-live="polite">${submissionPreview?(s.repositoryStatus==='Active'||s.repositoryStatus==='Archived'||s.repositoryStatus==='Disabled'?s.repositoryStatus+' (GitHub)':'Unverified'):lifecycle.repositoryLabel}</dd>${repo ? `<dt>Source</dt><dd><a href="${esc(repo)}" target="_blank" rel="noopener noreferrer">${submissionPreview?esc(repo):'GitHub repository ↗'}</a></dd>` : ''}</dl></div></section><section class="panel"><h2 class="panel-head">Client configuration</h2><div class="panel-body">${supportedClients.length ? '<p class="muted">Configuration examples in this listing are labeled for:</p><div>'+supportedClients.map(c=>'<span class="tag">'+esc(c)+'</span>').join('')+'</div><p class="muted">Examples are not a guarantee of runtime compatibility.</p>' : '<p class="muted">No client-specific configuration has been verified for this listing. Check the maintainer documentation before installing.</p>'}</div></section>${promotion('sidebar')}</aside></div></main>${interactiveTools?toolControlsTag:''}${preview?'':`<link rel="stylesheet" href="/detail-promotions.css"><script defer src="/detail-promotions.js"><\/script>${promotion('bottom')}<link rel="stylesheet" href="/support-beer.css"><footer class="site-footer"><div class="footer-inner"><span><img src="/freemcp-mark.svg" width="23" height="23" alt="" aria-hidden="true" style="vertical-align:middle;margin-right:7px"/><strong>FreeMCP</strong> · Free and open-source MCP discovery</span><span><a href="/#sponsor">Become a sponsor</a> · <a href="https://github.com/strbbrn/freemcp-registry">Source</a> · <a href="https://github.com/strbbrn/freemcp-registry/issues">Issues</a> · <a href="https://modelcontextprotocol.io">MCP specification</a></span><span>© 2026 FreeMCP · Built with <span aria-label="love" style="color:#f87171">♥</span> by <a href="https://github.com/strbbrn" target="_blank" rel="noopener noreferrer">strbbrn</a></span></div></footer><a class="support-beer" href="https://buymeacoffee.com/strbbrn" target="_blank" rel="noopener noreferrer" aria-label="Buy me a beer — support FreeMCP (opens in a new tab)" title="Buy me a beer · Support FreeMCP"><span class="support-beer-icon" aria-hidden="true">🍺</span><span class="support-beer-text">Buy me a beer</span></a><script>const toggle=document.getElementById('theme-toggle');function setTheme(t){document.documentElement.dataset.theme=t;toggle?.setAttribute('aria-pressed',String(t==='light'));if(toggle)toggle.textContent=t==='light'?'☀ Theme':'☾ Theme'}try{setTheme(localStorage.getItem('freemcp-theme')==='light'?'light':'dark')}catch{setTheme('dark')}toggle?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';setTheme(next);try{localStorage.setItem('freemcp-theme',next)}catch{}});document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',async()=>{
 const target=document.getElementById(button.dataset.copy);
 if(!target)return;
 const status=target.id==='setup-prompt-text'?document.getElementById('setup-prompt-status'):null;
 if(status)status.textContent='';
 try {
  await navigator.clipboard.writeText(target.textContent);
  if(status)status.textContent='Setup prompt copied.';
  else button.textContent='Copied';
 } catch {
  if(status){
   document.getElementById('setup-prompt-preview').open=true;
   const selection=window.getSelection();
   if(selection){
    const range=document.createRange();
    range.selectNodeContents(target);
    selection.removeAllRanges();
    selection.addRange(range);
   }
   status.textContent='Clipboard unavailable. Copy the prompt from the preview.';
  } else button.textContent='Select and copy manually';
 }
}))<\/script><script type="module">
import { lifecycleDisplay } from '/lifecycle-display.js';
(async()=>{
 const repoUrl=${serializeJson(repo)};
 const stars=document.getElementById('github-stars');
 const badge=document.getElementById('lifecycle-badge');
 const notice=document.getElementById('lifecycle-warning');
 const value=document.getElementById('github-lifecycle-value');
 try {
  const u=new URL(repoUrl);
  const parts=u.pathname.split('/').filter(Boolean);
  if(u.hostname!=='github.com'||parts.length<2)throw Error('Invalid repository URL');
  const key='freemcp:github:v2:'+parts.slice(0,2).join('/').toLowerCase();
  let cached=false, metadata=null;
  const valid=data=>Number.isSafeInteger(data?.stars)&&data.stars>=0&&typeof data.archived==='boolean'&&typeof data.disabled==='boolean';
  try {
   const saved=JSON.parse(sessionStorage.getItem(key)||'null');
   const age=Date.now()-saved?.timestamp;
   if(age>=0&&age<900000&&valid(saved?.metadata)){
    metadata=saved.metadata;
    cached=true;
   }
  }catch{}
  if(!metadata){
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),6000);
   let response;
   try {
    response=await fetch('https://api.github.com/repos/'+parts.slice(0,2).map(encodeURIComponent).join('/'),{headers:{Accept:'application/vnd.github+json'},signal:controller.signal});
   }finally{clearTimeout(timeout)}
   if(!response.ok)throw Error('GitHub HTTP '+response.status);
   const data=await response.json();
   metadata={stars:data.stargazers_count,archived:data.archived,disabled:data.disabled};
   if(!valid(metadata))throw Error('Invalid GitHub metadata');
   try{sessionStorage.setItem(key,JSON.stringify({timestamp:Date.now(),metadata}))}catch{}
  }
  stars.textContent=metadata.stars.toLocaleString();
  const summaryStars=document.getElementById('summary-stars');if(summaryStars)summaryStars.textContent=metadata.stars.toLocaleString();
  const status=metadata.disabled?'Disabled':metadata.archived?'Archived':'Active';
  const presentation=lifecycleDisplay(${registryArchived},status,cached);
  badge.textContent=presentation.badge;
  badge.hidden=!presentation.badge;
  notice.querySelector('strong').textContent=presentation.warningTitle;
  notice.querySelector('p').textContent=presentation.warning;
  notice.hidden=!presentation.warning;
  value.textContent=presentation.repositoryLabel;
 }catch(error){
  console.warn('GitHub live metadata unavailable:',error.message);
 }
})();
<\/script>`}</body></html>`;
 // Only generated markup reaches this branch. Text and attributes are escaped
 // at their original render sites. Resolve allowed anchors against the iframe
 // document itself, since bare fragments in srcdoc can resolve against its parent.
 return submissionPreview?html.replace(/<a([^<>]*?) href="([^"]*)"/g,(_link,attributes,target)=>
   /^#(?:overview|installation|prerequisites|tools|security)$/.test(target)
     ? `<a${attributes} href="about:srcdoc${target}"`
     : `<a${attributes} aria-disabled="true"`):html;
}
