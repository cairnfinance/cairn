// Proves the whole thing on a private Stellar network on this computer, and prints what each step costs.
//   node local.mjs          start the network if needed, run everything, remove the network
//   node local.mjs --keep   the same, but leave the network running for the website
// Needs Docker, and `stellar contract build` run first. PORT (default 8123) picks the port.
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Address, Asset, Keypair, Operation, xdr } from '@stellar/stellar-sdk';
import {
  LATER, ONE, addr, built, bytes, call, connect, howToRemove, i128, isRunning, list, local, recipeArg, removeNetwork, sortRecipe, startNetwork, text, u32, u64,
} from './network.mjs';

const costs = [];
let written; // the entries the last measured transaction could change
const { send, read, balance, fund, upload, deploy } = connect(local, {
  onSent: (label, tx, done) => {
    const r = tx.toEnvelope().v1.tx.ext.sorobanData.resources;
    written = r.footprint.readWrite;
    const meta = done.resultMetaXdr[done.resultMetaXdr.type].sorobanMeta;
    costs.push({
      label,
      xlm: Number(done.resultXdr.feeCharged) / 1e7, // rent included
      rent: Number(meta.ext.v1.rentFeeCharged) / 1e7,
      instructions: r.instructions, reads: r.footprint.readOnly.length, writes: r.footprint.readWrite.length,
      writeBytes: r.writeBytes, txBytes: tx.toEnvelope().toXDR().length,
    });
  },
});
const refused = (promise) => promise.then(() => assert.fail('this should have been refused'), (e) => e);

// ---- the run ---------------------------------------------------------------------------------------------------------

