// Rebuilds snapshot/catalog.json from the source records in sources/.
//   npm run build   writes the snapshot
//   npm run check   fails if the committed snapshot is out of date
import { readFile, writeFile } from 'node:fs/promises';
import { buildSnapshot } from '../src/build.js';
import { SNAPSHOT_PATH } from '../src/index.js';
import { validateCatalog } from '../src/validate.js';

const sourcesDir = new URL('../sources/', import.meta.url);
const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

const manifest = await readJson(new URL('manifest.json', sourcesDir));
const sources = await Promise.all(manifest.sources.map((file) => readJson(new URL(file, sourcesDir))));
const snapshot = buildSnapshot(manifest, sources);

const errors = validateCatalog(snapshot);
if (errors.length) {
  console.error(`The built snapshot is invalid:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}

const output = `${JSON.stringify(snapshot, null, 2)}\n`;
const variantCount = snapshot.products.reduce((sum, product) => sum + product.variants.length, 0);

if (process.argv.includes('--check')) {
  const current = await readFile(SNAPSHOT_PATH, 'utf8').catch(() => '');
  if (current.replace(/\r\n/g, '\n') !== output) {
    console.error('snapshot/catalog.json is out of date. Run `npm run build`.');
    process.exit(1);
  }
  console.log('snapshot/catalog.json is up to date.');
} else {
  await writeFile(SNAPSHOT_PATH, output);
  console.log(
    `Wrote ${SNAPSHOT_PATH}: ${snapshot.stores.length} stores, ` +
    `${snapshot.products.length} products, ${variantCount} variants (snapshot ${snapshot.snapshotAt}).`
  );
}
