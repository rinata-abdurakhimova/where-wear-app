import { readFile } from 'node:fs/promises';
import { InterpretationUnavailableError } from '../../../packages/ai/src/errors.js';
import { interpretQuery } from '../../../packages/ai/src/index.js';
import { createApp } from './app.js';
import { searchLiveRetailers } from './live-search.js';

const port = Number(process.env.PORT ?? 3000);
const useGemini = process.argv.includes('--gemini');

if (useGemini && !process.env.GEMINI_API_KEY?.trim()) {
  throw new Error('Set GEMINI_API_KEY in the API environment or in packages/ai/.env to use Gemini.');
}

const catalogPath = new URL('../fixtures/catalog.json', import.meta.url);
const catalog = useGemini ? undefined : JSON.parse(await readFile(catalogPath, 'utf8'));

async function interpretWithGemini(input) {
  try {
    return await interpretQuery(input, { provider: 'gemini' });
  } catch (error) {
    const reason = error instanceof InterpretationUnavailableError
      ? error.message
      : 'Unexpected interpretation error.';
    console.warn('Gemini interpretation failed:', reason);
    throw error;
  }
}

const app = createApp({
  loadCatalog: () => catalog,
  interpretQuery: useGemini ? interpretWithGemini : undefined,
  searchLive: useGemini ? searchLiveRetailers : undefined
});

app.listen(port, '127.0.0.1', () => {
  console.log(`WhereWear API listening at http://127.0.0.1:${port} (${useGemini ? 'live retailer search' : 'demo catalog'})`);
});
