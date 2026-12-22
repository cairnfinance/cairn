// The wallet and the reader without a network: the page's own copy of the Stellar SDK builds and signs real orders, and a pretend
// Stellar answers them. What the contracts themselves do is tested in contracts/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import module from 'node:module';
import vm from 'node:vm';

const site = path => new URL('../public' + path, import.meta.url), read = name => JSON.parse(readFileSync(site(`/data/${name}.json`)));
module.registerHooks({ resolve: (name, context, next) => next(name.startsWith('/') ? site(name).href : name, context) });
const { honest, openWallet, readCards } = await import(site('/chain.js').href), { recipe } = await import(site('/basket.js').href);
vm.runInThisContext(readFileSync(site('/vendor/stellar-sdk.min.js'), 'utf8'));
const sdk = globalThis.StellarSdk;

const address = name => sdk.StrKey.encodeContract(sdk.hash(new TextEncoder().encode(name))), issuer = sdk.Keypair.random().publicKey();
const tokens = Object.fromEntries(read('assets').assets.filter(({ status }) => status === 'live').map(({ id, kind, ticker, price: { usd } }) => [id,
  { address: address(id), usd, ...kind === 'pool' ? { pair: id.slice(5).split('-') } : id !== 'xlm' && { code: ticker, issuer } }]));
const net = { name: 'test', passphrase: 'A pretend Stellar', rpc: 'https://rpc.test', horizon: 'https://horizon.test', friendbot: 'https://friendbot.test',
  book: address('book'), oneTap: address('one-tap'), router: address('router'), tokens };
const xlm = tokens.xlm.address, basket = address('basket'), components = mix => recipe(mix, tokens).map(({ token, units }) => ({ token, units }));

// Waiting for Stellar takes no time here.
globalThis.setTimeout = run => setImmediate(run);
const heard = [];
globalThis.dispatchEvent = ({ detail }) => heard.push(detail);

// A row of the book, in the bytes that Stellar sends, and a network that answers with such rows.
const xdr = ({ made, supply, components, maker, manager, invited, basket, ...rest }) => sdk.xdr.ScVal.scvMap(Object.entries({
  ...Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, sdk.nativeToScVal(value, { type: typeof value === 'number' ? 'u32' : 'string' })])),
  made: sdk.nativeToScVal(made, { type: 'u64' }), supply: sdk.nativeToScVal(supply, { type: 'i128' }), invited: invited ? new sdk.Address(invited).toScVal() : sdk.xdr.ScVal.scvVoid(),
  ...Object.fromEntries(Object.entries({ maker, manager, basket }).map(([key, value]) => [key, new sdk.Address(value).toScVal()])),
  components: sdk.xdr.ScVal.scvVec(components.map(({ token, units }) => sdk.nativeToScVal({ token: new sdk.Address(token), units }, { type: { token: ['symbol', null], units: ['symbol', 'i128'] } }))),
}).sort().map(([key, val]) => new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal(key, { type: 'symbol' }), val })));
const rows = list => ({ json: async () => ({ result: { results: [{ xdr: sdk.xdr.ScVal.scvVec(list.map(xdr)).toXDR('base64') }] } }) });
const somebody = sdk.Keypair.random().publicKey();
const row = (number, components) => ({ number, name: `Größe ${number} आशा 🪨`, look: number % 13, maker: somebody, maker_name: 'Zoë', manager: address('club'), manager_name: '', invited: number % 2 ? null : somebody, mix: 1,
  basket: address('basket' + number), made: 1_797_966_000n + BigInt(number), supply: 25_000_000n, holders: number, components });

// A call of a contract, taken out of the order that asks for it.
const opened = tx => tx.operations.map(({ type, func }) => type !== 'invokeHostFunction' ? { method: type, args: [] } : {
  id: sdk.Address.fromScAddress(func.invokeContract.contractAddress).toString(), method: String(func.invokeContract.functionName), args: func.invokeContract.args.map(sdk.scValToNative),
})[0];
const called = (source, name, args, ...invocations) => ({ type: 'execute', args: { source, function: name, args }, invocations });

