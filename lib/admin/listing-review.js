import { isReviewCommit, isReviewDate, listingReviewProjection, reviewLabels, reviewRepository } from '../listing-review.js';
import { invalid } from './http.js';
import { object, text } from './validation.js';

export function normalizeListingReview(value, repository) {
  if (value===null) return undefined;
  if (!object(value)||Object.keys(value).some(key=>!['status','commit','date','notes','runtimeEvidence','independent','repository'].includes(key))||
    typeof value.status!=='string'||!Object.hasOwn(reviewLabels,value.status)) invalid('Choose a valid listing review status.');
  if (value.status==='not-reviewed') return undefined;
  const target=reviewRepository(repository);
  if (!target) invalid('Listing review requires a valid GitHub repository or implementation path.');
  if (value.repository!==undefined&&value.repository!==target.identity) invalid('Listing review belongs to a different repository or implementation.');
  if (!isReviewCommit(value.commit)) invalid('Listing review requires the full 40-character reviewed commit SHA.');
  if (!isReviewDate(value.date)) invalid('Listing review date must be a valid date up to today.');
  const notes=text(value.notes,'private review notes',1500,false);
  const review={status:value.status,commit:value.commit.toLowerCase(),date:value.date,repository:target.identity,...(notes?{notes}:{})};
  if (value.status==='runtime') {
    const runtimeEvidence=text(value.runtimeEvidence,'independent runtime test evidence',1500,false);
    if (value.independent!==true||!runtimeEvidence) invalid('Runtime tested requires an independent FreeMCP test and recorded evidence.');
    Object.assign(review,{independent:true,runtimeEvidence});
  }
  return review;
}

export function reviewForm(data) {
  if (data.reviewStatus===undefined) return undefined;
  return {status:data.reviewStatus,commit:data.reviewCommit,date:data.reviewDate,notes:data.reviewNotes,
    independent:data.reviewIndependent==='yes',runtimeEvidence:data.reviewRuntimeEvidence};
}

export function assertReviewedSource(row, sha) {
  const review=JSON.parse(row.details_json).editorialReview;
  if (!review) return;
  const recorded=listingReviewProjection(review,row.github_url);
  if (!recorded.commit||recorded.commit!==sha?.toLowerCase()) {
    invalid('The recorded listing review must match the verified submission source commit. Update or clear the listing review.');
  }
}
