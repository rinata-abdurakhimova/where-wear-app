import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogRetailers } from './catalog-retailers.js';
import { retailerWebsite } from './retailer-source.js';

const appRoot = fileURLToPath(new URL('../', import.meta.url));
const countries = new Set(['UA', 'DE', 'PL', 'GB', 'US']);

export async function readFeedSettings(env = process.env) {
  const configPath = env.WHERE_WEAR_FEEDS_FILE
    ? resolve(env.WHERE_WEAR_FEEDS_FILE) : join(appRoot, '.retailer-feeds.json');
  const directory = env.WHERE_WEAR_CATALOG_DIR
    ? resolve(env.WHERE_WEAR_CATALOG_DIR) : join(appRoot, '.retailer-catalog');
  const config = await readFile(configPath, 'utf8').catch((error) => {
    if (error.code === 'ENOENT' && !env.WHERE_WEAR_FEEDS_FILE) return '{"sources": []}';
    throw new Error('Could not read the retailer feed configuration.');
  });
  let sources;
  try {
    ({ sources } = JSON.parse(config.replace(/^\uFEFF/, '')));
  } catch {
    throw new Error('The retailer feed configuration must be JSON.');
  }
  if (!Array.isArray(sources)) throw new Error('Set a sources array in the retailer feed configuration.');

  const ids = new Set();
  return {
    directory,
    sources: sources.map((source, index) => {
      const { id, retailerId, country, path, urlEnv, seller, delimiter = ',', staleAfterHours = 24,
        columns = {}, linkHosts = [] } = source ?? {};
      const hasPath = typeof path === 'string' && Boolean(path.trim());
      const hasUrl = typeof urlEnv === 'string' && /^[A-Z_][A-Z0-9_]*$/.test(urlEnv);
      if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ids.has(id) ||
          !catalogRetailers.has(retailerId) || !countries.has(country) ||
          hasPath === hasUrl || (path !== undefined && !hasPath) || (urlEnv !== undefined && !hasUrl) ||
          (seller !== undefined && (typeof seller !== 'string' || !seller.trim())) ||
          ![',', ';', '\t'].includes(delimiter) || !Number.isFinite(staleAfterHours) || staleAfterHours <= 0 ||
          !columns || typeof columns !== 'object' || Array.isArray(columns) ||
          !Object.values(columns).every((name) => typeof name === 'string' && name.trim()) ||
          !Array.isArray(linkHosts) || !linkHosts.every((host) => typeof host === 'string' &&
            retailerWebsite('https://' + host)?.hostname === host.toLowerCase())) {
        throw new Error(`Invalid retailer feed configuration for source #${index + 1}.`);
      }
      ids.add(id);
      return { id, retailerId, country, path: hasPath ? resolve(dirname(configPath), path) : undefined,
        urlEnv, seller: seller?.trim(), delimiter, staleAfterHours, columns,
        linkHosts: linkHosts.map((host) => host.toLowerCase()) };
    })
  };
}

function statePath(directory, source, kind) {
  return join(directory, `${source.id}.${kind}.json`);
}

export async function writeFeedState(directory, source, kind, state) {
  const destination = statePath(directory, source, kind);
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify({ retailerId: source.retailerId, country: source.country, ...state }), 'utf8');
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function createFeedCatalogReader({ directory, sources }) {
  const cache = new Map();

  async function readState(source, kind) {
    const path = statePath(directory, source, kind);
    try {
      const { mtimeMs, ctimeMs, size, ino } = await stat(path);
      const key = `${mtimeMs}:${ctimeMs}:${size}:${ino}`;
      const cached = cache.get(path);
      if (cached?.key === key) return cached.value;
      const value = JSON.parse(await readFile(path, 'utf8'));
      if (value?.retailerId !== source.retailerId || value?.country !== source.country) return null;
      cache.set(path, { key, value });
      return value;
    } catch (error) {
      if (error.code === 'ENOENT') {
        cache.delete(path);
        return null;
      }
      throw error;
    }
  }

  async function readSource(source, now) {
    const [snapshot, failure] = await Promise.all([readState(source, 'snapshot'), readState(source, 'failure')]);
    const issue = failure && (!snapshot || failure.startedAt > snapshot.startedAt) ? failure.message : null;
    if (!snapshot) return { available: false, products: [], issue };
    const expiresAfterMs = source.staleAfterHours * 3_600_000;
    const isStale = (date) => now - Date.parse(date) >= expiresAfterMs;
    const products = snapshot.products.map((product) => {
      const sourceDate = product.updatedAt ?? snapshot.updatedAt;
      const checkedAt = sourceDate && sourceDate < snapshot.importedAt ? sourceDate : snapshot.importedAt;
      return { ...product, checkedAt, stale: isStale(checkedAt) };
    });
    const stale = isStale(snapshot.importedAt) || products.some((product) => product.stale);
    return {
      available: products.length > 0,
      products,
      issue: issue ?? (!products.length ? 'The imported feed has no offers.' : stale ? 'Some catalog data needs a refresh.' : null)
    };
  }

  return async function loadFeedCatalogs(country, now = Date.now()) {
    const configured = sources.filter((source) => source.country === country);
    const outcomes = await Promise.allSettled(configured.map((source) => readSource(source, now)));
    const catalogs = new Map();
    for (const [index, source] of configured.entries()) {
      const outcome = outcomes[index];
      const result = outcome.status === 'fulfilled' ? outcome.value : {
        available: false, products: [], issue: 'Could not read the imported catalog.'
      };
      const catalog = catalogs.get(source.retailerId) ?? { available: false, products: [], issues: [] };
      catalog.available ||= result.available;
      for (const product of result.products) catalog.products.push(product);
      if (result.issue && !catalog.issues.includes(result.issue)) catalog.issues.push(result.issue);
      catalogs.set(source.retailerId, catalog);
    }
    return catalogs;
  };
}
