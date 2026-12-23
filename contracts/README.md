# The contracts behind Cairn baskets

A basket is one Stellar token that holds a fixed list of other tokens. You put the exact amounts in and get shares. You give shares back and get
the exact amounts out. Nobody runs it.

People publish baskets as **cards** in a book. A card has a number, a name, a maker and a manager. The manager can change the mix of a card, but
**never touches money that is already in it**: every mix is a basket token of its own that never changes. A new mix is a new token under the same card, and
whoever holds the old one decides alone whether to follow.

| Contract | What it does |
| --- | --- |
| `basket` | One per mix of a card. It is the token and it holds the assets. |
| `book` | The numbered cards: who made them, who manages them, and every mix they had. |
| `one-tap-aquarius` | Swaps one token into a whole basket through Aquarius, or back again, in one transaction. **The one for mainnet.** |
| `one-tap` | The same through Soroswap. |

`recipe` (what a basket is made of) and `one-tap-core` (the rules that protect a buyer or seller) are shared libraries, not contracts. No outside firm has audited it, and nothing here is on Stellar's main network.

## Functions

Amounts are raw whole numbers (`i128`). Shares have 7 decimals, so `10_000_000` is one share.
`Component` is `{ token: Address, units: i128 }`, where `units` is the raw amount of `token` behind **one whole share**.

### basket

```
mint(from: Address, to: Address, shares: i128)
redeem(from: Address, to: Address, shares: i128, skip: Vec<Address>) -> Vec<i128>   what was paid, in recipe order
collect(holder: Address, token: Address, shares: i128, least: i128) -> i128         what was paid
claims(holder: Address) -> Vec<{ token, shares, amount }>                           skipped and not collected yet
components() -> Vec<Component>
card() -> { number, mix }                                                           which card, and which of its mixes, from 1
made() -> u64                                                                       when, in seconds since 1970
holders() -> u32                                                                    how many addresses have a balance above zero
summary() -> { made, supply, holders, components }                                  all of that in one call
quote(shares: i128) -> Vec<i128>                                                    what mint would pull, in recipe order
backing() -> Vec<{ token, required, held }>                                          held is empty (null) if a token is broken
```

- `redeem` pays the full recipe amounts or fails. If the basket is short of a token, or a token is frozen or broken, put it in `skip` and it
  waits as a claim.
- `collect` settles `shares` of a claim, from 1 up to all of it. In parts is fine, for a token that limits each transfer. `least` is the smallest
  amount the holder accepts. If the basket is short, `collect` pays an equal part of what is left and gives up the rest of those shares, so
  **this is the only place where somebody can accept a loss**. Pass the full amount from `claims` as `least` unless the user chose to accept less.

The token of card 17 is called "Cairn No. 17", with the symbol "CAIRN17", and "CAIRN17.2" for its second mix. Somebody who skipped assets and waits to
collect them is not a holder. The basket itself counts as one if somebody sends shares to it.

Plus the normal token functions (SEP-41): `balance`, `transfer`, `transfer_from`, `approve`, `allowance`, `decimals`, `name`,
`symbol`, `burn`, `burn_from`, and `total_supply`.

Events: `mint` and `burn` (the standard token ones), `redeem` with topics `from`, `to` and data `{ shares, paid, skipped }`,
`collect` with topics `holder`, `token` and data `{ shares, amount }`. A redeem emits both `burn` and `redeem`.

### book

```
publish(maker: Address, name: String, look: u32, components: Vec<Component>) -> u32     signed by the maker; returns the card's number
change(number: u32, mix: u32, components: Vec<Component>) -> Address         signed by the manager; mix is the number of the new one; returns its basket
assign(number: u32, manager: Address)                                        signed by the maker; invites somebody
accept(number: u32, mix: u32)                                                signed by the invited person; mix is the current one
resign(number: u32)                                                          signed by the manager; the role goes back to the maker
sign_as(who: Address, name: String)                                          signed by that person; the name they go by

count() -> u32                                      how many cards there are; they have the numbers 1 to this
card(number: u32) -> Row
page(last: u32, limit: u32) -> Vec<Row>             newest first, from `last` down
mixes(number: u32, first: u32, limit: u32) -> Vec<{ basket, since, components }>     oldest first, from mix `first` up
basket_of(number: u32, mix: u32) -> Address
name_of(who: Address) -> String                     empty if they never signed one
is_basket(address: Address) -> bool                 true only for baskets of this book

Row = { number, name, look, maker, maker_name, manager, manager_name, invited, mix, basket, made, supply, holders, components }
```

