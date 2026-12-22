// The stone that gives five cards, and the wall of all cards below it.
import { encode, toggle, usable } from '/basket.js';
import { me, openBook } from '/book.js';
import { cardLink, coin, esc, tilt, who } from '/card.js';
import { frame, inWords } from '/frame.js';
import { dealFan, makeGeode, pickFive } from '/pack.js';

frame('cards', 'midday'); tilt();
const $ = s => document.querySelector(s), { body } = document;
const names = new Intl.ListFormat('en-GB', { type: 'conjunction' });

// ---------------------------------------------------------------- the stone
const stage = $('[data-stage]'), lead = $('[data-lead]'), made = $('[data-made]'), fan = $('[data-fan]'), again = $('[data-again]');
const START = lead.textContent, LAST = 'cairn.stone.v1';
// All pictures of the hill share one camera. So the day can go dark around a cracked stone, and come back with the light.
$('.hill').insertAdjacentHTML('beforeend', '<picture class="cards-night"><source media="(max-aspect-ratio: 3/4)" srcset="/art/hill/night-tall.webp"><img src="/art/hill/night.webp" alt="" fetchpriority="low"></picture>');
const sky = state => Object.assign(body.dataset, { stone: state, hour: state === 2 ? 'night' : 'midday', tone: state === 2 ? 'night' : 'day' });

async function choose() {
  const { cards, assets } = await openBook(), others = cards.filter(({ maker }) => maker.address !== me()?.address);
  let last = [];
  try { last = JSON.parse(sessionStorage.getItem(LAST)) ?? []; } catch { /* private window */ }
  const hand = pickFive(others.length ? others : cards, last), draw = card => cardLink(card, assets, { down: true, eager: true });
  // Nobody sees this copy. It makes their pictures load while the stone is still being cracked.
  document.createElement('div').innerHTML = hand.map(draw).join('');
  return { hand, draw };
}

function newStone(words = START) {
  stage.classList.remove('is-open'); fan.innerHTML = ''; made.hidden = again.hidden = true; lead.hidden = false; lead.textContent = words; sky(0);
  let five;
  return makeGeode($('[data-room]'), {
    say(text, state) { lead.textContent = text; sky(state); if (state === 1) { five = choose(); five.catch(() => {}); } },
    onOpen: () => open(five),
  });
}

async function open(five) {
  sky(0); lead.textContent = 'Getting the cards.';
  let hand, draw;
  try { ({ hand, draw } = await five); } catch (error) { return newStone(inWords(error)).focus({ preventScroll: true }); }
  if (!book) load();
  try { sessionStorage.setItem(LAST, JSON.stringify(hand.map(card => card.number))); } catch { /* private window */ }
  stage.classList.add('is-open'); lead.hidden = true; made.hidden = again.hidden = false;
  made.textContent = hand.length ? `${names.format(new Set(hand.map(card => who(card.maker))))} made ${['', 'this card', 'these two cards', 'these three cards', 'these four cards', 'these five cards'][hand.length]}.` : 'Nobody has made a card yet, so this stone is empty.';
  made.classList.toggle('is-long', made.textContent.length > 70);
  made.focus({ preventScroll: true });
  if (hand.length) await dealFan(fan, hand, draw);
}
again.addEventListener('click', () => newStone().focus({ preventScroll: true }));

// ---------------------------------------------------------------- the wall
const STEP = 24, ORDER = { people: (a, b) => b.people - a.people, money: (a, b) => b.worth - a.worth, year: (a, b) => b.year - a.year, fall: (a, b) => a.fall - b.fall };
const form = $('[data-tools]'), { q, sort } = form.elements, note = $('[data-note]'), chips = $('[data-assets]'), count = $('[data-count]'), list = $('[data-list]'), none = $('[data-none]'), more = $('[data-more]');
const asked = new URLSearchParams(location.search), by = asked.get('by'), holds = new Set(asked.get('with')?.split('.')), tiles = new Map();
let book, found;

