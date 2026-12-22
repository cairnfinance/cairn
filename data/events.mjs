// What happened in the world while these prices moved, oldest first. The chart marks these days.
// Every `source` was opened and read on 22 December 2026. How far a price fell comes from our own price data, where
// it counts the lowest price of the day. The chart shows closing prices, so some of these falls look smaller there.
export const events = [
  { id: 'terra', name: 'Terra collapses', from: '2022-05-05', to: '2022-06-18',
    what: 'TerraUSD, a coin meant to stay at one dollar, fell to 22 cents within days in May 2022. Fear spread, and by 18 June bitcoin had lost half its value.',
    source: 'https://www.richmondfed.org/publications/research/economic_brief/2022/eb_22-24' },
  { id: 'ftx', name: 'FTX goes bankrupt', from: '2022-11-05', to: '2022-11-21',
    what: 'Customers rushed to take their money out of FTX, one of the largest crypto exchanges, and it could not pay them. It filed for bankruptcy on 11 November 2022.',
    source: 'https://www.cnbc.com/2022/11/11/sam-bankman-frieds-cryptocurrency-exchange-ftx-files-for-bankruptcy.html' },
  { id: 'usdc', name: 'USDC slips to 87 cents', from: '2023-03-09', to: '2023-03-16',
    what: 'Silicon Valley Bank failed while it held $3.3 billion of the cash behind USDC. The digital dollar sank to 87 cents on Saturday 11 March 2023 and was back near one dollar by Monday.',
    source: 'https://www.federalreserve.gov/econres/notes/feds-notes/in-the-shadow-of-bank-run-lessons-from-the-silicon-valley-bank-failure-and-its-impact-on-stablecoins-20251217.html' },
  { id: 'lumen', name: 'Lumens jump sixfold', from: '2024-11-04', to: '2024-12-02',
    what: 'Lumens climbed to about six times their price in four weeks, a level last seen in 2021, as new money rushed in.',
    source: 'https://www.fxstreet.com/cryptocurrencies/news/stellar-price-forecast-eyes-for-further-gains-as-bounces-off-support-level-and-bullish-on-chain-metrics-202411291532' },
  { id: 'tariffs', name: 'US tariffs', from: '2025-04-02', to: '2025-04-25',
    what: 'On 2 April 2025 the United States announced new taxes on imports from most countries, and shares and crypto fell together. A week later it cut most of them to 10% for 90 days, but raised the one on China.',
    source: 'https://www.whitehouse.gov/presidential-actions/2025/04/modifying-reciprocal-tariff-rates-to-reflect-trading-partner-retaliation-and-alignment/' },
  { id: 'gold', name: 'Gold passes $4,000', from: '2025-08-20', to: '2025-10-17',
    what: 'Gold passed $4,000 an ounce for the first time on 8 October 2025, as people looked for somewhere safe and central banks kept buying.',
    source: 'https://www.rte.ie/news/business/2025/1008/1537404-gold-breaks-4-000-milestone-for-first-time-in-record-run' },
  { id: 'flash', name: 'The October 2025 crash', from: '2025-10-06', to: '2025-10-17',
    what: 'On 10 October 2025 the United States announced an extra 100% tariff on China, and more than $19 billion of borrowed crypto bets were closed by force, the most ever. Lumens fell about 40% in a day and had won back more than half of it by the next.',
    source: 'https://www.pymnts.com/cryptocurrency/2025/tariffs-trigger-record-19-billion-in-crypto-liquidations/' },
  { id: 'rates', name: 'The late 2026 slide', from: '2026-10-11', to: '2026-12-07',
    what: 'In November 2026 new US inflation numbers were higher than expected and people feared higher interest rates, so crypto, gold and shares fell. In early December a US security agency warned about quantum computers, and crypto fell much further. Bitcoin lost about half its value in eight weeks.',
    source: 'https://www.foreignpolicyjournal.com/2026/12/07/bitcoin-hits-a-two-year-low-as-the-fed-turns-hawkish-again-nsa-issues-encryption-warning/' },
];