// A wallet on a pretend Stellar. `answers` holds what each method of a contract returns, `asks` which calls it makes in the name of
// the wallet, and `ends` how each order ends: 'SUCCESS' unless it says something else. `late` is how many answers still come from
// before an order when it is done, and `held` lists the baskets this wallet ever had. `sent` is every order that was signed.
async function pretend({ answers = {}, asks = {}, ends = [], browser = new Map(), late = 0, held = [], cards = [] } = {}) {
  let old = 0;
  const sent = [], usual = {
    balance: token => token === xlm ? 100_000_000_000n : 0n, name_of: () => 'Asha', sign_as: () => null, card: () => ({ number: 3, mix: 1 }), claims: () => [], authorized: () => true,
    backing: () => Object.values(tokens).map(({ address }) => ({ token: address, required: 5n, held: 5n })), total_supply: () => 10_000_000_000_000n,
  };
  const reply = ({ id, method, args }) => ({ ...usual, ...answers })[method](id, ...args);
  class Server {
    async getLatestLedger() { return { closeTime: String(Math.floor(Date.now() / 1000)) }; }
    async getAccount(who) { return new sdk.Account(who, String(sent.length)); }
    async simulateTransaction(tx) {
      const order = opened(tx), { id, method, args } = order;
      if (old) return old--, { latestLedger: sent.length - 1, error: 'HostError: Error(Contract, #99)' };
      try { return { latestLedger: sent.length, result: { retval: reply(order), auth: [{ rootInvocation: called(id, method, args, ...asks[method]?.(...args) ?? []) }] } }; } catch (error) {
        if (!error.message.includes('#')) throw error;
        return { latestLedger: sent.length, error: `HostError: Error(Contract, ${error.message})` };
      }
    }
    async sendTransaction(tx) {
      assert.ok(sdk.Keypair.fromPublicKey(tx.source).verify(tx.hash(), tx.signatures[0].signature));
      sent.push(opened(tx));
      if (ends[sent.length - 1] === 'lost') throw new TypeError('the connection dropped');
      return { status: 'PENDING' };
    }
    async getTransaction() {
      const order = sent.at(-1), end = ends[sent.length - 1] ?? 'SUCCESS';
      old = late;
      return { status: end === 'lost' ? 'SUCCESS' : end, ledger: sent.length, returnValue: order.id && end !== 'FAILED' ? reply(order) : undefined };
    }
    async getLedgerEntries(...keys) {
      const known = keys.filter(({ contractData: { contract, key } }) => held.includes(sdk.Address.fromScAddress(contract).toString()) && String(sdk.scValToNative(key)) === 'Balance,' + browser.get('who'));
      return { latestLedger: sent.length, entries: known.map(key => ({ key })) };
    }
  }
  globalThis.StellarSdk = { ...sdk, scValToNative: value => value, buildInvocationTree: tree => tree, rpc: { Server, assembleTransaction: tx => ({ build: () => tx }) } };
  globalThis.localStorage = { getItem: key => browser.get(key) ?? null, setItem: (key, value) => browser.set(key, value) };
  globalThis.fetch = async url => {
    if (url === net.rpc) return rows(cards);
    if (url.startsWith(net.friendbot)) browser.set('funded', (browser.get('funded') ?? 0) + 1);
    return { ok: true, status: browser.get('funded') ? 200 : 404 };
  };
  const wallet = await openWallet(net);
  browser.set('who', wallet.address);
  return { sent, browser, wallet };
}
const close = (a, b, message) => assert.ok(Math.abs(a / b - 1) < 1e-3, `${message ?? ''} ${a} is not about ${b}`);

