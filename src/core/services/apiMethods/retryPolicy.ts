// A request can time out after the server already carried it out, so only GETs retry by default
// Other requests opt in with `retries` only when repeating them is harmless
export const IDEMPOTENT_RETRIES = 3;

// POSTs that only read, whose callers are outside the API client
const READ_ONLY_POSTS = new Set([
  '/v2/maps/check-statuses',
]);

export function defaultRetries(method = 'GET', endpoint = ''): number {
  if (method.toUpperCase() === 'GET') return IDEMPOTENT_RETRIES;
  return READ_ONLY_POSTS.has(endpoint) ? IDEMPOTENT_RETRIES : 0;
}
