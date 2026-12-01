# WhereWear Search API

Run `npm run dev` from the repository root to launch the full WhereWear app. To run just the live Express API, use Node.js 22.12 or newer and run the following from the repository root:

```sh
cd apps/api
npm ci
npm run dev:live
```

The API listens on `127.0.0.1:3000`. Set `PORT` to override the port. The local Next.js client can call it from port 3001 on localhost or 127.0.0.1.

## Live retailer search

The full app starts live search without Gemini. Set `SERPER_API_KEY` in `apps/api/.env` or the process environment to enable automatic Google Shopping and Google Search lookup. [Serper](https://serper.dev/) offers initial free queries. The key stays on the backend. The startup log prints `Public web search: Google via Serper.` when enabled.

Each request sends an ordinary text query to Shopping and Google Search. WhereWear filters links against saved sites and tries to resolve Shopping-only entries through exact matches in retailer catalogs or the public index. Product cards link to the retailer listing. Cards use JSON-LD, HTML microdata, product metadata, public catalogs, and exact Shopping matches to recover published photos and prices. The search checks country-specific delivery from offer data, shipping policies, and imported feeds. A card links to the product or policy evidence when available. Listings with an explicit delivery restriction for the selected country are excluded.

When fewer than six usable listings pass the initial search, WhereWear can run a second query and combine distinct products before applying the same filters. Identical successful searches reuse the same result for three minutes, or 30 seconds when the result is empty. The API also reads shipping, composition, and size disclosures when their contents are present in the retailer's HTML. Carrier names can be shown while destination coverage remains unverified.

`GET /api/stores?country=UA` identifies live mode. `POST /api/search` takes the description, filters, destination, currency, and optional `favoriteWebsites`. `discovery` contains listings that support the required filters. `unconfirmed` contains possible matches, including indexed results, with `unconfirmedFields` describing what to check. Both lists require evidence for every requested detail, such as sequins or embroidery. Store status and an optional Google search link appear in `retailers`.

The two live lists return up to 40 cards combined. `discovery` takes priority, and stores with eligible results get a turn near the top of each list. The web app displays 20 by default and lets the shopper change how many cards to show using the same response.

In `apps/api`, `npm run dev` loads the synthetic demo. `npm run dev:gemini` enables live query interpretation and store suggestions with `GEMINI_API_KEY` and optional `GEMINI_MODEL` in `packages/ai/.env` or the process environment. Product lookup uses the same sources in both live modes. **Find matches** interprets new Ukrainian and English descriptions before searching. It recognizes explicit sizes, budgets, colors, material percentages and common garment details. For example, `знайти сині джинси розміру S ціною до 2000 uah` applies `S`, `blue`, and `200000` minor units. **Review request** is optional. Search can also run from manual filters alone. Set `queryReviewed: true` when submitting finalized filters so edits and cleared criteria take precedence over text inference. `appliedRequirements` reports the final filters used.

Upload a JPEG, PNG, or WebP and press **Review request** or **Find matches**. The image model downloads and caches automatically when needed. Run `npm run photo:setup` from `apps/api` to prepare it in advance. Review fills the editable garment type and color filters when the photo supports them. A visible texture such as knit fabric can fill the fabric appearance search hint. Written requirements and manual edits for the current request take priority. The default live mode processes photo bytes locally, and the optional Gemini mode sends the image to Gemini for review. Serper receives search terms.

### Configure and refresh an approved feed

After a program approves WhereWear, choose a **full UTF-8 CSV** for the destination and currency. For Answear, Reserved, or Intertop, use the approved program's [Admitad Product Feed export](https://admitad.useresponse.com/knowledge-base/article/product-feed-what-it-is-and-how-to-export-it-for-your-website_4). In `apps/api`, create the ignored file `.retailer-feeds.json`:

```json
{
  "sources": [
    {
      "id": "answear-ua",
      "retailerId": "answear.ua",
      "country": "UA",
      "urlEnv": "WHERE_WEAR_ANSWEAR_FEED_URL",
      "staleAfterHours": 24
    }
  ]
}
```

Set `WHERE_WEAR_ANSWEAR_FEED_URL` in the ignored `apps/api/.env` file or the process environment to the approved HTTPS download URL. To import an already downloaded file, use `"path": "path/to/catalog.csv"` in place of `urlEnv`. Relative paths are resolved from the config file. `WHERE_WEAR_FEEDS_FILE` and `WHERE_WEAR_CATALOG_DIR` override the default config and snapshot locations. The default snapshots are ignored under `.retailer-catalog/`.

`apps/api/.env` is optional when using a local CSV or exported environment variables. `packages/ai/.env` provides Gemini credentials for `dev:gemini`.

```sh
npm run catalog:refresh -- answear-ua
npm run dev:live
```

Run `npm run catalog:refresh` without IDs to refresh every configured feed, for example from your host's scheduler at the frequency allowed by the program. The server reads new snapshots without restarting. Restart after changing source configuration. A failed refresh reports the source and preserves its last successful snapshot. Once the data exceeds `staleAfterHours`, price and stock need verification. Freshness is measured from the offer timestamp, the file's modification time, or the import time, in that order. Feed credentials stay on the server.

The importer recognizes Admitad-style columns such as `offer_id`, `name`, `url`, `price`, `currencyId`, `category_name`, `picture`, `size`, and `color`. Each row needs an offer ID, title, and product link. Optional fields include `product_id` or `item_group_id` for grouping variants, `variant_id`, `description`, `material`, `availability`, `seller`, `ships_to_market`, and `updated_at` with an ISO timestamp and timezone. Use a single size and color per variant when the source provides them. A pipe-separated field is treated as a list of options. `ships_to_market` is a seller-specific yes/no value for the configured country. For Kasta and Rozetka, include a `seller` column or set `seller` on each seller's source.

Use `columns` to map different headers, for example `"columns": {"title": "Product name", "material": "Composition details"}`. Set `delimiter` to `";"` or `"\t"` for those exports. Links must be HTTPS and point to the retailer. If the approved program requires a partner redirect, list that exact host in `linkHosts`. WhereWear preserves the supplied link and labels it on the card. Open a pilot card to verify its destination before using the source in a demo. Limit the export by category if it exceeds 100 MiB.

## Try the demo

Run `npm run dev` from `apps/api` to serve the synthetic dataset.

List supported stores:

```sh
curl 'http://127.0.0.1:3000/api/stores?country=UA'
```

Search both demo stores. The first request returns one red M sweater with stock, composition and delivery evidence. Its price is exactly the inclusive budget of 2,500 UAH. The exclusion counts are one each for fabric, unavailable delivery and unknown delivery.

```sh
curl -sS http://127.0.0.1:3000/api/search \
  -H 'Content-Type: application/json' \
  -d '{"country":"UA","currency":"UAH","storeIds":["demo-store-a","demo-store-b"],"requirements":{"size":"M","color":"red","maxPriceMinor":250000,"fabric":{"fiber":"cotton","minPercent":100}},"preferences":["relaxed fit","ribbed"]}'
```

Lower the budget to 2,000 UAH. This request returns HTTP 200, an empty result array and four budget exclusions.

```sh
curl -sS http://127.0.0.1:3000/api/search \
  -H 'Content-Type: application/json' \
  -d '{"country":"UA","currency":"UAH","storeIds":["demo-store-a","demo-store-b"],"requirements":{"size":"M","color":"red","maxPriceMinor":200000,"fabric":{"fiber":"cotton","minPercent":100}}}'
```

Try interpretation with the fixture query. An optional `reference` form field accepts one JPEG, PNG or WebP image up to 5 MiB.

```sh
curl -sS http://127.0.0.1:3000/api/interpret \
  -F 'query=Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.'
```

## Integration and demo coverage

The four sweater listings in `fixtures/catalog.json` are synthetic. Their evidence URLs are placeholders, and the snapshot does not track live prices or stock. The demo covers Ukraine and UAH. The interpretation fixture recognizes the sample query and supplies sample preferences for a photo-only request. Other queries return a warning and allow manual filtering.

`src/app.js` exports `createApp({ loadCatalog, interpretQuery, searchLive })`. `src/search.js` can run independently with the demo catalog snapshot. Source records should encode unresolved delivery conflicts as `unknown` at their applicable scope, as described in the [shared contract](../../docs/contracts.md).