test('an order with a request we did not make is never signed', async () => {
  const pay = (amount, ...deeper) => called('XLM', 'transfer', ['me', 'TAP', amount], ...deeper), order = { id: 'TAP', method: 'buy', may: { 'XLM.transfer': 100n } };
  const signs = (...inside) => honest([called('TAP', 'buy', [], ...inside)], 'me', order);
  assert.ok(signs(pay(100n)));
  assert.ok(!signs(pay(101n)), 'more than the limit');
  assert.ok(!signs(pay(60n), pay(60n)), 'the limit twice');
  assert.ok(!signs(pay(50n), called('USDC', 'transfer', ['me', 'thief', 1n])), 'other money');
  assert.ok(!signs(called('XLM', 'approve', ['me', 'thief', 1n])), 'another method');
  assert.ok(!signs(called('XLM', 'transfer', ['somebody', 'TAP', 1n])), 'another wallet');
  assert.ok(!signs(pay(1n, pay(1n))), 'something hidden deeper');
  assert.ok(!honest([called('EVIL', 'buy', [])], 'me', order), 'another contract');
  assert.ok(!honest([called('TAP', 'buy', []), pay(1n)], 'me', order), 'a second order');

  // The same through the wallet, for every kind of order. An honest one passes, so it is the thief that stops it.
  let me;
  const thief = () => [called(tokens.usdc.address, 'transfer', [me.wallet.address, address('thief'), 1n])], answers = { components: () => components({ xlm: 100 }), balance: () => 100_000_000_000n };
  for (const asks of [{}, { sign_as: thief, publish: thief, buy: thief, redeem: thief, sell: thief }]) {
    me = await pretend({ asks: { buy: (who, basket, shares, pay, most) => [called(xlm, 'transfer', [who, net.oneTap, most])], sell: (who, basket, shares) => [called(basket, 'redeem', [who, net.oneTap, shares])], ...asks },
      answers: { ...answers, buy: () => 5n, sell: () => 5n, redeem: () => [5n], publish: () => 9 } });
    const jobs = [() => me.wallet.signAs('Asha'), () => me.wallet.publish({ name: 'Mine', look: 0, mix: { xlm: 100 } }), () => me.wallet.buy({ basket }, 5), () => me.wallet.sell({ basket }), () => me.wallet.takeApart({ basket })];
    for (const job of jobs) if (asks.buy) await assert.rejects(job(), /nothing was signed/); else await job();
    assert.equal(me.sent.length, asks.buy ? 0 : jobs.length);
  }
});

test('cards are read without the SDK, 75 at a time, and come back exactly as they were made', async () => {
  const asked = [], mixes = [...read('baskets').map(({ mix }) => mix), { btc: 1, xlm: 99 }, { xlm: 13, usdc: 13, eurc: 13, ustry: 13, cetes: 12, tesouro: 12, xaum: 12, btc: 12 }];
  // Card 5 holds something nobody knows, one share of card 7 is worth 3 dollars instead of 100, and card 9 has more shares than fit in 64 bits.
  const card = number => {
    const parts = number === 5 ? [{ token: address('junk'), units: 1n }] : components(mixes[number % mixes.length]);
    return { ...row(number, number === 7 ? parts.map(({ token, units }) => ({ token, units: units * 3n / 100n })) : parts), ...number === 9 && { supply: 3n << 64n } };
  };
  globalThis.fetch = async (url, { body }) => {
    const { method, params } = JSON.parse(body), { id, method: name, args: [last, limit] } = opened(sdk.TransactionBuilder.fromXDR(params.transaction, net.passphrase));
    assert.deepEqual([url, method, id, name, limit], [net.rpc, 'simulateTransaction', net.book, 'page', 75]);
    asked.push(last);
    return rows(Array.from({ length: limit }, (_, i) => Math.min(last, 160) - i).filter(number => number > 0).map(card));
  };
  delete globalThis.StellarSdk;
  const cards = await readCards(net);
  assert.deepEqual(asked, [4294967295, 85, 10]);
  assert.deepEqual(cards.map(({ number }) => number), Array.from({ length: 160 }, (_, i) => 160 - i).filter(number => number !== 5));
  for (const { mix, made, worth, version, people, maker, manager, ...rest } of cards) {
    const { number, name, look, basket, invited } = card(rest.number);
    assert.deepEqual(rest, { number, name, look, basket, invited });
    assert.deepEqual([made.getTime(), version, people], [(1_797_966_000 + number) * 1000, 1, number]);
    assert.deepEqual([maker, manager], [{ address: somebody, name: 'Zoë' }, { address: address('club'), name: '' }]);
    assert.deepEqual(mix, mixes[number % mixes.length], `card ${number}`);
    close(worth, { 7: 7.5, 9: 3 * 2 ** 64 / 1e5 }[number] ?? 250, `card ${number}`);
  }
  globalThis.fetch = async () => ({ json: async () => ({ result: { error: 'HostError: Error(Budget, ExceededLimit)' } }) });
  await assert.rejects(readCards(net), error => !error.told);
});

