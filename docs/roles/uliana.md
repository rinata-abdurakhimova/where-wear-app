# Uliana — Build the search API and eligibility filters

**Due Monday, November 30, 2026 at 23:59 Kyiv time.** Own `apps/api/`. Your code turns confirmed requirements and catalog records into an evidence-backed shortlist.

## Start here

1. Read the [shared contract](../contracts.md). Scaffold an Express ES module app in `apps/api/` with a documented `npm run dev` command and a configurable port with default `3000`.
2. Create a local fixture catalog with a qualifying sweater and blend, unavailable-delivery, and unknown-delivery records. Use the documented catalog shape so the real loader can replace the fixture after Monday.
3. Implement the search function before the HTTP routes. Pass the catalog in so you can run the search without the web client, catalog package, or AI provider.

## Monday tasks

- [ ] Serve `GET /api/stores?country=UA`, `POST /api/search`, and a fixture-backed `POST /api/interpret` with the shared response and error shapes. Require an explicit delivery country for the store list and search. Return `UNSUPPORTED_DESTINATION` for a valid country outside current coverage. Validate store IDs, currency, criteria and price ranges, and optional upload type, signature, and size.
- [ ] Apply deterministic variant checks for stock, size, color, budget, exact composition, and delivery. Resolve delivery using the most specific evidence, account for documented restrictions or conflicts, and exclude unconfirmed variants.
- [ ] Return evidence, snapshot date, and per-reason exclusion counts. Rank only eligible variants by documented soft preferences with stable tie breaks.
- [ ] Return a clean HTTP 200 empty result when no variant qualifies. Keep direct filter search available independently of inference.
- [ ] Document startup and example requests for the good match and an empty result. Keep fixture catalogs and interpreter dependencies replaceable so the four teammates can connect the actual modules after Monday.

## Handoff

Provide one local startup command and a sample request that returns delivery evidence. Share any known limitations. After Monday, the team will connect Kateryna's catalog and Arina's Gemini adapter, then try the paid Claude API together.
