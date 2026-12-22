import { amounts, encode, past, setWeight, worstFall } from '/basket.js';
import { me, openBook } from '/book.js';
import { cardLink, coin, esc, lay, liveStack, signed, tilt, who } from '/card.js';
import { outcome, whoPutItForward } from '/circle.js';
import { dollars, longDay } from '/frame.js';
import { dealFan, makeGeode, pickFive } from '/pack.js';
import { makeWeather } from '/weather.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = n => Math.max(0, Math.min(1, n));
const ease = t => t * t * (3 - 2 * t);
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });

// ---------------------------------------------------------------- the sky follows the scroll
const layers = $$('.hill picture').slice(1).map(layer => ({ layer, first: $(`main [data-hour="${layer.dataset.hour}"]`) }));
const sections = $$('main > section');
const weather = makeWeather($('[data-weather]'));
const acts = {};                                   // section id -> what to draw for its progress, 0 to 1
let queued = false;

function draw() {
  queued = false;
  const high = innerHeight;
  for (const { layer, first } of layers) {
    const seen = ease(clamp((high * .92 - first.getBoundingClientRect().top) / (high * .7)));
    layer.style.opacity = seen; layer.style.visibility = seen ? 'visible' : 'hidden';
  }
  const here = sections.findLast(section => section.getBoundingClientRect().top < high * .5) ?? sections[0];
  Object.assign(document.body.dataset, { tone: here.dataset.tone, scene: here.id });
  weather(here.dataset.hour);
  const box = here.getBoundingClientRect();
  acts[here.id]?.(clamp(-box.top / Math.max(1, box.height - high)));
}
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
draw();
tilt();

// ---------------------------------------------------------------- crack a stone
const hero = $('#top'), hint = $('[data-hint]'), found = $('[data-found]'), firstWords = hint.textContent;
let book, hand, opened = false, failed = false;
// The day goes dark around a cracked stone, and comes back with the light.
const sky = state => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; document.body.dataset.stone = state; hero.dataset.tone = state === 2 ? 'night' : 'day'; queue(); };
makeGeode($('[data-stone]'), {
  say(text, state) { hint.textContent = text; sky(state); if (book) choose(); },
  onOpen() { sky(0); opened = true; if (book) deal(); else if (failed) start(); else hint.textContent = 'Getting the cards.'; },
});
const face = card => cardLink(card, book.assets, { down: true, eager: true });
function choose() {
  if (hand) return;
  const others = book.cards.filter(({ maker }) => maker.address !== me()?.address);
  hand = pickFive(others.length ? others : book.cards);
  document.createElement('div').innerHTML = hand.map(face).join('');      // nobody sees this copy, it only makes the pictures load early
}
function deal() {
  choose();
  const many = hand.length, makers = new Set(hand.map(({ maker }) => maker.address ?? maker.name)).size, title = found.querySelector('h2');
  title.textContent = many ? `${['', 'One card', 'Two cards', 'Three cards', 'Four cards', 'Five cards'][many]} by ${makers > 1 ? `${COUNT[makers]} people` : who(hand[0].maker)}.` : 'Nobody has made a card yet.';
  title.nextElementSibling.hidden = !many;
  found.hidden = false; hero.classList.add('is-found');
  title.focus({ preventScroll: true });
  if (many) dealFan(found.querySelector('.fan'), hand, face);
}

// ---------------------------------------------------------------- the card that the page tells about
const hill = $('[data-slab]').parentElement;
let stand, last;                                   // draws on the slab, and what it drew
function put(key, mix, options) {
  if (key === last) return false;
  last = key; stand(mix, options);
  return true;
}

