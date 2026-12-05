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

Each request searches Google Shopping and Google Search. WhereWear checks Shopping offers against the matching retailer page, public catalog, or explicit stock evidence for the same offer in Google's index. Offers with unavailable or unknown stock are excluded. If the retailer page cannot be opened and there is separate stock evidence, the card links to Google Shopping. Stock evidence applies to the product or offer. A chosen size still needs its own evidence. Cards use retailer markup and exact Shopping matches to recover published photos and prices. The search checks country-specific delivery from offer data, shipping policies, and imported feeds. A card links to the product or policy evidence when available. Listings with an explicit delivery restriction for the selected country are excluded.

When fewer than six usable listings pass the initial search, WhereWear can run an alternate query. If the search still falls short of the requested card count, it checks up to two additional pages from Google Shopping and Google Search. Each page goes through the same filters and stock checks, and duplicate offers count once. Search stops after reaching the target, exhausting available pages, or reaching the page limit. Indexed listings need evidence for a selected color and the recognized garment type. A fabric appearance hint stays in the search terms and ranks matches with documented texture first. Successful searches and verified result pages are cached for three minutes, or 30 seconds when empty. The API also reads shipping, composition, and size disclosures when their contents are present in the retailer's HTML. Carrier names can be shown while destination coverage remains unverified.

`GET /api/stores?country=UA` identifies live mode. `POST /api/search` takes the description, filters, destination, currency, and optional `favoriteWebsites`. `discovery` contains products with evidence for the required filters, stock, and delivery. `unconfirmed` contains possible matches. `similar` includes identifiable products with sparse listing data, an unverified color or decoration, or a close match with one documented difference in size, price, or fiber percentage. Cards use `unconfirmedFields` to show missing evidence and `similarReason` to explain a known difference. Store status and an optional Google search link appear in `retailers`.

The live lists return up to 40 cards combined. The web app displays `discovery` first, followed by `unconfirmed` and `similar`. The optional `targetCount` field accepts integers from 1 to 40 and defaults to 20. `canSearchMore` indicates that a larger target can check additional pages. The web app keeps the current cards visible while a higher target loads.

Live responses with cards can include a `deliveryCheckId`. Poll `GET /api/delivery-checks/:id` for incremental delivery evidence and product facts until `done`. Each search starts a fresh check even when the product list comes from a snapshot. Cards from the same retailer and market share a policy check within that search. Marketplace shipping is scoped to the individual offer. Product facts use published details from the same listing or clearly visible color from the card photo. The web app labels photographic colors separately and keeps the original set and order of cards.

When Serper is unavailable for Poland, live search can return official retailer catalog results. It reports this with `retailerFallback`. Retailer listings and public delivery policies may be read through Jina Reader when direct access fails. Confirmed policy text is reread for each new search. The local photo-color fallback can identify clearly black trousers without calling Gemini.

In `apps/api`, `npm run dev` loads the synthetic demo. `npm run dev:gemini` enables live query interpretation and store suggestions with `GEMINI_API_KEY` and optional `GEMINI_MODEL` in `packages/ai/.env` or the process environment. Product lookup uses the same sources in both live modes. **Find matches** interprets new Ukrainian and English descriptions before searching. It recognizes explicit sizes, budgets, colors, material percentages and common garment details. For example, `знайти сині джинси розміру S ціною до 2000 uah` applies `S`, `blue`, and `200000` minor units. **Review request** is optional. Search can also run from manual filters alone. Set `queryReviewed: true` when submitting finalized filters so edits and cleared criteria take precedence over text inference. `appliedRequirements` reports the final filters used.

Upload a JPEG, PNG, or WebP and press **Review request** or **Find matches**. The image model downloads and caches automatically when needed. Run `npm run photo:setup` from `apps/api` to prepare it in advance. The recognized garment type supplies a search term for photo-only requests. A photo can fill the editable color filter and a visible texture such as knit fabric can fill the fabric appearance search hint. A written description supplies the terms for text-based requests. Written requirements and manual edits for the current request take priority. The default live mode processes photo bytes locally, and the optional Gemini mode sends the image to Gemini for review. Serper receives search terms.

### Shop the Look

Both routes exist in live mode only. `POST /api/look` takes one `reference` image as multipart form data and returns up to eight `pieces`, each with `name`, `categories`, `colors`, `cuts`, `patterns`, `details`, and a nullable `box` (`[ymin, xmin, ymax, xmax]`, 0 to 1000). It needs `GEMINI_API_KEY` and otherwise returns HTTP 503 with `LOOK_UNAVAILABLE`.

`POST /api/look/search` takes one reviewed `piece` with `country`, `currency`, and optional `size`, `maxPriceMinor`, `audience`, `favoriteWebsites`, and `targetCount`. Each call is independent and returns the live search shape plus `searchText`. `categories`, `colors`, `cuts`, and `patterns` hold two values when the photo leaves both plausible, and a search accepts either. Two types or colors become `requirements.alternatives`. Each combination, up to four, gets its own web query, reported in `searchText` and `alternateSearchTexts`. Type, color, size, price, and department act as filters. Cut, pattern, and details shape the web query and order listings inside each match group, with clearly different cuts last. Outerwear and accessories are ordered by how many described details a listing names (`styleScore`), and accessories that name none are left out once six others match. `matchedTraits` names the traits found in the listing's title or style tags. Product photos are not compared with the outfit photo. Gemini writes the query in the destination's language, with a plain description as the fallback. Each piece can use several Serper queries.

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
