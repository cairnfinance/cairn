# Cairn Finance landing page

Cairn represents multiple assets with one redeemable basket share. This repository contains the standalone marketing site, a browser-only learning exercise and the email waitlist for the next pilot.

## Source and scope

The design carries the blue device, circuit lines and typography from the hand animation through the full page. The waitlist uses the same API and storage format as the previous landing page. Cairn previously deployed a separate Stellar Testnet prototype. The upcoming pilot refers to the next round of user testing.

## Page tour

1. Compare the two Summit examples on the opening screen. The metallic diagram below shows the 50/30/20 mix represented by one $10 share.
2. Choose Create, Invest or Copy under How it works. Each path opens the corresponding calculator mode. The share count and amounts change as you edit the example. On a narrow screen the count also appears beside the amount field.
3. Under Coming soon, select each of the three pilot steps to change the illustrated phone screen. The screens are static examples of a future feature. They do not initiate transactions.
4. Open a question, follow the waitlist link, and try joining or removing a sample email. The footer arrow returns to the top.

The device, mixer, share stack, cards, phone and other illustrations below the hero are drawn in CSS and SVG. The artwork and type are served locally. The pause button also pauses the lower-page animations. The calculator, pilot explanations and FAQ include text for visitors without JavaScript.

## Hero and media

Move the pointer across the opening screen or drag horizontally on a touch screen to turn the hand. Pause motion with the control on the left. A still appears while the frames load and for people who prefer reduced motion. Select either example card to open the basket calculator at that amount.

- `public/hand.js` keys the green background, applies Cairn blue, tracks the logo and stores a limited set of frames. `public/motion.js` handles user input and scroll effects.
- The [clip](https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261201_070502_bacae70d-69f5-465a-a251-724e51cef5d2.mp4) and [still](https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261201_070316_b451f241-844e-4014-9990-8d306472fdfd.png&w=900&q=90) come from the supplied design reference. The site uses actual frames sampled from that clip. Four WebP sheets contain 61 poses for desktop. The two compact sheets contain 31 for small screens and lower-memory devices. No runtime video playback is required. Usage rights for the supplied hand footage and still have not been independently verified.
- Font licenses for Inter Tight and JetBrains Mono are included under `public/fonts`.

## Basket examples

The Create, Invest and Copy examples use fictional percentages and prices. The illustration with Apple, gold and bitcoin is educational. The proposed pilot uses only test XLM and test USDC. Nothing here connects to a wallet, writes basket data, requests prices or executes trades.

- `public/examples.js` calculates the illustrative mix and rounds dollar amounts to cents. The Everyday example assumes $1 per share and a sample XLM price of $0.50.
- `public/site.js` keeps the editable example separate from the original mix and discards all edits on reload. The page offers static examples when scripts are unavailable.
- `public/waitlist.js` runs independently of the examples. The only form on the page is the email waitlist.
- The scripts under `docs/research/` describe the earlier, frozen baseline. Keep their results separate from tests of this design.

## Local preview

Use Node.js 22.12 or newer. The preview and tests use built-in Node modules. No packages or credentials are needed.

```sh
npm test
npm start
```

Open [the preview](http://127.0.0.1:3193/). The local preview keeps signup records in memory only. Use sample addresses. Closing the server discards them.

## Hosting

A push to `main` runs the tests and deploys to production through `.github/workflows/deploy.yml`. The workflow records the commit SHA in the Vercel deployment metadata. Use the repository root as a standalone Vercel project. Serve `public/` and keep `api/waitlist.js` as a server function. Do not point the existing app project at this directory. This site has no app or public basket routes.

Before accepting real registrations, configure an Upstash Redis REST database. Use a separate store for previews and production. Set either `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` and `KV_REST_API_TOKEN` in Vercel. Keep credentials server-side. The deployed API reports an error if storage is unavailable.

## Waitlist behavior

- The first checkbox authorizes an invitation to the next pilot. The second is optional and allows invitations to later betas.
- The API stores the normalized email, the two consent flags and the signup time. Records expire after 45 days, or 180 days for later betas. A repeat signup replaces the earlier preferences and restarts the retention period.
- The key prefix is `cairn:pilot:v1:`. Only records for this pilot are affected by removal. Older prototype signups remain separate.
- The form saves invitations for later follow-up. It sends no automated email. It does not collect wallet information.
- Test signup, duplicate signup, opt-out and an unavailable service with a controlled address before opening the form to visitors. Check that the production store confirms the changes.
- The website domain and the existing app are independent deployment decisions. Preserve any live app routes and its passkey origin when planning a production cutover.
