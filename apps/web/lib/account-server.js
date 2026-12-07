import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { categories, colorOptions, cutsFor, measurementFields, patternOptions } from '../../../packages/ai/src/wardrobe.js';
import { wardrobeReviewSecret } from '../../../packages/ai/src/wardrobe-review-secret.js';
import { isCountryCode } from '../../../packages/geo/countries.js';
import { siteLanguage } from '../../../packages/i18n/locales.js';
import { currencies, departments, readBudget, readStoreUrl, storeDomain } from './account-fields.js';

export class AccountInputError extends Error {}

export async function accountClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const jar = await cookies();
  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, sameSite: 'lax', secure: process.env.WHERE_WEAR_APP_ORIGIN?.startsWith('https:') ?? false, path: '/' },
    cookies: { getAll: () => jar.getAll(),
      setAll: (items) => items.forEach(({ name, value, options }) => jar.set(name, value, options)),
    },
  });
}

export function appOrigin(request) {
  return new URL(process.env.WHERE_WEAR_APP_ORIGIN || request.url).origin;
}

export function field(value, maximum) {
  if (typeof value !== 'string' || value.trim().length > maximum) throw new AccountInputError('Check the lengths of the fields.');
  return value.trim();
}

function stringList(value, maximum) {
  if (!Array.isArray(value) || value.length > maximum) throw new AccountInputError('Check the saved preferences or store list.');
  return [...new Set(value.map((entry) => field(entry, 2048)).filter(Boolean))];
}

export function validatedProfile(profile) {
  if (!profile || !isCountryCode(profile.country)) throw new AccountInputError('Choose a destination using a two-letter country code.');
  const { currency, language = '' } = profile;
  if (currency !== '' && !currencies.includes(currency)) throw new AccountInputError('Choose a supported currency.');
  if (language !== '' && !siteLanguage(language)) throw new AccountInputError('Choose a supported site language.');
  const audience = profile.audience ?? '';
  if (audience !== '' && !departments.some(([value]) => value === audience)) {
    throw new AccountInputError('Choose a supported department.');
  }
  const budget = field(profile.budget, 30);
  const budgetCurrency = budget ? currency || profile.budgetCurrency : '';
  if (budget && !currencies.includes(budgetCurrency)) throw new AccountInputError('Choose a supported currency.');
  try {
    readBudget(budget);
  } catch (error) {
    throw new AccountInputError(error.message);
  }
  return {
    country: profile.country, currency, language, audience, budget, budgetCurrency, city: field(profile.city, 100),
    sizes: stringList(profile.sizes, 150), styles: stringList(profile.styles, 300), colors: stringList(profile.colors, 300),
  };
}

export function validatedStores({ storeIds, websites }) {
  try {
    return {
      store_ids: stringList(storeIds, 100),
      websites: [...new Map(stringList(websites, 100).map((address) => {
        const url = readStoreUrl(address);
        return [storeDomain(url), url.href];
      })).values()],
    };
  } catch (error) {
    throw new AccountInputError(error.message);
  }
}

async function readBody(request, maxBytes, message) {
  if (!request.body || Number(request.headers.get('content-length')) > maxBytes) throw new AccountInputError(message);
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new AccountInputError(message);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(request, maxBytes = 64 * 1024) {
  const bytes = await readBody(request, maxBytes, 'This request is too large.');
  try {
    const data = JSON.parse(bytes.toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new AccountInputError('Send a valid account request.');
  }
}

export const wardrobeColumns = 'id,category,name,color,cut,pattern,size_on_label,measurements,created_at';

function attribute(value, options) {
  return options.includes(value) ? value : '';
}

export function validatedWardrobeItem(value) {
  const { category } = value ?? {};
  if (!categories.includes(category)) throw new AccountInputError('Choose a category for this item.');
  const measurements = {};
  for (const key of measurementFields(category)) {
    const entry = value.measurements?.[key];
    if (entry === '' || entry === undefined) continue;
    const input = String(entry).trim().replace(',', '.');
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(input) || !Number.isFinite(Number(input)) || Number(input) <= 0) {
      throw new AccountInputError('Enter positive measurements in centimeters.');
    }
    measurements[key] = Number(input);
  }
  return {
    category, measurements, name: field(value.name ?? '', 100), size_on_label: field(value.sizeOnLabel ?? '', 40),
    color: attribute(value.color, colorOptions), cut: attribute(value.cut, cutsFor(category)),
    pattern: attribute(value.pattern, patternOptions),
  };
}

const photoLimit = 5 * 1024 * 1024;
const formats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
const photoMessage = 'Choose one readable JPEG, PNG, or WebP photo up to 5 MiB.';

export async function photoForm(request) {
  let form;
  try {
    const bytes = await readBody(request, photoLimit + 32 * 1024, photoMessage);
    form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type') ?? '' } }).formData();
  } catch {
    throw new AccountInputError(photoMessage);
  }
  const photo = form.get('photo');
  if (form.getAll('photo').length !== 1 || !photo || typeof photo === 'string' ||
      !Object.hasOwn(formats, photo.type) || !photo.size || photo.size > photoLimit) throw new AccountInputError(photoMessage);

  try {
    const image = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 30_000_000, failOn: 'error' });
    const metadata = await image.metadata();
    if (metadata.format !== formats[photo.type]) throw new Error();
    const resized = image.rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' });
    const full = await resized.clone().jpeg({ quality: 82 }).toBuffer();
    const bytes = full.length <= 524288 ? full : await resized.jpeg({ quality: 64 }).toBuffer();
    if (bytes.length > 524288) throw new Error();
    return { form, bytes };
  } catch {
    throw new AccountInputError(photoMessage);
  }
}

export async function reviewWardrobePhoto(bytes) {
  const url = new URL('/internal/wardrobe-photo-review', process.env.WHERE_WEAR_API_ORIGIN ?? 'http://127.0.0.1:3000');
  const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  const secret = wardrobeReviewSecret(resolve(process.cwd(), '../..'), local);
  if (!secret) throw new Error('Wardrobe reviewer has not been configured.');
  const form = new FormData();
  form.set('reference', new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }), 'wardrobe.jpg');
  const response = await fetch(url, {
    method: 'POST', body: form, headers: { 'X-Wardrobe-Review-Secret': secret },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`Wardrobe reviewer returned HTTP ${response.status}.`);
  return response.json();
}
