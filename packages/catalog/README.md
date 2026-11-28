# WhereWear Catalog

Sweater listings with product, stock, and delivery evidence for the WhereWear demo. The module has no runtime dependencies. It runs on Node.js 22.12+ with JavaScript ES modules and works without the API, the web app, or any credentials.

```sh
cd packages/catalog
npm run build   # rebuild snapshot/catalog.json from sources/
npm run check   # fail if the committed snapshot is out of date
npm run demo    # list every variant with its resolved delivery to UA
npm test        # run the unit tests
```

The package has no dependencies, so `npm install` is not required.

## Interface

```js
import { loadCatalog, resolveDelivery } from '../../packages/catalog/src/index.js';

const { snapshotAt, stores, products } = await loadCatalog();
```

| Export | Description |
| --- | --- |
| `loadCatalog({ path }?)` | Async. Returns `{ snapshotAt, stores, products }` in the shape from the [shared contract](../../docs/contracts.md#catalog-snapshot-and-delivery-rules). Validates the snapshot and returns a fresh copy on every call. |
| `resolveDelivery(country, variant, product, store)` | Applies the most specific delivery rule (variant, then product, then store). Returns `{ status, evidence, scope, level }`. Missing, restricted, and unevidenced records resolve to `unknown`. |
| `validateCatalog(catalog)` | Returns a list of English error messages. An empty list means the catalog is valid. |
| `loadCatalogProvenance()` | Returns the snapshot description and per-store provenance notes. |
| `SNAPSHOT_PATH` | Absolute path of `snapshot/catalog.json`. |

For the API, pass the loader directly: `createApp({ loadCatalog })`.

Records include a few fields beyond the contract: `synthetic` on stores and products, `sourceTitle` with the retailer's original title, and `restrictions` or `conflict` on delivery rules that resolve to `unknown`. The API can ignore them.

## How the snapshot is built

```
sources/manifest.json         snapshot date and list of source files
sources/<store-id>.json       source facts recorded per store, product, and variant
src/normalize.js              curated Ukrainian/English mappings and parsers
src/build.js                  turns source facts into the catalog shape
snapshot/catalog.json         generated, committed, reproducible output
```

Each source file records what the retailer page shows, in the page's language: title, composition label, size label, color label, stock label, price label, and delivery statements. `npm run build` normalizes them:

- **Titles.** English titles are curated manually in `title`. The original title stays in `sourceTitle`.
- **Colors, fibers, and style tags.** Mapped to lowercase English through curated tables in `src/normalize.js`, for example `червоний` → `red`, `бавовна` → `cotton`, `рубчик` → `ribbed`. The build fails on an unmapped term, so every new term is reviewed.
- **Composition.** Parsed into exact `{ fiber, percent }` entries from labels such as `Основна тканина: 80% бавовна, 20% вовна`. Incomplete, ambiguous, or non-100% labels become `null`.
- **Price.** Labels such as `2 199 грн` or `2 350 UAH` become UAH minor units (`219900`). Other currencies fail the build.
- **Stock.** `В наявності` / `In stock` → `true`, `Немає в наявності` / `Out of stock` → `false`, and a missing or unrecognized label → `null`.
- **Size labels, retailer names, URLs, and numbers** are preserved as published.
- **Evidence notes** are short English summaries with UTC `checkedAt` timestamps.

### Delivery rules

Each level (store, product, variant) can list delivery statements per country. The build reduces them to one `{ status, evidence, scope }` rule per level:

| Source statement | Snapshot rule |
| --- | --- |
| No statement at this level | No record, so the next, less specific level applies |
| One statement with complete evidence | Kept as `confirmed` or `unavailable`, scope `country` |
| Confirmation without source URL, date, or note | `unknown`, evidence `null` |
| Coverage limited to a city, postal code, or other condition | `unknown`, scope `restricted`, restriction text kept in `restrictions` |
| Statements that disagree | `unknown`, with a note that names the conflicting sources |
| Store confirmation with no applicable category coverage | `unknown` at product level |
| No record at any level | `unknown` from `resolveDelivery` |

Set `coversCategories` on a store confirmation to the documented product categories. When a store has policies for different categories, only applicable policies can supply the product's confirmation and evidence.

## Snapshot provenance

**Snapshot:** `2026-11-28T10:00:00Z`. **Destination:** `UA`. **Currency:** UAH.

Both stores are **synthetic demo stores**. Every store and product record has `synthetic: true`, and every recorded evidence note starts with “Synthetic”. Notes generated for conflicting delivery sources name the conflicting URLs instead. URLs use the reserved `.example` domain and do not resolve. No images are included, so `imageUrl` is `null`.

| Store ID | Name | Source language | Models |
| --- | --- | --- | --- |
| `demo-knit-ua` | Demo Knit UA | Ukrainian | A Ukrainian retailer that ships sweaters across Ukraine by Nova Poshta |
| `demo-nordic-wool` | Demo Nordic Wool | English | A cross-border retailer that ships to Ukraine with product and variant exceptions |

## Demo variants and expected outcomes

Search query: “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH”, with both stores selected and delivery to `UA`. The first failing check is listed in the contract order.

| Variant ID | Store | Facts | Expected outcome |
| --- | --- | --- | --- |
| `dku-relaxed-rib-cotton-red-m` | Demo Knit UA | Red, M, in stock, 2,199 UAH, 100% cotton, store confirms UA | **Match**, delivery evidence from the store shipping page |
| `dku-relaxed-rib-cotton-red-s` | Demo Knit UA | Out of stock | Excluded: `stock` |
| `dku-relaxed-rib-cotton-red-l` | Demo Knit UA | Stock not shown (`inStock: null`) | Excluded: `stock` |
| `dku-relaxed-rib-cotton-red-xl` | Demo Knit UA | In stock in XL | Excluded: `size` |
| `dku-relaxed-rib-cotton-cream-m` | Demo Knit UA | Cream | Excluded: `color` |
| `dku-oversized-cotton-red-m` | Demo Knit UA | 2,899 UAH | Excluded: `budget` |
| `dku-rib-cotton-wool-red-m` | Demo Knit UA | 80% cotton, 20% wool blend | Excluded: `fabric` |
| `dku-cotton-blend-unlabeled-red-m` | Demo Knit UA | Composition without percentages (`null`) | Excluded: `fabric` |
| `dnw-classic-crew-cotton-red-m` | Demo Nordic Wool | 100% cotton, product page says EU-only | Excluded: `delivery_unavailable` |
| `dnw-chunky-cotton-red-m` | Demo Nordic Wool | 100% cotton, size label `m`, red variant ships to Kyiv only | Excluded: `delivery_unknown` (restricted) |
| `dnw-waffle-cotton-red-m` | Demo Nordic Wool | 100% cotton, shipping table and product page disagree | Excluded: `delivery_unknown` (conflict) |
| `dnw-chunky-cotton-navy-m` | Demo Nordic Wool | Navy | Excluded: `color` |

Expected `excludedCounts`: `stock: 2, size: 1, color: 2, budget: 1, fabric: 2, delivery_unavailable: 1, delivery_unknown: 2`.

With a 2,000 UAH budget, the search returns no results. The 2,199 UAH match and the three delivery cases join the oversized sweater under `budget` (5), and the two blends below 2,000 UAH stay under `fabric`. Both scenarios were checked against `apps/api/src/search.js`.

## Missing coverage

- No real retailer data yet. Replacing the synthetic stores needs two sources whose terms permit recording product, stock, and shipping facts. Add a source file in `sources/`, list it in `manifest.json`, and run `npm run build`.
- Only sweaters, delivery to `UA`, and prices in UAH are covered.
- The snapshot is frozen. It does not track live prices, stock, or shipping policies.
- Postal-code and city restrictions are recorded but not checked, so they resolve to `unknown`.
- Images are not included until a source permits their use.
