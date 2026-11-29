import { implementationRepository } from '../src/lib/submission.mjs';

export const reviewLabels = Object.freeze({
  'not-reviewed':'Not reviewed',
  documentation:'Documentation reviewed',
  source:'Source reviewed',
  runtime:'Runtime tested',
});

const scopes = {
  'not-reviewed':'FreeMCP has no recorded review for this listing.',
  documentation:'FreeMCP reviewed the project documentation at the listed revision.',
  source:'FreeMCP reviewed source code at the listed revision for basic security considerations.',
  runtime:'FreeMCP ran independent runtime checks at the listed revision.',
};

export function reviewRepository(value) {
  try {
    const {root,path}=implementationRepository(value);
    return {root,identity:root.toLowerCase()+path};
  } catch {
    return null;
  }
}

export const isReviewCommit = value => typeof value==='string'&&value.length===40&&/^[a-f\d]{40}$/i.test(value);

export function isReviewDate(value) {
  if (typeof value!=='string'||value.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'0001-01-01') return false;
  const time=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value&&value<=new Date().toISOString().slice(0,10);
}

export function listingReviewProjection(review, repository) {
  const target=reviewRepository(repository);
  if (!target||review?.repository!==target.identity||typeof review.status!=='string'||!Object.hasOwn(scopes,review.status)||
    review.status==='not-reviewed'||!isReviewCommit(review.commit)||!isReviewDate(review.date)||
    (review.status==='runtime'&&(review.independent!==true||typeof review.runtimeEvidence!=='string'||!review.runtimeEvidence.trim()))) {
    return {status:'not-reviewed'};
  }
  return {status:review.status,date:review.date,commit:review.commit.toLowerCase()};
}

export function publicListingReview(review, repository) {
  const publicReview=listingReviewProjection(review,repository);
  const {status,commit}=publicReview;
  return {...publicReview,label:reviewLabels[status],scope:scopes[status],
    commitUrl:commit?reviewRepository(repository).root+'/commit/'+commit:null};
}
