// The shelf: the cards somebody holds, the cards they made, and the name they sign with.
import { facts, me, openBook, openWallet, rereadBook } from '/book.js';
import { cardLink, esc, people, stackHTML, tilt, who } from '/card.js';
import { dollars, frame, inWords, say } from '/frame.js';
import { holdingSheet } from '/invest.js';
import { nameSheet } from '/name.js';

const $ = selector => document.querySelector(selector);
const fill = (part, html) => { $(`[data-${part}]`).innerHTML = html; };
const money = usd => `<b class="num">${dollars(usd)}</b>`;
const KEY = 'a key that lives in this browser and nowhere else. If you clear this browser’s data, the key is gone, and your cards and play money go with it.';

// What the page shows now, and the last button somebody pressed. `started` is for browsers that save nothing, where `me()` stays empty.
let book, found = [], started = false, turn = 0, pressed, running = false;

// Somebody holds the mix they bought, also when the card has another one by now or is gone from the book.
const asHeld = ({ number, mix }) => ({ number, name: `Card ${number}`, ...book.card(number), mix, ...facts(mix, book.history) });

// The two ways to a next card stand on the ledge like everything else.
const way = (href, thing, text, label, main) => `<li><a class="mine-way" href="${href}"><i class="mine-room"></i>${thing}<span class="mine-cut">${text}</span>
  <span class="mine-do"><span class="pebble pebble--small${main ? '' : ' pebble--quiet'}">${label}</span></span></a></li>`;
const crack = main => way('/cards/', '<span class="mine-thing mine-stone"><img src="/art/geode/0.webp" alt="" width="720" height="720"></span>', 'Five cards inside', 'Crack a stone', main);
const make = () => way('/make/', `<span class="mine-thing">${stackHTML({ usdc: 45, xaum: 35, eurc: 20 }, book.assets, 84)}</span>`, 'A mix of your own', 'Make a card');

const place = (holding, i) => {
  const card = asHeld(holding), name = esc(card.name), basket = esc(holding.basket);
  return `<li>${cardLink(card, book.assets, { held: true, eager: i < 5 })}<p class="mine-cut">Worth ${money(holding.worth)}</p>
    <div class="mine-do"><a class="pebble pebble--quiet pebble--small" href="/card/?no=${card.number}" aria-label="Put more in ${name}">Put more in</a>
      <p><button class="textlink" type="button" data-do="out ${basket}" aria-label="Cash out ${name}">Cash out</button>
        <button class="textlink" type="button" data-do="apart ${basket}" aria-label="Take it apart: ${name}">Take it apart</button></p></div></li>`;
};
const waiting = holding => `<div><p>${money(holding.waiting.reduce((sum, { usd }) => sum + usd, 0))} from <bdi>${esc(asHeld(holding).name)}</bdi> is waiting for you.</p>
  <button class="pebble pebble--small" type="button" data-do="collect ${esc(holding.basket)}">Collect it</button></div>`;

function drawShelf(self) {
  // Somebody who took a card apart can still have a frozen part of it waiting. That is news, and no longer a card on the shelf.
  const cards = found.filter(({ shares }) => shares > 0n).sort((a, b) => b.worth - a.worth), many = cards.length > 1;
  const made = book.cards.filter(({ maker }) => maker.address === self.address), left = `You have ${money(self.cash)} of play money`;
  fill('line', cards.length ? `<p>${many ? `Your ${cards.length} cards are` : 'Your card is'} worth ${money(cards.reduce((sum, { worth }) => sum + worth, 0))}${many ? ' together' : ''}. ${left} left.</p>`
    : `<p>Nothing is on it yet. ${left} to put in cards.</p>`);
  fill('news', found.filter(({ waiting }) => waiting.length).map(waiting).join(''));
  fill('shelf', cards.length ? cards.map(place).join('') + (cards.length < 5 ? crack() : '') : crack(true) + make());
  fill('rest', `<section><h2>Cards you made</h2>${made.length
    ? `<ul class="mine-made">${made.map(card => `<li>${cardLink(card, book.assets)}<p><b>${people(card.people)}</b>${card.worth ? `, with ${dollars(card.worth)} in it` : ''}</p></li>`).join('')}</ul>`
    : '<p>You have not made one yet. <a href="/make/">Make a card</a>, and you see here how many people hold it.</p>'}</section>
    <section><h2>You</h2><p>${self.name ? `You sign your cards as <b>${esc(self.name)}</b>.` : `You have not picked a name yet. Cards you make say “by ${who(self)}”, the ends of your address.`}</p>
      <p><button class="pebble pebble--quiet pebble--small" type="button" data-do="name">${self.name ? 'Change your name' : 'Pick a name'}</button></p><p>Your play wallet is ${KEY}</p></section>`);
}

