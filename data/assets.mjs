// What we typed in by hand for each asset. Every number that can change is worked out by build.mjs.
// Issuer accounts and contracts come from each issuer's own site (see `sources`), never from a token list.

// Two rules about which assets may be used, and with which prices.
export const SMALLEST_POOL = 100_000; // dollars: a pool with less than this inside is too easy to empty, so it is locked
export const SHARE_AGE = 30; //          days: prices of company shares are never newer than this

const CIRCLE = ['https://circle.com/.well-known/stellar.toml', 'https://www.circle.com/transparency'];
const ETHERFUSE = 'https://etherfuse.com/.well-known/stellar.toml';
const SODAX = 'https://www.sodax.com/.well-known/stellar.toml';
const EF = { name: 'Etherfuse', account: 'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC', domain: 'etherfuse.com' };
const KRAKEN = { source: 'Kraken daily prices', url: 'https://support.kraken.com/articles/360047124832-downloadable-historical-ohlcvt-open-high-low-close-volume-trades-data', licence: 'Kraken publishes these files for anyone to download and use. We could not open its legal pages from here, so check them before a commercial launch.' };
const ECB = { source: 'European Central Bank reference rates', url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html', licence: 'Free to reuse if the ECB is named and changes are stated.' };
const BIS = 'Both are free to reuse if they are named. The BIS adds that users must not be charged extra for its numbers.';
const CHAIN = 'Read from public records on BNB Chain, where Chainlink posts them. We found no licence for them, so ask Chainlink before a commercial launch.';

export const assets = [
  { id: 'xlm', ticker: 'XLM', name: 'Stellar lumens', by: null, code: 'native', decimals: 7,
    issuer: null, contract: 'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA', kraken: 'XLMUSD', history: { ...KRAKEN, standIn: null },
    good: 'Pays the fees on Stellar, and can be sent to anyone there in seconds.',
    risk: (f) => `Falls hard when crypto falls: down ${f.fall}% from ${f.from} to ${f.to}.`,
    // The second link is about 22 February 2026, when Stellar's main validators blocked about 48 million stolen lumens.
    sources: ['https://developers.stellar.org/docs/learn/fundamentals/lumens', 'https://blockaid.io/blog/73-quarantined-how-blockaid-and-stellar-validators-contained-a-10m-price-manipulation-attack'] },
  { id: 'usdc', ticker: 'USDC', name: 'US dollar', by: 'Circle', code: 'USDC', decimals: 7,
    issuer: { name: 'Circle', account: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', domain: 'circle.com' }, contract: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75', kraken: 'USDCUSD', history: { ...KRAKEN, standIn: null },
    good: 'Meant to be worth one dollar: Circle says it holds cash, or things as good as cash, behind every one.',
    risk: () => 'Fell as low as 87 cents in March 2023, when a bank holding some of its cash failed.',
    sources: CIRCLE },
  { id: 'eurc', ticker: 'EURC', name: 'Euro', by: 'Circle', code: 'EURC', decimals: 7,
    issuer: { name: 'Circle', account: 'GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2', domain: 'circle.com' }, contract: 'CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV', kraken: 'EURCUSD',
    history: { ...ECB, standIn: 'EURC is younger than five years, so this uses the euro itself.' },
    good: 'Meant to be worth one euro, so it is worth more dollars when the euro rises.',
    risk: (f) => `Worth fewer dollars when the euro falls: down ${f.fall}% from ${f.from} to ${f.to}.`,
    sources: CIRCLE },
  { id: 'ustry', ticker: 'USTRY', name: 'US Treasury bills', by: 'Etherfuse', code: 'USTRY', decimals: 7,
    issuer: EF, contract: 'CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR', etherfuse: true,
    history: { source: 'US Treasury daily bill rates', url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_bill_rates', licence: 'US government data, free to reuse.', standIn: 'USTRY is younger than five years, so this is a dollar growing by the 13 week Treasury bill rate every day, before Etherfuse takes its cut. Over the past year the real token did about 1 point worse.' },
    good: 'Grows with the interest on US government debt.',
    risk: () => 'You rely on Etherfuse, which can freeze it or take it back.',
    sources: [ETHERFUSE] },
  { id: 'cetes', ticker: 'CETES', name: 'Mexican government bills', by: 'Etherfuse', code: 'CETES', decimals: 7,
    issuer: EF, contract: 'CAL6ER2TI6CTRAY6BFXWNWA7WTYXUXTQCHUBCIBU5O6KM3HJFG6Z6VXV', etherfuse: true,
    history: { source: 'ECB peso rate and the Bank of Mexico policy rate from the BIS', url: 'https://data.bis.org/topics/CBPOL', licence: BIS, standIn: 'The token is younger than five years, so this is pesos growing by the Bank of Mexico policy rate, turned into dollars, before Etherfuse takes its cut. Over the past year the real token did about 1 point worse.' },
    good: 'Grows in pesos with the interest on Mexican government bills.',
    risk: (f) => `If the peso drops, your dollars drop with it: down ${f.fall}% from ${f.from} to ${f.to}.`,
    sources: [ETHERFUSE] },
  { id: 'tesouro', ticker: 'TESOURO', name: 'Brazilian government bonds', by: 'Etherfuse', code: 'TESOURO', decimals: 7,
    issuer: EF, contract: 'CD6M4R2322BYCY2LNWM74PEBQAQ63SA3DUJLI3L4225U4ZVCLMSCBCIS', etherfuse: true,
    history: { source: 'ECB real rate and the Central Bank of Brazil policy rate from the BIS', url: 'https://data.bis.org/topics/CBPOL', licence: BIS, standIn: 'The token is younger than five years, so this is reais growing by the Central Bank of Brazil policy rate, turned into dollars, before Etherfuse takes its cut. Over the past year the real token did about 1 point worse.' },
    good: 'Grows in reais with the interest on Brazilian government bonds.',
    risk: (f) => `A falling real can wipe out the interest: down ${f.fall}% from ${f.from} to ${f.to}.`,
    sources: [ETHERFUSE] },
  { id: 'xaum', ticker: 'XAUM', name: 'Gold', by: 'Matrixdock', code: null, decimals: 9,
    issuer: { name: 'Matrixdock', account: null, domain: 'matrixdock.com' }, contract: 'CC2RBGYNCFBCVENIDL5BFBWPH4OUZM2UA3OD2K2N54GLMWCC4KWPVAGO', kraken: 'PAXGUSD',
    sushi: 'CBFY4Q26RW5TYMWFFIVBP3CRMWHWNUD2GUFRQWNKRG4U53VELSSZ2OFQ', // named by Sushi's own factory contract, CD3KRKGD...GLYF
    history: { ...KRAKEN, standIn: 'XAUM reached Stellar in June 2026, so this uses PAX Gold, an older token that also stands for one troy ounce of London gold.' },
    good: 'Each token stands for one troy ounce of real gold, which security companies store for Matrixdock.',
    risk: (f) => `Pays no interest, and gold falls too: down ${f.fall}% from ${f.from} to ${f.to}.`,
    // The issuer's file only opens in a normal browser. Read there on 22 December 2026; it names this contract.
    sources: ['https://www.matrixdock.com/.well-known/stellar.toml', 'https://strapi.runtimeverification.com/uploads/Matrixdock_RWA_Audit_acbf6eb38a.pdf'] },
  { id: 'btc', ticker: 'SolvBTC', name: 'Bitcoin', by: 'Solv', code: null, decimals: 8,
    issuer: { name: 'Solv Protocol', account: null, domain: 'solv.finance' }, contract: 'CBIJBDNZNF4X35BJ4FFZWCDBSCKOP5NB4PLG4SNENRMLAPYG4P5FM6VN', kraken: 'XBTUSD',
    history: { ...KRAKEN, standIn: 'SolvBTC reached Stellar in October 2025, so this uses bitcoin itself.' },
    good: 'Follows the price of bitcoin without leaving Stellar.',
    risk: () => 'You trust Solv to hold the bitcoin, and it can block an address and burn what is there.',
    sources: ['https://solv.finance/.well-known/stellar.toml'] },
  { id: 'aqua', ticker: 'AQUA', name: 'Aquarius', by: 'Aquarius', code: 'AQUA', decimals: 7,
    issuer: { name: 'Aquarius', account: 'GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA', domain: 'aqua.network' }, contract: 'CAUIKL3IYGMERDRUN6YSCLWVAKIFG5Q4YJHUKM4S4NJZQIA3BAS6OJPK',
    history: { source: 'DefiLlama daily prices', url: 'https://defillama.com/docs/api', licence: 'DefiLlama allows personal, non-commercial use. Ask before a commercial launch.', standIn: null },
    good: 'Locking it up for a while lets you vote on which markets on Stellar get extra AQUA.',
    risk: (f) => `Has lost almost all its value: down ${f.fall}% from ${f.from} to ${f.to}.`,
    sources: ['https://aqua.network/.well-known/stellar.toml', 'https://docs.aqua.network/aqua-and-ice/what-are-aqua-tokens.md'] },
  // Company shares: these two are always locked. `freeze` is what the maker of the best known real token can do:
  // Backed with AAPLx on Solana, WisdomTree with SPXU on Stellar.
  { id: 'aapl', ticker: 'AAPL', name: 'Apple shares', by: null, code: null, decimals: null, issuer: null, contract: null,
    shares: true, freeze: 'can-freeze-and-take-back',
    lockedReason: 'The only Apple token we can trace on Stellar is a copy SODAX makes of a Robinhood token, and neither Apple nor Robinhood stands behind it.',
    history: { source: 'Chainlink price of Apple shares', url: 'https://bscscan.com/address/0xb7Ed5bE7977d61E83534230f3256C021e0fae0B6', licence: CHAIN, standIn: 'This is the share price itself, without dividends, and never newer than 30 days.' },
    good: 'Follows the share price of one very large company.',
    risk: (f) => `One company can have a few bad months: down ${f.fall}% from ${f.from} to ${f.to}.`,
    sources: [SODAX, 'https://docs.ondo.finance/ondo-global-markets/overview'] },
  { id: 'spx', ticker: 'SPX', name: 'S&P 500', by: null, code: null, decimals: null, issuer: null, contract: null,
    shares: true, freeze: 'can-freeze-and-take-back',
    lockedReason: 'WisdomTree has a fund like this on Stellar that only people it has approved can hold, and the other one we can trace is a SODAX copy that the maker of the fund does not stand behind.',
    history: { source: 'Chainlink price of SPY, the largest S&P 500 fund', url: 'https://bscscan.com/address/0xb24D1DeE5F9a3f761D286B56d2bC44CE1D02DF7e', licence: CHAIN, standIn: 'This is the price of the SPY fund, without dividends, and never newer than 30 days.' },
    good: 'Spreads your money over 500 large US companies at once.',
    risk: (f) => `Falls when the whole market falls: down ${f.fall}% from ${f.from} to ${f.to}.`,
    sources: ['https://stellar.wisdomtree.com/.well-known/stellar.toml', SODAX] },
  { id: 'pool-xlm-usdc', ticker: 'XLM/USDC', name: 'XLM and USDC pool', pair: ['xlm', 'usdc'], pool: 'xlm-usdc',
    good: 'Gets a small cut of every swap in this pool, between XLM and USDC.', risk: () => 'If XLM soars, the pool sells it on the way up, so you gain less than just holding it.', sources: [] },
  { id: 'pool-usdc-eurc', ticker: 'USDC/EURC', name: 'USDC and EURC pool', pair: ['usdc', 'eurc'], pool: 'eurc-usdc',
    emptied: 'One account took out 97% of this pool, about $525,000, in 14 minutes on 22 December 2026.',
    good: 'Gets a small cut of every swap in this pool, between dollars and euros.', risk: () => 'Few people swap here, so the cut is close to nothing.', sources: [] },
  { id: 'pool-xlm-aqua', ticker: 'XLM/AQUA', name: 'XLM and AQUA pool', pair: ['xlm', 'aqua'], pool: 'aqua-xlm',
    good: 'Gets a small cut of every swap in this pool, between XLM and AQUA.', risk: () => 'If AQUA keeps falling, the pool keeps buying more of it.', sources: [] },
];
