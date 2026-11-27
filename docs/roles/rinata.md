# Rinata — Build the Next.js search interface and modular SCSS

**Due Monday, November 30, 2026 at 23:59 Kyiv time.** Own `apps/web/`. Build the responsive English search experience with local fixtures using the [shared contract](../contracts.md).

## Start here

1. Scaffold a Next.js App Router app in `apps/web/` with JavaScript and Sass. Use semantic HTML in JSX. Put the search page in `app/page.jsx` and use a client component for interactive filters, mock requests, and photo previews. Use `.module.scss` for component styles, `_tokens.scss` for design tokens, and `_mixins.scss` for responsive and focus styles. Organize shared Sass partials with `@use` and `@forward`.
2. Start with the desktop search-and-results workspace and one complete realistic item card. Seed mock responses from the shared contract so you can build independently.
3. Build around the demo query “Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.” Use “Find clothing you can actually order” for the hero heading.

## Monday tasks

- [ ] Build the introduction and central search workspace with a “Deliver to” country selector above the English query field. Preselect Ukraine for the demo and send the selected country explicitly. For an unsupported destination, show “We don’t cover this destination yet” and prevent the search. Include a supported-store multiselect, optional reference photo, and primary “Find matches” action.
- [ ] Let the shopper preview and remove one JPEG, PNG, or WebP file up to 5 MiB. Show editable interpreted size, color, price, and composition fields. Explicit filters can be run directly.
- [ ] Use realistic sweater cards with store, price, selected size and color, composition, and evidence links. Show a “Ships to Ukraine” badge for a confirmed result, check and snapshot dates, and a retailer CTA. Use a separate exclusion summary and show helpful loading, error, and no-match states.
- [ ] Build small mock client methods for store list, interpretation, and search. Use the real route payload shapes so the team can swap transport later. Keep AI prompts, SDKs, and credentials outside the browser work.
- [ ] Make the workspace responsive and keyboard usable. Label controls, give an obvious focus state, and use text alongside status icons. Document `npm install` and `npm run dev -- --port 3001` for the fixture-driven flow at `http://localhost:3001`.

## Design specification

Use a warm powder-rose, high-end light interface with the clarity of Linear, Stripe, Apple, or Notion. Use Inter with a system fallback. Headlines are 700–800 weight with `-0.03em` tracking. Use ample whitespace, desktop section padding of 100 px or more, and a clean modular grid. Let the hero show the actual interactive workspace, including representative product photography, status badges, and evidence. Add a bento grid if it helps shoppers understand the core features.

| Token | Value |
| --- | --- |
| `$bg-base` | `#FDFBFC` |
| `$bg-surface` | `#FFFFFF` |
| `$bg-subtle` | `#F7F1F3` |
| `$border-color` | `#EAE0E4` |
| `$text-primary` | `#18181B` |
| `$text-secondary` | `#6E6468` |
| `$accent-primary` | `#9D4E67` |
| `$accent-glow` | `#F3DCE3` |
| `$card-radius` | `12px` |
| `$button-radius` | `8px` |

Keep spacing and the darker accent hover in tokens. Use 1 px borders and a faint diffuse background wash below the hero. Use 1.5 px Lucide-style SVG icons and `0.2s ease` hover transitions on cards and buttons. Keep surfaces light and opaque, CTA and text colors solid, and imagery product-led. Avoid dark or navy surfaces, neon pink or blue-purple gradients, glassmorphism, colored glow shadows, emoji icons, and generic AI marketing copy.

## Handoff

Provide the local URL and an English walkthrough from entry to result and empty state. The team connects the client to the API and tests it together after Monday.
