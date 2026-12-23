// Sets up a play-money network the website can really mint on, and proves it works.
//   node play-network.mjs local      a private network on this computer (needs Docker), left running
//   node play-network.mjs testnet    Stellar's public test network
// Safe to run again: every address follows from the saved keys, so each step first looks whether it is already done.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Address, Asset, Keypair, Operation, StrKey, hash, xdr } from '@stellar/stellar-sdk';
import {
  LATER, ONE, addr, built, bytes, call, connect, file, i128, list, local, recipeArg, startNetwork, text, u32, u64,
} from './network.mjs';
import { recipe } from '../../public/basket.js'; // the page's own maths, so both agree on every unit

const networks = {
  local: { ...local, explorer: null, out: '../.local/network.json' },
  testnet: {
    passphrase: 'Test SDF Network ; September 2015', rpc: 'https://soroban-testnet.stellar.org', horizon: 'https://horizon-testnet.stellar.org',
    friendbot: 'https://friendbot.stellar.org', friendbotPause: 1000, explorer: 'https://stellar.expert/explorer/testnet', out: '../../public/data/network.json',
    router: 'CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD', // Soroswap's own
  },
};
const name = process.argv[2];
if (!Object.hasOwn(networks, name)) throw new Error('usage: node play-network.mjs <local|testnet>');
const net = networks[name];
if (name === 'local') await startNetwork();
const { server, submit, send, read, balance, fund, upload, deploy, keep } = connect(net, { fee: '10000' });

const DEPTH = 45_000; // XLM on that side of each pool, about 5,000 dollars
const raw = (n) => BigInt(Math.round(n * 1e7));
const whole = (n) => Number(n) / 1e7;
const at = (path) => new URL(path, import.meta.url);
const save = (path, data) => writeFileSync(at(path), `${JSON.stringify(data, null, 2)}\n`);

// ---- what is saved: secret keys, and the price each token started at ---------------------------------------------------

mkdirSync(at('../.local/'), { recursive: true });
const keyFile = `../.local/${name}-keys.json`;
const saved = existsSync(at(keyFile)) ? JSON.parse(readFileSync(at(keyFile))) : { secrets: {}, usd: {} };
const key = (role) => Keypair.fromSecret(saved.secrets[role] ??= Keypair.random().secret());

const listed = JSON.parse(readFileSync(at('../../public/data/assets.json'))).assets.filter((a) => a.status === 'live');
const assets = listed.filter((c) => c.kind === 'asset');
// Prices are kept from the first run. The recipe of a basket follows from them, so they must not move with the market.
for (const c of assets) saved.usd[c.id] ??= c.price.usd;
const [cairn, issuer] = [key('cairn'), key('issuer')];
const perToken = (role) => Object.fromEntries(assets.filter((c) => c.id !== 'xlm').map((c) => [c.id, key(`${role}-${c.id}`)]));
const [provider, helpers] = [perToken('pool'), perToken('helper')];
save(keyFile, saved);

const xlm = Asset.native().contractId(net.passphrase);
const tokens = { xlm: { address: xlm, usd: saved.usd.xlm } };

// ---- steps that look before they act -----------------------------------------------------------------------------------

const onLedger = async (ledgerKey) => (await server.getLedgerEntries(ledgerKey)).entries.length > 0;
const instance = (id) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
  contract: new Address(id).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent,
}));
const exists = (id) => onLedger(instance(id));
const account = async (k) => { if (!(await server.getAccount(k.publicKey()).catch(() => null))) await fund(k); };

async function ensureWasm(path) {
  const id = hash(file(path));
  if (!(await onLedger(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: id }))))) await upload(cairn, path, path);
  return id;
}

/** The salt covers the code and its arguments, so a new version of either gets a new address and an old one is reused. */
async function ensureContract(path, args) {
  const wasm = await ensureWasm(path);
  const salt = hash(Buffer.concat([wasm, ...args.map((a) => Buffer.from(a.toXDR()))]));
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: hash(Buffer.from(net.passphrase)),
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({
      address: new Address(cairn.publicKey()).toScAddress(), salt,
    })),
  }));
  const id = StrKey.encodeContract(hash(Buffer.from(preimage.toXDR())));
  if (!(await exists(id))) assert.equal(await deploy(cairn, wasm, args, path, salt), id);
  return id;
}

