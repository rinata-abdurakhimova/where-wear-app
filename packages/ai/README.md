# WhereWear AI interpreter

This server-side Node.js 22.12+ module turns a sweater request and an optional reference photo into `{ requirements, preferences, warnings }`. Gemini accepts English and Ukrainian text. The local fixture provider recognizes a fixed set of examples. See the [shared contract](../../docs/contracts.md#interpret-text-and-photo).

## Install, test, and run the fixture demo

From the repository root:

```sh
cd packages/ai
npm ci
npm test
npm run demo
```

The module has no package dependencies. The fixture demo works offline without credentials. It runs named text, text-plus-photo, photo-only, and ambiguous-input examples. The photo is a synthetic 1×1 PNG and its fixture preferences are sample values. Unrecognized fixture queries return a warning so the shopper can set filters manually.

The text demo uses “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.”

```json
{
  "requirements": {
    "size": "M",
    "color": "red",
    "maxPriceMinor": 250000,
    "fabric": { "fiber": "cotton", "minPercent": 100 }
  },
  "preferences": ["relaxed fit"],
  "warnings": []
}
```

## Run the live Gemini demo

Copy `.env.example` to `.env` inside `packages/ai` and fill in `GEMINI_API_KEY`. Run `npm run demo:gemini` from this directory. Node loads `.env` for this command and gives already exported environment variables precedence. The key stays on the server. `GEMINI_MODEL` accepts a model ID or the `models/<id>` name from the Models API. It defaults to `gemini-2.5-flash` when unset or empty. Both environment values are trimmed before use.

If `generateContent` returns HTTP 404 for `gemini-2.5-flash`, check generation access for the project. Google limits access to 2.5 models based on prior usage, and `models.list` can show a model even when generation is unavailable. Set `GEMINI_MODEL` explicitly to a model enabled for your project, such as `gemini-3.5-flash-lite` if available. [Google's model availability notes](https://ai.google.dev/gemini-api/docs/deprecations#gemini-2-5-flash-models)

### Verify both photo modes with Gemini

Run this PowerShell example from `packages/ai` after configuring Gemini. Replace `D:/path/to/sweater.jpg` with a local garment photo in JPEG format up to 5 MiB.

```powershell
@'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretQuery } from './src/index.js';

const reference = { bytes: readFileSync('D:/path/to/sweater.jpg'), mimeType: 'image/jpeg' };
const options = { provider: 'gemini' };

const photoOnly = await interpretQuery({ reference }, options);
assert.deepEqual(photoOnly.requirements, {});

const query = 'Find a sweater in M.';
const textAndPhoto = await interpretQuery({ query, reference }, options);
assert.deepEqual(textAndPhoto.requirements, { size: 'M' });

console.log({ photoOnly, textAndPhoto });
'@ | node --env-file=.env --input-type=module
```

Check that visible details such as the garment color appear in `preferences`. The mixed request sends the text and photo to the provider in two parallel calls. The result takes `requirements` from the text response and combines `preferences` and `warnings` from both responses without duplicates. A photo response containing a hard requirement is invalid.

## Connect to the API

The public export is `interpretQuery({ query, reference }, options = {})` from `src/index.js`. Provide a nonblank `query`, a `reference` of `{ bytes, mimeType }`, or both. The API validates the upload's file signature before calling this module. The AI module processes reference bytes in memory and sends them inline to Gemini for the current request.

`options.provider` accepts `'fixture'` (the default), `'gemini'`, or an object with an `interpret({ query, reference })` method returning the shared result or a promise for it. The module validates each provider's result and rejects failures with an error whose `code` is `INTERPRETATION_UNAVAILABLE`.

From `apps/api/src/server.js`, pass a configured function to the existing `createApp` hook:

```js
import { interpretQuery } from '../../../packages/ai/src/index.js';

const app = createApp({
  loadCatalog: () => catalog,
  interpretQuery: (input) => interpretQuery(input, { provider: 'gemini' })
});
```

Provide `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in the API process environment. From `apps/api`, Node can load the same local file with `node --env-file-if-exists=../../packages/ai/.env src/server.js`. The API owns the HTTP 503 response and the application supports direct manual filtering. Country and store selection stay with the application. Stock, shipping, and product facts come from the catalog.

After the Gemini flow is verified, the team can use the same provider interface and inputs to try Claude with `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`.