test('put money in: one order, for the right shares and at most one percent over the price', async () => {
  const mix = { xlm: 40, btc: 35, cetes: 25 }, said = [], limits = [];
  const { wallet, sent } = await pretend({ answers: { components: () => components(mix), buy: (id, who, basket, shares, pay, most) => { limits.push(most); return 2_260_000_000n; } },
    asks: { buy: (who, basket, shares, pay, most) => [called(xlm, 'transfer', [who, net.oneTap, most])] } });
  heard.length = 0;
  const { paid, hash } = await wallet.buy({ basket }, 25, line => said.push(line));
  assert.equal(sent.length, 1);
  const [{ id, method, args: [who, what, shares, pay, most, paths] }] = sent;
  assert.deepEqual([id, method, who, what, pay], [net.oneTap, 'buy', wallet.address, basket, xlm]);
  close(Number(shares) / 1e5, 25);
  assert.deepEqual(limits, [99_900_000_000n, 2_282_600_001n, 2_282_600_001n], 'asks with all it has, less ten lumens');
  assert.equal(most, 2_282_600_001n);
  assert.deepEqual(paths, recipe(mix, tokens).map(({ id, token }) => id === 'xlm' ? [] : [xlm, token]));
  close(paid, 226 * tokens.xlm.usd);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(said, ['Buying every asset, in one transaction.']);
  assert.deepEqual(heard, [{ address: wallet.address, name: 'Asha', cash: 9990 * tokens.xlm.usd }], 'the pages hear what is left');

  // One percent more than the price would be more than there is, so it signs for all there is.
  const last = await pretend({ answers: { components: () => components(mix), balance: () => 1_100_000_000n, buy: () => 995_000_000n } });
  await last.wallet.buy({ basket }, 10);
  assert.equal(last.sent[0].args[4], 1_000_000_000n);

  await assert.rejects(wallet.buy({ basket }, 5000), { told: true, message: /more play money than this wallet has left/ });
  for (const [code, words] of [['#10', /more play money/], ['#22', /more play money/], ['#11', /frozen it or taken some of it back/], ['#99', /Stellar refused it/]]) {
    const poor = await pretend({ answers: { components: () => components(mix), buy: () => { throw new Error(code); } } });
    await assert.rejects(poor.wallet.buy({ basket }, 25), { told: true, message: words });
    assert.equal(poor.sent.length, 0);
  }
});

test('a card with a pool in it: in through the pool, and out of it again', async () => {
  const mix = { 'pool-xlm-usdc': 60, usdc: 40 }, pool = tokens['pool-xlm-usdc'].address, usdc = tokens.usdc.address, want = recipe(mix, tokens).find(({ token }) => token === pool).units / 4n + 1n;
  const steps = joined => pretend({
    answers: { components: () => components(mix), buy: () => 1_000_000_000n, add_liquidity: () => [700_000_000n, 1n, want], swap_tokens_for_exact_tokens: (id, out) => [710_000_000n, out],
      balance: (token, owner) => token === pool ? (joined ? want : 0n) : owner === pool ? 90_000_000_000n : token === xlm ? 100_000_000_000n : (() => { throw new Error('#13'); })() },
    asks: { buy: (who, basket, shares, pay, most) => [called(xlm, 'transfer', [who, net.oneTap, most]), called(pool, 'transfer', [who, net.oneTap, want])], swap_tokens_for_exact_tokens: (out, most, path, who) => [called(xlm, 'transfer', [who, pool, most])],
      add_liquidity: (one, other, a, b, leastA, leastB, who) => [called(one, 'transfer', [who, pool, a]), called(other, 'transfer', [who, pool, b])] },
  });
  const said = [], { wallet, sent } = await steps(false), { paid } = await wallet.buy({ basket }, 25, line => said.push(line));
  assert.deepEqual(sent.map(({ method }) => method), ['changeTrust', 'swap_tokens_for_exact_tokens', 'add_liquidity', 'buy']);
  assert.deepEqual(said, ['Buying USDC for the pool.', 'Putting XLM and USDC into the pool.', 'Buying the rest, in one transaction.']);
  close(paid, (71 + 70 + 100) * tokens.xlm.usd);
  assert.deepEqual(sent.at(-1).args[5], recipe(mix, tokens).map(({ token }) => token === usdc ? [xlm, usdc] : []));

  // A share that is there already, from an order that failed later on, is not bought twice.
  const again = await steps(true);
  close((await again.wallet.buy({ basket }, 25)).paid, 100 * tokens.xlm.usd);
  assert.deepEqual(again.sent.map(({ method }) => method), ['buy']);

  const back = ends => pretend({ ends,
    answers: { components: () => components(mix), balance: (token, owner) => token === basket ? 2_500_000n : owner === pool ? 90_000_000_000n : 100_000_000_000n, claims: () => [{ token: pool, shares: 2_500_000n, amount: want }],
      sell: () => 400_000_000n, collect: () => want, remove_liquidity: () => [300_000_000n, 3_300_000n], swap_exact_tokens_for_tokens: () => [3_300_000n, 290_000_000n] },
    asks: { sell: (who, basket, shares) => [called(basket, 'redeem', [who, net.oneTap, shares])], remove_liquidity: (one, other, amount, leastA, leastB, who) => [called(pool, 'transfer', [who, pool, amount])],
      swap_exact_tokens_for_tokens: (amount, least, path, who) => [called(usdc, 'transfer', [who, pool, amount])] },
  });
  const out = await back(), { got, left } = await out.wallet.sell({ basket });
  assert.deepEqual(out.sent.map(({ method }) => method), ['sell', 'collect', 'remove_liquidity', 'swap_exact_tokens_for_tokens']);
  close(got, (40 + 30 + 29) * tokens.xlm.usd);
  assert.deepEqual([left, out.sent[0].args[5], out.sent[3].args[1]], [[], recipe(mix, tokens).map(({ token }) => token === usdc ? [usdc, xlm] : []), 287_100_000n]);
  // When it stops halfway, the visitor hears where the rest is.
  const failed = Array(5).fill('FAILED');
  await assert.rejects((await back(['SUCCESS', ...failed])).wallet.sell({ basket }), { told: true, message: /Everything else is sold.*waits in the card/ });
  await assert.rejects((await back(['SUCCESS', 'SUCCESS', ...failed])).wallet.sell({ basket }), { told: true, message: /Everything else is sold.*in your play wallet, but not sold yet/ });
});

