// One dollar price per day for every asset, for the five years up to yesterday.
// Each day is { close, low }. A source that gives one price a day has low = close.
import { get, krakenFile, saved, unzip } from './fetch.mjs';

const DAY = 864e5;
export const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const TO = iso(Date.now() - DAY);
export const FROM = iso(Date.parse(`${Number(TO.slice(0, 4)) - 5}${TO.slice(4)}`) + DAY);
export const days = [];
for (let t = Date.parse(FROM); t <= Date.parse(TO); t += DAY) days.push(iso(t));

// Markets close at weekends, so a quiet day keeps the last price. More than a week without one is an error, not a quiet day.
function daily(name, points) {
  const map = new Map(points.map((p) => [p.day, p]));
  let last, seen;
  for (let t = Date.parse(FROM) - 7 * DAY; t < Date.parse(FROM); t += DAY) if (map.has(iso(t))) { last = map.get(iso(t)); seen = t; }
  return days.map((day) => {
    const t = Date.parse(day);
    if (map.has(day)) { last = map.get(day); seen = t; return { close: last.close, low: last.low }; }
    if (!last || t - seen > 7 * DAY) throw new Error(`${name}: no price for ${day} or the week before it`);
    return { close: last.close, low: last.close };
  });
}
const join = (series, f) => series[0].map((_, i) => ({ close: f(...series.map((s) => s[i].close)), low: f(...series.map((s) => s[i].low)) }));

