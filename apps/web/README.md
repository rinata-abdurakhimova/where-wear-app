# WhereWear web

Run this module from the repository root with Node.js 22.12 or later.

```sh
cd apps/web
npm install
npm run dev -- --port 3001
```

Open [http://localhost:3001](http://localhost:3001). The web demo uses local fixtures and needs no API server, network access at runtime, or credentials.

## Demo walkthrough

1. From the homepage, select **Go to the search catalog**. Leave Ukraine and both demo stores selected. The example result and the query “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.” are prefilled.
2. Optionally add a JPEG, PNG or WebP up to 5 MiB. Preview it or remove it. Choose **Review request** to fill the required filters from the demo query. Photo preferences are sample values.
3. Choose **Find matches**. One 2,500 UAH sweater is eligible. Open the size, composition, and delivery links to see the synthetic evidence. The exclusion summary counts one fabric mismatch, one unavailable delivery, and one unverified delivery.
4. Change **Max. price (UAH)** to 2000 and choose **Find matches** directly. The empty state reports four variants over budget.
5. Select Poland to see the coverage message and disabled search. Re-select Ukraine and clear both stores to see search validation.

## Integration

`lib/demo-client.js` takes the [shared contract](../../docs/contracts.md) shapes for store query parameters, multipart interpretation, and JSON search. Replace the three mock methods with HTTP requests during integration. The sweater image, listings, and evidence in this module are synthetic. The local demo catalog provides the link destinations and evidence notes.

## Product photograph

The built-in ImageGen tool created [cranberry-sweater.webp](public/cranberry-sweater.webp) with this prompt.

> Use case: product-mockup. Asset type: square fashion catalog photo for a WhereWear sweater result. A single relaxed-fit deep cranberry red ribbed cotton crewneck sweater, laid flat and front-facing, fully visible with gently bent sleeves, centered against a seamless warm ivory studio backdrop. Premium realistic soft daylight, subtle contact shadows, realistic cotton knit detail, muted warm styling. Plenty of breathing room around garment. No people, accessories, tags, logos, text, borders or watermark.
