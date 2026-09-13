export const needsTargetingDecision = review => review.status === 'completed' && !!review.proposal && !review.approvedAt && !review.adoptedAt && !review.error;

export function pilotStage(type) {
  if (type.category === 'sales') return 'sales';
  if (type.pilot?.status === 'completed') return 'decision';
  if (type.pilot?.status === 'active') return 'active';
  return 'needed';
}

export function targetingSource(type, reviews = []) {
  // Never infer authorship from similar clinic names in unrelated plans.
  const review = type.sourceReviewId && reviews.find(r => r.id === type.sourceReviewId);
  return review ? {label:'From CEO plan', review} : {label:'Original source unavailable', review:null};
}

export function reviewState(review) {
  if (review.approvedAt) return 'Approved by founder';
  if (review.adoptedAt) return 'Added for pilot research';
  if (review.error) return 'Needs attention';
  if (needsTargetingDecision(review)) return 'Awaiting your decision';
  return {queued:'Waiting for the CEO',running:'The CEO is working',cancelled:'Cancelled',blocked:'Blocked',interrupted:'Interrupted'}[review.status] || 'Unavailable';
}

export function shortReason(value, limit = 180) {
  const text = (Array.isArray(value) ? value.join('; ') : String(value || '')).replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(' ', limit);
  return text.slice(0, end > 0 ? end : limit) + '…';
}
