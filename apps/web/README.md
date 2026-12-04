# WhereWear web

Use Node.js 22.12 or later. Start the full app from the repository root:

```sh
npm run dev
```

Open [WhereWear](http://localhost:3001) when the terminal reports that it is ready. The launcher runs the Next.js web app and the live Express API together.

## Configure accounts

Search works without account setup. To enable **Account**, **My favorites**, and **Wardrobe** in a development or production environment:

1. Create a Supabase project and apply the [account migration](../../supabase/migrations/20261202000000_wardrobe_accounts.sql) once. It creates the settings, favorites, and wardrobe tables and limits all three to their owners.
2. Add the following server environment variables to `apps/web/.env.local` for local development or to the web service configuration in production.

   ```dotenv
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   WHERE_WEAR_APP_ORIGIN=http://localhost:3001
   ```

3. In Supabase Authentication, enable the Email provider and email confirmation. Set the site URL to `WHERE_WEAR_APP_ORIGIN` and allow `/auth/confirm` and `/auth/confirm?recovery=1` at that origin. Use HTTPS for the production origin. For public registration and recovery emails, configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
4. In [Supabase Email Templates](https://supabase.com/docs/guides/auth/auth-email-templates), replace the **Confirm signup** link with `{{ .SiteURL }}/auth/verify?token_hash={{ .TokenHash }}&amp;type=email` and the **Reset password** link with `{{ .SiteURL }}/auth/verify?token_hash={{ .TokenHash }}&amp;type=recovery`. These links open a WhereWear page where the user clicks a button to verify. A mail scanner opening the page does not use up the link. Disable click tracking on authentication emails if your SMTP provider rewrites links. If a confirmation expires, **Account → Resend confirmation email** requests a fresh one.

The root launcher gives the web app and Express API a shared secret for local wardrobe photo analysis. When starting the processes separately or deploying, set the same random `WARDROBE_REVIEW_SECRET` in both environments. Keep the API reachable by the web service and set `WHERE_WEAR_API_ORIGIN` if you use a different API origin. The existing local image model downloads its weights on first use. Wardrobe photos are analyzed in the WhereWear API and the optimized photos are stored in the owning user's database rows.

## Budget frogs

- **Search budget frog** is an opt-in on the search form. In the demo, set the maximum price to 2,400 UAH and run the default sweater search. **Check +100 UAH** finds the 2,500 UAH match and preserves the active price limit. The feature lives in [`features/search-frog`](features/search-frog) and hooks into [`SearchWorkspace.jsx`](app/SearchWorkspace.jsx). To remove it, unwrap the price field and remove the `lastFrogSearch` tracking and the `frogSearch` value.
- **Monthly budget frog** requires the [monthly frog migration](../../supabase/migrations/20261204000000_monthly_frog.sql). Sign in and set a limit under **Account → Monthly shopping budget**. The frog sums this month’s entries from **My Purchases** in the budget currency. With a 3,000 UAH limit and an empty purchase list, record 2,500 UAH using **Mark as purchased** on the demo sweater to see the yellow frog. **Purchased · Undo** restores the 3,000 UAH balance. To remove the frog, remove `MonthlyBudgetProvider` from [`layout.jsx`](app/layout.jsx) and `MonthlyBudgetSettings` from [`AccountWorkspace.jsx`](app/account/AccountWorkspace.jsx). The module owns [`features/monthly-frog`](features/monthly-frog) and the [`/api/monthly-frog` route](app/api/monthly-frog/route.js). Keep an applied migration in the migration history.

Both modules use the same [mascot image](public/frog-mascot.webp) and [tooltip copy](app/FrogOriginTooltip.jsx). The tooltip explains the Ukrainian expression behind the mascot in the visitor’s interface language. Remove the shared image and tooltip files when removing both frogs.

**My Purchases** saves a copy of the product card with each new entry. Apply the [purchase product cards migration](../../supabase/migrations/20261204010000_purchase_product_snapshots.sql) after the monthly frog migration. Earlier entries link to a Google Shopping search by title. When you find the original product in WhereWear, **Save product card** attaches its details to the existing entry.

## Try live retailer search

Set `SERPER_API_KEY` for the backend using the [API setup](../api/README.md#live-retailer-search). From the repository root, `npm run dev` starts live search. Gemini credentials and retailer feeds are optional.

Save a delivery country, currency, and any favorite websites in **Account**. On the [search page](http://localhost:3001/search), enter `знайти сині джинси розміру S ціною до 2000 uah` and click **Find matches**. The form and the applied filters above the results show size `S`, color `blue`, and a maximum of `2,000 UAH`, including when your profile has different defaults. **Review request** previews these filters. An edit you make for the current description takes priority in the edited field. You can also search using manual filters alone. Indexed results appear with links to the retailer or, when the retailer page is blocked and stock evidence is available, Google Shopping. **Possible matches** shows any details still to verify, such as stock for an exact size or delivery.

Describe any garment in **What are you looking for?**. For a photo-only search, add a clear photo of one garment and click **Find matches**. The app uses the recognized garment as a search term. The first photo review downloads the local model if needed. **Review request** previews the editable filters before you search.

The interface reads the browser’s preferred language from `navigator.language` and follows changes to it. The first server response can also use a cached dictionary based on `Accept-Language`. The locale list combines [Google Search](https://www.google.com/preferences?hl=en-US&lang=1), [Chrome](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/build/config/locales.gni), [Apple](https://www.apple.com/iphone-17/specs/#languages), and [Android](https://developer.android.com/guide/topics/resources/app-languages#sample-config).
Ready dictionaries live in `packages/i18n/dictionaries` and ship with the web app. The server can render those languages on the first request without asking the API to generate a translation. Languages that are still missing a prepared dictionary use the existing background Gemini translation path. Retailer listings keep their source text.

When changing `packages/i18n/messages.json`, prepare the dictionaries before deploying. From the repository root, run `node --env-file=packages/ai/.env scripts/prepare-interface-dictionaries.js direct uk pl` for specific locales. Omit the locale arguments to prepare all missing ones. The translation script uses the existing dictionaries and generates missing entries. The `repair` command revisits phrases copied from English. Run `node scripts/prepare-interface-dictionaries.js check` before committing the updated files and the available-languages list.

Gemini also interprets multilingual text in **Your search** independently of the browser language. The catalog uses the normalized description and keeps any changes the shopper made to the reviewed filters.

Turn off **Search only favorite stores** to include shops outside your saved list. Results start with a mix of stores when matches are available. For an attached photo, **Estimated fabric appearance** shows the visible fabric type when the model can distinguish it. The percentage filter uses composition data from product sources.

Use **Cards to show** next to the results heading to choose 5, 10, 20, 30 or 40 cards per page. The default is 20. Use the numbered controls below the results to browse the cards from your search. WhereWear can check up to two additional Google result pages to find up to 40 cards.

Confirmed matches appear first. Cards below them indicate which details need verification. Close alternatives with a documented difference show what differs, such as the listed size or price.

## Demo walkthrough

For the synthetic demo, run `npm run dev` from `apps/api` and `npm run dev -- --port 3001` from `apps/web` in separate terminals.

1. From the homepage, select **Find clothes**. Leave Ukraine and both demo stores selected. The query “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.” is prefilled. The example result loads from the API.
2. Optionally add a JPEG, PNG or WebP up to 5 MiB. Preview it or remove it. Choose **Review request** to fill the required filters from the demo query. Photo preferences are sample values.
3. Choose **Find matches**. One 2,500 UAH sweater is eligible. Open the size, composition, and delivery links to see the synthetic evidence. The exclusion summary counts one fabric mismatch, one unavailable delivery, and one unverified delivery.
4. Change **Max. price (UAH)** to 2000 and choose **Find matches** directly. The empty state reports four variants over budget.
5. Select Poland to see the coverage message and disabled search. Re-select Ukraine and clear both stores to see search validation.

## Integration

The web app handles `/api/account/*` and forwards search API requests to `http://127.0.0.1:3000`. If you change the API's `PORT`, set `WHERE_WEAR_API_ORIGIN` in the web app's environment to the matching origin before starting development or building for production. Browser requests use the [shared contract](../../docs/contracts.md) for store lookup, multipart interpretation, and JSON search. The demo catalog page provides working links for the synthetic listings and their evidence.

## Product photograph

The built-in ImageGen tool created [cranberry-sweater.webp](public/cranberry-sweater.webp) with this prompt.

> Use case: product-mockup. Asset type: square fashion catalog photo for a WhereWear sweater result. A single relaxed-fit deep cranberry red ribbed cotton crewneck sweater, laid flat and front-facing, fully visible with gently bent sleeves, centered against a seamless warm ivory studio backdrop. Premium realistic soft daylight, subtle contact shadows, realistic cotton knit detail, muted warm styling. Plenty of breathing room around garment. No people, accessories, tags, logos, text, borders or watermark.
