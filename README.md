# Cairn

**Every card is a basket.** One card holds one to eight real assets on Stellar, each with a percentage: digital dollars, euros, gold,
government bonds, bitcoin, lumens, or a share of a trading pool. Somebody made it, and anybody can put money in it. Today that is play money.

You crack a stone and five cards come out, made by different people. Open one to see what is inside, who can freeze it, how it would have
done over the past year and how far it once fell. Put $25 in and you hold one token with every asset behind it. Cash out or take it apart on
any day. Or make a card of your own: tell the AI what you want, or move the stones by hand.

**Who it is for:** people who want to hold more than one asset and do not want to buy each one by hand and work out every amount. We start with
beginners in India.

## Try it in two minutes

You need [Node.js](https://nodejs.org) 22.12 or newer. There is nothing to install.

```sh
npm start
```

1. Open [the cards](http://127.0.0.1:3193/cards/) and tap the stone three times. Five cards come out, free, every time.
2. Open one. Look at what is inside and at its worst fall.
3. [Make a card](http://127.0.0.1:3193/make/). Type "something calm with a little gold", then move the stones yourself.

Putting play money in needs a network. The next sections say how to start one on your own computer.

## What works now, and what comes next

| Milestone | What it is | State |
| --- | --- | --- |
| 1. Cards | Crack a stone, look through all cards, make one with the AI or by hand, publish it, put play money in, cash out, take it apart | Works on a private Stellar network on your computer. The public test network comes next. |
| 2. Follow a new mix | A maker, or a manager they choose, offers a new mix for a card. Each holder follows it in one transaction or keeps the card they have | The card contracts can hold a new mix and a manager. The one transaction and the pages do not exist yet. |
| 3. Your own wallet | Hold a card in the Stellar wallet you already have, or in one that opens with a fingerprint | Not yet. The page makes a play wallet in your browser, which is fine for play money and for nothing else. |
| 4. Check a card yourself | A read-only contract and a page that show what a card holds and what you would get back, without trusting our site | Not yet. |
| 5. Real money | After an independent security audit and advice from a lawyer | Not yet. |

Prices come from public records. Young tokens use a stand-in for the years before they existed, and the page names it. On the test network the
tokens are ours and worth nothing, although they carry the names of real assets. Three assets stay locked on purpose: one pool that lost most
of its money, and Apple and the S&P 500, because we found no genuine version of them on Stellar that everybody can hold.

## Put play money in, on your own computer

You also need Docker, Rust with the `wasm32v1-none` target, and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```sh
cd contracts && stellar contract build
cd scripts && npm ci && node play-network.mjs local
```

This starts a private Stellar network, puts our contracts and Soroswap's own exchange on it, opens a market for every usable asset and publishes
the first eight cards. Then start the site with that network, open a card and press **Put in $25**:

```sh
npm start -- local
```

## How it works on Stellar

- **A book of cards.** A card has a number, a name, a maker and a mix. Its token holds a fixed amount of every asset. Nobody can move, pause or
  change what a holder has: not the maker, not us. There is no owner, no upgrade, no fee and no price feed.
- **One purchase.** `one-tap` buys every asset on Soroswap and hands over the card's token in one transaction, or undoes all of it. A card with a
  pool needs a few more transactions, which the page sends for you. For the main network there is a second version that uses Aquarius, where
  the deep pools are.
- **A frozen asset cannot trap the others.** Take a card apart and skip the frozen one. It stays yours, and you can collect it later.
- **No surprise requests.** Before it signs, the page checks every request inside an order. If a token added one of its own, nothing gets signed.

The full story, with every limit we know of, is in [contracts/README.md](contracts/README.md).

## The AI

It turns a sentence into a basket and changes the basket in front of you. It is Claude Haiku 5.5 behind one small function,
[lib/ask.mjs](lib/ask.mjs). It only knows the assets on the page. Our own code checks every basket it returns, so it can never invent an asset or
hand over percentages that do not add up. It is told never to promise a gain, call anything safe or say what somebody should do with their
money. Without `ANTHROPIC_API_KEY` the website says that the AI is off, and the local preview asks the Claude Code program on your computer
if you have it.

## Fair play

Stones are free and no card is rarer than another. Nothing random is sold and there are no prizes. Every card shows its worst fall next to its
past year, and says which parts can be frozen. Backing a validator pays nothing on Stellar, so the page says so. What Cairn promises, and the
words it never uses, are in [docs/product.md](docs/product.md).

## Folders

| Folder | What is in it |
| --- | --- |
| `public/` | The site, served as it is. No build step: plain HTML, CSS and JavaScript modules. |
| `public/basket.js` | The rules of a basket, without page code. |
| `public/chain.js` | Everything that talks to Stellar. |
| `contracts/` | The Stellar contracts in Rust, their tests, and the script that sets up a play-money network. |
| `data/` | Scripts that rebuild `public/data` from public sources. [docs/data.md](docs/data.md) says where every number comes from. |
| `art/` | The renderer behind the stones, scenes and hills. Every picture is original and made from code. |
| `api/`, `lib/` | The AI and the email waitlist. |

## Tests

```sh
npm test                          # rules, data, pages, AI, waitlist and wallet
cd contracts && cargo test        # run "stellar contract build" first
```

## Hosting

A push to `main` runs the tests and deploys to production through `.github/workflows/deploy.yml`. Use the repository root as a standalone Vercel
project: `public/` is served, and `api/ask.js` and `api/waitlist.js` run as functions. If an older Cairn app is live on the same domain, keep its
routes and its passkey origin in mind before you switch.

The waitlist needs an Upstash Redis REST database, one for previews and one for production. Set `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` and `KV_REST_API_TOKEN`, in Vercel. Without them the form says it is unavailable.

- It stores the email, the two choices and the time. Records expire after 45 days, or 180 days for people who also want later betas.
- Signing up again replaces the earlier choices. The key prefix is `cairn:pilot:v1:`, and older prototype signups are separate.
- It sends no email by itself, and it asks for no wallet.
- The local preview keeps signups in memory only.

The AI needs `ANTHROPIC_API_KEY` and the same database, which counts questions so that nobody can run up the bill: 100 a day for one visitor and
3,000 for everybody together. It never stores what people type.

## Credits and licences

- **Letters:** Bagel Fat One and Sofia Sans, both SIL Open Font License (`public/fonts`).
- **Stellar SDK:** Apache 2.0, a copy is in `public/vendor`. **Soroswap contracts:** Apache 2.0, in `contracts/vendor/soroswap`.
- **Token base:** OpenZeppelin's Stellar contracts, MIT.
- **Prices:** each asset names its source. Some sources allow non-commercial use only, so ask them before a commercial launch. See
  [docs/data.md](docs/data.md).
- **Made with AI help:** much of the code, the contracts, the pictures and the tests were written with Claude, directed by the team.
- **Earlier work:** Cairn had a separate prototype on Stellar's test network before this repository. None of its code is used here.

Cairn is for learning. It does not give financial advice, manage investments or promise returns. Asset names belong to their owners, and none of
them sponsor or endorse Cairn.
