# Kateryna — Build the catalog and delivery evidence

**Due Monday, November 30, 2026 at 23:59 Kyiv time.** Own `packages/catalog/`. Your module delivers sweater listings with enough source evidence to evaluate product requirements and delivery to Ukraine.

## Start here

1. Read the [catalog and delivery contract](../contracts.md#catalog-snapshot-and-delivery-rules). Scaffold `packages/catalog/` and write one small JSON sample before collecting a full set.
2. Identify two sources you can use in the prototype. Ukrainian-language product and shipping pages are valid sources. Check a sweater's composition, a specific size and color in stock, its price, and the seller's shipping policy for Ukraine. Use permitted feeds or manually record a small set of source facts. If a source lacks evidence or usage rights, use another source or a clearly labeled synthetic demo record.
3. Give Uliana the stable store IDs and an example record shape early. Build your import or normalization command to run independently of the API.

## Monday tasks

- [x] Implement an import or normalization script and `loadCatalog()` returning `{ snapshotAt, stores, products }`. Keep the reproducible snapshot in the module and use UAH minor units.
- [x] Normalize product titles, colors, and fiber names into English for the catalog. Preserve retailer names, original source URLs, size labels, exact fiber percentages, and documented prices and stock. Write short English evidence notes with UTC check dates. Include size-chart and image URLs where available and permitted.
- [x] Model store-, product-, and variant-level delivery rules for `UA`. Include the source URL and check date for evidence, capture restrictions, and represent unavailable and unknown explicitly.
- [x] Provide a small demo dataset across two stores. Include a red 100% cotton sweater in stock in M at or below 2,500 UAH with confirmed delivery. Add separate blend, unavailable-delivery, and unknown-delivery cases that would otherwise pass the relevant earlier checks. Label which examples are synthetic and record the snapshot date.
- [x] Document the source and provenance for each snapshot, the data refresh or rebuild command, and any missing coverage. Keep example records and source notes in English.

## Handoff

Point Uliana to `loadCatalog()`, the snapshot path, and the import command. List the example variant IDs and expected demo outcomes. The team joins your loader to the API after Monday.

## Delivered

The catalog module, snapshot, rebuild command, demo variant IDs, and expected outcomes are documented in [`packages/catalog/README.md`](../../packages/catalog/README.md). Both demo stores are synthetic and labeled as such.
