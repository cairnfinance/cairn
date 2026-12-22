// Rebuilds data/pools.json: for three pairs, the deepest pool whose share is an ordinary token another contract can hold.
// Every number is read from the chain through one public RPC, which keeps the last 7 days.
// Run: node data/pools.mjs    About two minutes. Nothing is written unless every check passes.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const RPC = 'https://mainnet.sorobanrpc.com';
const TOKENS = { // contract address, and the name it must answer with, so a look-alike token cannot slip in
  XLM: ['CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA', 'native'],
  USDC: ['CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75', 'USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'],
  EURC: ['CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV', 'EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2'],
  AQUA: ['CAUIKL3IYGMERDRUN6YSCLWVAKIFG5Q4YJHUKM4S4NJZQIA3BAS6OJPK', 'AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA'],
};
const PAIRS = [['USDC', 'XLM'], ['USDC', 'EURC'], ['XLM', 'AQUA']]; // the first of each pair is what the pool is measured in
const AQUARIUS_ROUTER = 'CBQDHNBFBZYE4MKPWBSJOPIYLW4SFSXAXUTSXJN76GNKYVYPCKWC6QUK';
const SOROSWAP_FACTORY = 'CA4HEQTL2WPEUYKYKCDOHCDNIV4QHNJ7EL4J4NQ6VADP7SYHVRYZ7AW2';
const PHOENIX_FACTORY = 'CB4SVAWJA6TSRNOJZ7W2AWFW46D5VR4ZMFZKDIKXEINZCZEGZCJZCKMI';

// --- reading contracts: just enough of Stellar's binary format for read-only calls and events
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const bits = (values, from, to) => {
  let held = 0, n = 0;
  const out = [];
  for (const v of values) for (held = (held << from) | v, n += from; n >= to; held &= (1 << n) - 1) out.push(held >> (n -= to));
  return n && to === 5 ? [...out, held << (to - n)] : out;
};
const raw = address => Buffer.from(bits([...address].map(c => B32.indexOf(c)), 5, 8)).subarray(1, 33);
const contractId = key => {
  let crc = 0;
  const body = [2 << 3, ...key];
  for (const byte of body) for (let i = 0, x = byte << 8; i < 8; i++, x <<= 1) crc = ((crc << 1) ^ ((crc ^ x) & 0x8000 ? 0x1021 : 0)) & 0xffff;
  return bits([...body, crc & 255, crc >> 8], 8, 5).map(i => B32[i]).join('');
};
const int = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const address = a => Buffer.concat([int(18), int(1), raw(a)]);
const list = items => Buffer.concat([int(16), int(1), int(items.length), ...items]);

function decode(base64) {
  const b = Buffer.from(base64, 'base64');
  let at = 0;
  const u32 = () => b.readUInt32BE((at += 4) - 4);
  const u64 = () => b.readBigUInt64BE((at += 8) - 8);
  const bytes = (n = u32()) => { const s = b.subarray(at, at + n); at += Math.ceil(n / 4) * 4; return s; };
  const value = () => {
    const type = u32();
    switch (type) {
      case 0: return Boolean(u32());
      case 1: return null;
      case 3: return u32();
      case 5: case 6: return Number(BigInt.asIntN(64, u64()));
      case 9: case 10: return Number((BigInt.asIntN(64, u64()) << 64n) | u64()); // 53 bits are plenty for sums we round to dollars
      case 13: return bytes().toString('hex');
      case 14: case 15: return bytes().toString();
      case 16: return u32() ? Array.from({ length: u32() }, value) : [];
      case 17: return u32() ? Object.fromEntries(Array.from({ length: u32() }, () => [value(), value()])) : {};
      case 18: return u32() === 1 ? contractId(bytes(32)) : `account ${bytes(36).toString('hex')}`;
      default: throw new Error(`unknown value type ${type}`);
    }
  };
  return value();
}