// Nobody has a wallet here yet, and looking around does not make one.
function drawFirst() {
  fill('line', '<p>Nothing is on it yet. Crack a stone to meet five cards, or make one of your own.</p>');
  fill('shelf', crack(true) + make());
  fill('rest', `<section><h2>Start with play money</h2><p>The first time you put money in a card, you get a play wallet with about $1,000 of play money. There is no sign-up, and play money is worth nothing outside Cairn. You can also start the wallet now.</p>
    <p>It is ${KEY}</p><p><button class="pebble pebble--quiet pebble--small" type="button" data-do="start">Start a play wallet</button></p></section>`);
}

// Without a network nobody can hold a card, so an example shows what a shelf is.
function drawExample() {
  fill('line', '<p>Nobody can hold a card yet. These three are only an example.</p>');
  fill('news', '<div><p>Play money opens with the next test.</p><a class="pebble pebble--small" href="/#waitlist">Join the waitlist</a></div>');
  fill('shelf', [8, 4, 2].map(book.card).filter(Boolean).map(card => `<li>${cardLink(card, book.assets, { held: true, eager: true })}<p class="mine-cut">Example</p></li>`).join('') + crack() + make());
  fill('rest', '<section><h2>How a shelf works</h2><p>Every card you hold stands here, with what it is worth that day. You can put more in, cash out, or take it apart on any day.</p></section>');
}

async function show(again) {
  const mine = ++turn, read = await (again ? rereadBook() : openBook()), wallet = read.net && (started || me()) ? await openWallet() : null;
  const [self, holdings] = wallet ? await Promise.all([wallet.me(), wallet.holdings()]) : [null, []];
  if (mine !== turn) return;                 // something newer is on its way
  book = read; found = holdings;
  if (self) drawShelf(self); else if (book.net) drawFirst(); else drawExample();
  // A dialog gives the focus back to the button that opened it, but that one was just drawn again.
  const back = () => { if (pressed && document.activeElement === document.body) (document.querySelector(`[data-do="${CSS.escape(pressed)}"]`) ?? $('main')).focus({ preventScroll: true }); };
  const dialog = $('dialog[open]');
  if (dialog) dialog.addEventListener('close', back, { once: true }); else back();
}

async function start(button) {
  const text = button.textContent;
  button.disabled = true; button.classList.add('busy'); button.textContent = 'Making your play wallet';
  try { await openWallet(); started = true; await show(); scrollTo(0, 0); } catch (error) {
    button.disabled = false; button.classList.remove('busy'); button.textContent = text;
    throw error;
  }
}

const jobs = { start, name: nameSheet, retry: () => location.reload() };
$('main').addEventListener('click', async ({ target }) => {
  const button = target.closest('[data-do]');
  if (!button || running) return;
  running = true; pressed = button.dataset.do;
  const [what, basket] = pressed.split(' '), holding = found.find(one => one.basket === basket);
  try { await (holding ? holdingSheet(holding, { card: asHeld(holding), book, start: what }) : jobs[what](button)); } catch (error) { say(inWords(error), true); }
  running = false;
});
addEventListener('cairn:changed', () => show(true).catch(error => say(inWords(error), true)));

frame('mine', 'golden'); tilt();
show().catch(error => fill('line', `<p>${esc(inWords(error))}</p><p><button class="pebble pebble--small" type="button" data-do="retry">Try again</button></p>`));
