import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleReference } from '../fixtures/reference-1px.js';
import { interpretQuery } from '../src/index.js';
import { extractGeminiUrl, geminiProvider, geminiRetry } from '../src/providers/gemini.js';

const options = { provider: 'gemini' };
const unavailable = { code: 'INTERPRETATION_UNAVAILABLE' };

function setEnv(t, variables) {
  for (const [name, value] of Object.entries(variables)) {
    const previous = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

function candidate(text, finishReason = 'STOP') {
  return Response.json({ candidates: [{ finishReason, content: { parts: [{ text }] } }] });
}

test('URL Context requires a successful retrieval of the exact requested URL', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const url = 'https://www.zalando.pl/legal';
  const excerpt = { quote: 'Zamówienia realizujemy na terenie Polski.' };
  let metadata;
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    assert.deepEqual(JSON.parse(request.body).tools, [{ urlContext: {} }]);
    return Response.json({ candidates: [{
      finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify(excerpt) }] },
      urlContextMetadata: { urlMetadata: metadata }
    }] });
  });
  const request = () => extractGeminiUrl({
    url, instructions: 'Quote the delivery policy.', parts: [{ text: url }], incompleteMessage: 'No delivery quote.'
  });
  assert.equal(await request(), null);
  metadata = [{ retrievedUrl: url, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_ERROR' }];
  assert.equal(await request(), null);
  metadata = [{ retrievedUrl: 'https://www.zalando.de/legal', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }];
  assert.equal(await request(), null);
  metadata = [{ retrievedUrl: url, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }];
  assert.deepEqual(await request(), excerpt);
});

test('Gemini sends the text and inline photo in separate requests with different schemas', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key', GEMINI_MODEL: 'test-configured-model' });
  const reference = sampleReference();
  const query = 'Find a black sweater in S, 100% wool, up to 3,000 UAH.';
  const text = {
    requirements: { color: 'black', size: 'S', fabric: { fiber: 'wool', minPercent: 100 }, maxPriceMinor: 300000 },
    preferences: [],
    warnings: []
  };
  const photo = { requirements: {}, preferences: ['red', 'ribbed'], warnings: [] };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const { parts } = JSON.parse(request.body).contents[0];
    return candidate(JSON.stringify(parts[0].text ? text : photo));
  });

  assert.deepEqual(await interpretQuery({ query, reference }, options), { ...text, preferences: photo.preferences });
  assert.equal(fetchMock.mock.callCount(), 2);
  const [textBody, photoBody] = fetchMock.mock.calls.map(({ arguments: [url, request] }) => {
    assert.equal(new URL(url).pathname, '/v1beta/models/test-configured-model:generateContent');
    assert.equal(new URL(url).search, '');
    assert.equal(new Headers(request.headers).get('x-goog-api-key'), 'test-only-key');
    assert.equal(request.method, 'POST');
    const body = JSON.parse(request.body);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(body.generationConfig.responseJsonSchema.required.sort(), ['preferences', 'requirements', 'warnings']);
    return body;
  });

  assert.deepEqual(textBody.contents[0].parts, [{ text: query }]);
  const textRequirements = textBody.generationConfig.responseJsonSchema.properties.requirements;
  assert.deepEqual(Object.keys(textRequirements.properties).sort(), ['color', 'fabric', 'features', 'maxPriceMinor', 'size']);
  assert.match(textBody.systemInstruction.parts[0].text, /requirements.*exclusively from the user's typed query/i);

  assert.deepEqual(photoBody.contents[0].parts, [
    { inlineData: { mimeType: 'image/png', data: reference.bytes.toString('base64') } }
  ]);
  const photoRequirements = photoBody.generationConfig.responseJsonSchema.properties.requirements;
  assert.deepEqual(photoRequirements.properties, {});
  assert.equal(photoRequirements.additionalProperties, false);
  assert.match(photoBody.systemInstruction.parts[0].text, /visual cues, including visible color, in preferences only/i);
});

test('Gemini receives the Ukrainian query with canonical English output rules', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const query = 'Знайди червоний светр розміру M, 100% бавовна, до 2500 грн';
  const expected = {
    requirements: { color: 'red', size: 'M', fabric: { fiber: 'cotton', minPercent: 100 }, maxPriceMinor: 250000 },
    preferences: [],
    warnings: []
  };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => candidate(JSON.stringify(expected)));

  assert.deepEqual(await interpretQuery({ query }, options), expected);
  assert.equal(fetchMock.mock.callCount(), 1);
  const [, request] = fetchMock.mock.calls[0].arguments;
  const body = JSON.parse(request.body);
  assert.deepEqual(body.contents[0].parts, [{ text: query }]);
  const prompt = body.systemInstruction.parts[0].text;
  assert.match(prompt, /regardless of the input language, including Ukrainian/i);
  assert.match(prompt, /requirements\.color.*requirements\.fabric\.fiber.*lowercase English.*"red".*"cotton"/);
  assert.match(prompt, /letter sizes.*requirements\.size.*uppercase.*"XS".*"M".*"XL"/);
  assert.match(prompt, /"грн" as UAH.*2500 грн.*250000/);
});