async function ensureRouter() {
  if (net.router && (await read(net.router, 'get_factory').catch(() => null))) return net.router;
  const pair = await ensureWasm('vendor/soroswap/pair.wasm');
  const factory = await ensureContract('vendor/soroswap/factory.wasm', []);
  const router = await ensureContract('vendor/soroswap/router.wasm', []);
  if (!(await read(router, 'get_factory').catch(() => null))) {
    // Only the first of these can fail on a rerun, when the last run stopped between the two.
    await send([cairn], call(factory, 'initialize', addr(cairn.publicKey()), bytes(pair))).catch(() => {});
    await send([cairn], call(router, 'initialize', addr(factory)));
  }
  return router;
}

/** The opening price of a token in XLM. */
const opening = (asset) => saved.usd[asset.id] / saved.usd.xlm;

async function ensureToken(asset) {
  const lp = provider[asset.id];
  const issued = new Asset(asset.ticker, issuer.publicKey());
  const token = issued.contractId(net.passphrase);
  await account(lp);
  if (!(await server.getTrustline(lp.publicKey(), issued).catch(() => null))) await send([lp], Operation.changeTrust({ asset: issued }), `trust ${asset.ticker}`);
  if (!(await exists(token))) await send([lp], Operation.createStellarAssetContract({ asset: issued }), `contract of ${asset.ticker}`);
  tokens[asset.id] = { address: token, usd: saved.usd[asset.id], code: asset.ticker, issuer: issuer.publicKey() };
}

/** What the pool of a token holds, how far its price is from the opening one, and its depth in XLM, which trades do not change. */
async function poolOf(asset, router) {
  const token = tokens[asset.id].address;
  const pair = await read(router, 'router_pair_for', addr(xlm), addr(token));
  if (!(await exists(pair))) return { pair, drift: 0, depth: 0 };
  const [x, t] = (await Promise.all([balance(xlm, pair), balance(token, pair)])).map(whole);
  return { pair, x, t, drift: t ? x / t / opening(asset) - 1 : 0, depth: Math.sqrt(x * t * opening(asset)) };
}

const spare = async (asset) => whole(await balance(xlm, provider[asset.id].publicKey())) - 100; // keep some for fees

/** Friendbot gives 10,000 XLM per account, so a helper account collects more and merges into the provider, again and again. */
async function collectXlm(asset, router) {
  const helper = helpers[asset.id];
  const missing = DEPTH - (await poolOf(asset, router)).depth;
  if (missing < DEPTH / 20) return;
  while (await spare(asset) < missing) {
    await account(helper); // still there if the last run stopped before the merge
    await send([helper], Operation.accountMerge({ destination: provider[asset.id].publicKey() }), `XLM for ${asset.ticker}`);
  }
}

/** Has the issuer top the provider up to `amount` of a play token. */
async function topUp(asset, amount) {
  const missing = raw(amount) - await balance(tokens[asset.id].address, provider[asset.id].publicKey());
  if (missing <= 0n) return;
  const decimal = `${missing / ONE}.${String(missing % ONE).padStart(7, '0')}`;
  await send([issuer], Operation.payment({
    asset: new Asset(asset.ticker, issuer.publicKey()), amount: decimal, destination: provider[asset.id].publicKey(),
  }), `issue ${asset.ticker}`);
}

/** Trades a pool back to its opening price: people mostly buy here, and there are no traders to correct it. */
async function putBack(asset, router) {
  const { x, t, drift } = await poolOf(asset, router);
  if (Math.abs(drift) <= 0.01) return;
  const [lp, token] = [provider[asset.id], tokens[asset.id].address];
  let amount;
  if (drift > 0) {
    amount = Math.sqrt((x * t) / opening(asset)) - t;
    await topUp(asset, amount);
  } else {
    const needed = Math.sqrt(x * t * opening(asset)) - x;
    amount = Math.min(needed, await spare(asset));
    if (amount < needed) console.log(`${asset.ticker}: only ${Math.round(amount)} of ${Math.round(needed)} XLM left, so its price stays off for now`);
  }
  if (raw(amount) <= 0n) return;
  await send([lp], call(router, 'swap_exact_tokens_for_tokens', i128(raw(amount)), i128(0n),
    list((drift > 0 ? [token, xlm] : [xlm, token]).map(addr)), addr(lp.publicKey()), u64(LATER)), `put ${asset.ticker} back`);
}

