# Shared implementation contract

Use Node.js 22.12+ with JavaScript ES modules. The web app uses the Next.js App Router, semantic HTML in JSX, and modular Sass (`.module.scss`, `@use`, and `@forward`). Run Next.js on port `3001` locally and the Express API on port `3000` so the team can run both together. Each module owns its directory so work can proceed in parallel. Commit any module-specific package manifest and lockfile alongside its code. Use JSON fixtures to develop without another teammate's server or credentials. [Next.js setup](https://nextjs.org/docs/app/getting-started/installation) · [Next.js Sass guide](https://nextjs.org/docs/app/guides/sass)

| Owner | Directory | Monday interface |
| --- | --- | --- |
| Arina | `packages/ai/` | `interpretQuery(input, options)` |
| Kateryna | `packages/catalog/` | `loadCatalog()` returns `{ snapshotAt, stores, products }` |
| Rinata | `apps/web/` | Browser client with a local mock that uses the route shapes below |
| Uliana | `apps/api/` | Store, interpretation stub, and search routes |

All API responses are JSON. An omitted optional field means the user or source supplied no value. Use `null` for explicitly unavailable optional display fields, such as `imageUrl`, where the example shows it. Use stable string IDs. `UA` and `UAH` are the supported country and currency for the Monday demo. Monetary integers are in minor units, so `250000` represents 2,500 UAH.

## Delivery destination

The “Deliver to” selector sets the destination for the order. Preselect Ukraine for the demo and send the selected two-letter country code explicitly to the store-list and search routes. Keep this selection independent of the English interface, query text, and model output. The country-only flow needs no GPS, IP lookup, or street address.

For either route, return HTTP 400 with `INVALID_INPUT` if the country is missing or malformed. For a valid country outside current coverage, return HTTP 400 with `UNSUPPORTED_DESTINATION` and the English message “We don’t cover this destination yet.” The web app may show the same message before submitting an unsupported selection. Use the selected destination throughout the checks. If verification requires a postal code, record delivery as `unknown` in the country-only prototype.

## Store list

`GET /api/stores?country=UA` returns the available catalog sources for this prototype. A selectable store is a supported source. Delivery is established per result using the catalog rules below.

```json
{
  "stores": [
    { "id": "sample-store", "name": "Sample Store", "homepageUrl": "https://example.com" }
  ]
}
```

## Interpret text and photo

`POST /api/interpret` uses `multipart/form-data` with optional `query` (English text) and `reference` (one JPEG, PNG, or WebP image, up to 5 MiB). Supply at least a nonblank query or a photo. Validate the media type and file signature server-side, and do not persist or log the bytes. The frontend provides a preview, a remove button, and editable interpreted criteria.

```json
{
  "requirements": {
    "size": "M",
    "color": "red",
    "maxPriceMinor": 250000,
    "fabric": { "fiber": "cotton", "minPercent": 100 }
  },
  "preferences": ["relaxed fit", "ribbed"],
  "warnings": []
}
```

`requirements` is an object of optional fields, `preferences` and `warnings` are string arrays. If the photo alone suggests red, add it to `preferences`. If the user explicitly requires red, add it to `requirements.color`. Preserve only explicit hard criteria. Warn about ambiguous wording, unsupported currencies, or input the model could not interpret. The app owns the country and selected stores. `interpretQuery({ query, reference }, { provider })` returns the same JSON shape. The module receives `reference` as `{ bytes, mimeType }` when supplied. Fixture mode returns named, deterministic examples and requires no key. After Monday the API route supplies the provider. Use `GEMINI_API_KEY` and configurable `GEMINI_MODEL` server-side for the first live provider. `ANTHROPIC_API_KEY` and configurable `ANTHROPIC_MODEL` are for the later paid adapter.

## Search with confirmed requirements

`POST /api/search` uses `application/json`. A shopper can send explicit filters directly or use the reviewed output from interpretation. Omitted hard criteria are unrestricted. Require at least one known `storeId`, validate all values, and keep `country` and `currency` explicit. Canonical `requirements.color` and `fabric.fiber` use lowercase. Treat retailer size labels case-insensitively and preserve the retailer spelling on cards. Budget is inclusive, percentages range from 0 to 100, and item price excludes shipping and duties.