// Kraken: the published archive up to its last day, then the public API. Where both have a day, they must agree.
async function kraken(pair) {
  const read = (rows) => rows.map((c) => ({ day: iso(c[0] * 1000), low: Number(c[3]), close: Number(c[4]) }));
  const [archive, recent] = await Promise.all([
    saved(`kraken_${pair}_1440.csv`, () => krakenFile(`${pair}_1440.csv`)),
    saved(`kraken_api_${pair}_${TO}.json`, () => get(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=1440`, { as: 'text' })),
  ]);
  const old = read(archive.trim().split('\n').map((l) => l.split(','))), api = JSON.parse(recent);
  if (api.error?.length) throw new Error(`Kraken ${pair}: ${api.error}`);
  const fresh = read(Object.values(api.result).find(Array.isArray)), map = new Map(old.map((p) => [p.day, p]));
  for (const p of fresh) {
    const was = map.get(p.day);
    if (was && Math.abs(was.close / p.close - 1) > 0.002) throw new Error(`Kraken ${pair}: archive and API disagree on ${p.day}: ${was.close} and ${p.close}`);
    map.set(p.day, was ?? p);
  }
  return daily(`Kraken ${pair}`, [...map.values()]);
}

// ECB reference rates are "how much of this currency for one euro".
async function ecb() {
  const text = await saved(`ecb_${TO}.csv`, () => unzip('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.zip', 'eurofxref-hist.csv'));
  const [head, ...rows] = text.trim().split('\n').map((l) => l.split(',').map((x) => x.trim()));
  const at = (code) => daily(`ECB ${code}`, rows.map((r) => ({ day: r[0], close: Number(r[head.indexOf(code)]) })).filter((p) => p.close > 0).map((p) => ({ ...p, low: p.close })));
  const usd = at('USD');
  return { eur: usd, mxn: join([usd, at('MXN')], (u, m) => u / m), brl: join([usd, at('BRL')], (u, b) => u / b) };
}

// A yearly rate turned into the value of one unit that earns it every day.
const grow = (rates, perDay) => { let v = 1; return rates.map((r) => { const at = v; v *= perDay(r.close); return { close: at, low: at }; }); };

async function policyRates() {
  const text = await saved(`bis_${TO}.csv`, () => get(`https://stats.bis.org/api/v1/data/WS_CBPOL/D.MX+BR/all?startPeriod=${iso(Date.parse(FROM) - 10 * DAY)}&detail=dataonly&format=csv`, { as: 'text' }));
  const all = text.trim().split('\n').map((l) => l.trim().split(','));
  const of = (country) => {
    const rows = all.filter((r) => r[1] === country && Number(r[3]) > 0);
    const last = rows.at(-1); // BIS updates about once a week, and a policy rate holds until it is changed
    if (Date.parse(TO) - Date.parse(last[2]) > 21 * DAY) throw new Error(`BIS ${country}: last rate is from ${last[2]}`);
    for (let t = Date.parse(last[2]) + DAY; t <= Date.parse(TO); t += DAY) rows.push(['D', country, iso(t), last[3]]);
    return daily(`BIS ${country}`, rows.map((r) => ({ day: r[2], close: Number(r[3]), low: Number(r[3]) })));
  };
  return { mxn: of('MX'), brl: of('BR') };
}

async function treasuryBills() {
  const years = [];
  for (let y = Number(FROM.slice(0, 4)); y <= Number(TO.slice(0, 4)); y++) years.push(y);
  const points = await Promise.all(years.map(async (y) => {
    const text = await saved(`treasury_bills_${y}${y === Number(TO.slice(0, 4)) ? '_' + TO : ''}.csv`, () => get(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_bill_rates&field_tdr_date_value=${y}&page&_format=csv`, { as: 'text' }));
    const [head, ...rows] = text.trim().split('\n').map((l) => l.replaceAll('"', '').split(','));
    const col = head.indexOf('13 WEEKS COUPON EQUIVALENT');
    if (col < 0) throw new Error(`US Treasury ${y}: the 13 week column is missing`);
    return rows.filter((r) => Number(r[col]) > 0 || r[col] === '0.00').map((r) => ({ day: `${r[0].slice(6)}-${r[0].slice(0, 2)}-${r[0].slice(3, 5)}`, close: Number(r[col]), low: Number(r[col]) }));
  }));
  return daily('US Treasury bills', points.flat());
}

// Chainlink posts share prices to BNB Chain, where every past price stays readable. A new one is written each time the price moves about half a percent.
export const FEEDS = { aapl: '0xb7Ed5bE7977d61E83534230f3256C021e0fae0B6', spx: '0xb24D1DeE5F9a3f761D286B56d2bC44CE1D02DF7e' };
const word = (n) => BigInt(n).toString(16).padStart(64, '0'), short = (n) => n.toString(16).padStart(4, '0');
// A small read-only program that the node runs for us. It asks the feed for `count` rounds in a row and returns one word for each:
// time in the top half, price in the bottom half, zero when there is no such round. One request instead of hundreds.
const readRounds = (feed, first, count) => '0x' + [
  '7f' + '9a6fc8f5'.padEnd(64, '0') + '600052', //  memory[0] = the call getRoundData(uint80)
  '6000', '5b80', //                                i = 0; top of the loop
  '7f' + word(first) + '01600452', //               memory[4] = first + i
  '60a0604060246000' + '73' + feed.slice(2) + '5afa', // ask the feed; five words come back at memory[64]
  '60a05160801b' + '60605117' + '02', //            (time << 128 | price), or zero if the call failed
  '8160051b61010001' + '52', //                     memory[256 + 32 * i] = that word
  '60010180' + '61' + short(count) + '11602657', // i += 1; go round again while i < count
  '61' + short(32 * count) + '610100f3', //         return them all
].join('');
async function chainRounds(feed, phase) {
  const rows = [], count = 700;
  for (;;) {
    const data = readRounds(feed, (BigInt(phase) << 64n) + BigInt(rows.length + 1), count);
    const out = await get('https://bsc-dataseed.bnbchain.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ data }, 'latest'] }) });
    if (out.result?.length !== 2 + 64 * count) throw new Error(`BNB Chain answered ${JSON.stringify(out).slice(0, 160)}`);
    const got = out.result.slice(2).match(/.{64}/g).map((x) => [parseInt(x.slice(0, 32), 16), parseInt(x.slice(32), 16) / 1e8]), end = got.findIndex((r) => !r[0]);
    if (end < 0) { rows.push(...got); continue; }
    if (got.slice(end).some((r) => r[0])) throw new Error(`Chainlink ${feed} phase ${phase}: a round is missing`);
    return [...rows, ...got.slice(0, end)];
  }
}
async function shares(id) {
  const text = await saved(`chainlink_${id}_${TO}.csv`, async () => (await Promise.all([2, 3].map((phase) => chainRounds(FEEDS[id], phase)))).flat().map((r) => r.join(',')).join('\n'));
  const byDay = new Map();
  for (const [t, price] of text.split('\n').map((l) => l.split(',').map(Number)).sort((a, b) => a[0] - b[0])) {
    const day = iso(t * 1000), was = byDay.get(day);
    byDay.set(day, { day, close: price, low: Math.min(price, was?.low ?? price) });
  }
  return daily(`Chainlink ${id}`, [...byDay.values()]);
}

async function aqua() {
  const starts = [];
  for (let from = Date.parse(FROM) / 1000 - 60; from < Date.parse(TO) / 1000 + 86_400; from += 400 * 86_400) starts.push(from); // one minute before midnight, so each point is a day's close
  const points = await Promise.all(starts.map(async (from) => {
    const text = await saved(`llama_aqua_${iso(from * 1000)}_${TO}.json`, () => get(`https://coins.llama.fi/chart/coingecko:aquarius?start=${from}&span=400&period=1d&searchWidth=6h`, { as: 'text' }));
    return (JSON.parse(text).coins['coingecko:aquarius']?.prices ?? []).map((p) => ({ day: iso((p.timestamp - 6 * 3600) * 1000), close: p.price, low: p.price }));
  }));
  return daily('AQUA', points.flat());
}

export async function history() {
  const [xlm, usdc, btc, xaum, fx, bills, policy, aquarius, aapl, spx] = await Promise.all([kraken('XLMUSD'), kraken('USDCUSD'), kraken('XBTUSD'), kraken('PAXGUSD'), ecb(), treasuryBills(), policyRates(), aqua(), shares('aapl'), shares('spx')]);
  const bond = (money, rates) => join([money, grow(rates, (r) => (1 + r / 100) ** (1 / 365))], (m, g) => m * g);
  const out = {
    xlm, usdc, btc, xaum, aapl, spx, aqua: aquarius, eurc: fx.eur,
    ustry: grow(bills, (r) => 1 + r / 100 / 365),
    cetes: bond(fx.mxn, policy.mxn),
    tesouro: bond(fx.brl, policy.brl),
  };
  // A pool that keeps half its value on each side is worth the square root of the two prices multiplied, before fees.
  const pool = (a, b) => join([out[a], out[b]], (x, y) => 2 * Math.sqrt(x * y));
  out['pool-xlm-usdc'] = pool('xlm', 'usdc');
  out['pool-usdc-eurc'] = pool('usdc', 'eurc');
  out['pool-xlm-aqua'] = pool('xlm', 'aqua');
  return out;
}