async function rpc(method, params, tries = 4) {
  try {
    const res = await fetch(RPC, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(50_000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const { result, error } = await res.json();
    if (error) throw new Error(error.message);
    return result;
  } catch (e) {
    if (tries === 1) throw new Error(`${RPC} did not answer ${method}: ${e.cause?.code ?? e.message}`);
    await new Promise(ok => setTimeout(ok, 1500));
    return rpc(method, params, tries - 1);
  }
}

// A simulated call: nothing is signed or sent. Returns undefined only when the contract has no such function.
async function read(contract, fn, ...args) {
  const name = Buffer.alloc(4 + Math.ceil(fn.length / 4) * 4);
  name.writeUInt32BE(fn.length); name.write(fn, 4);
  const transaction = Buffer.concat([
    int(2), int(0), Buffer.alloc(32), int(100), int(0), int(1), int(0), int(0), // an empty account, fee, sequence, no limits, no memo
    int(1), int(0), int(24), int(0), int(1), raw(contract), name, int(args.length), ...args, int(0), int(0), int(0),
  ]).toString('base64');
  const { results, error } = await rpc('simulateTransaction', { transaction });
  if (error?.includes('Error(WasmVm, MissingValue)')) return undefined;
  if (error) throw new Error(`${contract}.${fn}: ${error.split('\n')[0]}`);
  return decode(results[0].xdr);
}

// --- finding the pools
async function candidates(measure, other) {
  const [m, o] = [measure, other].map(t => TOKENS[t][0]);
  const sorted = [m, o].sort((a, b) => Buffer.compare(raw(a), raw(b)));
  const side = sorted.indexOf(m);
  const found = [];
  for (const pool of Object.values(await read(AQUARIUS_ROUTER, 'get_pools', list(sorted.map(address))))) {
    const reserves = await read(pool, 'get_reserves');
    found.push({
      venue: 'Aquarius', kind: await read(pool, 'pool_type'), pool, share: await read(pool, 'share_id'), half: reserves[side] / 1e7, rest: reserves[1 - side] / 1e7,
      fee: await read(pool, 'get_fee_fraction') / 1e4, kept: 1 - await read(pool, 'get_protocol_fee_fraction') / 1e4,
    });
  }
  const pair = await read(SOROSWAP_FACTORY, 'get_pair', address(m), address(o));
  const reserves = await read(pair, 'get_reserves');
  found.push({
    venue: 'Soroswap', kind: 'constant_product', pool: pair, share: pair, half: reserves[side] / 1e7, rest: reserves[1 - side] / 1e7,
    fee: 0.003, kept: await read(SOROSWAP_FACTORY, 'fees_enabled') ? 5 / 6 : 1, // its own cut, when switched on, is one sixth
  });
  for (const { pool_address, pool_response: r, total_fee_bps } of await read(PHOENIX_FACTORY, 'query_all_pools_details')) {
    const [mine, rest] = [m, o].map(t => [r.asset_a, r.asset_b].find(x => x.address === t));
    if (mine && rest) found.push({ // Phoenix sends the whole swap fee to its own account, so share holders keep none
      venue: 'Phoenix', kind: 'constant_product', pool: pool_address, share: r.asset_lp_share.address, half: mine.amount / 1e7, rest: rest.amount / 1e7, fee: total_fee_bps / 1e4, kept: 0,
    });
  }
  for (const c of found) c.shareIsToken = await read(c.share, 'balance', address(AQUARIUS_ROUTER)) !== undefined;
  return found.map(c => ({ ...c, side, inside: m }));
}

// --- a week of activity in one pool, in units of the token it is measured in
function activity(events, { side, inside }, end) {
  let volume = 0, area = 0, first, last;
  for (const { topic, value, at } of events) {
    const [a, b] = topic;
    let held;
    if (a === 'trade') volume += value[b === inside ? 0 : 1];
    else if (a === 'update_reserves') held = value[side];
    else if (b === 'swap') volume += value[`amount_${side}_in`] + value[`amount_${side}_out`];
    else if (b === 'sync') held = value[`new_reserve_${side}`];
    if (held === undefined) continue;
    if (last) area += last.held * (at - last.at);
    first ??= at;
    last = { held, at };
  }
  return { volume: volume / 1e7, averageHalf: last && end > first ? (area + last.held * (end - last.at)) / (end - first) / 1e7 : undefined };
}

// Self-check: addresses survive the round trip, and the time-weighted average and volume are right on a made-up week.
{
  const usdc = TOKENS.USDC[0], side = 1;
  assert.equal(contractId(raw(usdc)), usdc);
  const aquarius = [[['update_reserves'], [9, 4e7], 0], [['trade', usdc], [2e7, 9], 50], [['trade', 'x'], [9, 3e7], 60], [['update_reserves'], [9, 1e7], 75]];
  assert.deepEqual(activity(aquarius.map(([topic, value, at]) => ({ topic, value, at })), { side, inside: usdc }, 100), { volume: 5, averageHalf: 3.25 });
  const soroswap = [[['SoroswapPair', 'sync'], { new_reserve_1: 6e7 }, 10], [['SoroswapPair', 'swap'], { amount_1_in: 0, amount_1_out: 2e7 }, 10]];
  assert.deepEqual(activity(soroswap.map(([topic, value, at]) => ({ topic, value, at })), { side, inside: usdc }, 20), { volume: 2, averageHalf: 6 });
}

for (const [ticker, [contract, name]] of Object.entries(TOKENS)) assert.equal(await read(contract, 'name'), name, `${ticker} is not the genuine token`);

const chosen = await Promise.all(PAIRS.map(async ([measure, other]) => {
  const all = await candidates(measure, other);
  console.table(all.map(({ venue, kind, pool, half, shareIsToken }) => ({ pair: `${other}/${measure}`, venue, kind, pool, [`${measure} inside`]: Math.round(half), shareIsToken })));
  // Stable pools assume both assets are worth the same, which none of these pairs are, so only ordinary pools count.
  const [best] = all.filter(c => c.shareIsToken && c.kind === 'constant_product').sort((a, b) => b.half - a.half);
  if (!best) throw new Error(`no pool with a token share for ${measure} and ${other}`);
  return { ...best, measure, other };
}));
const usd = { USDC: 1, XLM: chosen[0].half / chosen[0].rest }; // the lumen price is the one inside the lumen and USDC pool

const { latestLedger, oldestLedger, latestLedgerCloseTime, oldestLedgerCloseTime } = await rpc('getHealth');
const start = oldestLedger + 200; // the RPC drops old ledgers while we read
const days = (latestLedger - start) * (latestLedgerCloseTime - oldestLedgerCloseTime) / (latestLedger - oldestLedger) / 86_400;
if (days < 6.5) throw new Error(`this RPC keeps only ${days.toFixed(1)} days`);

async function events(from, to) {
  const out = [], filters = [{ type: 'contract', contractIds: chosen.map(c => c.pool) }];
  for (let page = { startLedger: from, endLedger: to, filters, pagination: { limit: 10_000 } }; ;) {
    const { events: got, cursor } = await rpc('getEvents', page);
    out.push(...got.filter(e => e.ledger < to));
    if (got.length < 10_000) return out;
    page = { filters, pagination: { cursor, limit: 10_000 } };
  }
}
const spans = [], week = [];
for (let l = start; l < latestLedger; l += 9_000) spans.push([l, Math.min(l + 9_000, latestLedger)]);
while (spans.length) week.push(...(await Promise.all(spans.splice(0, 3).map(s => events(...s)))).flat()); // three at a time, to be polite

const round = (n, places) => Number(n.toFixed(places));
const pools = chosen.map(c => {
  const mine = week.filter(e => e.contractId === c.pool).map(e => ({ topic: e.topic.slice(0, 2).map(decode), value: decode(e.value), at: Date.parse(e.ledgerClosedAt) / 1000 }));
  const { volume, averageHalf = c.half } = activity(mine, c, Number(latestLedgerCloseTime)); // no change all week means today's amount is the average
  const toHolders = volume * c.fee * c.kept;
  return {
    id: `${c.other}-${c.measure}`.toLowerCase(),
    assets: [c.other, c.measure],
    venue: c.venue,
    pool: c.pool,
    share: c.share,
    feePct: round(c.fee * 100, 2),
    feeToHoldersPct: round(c.fee * c.kept * 100, 3),
    moneyUsd: Math.round(2 * c.half * usd[c.measure]), // both halves of an ordinary pool are always worth the same
    averageMoneyUsd: Math.round(2 * averageHalf * usd[c.measure]),
    volumeUsd: Math.round(volume * usd[c.measure]),
    feesUsd: round(volume * c.fee * usd[c.measure], 2),
    feesToHoldersUsd: round(toHolders * usd[c.measure], 2),
    yearlyPct: round(toHolders / (2 * averageHalf) * 365 / days * 100, 2),
    source: `https://stellar.expert/explorer/public/contract/${c.pool}`,
  };
});
const data = {
  asOf: new Date(latestLedgerCloseTime * 1000).toISOString(),
  days: round(days, 2),
  prices: 'USDC counts as one dollar. The other prices are the ones inside these pools.',
  yearlyFormula: 'feesToHoldersUsd / averageMoneyUsd * 365 / days * 100. Swap fees only: no reward tokens, and no allowance for the two prices drifting apart.',
  pools,
};
await writeFile(new URL('./pools.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log(`${week.length} events over ${data.days} days, lumen at $${usd.XLM.toFixed(4)}`);
console.table(pools.map(({ id, venue, moneyUsd, averageMoneyUsd, volumeUsd, feesUsd, feesToHoldersUsd, yearlyPct }) => ({ id, venue, moneyUsd, averageMoneyUsd, volumeUsd, feesUsd, feesToHoldersUsd, yearlyPct })));
