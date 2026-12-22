// Rebuilds public/data/assets.json and public/data/history.json from public sources. Explained in docs/data.md.
//   node data/build.mjs           uses today's saved downloads in data/raw when they exist
//   node data/build.mjs --fresh   downloads everything again
// If a source fails, this stops, says which one and writes nothing. It never fills a gap with a guess.
import { readFile, writeFile } from 'node:fs/promises';
import { assets, SHARE_AGE, SMALLEST_POOL } from './assets.mjs';
import { amount, ask, bytesOf, huge, yes } from './chain.mjs';
import { events } from './events.mjs';
import { get } from './fetch.mjs';
import { days, FROM, history, iso, TO } from './history.mjs';

const CHART_FROM = '2022-05-01'; // a few days before the first event
const round = (n, d = 2) => Number(n.toFixed(d));
const now = () => new Date().toISOString().slice(0, 19) + 'Z';
const month = (day) => new Date(day).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const assetOf = (id) => assets.find((a) => a.id === id);
const USDC = assetOf('usdc');

// ---- what each asset did: the past year, and its deepest fall in five years ----
const past = await history();
for (const a of assets.filter((a) => a.shares)) past[a.id] = past[a.id].filter((_, i) => days[i] <= iso(Date.now() - SHARE_AGE * 864e5));
function facts(series) {
  let worst = { fall: 0, from: null, to: null }, high = { close: 0 };
  series.forEach((day, i) => {
    if (high.close) { const fall = 1 - day.low / high.close; if (fall > worst.fall) worst = { fall, from: high.day, to: days[i] }; }
    if (day.close > high.close) high = { close: day.close, day: days[i] };
  });
  const to = days[series.length - 1], from = iso(new Date(to).setUTCFullYear(to.slice(0, 4) - 1));
  return {
    year: { pct: round(100 * (series.at(-1).close / series[days.indexOf(from)].close - 1), 1), from, to },
    worstFall: { pct: round(100 * worst.fall, 1), from: worst.from, to: worst.to },
  };
}

