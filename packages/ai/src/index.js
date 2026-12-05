import { InterpretationUnavailableError } from './errors.js';
import { fixtureProvider } from './providers/fixture.js';
import { geminiProvider } from './providers/gemini.js';
import { normalizeRequirements } from './requirements.js';
import { isValidInterpretation } from './validation.js';
import { shoppingCurrencies } from '../../geo/currencies.js';

const photoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const maxPhotoBytes = 5 * 1024 * 1024;

function validateInput({ query, reference, currency }) {
  if (query !== undefined && typeof query !== 'string') throw new TypeError('The query must be text.');
  const trimmed = query?.trim();
  if (!trimmed && reference === undefined) throw new TypeError('Enter a query or attach a reference image.');

  const input = {};
  if (trimmed) input.query = trimmed;
  if (currency !== undefined) {
    if (!shoppingCurrencies.includes(currency)) throw new TypeError('Choose a supported currency.');
    input.currency = currency;
  }
  if (reference !== undefined) {
    const { bytes, mimeType } = reference ?? {};
    if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > maxPhotoBytes ||
        !photoTypes.has(mimeType)) {
      throw new TypeError('Choose one JPEG, PNG, or WebP image up to 5 MiB.');
    }
    input.reference = { bytes, mimeType };
  }
  return input;
}

function getProvider(provider) {
  if (provider === 'fixture') return fixtureProvider;
  if (provider === 'gemini') return geminiProvider;
  if (provider && typeof provider === 'object' && typeof provider.interpret === 'function') return provider;
  throw new InterpretationUnavailableError('Set a supported interpretation provider.');
}

async function interpretWithProvider(adapter, request) {
  const result = await adapter.interpret(request);
  if (!isValidInterpretation(result, request)) {
    throw new InterpretationUnavailableError('The provider returned invalid search criteria.');
  }
  return normalizeRequirements(result);
}

export async function interpretQuery(input, { provider = 'fixture' } = {}) {
  const request = validateInput(input);
  const adapter = getProvider(provider);
  const { query, reference, currency } = request;

  try {
    if (!query || !reference) return await interpretWithProvider(adapter, request);

    const [text, photo] = await Promise.all([
      interpretWithProvider(adapter, { query, ...(currency && { currency }) }),
      interpretWithProvider(adapter, { reference })
    ]);
    return {
      requirements: text.requirements,
      preferences: [...new Set([...text.preferences, ...photo.preferences])],
      warnings: [...new Set([...text.warnings, ...photo.warnings])]
    };
  } catch (error) {
    if (error instanceof InterpretationUnavailableError) throw error;
    throw new InterpretationUnavailableError();
  }
}