function tell({ cards, assets, asset, asOf, history, net }) {
  for (const el of $$('[data-net]')) el.hidden = (el.dataset.net === 'yes') !== Boolean(net);
  // Two real cards beside the stone show what is in it: those most people hold, or two of our own.
  const popular = cards.filter(card => card.people).sort((a, b) => b.people - a.people), sides = popular.length > 1 ? popular : cards.filter(({ number }) => number === 4 || number === 1);
  $('[data-sides]').innerHTML = sides.slice(0, 2).map((card, i) => `<div class="hero__side" style="--x:${i ? 80 : 20}%;--way:${i ? 1 : -1};--lean:${i ? 5 : -5}deg">${cardLink(card, assets, { eager: true })}</div>`).join('');

  const card = cards.findLast(one => one.name === 'Seven Stones') ?? cards.at(-1);
  const parts = Object.entries(card.mix).sort((a, b) => b[1] - a[1]);
  stand = liveStack($('[data-slab]'), assets);

  // Midday. The stack grows stone by stone, then the card lands around it and three things are pointed at.
  const inside = $('[data-inside]'), points = [...inside.querySelectorAll('[data-points]')];
  $('[data-inside-words]').textContent = `This card is called ${card.name}, and it holds ${COUNT[parts.length]} ${parts.length === 1 ? 'thing' : 'things'}. Each stone is one of them, and the biggest share lies at the bottom.`;
  inside.insertAdjacentHTML('afterbegin', cardLink(card, assets, { eager: true }));
  const whole = inside.firstElementChild;
  // Where a part of the card is, next to the height of the card. offsetTop does not mind that the card may be moving.
  const where = name => {
    const part = whole.querySelector(`.card__${name}`); let top = 0;
    for (let el = part; el && el !== whole; el = el.offsetParent) top += el.offsetTop;
    return { from: 100 * top / whole.offsetHeight, high: 100 * part.offsetHeight / whole.offsetHeight };
  };
  acts.inside = progress => {
    const step = Math.min(parts.length + points.length, 1 + Math.floor(progress * (parts.length + points.length + .6)));
    if (!put(`inside ${step}`, Object.fromEntries(parts.slice(0, step)))) return;
    for (const stone of hill.querySelectorAll('.stone:not(:has(.share))')) {
      const id = stone.dataset.asset;
      stone.insertAdjacentHTML('beforeend', `<span class="share"><b>${card.mix[id]}%</b> ${esc(asset(id).name)}</span>`);
    }
    const now = Math.max(0, step - parts.length);
    $('[data-slab]').classList.toggle('is-growing', !now);
    inside.dataset.step = now;
    if (!now) return;
    for (const point of points) { const { from, high } = where(point.dataset.points); point.style.setProperty('--at', `${from + high * (high > 10 ? .3 : .5)}%`); }
    const { from, high } = where(points[now - 1].dataset.points), ring = inside.querySelector('.inside__ring').style;
    ring.setProperty('--from', `${from - .8}%`); ring.setProperty('--high', `${high + 1.6}%`);
  };

  // Midday. Sliders that push the stones. Every move starts from the mix as it was when the hand came down, so going back undoes it.
  let mix = { usdc: 40, xaum: 25, ustry: 20, xlm: 15 }, base = mix;
  const sliders = $('[data-sliders]'), beside = liveStack($('[data-stack]'), assets);
  sliders.innerHTML = Object.keys(mix).map(id => `<div class="slide"><label for="mix-${id}">${coin(id)}<b>${esc(asset(id).ticker)}</b> ${esc(asset(id).name)}</label><output for="mix-${id}"></output><input type="range" id="mix-${id}" name="${id}" min="1" max="${101 - Object.keys(mix).length}" style="--stone:url(/art/stones/${id}.webp)"></div>`).join('');
  const show = () => {
    for (const input of sliders.querySelectorAll('input')) {
      const share = mix[input.name];
      input.value = share; input.style.setProperty('--v', share); input.setAttribute('aria-valuetext', `${share}%`); input.previousElementSibling.textContent = `${share}%`;
    }
    $('[data-open]').href = `/make/?basket=${encode(mix)}`;
    beside(mix); queue();
  };
  sliders.addEventListener('input', event => { mix = setWeight(base, event.target.name, Number(event.target.value)); show(); });
  sliders.addEventListener('change', () => { base = mix; });
  acts.make = () => put(`make ${encode(mix)}`, mix);
  show();

  // Storm. Of the crashes with a name, the one that took this card down the furthest.
  const day = date => Math.round((Date.parse(date) - Date.parse(history.from)) / 864e5), date = number => longDay(Date.parse(history.from) + number * 864e5);
  const storms = history.events.map(event => { const from = day(event.from), to = day(event.to), worth = past(card.mix, history.series, from, to); return { ...event, from, to, worth, low: Math.min(...worth) }; });
  const storm = storms.reduce((a, b) => b.low < a.low ? b : a), days = storm.worth.length;
  const alone = Object.fromEntries(parts.map(([id]) => [id, past({ [id]: 100 }, history.series, storm.from, storm.to)]));
  const deepest = worstFall(past(card.mix, history.series, 0, history.series.xlm.length - 1));
  $('#storm-title').textContent = `${card.name} in its worst weeks.`;
  $('[data-storm-what]').textContent = `${storm.name}. ${storm.what}`;
  $('[data-storm-why]').textContent = `Of ${COUNT[storms.length] ?? storms.length} big moments since May 2022, this one hurt ${card.name} most.`;
  $('[data-storm-how]').textContent = 'The stack is exactly as tall as the card is worth. Keep scrolling, each step is a day.';
  $('[data-end]').textContent = `At its lowest, on ${date(storm.from + storm.worth.indexOf(storm.low))}, $25 in this card was worth ${dollars(25 * storm.low)}. Its deepest fall took longer: ${Math.round(deepest.pct)}% from ${date(deepest.from)} to ${date(deepest.to)}.`;
  const top = lay(card.mix, 74, () => 1).at(-1);
  hill.querySelector('.dayone').style.setProperty('--top', `${top.y + top.h}cqw`);
  acts.storm = progress => {
    const at = clamp((progress - .06) / .82) * (days - 1), now = Math.floor(at), between = values => values[now] + ((values[now + 1] ?? values[now]) - values[now]) * (at - now);
    const ratio = id => between(alone[id]), worth = between(storm.worth), move = Math.abs((storm.worth[now + 1] ?? storm.worth[now]) - storm.worth[now]);
    if (!put(`storm ${at.toFixed(2)}`, card.mix, { ratio, shake: at > 0 && at < days - 1 ? .35 + Math.min(2.4, move * 40) : 0 })) return;
    const weakest = parts.map(([id]) => id).reduce((a, b) => ratio(b) < ratio(a) ? b : a);
    $('[data-day]').textContent = `Day ${Math.round(at) + 1} of ${days}, ${date(storm.from + Math.round(at))}`;
    $('[data-change]').textContent = signed(100 * (worth - 1));
    $('[data-weakest]').textContent = at ? `${asset(weakest).name} alone: ${signed(100 * (ratio(weakest) - 1))}` : 'Calm so far.';
    $('#storm').classList.toggle('is-blowing', at > 0); $('#storm').classList.toggle('is-over', at >= days - 1);
  };

  // Golden hour and night. The whole card stands on the slab.
  acts.token = acts.circle = () => put('whole', card.mix);
  const size = new Intl.NumberFormat('en', { maximumSignificantDigits: 5 }), frozen = parts.map(([id]) => asset(id)).filter(one => one.freeze !== 'nobody').map(one => one.ticker);
  $('[data-receipt]').innerHTML = `<h3>$25 of ${esc(card.name)}</h3><ul>${amounts(card.mix, assets, 25).map(({ id, usd, tokens }) =>
    `<li><img src="/art/stones/${esc(id)}.webp" alt="" loading="lazy"><span><b>${size.format(tokens)} ${esc(asset(id).ticker)}</b><br>${esc(asset(id).name)}</span><em>${dollars(usd)}</em></li>`).join('')}</ul>
    <p>${net ? 'All of it is play money, on Stellar’s test network.' : 'Putting money in opens next, with play money on Stellar’s test network. <a href="#waitlist">Get the invitation</a>.'}</p>
    <p>At prices from ${longDay(asOf)}. ${frozen.length ? `The makers of ${list.format(frozen)} can freeze them.` : 'Nobody can freeze anything in this card.'}</p>`;
  Object.assign($('[data-card]'), { href: `/card/?no=${Number(card.number)}`, textContent: 'Open this card' });
}

