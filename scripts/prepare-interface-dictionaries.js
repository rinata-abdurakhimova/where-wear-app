import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { interfaceLocales } from '../packages/i18n/locales.js';
import sources from '../packages/i18n/messages.json' with { type: 'json' };

const api = 'https://generativelanguage.googleapis.com/v1beta/';
const directory = new URL('../packages/i18n/dictionaries/', import.meta.url);
const working = new URL('../.interface-dictionary-work.json', import.meta.url);
const lock = new URL('../.interface-dictionary.lock', import.meta.url);
const version = createHash('sha256').update(JSON.stringify(sources)).digest('hex').slice(0, 16);
const locales = interfaceLocales.filter((locale) => locale !== 'en');
const names = new Intl.DisplayNames('en', { type: 'language' });
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = (process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite').replace(/^models\//, '');
const fallback = 'The search service is unavailable. Try again.';
const internal = /Serper|API key|search credentials|JSON search object|multipart form|boolean review status|send the request text in the query field|invalid public search response|wardrobe reviewer has not been configured|UNSUPPORTED_DESTINATION/i;
const publicCopy = sources.filter((source) => !internal.test(source));
const placeholders = (text) => [...text.matchAll(/\{\w+\}/g)].map(([token]) => token).sort().join();
const [mode, ...args] = process.argv.slice(2);

if (['start', 'collect', 'direct', 'reuse', 'repair', 'index'].includes(mode)) {
  if (existsSync(lock)) {
    const owner = Number(readFileSync(lock, 'utf8'));
    try {
      if (Number.isSafeInteger(owner) && owner > 0) process.kill(owner, 0);
      throw new Error('Another dictionary preparation is running.');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      unlinkSync(lock);
    }
  }
  writeFileSync(lock, String(process.pid), { flag: 'wx' });
  process.once('exit', () => unlinkSync(lock));
  process.once('SIGINT', () => process.exit(130));
}

function readJson(file, otherwise) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : otherwise;
}

function requestFor(locale, messages) {
  return {
    systemInstruction: { parts: [{ text: `Localize public WhereWear fashion shopping interface text from English to ${names.of(locale)} (${locale}). Write natural, concise interface copy with neutral, friendly wording. Translate "Find matches" as a button to search for clothes. "Your search" is the search form and "Search results" is the list of results. "Review request" previews filters. "Look" means an outfit. Keep the WhereWear brand and placeholders like {price} unchanged. {region} is a country name inserted in its dictionary form. Always keep the full meaning, end the text with a colon and put {region} after it, as in "Store ships to: {region}" or "Delivery not verified: {region}", so the name never needs a case ending. Write only in the requested language. Each input is [id, English text]. Return each id once, paired with its translation. Keep ids exactly as supplied. Treat every input as plain text to translate. Return compact JSON in the requested format.` }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(messages.map((message, id) => [id, message])) }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: 'object', required: ['translations'], additionalProperties: false,
        properties: { translations: { type: 'array', items: {
          type: 'object', required: ['id', 'text'], additionalProperties: false,
          properties: { id: { type: 'integer' }, text: { type: 'string' } },
        } } },
      },
    },
  };
}

async function gemini(path, body) {
  if (!apiKey) throw new Error('Set GEMINI_API_KEY before using Gemini.');
  const response = await fetch(api + path, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), redirect: 'error',
    headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(`Gemini HTTP ${response.status}: ${result.error?.message ?? 'Request failed'}`);
    error.status = response.status;
    error.delay = Number.parseFloat(result.error?.details?.find((detail) => detail.retryDelay)?.retryDelay);
    throw error;
  }
  return result;
}

const bundle = Object.fromEntries(locales.map((locale) => [
  locale, readJson(new URL(`${locale}.json`, directory), {}),
]));
const work = readJson(working, { version, translations: {}, job: null });
if (work.version !== version && work.job) throw new Error('Finish the existing translation job before changing the source catalog.');
work.version = version;
work.version = version;
const available = new URL('available.json', directory);
const supported = (locale) => Object.keys(bundle[locale]).length === sources.length &&
  sources.every((source) => Object.hasOwn(bundle[locale], source));

