# WhereWear Search API

The Express API runs on Node.js 22.12+ using JavaScript ES modules. From the repository root:

```sh
cd apps/api
npm ci
npm run dev
```

The API listens on `127.0.0.1:3000`. Set `PORT` to override the port. The local Next.js client can call it from port 3001 on localhost or 127.0.0.1.

## Live retailer search

Run `npm run dev:gemini` from `apps/api`. Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in `packages/ai/.env` or in the API process environment.

Gemini interprets the current request and suggests new retailer domains for the garment and destination country. The server checks favorite stores first and then discovers more until five distinct stores return matching products or the available discovery rounds are exhausted. The response includes diagnostic outcomes for each catalog source. In the web interface, expand the report below the product cards to see why stores did not return exact matches. Public catalog redirects are followed only when they lead to the same HTTPS endpoint at the same retailer. Pricing, filters, and shipping evidence come from retailer data.

The server tries a published storefront adapter or WooCommerce catalog first. When catalog use has been authorised for a Shopify store, add its canonical domain (without `www.`) to the comma-separated `WHEREWEAR_AUTHORIZED_SHOPIFY_DOMAINS` variable to enable the Shopify fallback. Configure `AWIN_FEED_DIRECTORY` with a directory containing Awin Enhanced (Google format) `.jsonl` feeds that WhereWear has permission to use. The importer reads product rows from those files, discovers merchants from direct product links, and uses matching feed listings as another source when the retailer catalog is unavailable or gives no verified match. Refresh the exported files when their publishers update them. To download authorised feeds through Awin’s API, set `AWIN_PUBLISHER_ID`, `AWIN_API_TOKEN` and `AWIN_ENHANCED_FEEDS` (comma-separated identifiers such as `12345-retail-en_GB`) and run `npm run awin:refresh`. Keep the token in the server environment or the ignored local env file.

Set `SERPER_API_KEY` in the same server environment to add product listings from the Serper Shopping index. These are related product links because indexed data may be missing size, color, stock, or shipping evidence. Without the key, related results can still come from retailer catalogs that returned product records. Exact matches remain separate. Any known differences are labelled on the related card.

`POST /api/search` accepts optional `city` and `postalCode` in live mode. Delivery status is evaluated independently of the product filters. A matching listing stays visible when delivery is unavailable or unconfirmed. Country-only evidence is labelled as such when a more specific destination was supplied. The API loads the demo catalog when started with `npm run dev`.

## Try the demo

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
