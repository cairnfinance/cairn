// Putting play money in a card and getting it back.
//   investBox(el, { card, book })                fills `el` with the place to put money in `card`, and what the visitor already holds of it.
//   holdingSheet(holding, { card, book, start }) opens a dialog for one holding and returns it. `start` is 'out', 'apart' or 'collect'.
// When something changed, window gets a 'cairn:changed' event with { number, what } so that the page can read everything again and call
// investBox again. That call leaves a running order, and the news about the last one, as they are.
import { amounts } from '/basket.js';
import { me, openWallet } from '/book.js';
import { cardHTML, coin, esc } from '/card.js';
import { dollars, inWords, longDay, say as notice, sheet } from '/frame.js';

// The pools on the test network are small: a bigger order would move their prices so much that the exchange's cut is not small any more.
const LEAST = 1, MOST = 250;

// "25", "$25", "25.50", "25,50" and "1,000" are all fine. Anything else is NaN.
export function amountOf(text) {
  const plain = text.replace(/[$\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return /\d/.test(plain) && /^\d*\.?\d{0,2}$/.test(plain) ? Number(plain) : NaN;
}
// What is wrong with an amount, or '' when it is fine. `cash` is missing as long as there is no wallet. A little of it has to stay
// for the exchange's cut, which comes on top.
export function amountProblem(usd, cash = Infinity) {
  if (Number.isNaN(usd)) return 'Type an amount in dollars, like 25 or 7.50.';
  if (usd < LEAST) return `The smallest amount is ${money(LEAST)}.`;
  const room = Math.floor(cash / 1.05);
  if (room < LEAST) return `You have ${money(cash)} of play money left, and that is too little. Cash out a card first.`;
  if (usd > room && room < MOST) return `You have ${money(cash)} of play money left. Put in ${money(room)} or less.`;
  return usd > MOST ? `The most at a time is ${money(MOST)}.` : '';
}

const told = text => Object.assign(new Error(text), { told: true });
const money = usd => dollars(Math.max(0, usd)).replace(/\.00$/, '');
const size = n => n.toLocaleString('en', n < 1000 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 0 });
const changed = (number, what) => dispatchEvent(new CustomEvent('cairn:changed', { detail: { number, what } }));
const receipt = ({ explorer }, hash) => /^https:\/\//.test(explorer) ? `<p><a class="invest-link" href="${esc(`${explorer}/tx/${hash}`)}" target="_blank" rel="noopener">See the order on Stellar</a></p>` : '';
// Assets and how much of each, written like the slab of a card. `parts` is [{ id, amount }].
const list = (parts, mix, { asset }) => `<ul class="invest-parts${parts.length > 4 ? ' invest-parts--many' : ''}">${[...parts].sort((a, b) => mix[b.id] - mix[a.id])
  .map(({ id, amount }) => `<li>${coin(id)}<b>${esc(asset(id).ticker)}</b><span>${esc(asset(id).name)}</span><b>${size(amount)}</b></li>`).join('')}</ul>`;
const picks = (label, choices) => `<div class="invest-picks" role="group" aria-label="${label}">${choices.map(([value, text]) => `<button class="chip" type="button" value="${value}">${text}</button>`).join('')}</div>`;
const press = (form, value) => form.querySelectorAll('.invest-picks button').forEach(pick => pick.setAttribute('aria-pressed', Number(pick.value) === value));
// Everything a page shows about a holding, to see whether that is still true.
const shown = holding => holding ? [holding.shares, ...holding.waiting.map(({ id, amount }) => id + amount)].join() : '';
// When what had the focus is gone or blocked, it falls back to something around it. Only then `target` gets it.
const lead = target => { if (document.activeElement?.contains(target)) target.focus({ preventScroll: true }); };

// One order at a time, also with two tabs open: on Stellar the second one would only trip over the first.
const alone = job => navigator.locks ? navigator.locks.request('cairn.order', { ifAvailable: true }, lock => {
  if (!lock) throw told('Another order is still running, maybe in another tab. Try again when it is done.');
  return job();
}) : job();

// Runs one order from a form: blocks its buttons and fields, shows what is happening now, and says in words what went wrong.
async function order(form, job, wrong = 'bad') {
  const fields = form.querySelector('fieldset'), line = form.querySelector('.invest-say'), dialog = form.closest('dialog');
  // Nobody decides in half a second. That is the second half of a double click, and it was meant for the button that stood here before.
  if (fields.disabled || Date.now() - form.dataset.born < 500) return;
  const show = (look, text) => { line.className = `invest-say ${look}`; line.textContent = text; };
  const stay = event => event.preventDefault();
  fields.disabled = true; dialog?.toggleAttribute('data-busy', true); addEventListener('beforeunload', stay);
  try { await alone(() => job(text => show('busy', `${text} This can take 20 seconds.`))); } catch (error) {
    show(wrong, inWords(error));
    if (!form.isConnected) notice(inWords(error), true);
  }
  fields.disabled = false; dialog?.toggleAttribute('data-busy', false); removeEventListener('beforeunload', stay);
  if (form.isConnected) lead(form.querySelector('button:not([type]):enabled') ?? form.querySelector('input'));
}

let bought;           // the last order of this visit. The news about it stays in the box until somebody wants to put more in.

export async function investBox(el, { card, book }) {
  if (el.querySelector('fieldset:disabled')) return;
  if (bought?.number === card.number) { if (!el.querySelector('.invest-done')) thank(el, { card, book }); return; }
  const { net } = book, mine = net && me(), here = el.contains(document.activeElement);
  let held = null, asked;
  el.innerHTML = `<form class="tile invest" data-born="${Date.now()}" novalidate><fieldset>
    <div><h2 tabindex="-1">Put money in</h2><div class="invest-mine"></div></div>
    <div class="invest-amount"><label class="field"><span>How much</span><input inputmode="decimal" autocomplete="off" maxlength="8" aria-describedby="invest-hint" value="${amountProblem(25, mine?.cash) ? 10 : 25}"></label>
      ${picks('Amounts to pick', [10, 25, 100].map(n => [n, `$${n}`]))}<p id="invest-hint" role="status"></p></div>
    <div class="invest-buys"><h3></h3><div></div><p>Real prices from ${longDay(book.asOf)}.${net ? ' The test network has fixed prices of its own, so what you get can differ. The exchange takes a small cut on top.' : ''}</p></div>
    ${net ? `<button class="pebble"></button><div class="invest-foot"><p>${mine ? 'You can cash out or take the card apart on any day.' : 'The first time, you also get a play wallet in this browser, with about $1,000 of play money. There is no sign-up. Play money is worth nothing outside Cairn.'}</p><p class="invest-say" role="status"></p></div>`
      : '<p><b>Play money is not switched on yet.</b> When it is, this is where you put it in. <a href="/#waitlist">Join the waitlist</a></p>'}
  </fieldset></form>`;
  const form = el.firstElementChild, $ = selector => form.querySelector(selector), input = $('input'), hint = $('#invest-hint'), go = $('.pebble');

  function check() {
    const usd = amountOf(input.value), cash = net ? me()?.cash : undefined, problem = amountProblem(usd, cash);
    hint.textContent = problem || `From ${money(LEAST)} to ${money(MOST)} at a time.${cash === undefined ? '' : ` You have ${money(cash)} left.`}`;
    hint.className = problem && 'bad'; input.setAttribute('aria-invalid', Boolean(problem));
    press(form, usd);
    if (usd > 0) {
      $('h3').textContent = `What ${money(usd)} buys`;
      $('h3 + div').innerHTML = list(amounts(card.mix, book.assets, usd).map(({ id, tokens }) => ({ id, amount: tokens })), card.mix, book);
    }
    if (go) { go.disabled = Boolean(problem); go.textContent = usd >= LEAST ? `Put in ${money(usd)}` : 'Put money in'; }
  }
  function showHeld() {
    const { shares, worth, waiting = [] } = held ?? {}, button = (start, text) => `<button class="pebble pebble--quiet pebble--small" type="button" data-start="${start}">${text}</button>`;
    $('h2').textContent = shares ? `You hold ${money(worth)}` : 'Put money in';
    $('.invest-mine').innerHTML = (shares ? button('out', 'Cash out') + button('apart', 'Take it apart') : '')
      + (waiting.length ? `<p>Waiting for you: ${waiting.map(({ id, usd }) => `${money(usd)} of ${esc(book.asset(id).name)}`).join(' and ')}. <button class="textlink" type="button" data-start="collect">Collect it</button></p>` : '');
    $('.field span').textContent = shares ? 'Put more in' : 'How much';
  }
  async function ask() {
    $('.invest-mine').innerHTML = '<p class="busy">Asking Stellar what you hold.</p>';
    try { held = await (await openWallet()).holding(card.basket); showHeld(); check(); } catch (error) {
      $('.invest-mine').innerHTML = `<p>${esc(inWords(error))} <button class="textlink" type="button" data-again>Ask again</button></p>`;
    }
  }

  input.addEventListener('input', check);
  form.addEventListener('click', ({ target }) => {
    if (target.closest('.invest-picks button')) { input.value = target.value; check(); }
    if (target.closest('[data-again]')) asked = ask();
    // By the time the dialog closes, the button that opened it can be gone.
    if (target.dataset.start) holdingSheet(held, { card, book, start: target.dataset.start }).addEventListener('close', () => lead(el.querySelector('h2')));
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const usd = amountOf(input.value);
    if (!net || amountProblem(usd, me()?.cash)) return;
    order(form, async say => {
      say(me() ? 'Opening your play wallet.' : 'Making your play wallet.');
      await asked;
      const wallet = await openWallet(), now = await wallet.holding(card.basket);
      // An answer that got lost, or another tab, can have changed what is held. Then nothing is sent before the visitor has seen that.
      if (shown(now) !== shown(held)) { held = now; showHeld(); throw told(`Nothing was sent, because you hold ${money(now?.worth ?? 0)} of this card by now. Press the button again to put in ${money(usd)}.`); }
      const problem = amountProblem(usd, me()?.cash);
      if (problem) { check(); throw told(problem); }
      const { hash, paid } = await wallet.buy(card, usd, say);
      bought = { number: card.number, usd, hash, cut: paid - usd, worth: (now?.worth ?? 0) + usd };
      thank(el, { card, book }, true);
      if (!el.isConnected) notice(`You put in ${money(usd)}.`);
      changed(card.number, 'bought');
    });
  });
  check();
  if (here) $('h2').focus({ preventScroll: true });
  if (mine) await (asked = ask());
}

// Somebody holds this card now. `fresh` plays the one big moment: the stones land on each other, and then the card starts to shine.
function thank(el, { card, book }, fresh = false) {
  const { usd, cut, worth, hash } = bought;
  el.innerHTML = `<div class="tile invest-done${fresh ? ' is-fresh' : ''}">
    ${cardHTML({ ...card, people: null }, book.assets, { tag: 'div', held: true, eager: true, attrs: 'aria-hidden="true"' })}
    <h2 tabindex="-1">You hold ${money(worth)} of <bdi>${esc(card.name)}</bdi>.</h2>
    <p>You put in ${money(usd)}.${cut >= .01 ? ` The exchange took ${money(cut)} on top.` : ''} The card is on your shelf now, and you can take it apart on any day.</p>
    <p class="invest-next"><a class="pebble" href="/mine/">See it on your shelf</a> <button class="pebble pebble--quiet" type="button">Put more in</button></p>
    ${receipt(book.net, hash)}</div>`;
  const tile = el.firstElementChild, stones = [...tile.querySelectorAll('.stone')], step = Math.min(120, 560 / stones.length);
  stones.forEach((stone, i) => { stone.style.animationDelay = `${i * step}ms`; });
  tile.style.setProperty('--late', `${stones.length * step + 260}ms`);
  tile.querySelector('button').addEventListener('click', () => { bought = null; investBox(el, { card, book }); });
  if (fresh) { lead(tile.querySelector('h2')); tile.scrollIntoView({ block: 'nearest' }); }
}

export function holdingSheet(holding, { card, book, start }) {
  const { net } = book, { mix, worth, waiting, number, basket } = holding, name = `<bdi>${esc(card.name)}</bdi>`;
  const landed = got => `<p>${got.length > 1 ? 'These are' : 'This is'} in your play wallet now.</p>${list(got, mix, book)}`;
  const stays = (left, why) => left.length ? `<p>${why} It is still yours, and it waits here until you collect it.</p>${list(left, mix, book)}` : '';
  const job = {
    out: {
      title: `Cash out ${name}`, what: 'sold', run: 'sell',
      live: part => `<p>About ${money(worth * part)} comes back to your play money.</p>`,
      note: 'The exchange keeps a small cut of it. You see the exact sum afterwards.',
      go: part => `Cash out ${money(worth * part)}`,
      done({ got, left }, part) {
        const sold = worth * part - left.reduce((sum, { usd }) => sum + usd, 0), cut = sold - got;
        return [sold >= .01 ? `You cashed out ${money(sold)}.` : 'Nothing could be sold today.',
          (sold >= .01 ? `<p>${money(got)} is back in your play money.${cut >= .01 ? ` The exchange kept ${money(cut)}.` : ''}</p>` : '')
          + stays(left, 'This could not be sold, because its maker froze it or nobody buys it today.')];
      },
    },
    apart: {
      title: `Take ${name} apart`, what: 'apart', run: 'takeApart',
      intro: '<p>You get the assets themselves, not dollars. Do this when you want to keep them without the card.</p>',
      // What comes out was fixed when the card was made, at the network's own prices. Only the preview has none.
      live: part => `${list(Object.entries(mix).map(([id, percent]) => ({ id, amount: worth * part * percent / 100 / (net.tokens[id]?.usd ?? book.asset(id).price.usd) })), mix, book)}`,
      note: 'If the maker of one of these has frozen it, that part waits here and you can collect it later.',
      go: part => ({ .25: 'Take a quarter apart', .5: 'Take half apart' }[part] ?? 'Take it apart'),
      done: ({ got, left }, part) => [{ .25: 'You took a quarter apart.', .5: 'You took half apart.' }[part] ?? 'You took it apart.',
        (got.length ? landed(got) : '') + stays(left, 'This did not come out, because its maker froze it.')],
    },
    collect: {
      title: 'Collect what is waiting', what: 'collected', run: 'collect',
      live: () => `<p>This did not come out of ${name} with the rest, because its maker froze it or nobody bought it. It is still yours.</p>${list(waiting, mix, book)}`,
      note: 'If it is still frozen, it stays yours and you can try again another day.',
      go: () => 'Collect it',
      done: ({ got, left }) => ['You collected it.', landed(got) + stays(left, 'This is still frozen.')],
    },
  }[start];
  let part = 1;
  const dialog = sheet(`<h2>${job.title}</h2><form class="invest" data-born="${Date.now()}" novalidate><fieldset>${job.intro ?? ''}
      ${start !== 'collect' && worth >= LEAST ? picks('How much of it', [[.25, 'A quarter'], [.5, 'Half'], [1, 'All of it']]) : ''}
      <div class="invest-live"></div><button class="pebble"></button><div class="invest-foot"><p>${job.note}</p><p class="invest-say" role="status"></p></div></fieldset></form>`);
  const form = dialog.querySelector('form'), title = dialog.querySelector('h2');
  const draw = () => { press(form, part); form.querySelector('.invest-live').innerHTML = job.live(part); form.querySelector('.pebble').textContent = job.go(part); };
  draw();
  form.addEventListener('click', ({ target }) => { if (target.closest('.invest-picks button')) { part = Number(target.value); draw(); } });
  form.addEventListener('submit', event => {
    event.preventDefault();
    order(form, async say => {
      say('Opening your play wallet.');
      const wallet = await openWallet(), now = await wallet.holding(basket);
      if (shown(now) !== shown(holding)) {
        dialog.close(); changed(number, 'stale');
        return notice('What you hold of this card has changed, maybe in another tab. Nothing was done. Look at the new numbers first.', true);
      }
      // With a pool in the card this takes several orders. When a later one fails, the earlier ones have changed what is held.
      const result = await wallet[job.run](now, say, part).catch(error => { changed(number, 'stale'); throw error; });
      if (start === 'collect' && !result.got.length) throw told('It is still frozen. It stays yours, so try again another day.');
      const [heading, html] = job.done(result, part);
      title.innerHTML = heading;
      form.outerHTML = `<div class="invest">${html}<p><button class="pebble" type="button">Close</button></p>${receipt(net, result.hash)}</div>`;
      dialog.querySelector('.invest .pebble').addEventListener('click', () => dialog.close());
      if (dialog.open) lead(title); else notice(title.textContent);
      changed(number, job.what);
    }, start === 'collect' ? '' : 'bad');
  });
  return dialog;
}
