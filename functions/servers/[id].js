// Every server detail page is rendered from D1.
import { head, htmlHeaders, redirect } from '../../lib/http.js';
import { errorPage, publicPage } from '../../lib/error-page.js';
import { isSlug, registry } from '../../lib/registry.js';
import { listingPath } from '../../lib/seo.js';
import { renderListing } from '../../lib/listing-renderer.js';

export { renderListing } from '../../lib/listing-renderer.js';

export const onRequestGet = publicPage(async context => {
 const id = context.params.id;
 if (!isSlug(id)) return errorPage(context, 'server');
 const path = listingPath(id);
 if (context.request) {
  const url = new URL(context.request.url);
  if (url.pathname !== path) return redirect(path + url.search);
 }
 if (!context.env.DB) return errorPage(context, 'unavailable');
 const store = registry(context.env.DB);
 let s;
 try { s = await store.detail(id); }
 catch (error) { console.error('Server detail lookup failed', error); return errorPage(context, 'unavailable'); }
 if (!s) return errorPage(context, 'server');
 let related = [];
 try { related = await store.related(s); }
 catch (error) { console.warn('Related server lookup unavailable', error); }
 return new Response(renderListing(s,{path,related}), { headers: htmlHeaders(context.request) });
});

export const onRequestHead = head(onRequestGet);
