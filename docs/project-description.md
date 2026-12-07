[Try the live WhereWear demo](https://wherewear-web.onrender.com/)

## Inspiration

Finding a sweater online shouldn’t take all evening. Say you want a red sweater in size M, made from 100% cotton, for up to $60. One shop has the right color but only in size S. Another calls it a “cotton blend” and buries the actual percentage in the product details. By the fifth tab, you’re still looking, and you’ve entered the same filters five times.

That’s why we built **WhereWear**, an intelligent shopping agent for an everyday productivity problem. Describe what you want once, in your own words, and choose the shops you want to search. The agent uses AI to turn your description into editable filters, then searches those shops and brings the results into one shortlist. Each result shows which details the listing confirms and which still need checking. You spend less time repeating the search and more time deciding what you’d actually wear.

## What it does

- **Search your favorite stores.** Describe what you want in your own language, even if you mix languages in the same request. WhereWear turns details like size, fabric, and budget into filters you can edit, then searches your favorite stores or looks more broadly in the country you choose.
- **Shop the Look.** Upload an outfit you saved for a wedding or a night out. Already own the trousers? Remove them and search for the jacket and bag separately.
- **Your Wardrobe.** Save clothes you already own and bring pieces that go with them higher in your search results.
- **Find Similar with Changes.** Found a top with the right cut? Ask for “this, but without the print,” and WhereWear searches for alternatives using the original item and your feedback.
- **Meet the Budget Frog.** Set a monthly limit, record what you paid, and see how much you have left. Before buying, you can also put shortlisted items on one price chart.

## How we built it

We built the interface with **Next.js** and the search API with **Express**. **Supabase** supports sign-in and saved account data, and the live app runs on **Render**.

The **Google Gemini API** turns shopping requests into editable filters, even when you mix languages in a single request. It adapts search terms to the country you’re shopping in. You can describe a garment in Ukrainian while looking for stores in Sweden. Gemini also identifies pieces and visible details in outfit photos and interprets requests like “same cut, without the print.” You can correct what it picked up before searching. **CLIP via Hugging Face Transformers.js** runs on our backend and suggests visible details for photos you add to your wardrobe.

**Serper** retrieves Google Search and Shopping results. WhereWear checks available product listings and retailer pages for details like fabric composition, price, stock, and country-level delivery. Shop the Look sends outfit photos to Gemini for detection, and WhereWear discards the upload after processing.

## Challenges we ran into

Our first big hurdle was getting products into the search at all. When we tried querying retailers directly, many sites blocked automated requests or returned too little product information to use. We integrated **Serper** to discover products through Google Search and Shopping, then checked retailer pages and other available sources for the details shoppers cared about.

That exposed a second challenge. A sweater can be listed as in stock while size M is sold out, and a “cotton” tag can hide a blend. We designed the results to show what the sources confirm and flag what still needs checking. That way, a promising item can stay visible without looking like a confirmed match.

## Accomplishments that we're proud of

We built a working flow from an outfit photo to separate, editable searches for each piece. You can remove the trousers you own, swap the jacket, and keep the bag you picked. We also gave text search the same flexibility. If something is almost right, you can tell WhereWear what to change and keep going from there.

## What we learned

We learned how Google Search behaves when you use it for product discovery. Working with **Serper** showed us how much the wording can change which shops and products appear. We also learned to treat a search result as a lead. A snippet might tell us a sweater is available, while the retailer’s page tells us whether it’s available in size M.

We also got better at writing better prompts for Gemini. Asking for “a better match” was too vague. We learned to show Gemini what to keep, what to change, and what to leave uncertain. For example, “same cut, without the print” should change the pattern while keeping the cut, color, and budget. Giving Gemini concrete examples and asking for structured output gave us results we could check and turn into editable filters.

## What's next for WhereWear App

Today, WhereWear searches for what stores already sell. What if it could also help shape what gets made?

We want to build a marketplace that starts with the shopper’s request. Describe the garment you want, and WhereWear’s AI could ask retailers, resale shops, and independent makers for offers. If nobody sells it, the agent could use your description, reference photos, and measurements to generate design options. You could choose what you like and change what you don’t. The AI could then turn your feedback into a draft brief with dimensions, fabric requirements, and construction details that a maker could refine and quote.

We also want to work with retailers to help them see what shoppers are looking for right now. The AI could bring together requests across countries and languages and spot demand that sales alone can’t reveal. If shoppers keep looking for a wool-free coat in petite sizes, a retailer could show them a proposed design and find out whether they’d preorder it at $120. That would give the retailer a way to test both the design and the price before committing to a production run.

The long-term idea is for shoppers to have more say in what the clothing market offers. A search for something you can’t find today could help make it available tomorrow.