/** Opens the pool, or adds to it at its current price, until it is `DEPTH` deep. */
async function deepen(asset, router) {
  const { x, t, depth } = await poolOf(asset, router);
  const more = Math.min(DEPTH - depth, await spare(asset));
  if (more < DEPTH / 20) return;
  const price = depth ? x / t : opening(asset);
  await topUp(asset, (more / price) * (depth ? 1.001 : 1)); // the router takes what matches the XLM
  await send([provider[asset.id]], call(router, 'add_liquidity', addr(xlm), addr(tokens[asset.id].address), i128(raw(more)),
    i128(raw((more / price) * (depth ? 1.001 : 1))), i128(0n), i128(0n), addr(provider[asset.id].publicKey()), u64(LATER)), `pool for ${asset.ticker}`);
}

/** Tries again, because a stranger's trade or pool in the same moment can make ours fail. */
async function insist(step) {
  for (let left = 4; ; left--) {
    try { return await step(); } catch (e) { if (!left) throw e; }
  }
}

// ---- set up ------------------------------------------------------------------------------------------------------------

console.log(`setting up ${name}`);
await Promise.all([account(cairn), account(issuer)]);
if (!(await exists(xlm))) await send([issuer], Operation.createStellarAssetContract({ asset: Asset.native() }));
await send([issuer], Operation.setOptions({ setFlags: 2 | 8 })); // the issuer can freeze and take back, like many real ones

const router = await ensureRouter();
const basketWasm = await ensureWasm(built('basket'));
const book = await ensureContract(built('book'), [bytes(basketWasm)]);
const oneTap = await ensureContract(built('one_tap'), [addr(book), addr(router)]);

const pairs = {};
const issued = assets.filter((c) => c.id !== 'xlm');
await Promise.all(issued.map(ensureToken));
await Promise.all(issued.map((asset) => collectXlm(asset, router)));
const prices = {};
for (const asset of issued) { // one at a time, because Soroswap numbers its pools and two opened in the same moment collide
  const before = await poolOf(asset, router);
  await insist(() => putBack(asset, router)); // first, while it is shallow and cheap to move
  await insist(() => deepen(asset, router));
  const after = await poolOf(asset, router);
  const percent = (drift) => `${(100 * drift).toFixed(2)}%`;
  prices[asset.id] = { 'off by, before': percent(before.drift), 'off by, now': percent(after.drift), 'depth before': Math.round(before.depth), 'depth now': Math.round(after.depth) };
  pairs[asset.id] = after.pair;
}
console.table(prices);
for (const asset of listed.filter((c) => c.kind === 'pool')) {
  const other = asset.id.startsWith('pool-xlm-') && asset.id.slice('pool-xlm-'.length);
  if (!pairs[other]) { console.log(`skipped ${asset.id}: this network only has pools against XLM`); continue; }
  // Worth of one whole pool share at the opening prices: both sides together, over the shares made (the square root of the product).
  // Depth cancels out, but not in the last digits. Recipes depend on those, so this stays at the 9,000 XLM the first pools had.
  const [x, t] = [9e10, Math.round((9_000 / opening({ id: other })) * 1e7)];
  const usd = (2 * x * saved.usd.xlm) / Math.sqrt(x * t);
  tokens[asset.id] = { address: pairs[other], usd: Number(usd.toPrecision(12)), pair: ['xlm', other] };
}
const order = listed.filter((c) => tokens[c.id]).map((c) => [c.id, tokens[c.id]]);
save(net.out, {
  name, passphrase: net.passphrase, rpc: net.rpc, horizon: net.horizon, friendbot: net.friendbot, explorer: net.explorer,
  book, oneTap, router, tokens: Object.fromEntries(order),
});
console.table({ book, oneTap, router, issuer: issuer.publicKey(), ...Object.fromEntries(order.map(([id, t]) => [id, t.address])) });

// ---- the ready-made cards, in the order of the website, so that they get the first numbers -------------------------------

const team = cairn.publicKey();
if (await read(book, 'name_of', addr(team)) !== 'Cairn') await send([cairn], call(book, 'sign_as', addr(team), text('Cairn')));
const published = []; // what this account published before
for (let last = await read(book, 'count'); last > 0;) {
  const rows = await read(book, 'page', u32(last), u32(20));
  published.push(...rows.filter((row) => row.maker === team));
  last = rows.at(-1).number - 1;
}
const ready = {};
for (const { id, name: title, look = 0, mix } of JSON.parse(readFileSync(at('../../public/data/baskets.json')))) {
  const missing = Object.keys(mix).filter((asset) => !tokens[asset]);
  if (missing.length) { console.log(`skipped ${title}: this network has no ${missing.join(', ')}`); continue; }
  const parts = recipe(mix, tokens);
  let row = published.find((r) => r.name === title);
  if (!row) {
    const number = await insist(() => send([cairn], call(book, 'publish', addr(team), text(title), u32(look), recipeArg(parts)), `publish ${title}`));
    row = await read(book, 'card', u32(number));
  }
  if (!parts.every((c, k) => row.components[k]?.token === c.token && row.components[k].units === c.units)) console.log(`${title} has another mix here than on the page`);
  ready[id] = { number: row.number, address: row.basket, parts };
}
console.table(Object.fromEntries(Object.entries(ready).map(([id, { number, address }]) => [id, { number, address }])));