```json
{
  "country": "UA",
  "currency": "UAH",
  "storeIds": ["sample-store"],
  "requirements": {
    "size": "M",
    "color": "red",
    "maxPriceMinor": 250000,
    "fabric": { "fiber": "cotton", "minPercent": 100 }
  },
  "preferences": ["relaxed fit", "ribbed"]
}
```

Return `{ results, excludedCounts, snapshotAt }`. Each `results` entry has `productId`, `variantId`, `title`, `storeId`, `storeName`, `productUrl`, nullable `imageUrl`, `priceMinor`, `currency`, `size`, `color`, `composition`, nullable `compositionEvidence`, `sizeEvidence`, nullable `sizeChartUrl`, and `deliveryEvidence`. `composition` is an array of `{ fiber, percent }` or `null` if undocumented and no fabric criterion applies. Each evidence object has `sourceUrl`, `checkedAt` (UTC ISO timestamp), and `note` (brief English description of what the source shows). Each result has confirmed delivery for the requested destination. `snapshotAt` is a UTC ISO timestamp.

`excludedCounts` counts catalog **variants** in the chosen stores by first failure in this order: `stock`, `size`, `color`, `budget`, `fabric`, `delivery_unavailable`, `delivery_unknown`. Return zeroes for unused reasons. Enforce positive stock evidence even without a requested size. When a criterion is explicit, missing or conflicting values fail that criterion. Prioritize eligible variants with source-backed descriptor matches against soft preferences, then sort by price and variant ID. An empty result is HTTP 200 with `results: []`. Invalid input is HTTP 400. Provider unavailability is HTTP 503. Use `{ "error": { "code": "INVALID_INPUT", "message": "Choose at least one supported store." } }` for errors and supply a clear English message. Use `INTERPRETATION_UNAVAILABLE` for a provider error.

This synthetic response shows the minimum shape for the frontend mock. The example URLs are placeholders.

```json
{
  "results": [
    {
      "productId": "sample-sweater",
      "variantId": "sample-sweater-red-m",
      "title": "Ribbed cotton sweater",
      "storeId": "sample-store",
      "storeName": "Sample Store",
      "productUrl": "https://example.com/products/sweater",
      "imageUrl": null,
      "priceMinor": 220000,
      "currency": "UAH",
      "size": "M",
      "color": "red",
      "composition": [{ "fiber": "cotton", "percent": 100 }],
      "compositionEvidence": {
        "sourceUrl": "https://example.com/products/sweater",
        "checkedAt": "2026-11-27T12:00:00Z",
        "note": "The outer fabric is listed as 100% cotton."
      },
      "sizeEvidence": {
        "sourceUrl": "https://example.com/products/sweater",
        "checkedAt": "2026-11-27T12:00:00Z",
        "note": "The red variant is listed in stock in size M."
      },
      "sizeChartUrl": null,
      "deliveryEvidence": {
        "sourceUrl": "https://example.com/shipping",
        "checkedAt": "2026-11-27T12:00:00Z",
        "note": "The shipping policy lists Ukraine for this product."
      }
    }
  ],
  "excludedCounts": {
    "stock": 0,
    "size": 0,
    "color": 0,
    "budget": 0,
    "fabric": 1,
    "delivery_unavailable": 1,
    "delivery_unknown": 1
  },
  "snapshotAt": "2026-11-27T12:00:00Z"
}
```

## Catalog snapshot and delivery rules

`stores` contains `{ id, name, homepageUrl, deliveryByCountry }`. `products` contains `{ id, storeId, title, productUrl, imageUrl, composition, compositionEvidence, sizeChartUrl, styleTags, deliveryByCountry, variants }`. Each variant has `{ id, size, color, inStock, priceMinor, currency, sizeEvidence, deliveryByCountry }`. Preserve the exact published composition as structured fiber percentages, and set it to `null` if incomplete or ambiguous. Use the single documented outer fabric for the sweater demo. A 100% cotton requirement matches only a complete 100% cotton composition. Catalog snapshots can contain missing optional evidence and `inStock: null` for unknown stock.

