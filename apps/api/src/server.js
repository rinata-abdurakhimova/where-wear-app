import { readFile } from 'node:fs/promises';
import { createApp } from './app.js';

const catalogPath = new URL('../fixtures/catalog.json', import.meta.url);
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const port = Number(process.env.PORT ?? 3000);
const app = createApp({ loadCatalog: () => catalog });

app.listen(port, '127.0.0.1', () => {
  console.log(`WhereWear API listening at http://127.0.0.1:${port}`);
});
