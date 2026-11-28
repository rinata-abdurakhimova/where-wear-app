import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { validateCatalog } from './validate.js';

export { resolveDelivery } from './delivery.js';
export { validateCatalog } from './validate.js';

/** Absolute path of the committed, reproducible catalog snapshot. */
export const SNAPSHOT_PATH = fileURLToPath(new URL('../snapshot/catalog.json', import.meta.url));

const cache = new Map();

async function readSnapshot(path) {
  if (!cache.has(path)) {
    cache.set(path, readFile(path, 'utf8').then((text) => {
      const snapshot = JSON.parse(text);
      const errors = validateCatalog(snapshot);
      if (errors.length) throw new Error(`Invalid catalog snapshot ${path}:\n- ${errors.join('\n- ')}`);
      return snapshot;
    }));
    cache.get(path).catch(() => cache.delete(path));
  }
  return cache.get(path);
}

/**
 * Loads the catalog snapshot as { snapshotAt, stores, products }.
 * Each call returns a fresh copy, so callers may modify the result.
 */
export async function loadCatalog({ path = SNAPSHOT_PATH } = {}) {
  const { snapshotAt, stores, products } = await readSnapshot(path);
  return structuredClone({ snapshotAt, stores, products });
}

/** Loads the snapshot description and per-store provenance notes. */
export async function loadCatalogProvenance({ path = SNAPSHOT_PATH } = {}) {
  const { snapshotAt, description, provenance } = await readSnapshot(path);
  return structuredClone({ snapshotAt, description, provenance });
}
