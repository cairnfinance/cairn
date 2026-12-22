# Where the numbers come from

```sh
node data/build.mjs    # makes public/data/assets.json and public/data/history.json
node data/check.mjs    # fails if anything in them is missing, out of range or does not add up. `npm test` runs it too
```

The build takes about 15 seconds. The first one of a day takes about a minute, because it downloads the price histories first. If a source
fails, it stops, names the source and writes nothing. It never fills a gap with a guess. If you build twice within a minute, Aquarius can
ask us to slow down. The script says so and waits, but selling costs from such a run are less exact, so run it again a little later.

The numbers in this file are from 22 December 2026. The five years run from 22 December 2021 to 21 December 2026.

## assets.json

`asOf` is when it was made and `window` is the five years it looks back over. Each asset has:

| Field | What it says | Where it comes from |
|---|---|---|
| `id` `kind` `ticker` `name` | `kind` is `asset` or `pool` | Typed in `data/assets.mjs` |
| `by` `issuer` | Who issues the token on Stellar. For a pool, the exchange it is on. Empty for lumens and for company shares | The issuer's own site, see `sources` |
| `pair` | The two assets in a pool. Only pools have it | Typed |
| `status` `lockedReason` | `live`, or `locked` and why | See "What is locked" |
| `contract` | The token's address. For a pool, the address of its share | The issuer's own site. Checked against Stellar for Circle, Etherfuse and Aquarius |
| `freeze` | The strongest power anyone has over it | The issuer's settings on Stellar. Typed by hand for gold, bitcoin, pools and shares |
| `price` | One token in dollars, when we asked and where. Shares have none | Kraken, or Etherfuse for its bonds. More below |
| `good` `risk` | One sentence each | Typed. Falls in `risk` are filled in from `worstFall` |
| `facts.year` | The change over the last 12 months, from close to close | The daily prices |
| `facts.worstFall` | The deepest fall in five years, from the highest close so far to the lowest price on a later day | The daily prices |
| `facts.yearlyPct` | What it pays in a year at today's rate, if anything | Etherfuse for bonds, in the bond's own currency. For pools, the fees of the last seven days (`data/pools.json`) |
| `facts.sell1000` `sell10000` | What selling that many dollars' worth on Stellar costs, in % of the fair price | The best offer from Stellar's own exchange, Aquarius and, for gold, Sushi |
| `facts.holders` | Accounts that own some of it. Empty accounts do not count. `null` for pools and shares | Stellar Expert |
| `facts.insideUsd` | The money in a pool right now. Only pools have it | The pool itself |
| `history` | The source and licence of the daily prices, and what stands in for a young token | Typed |
| `sources` | Where to read more | Typed |

- **Prices.** Gold shows the price of PAX Gold and SolvBTC shows the price of bitcoin, both on Kraken. AQUA has no big market outside Stellar,
  so its price is the middle between buying and selling one dollar of it there. A pool's price is the money inside divided by its shares.
- **Selling.** When a sale pays more than the fair price, the cost counts as 0. For a pool, both halves are taken out and sold.
- **Pool fees** are the past, not a promise. They leave out reward tokens and what you lose when two prices drift apart.
  `node data/pools.mjs` reads them again, which takes about two minutes. The build does not do that by itself.

## history.json

```json
{ "from": "2022-05-01", "to": "2026-12-21", "series": { "xlm": [0.17609, 0.17351] },
  "events": [{ "id": "terra", "name": "Terra collapses", "from": "2022-05-05", "to": "2022-06-18", "what": "…", "source": "https://…" }] }
```

Each series has one closing price for every day, in dollars, rounded to five significant digits. Only live assets have one. Days without trading
keep the last price. The BIS updates its rates about once a week, so the last days of CETES and TESOURO use the newest rate it has.

- **Use the change between two days, not the price itself, for bonds and pools.** A bond's line is its stand-in, so on 21 December 2026 it says
  1.225 for USTRY while the token costs $1.08. A pool's line is twice the square root of its two prices multiplied, before any fees.
- **A close hides what happened during the day.** USDC fell to 87 cents on 11 March 2023 but closed at 96.7. Lumens fell 41% on
  10 October 2025 but closed 15% lower. `worstFall` and the event texts count the lowest price, so a chart of closes looks calmer.
