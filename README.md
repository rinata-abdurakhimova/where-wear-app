# WhereWear

**[Visit the live WhereWear website](https://wherewear-web.onrender.com/).**

Finding a sweater online shouldn’t take all evening. WhereWear is an AI shopping agent that turns a description or outfit photo into a search across the shops you choose. It brings results into one shortlist and shows which details the listings confirm and which still need checking.

Built for SLAY HACKS 2026. Read the [project description](docs/project-description.md) for the inspiration, technical approach, and lessons from building WhereWear.

## Try the live demo

1. Open [Search catalog](https://wherewear-web.onrender.com/search). Select **Germany** and try `wide-leg green trousers, бавовна 100%`. Use **Review request** to see how WhereWear interprets a request that mixes languages. Run the search and look at the product details, including any fields marked unconfirmed.
2. On a result you like, try **Find Similar with Changes** and ask for the same style in navy. Add two priced listings to **Price Comparison** to see them on one chart.
3. Open [Shop the Look](https://wherewear-web.onrender.com/look), select **Ukraine**, and upload an outfit photo. Review the pieces, uncheck anything you already own, and pick alternatives for the remaining items.
4. Sign in to save favorite stores and items, add clothes to your **Wardrobe**, and set a monthly shopping limit. Turn on wardrobe preferences in search to bring pieces that go with what you own higher in the results. Record a purchase to see the **Budget Frog** update the amount left for the month, with currency conversion where available.

Search and Shop the Look are available without an account. Account settings also let you choose the interface language independently of the language you search in.

## How it works

- **Next.js and Express** run the web interface and search API. **Supabase and PostgreSQL** support authentication and saved account data, and the live app runs on **Render**.
- **Google Gemini** interprets multilingual search requests, identifies pieces in outfit photos, and helps refine a search. **CLIP via Hugging Face Transformers.js** supports local wardrobe photo analysis. The hosted Render build uses Gemini for wardrobe photo suggestions.
- **Serper** retrieves Google Search and Shopping results. WhereWear checks available listing and retailer information for details such as fabric composition, price, size, stock, and delivery to the chosen country. Coverage varies with the information available from each retailer.

## Team

| Contributor | Lead contribution |
| --- | --- |
| Arina | AI query interpretation and photo analysis |
| Kateryna | Store catalog, product evidence, and delivery rules |
| Rinata | Next.js interface, responsive design, and the shopping experience |
| Uliana | Express search API, filtering, and result ranking |

## Run locally

Use Node.js 22.12 or newer. Run `npm run dev` from the repository root. The launcher installs missing dependencies and starts the web app and API. Open [WhereWear on localhost](http://localhost:3001) once it is ready. Press Ctrl+C to stop both processes.

- Add `SERPER_API_KEY` to `apps/api/.env` for live web search.
- Add `GEMINI_API_KEY` to `packages/ai/.env` for multilingual interpretation and outfit detection. The local image model downloads on first use when the local photo reviewer is selected.
- Follow the [Supabase setup instructions](apps/web/README.md#configure-accounts) for sign-in and account features.
- Use the [synthetic demo walkthrough](apps/web/README.md#demo-walkthrough) to try the bundled sample data.

For more details, see the [web setup](apps/web/README.md), [Search API documentation](apps/api/README.md), [AI package documentation](packages/ai/README.md), and [Render deployment guide](docs/deploy-render.md).
