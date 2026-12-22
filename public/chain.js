// Reads cards from Stellar and moves play money. Cards are read by hand, with a few small requests. Only a wallet needs Stellar's own
// code, 839 KB of it, so that waits until somebody opens one. The wallet is a key, made and kept in this browser. That is fine for
// play money and for nothing else.
//   readCards(net)          every card, newest first, as book.js describes them
//   openWallet(net)         makes the visitor's wallet, or opens it again:
//     address, me()                              { address, name, cash }: what can be spent, in dollars at the network's fixed prices
//     holdings(), holding(basket)                { number, version, basket, mix, shares, worth, current, waiting: [{ id, amount, usd }] } or null
//     buy(card, usd, say)                        { hash, paid }     `say` hears what is happening now
//     sell(holding, say, part)                   { hash, got, left }     `part` is above 0 and up to 1, `left` waits in the card
//     takeApart(holding, say, part)              { hash, got: [{ id, amount, usd }], left }
//     collect(holding, say)                      { hash, got, left }     `got` is empty when all of it is still stuck
//     signAs(name), publish({ name, look, mix }, say)     { hash }, { hash, number }
import { recipe, split } from '/basket.js';
import { remember } from '/book.js';

const ONE = 10_000_000n;                    // one whole token, seven decimals
const SPARE = 10n * ONE;                    // lumens that stay behind for fees and for the reserve Stellar asks for
const PAGE = 75;                            // the most cards that always fit in one answer
const wait = () => new Promise(next => setTimeout(next, 700));