- The maker is the manager until somebody else accepts. An invitation gives no power by itself, a new one replaces the old one, and naming the maker takes
  the role back at once.
- `look` is a number the maker picks for the page that draws the card. The contract gives it no meaning. The website uses 0 for "automatic".
- The number, the name of the card, its look and the maker never change. A card's name has 1 to 48 bytes, a person's 1 to 32. Both are text that shows
  something, without control characters and without characters that are invisible or turn text around. Neither is unique.
- **A row only counts the newest basket of a card.** `made`, `supply`, `holders` and `components` are those of the current mix. The day a card was published is `made()` of `basket_of(number, 1)`. Money
  and holders in older mixes are not in the row: a page that wants the whole card has to add up `mixes` itself.
- For the newest page, pass 4294967295 as `last`. For the next one, pass the lowest number you got minus 1. The largest `limit` that always fits is **75**.
- `change` and `accept` name the mix they were signed for, and fail with 34 if the card has moved on. So changes land in order, and nobody can be shown as
  the manager of a mix they never saw. Sign everything for the book with a short expiry all the same: an unsent signature of a contract wallet stays usable for
  months otherwise.
- For the whole history pass 1 as `first`. 75 mixes always fit in one call.
- Two cards can have the same mix. They are two baskets.
- Events: `publish` with topics `number`, `maker` and data `{ name, basket }`; `change` with topic `number` and data `{ manager, mix, basket }`; `manage`
  with topic `number` and data `{ manager, invited }`, for every assign, accept and resign.

Everybody can publish, so a page has to check the tokens inside a card before it shows or sells one, and show names as plain text next to the address.

### one-tap and one-tap-aquarius

The two have the same functions. Only the type of a path differs.

```
buy(user: Address, basket: Address, shares: i128, pay_token: Address, max_pay: i128,
    paths: Vec<Path>, deadline: u64) -> i128     what it cost
sell(user: Address, basket: Address, shares: i128, get_token: Address, min_get: i128,
    paths: Vec<Path>, deadline: u64) -> i128     what the user received
```

- `basket` has to be in the book this contract was built with. Anything else is refused before any money moves.
- `paths[i]` belongs to `components()[i]` of the basket and leads from the pay token to the component (`buy`) or from the component to the token you want
  (`sell`). Where the component is that token itself, pass an empty list.
- **Bringing your own:** in `buy`, an empty path for any other component means "I already have this one". The exact amount is pulled from the
  user, on top of `max_pay`, and is not part of the returned cost. The wallet shows it as a second transfer. This is how a basket with a pool share
  is bought. An empty path by mistake asks the user for tokens they may not expect to give, so say so on screen.
- **Selling around a bad asset:** in `sell`, an empty path for any other component means "do not sell this one". It stays behind as the user's
  claim, to `collect` later. Use it when an asset is frozen, has no buyers, or is worth next to nothing. It does not count towards `min_get`.
- **Soroswap path:** `Vec<Address>`, the tokens in order: `[pay_token, …, component]`.
- **Aquarius path:** `Vec<(Vec<Address>, BytesN<32>, Address)>`, one entry per pool: the pool's tokens (sorted like a recipe), the pool's index,
  and the token to take out. The router's `get_pools(tokens)` lists the indexes. Several pools can exist for one pair, so compare
  `get_reserves` or `estimate_swap` and pick the deep one. The start is implied; the last token must be the right one.
- Neither can buy pool shares, because exchanges do not sell them. See "Pool shares" below.
- `deadline` is a Unix time in seconds.
- `buy` takes `max_pay` from the user first and returns the rest in the same transaction. The user needs `max_pay` in their
  wallet, and will see that number when they sign.

### Error codes