// ---- the best offer on Stellar for `n` of one token: its own exchange, Aquarius, or Sushi where Sushi has a real pool ----
const named = (a) => (a.code === 'native' ? 'native' : `${a.code}:${a.issuer.account}`);
const builtIn = (a, b, n) => `https://horizon.stellar.org/paths/strict-send?${a.code === 'native' ? 'source_asset_type=native' : `source_asset_type=credit_alphanum${a.code.length > 4 ? 12 : 4}&source_asset_code=${a.code}&source_asset_issuer=${a.issuer.account}`}&source_amount=${n.toFixed(7)}&destination_assets=${encodeURIComponent(named(b))}`;
async function sushi(a, b, units) {
  const first = Buffer.compare(bytesOf(a.contract), bytesOf(b.contract)) < 0; // the last number is "accept any price"
  const q = await ask(a.sushi, 'quote_exact_input', yes(first), amount(units), huge(first ? 4295128740n : 1461446703485210103287273052203988822378723970341n));
  return (first ? q.amount0 : q.amount1) === units ? [{ out: Number(-(first ? q.amount1 : q.amount0)) / 10 ** b.decimals, venue: 'Sushi' }] : [];
}
async function swap(a, b, n) {
  const units = BigInt(Math.floor(n * 10 ** a.decimals));
  const [paths, aquarius, others] = await Promise.all([
    a.code && b.code ? get(builtIn(a, b, n)) : null,
    get('https://amm-api.aqua.network/api/external/v1/find-path/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token_in_address: a.contract, token_out_address: b.contract, amount: Number(units) }) }),
    a.sushi && b === USDC ? sushi(a, b, units) : [],
  ]);
  const offers = [...others, ...(paths?._embedded.records ?? []).map((path) => ({ out: Number(path.destination_amount), venue: 'Stellar built-in exchange' }))];
  if (aquarius.success) offers.push({ out: aquarius.amount / 10 ** b.decimals, venue: 'Aquarius' });
  return offers.sort((x, y) => y.out - x.out)[0] ?? null;
}

// ---- what one token is worth, asked somewhere other than Stellar whenever that is possible ----
async function worth(a) {
  if (a.kraken) {
    const source = `https://api.kraken.com/0/public/Ticker?pair=${a.kraken}`, { result, error } = await get(source);
    if (error.length) throw new Error(`Kraken ${a.kraken}: ${error}`);
    const [{ a: [asked], b: [offered] }] = Object.values(result);
    return { usd: (Number(asked) + Number(offered)) / 2, source };
  }
  if (a.etherfuse) {
    const source = `https://api.etherfuse.com/lookup/bonds/cost/${a.ticker}`, bond = await get(source);
    return { usd: Number(bond.bond_cost_in_usd), yearly: round(bond.current_basis_points / 100), source };
  }
  // AQUA trades almost only on Stellar, so its fair price is the middle between buying and selling one dollar of it there.
  const bought = await swap(USDC, a, 1), sold = await swap(a, USDC, bought.out);
  return { usd: Math.sqrt(sold.out) / bought.out * dollar, source: builtIn(USDC, a, 1) };
}
const dollar = (await worth(USDC)).usd; // sales are paid in USDC, and one USDC is not always exactly one dollar

// ---- what selling `usd` worth costs. The fair price is asked again just before each sale, because prices move while this runs ----
async function sell(a, usd) {
  if (a.shares) return { costPct: null, venue: null, checked: null };
  if (a === USDC) return { costPct: 0, venue: 'Already dollars', checked: now() };
  if (a.pair) { // take both halves out of the pool, then sell each one
    const [x, y] = await Promise.all(a.pair.map((id) => sell(assetOf(id), usd / 2)));
    return { costPct: x.costPct === null || y.costPct === null ? null : round((x.costPct + y.costPct) / 2), venue: [...new Set([x.venue, y.venue].filter((v) => v !== 'Already dollars'))].join(' and '), checked: now() };
  }
  const { usd: fair } = await worth(a), best = await swap(a, USDC, usd / fair);
  return { costPct: best && round(Math.max(0, 100 * (1 - best.out * dollar / usd))), venue: best?.venue ?? null, checked: now() };
}

// ---- the money inside a pool right now, and what one share of it is worth ----
const pools = JSON.parse(await readFile(new URL('pools.json', import.meta.url))).pools;
async function inside(a) {
  const p = pools.find((x) => x.id === a.pool), [held, shares] = await Promise.all([ask(p.pool, 'get_reserves'), ask(p.pool, p.venue === 'Soroswap' ? 'total_supply' : 'get_total_shares')]);
  const sides = a.pair.map(assetOf).sort((x, y) => Buffer.compare(bytesOf(x.contract), bytesOf(y.contract))).map((x, i) => Number(held[i]) / 10 ** x.decimals * price[x.id].usd);
  if (Math.abs(sides[0] / sides[1] - 1) > 0.1) throw new Error(`${a.id}: the two halves should be worth the same, but are $${sides.map(Math.round).join(' and $')}`);
  return { ...p, money: sides[0] + sides[1], usd: (sides[0] + sides[1]) / (Number(shares) / 1e7) };
}

// ---- who holds a token, and the strongest power anyone has over it ----
const POWERS = ['nobody', 'can-freeze', 'can-freeze-and-take-back'];
// Aquarius's managers can replace the code of its pools (commit_upgrade, apply_upgrade), which could do anything to the money. A Soroswap pool has no such door.
const POOL_POWER = { Aquarius: 'can-freeze-and-take-back', Soroswap: 'nobody' };
async function onChain(a) {
  const r = (await get(`https://api.stellar.expert/explorer/public/asset?search=${a.contract}&limit=5`))._embedded.records.find((x) => x.contract === a.contract);
  if (!r) throw new Error(`${a.id}: Stellar Expert does not know ${a.contract}`);
  const holders = r.trustlines.funded; // accounts that own some. Most accounts that are set up for USDC are empty, so they do not count
  if (a.code === 'native') return { holders, freeze: 'nobody' };
  if (!a.code) return { holders, freeze: 'can-freeze-and-take-back' }; // both contract tokens can block an address and move or burn what it holds
  const { contract_id, flags } = (await get(`https://horizon.stellar.org/assets?asset_code=${a.code}&asset_issuer=${a.issuer.account}`))._embedded.records[0];
  if (contract_id !== a.contract) throw new Error(`${a.id}: Horizon says the contract is ${contract_id}`);
  if (flags.auth_required) throw new Error(`${a.id}: the issuer now has to approve holders, so a basket cannot hold it`);
  return { holders, freeze: POWERS[flags.auth_clawback_enabled ? 2 : flags.auth_revocable ? 1 : 0] };
}

// ---- put the assets together ----
const done = {}, price = {};
async function describe(a) {
  const pool = a.pool ? await inside(a) : null, halves = a.pair?.map((id) => done[id]), f = facts(past[a.id]);
  if (!a.shares) price[a.id] = pool ?? await worth(a);
  const checked = now(), { yearly = null } = price[a.id] ?? {};
  const locked = a.lockedReason ?? (pool && pool.money < SMALLEST_POOL ? a.emptied ?? 'There is too little money left inside this pool.' : null);
  const chain = a.shares ? { holders: null, freeze: a.freeze } : pool ? { holders: null, freeze: POWERS.findLast((p) => [POOL_POWER[pool.venue], ...halves.map((h) => h.freeze)].includes(p)) } : await onChain(a);
  const sell1000 = await sell(a, 1000), sell10000 = await sell(a, 10000);
  done[a.id] = {
    id: a.id, kind: pool ? 'pool' : 'asset', ticker: a.ticker, name: a.name, by: pool ? pool.venue : a.by, ...(pool && { pair: a.pair }),
    status: locked ? 'locked' : 'live', lockedReason: locked,
    issuer: pool ? { name: pool.venue, account: null, domain: { Aquarius: 'aqua.network', Soroswap: 'soroswap.finance' }[pool.venue] } : a.issuer,
    contract: pool ? pool.share : a.contract, freeze: chain.freeze,
    ...(!a.shares && { price: { usd: Number(price[a.id].usd.toPrecision(6)), checked, source: price[a.id].source } }),
    good: a.good,
    risk: a.risk({ fall: Math.round(f.worstFall.pct), from: month(f.worstFall.from), to: month(f.worstFall.to) }),
    facts: { ...f, yearlyPct: pool ? pool.yearlyPct : yearly, sell1000, sell10000, holders: chain.holders, ...(pool && { insideUsd: Math.round(pool.money) }) },
    history: pool ? { source: `Worked out from the ${halves.map((h) => h.ticker).join(' and ')} prices`, url: halves[0].history.url, licence: [...new Set(halves.map((h) => h.history.licence))].join(' '), standIn: 'This is a pool that always keeps half its value on each side, before any fees it collects.' } : a.history,
    sources: [...a.sources, ...(pool ? [pool.source] : [])],
  };
}
await Promise.all(assets.filter((a) => !a.pair).map(describe));
await Promise.all(assets.filter((a) => a.pair).map(describe)); // these need the price and the powers of both their halves
const out = assets.map((a) => done[a.id]);

// ---- one closing price a day, for every asset that can be used ----
const start = days.indexOf(CHART_FROM);
if (start < 0) throw new Error(`The chart starts on ${CHART_FROM}, which is outside the five years from ${FROM} to ${TO}`);
const series = Object.fromEntries(out.filter((a) => a.status === 'live').map((a) => [a.id, past[a.id].slice(start).map((d) => Number(d.close.toPrecision(5)))]));

const write = (name, text) => writeFile(new URL(`../public/data/${name}.json`, import.meta.url), text + '\n');
await write('assets', JSON.stringify({ asOf: now(), window: { from: FROM, to: TO }, assets: out }, null, 2));
// One line per series keeps the file small and the changes readable.
await write('history', JSON.stringify({ from: CHART_FROM, to: TO, series, events }, null, 2).replace(/\[[^\[\]{}"]+\]/g, (list) => list.replace(/\s+/g, '')));
for (const { id, status, price, freeze, facts: { year, worstFall, sell1000, sell10000, insideUsd } } of out) console.log(id.padEnd(15), status.padEnd(7), `year ${year.pct}% fall -${worstFall.pct}% sell ${sell1000.costPct}% ${sell10000.costPct}% ${sell1000.venue} price ${price?.usd} ${freeze}${insideUsd ? ` inside $${insideUsd}` : ''}`);
console.log(`\nWrote ${out.length} assets, and ${series.usdc.length} days of ${Object.keys(series).length} of them, ${CHART_FROM} to ${TO}.`);
