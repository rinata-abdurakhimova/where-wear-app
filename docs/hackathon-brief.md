# WhereWear hackathon brief

## Problem and positioning

A shopper can find a sweater that looks right, then discover that their size is unavailable, the fabric label hides a blend, or the seller cannot ship it to their country. Repeating those checks across stores takes time. This is a global cross-border shopping problem. Ukraine is the first supported destination and the concrete example for the demo.

**Pitch.** WhereWear helps you find clothing you can actually order. Pick your stores, describe the garment, and see which listings satisfy your strict requirements and have delivery evidence for your destination.

The feature to demonstrate is an evidence-backed shortlist across stores the shopper selected. In one flow, the shopper can review the requirements interpreted from their request, see the exact in-stock variant and material breakdown, and open the retailer's delivery evidence and its check date. The demo should show how WhereWear handles plausible-looking results that fail a requirement or lack evidence. This is the project's differentiation claim. Its scope is the workflow demonstrated on supported stores.

## MVP

| Include | Prototype scope |
| --- | --- |
| Destination and sources | Select where the order should be delivered. Ukraine (`UA`) is the demo default and the only supported destination, with prices in UAH. Show a clear coverage message for other destinations. Select one or more of two initial supported stores. |
| Category | Sweaters. Use original retailer size labels with an optional size-chart link. |
| Search | English text plus editable requirements for budget, size, color, and minimum fiber content. Optional garment photo per search supplies visual cues such as silhouette or color. Searching with explicit filters works even when interpretation is unavailable. |
| Results | Strict requirements are checked against source records. Main results require confirmed delivery for the matching variant. Visual preferences order eligible matches. Cards include shop, item price, matched variant, fabric breakdown, delivery evidence, check date, and retailer link. |
| Catalog | Small, reproducible snapshots from permitted sources, including Ukrainian-language product and shipping pages. Normalize product data for English search and cards. Link to the original evidence, show the snapshot date, and label synthetic examples as demo data. |

Later ideas include a persistent wardrobe, outfit planning, virtual try-on, body measurements, accounts, saved items, arbitrary store URLs, local pickup, and live inventory. Monday's photo feature is a single, removable reference attachment for the current search. The prototype uses a frozen catalog and can show a checkout reminder to verify current price, stock, and delivery at the store. The budget applies to the listed item price in UAH.

## Demo sequence

1. Select Ukraine and both supported stores. Enter “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.” Optionally attach a photo of a sweater.
2. Show the editable requirements the model extracted. A photo may add a preference such as ribbed texture or a boxy silhouette.
3. Show one matching product and open its composition, size, and delivery evidence. Explain the excluded cotton blend, the store that does not ship that variant to Ukraine, and an item with insufficient delivery evidence. Keep the excluded items outside the main results.
4. Tighten the budget until no matches remain. Show the empty state and let the shopper choose the next change.

For a live walkthrough, run Serper mode and enter `знайти сині джинси розміру S ціною до 2000 uah`. Show the applied size, color, and inclusive budget, then show the difference between source-backed filters and the checks still needed for indexed listings. To demonstrate the evidence contract for stock and delivery, use the labeled sweater snapshot above. Setup is in the [web README](../apps/web/README.md#try-live-retailer-search).

After integration, the team can compare the prototype with a manual search on the same small set of queries. Record time to the first orderable match, the share of returned listings that satisfy all requirements, and the number excluded for unavailable or unknown delivery. Report measured results with the sample size.

## Monday and after Monday

**Monday, November 30 at 23:59 Kyiv time** is the internal handoff. Each owner delivers code that runs independently with sample data and includes the command to run it. Use the [role guides](../README.md#start-here) and [shared contract](contracts.md) to work in parallel. After handoff, all four teammates connect the modules, run the demo scenarios together, and prepare the Devpost entry. Connect Gemini first. Once that flow works, try the paid Claude API against the same contract and the same sample inputs.

## SLAY HACKS submission

Devpost closes **Monday, December 7, 2026 at 5:00 p.m. EST**, which is **Tuesday, December 8 at 00:00 in Kyiv**. The public rules refer to team-size requirements without giving a numeric cap. Confirm four-person eligibility through the event registration or official organizers and credit all four teammates on one entry. The event listing specifies student eligibility and legal age of majority. [Official rules](https://slayy-hacks.devpost.com/rules) · [Event overview](https://slayy-hacks.devpost.com/) · [Devpost schedule](https://slayy-hacks.devpost.com/details/dates)

| Judging criterion | What to show |
| --- | --- |
| Innovation and originality (25%) | A shopper-selected set of stores and a shortlist backed by product and destination evidence. |
| Technical implementation (25%) | Variant-level delivery and strict filters, including the unknown-delivery case. |
| Real-world impact (20%) | The Ukraine delivery scenario and any measured manual-search comparison. |
| AI integration and responsible use (15%) | Turn English text and an optional photo into editable criteria. Explain how the catalog establishes product facts. |
| User experience and presentation (15%) | A clear search-to-result flow, readable evidence, and a useful empty state. |

Submit the title and description, problem and solution, AI implementation and limitations, working demo or video, screenshots, accessible code repository with setup instructions, and team credits. Devpost recommends a video of roughly two to four minutes. Describe the actual provider and catalog used in the demo, disclose snapshot and coverage limits, and use third-party assets and services under applicable terms. [Official rules](https://slayy-hacks.devpost.com/rules) · [Submission guidance](https://slayy-hacks.devpost.com/#requirements)