| Code | Meaning |
| --- | --- |
| 1, 2, 3, 4 | Recipe: wrong number of components; not sorted or has a duplicate; units not above zero; a component has extra fields |
| 10, 11, 12, 13, 14 | Basket: shares not above zero; the basket is short so no new shares; token not in this basket; nothing to collect, or not that many shares; the basket is short, so it cannot pay in full (`redeem`) or the `least` you accept (`collect`). Shares and claims are kept |
| 20, 21, 22, 23, 24 | One-tap: deadline passed; paths do not match; costs more than `max_pay`; returns less than `min_get`; not a basket of this book |
| 30, 31, 32, 33, 34 | Book: no such card; no such mix; not a name that can be used; nobody is invited; the card has another mix by now |
| 100 to 105 | OpenZeppelin token: not enough balance (100), not enough allowance (101), and so on |

Soroswap has its own codes and some of the numbers overlap, so look at which contract failed.

## Calling them from JavaScript

`scripts/local.mjs` uses all of this against a real network. The parts that go wrong:

```js
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';

// Sort by the 32 raw bytes of the address. Sorting the C… text gives a different, wrong order,
// because in that alphabet the digits 2 to 7 come after the letters.
const raw = (a) => new Address(a).toBuffer();
const sorted = [...components].sort((a, b) => Buffer.compare(raw(a.token), raw(b.token)));

// units must be a BigInt sent as i128. The keys must be in the order token, units.
const recipe = xdr.ScVal.scvVec(sorted.map((c) => nativeToScVal(
  { token: new Address(c.token), units: c.units },
  { type: { token: ['symbol', null], units: ['symbol', 'i128'] } },
)));

const addr = (a) => new Address(a).toScVal();
const i128 = (n) => nativeToScVal(n, { type: 'i128' });
const u64 = (n) => nativeToScVal(n, { type: 'u64' });
const u32 = (n) => nativeToScVal(n, { type: 'u32' });      // card and mix numbers
const text = (s) => nativeToScVal(s, { type: 'string' });  // names, not a symbol
const listOfAddresses = (list) => xdr.ScVal.scvVec(list.map(addr));

// One step of an Aquarius path. poolIndex is the 32 bytes from get_pools.
const step = (tokenA, tokenB, poolIndex, tokenOut) => xdr.ScVal.scvVec([
  listOfAddresses([tokenA, tokenB].sort((a, b) => Buffer.compare(raw(a), raw(b)))), xdr.ScVal.scvBytes(poolIndex), addr(tokenOut),
]);
```

A recipe is fixed when a card is published or changed. Everything after that only needs the address of the basket.

## How the accounting works

For each token, count the shares that still have a right to it: the supply, plus shares already redeemed while skipping that
token. Call that number `entitled`. Everything follows from three rules.

1. **In:** mint pulls `units × shares`, rounded up. So the basket holds at least `units × entitled`, unless an issuer
   takes some back.
2. **Out:** redeem and collect pay `units × shares`, rounded down. If the basket holds less than it owes, the most anyone can get is
   `held × shares ÷ entitled`, an equal part of what is left. Redeem then fails, and collect pays it only to somebody who accepts it.
3. **Skip:** the shares move from "supply" to "skipped" for that token. `entitled` does not change, so nobody else notices.

A skipped claim is therefore worth exactly what a share is worth, whether a clawback comes before or after the skip, and the
order in which people leave does not matter. A skipped token is never called, so it cannot stop the rest.

`burn` is normally a way to destroy tokens. Here that would lock assets away for good, so burning a share counts as redeeming it
and skipping everything: the owner can still collect each asset.

## Pool shares

A share of an Aquarius pool is an ordinary token, so a basket can hold it. This is tested with the real XLM/USDC pool share, code and all: mint,
redeem, skip and collect. Moving one calls back into its pool to settle rewards, which costs about 20 million instructions each time.
Mainnet allows 400 million, so a few per basket are fine. A basket cannot claim the AQUA rewards its shares earn.
Aquarius's owners can change the code of their pools, so a pool share carries that risk too. If one stops working, skip it.

`one-tap` and `one-tap-aquarius` only swap ordinary tokens. To buy a basket with a pool share, the user joins the pool first, then calls `buy` with an
empty path for the share. The rest is bought in one tap. When selling, an empty path leaves the share behind as a claim, to collect afterwards.

## What you have to trust

True by construction, for every basket:

- No owner, no upgrade, no pause, no fee, no price feed. There is no function for any of them.
- **A manager cannot touch money.** `change` makes a new basket and leaves the old one as it is. There is no function through which a maker or a manager
  could move, freeze or dilute what a basket holds. Old baskets can be bought, sold and redeemed for ever.
- Nobody can skip, reuse or change a number, or put something else at the address of a basket.
- The name and symbol of a basket come from the card's number, not from the name its maker chose.
- Sending tokens straight to a basket changes nobody's shares or prices. The gift stays in the basket, and covers a shortfall if one comes.

What the contracts cannot promise:

- **Issuers keep their powers.** USDC and most issued assets can be frozen, and some can be clawed back, also inside a basket. Freezing
  one asset stops new mints. Redeeming or selling the rest still works, with that asset left out.
- **A shortfall is shared, not repaired.** After a clawback, `redeem` and `sell` fail until that token is skipped, so nobody is paid less than they
  signed for. The skipped token waits as a claim. The holder can wait for the issuer to give it back, or accept an equal part of what is left by
  passing a lower `least` to `collect`. What they give up stays in the basket for the others. No new shares can be minted while a basket is short, even
  by one unit, until somebody tops it up. That is on purpose, because new shares would be born short.
- **A hostile token can hurt whoever touches it.** Anyone can make a basket out of a hostile token. It cannot take the basket's other assets, and skipping it
  always works. But while it is being moved, its own code runs inside the user's transaction, and there it can:
  - **add calls of its own to what the user signs**, such as sending other money out of their wallet. Simulation lists those calls, and a wallet
    that signs the list as it comes signs the theft too. This goes for `buy`, `sell`, `mint`, `redeem` and `collect`.
  - **trade in an honest token's pool in the middle of a purchase**, and push the cost up to `max_pay`.

  So a website must only offer tokens it has checked, keep the slack in `max_pay` and `min_get` small, and refuse to sign any call it did not ask
  for. `public/chain.js` does the last one.
- **One token can hide what the others hold.** `backing` leaves `held` empty for a token that fails, but a token that eats the whole budget makes
  `backing` fail for the basket, and no contract can catch that. `redeem` with that token in `skip` still works. A website can then ask each token
  for its balance separately.
- **A name is not proof.** Anybody can deploy a copy of the basket that calls itself "Cairn No. 1". Ask the book: `is_basket(address)`. Anybody can also give a
  card or themselves the name of somebody else, or one that looks the same, or one with HTML in it. Insert names as plain text, keep their writing direction to
  themselves (`<bdi>`), cut off what sticks out, and show the address next to them.
- **A manager can offer a bad mix.** That cannot hurt money in the old one, but it can hurt people who follow without looking. A page has to show what
  changed before it sells the old basket and buys the new one.
- **Cards can be made in bulk.** Publishing costs a fraction of an XLM and needs no permission, so somebody can make many useless ones.
- **Two cards published in the same moment.** Both expect the next number. The first gets it, the second transaction fails without taking anything but its
  network fee, and has to be simulated and signed again. Changing a card, buying and selling never have this problem.
- **`collect` pays the holder's own address only.** If the issuer froze the holder rather than the basket, they wait.
- **Receiving issued assets needs trustlines.** An account without one can skip that asset, add the trustline and collect. `buy` and
  `sell` avoid this, except for the token you pay with or receive.
