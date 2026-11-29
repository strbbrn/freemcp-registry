import { head } from '../../lib/http.js';

const repository = 'https://api.github.com/repos/strbbrn/freemcp-registry';
const cacheSeconds = 300;

export async function onRequestGet() {
  try {
    const upstream = await fetch(repository, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'FreeMCP' },
      signal: AbortSignal.timeout(2500),
      cf: { cacheEverything: true, cacheTtlByStatus: { '200': cacheSeconds, '300-599': -1 } },
    });
    if (!upstream.ok) throw new Error('Repository metadata unavailable');
    const { stargazers_count: stars } = await upstream.json();
    if (!Number.isSafeInteger(stars) || stars < 0) throw new Error('Invalid star count');
    return Response.json({ stars }, {
      headers: { 'Cache-Control': 'public, max-age=' + cacheSeconds, 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return Response.json({ error: 'Star count unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export const onRequestHead = head(onRequestGet);