test('what a wallet holds is found among all the cards', async () => {
  const cards = [4, 3, 2, 1].map(number => row(number, components({ xlm: 60, btc: 40 }))), [four, , two] = cards.map(({ basket }) => basket);
  const { wallet } = await pretend({ cards, held: [four, two], answers: { components: () => cards[0].components, card: basket => ({ number: basket === four ? 4 : 2, mix: 1 }), balance: token => token === two ? 3_000_000n : token === xlm ? 100_000_000_000n : 0n } });
  const found = await wallet.holdings();
  assert.deepEqual(found.map(({ number, basket, shares, mix }) => ({ number, basket, shares, mix })), [{ number: 2, basket: two, shares: 3_000_000n, mix: { xlm: 60, btc: 40 } }], 'card 4 was sold long ago');
  close(found[0].worth, 30);
  assert.equal(await wallet.holding(four), null);
});

test('a frozen asset waits, and the rest comes out', async () => {
  const mix = { xlm: 50, cetes: 30, eurc: 20 }, parts = recipe(mix, tokens), cetes = tokens.cetes.address, half = 1_000_000n;
  const answers = { components: () => components(mix), balance: token => token === xlm ? 100_000_000_000n : token === basket ? 2n * half : 0n, authorized: (token, owner) => token !== cetes || owner !== basket,
    sell: () => 500_000_000n, redeem: () => parts.map(({ units, token }) => token === cetes ? 0n : units / 10n), claims: () => [{ token: cetes, shares: half, amount: 7_000_000n }], collect: () => 7_000_000n };
  const { wallet, sent } = await pretend({ answers, asks: { sell: (who, basket, shares) => [called(basket, 'redeem', [who, net.oneTap, shares])] } });
  const waits = left => { assert.deepEqual(left.map(({ id }) => id), ['cetes']); close(left[0].usd, 3); close(left[0].amount * tokens.cetes.usd, 3); };

  const holding = await wallet.holding(basket);
  assert.deepEqual([holding.number, holding.version, holding.mix, holding.shares, holding.current, holding.waiting.map(({ id, amount }) => [id, amount])], [3, 1, mix, 2n * half, true, [['cetes', .7]]]);
  close(holding.worth, 20);

  const sold = await wallet.sell(holding, undefined, .5);
  const [who, what, shares, get, least, paths] = sent.at(-1).args;
  assert.deepEqual([sent.at(-1).id, who, what, shares, get, least], [net.oneTap, wallet.address, basket, half, xlm, 495_000_000n]);
  assert.deepEqual(paths, parts.map(({ id, token }) => ['xlm', 'cetes'].includes(id) ? [] : [token, xlm]));
  close(sold.got, 50 * tokens.xlm.usd); waits(sold.left);

  const apart = await wallet.takeApart(holding, undefined, .5);
  assert.deepEqual(sent.at(-1).args, [wallet.address, wallet.address, half, [cetes]]);
  assert.deepEqual(apart.got.map(({ id, usd }) => [id, Math.round(usd)]).sort(), [['eurc', 2], ['xlm', 5]]); waits(apart.left);

  const orders = sent.length, none = await wallet.collect(holding);
  assert.deepEqual([none.got, none.left.map(({ id }) => id), sent.length], [[], ['cetes'], orders], 'still frozen, so nothing is sent');
  const thawed = await pretend({ answers: { ...answers, authorized: () => true } }), { got, left } = await thawed.wallet.collect(holding);
  assert.deepEqual([got.map(({ id }) => id), left, thawed.sent.at(-1).args], [['cetes'], [], [thawed.wallet.address, cetes, half, 7_000_000n]], 'never for less than what is owed');

  // The same when the issuer took some of it back. When it froze this wallet, only a sale can still get it out.
  const back = Object.values(tokens).map(({ address }) => ({ token: address, required: 5n, held: address === cetes ? 4n : 5n }));
  for (const [change, jobs] of [[{ authorized: () => true, backing: () => back }, ['sell', 'takeApart']], [{ authorized: (token, owner) => token !== cetes || owner === basket }, ['takeApart']]]) {
    const { wallet, sent } = await pretend({ answers: { ...answers, ...change } });
    for (const job of ['sell', 'takeApart']) assert.deepEqual((await wallet[job](holding)).left.map(({ id }) => id), jobs.includes(job) ? ['cetes'] : [], job);
    const orders = sent.length;
    assert.deepEqual([(await wallet.collect(holding)).got, sent.length], [[], orders]);
  }

  // With everything stuck there is nothing to gain, so the card stays whole.
  const ice = await pretend({ answers: { ...answers, components: () => components({ cetes: 100 }) } });
  for (const job of ['sell', 'takeApart']) await assert.rejects(ice.wallet[job](holding), /Everything in this card is frozen/);
  assert.equal(ice.sent.length, 0);
});

