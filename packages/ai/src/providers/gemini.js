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

export const geminiProvider = {
  async interpret({ query, reference }) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new InterpretationUnavailableError('Set GEMINI_API_KEY to use Gemini.');

    const model = (process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash').replace(/^models\//, '');
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) {
      throw new InterpretationUnavailableError('Set GEMINI_MODEL to a model ID or models/<model-id>.');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const textQuery = query?.trim();
    const responseJsonSchema = reference && !textQuery ? photoOnlySchema : interpretationSchema;
    const parts = [];
    if (textQuery) parts.push({ text: textQuery });
    if (reference) {
      parts.push({
        inlineData: { mimeType: reference.mimeType, data: Buffer.from(reference.bytes).toString('base64') }
      });
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: interpretationPrompt }] },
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
      throw new InterpretationUnavailableError(`Gemini returned HTTP ${response.status}.`);
    }

    const payload = await response.json();
    const candidate = payload?.candidates?.[0];
    if (candidate?.finishReason !== 'STOP' || !Array.isArray(candidate.content?.parts)) {
      throw new InterpretationUnavailableError('Gemini did not return a complete interpretation.');
    }

    const text = candidate.content.parts.filter((part) => !part.thought && typeof part.text === 'string')
      .map((part) => part.text).join('');
    return JSON.parse(text);
  }
};