async function start() {
  failed = false; hint.textContent = opened ? 'Getting the cards.' : firstWords;
  try { book = await openBook(); } catch {
    failed = true; $('[data-storm-how]').textContent = 'The prices did not load. You can try again at the top of the page.';
    hint.innerHTML = 'The cards did not load. Check your connection. <button class="textlink" type="button">Try again</button>';
    return hint.querySelector('button').addEventListener('click', start);
  }
  if (book.cards.length) tell(book);
  if (opened) deal();
  queue();
}
start();

// ---------------------------------------------------------------- the circle
const ring = $('[data-circle]'), line = $('[data-ledger]'), wake = $('[data-wake]');
let stream, silence;
function listen(core) {
  const quiet = () => { line.textContent = 'Stellar’s public server is not answering right now, so the stones stay dark.'; };
  line.textContent = 'Waiting for the next page.';
  silence = setTimeout(quiet, 20000);
  stream = new EventSource('https://horizon.stellar.org/ledgers?cursor=now');
  stream.onmessage = event => {
    let ledger; try { ledger = JSON.parse(event.data); } catch { return; }
    if (!ledger.sequence) return;
    clearTimeout(silence); silence = setTimeout(quiet, 20000);
    const org = whoPutItForward(ledger.header_xdr, core), stone = org && ring.children[core.indexOf(org)].firstElementChild;
    line.textContent = `Page ${ledger.sequence.toLocaleString('en')}${org ? `, put forward by ${org.name}` : ''}, with ${ledger.successful_transaction_count.toLocaleString('en')} transactions.`;
    for (const other of ring.querySelectorAll('.is-lit')) other.classList.remove('is-lit');
    if (stone?.getAttribute('aria-pressed') === 'false') stone.classList.add('is-lit');
  };
}
async function makeCircle() {
  const { orgs, network } = await fetch('/data/validators.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const core = orgs.filter(org => org.core), half = Math.ceil(core.length / 2);
  $('[data-circle-words]').textContent = `What you hold is a line in Stellar’s book. Every page of it is checked by ${core.length} known organisations, about every ${network.ledgerSeconds} seconds, and at least ${network.mustAgree} must agree. A stone glows when its organisation put the newest page forward. Nobody pays them for it, so there is nothing to stake.`;
  ring.innerHTML = core.map((org, i) => {
    // Half of them stand on each side, so the stack in the middle stays in view.
    const left = i < half, out = left ? half - 1 - i : i - half;
    return `<li style="--x:${(left ? -1 : 1) * (15 + out * 7.4)};--y:${(out * out * .62).toFixed(1)};--size:${(.8 + out * .1).toFixed(2)}"><button type="button" aria-pressed="false">
      <img src="/art/circle/${i % 7}-off.webp" alt="" width="260" height="420"><img src="/art/circle/${i % 7}.webp" alt="" width="260" height="420"><span></span></button></li>`;
  }).join('');
  core.forEach((org, i) => { ring.children[i].querySelector('span').textContent = org.name; });
  const show = () => {
    const asleep = ring.querySelectorAll('[aria-pressed="true"]').length, { runs, text } = outcome(asleep, core.length, network.mustAgree);
    $('[data-circle-say]').textContent = text; wake.hidden = !asleep;
    ring.classList.toggle('is-stopped', !runs); line.classList.toggle('is-off', !runs);
  };
  ring.addEventListener('click', event => {
    const stone = event.target.closest('button'); if (!stone) return;
    stone.setAttribute('aria-pressed', stone.getAttribute('aria-pressed') === 'false'); stone.classList.remove('is-lit'); show();
  });
  wake.addEventListener('click', () => { for (const stone of ring.querySelectorAll('button')) stone.setAttribute('aria-pressed', false); show(); ring.querySelector('button').focus(); });
  show();
  return core;
}
let circle, near;
new IntersectionObserver(async ([seen]) => {
  near = seen.isIntersecting;
  if (!near) { stream?.close(); stream = null; clearTimeout(silence); return; }
  const core = await (circle ??= makeCircle()).catch(() => { circle = null; line.textContent = 'The stones did not load. Scroll away and back to try again.'; });
  if (core && near && !stream) listen(core);
}, { rootMargin: '60% 0px' }).observe($('#circle'));