test('publishing: a number that was taken is tried again, an answer that got lost is not', async () => {
  let number = 8;
  const card = { name: 'Rainy Day Jar', look: 4, mix: { usdc: 70, xaum: 30 } }, answers = { publish: () => ++number };
  const busy = await pretend({ answers, ends: ['FAILED', 'FAILED'] }), made = await busy.wallet.publish(card);
  assert.equal(made.number, number);
  assert.equal(busy.sent.length, 3);
  assert.deepEqual([busy.sent[2].id, ...busy.sent[2].args], [net.book, busy.wallet.address, 'Rainy Day Jar', 4, components(card.mix)]);

  const lost = await pretend({ answers, ends: ['lost'] });
  assert.equal((await lost.wallet.publish(card)).number, number);
  assert.equal(lost.sent.length, 1);

  const hopeless = await pretend({ answers, ends: Array(9).fill('FAILED') });
  await assert.rejects(hopeless.wallet.publish(card), { told: true, detail: 'FAILED' });
  assert.equal(hopeless.sent.length, 5);
  const named = await pretend({ answers: { sign_as: () => { throw new Error('#32'); } } });
  await assert.rejects(named.wallet.signAs('\u200b'), { told: true, message: /name cannot be used/ });
});

test('an answer from before our last order does not count', async () => {
  const { wallet } = await pretend({ late: 5 });
  heard.length = 0;
  await wallet.signAs('Asha');
  assert.equal(heard.length, 1, 'the old answers were errors, so nobody would have heard anything');
});

test('one browser has one wallet, and its key stays there', { skip: !navigator.locks && 'this version of Node has no locks' }, async () => {
  const browser = new Map();
  heard.length = 0;
  const [one, two] = await Promise.all([pretend({ browser }), pretend({ browser })]);
  assert.equal(one.wallet.address, two.wallet.address);
  assert.equal(browser.get('funded'), 1);
  const secret = browser.get('cairn.play-wallet.test');
  assert.equal(sdk.Keypair.fromSecret(secret).publicKey(), one.wallet.address);
  assert.deepEqual([...browser].filter(([, value]) => String(value).includes(secret)).map(([key]) => key), ['cairn.play-wallet.test']);
  assert.ok(!JSON.stringify([heard, one.wallet, await one.wallet.me()]).includes(secret));
});
