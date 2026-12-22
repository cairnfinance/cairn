// Everything the pages know about cards: from the book on Stellar or, until its contracts are there, the ready-made ones.
import { isMix, past, worstFall } from '/basket.js';

async function load(name) {
  const response = await fetch(`/data/${name}.json`);
  if (response.ok) return response.json();
  throw Object.assign(new Error(`${name}.json answered ${response.status}`), { status: response.status });
}

// How a mix would have done with real daily prices: over the past year, and its deepest fall since the first day we have.
export function facts(mix, { series }) {
  const last = series.xlm.length - 1;
  return { year: 100 * (past(mix, series, last - 365, last).at(-1) - 1), fall: worstFall(past(mix, series, 0, last)).pct };
}

let book, wallet;
// { cards (newest first), card(number), assets, asset(id), asOf, history, net }. `net` is null until there are contracts to talk to.
// A card: { number, name, look, mix, version, basket, made (Date), maker: { address, name }, manager: { address, name }, invited,
//           people, worth (dollars in it), year, fall }. A ready-made card has no addresses, and `null` for what only Stellar knows.
export const openBook = () => book ??= read().catch(error => { book = null; throw error; });
// The same again after something changed on Stellar.
export const rereadBook = () => { book = null; return openBook(); };

async function read() {
  const [{ assets, asOf }, history, net] = await Promise.all([load('assets'), load('history'), load('network').catch(error => { if (error.status === 404) return null; throw error; })]);
  const Cairn = { address: null, name: 'Cairn' };
  const found = net ? await (await import('/chain.js')).readCards(net) : (await load('baskets')).map((card, i) => ({
    number: i + 1, look: 0, version: 1, basket: null, made: null, maker: Cairn, manager: card.maker ?? Cairn, invited: null, people: null, worth: null, ...card,
  })).reverse();
  // Anybody can publish a card with anything in it. These pages only show the ones they can explain and have prices for.
  const known = asset => asset && Object.hasOwn(history.series, asset.id);
  const cards = found.filter(card => isMix(card.mix, assets, known)).map(card => ({ ...card, ...facts(card.mix, history) }));
  return { cards, card: number => cards.find(card => card.number === Number(number)), assets, asset: id => assets.find(asset => asset.id === id), asOf, history, net };
}

// The visitor's own wallet, made on first use. Null while there is no network. What it can do is written in chain.js.
export async function openWallet() {
  const { net } = await openBook();
  if (!net) return null;
  wallet ??= import('/chain.js').then(chain => chain.openWallet(net)).catch(error => { wallet = null; throw error; });
  return wallet;
}

// What the wallet last told us, so a page can greet somebody without waking the wallet: { address, name, cash } or null.
const KEY = 'cairn.me.v1';
export function me() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
export function remember(who) {
  try { localStorage.setItem(KEY, JSON.stringify(who)); } catch { /* private window */ }
  globalThis.dispatchEvent?.(new CustomEvent('cairn:me', { detail: who })); // the tests run without a window
}
