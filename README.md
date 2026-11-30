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

## Planned feature — Personal account

A WhereWear account lets shoppers save their preferences and keep a shortlist of items they want to revisit.

- **Profile.** Set a delivery country, preferred currency, usual sizes, budget, favorite styles, and favorite colors. Add a city optionally to search for nearby stores or pickup options.
- **Favorite stores.** Save stores from the catalog or add a store URL to check whether WhereWear supports searching it. Choose one or more supported stores for each search.
- **Personalized search.** Use saved preferences as a starting point for both filter-based and chat-based searches. Change the settings for an individual search without updating the profile. Use favorite styles and colors to rank items that meet the confirmed requirements.
- **Saved items.** Add multiple products to Favorites from either filter-based or chat-based results. Open Favorites from the account to revisit product links, review the saved options, or remove items from the shortlist.
