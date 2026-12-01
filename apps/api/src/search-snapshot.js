function searchKey(request) {
  return JSON.stringify(request, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
}

export function createSearchSnapshots(search, {
  now = Date.now, limit = 100, ttlMs = 180_000, emptyTtlMs = 30_000,
  isSuccessful = (result) => result.publicSearchChecked || result.catalogsChecked > 0,
  hasResults = (result) => result.discovery.length || result.unconfirmed.length || result.similar?.length
} = {}) {
  const snapshots = new Map();
  const pending = new Map();
  return async (request) => {
    const key = searchKey(request);
    const snapshot = snapshots.get(key);
    if (snapshot?.expires > now()) return snapshot.result;
    if (pending.has(key)) return pending.get(key);
    const work = Promise.resolve().then(() => search(request)).then((result) => {
      if (isSuccessful(result)) {
        snapshots.delete(key);
        snapshots.set(key, { result, expires: now() + (hasResults(result) ? ttlMs : emptyTtlMs) });
        if (snapshots.size > limit) snapshots.delete(snapshots.keys().next().value);
      }
      return result;
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}
