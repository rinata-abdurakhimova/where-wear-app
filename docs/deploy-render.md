# Deploy WhereWear on Render Free

The [Blueprint](../render.yaml) creates two Free web services in Frankfurt using Node.js 24. `wherewear-web` runs Next.js and `wherewear-api` runs Express. The Blueprint connects them over the API's public HTTPS URL, sets the site's HTTPS origin, and shares a generated secret for wardrobe photo review. Render assigns both ports and both `onrender.com` URLs.

## 1. Connect the private repository

1. Publish the deployment branch to GitHub if it is still local. For the initial deployment branch, run this from the repository root:

   ```sh
   git push -u origin codex/render-free-deploy
   ```

2. In the [Render Dashboard](https://dashboard.render.com/), choose **New → Blueprint**. Connect GitHub and grant the Render GitHub App access to the private `where-wear-app` repository. If the repo is missing from the list, check the app's repository access in GitHub.
3. Select the repository and the `codex/render-free-deploy` branch. Use `render.yaml` as the Blueprint path.
4. Confirm the plan shows exactly two **Free** web services, then click **Deploy Blueprint**. Keep both services pointed at the deployment branch until it is merged. Pushes to the linked branch can trigger new deploys.
5. Wait for both services to show **Live**. Copy their actual `onrender.com` URLs from the service pages. Keep the site URL for sharing and the API URL for the health check.

The build commands run from the repository root so Express can import `packages/ai`. The Next.js build reads `WHERE_WEAR_API_ORIGIN`, so if you change that value later, choose **Save, rebuild, and deploy** on the web service. [Render Blueprints](https://render.com/docs/infrastructure-as-code) · [Render environment variables](https://render.com/docs/configure-environment-variables)

## 2. Enable live search and photo detection

On `wherewear-api`, open **Environment** and add the keys for the features you want to demo. Save and deploy the service after changing them.

| Variable | Feature |
| --- | --- |
| `SERPER_API_KEY` | Live Google Search and Shopping results. Serper's initial free credits are finite, and WhereWear can use multiple queries per search. |
| `GEMINI_API_KEY` | Automatic outfit detection in **Shop the Look**. Gemini and Serper together enable search refinement. |

The Blueprint starts the API in live mode. The site can open and the health check can pass before you add credentials. Add the Serper key before testing Google-backed retailer results. [Serper](https://serper.dev/) · [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

## 3. Enable accounts, favorites, and wardrobe

1. In your Supabase project, apply the [account migration](../supabase/migrations/20261202000000_wardrobe_accounts.sql) in the SQL Editor. For the budget frog and full product cards in **My Purchases**, apply the [monthly budget migration](../supabase/migrations/20261204000000_monthly_frog.sql), the [purchase product cards migration](../supabase/migrations/20261204010000_purchase_product_snapshots.sql), and then the [expanded currencies migration](../supabase/migrations/20261205000000_account_locale_and_currencies.sql). Apply each migration once. The expanded currencies migration should run before deploying the web app that uses it.
2. On `wherewear-web` in Render, open **Environment**. Set `SUPABASE_URL` to the project URL and `SUPABASE_PUBLISHABLE_KEY` to its publishable key. Save and deploy.
3. In Supabase **Authentication → URL Configuration**, set **Site URL** to the web service's HTTPS URL, for example `https://wherewear-web.onrender.com`. Add that URL with `/auth/confirm` and with `/auth/confirm?recovery=1` to the redirect allow list.
4. Enable email confirmations and configure the signup and reset templates as shown in [Configure accounts](../apps/web/README.md#configure-accounts). Set up custom SMTP if people outside your Supabase team will sign up or reset passwords. [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

## 4. Verify the deployed site

1. Open `<api-url>/healthz` and confirm it returns `{"status":"ok"}`.
2. Open `<web-url>/api/stores?country=UA` and confirm it returns `{"mode":"live","stores":[]}`. This verifies the Next.js rewrite reaches Express. An empty store list is expected in this mode.
3. Open `<web-url>/search` and run a text search with the Serper key configured. If you added Gemini, open **Shop the Look** and try an outfit photo.
4. If you connected Supabase, sign in and save a favorite. Reload the page to check it persists. If wardrobe photo review is part of the demo, test it with a real photo. The local model downloads on first use and its cache can disappear when the API spins down. A Free instance has 512 MB of RAM. Check the API logs if the request times out or the process restarts. Wardrobe item details can be entered manually if photo suggestions are unavailable. [Render Free limits](https://render.com/docs/free) · [Render compute plans](https://render.com/docs/compute-plans)