- **`worstFall` looks back further than the chart.** The deepest falls of USDC, the euro, bitcoin, AQUA and XLM/AQUA began before May 2022.

## Stand-ins

These tokens are younger than five years, so something close to them fills in. The changes are over the 12 months to 21 December 2026.

| Token | What stands in for it | The stand-in | The token | How much that flatters the token |
|---|---|---|---|---|
| USTRY | A dollar earning the 13 week US Treasury bill rate | +3.9% | +3.0% | 0.9 points |
| CETES | Pesos earning Mexico's policy rate, in dollars | -3.8% | -4.9% | 1.1 points |
| TESOURO | Reais earning Brazil's policy rate, in dollars | +11.4% | +10.6% | 0.8 points |
| EURC | The euro | -8.6% | -8.7% | 0.1 points |
| SolvBTC | Bitcoin | -49.2% | -49.3% | 0.1 points |
| XAUM | PAX Gold | -17.4% | -16.7% | Not at all. It did 0.7 points worse |

- **The bond stand-ins make the real tokens look about 1 point a year better than they were**, because they leave out what Etherfuse keeps. We
  checked the past year only. If it was the same before, a bond's line gains 4 to 5% too much between May 2022 and today.
- **Gold and bitcoin** follow their stand-ins closely, but were up to 2% away from them on single days. Selling $1,000 of SolvBTC on Stellar
  also brings in 0.6 to 0.9% less than the bitcoin price.
- How we measured: bonds from trades on Stellar's own exchange, EURC from Kraken, XAUM and SolvBTC from CoinGecko. Bonds trade
  little, so we compared the average of two weeks at each end.

## What is locked

A locked asset can be read about, but not put in a basket. The two rules are in `data/assets.mjs`.

- **Apple and the S&P 500, always.** No genuine token of either exists on Stellar that anyone may hold. They use prices that are at least
  30 days old and show no price for today.
- **A pool with less than $100,000 inside**, because it is too easy to empty. It opens by itself when the money comes back. Today that is
  USDC/EURC, with about $15,900.

## May we show these prices?

| Source | Used for | What its terms say |
|---|---|---|
| ECB, BIS, US Treasury | EURC and the bonds | Free to reuse if named. The ECB wants changes stated. The BIS adds: no extra charge to users for its numbers. |
| Kraken | XLM, USDC, bitcoin, gold | Offers the files for anyone to download and use. Its legal pages would not open from here. **Check before a commercial launch.** |
| Chainlink, read from BNB Chain | Apple, S&P 500 | Public records. We found no licence. **Ask before a commercial launch.** |
| DefiLlama | AQUA | Personal, non-commercial use only. **Replace before a commercial launch.** Stellar's public ledger archive has the same prices, free but slow to read. |

A pool carries the notes of both its halves. The data has no such notes for the live numbers: prices from Etherfuse, offers from Aquarius,
and holders from Stellar Expert.

## Checked by hand against a second source

| Our number | Second source |
|---|---|
| USDC low of $0.874 on 11 March 2023 | "86 cents" in a US Federal Reserve note |
| XLM close of $0.5601 on 1 December 2024 and $0.1036 on 4 December 2026 | CoinGecko: $0.5606 and $0.1036 |
| Bitcoin close of $62,985 on 18 November 2026 | CoinGecko: $63,072 |
| Past year: XLM down 48.5%, bitcoin down 49.2% | CoinGecko: the same |
| Past year: AQUA down 63.2% | Trades on Stellar's own exchange: down 63.4% |
| Year to 22 November 2026: S&P 500 up 4.7%, Apple up 26.2% | FRED and Nasdaq: the same |
| Gold down 38.2% from January to November 2026, at the day's low | Poland's central bank, one price a day: down 35.4% |
| S&P 500 down 27.0% to October 2022, at the day's low | FRED, closes only: down 25.4% |
| One account took 97% out of USDC/EURC on 22 December 2026 | Four withdrawals, 04:40 to 04:54 UTC, in the pool's own records |

## Not settled

- Matrixdock's own file, which names the gold token's contract, only opens in a normal browser, so a script cannot check it again.
- Etherfuse's file for Stellar says that USTRY is backed by "US Treasury Notes". Its reserves page says that most of the money is with
  Spiko, which invests in Treasury bills, so we say bills.
- Stellar Expert now charges for parts of its data. The part we use was still free on 22 December 2026.
