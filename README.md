# WhereWear

Find clothing you can actually order. WhereWear searches the stores you choose and shows which items meet your requirements and can be delivered to your selected country, with links to the evidence behind each match.

The SLAY HACKS prototype includes a synthetic sweater catalog with variant evidence and a live retailer search backed by Serper. The interface and project documentation use English. Live search accepts Ukrainian and English descriptions.

## Run WhereWear

Use Node.js 22.12 or newer. In the repository root, run:

```sh
npm run dev
```

The command starts the web app and live API together and installs missing dependencies. Open [WhereWear](http://localhost:3001) once the terminal reports that it is ready. The API reads `SERPER_API_KEY` from `apps/api/.env`. The local photo model downloads on the first photo review if it is missing. Press Ctrl+C to stop the processes started by this terminal.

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

## Planned features

### Shop the Look

Upload a single photo of an outfit. WhereWear identifies the visible clothing items and accessories, then searches for similar products for each piece separately.

For example, if the photo shows a blouse, a skirt, a coat, and a scarf, the results are grouped into four expandable sections: **Blouse**, **Skirt**, **Coat**, and **Scarf**. Open any section to browse alternatives that match the piece's visible color, cut, pattern, and details. Each result includes a link to the shop and shows the price, size availability, and delivery information when available.

Before searching, you can review the detected pieces, remove anything you already own, and correct the description of a piece if it was misidentified. For example, keep the search for the coat and skirt, skip the scarf, and clarify that the blouse has a bow collar.

Each section is independent. You can browse several alternatives for the coat while keeping the blouse or skirt you already picked.

### Price Comparison While Browsing

Mark products for comparison directly from their cards in the search results. Each selected item appears as a point on a price chart that stays visible as you scroll. For example, you can mark a sweater priced at UAH 1,200 near the top of the results and another priced at UAH 2,500 farther down. Their positions on the chart reflect the UAH 1,300 price difference.

Select a point to see which product it represents and jump back to its card. This lets you compare items as you browse, even when their cards are far apart in the results.

Products stay on the chart until you remove them. You can remove a product from the chart or toggle it off from its card. Comparison selections are separate from Favorites.

### Find Similar Items with Changes

When a product is close to what you want, open the refinement action on its result card and describe what you would change. For example, on a yellow printed top, enter “Something like this, but without the print.”

WhereWear uses the selected product as an additional reference alongside your original search criteria and your new instruction. The AI uses the product photo and available details to identify what to keep, such as the color and cut, and what to change. In this example, it searches for similarly cut yellow tops in a solid color while retaining the other requirements from your original search.

The refined matches appear at the top of the results. Your previous selections are kept so you can revisit them after refining the search.

### Budget Frog

Set a monthly budget for clothing, shoes, and accessories in your WhereWear account. A small animated frog stays in the corner while you browse and shows how much you have left to spend. Select the frog to see your monthly spending and recorded purchases.

The frog changes color as you approach your limit. When your spending reaches or exceeds the limit, it briefly disappears in a puff and hops back into view. The amount next to the frog shows your remaining budget or how far you have gone over.

Use **What if I buy this?** on a product card to preview how the listed price would affect your budget. For example, if you have UAH 900 left and a bag costs UAH 1,200, WhereWear shows that the purchase would put you UAH 300 over your limit. You can then search for similar bags within your remaining budget.

When you buy something, mark it as purchased and confirm what you paid. The frog updates your monthly total using the amount you enter.

### Wardrobe-Aware Search

Upload photos of clothes, shoes, and accessories you already own to your WhereWear account. You can also describe your style and preferences in your profile.

Turn on **Use my wardrobe and style preferences** for a search to personalize the order of your results. WhereWear uses AI to analyze your wardrobe photos and consider details such as colors, cuts, and patterns alongside your written preferences.

**Personalization changes only the order of results.** Every product that meets the requirements of your current search stays in the results. Products that better match your style or pair well with items you already own appear higher. Products that are a weaker style match remain available farther down the list.

For example, if you usually wear straight-leg or wide-leg jeans, those cuts may appear first when you search for jeans. Skinny jeans that meet your search requirements still appear farther down.

You can turn this option on or off for each search.

## Planned feature — Personal account

A WhereWear account lets shoppers save their preferences and keep a shortlist of items they want to revisit.

- **Profile.** Set a delivery country, preferred currency, usual sizes, budget, favorite styles, and favorite colors. Add a city optionally to search for nearby stores or pickup options.
- **Favorite stores.** Save stores from the catalog or add a store URL to check whether WhereWear supports searching it. Choose one or more supported stores for each search.
- **Personalized search.** Use saved preferences as a starting point for both filter-based and chat-based searches. Change the settings for an individual search without updating the profile. Use favorite styles and colors to rank items that meet the confirmed requirements.
- **Saved items.** Add multiple products to Favorites from either filter-based or chat-based results. Open Favorites from the account to revisit product links, review the saved options, or remove items from the shortlist.
