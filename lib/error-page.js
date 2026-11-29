import { directoryPath, escapeHtml as escape } from './seo.js';

const errors = {
  page: {
    status: 404, title: 'Page Not Found', heading: 'Page not found',
    description: "The page you're looking for doesn't exist or may have been moved.",
  },
  server: {
    status: 404, title: 'Server Not Found', heading: 'Server not found',
    description: "The MCP server you're looking for is no longer available or the link may be incorrect.",
  },
  denied: {
    status: 403, title: 'Access Denied', heading: 'Access denied',
    description: "You don't have permission to access this page.",
  },
  unexpected: {
    status: 500, title: 'Something Went Wrong', heading: 'Something went wrong',
    description: "We couldn't load this page. Please try again in a moment.",
  },
  unavailable: {
    status: 503, title: 'Registry Temporarily Unavailable', heading: 'Registry temporarily unavailable',
    description: "We're unable to load the registry right now. Please try again in a moment.",
  },
};

const start = '<!--freemcp-error-start-->';
const end = '<!--freemcp-error-end-->';
const title = error => error.title + ' | FreeMCP';
export const notFoundTitle = title(errors.page);

export function errorContent(error = errors.page) {
  const retry = error.status >= 500;
  return `${start}<article class="container info-page public-error" aria-labelledby="error-heading">
    <div class="error-code">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="9"></circle><path d="M12 7.5v5m0 4h.01"></path>
      </svg>
      <span>${error.status}</span>
    </div>
    <h1 id="error-heading">${escape(error.heading)}</h1>
    <p class="intro">${escape(error.description)}</p>
    <div class="error-actions">
      <a class="primary" href="${retry ? '' : directoryPath(1)}">${retry ? 'Try again' : 'Explore MCP servers'}</a>
      <a class="secondary" href="/">Back to homepage</a>
    </div>
  </article>${end}`;
}

export async function errorPage({ env, request }, kind) {
  const error = errors[kind];
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  const clientError = error.status < 500;
  if (clientError) headers.set('x-robots-tag', 'noindex, follow');
  if (error.status === 503) headers.set('retry-after', '60');

  // Use the same Astro page as Pages' native fallback. Copy its markup only:
  // the status, validators and cache headers of the asset do not apply here.
  let html;
  if (env?.ASSETS && request) {
    try {
      const asset = await env.ASSETS.fetch(new URL('/404.html', request.url));
      const shell = await asset.text();
      const first = shell.indexOf(start);
      const last = shell.indexOf(end, first);
      if (first >= 0 && last > first && shell.includes('<title>' + notFoundTitle + '</title>')) {
        html = (shell.slice(0, first) + errorContent(error) + shell.slice(last + end.length))
          .replace('<title>' + notFoundTitle + '</title>', '<title>' + title(error) + '</title>');
        if (!clientError) html = html.replace('<meta name="robots" content="noindex, follow">', '');
      }
    } catch {
      // A static asset failure must preserve the original HTTP error.
    }
  }
  html ??= `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title(error)}</title></head><body><main>${errorContent(error)}</main></body></html>`;
  return new Response(html, { status: error.status, headers });
}

export function publicPage(get) {
  return async context => {
    try {
      return await get(context);
    } catch (error) {
      console.error('Public page rendering failed', error);
      return errorPage(context, 'unexpected');
    }
  };
}