- **The one-tap contracts trust one router each**, which they were built with and cannot change. But **Aquarius's owners can change their router and
  pools** (Soroswap's cannot be changed). A bad change could give the worst price up to `max_pay` or `min_get`, or make buying and selling fail. It
  could not touch a basket, and `redeem` would still work. We would then deploy a new one-tap.
- **Thin pools mean bad prices.** On 22 December 2026 Soroswap's XLM pool held about $2,200: buying $100 of XLM there cost 9% more than on
  Aquarius, and $1,000 cost 91% more. That is why mainnet should use `one-tap-aquarius`. `max_pay` and `min_get` are the user's only
  protection, so the website must set them close to the quote.
- **Tokens sent to `one-tap` by mistake are stuck.** It never touches a balance it did not just receive.
- **`sell` with a path for every component is all or nothing.** It fails if one asset is frozen, short in the basket, or worth less than the smallest unit of the token
  you want. The website should simulate it first, and give the asset that fails an empty path.
- **An issuer can freeze one-tap itself** for its asset. Then nobody can buy baskets with that asset in one tap, and selling needs an empty path for it.
  Baskets are not affected.
- **Longer routes use up the room.** Mainnet allows 16 KB of events per transaction. On Soroswap eight assets with direct pools fit, and so do six
  that each need one stop on the way. Seven with a stop, or five with two stops, do not. Simulate before asking for a signature.
- **Storage has to be paid for, and nobody is obliged to pay.** See "Keeping the code alive" below.

## Measured costs

Measured on 23 December 2026 on a private protocol 30 network running **mainnet's own fees and limits**, with Soroswap's real contracts. The basket
holds five assets.

| Step | Fee in XLM | Instructions | Entries read / written | Bytes written |
| --- | --- | --- | --- | --- |
| Publish a card | **0.207** (0.206 is storage) | 2.3 million | 2 / 3 | 1,412 |
| Change its mix | **0.153** (0.152 is storage) | 2.3 million | 3 / 2 | 1,196 |
| Buy, as the first person in that basket | **0.245** (0.236 is storage) | 27.3 million | 15 / 30 | 8,560 |
| Buy a basket others hold | **0.008** | 27.4 million | 15 / 29 | 7,612 |
| Redeem for the five assets | **0.003** | 3.1 million | 7 / 12 | 1,984 |
| Redeem, skipping a frozen asset | 0.066 (0.063 is storing the claim) | 3.0 million | 5 / 12 | 2,972 |
| Collect the skipped asset | 0.001 | 1.4 million | 3 / 4 | 1,428 |
| Sell for one token | **0.008** | 22.0 million | 14 / 30 | 8,700 |
| Read a page of cards | nothing, it is only simulated | about 0.9 million per card | 5 per card | none |

- New storage on mainnet is paid 120 days ahead, which is nearly all of the first three fees. The first person in a basket pays for its balances.
  The very first purchase of all also opened the balances of `one-tap` itself, and cost 0.469.
- **Through Aquarius** the whole purchase was tested, but its fee was not measured, because Aquarius does not run on the private network. Mainnet itself
  quotes 0.013 to 0.015 XLM per swap, so expect at most about 0.08 XLM for five swaps, on top of the same storage.
- These are network fees only. The exchange's own fee (0.1% to 0.3% per swap) and the price move come on top.

One-time costs for us:

| Contract | Size | Upload | Deploy |
| --- | --- | --- | --- |
| `basket` | 24,852 bytes | 27.70 XLM | none, each basket is made when its card is published or changed |
| `book` | 13,692 bytes | about 16.3 XLM (simulated) | 0.03 XLM |
| `one-tap-aquarius` | 8,054 bytes | 11.77 XLM | about 0.04 XLM |
| `one-tap` (optional) | 8,214 bytes | 11.77 XLM | 0.04 XLM |

### Keeping it alive

Stellar charges for storing code. The upload pays for the first 120 days. After that the basket code, the book and one Aquarius one-tap cost about **0.47 XLM a
day** together, roughly 170 XLM a year, no matter how many cards exist.

- When less than 30 days are left, each purchase or sale adds one day, so a user never pays more than about 0.47 XLM extra. With at least one a day the
  contracts keep themselves alive.
- With less use than that, somebody should top them up. Anybody can, no permission is needed:
  `stellar contract extend --wasm-hash <hash> --ledgers-to-extend 3110399 --durability persistent` (180 days is the most allowed), and the same with
  `--id` for the book and one-tap.
- If nobody does, the code is archived. Nothing is lost, but the next user would pay to wake it, up to about 56 XLM. Do not let that happen.
- **Cards and names are paid for 120 days, and then nobody has to pay.** Their entries are archived, and pages still show them: a simulated read answers from
  the archive for free, which was checked with old entries on mainnet. The next real transaction that needs an archived card, such as changing it, wakes it and
  pays about 0.05 XLM for that.
- Transfers alone keep a basket and the balances involved alive, but not the basket's own holdings. Those wake up by themselves on the next redeem.
- The price of storage rises as the network fills up. Today it is at its minimum.

## Play-money network

A complete copy of the market with worthless tokens: every live asset in the website's list gets a play token, and a Soroswap pool against XLM opened at the
listed price. Then one account, which signs as "Cairn", publishes the ready-made cards of
`public/data/baskets.json` in order, so they become No. 1 to 8. The units come from the page's own `recipe` in `public/basket.js`.

```
cd scripts && npm ci
node play-network.mjs local      # private network in Docker, left running on port 8123
node play-network.mjs testnet    # Stellar's public test network
```

Run `stellar contract build` first. Both end by letting a fresh account buy Seven Stones, buy and redeem Home Ground, which holds a pool share, and sell. Then
they pay for 120 days of storage, as on the main network, because the test network itself only pays for the first week. They print the contract ids and
transaction hashes, and write what the website needs: `contracts/.local/network.json` for local, `public/data/network.json` for testnet. Running one again reuses what exists and finishes what is missing. The secret keys and the starting prices are in
`contracts/.local/<name>-keys.json`, which git ignores. Keep that file: without it the next run starts a new market with new addresses.

Token prices in that file never change, because the website turns weights into `units` from them. It sets one whole share to 100 dollars at those opening
prices, large enough that even a small bitcoin slice rounds well. The pools themselves do move when people trade,
and nobody corrects them, so **run the script again about once a week**: it trades every pool that is more than 1% off back to its opening price, and
refills pools to about 45,000 XLM.
The play tokens have the names of real assets but are issued by us and worth nothing. Stellar wipes its test network a few times a year.

## Running it

You need Rust with the `wasm32v1-none` target, the `stellar` CLI (26.1 was used), and Docker and Node 22.12 or newer for the local network.

```
stellar contract build
cargo test
cd scripts && npm ci && npm run local
```

There are 98 tests. 41 of them are attacks and limits:

| Suite | Tests | What it covers |
| --- | --- | --- |
| `basket` | 23 | Exact amounts, rounding, clawback, freezing, claims, authorisation, holders, storage, random sequences |
| `book` | 13 | Cards, numbers and names; every person against every action in every state; mixes, pages, fake baskets |
| `one_tap` | 16 | Buying and selling through Soroswap's real mainnet code |
| `tests-aquarius` | 5 | The same through Aquarius's real mainnet code and pools |
| `attack_accounting` | 11 | Attacks on the books and on authorisation |
| `attack_limits` | 10 | Mainnet's limits, the largest page, storage expiry, hostile tokens |
| `attack_review` | 7 | Attacks from a later review: four fixed, three known limits |
| `attack_book` | 12 | Attacks on cards, managers, signatures and names |
| `attack_random` | 1 | Random attacks on two nested baskets, one with a hostile token |

Names that start with `known_` record what the contracts cannot stop. "What you have to trust" explains them.

The tests load the compiled contracts, so build first. To try the website's own pages on the play-money network, run `npm start -- local` in the root of
the repository. `npm run local` starts a private Stellar network in Docker (`cairn-local`, port 8123,
change it with `PORT`), deploys everything, buys, redeems, freezes, collects and sells, checks every balance, prints the cost of each
step and removes the network. `npm run local -- --keep` leaves it running and writes the addresses to `.local/deployments.json`.

Five tests run against Aquarius's real mainnet code and pools. They need a snapshot, and skip themselves with a note when it is missing:

```
cd scripts && npm ci && node aquarius-snapshot.mjs
```

That takes a few seconds, only reads from a public mainnet server, and writes `vendor/aquarius/mainnet-pools.txt`. A snapshot from any day works, because
the tests compare with the pools' own quotes. Aquarius's code is downloaded for testing and not redistributed: git ignores that folder.

`vendor/soroswap` holds Soroswap's own factory, pair and router (Apache 2.0), downloaded from Stellar mainnet. Their SHA-256 hashes match the ones
Soroswap publishes in `soroswap/core/public/mainnet.contracts.json`. `deployments.example.json` lists what the website needs per network.

The workspace uses `soroban-sdk` 28 rather than 30, because OpenZeppelin's audited token (0.8.0) needs 28 and version 30 needs a newer CLI.
Contracts built with 28 run on today's protocol 30 network. Only `tests-aquarius` uses SDK 30, because Aquarius's live code needs a newer test host.
