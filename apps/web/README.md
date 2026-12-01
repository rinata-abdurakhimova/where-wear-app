# WhereWear web

Use Node.js 22.12 or later. Start the full app from the repository root:

```sh
npm run dev
```

Open [WhereWear](http://localhost:3001) when the terminal reports that it is ready. The launcher runs the Next.js web app and the live Express API together.

## Try live retailer search

Set `SERPER_API_KEY` for the backend using the [API setup](../api/README.md#live-retailer-search). From the repository root, `npm run dev` starts live search. Gemini credentials and retailer feeds are optional.

Save a delivery country, currency, and any favorite websites in **Account**. On the [search page](http://localhost:3001/search), enter `знайти сині джинси розміру S ціною до 2000 uah` and click **Find matches**. The form and the applied filters above the results show size `S`, color `blue`, and a maximum of `2,000 UAH`, including when your profile has different defaults. **Review request** previews these filters. An edit you make for the current description takes priority in the edited field. You can also search using manual filters alone. Indexed results appear with links to the retailer or, when the retailer page is blocked and stock evidence is available, Google Shopping. **Possible matches** shows any details still to verify, such as stock for an exact size or delivery.

Describe any garment in **What are you looking for?**. For a photo-only search, add a clear photo of one garment and click **Find matches**. The app uses the recognized garment as a search term. The first photo review downloads the local model if needed. **Review request** previews the editable filters before you search.

Turn off **Search only favorite stores** to include shops outside your saved list. Results start with a mix of stores when matches are available. For an attached photo, **Estimated fabric appearance** shows the visible fabric type when the model can distinguish it. The percentage filter uses composition data from product sources.

Use **Cards to show** next to the results heading to choose a target of 5, 10, 20, 30 or 40 cards. The default is 20. If the first page has too few matching products, WhereWear can check up to two more Google result pages. Raising the target can continue the current search while keeping its cards visible. The results show the number of matching products found.

Confirmed matches appear first. Cards below them indicate which details need verification. Close alternatives with a documented difference show what differs, such as the listed size or price.

## Demo walkthrough

For the synthetic demo, run `npm run dev` from `apps/api` and `npm run dev -- --port 3001` from `apps/web` in separate terminals.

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
