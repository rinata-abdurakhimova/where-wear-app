export const demoQuery = 'Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.';
export const demoRequirements = {
  size: 'M',
  color: 'red',
  maxPriceMinor: 250000,
  fabric: { fiber: 'cotton', minPercent: 100 },
};
export const demoPreferences = ['relaxed fit'];
export const unsupportedDestination = 'We don’t cover this destination yet.';
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const maxPhotoBytes = 5 * 1024 * 1024;

async function request(path, options) {
  const unavailable = 'The search service is unavailable. Try again.';
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new Error(unavailable);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) throw new Error(body?.error?.message ?? unavailable);
  return body;
}

export function listStores(params) {
  return request(`/api/stores?${params}`);
}

export function interpretRequest(form) {
  return request('/api/interpret', { method: 'POST', body: form });
}

export function searchMatches(payload, { signal } = {}) {
  return request('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export function detectLook(photo, { signal } = {}) {
  const form = new FormData();
  form.set('reference', photo);
  return request('/api/look', { method: 'POST', body: form, signal });
}

export function searchLookPiece(payload, { signal } = {}) {
  return request('/api/look/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export function refineSearch(payload) {
  return request('/api/refine', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
