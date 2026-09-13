export const needsTargetingDecision = review => review.status === 'completed' && !!review.proposal && !review.approvedAt && !review.adoptedAt && !review.error;

export function shortReason(value, limit = 180) {
  const text = (Array.isArray(value) ? value.join('; ') : String(value || '')).replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(' ', limit);
  return text.slice(0, end > 0 ? end : limit) + '…';
}
