// Routine planning can add pilot candidates, but cannot remove founder choices
// or authorize sales. Called only after targeting job and source validation.
export function adoptPilotCandidates(store, review, proposal) {
  if (review.adoptedAt) return review;
  const previous = store.setting('targeting:published', null);
  const types = [...(previous?.types || [])];
  const normalize = name => name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const type of proposal.types) {
    if (!types.some(existing => normalize(existing.name) === normalize(type.name))) {
      types.push({...type, sourceReviewId:review.id, category:'pilot', pilot:{status:'not_started'}});
    }
  }
  const adoptedAt = new Date().toISOString();
  store.set('targeting:published', {...previous, version:(previous?.version || 0) + 1, adoptedAt, types});
  const updated = store.put('targetingReviews', {...review, adoptedAt});
  store.log(review.ownerId, 'Atlas added validated pilot candidates; sales permissions unchanged', review.id);
  return updated;
}