async function load() {
  none.hidden = true; list.innerHTML = '<li class="cards-ghost"></li>'.repeat(8);
  try { book = await openBook(); } catch (error) {
    list.innerHTML = ''; none.hidden = false;
    none.innerHTML = `<p>${esc(inWords(error))}</p><button class="pebble" type="button">Try again</button>`;
    none.querySelector('button').addEventListener('click', load);
    return;
  }
  const { assets, cards, net } = book, kept = assets.filter(usable);
  for (const id of holds) if (!kept.some(asset => asset.id === id)) holds.delete(id);
  // Without a network nobody holds anything yet, so there is nothing to sort by.
  if (!net) for (const option of sort.querySelectorAll('[value="people"], [value="money"]')) option.remove();
  q.value = asked.get('q') ?? ''; sort.value = asked.get('sort') ?? ''; if (sort.selectedIndex < 0) sort.value = '';
  chips.innerHTML = kept.map(({ id, ticker, name }) => `<button class="chip" type="button" value="${id}" aria-pressed="${holds.has(id)}" title="${esc(name)}">${coin(id)}${esc(ticker)}<span class="sr">, ${esc(name)}</span></button>`).join('');
  const maker = by && cards.find(card => mine(card))?.maker;
  if (by) { form.classList.add('is-by'); $('[data-title]').textContent = `Cards by ${maker ? who(maker) : 'this maker'}`; }
  note.hidden = !by && Boolean(net);
  note.innerHTML = `${by ? '<a href="/cards/#all">See everybody’s cards</a>' : ''} ${net ? '' : `These are the first ${cards.length} cards, all made by Cairn. When we open with play money, everybody can publish cards here. <a href="/#waitlist">Join the waitlist</a> to hear when.`}`;
  draw();
}

const mine = ({ maker }) => !by || by === maker.address || by === maker.name;
function draw() {
  if (!book) return;
  const words = q.value.trim().toLowerCase(), number = Number(/^(?:no\.?\s*|#)?(\d+)$/.exec(words)?.[1]), all = book.cards.filter(mine);
  found = all.filter(card => [...holds].every(id => Object.hasOwn(card.mix, id)) && (card.number === number || `${card.name}\n${who(card.maker)}`.toLowerCase().includes(words)));
  if (sort.value) found.sort(ORDER[sort.value]);
  list.replaceChildren(); add();

  const part = found.length < all.length, total = `${all.length.toLocaleString('en')} card${all.length === 1 ? '' : 's'}`;
  count.textContent = `${part ? `${found.length} of ` : ''}${total}${holds.size ? ` ${found.length === 1 ? 'holds' : 'hold'} ${names.format([...holds].map(id => book.asset(id).name))}` : ''}${sort.value === 'year' ? '. The past year says nothing about the next one.' : ''}`;
  none.hidden = found.length > 0;
  if (!found.length) {
    const change = [words && 'use a shorter word', holds.size && 'let go of an asset'].filter(Boolean).join(' or ');
    // Even shares of what was asked for, as a start on the page where cards are made.
    const mix = encode([...holds].reduce((mix, id) => toggle(mix, id), {}));
    none.innerHTML = all.length ? `<p>No card matches. You can ${change}${mix ? ', or make this card yourself' : ''}.</p><a class="pebble" href="/make/${mix && `?basket=${mix}`}">Make ${mix ? 'this' : 'a'} card</a>`
      : `<p>${by ? 'This maker has no cards.' : 'Nobody has made a card yet.'}</p><a class="pebble" href="/make/">Make a card</a>`;
  }

  const url = new URL(location);
  for (const [key, value] of [['q', q.value.trim()], ['sort', sort.value], ['with', [...holds].join('.')]]) value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
  history.replaceState(history.state, '', url);
}

// Tiles are kept, so their pictures do not blink when the order changes.
function tile(card) {
  if (!tiles.has(card.number)) tiles.set(card.number, Object.assign(document.createElement('li'), { innerHTML: cardLink(card, book.assets) }));
  return tiles.get(card.number);
}
function add() {
  const from = list.children.length;
  list.append(...found.slice(from, from + STEP).map(tile));
  const left = found.length - list.children.length;
  more.hidden = !left; more.firstElementChild.textContent = `Show ${Math.min(STEP, left)} more`;
  return list.children[from];
}

form.addEventListener('input', draw);
form.addEventListener('submit', event => { event.preventDefault(); q.blur(); });
chips.addEventListener('click', event => {
  const chip = event.target.closest('button');
  if (!chip) return;
  holds.delete(chip.value) || holds.add(chip.value);
  chip.setAttribute('aria-pressed', holds.has(chip.value)); draw();
});
more.addEventListener('click', event => { if (event.target.closest('button')) add().firstElementChild.focus({ preventScroll: true }); });

// ---------------------------------------------------------------- start
// The hill stays clear behind the stone. Its mist comes with the wall, which needs it to be easy to read.
const moved = () => { body.classList.toggle('is-moved', scrollY > 8); body.classList.toggle('is-low', scrollY > innerHeight / 4); };
addEventListener('scroll', moved, { passive: true }); moved();
// Somebody who follows a link to a part of the wall wants to see that, not the stone.
if (['by', 'q', 'sort', 'with'].some(key => asked.get(key)) && performance.getEntriesByType('navigation')[0].type === 'navigate') $('#all').scrollIntoView({ behavior: 'instant' });
newStone(); load();