async function main() {
  const [cairn, swap, issuer, lp, user] = Array.from({ length: 5 }, () => Keypair.random());
  const who = user.publicKey();
  await fund(cairn, swap, issuer, lp, user);

  // Test assets with real asset rules: the issuer can freeze and claw back.
  const issued = ['USDC', 'BTC', 'ETH', 'EURC', 'GOLD'].map((code) => new Asset(code, issuer.publicKey()));
  const token = Object.fromEntries([...issued, Asset.native()].map((a) => [a.isNative() ? 'XLM' : a.code, a.contractId(local.passphrase)]));
  const assets = send([issuer, lp, user], [
    Operation.setOptions({ setFlags: 2 | 8 }),
    ...issued.flatMap((asset) => [
      Operation.changeTrust({ asset, source: lp.publicKey() }),
      Operation.payment({ asset, amount: '1000000', destination: lp.publicKey() }),
    ]),
    Operation.changeTrust({ asset: issued[0], source: who }),
    Operation.payment({ asset: issued[0], amount: '1000', destination: who }),
  ]).then(async () => {
    const sac = (asset, by) => send([by], Operation.createStellarAssetContract({ asset }));
    await Promise.all([
      (async () => { for (const a of issued.slice(0, 3)) await sac(a, issuer); })(),
      (async () => { for (const a of issued.slice(3)) await sac(a, lp); })(),
      sac(Asset.native(), user).catch(() => {}), // already there on a second run
    ]);
  });

  const soroswap = (async () => {
    const pair = await upload(swap, 'vendor/soroswap/pair.wasm');
    const factory = await deploy(swap, await upload(swap, 'vendor/soroswap/factory.wasm'), []);
    const router = await deploy(swap, await upload(swap, 'vendor/soroswap/router.wasm'), []);
    await send([swap], call(factory, 'initialize', addr(swap.publicKey()), bytes(pair)));
    await send([swap], call(router, 'initialize', addr(factory)));
    return router;
  })();

  const bookReady = (async () => {
    const basket = await upload(cairn, built('basket'), 'upload basket');
    const book = await upload(cairn, built('book'), 'upload book');
    return deploy(cairn, book, [bytes(basket)], 'deploy book');
  })();

  const [, router, book] = await Promise.all([assets, soroswap, bookReady]);
  const usdc = token.USDC;
  const [oneTap] = await Promise.all([
    upload(cairn, built('one_tap'), 'upload one-tap').then((w) => deploy(cairn, w, [addr(book), addr(router)], 'deploy one-tap')).then(async (id) => {
      await upload(cairn, built('one_tap_aquarius'), 'upload one-tap-aquarius'); // only for its cost, Aquarius is not on this network
      return id;
    }),
    (async () => {
      for (const code of ['XLM', 'BTC', 'ETH', 'EURC', 'GOLD']) { // each pool holds 9,000 USDC and 9,000 of the asset
        await send([lp], call(router, 'add_liquidity', addr(usdc), addr(token[code]), i128(9000n * ONE), i128(9000n * ONE),
          i128(0n), i128(0n), addr(lp.publicKey()), u64(LATER)));
      }
    })(),
  ]);
  console.log('deployed');

  const recipe = sortRecipe(['XLM', 'BTC', 'ETH', 'EURC', 'GOLD'].map((code, i) => ({ code, token: token[code], units: BigInt(i + 1) * ONE / 10n })));
  const shares = 10n * ONE;
  const paths = (buying) => list(recipe.map((c) => list((buying ? [usdc, c.token] : [c.token, usdc]).map(addr))));
  // Somebody publishes it. The user only ever sees the basket's address.
  const maker = addr(cairn.publicKey());
  assert.equal(await send([cairn], call(book, 'publish', maker, text('Test'), u32(0), recipeArg(recipe)), 'publish a card of 5 assets'), 1);
  const basket = await read(book, 'basket_of', u32(1), u32(1));
  const buy = (n, max) => call(oneTap, 'buy', addr(who), addr(basket), i128(n), addr(usdc), i128(max), paths(true), u64(LATER));
  const sell = (n, min) => call(oneTap, 'sell', addr(who), addr(basket), i128(n), addr(usdc), i128(min), paths(false), u64(LATER));

  /** The basket holds what its shares need, and one-tap holds nothing. */
  const check = async (supply) => {
    const [backing, total, ...left] = await Promise.all([
      read(basket, 'backing'), read(basket, 'total_supply'), ...[usdc, basket, ...recipe.map((c) => c.token)].map((t) => balance(t, oneTap)),
    ]);
    assert.equal(total, supply);
    backing.forEach((b, i) => {
      assert.equal(b.token, recipe[i].token);
      assert.equal(b.required, recipe[i].units * supply / ONE);
      assert.equal(b.held, b.required);
    });
    assert.ok(left.every((n) => n === 0n), 'one-tap kept something');
  };

  // Buy: one signature, and the user has no trustline for four of the five assets.
  await refused(send([user], buy(shares, 14n * ONE)));
  const cash = await balance(usdc, who);
  const spent = await send([user], buy(shares, 20n * ONE), 'buy: the very first, opens every balance');
  assert.equal(await balance(usdc, who), cash - spent);
  assert.equal(await balance(basket, who), shares);
  assert.equal(await read(book, 'is_basket', addr(basket)), true);
  await check(shares);
  await send([user], buy(shares, 20n * ONE), 'buy: a basket others hold');
  assert.ok(!written.some((k) => k.contractData && Address.fromScAddress(k.contractData.contract).toString() === book), 'a buyer wrote to the book');
  await check(2n * shares);

  // A new mix is a new basket. The old one keeps everything.
  const next = await send([cairn], call(book, 'change', u32(1), u32(2), recipeArg(recipe.map((c) => ({ ...c, units: c.units * 2n })))), 'change its mix');
  await check(2n * shares);
  assert.deepEqual([await read(next, 'symbol'), await read(book, 'basket_of', u32(1), u32(2))], ['CAIRN1.2', next]);
  await send([user], call(oneTap, 'buy', addr(who), addr(next), i128(ONE), addr(usdc), i128(4n * ONE), paths(true), u64(LATER)), 'buy: the first of a basket');
  const row = await read(book, 'card', u32(1));
  assert.deepEqual([row.mix, row.basket, row.supply, row.holders], [2, next, ONE, 1]);

  // Redeem in kind. This does need trustlines.
  await send([user], issued.slice(1).map((asset) => Operation.changeTrust({ asset })));
  const redeem = (n, skip) => call(basket, 'redeem', addr(who), addr(who), i128(n), list(skip.map(addr)));
  const paid = await send([user], redeem(5n * ONE, []), 'redeem for the 5 assets');
  assert.deepEqual(paid, recipe.map((c) => c.units * 5n));
  for (const c of recipe.filter((c) => c.code !== 'XLM')) assert.equal(await balance(c.token, who), c.units * 5n);
  await check(15n * ONE);

  // Freeze one asset inside the basket, leave with the rest, collect it once it is thawed.
  const frozen = recipe.find((c) => c.code === 'GOLD');
  const freeze = (on) => send([issuer], call(frozen.token, 'set_authorized', addr(basket), xdr.ScVal.scvBool(!on)));
  await freeze(true);
  await refused(send([user], redeem(5n * ONE, [])));
  await send([user], redeem(5n * ONE, [frozen.token]), 'redeem and skip a frozen asset');
  assert.equal((await read(basket, 'claims', addr(who)))[0].amount, frozen.units * 5n);
  await freeze(false);
  assert.equal(await send([user], call(basket, 'collect', addr(who), addr(frozen.token), i128(5n * ONE), i128(frozen.units * 5n)), 'collect the skipped asset'), frozen.units * 5n);
  await check(10n * ONE);

  // Sell the rest back to USDC with one signature.
  const before = await balance(usdc, who);
  await refused(send([user], sell(shares, 15n * ONE)));
  const received = await send([user], sell(shares, 14n * ONE), 'sell a 5-asset basket');
  assert.equal(await balance(usdc, who), before + received);
  await check(0n);

  console.log(`every balance matches. Bought for ${Number(spent) / 1e7} USDC, sold for ${Number(received) / 1e7} USDC.\n`);
  console.table(Object.fromEntries(costs.map(({ label, ...rest }) => [label, rest])));
  const out = { ...local, book, oneTap, router, tokens: token };
  mkdirSync(new URL('../.local/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../.local/deployments.json', import.meta.url), JSON.stringify({ local: out, costs }, null, 2));
}

const already = isRunning();
try {
  console.time('network ready');
  await startNetwork();
  console.timeEnd('network ready');
  console.time('run');
  await main();
  console.timeEnd('run');
} finally {
  if (process.argv.includes('--keep')) console.log(`network left running at ${local.horizon}. Remove it with: ${howToRemove}`);
  else if (!already) removeNetwork();
}
