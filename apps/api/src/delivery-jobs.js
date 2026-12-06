import { randomUUID } from 'node:crypto';
import { describeCard } from './card-details.js';
import { createDeliveryVerifier, knownDeliveryPolicy, matchesLocalStorefront } from './delivery-verification.js';

const storeKey = (name) => name.normalize('NFKC').toLowerCase().replace(/\.(?:com\.)?ua$|[^\p{L}\p{N}]/gu, '');
const jobLifetime = 5 * 60_000;
const checkTimeout = 60_000;
// A search shows up to about 40 cards from 30 or more stores, and each store policy can take several seconds.
const workersPerSearch = 8;
const maxJobs = 100;
const maxActiveJobs = 10;

async function checkInParallel(values, count, check, signal) {
  const entries = values[Symbol.iterator]();
  await Promise.all(Array.from({ length: Math.min(values.length, count) }, async () => {
    for (const entry of entries) {
      if (signal.aborted) return;
      await Promise.resolve().then(() => check(entry)).catch(() => {});
    }
  }));
}

export function createDeliveryJobs({ forSearch = createDeliveryVerifier(), readPhotoColors, now = Date.now } = {}) {
  const jobs = new Map();
  const waiting = [];
  let activeJobs = 0;

  function runNext() {
    if (activeJobs >= maxActiveJobs || !waiting.length) return;
    activeJobs += 1;
    setImmediate(waiting.shift());
  }

  function start(result) {
    if (!result?.country || result.mode !== 'live') return result;
    const groups = Object.fromEntries(['discovery', 'unconfirmed', 'similar'].map((name) =>
      [name, (result[name] ?? []).map((listing) => {
        const policy = knownDeliveryPolicy(listing, result.country);
        const card = describeCard(listing);
        return { ...card, ...(policy && { deliveryPolicyUrl: policy }),
          ...(matchesLocalStorefront(listing, result.country) && { localStorefront: true }) };
      })]));
    const candidates = new Map();
    for (const listing of Object.values(groups).flat()) {
      candidates.set(listing.id ?? listing.url, listing);
    }
    // Shopping offers often name only their store, while another card of the same store links to its website.
    const websites = new Map();
    for (const listing of candidates.values()) {
      const site = !listing.googleShopping && URL.parse(listing.retailerUrl ?? listing.url);
      if (site?.protocol === 'https:') websites.set(storeKey(site.hostname.replace(/^www\./u, '').split('.')[0]), site.origin);
    }
    for (const [key, listing] of candidates) {
      const website = listing.googleShopping && !listing.retailerUrl && websites.get(storeKey(listing.storeName ?? ''));
      if (website) candidates.set(key, { ...listing, storeWebsite: website });
    }
    const described = { ...result, ...groups };
    if (!candidates.size) return described;
    const time = now();
    for (const [id, job] of jobs) {
      if (job.expiresAt <= time) jobs.delete(id);
    }
    if (jobs.size >= maxJobs) {
      const oldest = [...jobs].find(([, job]) => job.done);
      if (!oldest) return described;
      jobs.delete(oldest[0]);
    }

    const id = randomUUID();
    const job = { expiresAt: time + jobLifetime, done: false, updates: new Map(), facts: new Map() };
    jobs.set(id, job);
    waiting.push(() => {
      const finish = () => {
        if (job.done) return;
        job.done = true;
        activeJobs -= 1;
        runNext();
      };
      if (job.expiresAt <= now()) return finish();
      const signal = AbortSignal.timeout(checkTimeout);
      signal.addEventListener('abort', finish, { once: true });
      const verify = forSearch(result.country, signal);
      const entries = [...candidates];
      const publishEvidence = (key, evidence) => {
        const previous = job.updates.get(key);
        if (evidence?.status === 'unknown') evidence = null;
        if (signal.aborted || (previous && (!evidence || previous.scope === 'product'))) return;
        job.updates.set(key, evidence ?? null);
      };
      const publishFacts = (key, facts) => {
        if (!signal.aborted) job.facts.set(key, { ...job.facts.get(key), ...facts });
      };
      if (!verify.policyTarget) {
        void checkInParallel(entries, workersPerSearch, async ([key, listing]) => {
          publishEvidence(key, await verify(listing));
        }, signal).finally(finish);
        return;
      }

      const stores = new Map();
      const products = entries.map(([key, listing]) => {
        const target = verify.policyTarget(listing);
        if (target) {
          if (!stores.has(target.key)) stores.set(target.key, { target, keys: [] });
          const group = stores.get(target.key);
          if (!group.target.store.product && target.store.product) group.target = target;
          group.keys.push(key);
        }
        return { target, key, listing };
      });
      const checkStore = async ({ target, keys }) => {
        const evidence = await verify.checkPolicy(target);
        for (const key of keys) publishEvidence(key, evidence);
      };
      const groups = [...stores.values()];
      const known = groups.filter(({ target }) => target.known).sort((a, b) => a.target.priority - b.target.priority);
      const policies = Promise.all([
        checkInParallel(known, 4, checkStore, signal),
        checkInParallel(groups.filter(({ target }) => !target.known), workersPerSearch, checkStore, signal)
      ]);
      const offers = checkInParallel(products, workersPerSearch, async ({ key, target, listing }) => {
        const evidence = await verify.checkProduct(listing, (facts) => publishFacts(key, facts));
        if (evidence || !target) publishEvidence(key, evidence);
      }, signal);

      const batches = [];
      if (readPhotoColors) {
        const photos = entries.filter(([, listing]) => !listing.colors?.length && listing.imageUrl);
        for (let index = 0; index < photos.length; index += 5) batches.push(photos.slice(index, index + 5));
      }
      const colors = checkInParallel(batches, 2, async (batch) => {
        const results = await readPhotoColors(batch.map(([, listing]) => listing), signal);
        for (const { index, color } of results) publishFacts(batch[index][0], { photoColor: color });
      }, signal);
      void Promise.allSettled([policies, offers, colors]).then(finish);
    });
    runNext();
    return { ...described, deliveryCheckId: id };
  }

  function read(id) {
    const job = jobs.get(id);
    if (!job || job.expiresAt <= now()) return null;
    return { done: job.done, updates: [...job.updates], ...(job.facts.size && { facts: [...job.facts] }) };
  }

  return { start, read };
}