// ---- prove it, as a stranger would use it ------------------------------------------------------------------------------

const user = Keypair.random();
const who = user.publicKey();
await fund(user);
const did = async (what, signers, ops) => {
  const { hash: id, result } = await submit(signers, ops, what);
  console.log(`${what}: ${net.explorer ? `${net.explorer}/tx/` : ''}${id}`);
  return result;
};
const dollars = (n) => raw(n / tokens.xlm.usd); // in XLM
const paths = (parts, buying) => list(parts.map((c) => list(
  (c.id === 'xlm' || tokens[c.id].pair ? [] : buying ? [xlm, c.token] : [c.token, xlm]).map(addr))));
const buy = ({ address, parts }, max) => call(oneTap, 'buy', addr(who), addr(address), i128(ONE), addr(xlm), i128(max), paths(parts, true), u64(LATER));
const holds = async ({ number, address }, shares) => {
  assert.equal(await read(book, 'is_basket', addr(address)), true);
  const row = await read(book, 'card', u32(number));
  assert.equal(row.basket, address);
  if (shares) assert.ok(row.supply >= shares && row.holders > 0);
  assert.equal(await balance(address, who), shares);
  (await read(address, 'backing')).forEach((b) => assert.ok(b.held >= b.required));
};

const count = await read(book, 'count');
const [seven, home] = [ready['seven-stones'], ready['home-ground']];
await did('buy Seven Stones with XLM', [user], buy(seven, dollars(105)));
await holds(seven, ONE);

// Home Ground holds a pool share: join the pool, bring the share, buy the rest in one tap.
const trust = (id) => Operation.changeTrust({ asset: new Asset(tokens[id].code, tokens[id].issuer) });
await did('trust USDC and AQUA', [user], [trust('usdc'), trust('aqua')]);
const [xlmIn, usdcIn] = [dollars(16), raw(16 / tokens.usdc.usd)]; // it needs 30 dollars of the pool, and a little to spare
await did('get USDC for the pool', [user], call(router, 'swap_tokens_for_exact_tokens', i128(usdcIn), i128(dollars(17)), list([xlm, tokens.usdc.address].map(addr)), addr(who), u64(LATER)));
await did('join the XLM/USDC pool', [user], call(router, 'add_liquidity', addr(xlm), addr(tokens.usdc.address), i128(xlmIn), i128(usdcIn), i128(0n), i128(0n), addr(who), u64(LATER)));
await did('buy Home Ground', [user], buy(home, dollars(75)));
await holds(home, ONE);
const paid = await did('redeem it for its assets', [user], call(home.address, 'redeem', addr(who), addr(who), i128(ONE), list([])));
assert.deepEqual(paid, home.parts.map((c) => c.units));
await holds(home, 0n);

const back = await did('sell Seven Stones for XLM', [user], call(oneTap, 'sell', addr(who), addr(seven.address), i128(ONE), addr(xlm), i128(dollars(95)), paths(seven.parts, false), u64(LATER)));
await holds(seven, 0n);
for (const t of [...seven.parts, ...home.parts].map((c) => c.token)) assert.equal(await balance(t, oneTap), 0n);
assert.equal(await read(book, 'count'), count); // buying makes nothing new

// The main network pays for the first 120 days of storage, the test network only for a week. After that the next visitor would pay.
const cards = Object.values(ready).map(({ address }) => address);
await Promise.all(cards.map((card) => read(card, 'backing')));
await keep(cairn, 120);
const { entries, latestLedger } = await server.getLedgerEntries(...[book, oneTap, ...order.map(([, token]) => token.address), ...cards].map(instance));
for (const { liveUntilLedgerSeq } of entries) assert.ok(liveUntilLedgerSeq - latestLedger > 119 * 17_280);
console.log(`sold for ${whole(back).toFixed(2)} XLM. Everything checks out. Wrote ${net.out.replace('../', 'contracts/').replace('contracts/../', '')}`);