test('Gemini is instructed to omit fabric for zero-percent exclusions and return a warning', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const expected = { requirements: {}, preferences: [], warnings: ['Fiber exclusions are unsupported.'] };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => candidate(JSON.stringify(expected)));

  const query = 'Шукаю светр, 0% поліестеру';
  assert.deepEqual(await interpretQuery({ query }, options), expected);

  const body = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
  assert.deepEqual(body.contents[0].parts, [{ text: query }]);
  const prompt = body.systemInstruction.parts[0].text;
  assert.match(prompt, /0%.*"0% поліестеру".*"0% polyester".*"0% wool".*request to exclude/i);
  assert.match(prompt, /omit requirements\.fabric.*never emit minPercent: 0.*warnings.*fiber exclusions are unsupported/i);
});

test('Gemini is instructed to keep only the upper price bound in minor units and warn about the lower bound', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const expected = {
    requirements: { maxPriceMinor: 300000 },
    preferences: [],
    warnings: ['The lower price bound is unsupported and was omitted.']
  };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => candidate(JSON.stringify(expected)));

  const query = 'Шукаю светр від 1500 до 3000 грн';
  assert.deepEqual(await interpretQuery({ query }, options), expected);

  const body = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
  assert.deepEqual(body.contents[0].parts, [{ text: query }]);
  const { properties } = body.generationConfig.responseJsonSchema.properties.requirements;
  assert.equal(properties.maxPriceMinor.type, 'integer');
  assert.equal(Object.hasOwn(properties, 'minPriceMinor'), false);
  const prompt = body.systemInstruction.parts[0].text;
  assert.match(prompt, /price range.*only the upper bound.*requirements\.maxPriceMinor.*minor units/i);
  assert.match(prompt, /"від 1500 до 3000 грн".*maxPriceMinor.*300000/i);
  assert.match(prompt, /warnings.*lower price bound is unsupported and was omitted/i);
});

for (const model of ['gemini-3.5-flash-lite', ' \tgemini-3.5-flash-lite \r\n', ' models/gemini-3.5-flash-lite\r', ' \r\n']) {
  test(`Gemini forms the documented URL for model ${JSON.stringify(model)}`, async (t) => {
    setEnv(t, { GEMINI_API_KEY: ' \ttest-only-key \r\n', GEMINI_MODEL: model });
    const expected = { requirements: {}, preferences: [], warnings: [] };
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => candidate(JSON.stringify(expected)));

    assert.deepEqual(await interpretQuery({ query: 'Find a sweater.' }, options), expected);
    assert.equal(fetchMock.mock.callCount(), 1);
    const [url, request] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers['x-goog-api-key'], 'test-only-key');
  });
}

test('Gemini uses a closed requirements schema and photo-only instructions for absent or blank text', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key', GEMINI_MODEL: undefined });
  const reference = sampleReference();
  const expected = { requirements: {}, preferences: ['pink', 'cardigan'], warnings: [] };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => candidate(JSON.stringify(expected)));

  assert.deepEqual(await interpretQuery({ reference }, options), expected);
  assert.deepEqual(await geminiProvider.interpret({ query: ' \t\n', reference }), expected);
  assert.equal(fetchMock.mock.callCount(), 2);
  for (const { arguments: [url, request] } of fetchMock.mock.calls) {
    assert.equal(new URL(url).pathname, '/v1beta/models/gemini-3.5-flash-lite:generateContent');
    const body = JSON.parse(request.body);
    assert.deepEqual(body.contents[0].parts, [
      { inlineData: { mimeType: 'image/png', data: reference.bytes.toString('base64') } }
    ]);
    const schema = body.generationConfig.responseJsonSchema;
    assert.deepEqual(schema.required.sort(), ['preferences', 'requirements', 'warnings']);
    const requirements = schema.properties.requirements;
    assert.equal(requirements.type, 'object');
    assert.deepEqual(requirements.properties ?? {}, {});
    assert.equal(requirements.additionalProperties, false);
    const prompt = body.systemInstruction.parts[0].text;
    assert.match(prompt, /photo-only.*"requirements": \{\}/i);
    assert.match(prompt, /visual cues, including visible color, in preferences only/i);
  }
});

