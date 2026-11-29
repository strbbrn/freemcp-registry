import assert from 'node:assert/strict';
import test from 'node:test';
import { renderListing } from '../lib/listing-renderer.js';
import { listingReviewProjection, reviewLabels } from '../lib/listing-review.js';
import { normalizeListingReview } from '../lib/admin/listing-review.js';
import { validateCandidate } from '../src/lib/submission-candidate.mjs';
import { largeCandidate } from './fixtures/large-candidate.js';

const commit='a'.repeat(40), date='2026-01-01';
const notes='Internal test observations marker';
const runtimeEvidence='Internal test environment and result marker';

test('public review labels are pinned to a valid immutable GitHub commit and omit internal evidence',()=>{
  const row=largeCandidate();
  assert.match(renderListing(row),/Review status<\/dt><dd><strong>Not reviewed/);
  for (const status of ['documentation','source','runtime']) {
    row.details.editorialReview=normalizeListingReview({status,commit,date,notes,runtimeEvidence,independent:true},row.github_url);
    assert.deepEqual(listingReviewProjection(row.details.editorialReview,row.github_url),{status,commit,date});
    const html=renderListing(row);
    assert.ok(html.includes(reviewLabels[status]));
    assert.ok(html.includes(row.github_url+'/commit/'+commit));
    assert.match(html,/datetime="2026-01-01"/);
    assert.match(html,/no safety guarantee or security certification/);
    assert.doesNotMatch(html,/Internal test/);
    assert.match(renderListing(row,{submissionPreview:true}),/Review status<\/dt><dd><strong>Not reviewed/);
  }
  assert.deepEqual(listingReviewProjection(row.details.editorialReview,'https://github.com/example/different'),{status:'not-reviewed'});
  delete row.details.editorialReview.runtimeEvidence;
  assert.match(renderListing(row),/Review status<\/dt><dd><strong>Not reviewed/);
});

test('invalid review levels, commits, dates and unsupported runtime claims cannot be saved',()=>{
  const repository='https://github.com/example/fixture';
  const base={status:'source',commit,date};
  for (const change of [{status:'certified'},{status:['source']},{commit:'1234'},{commit:commit+'\n'},
    {date:'2026-02-30'},{date:'2026-2-1'},{date:'9999-12-31'},{date:'0000-01-01'},{status:'runtime'},{status:'runtime',runtimeEvidence},
    {status:'runtime',independent:true},{repository:'https://github.com/example/other'}]) {
    assert.throws(()=>normalizeListingReview({...base,...change},repository),{status:400});
  }
  assert.equal(normalizeListingReview({status:'not-reviewed'},repository),undefined);
});

test('public candidate data rejects administrator review fields',()=>{
  const row=largeCandidate();
  row.details.editorialReview={status:'source',commit,date,notes};
  assert.ok(validateCandidate(row).errors.length);
  delete row.details.editorialReview;
  row.editorialReview={status:'source',commit,date};
  assert.ok(validateCandidate(row).errors.length);
});
