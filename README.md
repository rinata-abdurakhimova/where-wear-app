# WhereWear

**[Visit the live WhereWear website](https://wherewear-web.onrender.com/).**

Finding a sweater online shouldn’t take all evening. Describe what you want or upload a look you love. WhereWear searches the stores you choose and brings back a shortlist based on what matters to you, from fabric and size to price.

The SLAY HACKS prototype includes a synthetic sweater catalog with variant evidence and a live retailer search backed by Serper. The interface and project documentation use English. Live search accepts Ukrainian and English descriptions. Read the [Devpost project description](docs/project-description.md) and [video pitch script](docs/pitch-script.md).

## Start here

- Read the [hackathon brief](docs/hackathon-brief.md) for the MVP, demo, judging criteria, and submission checklist.
- Use the [shared implementation contract](docs/contracts.md) when building your module.
- Deliver your independently runnable module by **Monday, November 30, 2026, 23:59 Kyiv time**.

| Owner | Monday deliverable | Guide | Issue |
| --- | --- | --- | --- |
| Arina | AI query and optional garment-photo interpretation | [Arina](docs/roles/arina.md) | [#1](https://github.com/rinata-abdurakhimova/where-wear-app/issues/1) |
| Kateryna | Store catalog, product evidence, and delivery rules | [Kateryna](docs/roles/kateryna.md) | [#2](https://github.com/rinata-abdurakhimova/where-wear-app/issues/2) |
| Rinata | Next.js search interface and modular SCSS | [Rinata](docs/roles/rinata.md) | [#3](https://github.com/rinata-abdurakhimova/where-wear-app/issues/3) |
| Uliana | Search API, strict filters, and result ranking | [Uliana](docs/roles/uliana.md) | [#4](https://github.com/rinata-abdurakhimova/where-wear-app/issues/4) |

The [evidence demo](apps/web/README.md#demo-walkthrough) uses the synthetic snapshot. The optional Gemini adapter remains available for interpretation experiments.

## Account, My favorites, and Wardrobe

**My favorites** is available from the header. Open **Wardrobe** from **Account** to upload photos of clothes, shoes, and accessories, confirm the suggested traits, and optionally record the labeled size and measurements.

In search, enable **Use my wardrobe and style preferences** to bring style matches and pieces that pair with your wardrobe higher in the results. Each result keeps its original match group. You can turn the option on and off for the current search.

## Shop the Look

Upload a single photo of an outfit. WhereWear identifies the visible clothing items and accessories, then searches for similar products for each piece separately.

For example, if the photo shows a blouse, a skirt, a coat, and a scarf, the results are grouped into four expandable sections: **Blouse**, **Skirt**, **Coat**, and **Scarf**. Open any section to browse alternatives that match the piece's visible color, cut, pattern, and details. Each result includes a link to the shop and shows the price, size availability, and delivery information when available.

Before searching, you can review the detected pieces, remove anything you already own, and correct the description of a piece if it was misidentified. For example, keep the search for the coat and skirt, skip the scarf, and clarify that the blouse has a bow collar. When the photo leaves two readings of a type, color, cut or pattern, such as navy or black jeans with a baggy or straight cut, both are filled in and the search accepts either.

Each section is independent. You can browse several alternatives for the coat while keeping the blouse or skirt you already picked.

Open **Shop the Look** from the header. You can also add pieces yourself. The outfit photo goes to Google Gemini for detection and WhereWear does not store it.

## Search and shopping tools

### Price Comparison While Browsing

Mark products for comparison directly from their cards in the search results. Each selected item appears as a point on a price chart that stays visible as you scroll. For example, you can mark a sweater priced at UAH 1,200 near the top of the results and another priced at UAH 2,500 farther down. Their positions on the chart reflect the UAH 1,300 price difference.

Select a point to see which product it represents and jump back to its card. This lets you compare items as you browse, even when their cards are far apart in the results.

Products stay on the chart until you remove them. You can remove a product from the chart or toggle it off from its card. Comparison selections are separate from Favorites.

### Find Similar with Changes

When a product is close to what you want, open the refinement action on its result card and describe what you would change. For example, on a yellow printed top, enter “Something like this, but without the print.”

WhereWear uses the selected product as an additional reference alongside your original search criteria and your new instruction. The AI uses the product photo and available details to identify what to keep, such as the color and cut, and what to change. In this example, it searches for similarly cut yellow tops in a solid color while retaining the other requirements from your original search.

The refined matches appear at the top of the results. Your previous selections are kept so you can revisit them after refining the search.

### Budget Frog

Set a monthly shopping limit in your WhereWear account. The frog in the corner adds up this month’s recorded purchases, converting currencies as needed. In Search Catalog it shows the totals in the search currency.

The frog turns yellow when 20% or less of the limit is left. When purchases reach or cross the limit, it turns red, disappears in a puff, and hops back. Click the frog to see the limit, spending, and remaining budget.

After buying from a retailer, use **Mark as purchased** on the product card and enter the amount you paid. **Account → My Purchases** keeps the product card with its photos, details, and original store or Google Shopping link alongside the amount paid. **Remove** there or **Purchased · Undo** on the card removes the entry and recalculates the frog’s total.

## Run locally

Use Node.js 22.12 or newer. In the repository root, run:

```sh
npm run dev
```

The command installs missing dependencies and starts the web app and API. Open [WhereWear on localhost](http://localhost:3001) when the terminal reports that it is ready. Press Ctrl+C to stop the processes started by this terminal.

- Add `SERPER_API_KEY` to `apps/api/.env` for live web search.
- Add `GEMINI_API_KEY` to `packages/ai/.env` for automatic outfit detection. The local photo model downloads on the first local photo review if it is missing.
- Follow the [Supabase setup instructions](apps/web/README.md#configure-accounts) to enable email sign-in, favorites, and the wardrobe.

For deployment, see the [Render deployment guide](docs/deploy-render.md).
