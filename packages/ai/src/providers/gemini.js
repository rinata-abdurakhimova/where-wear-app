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

export async function generateGeminiJson({ instructions, parts, responseJsonSchema, incompleteMessage }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new InterpretationUnavailableError('Set GEMINI_API_KEY to use Gemini.');

  const model = (process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite').replace(/^models\//, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) {
    throw new InterpretationUnavailableError('Set GEMINI_MODEL to a model ID or models/<model-id>.');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema }
    })
  });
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

  const text = candidate.content.parts.filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text).join('');
  return JSON.parse(text);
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
