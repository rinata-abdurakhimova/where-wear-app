import { InterpretationUnavailableError } from '../errors.js';
import { interpretationPrompt } from '../prompt.js';
import { interpretationSchema } from '../validation.js';

const photoOnlySchema = {
  ...interpretationSchema,
  properties: {
    ...interpretationSchema.properties,
    requirements: { type: 'object', properties: {}, additionalProperties: false }
  }
};

const transientStatus = new Set([429, 500, 503]);
const maxRetryDelayMs = 15_000;

export const geminiRetry = {
  attempts: 3,
  wait: (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  })
};

/** Reads the delay Gemini suggests, such as "12s" in RetryInfo, or backs off 1 s and then 2 s. */
async function retryDelay(response, attempt) {
  const payload = await response.json().catch(() => null);
  const suggested = payload?.error?.details?.find((detail) => typeof detail?.retryDelay === 'string')?.retryDelay;
  const seconds = Number.parseFloat(suggested);
  const delay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000 * 2 ** (attempt - 1);
  return Math.min(delay, maxRetryDelayMs);
}

async function generateGeminiText({ instructions, parts, responseJsonSchema, incompleteMessage, signal, tools, verifyCandidate }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new InterpretationUnavailableError('Set GEMINI_API_KEY to use Gemini.');

  const model = (process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite').replace(/^models\//, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) {
    throw new InterpretationUnavailableError('Set GEMINI_MODEL to a model ID or models/<model-id>.');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: instructions }] },
    contents: [{ role: 'user', parts }],
    ...(tools && { tools }),
    ...(responseJsonSchema && { generationConfig: { responseMimeType: 'application/json', responseJsonSchema } })
  });
  let response;
  for (let attempt = 1; ; attempt += 1) {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
      body
    });
    if (!transientStatus.has(response.status) || attempt === geminiRetry.attempts) break;
    // A per-minute quota or a busy model usually clears within seconds, so wait as Gemini suggests and try again.
    await geminiRetry.wait(await retryDelay(response, attempt), signal);
  }
  if (response.status === 404) {
    throw new InterpretationUnavailableError(
      'Gemini returned HTTP 404 for generateContent. A listed model may lack generation access. ' +
      'Set GEMINI_MODEL to a model enabled for this project.'
    );
  }
  if (!response.ok) {
    const error = new InterpretationUnavailableError(`Gemini returned HTTP ${response.status}.`);
    error.status = response.status;
    throw error;
  }

  const payload = await response.json();
  const candidate = payload?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP' || !Array.isArray(candidate.content?.parts)) {
    throw new InterpretationUnavailableError(incompleteMessage);
  }

  if (verifyCandidate && !verifyCandidate(candidate)) return '';
  return candidate.content.parts.filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text).join('');
}

export async function generateGeminiJson(options) {
  return JSON.parse(await generateGeminiText(options));
}

export function searchGeminiWeb(options) {
  return generateGeminiText({
    ...options, tools: [{ googleSearch: {} }],
    verifyCandidate: (candidate) => Boolean(candidate.groundingMetadata?.groundingChunks?.length)
  });
}

export async function extractGeminiUrl({ url, ...options }) {
  const text = await generateGeminiText({
    ...options, tools: [{ urlContext: {} }],
    verifyCandidate: (candidate) => candidate.urlContextMetadata?.urlMetadata?.some((page) =>
      page.retrievedUrl === url && page.urlRetrievalStatus === 'URL_RETRIEVAL_STATUS_SUCCESS')
  });
  return text ? JSON.parse(text) : null;
}

export const geminiProvider = {
  async interpret({ query, reference, currency }) {
    const textQuery = query?.trim();
    const parts = [];
    if (textQuery) parts.push({ text: textQuery });
    if (reference) {
      parts.push({
        inlineData: { mimeType: reference.mimeType, data: Buffer.from(reference.bytes).toString('base64') }
      });
    }
    const instructions = currency && currency !== 'UAH'
      ? interpretationPrompt + '\nFor this request, replace the UAH-only price rules with ' + currency +
        '. Use ' + currency + ' for prices without a currency. Omit prices in any other currency and explain why. ' +
        'Keep the same price validation and express the upper bound as the amount times 100, including for JPY and KRW. Never convert currencies.'
      : interpretationPrompt;
    return generateGeminiJson({
      instructions,
      parts,
      responseJsonSchema: reference && !textQuery ? photoOnlySchema : interpretationSchema,
      incompleteMessage: 'Gemini did not return a complete interpretation.'
    });
  }
};