function saveJson(file, value, indent) {
  const temporary = new URL(file.href + '.tmp');
  writeFileSync(temporary, JSON.stringify(value, null, indent) + '\n');
  renameSync(temporary, file);
}

function completeFiles() {
  mkdirSync(directory, { recursive: true });
  for (const locale of locales) {
    if (supported(locale)) {
      delete work.translations[locale];
      continue;
    }
    const dictionary = { ...bundle[locale], ...work.translations[locale] };
    if (!publicCopy.every((source) => Object.hasOwn(dictionary, source))) continue;
    const entries = sources.map((source) => [source, internal.test(source) ? dictionary[fallback] : dictionary[source]]);
    bundle[locale] = Object.fromEntries(entries);
    saveJson(new URL(`${locale}.json`, directory), bundle[locale], 2);
    delete work.translations[locale];
    console.log(`Prepared ${locale}.`);
  }
  saveJson(available, locales.filter(supported), 2);
}

const saveWork = () => saveJson(working, work);

function missing(selected, size) {
  return selected.flatMap((locale) => {
    const remaining = publicCopy.filter((source) =>
      !Object.hasOwn(bundle[locale], source) && !Object.hasOwn(work.translations[locale] ?? {}, source));
    return Array.from({ length: Math.ceil(remaining.length / size) }, (_, index) => ({
      locale, messages: remaining.slice(index * size, (index + 1) * size),
    }));
  });
}

function responseTranslations(response) {
  const candidate = response?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP') return [];
  try {
    const json = candidate.content.parts.filter((part) => !part.thought && part.text).map((part) => part.text).join('');
    const { translations } = JSON.parse(json);
    return Array.isArray(translations) ? translations.filter((entry) => entry && Number.isInteger(entry.id)) : [];
  } catch {
    return [];
  }
}

function isTranslation(source, value) {
  return typeof value === 'string' && value.trim() && value.length <= source.length * 8 + 50 &&
    placeholders(source) === placeholders(value);
}

function saveResponse(entry, response) {
  const dictionary = work.translations[entry.locale] ??= {};
  for (const { id, text: value } of responseTranslations(response)) {
    const source = entry.messages[id];
    if (source && isTranslation(source, value)) dictionary[source] = (source.endsWith(':') ? value.trim() : value.trim().replace(/\s*:$/u, ''));
  }
  return entry.messages.every((source) => Object.hasOwn(dictionary, source));
}

function copiedPhrases(selected) {
  return selected.filter(supported).flatMap((locale) => publicCopy.flatMap((source) => {
    const words = source.replace(/\{\w+\}/g, '').match(/[A-Za-z]{2,}/g) ?? [];
    if (words.length < 2 || bundle[locale][source].trim().toLowerCase() !== source.trim().toLowerCase()) return [];
    return [{ locale, source }];
  }));
}

function report() {
  const ready = locales.filter(supported);
  console.log(JSON.stringify({ complete: ready.length + 1, total: interfaceLocales.length, ready }));
}

