# WhereWear web

Use Node.js 22.12 or later. Start the [Express API](../api/README.md) in one terminal from the repository root.

```sh
cd apps/api
npm ci
npm run dev
```

Start the web app in a second terminal from the repository root.

```sh
cd apps/web
npm ci
npm run dev -- --port 3001
```

Open [http://localhost:3001](http://localhost:3001). The API serves the synthetic catalog and fixture-based interpretation without credentials.

## Try live retailer search

Use your existing free `GEMINI_API_KEY` and `GEMINI_MODEL` in `packages/ai/.env` or in the API process environment. Stop the API and run `npm run dev:gemini` from `apps/api`. Keep the frontend running on port 3001 and reload the search page.

Save a delivery country, currency, and any favorite websites in **Account**. Then open [the search page](http://localhost:3001/search), describe a garment, and review or edit the filters. Explicit details such as sparkle can be required. **Find matches** uses your favorite websites when saved. Otherwise, Gemini suggests up to five stores for your delivery country. Listings appear as cards when the retailer publishes evidence for the required filters. Confirm exact variant stock and delivery on the product page.

## Demo walkthrough

1. From the homepage, select **Go to the search catalog**. Leave Ukraine and both demo stores selected. The query “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.” is prefilled. The example result loads from the API.
2. Optionally add a JPEG, PNG or WebP up to 5 MiB. Preview it or remove it. Choose **Review request** to fill the required filters from the demo query. Photo preferences are sample values.
3. Choose **Find matches**. One 2,500 UAH sweater is eligible. Open the size, composition, and delivery links to see the synthetic evidence. The exclusion summary counts one fabric mismatch, one unavailable delivery, and one unverified delivery.
4. Change **Max. price (UAH)** to 2000 and choose **Find matches** directly. The empty state reports four variants over budget.
5. Select Poland to see the coverage message and disabled search. Re-select Ukraine and clear both stores to see search validation.

## Integration

The web app forwards `/api` requests to `http://127.0.0.1:3000`. If you change the API's `PORT`, set `WHERE_WEAR_API_ORIGIN` in the web app's environment to the matching origin before starting development or building for production. Browser requests use the [shared contract](../../docs/contracts.md) for store lookup, multipart interpretation, and JSON search. The demo catalog page provides working links for the synthetic listings and their evidence.

## Product photograph

The built-in ImageGen tool created [cranberry-sweater.webp](public/cranberry-sweater.webp) with this prompt.

> Use case: product-mockup. Asset type: square fashion catalog photo for a WhereWear sweater result. A single relaxed-fit deep cranberry red ribbed cotton crewneck sweater, laid flat and front-facing, fully visible with gently bent sleeves, centered against a seamless warm ivory studio backdrop. Premium realistic soft daylight, subtle contact shadows, realistic cotton knit detail, muted warm styling. Plenty of breathing room around garment. No people, accessories, tags, logos, text, borders or watermark.