// Words meant for people. Any other error means that we could not reach Stellar.
const told = text => Object.assign(new Error(text), { told: true });
const POOR = 'That costs more play money than this wallet has left. Try a smaller amount.';
const WORDS = {
  11: 'The maker of one asset in this card has frozen it or taken some of it back, so nobody can put money in right now.',
  32: 'That name cannot be used. Pick a short one, with plain letters.',
};
// Stellar said no, which is different from not reaching it. `detail` is for developers.
const refused = detail => Object.assign(told(WORDS[/#(\d+)\)/.exec(detail)?.[1]] ?? 'Stellar refused it. Wait a minute and try again.'), { detail });

// A token can add requests of its own to what we sign. So an order has to be the call we made, and every call inside it one that we
// asked for, out of this wallet and for no more than we agreed to. `may` holds the most for each, as { 'contract.method': amount }.
export function honest(trees, who, { id, method, may }) {
  const left = { ...may }, [root] = trees;
  return trees.length === 1 && root.args.source === id && root.args.function === method && root.invocations.every(({ type, args, invocations }) => {
    const key = args.source + '.' + args.function;
    if (type !== 'execute' || args.args[0] !== who || invocations.length || !(left[key] >= args.args[2])) return false;
    left[key] -= args.args[2];
    return true;
  });
}

// What is in a basket: `parts` in the order of its contract, the dollars behind one whole share, and the whole percents its maker
// chose. Null when it holds something we do not know, because anybody can publish a card with anything in it.
function contents(components, tokens) {
  const ids = Object.keys(tokens), parts = components.map(({ token, units }) => ({ id: ids.find(id => tokens[id].address === token), token, units }));
  if (parts.some(({ id }) => !id)) return null;
  const dollars = parts.map(({ id, units }) => Number(units) / 1e7 * tokens[id].usd), each = dollars.reduce((a, b) => a + b);
  // Counted in billionths, because only whole numbers are safe from the way computers round.
  const percents = split(dollars.map(part => Math.round(part / each * 1e9)), 100);
  return { parts, each, mix: Object.fromEntries(parts.map(({ id }, i) => [id, percents[i]]).sort((a, b) => b[1] - a[1])) };
}

// ---- Reading without Stellar's code. It speaks XDR: every number is four bytes, and longer things are filled up to four. An
// ---- address is a kind, 32 bytes and a checksum, in letters of five bits.

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const regroup = (list, from, to) => list.map(n => n.toString(2).padStart(from, '0')).join('').match(RegExp(`.{${to}}`, 'g')).map(bits => parseInt(bits, 2));
const keyOf = address => regroup([...address].map(letter => LETTERS.indexOf(letter)), 5, 8).slice(1, 33);
function addressOf(kind, key) {
  const bytes = [kind, ...key];
  let sum = 0;
  for (const byte of bytes) { sum ^= byte << 8; for (let i = 0; i < 8; i++) sum = (sum << 1 ^ (sum & 0x8000 ? 0x1021 : 0)) & 0xffff; }
  return regroup([...bytes, sum & 255, sum >> 8], 8, 5).map(n => LETTERS[n]).join('');
}

// What a contract answered, as plain values. Only the kinds of value that the book uses.
function unpack(base64) {
  const bytes = Uint8Array.from(atob(base64), letter => letter.charCodeAt()), view = new DataView(bytes.buffer);
  let at = 0;
  const skip = length => (at += length) - length, number = () => view.getUint32(skip(4)), key = () => bytes.subarray(skip(32), at);
  const text = () => { const length = number(), from = skip(length + 3 & ~3); return new TextDecoder().decode(bytes.subarray(from, from + length)); };
  const list = read => { number(); return Array.from({ length: number() }, read); };
  const kinds = {
    1: () => null, 3: number, 5: () => view.getBigUint64(skip(8)), 10: () => view.getBigInt64(skip(8)) << 64n | view.getBigUint64(skip(8)),
    14: text, 15: text, 16: () => list(value), 17: () => Object.fromEntries(list(() => [value(), value()])),
    18: () => number() ? addressOf(16, key()) : addressOf(48, (number(), key())),
  };
  const value = () => kinds[number()]();
  return value();
}

// Asks the book for the 75 cards from number `last` down. The question is an order from nobody that is tried out and never sent.
async function page({ rpc, book }, last) {
  const words = (...numbers) => numbers.flatMap(n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]);
  const order = [...words(2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0, 1, 0, 0, 1, 0, 24, 0, 1), ...keyOf(book), ...words(4), ...new TextEncoder().encode('page'), ...words(2, 3, last, 3, PAGE, 0, 0, 0)];
  const response = await fetch(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateTransaction', params: { transaction: btoa(String.fromCharCode(...order)) } }) });
  const { result, error } = await response.json();
  if (!result?.results) throw new Error(`The book did not answer: ${result?.error ?? error?.message}`);
  return unpack(result.results[0].xdr);
}

// People and money are those of the newest mix. Our pages cannot change a card yet, so there is no other.
// shortcut: it reads every card each time. Past a few thousand of them, a server has to keep the list.
export async function readCards(net) {
  const first = await page(net, 0xffffffff), more = [];
  for (let last = first.at(-1)?.number - 1; last > 0; last -= PAGE) more.push(page(net, last));
  return [first, ...await Promise.all(more)].flat().flatMap(({ number, name, look, mix: version, basket, components, made, supply, holders, invited, ...row }) => {
    const inside = contents(components, net.tokens);
    return inside ? [{
      number, name, look, mix: inside.mix, version, basket, made: new Date(Number(made) * 1000), maker: { address: row.maker, name: row.maker_name },
      manager: { address: row.manager, name: row.manager_name }, invited, people: holders, worth: Number(supply) / 1e7 * inside.each,
    }] : [];
  });
}

// ---- The wallet ----

export async function openWallet(net) {
  if (!globalThis.StellarSdk) await new Promise((ok, no) => {
    const tag = document.createElement('script');
    tag.src = '/vendor/stellar-sdk.min.js'; tag.onload = ok; tag.onerror = () => no(told('The page could not load Stellar’s code. Check your connection and try again.'));
    document.head.append(tag);
  });
  const { Account, Address, Asset, Contract, Keypair, Operation, TransactionBuilder, buildInvocationTree, nativeToScVal, rpc, scValToNative, xdr } = globalThis.StellarSdk;
  const server = new rpc.Server(net.rpc, { allowHttp: net.name === 'local' });
  const lumens = net.tokens.xlm.address;

  // One tab at a time. Two that open together would each make a wallet, and one of them would be lost.
  const alone = job => navigator.locks ? navigator.locks.request('cairn.wallet', job) : job();
  const key = await alone(async () => {
    const place = 'cairn.play-wallet.' + net.name;
    let secret; try { secret = localStorage.getItem(place); } catch { /* private window: the wallet lasts until the tab closes */ }
    const key = secret ? Keypair.fromSecret(secret) : Keypair.random(), who = key.publicKey();
    try { localStorage.setItem(place, key.secret()); } catch { /* as above */ }
    // A new wallet, or one from before the test network was last wiped, gets its play money here.
    if ((await fetch(`${net.horizon}/accounts/${who}`)).status === 404) {
      const { ok } = await fetch(`${net.friendbot}?addr=${who}`);
      if (!ok) throw told('Stellar’s play-money tap is not answering. Try again in a minute.');
      // The server we trade through can be a moment behind.
      for (let i = 0; i < 20 && !await server.getAccount(who).then(() => true, () => false); i++) await wait();
    }
    return key;
  });
  const who = key.publicKey();
  // Every order has a deadline, and a computer's own clock can be minutes off, so Stellar's clock counts.
  const late = Number((await server.getLatestLedger()).closeTime) * 1000 - Date.now() || 0;
  const clock = seconds => Math.floor((Date.now() + late) / 1000) + seconds;

  const addr = address => new Address(address).toScVal(), typed = type => value => nativeToScVal(value, { type });
  const i128 = typed('i128'), u32 = typed('u32'), text = typed('string'), soon = () => typed('u64')(clock(300));
  const list = items => xdr.ScVal.scvVec(items), path = (...tokens) => list(tokens.map(addr));
  const call = (id, method, ...args) => ({ id, method, ops: [new Contract(id).call(method, ...args)] });
  const amount = (id, raw) => ({ id, amount: Number(raw) / 1e7, usd: Number(raw) / 1e7 * net.tokens[id].usd });
  const pooled = ({ id }) => net.tokens[id].pair;

  // Several servers can stand behind one address. One that is a step behind would show what was true before our last order.
  let seen = 0;
  async function fresh(question) {
    for (let i = 0; ; i++) {
      const answer = await question();
      if (answer.latestLedger >= seen || i === 10) return answer;
      await wait();
    }
  }
  function build(account, ops) {
    const tx = new TransactionBuilder(account, { fee: '10000', networkPassphrase: net.passphrase });
    ops.forEach(op => tx.addOperation(op));
    return tx.setTimebounds(0, clock(90)).build();
  }
  async function tryOut(tx) {
    const answer = await fresh(() => server.simulateTransaction(tx));
    if (answer.error) throw refused(answer.error);
    return answer;
  }
  // What a call would return, without sending anything.
  const ask = async ({ ops }) => scValToNative((await tryOut(build(new Account(who, '0'), ops))).result.retval);

  // Signs an order and waits until Stellar has carried it out. One that was not taken or failed has changed nothing, because two
  // people published in the same moment or a price moved. It is made anew from what is true by then, and checked again, a few times.
  async function send(order) {
    for (let tries = 1; ; tries++) {
      let tx = build(await server.getAccount(who), order.ops);
      if (order.id) {
        const answer = await tryOut(tx);
        if (!honest(answer.result.auth.map(entry => buildInvocationTree(entry.rootInvocation)), who, order)) throw told('Something in this card asked for more than you agreed to, so nothing was signed.');
        tx = rpc.assembleTransaction(tx, answer).build();
      }
      tx.sign(key);
      const hash = Array.from(tx.hash(), byte => byte.toString(16).padStart(2, '0')).join('');
      const sent = await server.sendTransaction(tx).catch(() => null);
      let done;
      if (!sent || ['PENDING', 'DUPLICATE'].includes(sent.status)) {
        // From here on a lost answer proves nothing, so we keep asking for longer than the 90 seconds the order stays valid.
        for (let i = 0; i < 140 && (done?.status ?? 'NOT_FOUND') === 'NOT_FOUND'; i++) {
          await wait();
          done = await server.getTransaction(hash).catch(() => done);
        }
        if (!done) throw told('The connection dropped before Stellar answered. Load this page again to see if it went through.');
        if (done.status === 'NOT_FOUND') throw told('Stellar was too busy and let the order run out. Nothing was taken, so you can try again.');
        seen = done.ledger;
        if (done.status === 'SUCCESS') return { hash, value: done.returnValue && scValToNative(done.returnValue) };
      }
      if (tries === 5) throw refused((done ?? sent).status);
      await wait();
    }
  }

  const balance = (token, owner = who) => ask(call(token, 'balance', addr(owner)));
  // Asks what an order costs when it may take all we have, then signs for at most one percent more than that.
  async function pay(order) {
    const all = await balance(lumens) - SPARE;
    if (all <= 0n) throw told(POOR);
    // Too little money stops the exchange (10) or our own contract (22), depending on which asset it runs out at.
    const answer = await ask(order(all)).catch(error => { throw /#(10|22)\)/.test(error.detail) ? told(POOR) : error; });
    const cost = Array.isArray(answer) ? answer[0] : answer, most = cost + cost / 100n + 1n;        // an exchange lists every step of the way
    return send(order(most < all ? most : all));
  }

  // Holding an issued asset needs a trustline first. Adding one that exists changes nothing.
  async function trust(ids) {
    const issued = ids.map(id => net.tokens[id]).filter(({ issuer }) => issuer);
    const ready = await Promise.all(issued.map(({ address }) => balance(address).then(() => true, () => false)));
    if (ready.includes(false)) await send({ ops: issued.map(({ code, issuer }) => Operation.changeTrust({ asset: new Asset(code, issuer) })) });
  }

  // Which assets cannot leave a basket right now. Whoever issued one can freeze it, in the basket or in this wallet, or take some
  // back. Everything else still comes out, and that one waits as a claim.
  async function stuck(basket, parts, ...owners) {
    const backing = await ask(call(basket, 'backing'));
    return Promise.all(parts.map(async ({ id, token }) => {
      const { held, required } = backing.find(one => one.token === token);
      return !(held >= required) || Boolean(net.tokens[id].issuer) && (await Promise.all([basket, ...owners].map(owner => ask(call(token, 'authorized', addr(owner)))))).includes(false);
    }));
  }

  // Nobody sells shares of a pool. You get one by putting lumens and the pool's other asset in, so that comes first. Half a percent
  // extra covers rounding, and a share left over from an order that failed is used up. Returns the lumens it took.
  async function joinPool({ id, token: pool, units }, shares, say) {
    const half = net.tokens[id].pair[1], { address: other, code } = net.tokens[half], want = units * shares / ONE + 1n;
    if (await balance(pool) >= want) return 0n;
    await trust([half]);
    const supply = await ask(call(pool, 'total_supply')), needs = async token => await balance(token, pool) * want * 1005n / (supply * 1000n) + 1n;
    say(`Buying ${code} for the pool.`);
    const more = await needs(other), swap = await pay(most => ({ ...call(net.router, 'swap_tokens_for_exact_tokens', i128(more), i128(most), path(lumens, other), addr(who), soon()), may: { [lumens + '.transfer']: most } }));
    say(`Putting XLM and ${code} into the pool.`);
    const [a, b] = await Promise.all([needs(lumens), needs(other)]), least = n => i128(n * 98n / 100n);
    const { value } = await send({ ...call(net.router, 'add_liquidity', addr(lumens), addr(other), i128(a), i128(b), least(a), least(b), addr(who), soon()), may: { [lumens + '.transfer']: a, [other + '.transfer']: b } });
    return swap.value[0] + value[0];
  }

  // The way back: a sale leaves the pool share waiting in the card. Returns the lumens that came out of it.
  async function leavePool(basket, { id, token: pool }, say) {
    const half = net.tokens[id].pair[1], { address: other, code } = net.tokens[half];
    say(`Taking your share out of the XLM and ${code} pool.`);
    let place = 'waits in the card, so you can collect it';
    try {
      const claim = (await ask(call(basket, 'claims', addr(who)))).find(claim => claim.token === pool);
      await send(call(basket, 'collect', addr(who), addr(pool), i128(claim.shares), i128(claim.amount)));
      place = 'is in your play wallet, but not sold yet';
      const supply = await ask(call(pool, 'total_supply')), least = async token => i128(await balance(token, pool) * claim.amount * 98n / (supply * 100n));
      await trust([half]);
      const { value: [cash, rest] } = await send({ ...call(net.router, 'remove_liquidity', addr(lumens), addr(other), i128(claim.amount), await least(lumens), await least(other), addr(who), soon()), may: { [pool + '.transfer']: claim.amount } });
      say(`Selling the ${code} from the pool.`);
      const swap = least => ({ ...call(net.router, 'swap_exact_tokens_for_tokens', i128(rest), i128(least), path(other, lumens), addr(who), soon()), may: { [other + '.transfer']: rest } });
      return cash + (await send(swap((await ask(swap(0n))).at(-1) * 99n / 100n))).value.at(-1);
    } catch (error) {
      throw Object.assign(told(`Everything else is sold. What you had in the XLM and ${code} pool ${place}.`), { detail: error.detail ?? error.message });
    }
  }

  // What this wallet has of a basket, read from Stellar. Null when that is nothing.
  async function look(basket) {
    const [card, components, shares, claims] = await Promise.all([ask(call(basket, 'card')), ask(call(basket, 'components')), balance(basket), ask(call(basket, 'claims', addr(who)))]);
    const inside = contents(components, net.tokens);
    if (!inside || !shares && !claims.length) return null;
    const { parts, mix, each } = inside, waiting = claims.map(claim => ({ ...parts.find(({ token }) => token === claim.token), claim }));
    // Only the newest basket of a card is ever looked at, so it is always the current one.
    return { parts, waiting, holding: { number: card.number, version: card.mix, basket, mix, shares, worth: Number(shares) / 1e7 * each, current: true, waiting: waiting.map(({ id, claim }) => amount(id, claim.amount)) } };
  }
  async function mine(basket, part) {
    const found = await look(basket);
    if (!found?.holding.shares) throw told('This wallet does not hold that card any more. Load this page again.');
    return { ...found, shares: found.holding.shares * BigInt(Math.round(part * 1e6)) / 1_000_000n };
  }
  const allStuck = 'Everything in this card is frozen right now. It stays yours, so try again another day.';

  async function me() {
    const [has, name] = await Promise.all([balance(lumens), ask(call(net.book, 'name_of', addr(who)))]);
    return { address: who, name, cash: Math.max(0, Number(has - SPARE) / 1e7 * net.tokens.xlm.usd) };
  }
  const tell = async () => remember(await me());
  // However a job ends, the pages hear what is left in the wallet.
  const job = run => async (...args) => { try { return await run(...args); } finally { await tell().catch(() => {}); } };
  await tell();

  return {
    address: who, me,

    async holding(basket) { return (await look(basket))?.holding ?? null; },
    // Whoever ever had a card has an entry for it on Stellar, so one question finds up to 200 of them.
    async holdings() {
      const keys = (await readCards(net)).map(({ basket }) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
        contract: new Address(basket).toScAddress(), key: list([typed('symbol')('Balance'), addr(who)]), durability: xdr.ContractDataDurability.persistent,
      })));
      const pages = Array.from({ length: Math.ceil(keys.length / 200) }, (_, i) => fresh(() => server.getLedgerEntries(...keys.slice(i * 200, i * 200 + 200))));
      const baskets = (await Promise.all(pages)).flatMap(({ entries }) => entries.map(({ key }) => Address.fromScAddress(key.contractData.contract).toString()));
      return (await Promise.all(baskets.map(look))).flatMap(found => found?.holding ?? []);
    },

    // `usd` counts at the network's fixed prices. What the exchange takes comes on top of it.
    buy: job(async ({ basket }, usd, say = () => {}) => {
      const { parts, each } = contents(await ask(call(basket, 'components')), net.tokens), shares = BigInt(Math.round(usd / each * 1e7));
      if ((await me()).cash < usd) throw told(POOR);
      let cost = 0n;
      for (const part of parts.filter(pooled)) cost += await joinPool(part, shares, say);
      say(cost ? 'Buying the rest, in one transaction.' : 'Buying every asset, in one transaction.');
      // An empty path means there is nothing to swap: lumens are what we pay with, and pool shares are in the wallet by now.
      const paths = list(parts.map(part => part.id === 'xlm' || pooled(part) ? list([]) : path(lumens, part.token)));
      const brought = Object.fromEntries(parts.filter(pooled).map(({ token, units }) => [token + '.transfer', units * shares / ONE + 1n]));
      const { hash, value } = await pay(most => ({ ...call(net.oneTap, 'buy', addr(who), addr(basket), i128(shares), addr(lumens), i128(most), paths, soon()), may: { [lumens + '.transfer']: most, ...brought } }));
      return { hash, paid: amount('xlm', cost + value).usd };
    }),

    // Back into lumens, in one transaction as long as there is no pool in it.
    sell: job(async ({ basket }, say = () => {}, part = 1) => {
      const { parts, shares } = await mine(basket, part), stays = await stuck(basket, parts);
      if (!stays.includes(false)) throw told(allStuck);
      say(parts.some(pooled) ? 'Selling everything outside the pool, in one transaction.' : 'Selling every asset, in one transaction.');
      const paths = list(parts.map((one, i) => one.id === 'xlm' || pooled(one) || stays[i] ? list([]) : path(one.token, lumens)));
      const order = least => ({ ...call(net.oneTap, 'sell', addr(who), addr(basket), i128(shares), addr(lumens), i128(least), paths, soon()), may: { [basket + '.redeem']: shares } });
      let { hash, value: got } = await send(order(await ask(order(0n)) * 99n / 100n));
      for (const [i, one] of parts.entries()) if (pooled(one) && !stays[i]) got += await leavePool(basket, one, say);
      return { hash, got: amount('xlm', got).usd, left: parts.filter((_, i) => stays[i]).map(({ id, units }) => amount(id, units * shares / ONE)) };
    }),

    // Pays the exact amounts or nothing.
    takeApart: job(async ({ basket }, say = () => {}, part = 1) => {
      const { parts, shares } = await mine(basket, part);
      await trust(parts.map(({ id }) => id));
      const stays = await stuck(basket, parts, who);
      if (!stays.includes(false)) throw told(allStuck);
      say('Taking it apart.');
      const { hash, value } = await send(call(basket, 'redeem', addr(who), addr(who), i128(shares), path(...parts.filter((_, i) => stays[i]).map(({ token }) => token))));
      const got = [], left = [];
      parts.forEach(({ id, units }, i) => stays[i] ? left.push(amount(id, units * shares / ONE)) : got.push(amount(id, value[i])));
      return { hash, got, left };
    }),

    // What was left behind, as far as it can move again. Never less than what is owed, because that would give up the rest.
    collect: job(async ({ basket }, say = () => {}) => {
      const { waiting } = await look(basket) ?? { waiting: [] }, got = [], left = [];
      let hash;
      await trust(waiting.map(({ id }) => id));
      const stays = await stuck(basket, waiting, who);
      say('Collecting what was waiting.');
      for (const [i, { id, token, claim }] of waiting.entries()) {
        if (!stays[i]) ({ hash } = await send(call(basket, 'collect', addr(who), addr(token), i128(claim.shares), i128(claim.amount))));
        (stays[i] ? left : got).push(amount(id, claim.amount));
      }
      return { hash, got, left };
    }),

    signAs: job(async name => ({ hash: (await send(call(net.book, 'sign_as', addr(who), text(name)))).hash })),
    publish: job(async ({ name, look, mix }, say = () => {}) => {
      say('Writing your card on Stellar.');
      const parts = list(recipe(mix, net.tokens).map(({ token, units }) => nativeToScVal({ token: new Address(token), units }, { type: { token: ['symbol', null], units: ['symbol', 'i128'] } })));
      const { hash, value } = await send(call(net.book, 'publish', addr(who), text(name), u32(look), parts));
      return { hash, number: value };
    }),
  };
}
