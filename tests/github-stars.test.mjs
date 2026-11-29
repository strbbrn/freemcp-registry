import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestGet } from '../functions/api/github-stars.js';

test('repository stars exposes only the count from the fixed GitHub repository', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, 'https://api.github.com/repos/strbbrn/freemcp-registry');
    return Response.json({ stargazers_count: 2, internal_fixture: true });
  });
  const response = await onRequestGet();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
  assert.deepEqual(await response.json(), { stars: 2 });
});

test('GitHub rate limits and invalid star counts do not cache an error', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  for (const result of [new Response(null, { status: 429 }), Response.json({ stargazers_count: '2' })]) {
    upstream.mock.mockImplementationOnce(async () => result);
    const response = await onRequestGet();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