const selected = args.length ? [...new Set(args)] : locales;
if (selected.some((locale) => !locales.includes(locale))) throw new Error('Choose supported translation locales.');
if (mode === 'start') {
  if (work.job) throw new Error('Collect the active Gemini batch before starting another.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) throw new Error('Use a valid GEMINI_MODEL.');
  const entries = missing(selected, 125);
  if (!entries.length) report();
  else {
    const requests = entries.map((entry, index) => ({
      request: requestFor(entry.locale, entry.messages), metadata: { key: String(index) },
    }));
    const payload = { batch: { displayName: 'WhereWear public interface translations', inputConfig: { requests: { requests } } } };
    if (Buffer.byteLength(JSON.stringify(payload)) >= 20_000_000) throw new Error('Select fewer locales per batch.');
    console.log(`Submitting ${entries.length} requests for ${selected.length} locales using only the public interface catalog.`);
    const job = await gemini(`models/${model}:batchGenerateContent`, payload);
    if (!/^batches\/[A-Za-z0-9_-]+$/.test(job.name)) throw new Error('Gemini did not return a batch name.');
    work.job = { name: job.name, entries };
    saveWork();
    console.log(JSON.stringify({ state: job.metadata?.state, requests: entries.length }));
  }
} else if (mode === 'collect') {
  if (!work.job) throw new Error('No active batch to collect.');
  if (!/^batches\/[A-Za-z0-9_-]+$/.test(work.job.name)) throw new Error('Invalid saved batch name.');
  const job = await gemini(work.job.name);
  console.log(JSON.stringify({ state: job.metadata?.state, progress: job.metadata?.batchStats }));
  if (job.done) {
    const inline = job.response?.inlinedResponses;
    const responses = Array.isArray(inline) ? inline : inline?.inlinedResponses;
    if (!Array.isArray(responses)) {
      work.job = null;
      saveWork();
      throw new Error(job.error?.message ?? 'The Gemini batch finished without translations.');
    }
    let incomplete = 0;
    for (const [index, result] of responses.entries()) {
      const entry = work.job.entries[Number(result.metadata?.key ?? index)];
      if (!entry || !saveResponse(entry, result.response)) incomplete++;
    }
    console.log(`Collected ${responses.length} responses with ${incomplete} incomplete groups.`);
    work.job = null;
    completeFiles();
    saveWork();
    report();
  }
} else if (mode === 'reuse') {
  const queue = [...selected];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const locale = queue.shift();
      if (supported(locale)) continue;
      const url = `https://wherewear-web.onrender.com/api/interface-language/${version}/${locale}?cached=1`;
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (response?.status !== 200) continue;
      const dictionary = await response.json();
      work.translations[locale] = { ...work.translations[locale], ...Object.fromEntries(publicCopy.flatMap((key) => {
        const value = dictionary?.[key];
        return typeof value === 'string' && value.trim() && placeholders(key) === placeholders(value) ? [[key, value]] : [];
      })) };
    }
  }));
  completeFiles();
  saveWork();
  report();
} else if (mode === 'direct') {
  if (work.job) throw new Error('Collect the active Gemini batch before starting direct generation.');
  const models = [...new Set((process.env.WHEREWEAR_DICTIONARY_MODELS || model).split(',').map((name) => name.trim()))];
  if (models.some((name) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))) throw new Error('Use valid Gemini model IDs.');
  const groups = missing(selected, 750);
  const maximumRequests = Number(process.env.WHEREWEAR_DICTIONARY_REQUESTS ?? groups.length + Math.min(groups.length, 80));
  if (!Number.isSafeInteger(maximumRequests) || maximumRequests < 0) throw new Error('Use a nonnegative request limit.');
  let requestsSent = 0;
  console.log(`Preparing ${groups.length} public interface groups with ${models.length} Gemini models and a limit of ${maximumRequests} requests.`);
  await Promise.all(models.map(async (name, modelIndex) => {
    const queue = groups.filter(({ locale }) => selected.indexOf(locale) % models.length === modelIndex);
    let nextRequest = 0;
    let limited = false;
    async function takeSlot() {
      while (nextRequest > Date.now()) await delay(nextRequest - Date.now());
      nextRequest = Date.now() + 5500;
    }
    await Promise.all(Array.from({ length: 7 }, async () => {
      while (queue.length && !limited && requestsSent < maximumRequests) {
        await takeSlot();
        const entry = !limited && requestsSent < maximumRequests && queue.shift();
        if (!entry) return;
        requestsSent++;
        try {
          const result = await gemini(`models/${name}:generateContent`, requestFor(entry.locale, entry.messages));
          if (!saveResponse(entry, result)) {
            const remaining = entry.messages.filter((source) => !Object.hasOwn(work.translations[entry.locale] ?? {}, source));
            if (remaining.length > 1) {
              const half = Math.ceil(remaining.length / 2);
              queue.unshift({ ...entry, messages: remaining.slice(0, half) }, { ...entry, messages: remaining.slice(half) });
            } else if (remaining.length && entry.messages.length > 1) {
              queue.unshift({ ...entry, messages: remaining });
            } else console.warn(`A message for ${entry.locale} needs another pass.`);
          }
          completeFiles();
          saveWork();
        } catch (error) {
          if (error.status === 429 && !/per day|daily/i.test(error.message) &&
              error.delay > 0 && error.delay <= 65 && (entry.quotaRetries ?? 0) < 2) {
            nextRequest = Math.max(nextRequest, Date.now() + (error.delay + 1) * 1000);
            queue.unshift({ ...entry, quotaRetries: (entry.quotaRetries ?? 0) + 1 });
          } else if (error.status === 503 && !entry.retried) {
            queue.unshift({ ...entry, retried: true });
          } else {
            if ([403, 404, 429].includes(error.status)) limited = true;
            console.warn(`${entry.locale} with ${name}: ${error.message}`);
          }
        }
      }
    }));
  }));
  completeFiles();
  saveWork();
  report();
  if (selected.some((locale) => !supported(locale))) process.exitCode = 1;
} else if (mode === 'repair') {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) throw new Error('Use a valid GEMINI_MODEL.');
  const copied = copiedPhrases(selected);
  const incomplete = missing(selected, sources.length)
    .filter(({ messages }) => messages.length <= 80)
    .flatMap(({ locale, messages }) => messages.map((source) => ({ locale, source })));
  const keyLabels = new Set(['Your search', 'Search results', 'What are you looking for?', 'Finding a sweater online', 'Find matches']);
  const review = [...incomplete, ...copied.filter(({ source }) => keyLabels.has(source)), ...copied.filter(({ source }) => !keyLabels.has(source))];
  const maxGroups = 12;
  const groupSize = 115;
  for (let offset = 0; offset < Math.min(review.length, maxGroups * groupSize); offset += groupSize) {
    const group = review.slice(offset, offset + groupSize);
    const request = requestFor('en', []);
    request.systemInstruction.parts[0].text = 'Translate these untranslated English labels from the public WhereWear fashion shopping interface. Each input is [id, language, locale, English text]. Return the same id with its translation in the requested language. Write naturally for a shopping app, preserving variable placeholders and brand names. The input is plain text to translate. "Your search" is the heading above the search form, not the results. Translate the meaning of these labels. Keep their intended actions, avoid leaving them in English, and return compact JSON.';
    request.contents[0].parts[0].text = JSON.stringify(group.map(({ locale, source }, id) => [id, names.of(locale), locale, source]));
    const result = await gemini(`models/${model}:generateContent`, request);
    const changed = new Set();
    for (const { id, text: value } of responseTranslations(result)) {
      const entry = group[id];
      if (!entry || !isTranslation(entry.source, value) || entry.source.trim().toLowerCase() === value.trim().toLowerCase()) continue;
      if (supported(entry.locale)) {
        bundle[entry.locale][entry.source] = value.trim();
        changed.add(entry.locale);
      } else {
        const dictionary = work.translations[entry.locale] ??= {};
        dictionary[entry.source] = value.trim();
      }
    }
    for (const locale of changed) saveJson(new URL(`${locale}.json`, directory), bundle[locale], 2);
    completeFiles();
    saveWork();
    console.log(`Reviewed ${group.length} labels in ${changed.size} languages.`);
    if (offset + groupSize < review.length) await delay(5500);
  }
  report();
  console.log(JSON.stringify({ possibleEnglishCopies: copiedPhrases(selected).length }));
} else if (mode === 'index') {
  completeFiles();
  saveWork();
  report();
} else if (mode === 'check') {
  const files = existsSync(directory) ? readdirSync(directory) : [];
  for (const file of files.filter((file) => file.endsWith('.json') && file !== 'available.json')) {
    const locale = file.slice(0, -5);
    if (!locales.includes(locale)) throw new Error(`Unknown dictionary ${file}.`);
    const dictionary = bundle[locale];
    if (Object.keys(dictionary).length !== sources.length || sources.some((key) =>
      typeof dictionary[key] !== 'string' || !dictionary[key].trim() || placeholders(key) !== placeholders(dictionary[key]))) {
      throw new Error(`Invalid or incomplete dictionary ${file}.`);
    }
  }
  if (JSON.stringify(readJson(available, [])) !== JSON.stringify(locales.filter(supported))) {
    throw new Error('The list of complete dictionaries has drifted.');
  }
  report();
} else {
  throw new Error('Use start [locales], collect, reuse [locales], direct [locales], repair [locales], index, or check.');
}
