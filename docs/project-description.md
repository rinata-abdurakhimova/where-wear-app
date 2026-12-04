# WhereWear

**Finding a sweater online shouldn’t take all evening.**

Say you want a red sweater in size M, made from 100% cotton, for up to $60. One shop has your size. Another calls its sweater a cotton blend and buries the actual percentage in the product details. A third has the right one at the wrong price. You’ve done the same search three times and you’re still looking.

WhereWear is an AI shopping agent that does that digging for you. Describe the garment in plain language, choose the stores you want to search, and review the filters it picked up. WhereWear brings the results together and shows which details the listings support and which still need checking. A shopper who cares about the exact fabric, for example, can see a published 100% cotton composition as evidence and decide whether a listing with missing fabric information is worth opening.

## What you can do

- **Search your favorite stores.** Save shops you trust, then search them together. You can also search more broadly for your selected country. The prototype accepts English and Ukrainian descriptions and turns details like size, color, maximum price, and minimum fiber content into editable filters.
- **Shop the Look.** Upload the outfit you saved for a wedding. WhereWear identifies the individual pieces and searches for alternatives for each one. Already own the trousers? Remove them before searching. You can swap the jacket while keeping the bag you picked and see the total of the listed prices by currency, before shipping.
- **Your Wardrobe.** Add clothes, shoes, and accessories to your account, review their suggested traits, and optionally record size and measurements. Turn on wardrobe preferences in search to bring pieces that work with what you own higher in the results.
- **Find Similar with Changes.** If a yellow top is close, ask for “this, but without the print.” WhereWear uses the selected item and your new instruction to search for alternatives while carrying forward the requirements you kept.
- **Meet the Budget Frog.** Set a monthly limit and check an item’s listed price against it. If a UAH 1,200 bag is UAH 300 over your limit, the frog shows the difference and offers to search for similar bags within budget. The maximum price in search is a separate control for narrowing a specific search.

You can also pin shortlisted products to one price chart, save favorites for later, and record what you actually paid in **My Purchases**. Purchases take place on the retailer’s site.

## How we built it

| Technology or source | Role |
| --- | --- |
| Google Gemini API | In Shop the Look, Gemini identifies garments and accessories in an uploaded outfit photo and returns structured traits such as category, color, and pattern. The shopper reviews, corrects, or removes pieces before searching. Gemini also helps phrase localized searches, interpret more complex shopping requests, and turn a product reference plus a request such as “without the print” into a revised search. The default live flow uses local rules to parse straightforward text requests. |
| Hugging Face Transformers.js and CLIP (`Xenova/clip-vit-base-patch32`) | The model runs on the WhereWear backend to suggest visible traits for wardrobe photos and to provide a fallback for single-garment photo review. |
| Serper, Google Search and Shopping, and retailer data | Serper receives search terms and retrieves Google results. WhereWear checks product pages, search listings, and available retailer catalogs or feeds for price, composition, size, stock, and country-level delivery evidence. Listings indicate when required details remain unverified. |
| Next.js, Express, and Supabase | Next.js runs the interface, Express serves search and photo review, and Supabase supports sign-in and saved account data. The repository includes a Render deployment blueprint. |

The key handoff is from **what the shopper wants** to **what the retailer publishes**. AI interprets photos and instructions. WhereWear’s filtering code checks the resulting criteria against the available product information. Visible texture can guide a search, while a claim such as 100% cotton depends on published composition.

Shop the Look sends the outfit image to Google Gemini for detection. WhereWear discards that upload after processing. Wardrobe photos are saved to the shopper’s account when they add an item. Search coverage and delivery checks are country-level, and the completeness of the results depends on what the sources publish. The separate sweater sample catalog uses synthetic data and is labeled as such. The sweater illustration was generated for WhereWear.

## Who it helps

We’re a team from Ukraine, and our first demo starts with a search we would make in Kyiv. The same routine happens wherever shoppers switch among several stores to find something specific. In the video, we switch to Sweden for an outfit search. The goal in both cases is to spend less time repeating the search and make a better-informed choice about what to buy.

## Submission assets

- Add the verified working demo URL and any access instructions. Confirm the deployed Gemini model ID and hosting provider before submitting.
- Add the recorded pitch and screenshots of a search result with product details, the reviewed pieces in Shop the Look, and the Budget Frog price check.
- Include the [source repository](https://github.com/rinata-abdurakhimova/where-wear-app) and [setup instructions](../README.md). Verify that judges can access the repository and demo.
- Credit all four contributors by their registered Devpost names. The repository records the module leads as Arina for AI interpretation, Kateryna for catalog and evidence, Rinata for the web interface, and Uliana for filtering and ranking.

The entry covers the problem, intended shoppers, working prototype, AI implementation, third-party dependencies, and limitations. Use an outfit photo the team owns or has permission to show. [SLAY HACKS submission requirements](https://slayy-hacks.devpost.com/#requirements) · [Official rules](https://slayy-hacks.devpost.com/rules)
