# Arina — Build the AI query and photo interpreter

**Due Monday, November 30, 2026 at 23:59 Kyiv time.** Own `packages/ai/`. Your module turns an English request and an optional photo of a garment into editable search criteria.

## Start here

1. Read the interpretation response in the [shared contract](../contracts.md#interpret-text-and-photo). Create `packages/ai/` with its own Node.js ES module manifest and a small local demo command.
2. Write the example output for “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.” Expect `size: "M"`, `color: "red"`, `maxPriceMinor: 250000`, and `{ fiber: "cotton", minPercent: 100 }`. Put `relaxed fit` under `preferences`.
3. Build the no-key fixture provider first. Use it to develop the module before the API and UI are ready.

## Monday tasks

- [ ] Export `interpretQuery({ query, reference }, { provider })`. Accept one optional `{ bytes, mimeType }` reference and return `{ requirements, preferences, warnings }`.
- [ ] Write the prompt and output validation. Put explicitly required size, exact color when required, maximum item price, and minimum fiber percentage in `requirements`. Treat style and visible photo cues as `preferences`. Leave uncertain fields out and return a clear English warning when clarification is useful.
- [ ] Add deterministic fixture responses for the demo query, a photo-assisted request, and an ambiguous request. Include one runnable example without credentials.
- [ ] Implement the Gemini adapter behind the provider interface with structured output, optional inline image input, and server-side `GEMINI_API_KEY` / `GEMINI_MODEL` configuration. Handle unavailable or invalid provider responses so the API can offer manual filters.
- [ ] Keep destination, stores, shipping, stock, composition evidence, and product URLs outside the model's authority. Pass garment photos only for the current request and keep raw photos out of logs and files.
- [ ] Add a short module README with install and demo commands, required environment variable names, and how the team will connect Gemini before trying the paid Claude adapter.

## Handoff

Point the team to your export and sample command. Include the demo input and expected output. Monday can be handed off in fixture mode. Live provider wiring, credentials, and end-to-end verification happen together after Monday. [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output) · [Gemini image input](https://ai.google.dev/gemini-api/docs/image-understanding)