test('interpretQuery rejects the reported Gemini photo-only response with a hard color', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const raw = {
    requirements: { color: 'pink' },
    preferences: ['cardigan', 'crew neck', 'button down'],
    warnings: []
  };
  t.mock.method(globalThis, 'fetch', async () => candidate(JSON.stringify(raw)));

  await assert.rejects(interpretQuery({ reference: sampleReference() }, options), {
    ...unavailable,
    message: 'The provider returned invalid search criteria.'
  });
});

test('a missing Gemini key fails without making a network request', async (t) => {
  setEnv(t, { GEMINI_API_KEY: undefined });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected network request');
  });
  await assert.rejects(interpretQuery({ query: 'Find a sweater.' }, options), unavailable);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('Gemini rejects duplicate models prefixes before making a network request', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key', GEMINI_MODEL: 'models/models/gemini-2.5-flash' });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => candidate('{}'));
  await assert.rejects(interpretQuery({ query: 'Find a sweater.' }, options), {
    ...unavailable,
    message: /GEMINI_MODEL/
  });
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('Gemini explains a generation 404 without exposing the upstream body or switching models', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key', GEMINI_MODEL: 'gemini-2.5-flash' });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { status: 'NOT_FOUND', message: 'Raw provider detail containing test-only-key' }
  }, { status: 404 }));

  await assert.rejects(interpretQuery({ query: 'Find a sweater.' }, options), (error) => {
    assert.equal(error.code, unavailable.code);
    assert.match(error.message, /HTTP 404 .*generateContent/);
    assert.match(error.message, /GEMINI_MODEL/);
    assert.doesNotMatch(error.message, /test-only-key|Raw provider detail/);
    return true;
  });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('Gemini aborts a stalled fetch at its configured deadline and reports interpretation unavailable', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const timeout = AbortSignal.timeout;
  const timeoutMock = t.mock.method(AbortSignal, 'timeout', () => timeout(1));
  const fetchMock = t.mock.method(globalThis, 'fetch', (_url, { signal }) => new Promise((_, reject) => {
    const fallback = setTimeout(() => reject(new Error('The fetch did not abort.')), 500);
    signal.addEventListener('abort', () => {
      clearTimeout(fallback);
      reject(signal.reason);
    }, { once: true });
  }));

  await assert.rejects(interpretQuery({ query: 'Find a sweater.' }, options), unavailable);
  assert.equal(fetchMock.mock.callCount(), 1);
  const signal = fetchMock.mock.calls[0].arguments[1].signal;
  assert.equal(signal.reason?.name, 'TimeoutError');
  assert.deepEqual(timeoutMock.mock.calls[0].arguments, [30_000]);
});

const badResponses = [
  ['HTTP errors', () => new Response('Provider unavailable', { status: 503 })],
  ['no candidate', () => Response.json({ candidates: [] })],
  ['incomplete candidates', () => candidate('{}', 'MAX_TOKENS')],
  ['invalid JSON', () => candidate('not JSON')],
  ['invalid structured output', () => candidate('{"requirements":{"color":"Red"},"preferences":[],"warnings":[]}')]
];

for (const [label, response] of badResponses) {
  test(`Gemini maps ${label} to interpretation unavailable`, async (t) => {
    setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
    t.mock.method(geminiRetry, 'wait', async () => {});
    t.mock.method(globalThis, 'fetch', async () => response());
    await assert.rejects(interpretQuery({ query: 'Find a red sweater.' }, options), unavailable);
  });
}

const quotaExceeded = () => Response.json({ error: { code: 429, details: [
  { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12s' }
] } }, { status: 429 });

test('Gemini waits the suggested delay after a per-minute quota error and retries', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  const wait = t.mock.method(geminiRetry, 'wait', async () => {});
  const replies = [quotaExceeded, () => new Response('Overloaded', { status: 503 }),
    () => candidate('{"requirements":{},"preferences":[],"warnings":[]}')];
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => replies.shift()());
  await interpretQuery({ query: 'Find a sweater.' }, options);
  assert.equal(fetchMock.mock.callCount(), 3);
  assert.deepEqual(wait.mock.calls.map((call) => call.arguments[0]), [12_000, 2000]);
});

test('Gemini stops after three attempts and never retries a client error', async (t) => {
  setEnv(t, { GEMINI_API_KEY: 'test-only-key' });
  t.mock.method(geminiRetry, 'wait', async () => {});
  let fetchMock = t.mock.method(globalThis, 'fetch', async () => quotaExceeded());
  await assert.rejects(interpretQuery({ query: 'Find a sweater.' }, options), unavailable);
  assert.equal(fetchMock.mock.callCount(), 3);
  fetchMock.mock.restore();
  fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('Bad request', { status: 400 }));
  await assert.rejects(interpretQuery({ query: 'Find a sweater.' }, options), unavailable);
  assert.equal(fetchMock.mock.callCount(), 1);
});
