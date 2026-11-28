# WhereWear Search API

The Express API runs on Node.js 22.12+ using JavaScript ES modules. From the repository root:

```sh
cd apps/api
npm ci
npm run dev
```

The API listens on `127.0.0.1:3000`. Set `PORT` to override the port. The local Next.js client can call it from port 3001 on localhost or 127.0.0.1.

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

`src/app.js` exports `createApp({ loadCatalog, interpretQuery })`. Supply the catalog loader and a server-configured interpretation function when integrating the team modules. `src/search.js` can run independently with the same catalog snapshot. Source records should encode unresolved delivery conflicts as `unknown` at their applicable scope, as described in the [shared contract](../../docs/contracts.md).
