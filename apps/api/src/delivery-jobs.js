import { randomUUID } from 'node:crypto';
import { createDeliveryVerifier } from './delivery-verification.js';

const jobLifetime = 5 * 60_000;
const checkTimeout = 60_000;
const workersPerSearch = 5;
const maxJobs = 100;
const maxActiveJobs = 10;

export function createDeliveryJobs({ forSearch = createDeliveryVerifier(), now = Date.now } = {}) {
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
    const candidates = new Map();
    for (const listing of [...result.discovery, ...(result.unconfirmed ?? []), ...(result.similar ?? [])]) {
      candidates.set(listing.id ?? listing.url, listing);
    }
    if (!candidates.size) return result;
    const time = now();
    for (const [id, job] of jobs) {
      if (job.expiresAt <= time) jobs.delete(id);
    }
    if (jobs.size >= maxJobs) {
      const oldest = [...jobs].find(([, job]) => job.done);
      if (!oldest) return result;
      jobs.delete(oldest[0]);
    }

    const id = randomUUID();
    const job = { expiresAt: time + jobLifetime, done: false, updates: [] };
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
      const entries = candidates.entries();

      async function checkListings() {
        for (const [key, listing] of entries) {
          if (signal.aborted) return;
          const evidence = await Promise.resolve().then(() => verify(listing)).catch(() => null);
          if (!signal.aborted) job.updates.push([key, evidence]);
        }
      }

      void Promise.allSettled(Array.from({ length: Math.min(candidates.size, workersPerSearch) }, checkListings)).then(finish);
    });
    runNext();
    return { ...result, deliveryCheckId: id };
  }

  function read(id) {
    const job = jobs.get(id);
    if (!job || job.expiresAt <= now()) return null;
    return { done: job.done, updates: job.updates };
  }

  return { start, read };
}
