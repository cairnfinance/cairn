# Cairn website

Cairn represents multiple assets with one redeemable basket share. This repository contains the standalone marketing site and email waitlist for the next pilot.

## Source and scope

This site is a step-by-step adaptation of the landing page from [Cairn's existing repository at 5caa3f3](https://github.com/cairnfinance/cairnfinance/tree/5caa3f39f4d5424922b74c05fbcbfa22e57c47e5). It reuses that design, artwork, illustrations and waitlist patterns. Cairn previously deployed a separate Stellar Testnet prototype. The upcoming pilot refers to the next round of user testing.

All balances, app screens and wallet buttons in these illustrations are examples. This website contains no wallet connector, Stellar SDK, contract deployments or transaction routes.

## Local preview

Use Node.js 22.12 or newer. The preview and tests use built-in Node modules. No packages or credentials are needed.

```sh
npm test
npm start
```

Open [the preview](http://127.0.0.1:3193/). The local preview keeps signup records in memory only. Use sample addresses. Closing the server discards them.

## Hosting

Use the repository root as a standalone Vercel project. Serve `public/` and keep `api/waitlist.js` as a server function. Do not point the existing app project at this directory. This site has no app or public basket routes.

Before accepting real registrations, configure an Upstash Redis REST database. Use a separate store for previews and production. Set either `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` and `KV_REST_API_TOKEN` in Vercel. Keep credentials server-side. The deployed API reports an error if storage is unavailable.

## Waitlist behavior

- The first checkbox authorizes an invitation to the next pilot. The second is optional and allows invitations to later betas.
- The API stores the normalized email, the two consent flags and the signup time. Records expire after 45 days, or 180 days for later betas. A repeat signup replaces the earlier preferences and restarts the retention period.
- The key prefix is `cairn:pilot:v1:`. Only records for this pilot are affected by removal. Older prototype signups remain separate.
- The form saves invitations for later follow-up. It sends no automated email. It does not collect wallet information.
- Test signup, duplicate signup, opt-out and an unavailable service with a controlled address before opening the form to visitors. Check that the production store confirms the changes.
- The website domain and the existing app are independent deployment decisions. Preserve any live app routes and its passkey origin when planning a production cutover.