Retailer product and shipping pages can be in Ukrainian. Normalize titles and source-backed style tags into English, use lowercase English terms for canonical colors and fiber names, and summarize the evidence in English notes. Preserve retailer names, original size labels, numerical values, and links to the original product and evidence pages. A curated mapping or manual normalization is sufficient for the demo.

Each `deliveryByCountry` maps a country code to `{ status, evidence, scope }`. Status is `confirmed`, `unavailable`, or `unknown`. `evidence` follows the source shape above or is `null` if unavailable. Scope is `country` or `restricted` for city, postal-code, or other conditional coverage. Use the most specific documented rule (variant, then product, then store), including explicit unknown or restrictions. When records conflict or a stated restriction cannot be resolved, treat delivery as unknown. A store-level confirmation can apply only if the cited policy covers the product and there is no unresolved product, seller, or variant restriction. Missing records, confirmation without evidence, and restricted coverage that the country-only demo cannot check all resolve to `unknown`. Keep `unavailable` and `unknown` out of main results. Preserve the source timestamp and label any synthetic examples in the demo.

## Live Serper search

`npm run dev` from the repository root starts live search with Serper and local interpretation. The demo routes above describe `npm run dev` from `apps/api`, which uses a labeled synthetic snapshot and requires confirmed variant evidence.

- `POST /api/interpret` accepts English or Ukrainian text and the optional selected `currency`. An explicit size, maximum price, color, minimum fiber percentage or construction detail becomes a requirement. For `знайти сині джинси розміру S ціною до 2000 uah`, return `size: "S"`, `color: "blue"`, and `maxPriceMinor: 200000`. Warn about conflicting sizes, missing currency in a UAH budget, unsupported currencies, or fabric wording without enough detail. The live response can include `photoFilters` with `garment`, `color`, and `appearance`. The form treats appearance as a search hint and uses typed requirements or manual edits in preference to photo suggestions.
- **Find matches** applies an unreviewed description on submit. Profile values supply defaults. Explicit text supersedes defaults and edits from an earlier description for the fields it specifies. A manual edit made for the current description takes priority in that field. A search leaves the saved profile intact. Manual filters also work without a description or a photo.
- Live `POST /api/search` accepts `query`, `requirements`, `preferences`, `country`, `currency` and optional `favoriteWebsites`. Live requirements allow `audience` (`men` or `women`), a recognized `garment` type, and an `appearance` search hint. The web app takes garment terms from the description, or sends a recognized `garment` for a photo-only search. Unisex listings satisfy either department, and an unknown department is marked for review. Send `queryReviewed: true` when the form has finalized the criteria, including any cleared filters. The response includes `appliedRequirements`, `currency`, and the three result lists `discovery`, `unconfirmed`, and `similar`. The app displays them in that order. A card with `unconfirmedFields` names the evidence still needed. A close alternative with `similarReason` explains a documented difference in size, price, or fiber percentage. Country and currency come from the form.
- If the public search returns fewer than six usable matches, WhereWear can make another attempt with alternate search terms. Live requests can set `targetCount` from 1 to 40, defaulting to 20. WhereWear checks up to two subsequent result pages if it falls short, applies the same criteria, and counts each offer once. The response includes `canSearchMore` when a larger target may check another page. The search retains garment, color, and fabric appearance cues, and the favorite-store restriction applies to every page.
- Shopping cards require positive stock evidence for the same offer. If the retailer link cannot be opened and the offer has separate evidence of stock, the card uses a Google Shopping link with `googleShopping: true`. The optional `stockSource` is `retailer` or `google`. Product-level stock and size evidence are checked separately. The optional `delivery` evidence object contains `status`, `scope`, and `sourceUrl`, with a published `carrier` or `businessDays` estimate when available. The response reports Shopping offers excluded for unavailable or unverified stock in `unverifiedShoppingCount`.
