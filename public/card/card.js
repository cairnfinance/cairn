// One card: what is inside, how it would have done, and the place to put money in.
import { me, openBook, openWallet, rereadBook } from '/book.js';
import { cardHTML, coin, esc, people, tilt, who } from '/card.js';
import { dollars, frame, inWords, say, sheet } from '/frame.js';
import { investBox } from '/invest.js';
import { pastChart } from '/chart.js';
import { assetSheet } from '/asset.js';

const $ = selector => document.querySelector(selector), no = Number(new URLSearchParams(location.search).get('no'));
const DARK = ['xlm', 'xaum', 'btc', 'pool-xlm-usdc', 'pool-xlm-aqua'];     // in these scenes it is night, so the letters are light (also in card.css)
const CAN = { nobody: () => 'Nobody can freeze it.', 'can-freeze': maker => `${maker} can freeze it.`, 'can-freeze-and-take-back': maker => `${maker} can freeze it or take it back.` };
// Behind a pool are the exchange it is on and the makers of both halves.
const behind = ({ kind, by }) => kind === 'pool' ? 'The people behind this pool' : by ?? 'Its maker';
let held = false;

// The whole page stands in the place that is on the card. Its colours are there at once, and its picture follows.
function goTo(place) {
  document.body.dataset.place = place;
  if (DARK.includes(place)) Object.assign(document.body.dataset, { hour: 'night', tone: 'night' });
}

async function showCard(card, { assets }) {
  const box = document.createElement('div'), here = $('.one-card');
  box.innerHTML = cardHTML(card, assets, { tag: 'div', eager: true, attrs: 'role="img"' });
  const fresh = box.firstElementChild, scene = fresh.querySelector('.card__scene');
  goTo(/([\w-]+)\.webp/.exec(scene.src)[1]);
  // A card that already stands here stays until the pictures of the new one are ready, so nothing flickers.
  if (here.firstElementChild) await Promise.all([...box.querySelectorAll('img')].map(img => { img.decoding = 'sync'; return img.decode().catch(() => {}); }));
  fresh.classList.toggle('is-mine', held);
  here.replaceChildren(fresh);
  scene.decode().catch(() => {}).then(() => $('.one-place').classList.add('is-here'));
}

// What only Stellar knows, and what changes when somebody puts money in.
function showPeople({ maker, people: holders, worth }) {
  // Anybody can sign with any name, so the ends of the address stand next to it.
  $('.one-by').innerHTML = `Made by <a href="/cards/?by=${encodeURIComponent(maker.address ?? maker.name)}"><bdi>${esc(who(maker))}</bdi></a>${maker.name && maker.address ? ` (${who({ address: maker.address })})` : ''}.
    ${holders == null ? '' : `${people(holders)}${worth ? `, with ${dollars(worth).replace(/\.00$/, '')} of play money in it` : ''}.`}`;
}

// A card you hold shines. Without an answer from Stellar it just does not.
async function shine({ basket }) {
  if (!me()) return;
  const wallet = await openWallet().catch(() => null), holding = await wallet?.holding(basket).catch(() => undefined);
  if (holding === undefined) return;
  held = Boolean(holding?.shares);
  $('.one-card .card')?.classList.toggle('is-mine', held);
}

const sum = (mix, book, test) => Object.entries(mix).reduce((all, [id, percent]) => all + (test(book.asset(id).freeze) ? percent : 0), 0);
function freezing(mix, book) {
  const ids = Object.keys(mix), one = ids.length === 1, frozen = sum(mix, book, freeze => freeze !== 'nobody'), taken = sum(mix, book, freeze => freeze === 'can-freeze-and-take-back');
  if (!frozen) return 'Nobody can freeze any part of this card.';
  const makers = one ? behind(book.asset(ids[0])) : 'The makers of these assets', all = frozen === 100 ? 'all of this card' : `${frozen}% of this card`;
  return `${makers} can freeze ${all}${!taken ? '' : taken === frozen ? ' or take it back' : `, and can take ${taken}% of it back`}.${one ? '' : ' If one asset is frozen, you can still take out the rest.'}`;
}

function past({ year, fall }) {
  const money = n => `<b class="num">$${Math.round(100 + n)}</b>`;
  return `If you had put $100 in this mix a year ago, you would have ${money(year)} today. ${fall < .5 ? 'Its price has not dropped by a whole percent since May 2022.' : `In its worst fall since May 2022, $100 shrank to ${money(-fall)}.`}
    <span class="soft">That is today’s mix with real past prices. It says nothing about next year.</span>`;
}

async function share({ number, name }) {
  const url = `${location.origin}/card/?no=${number}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: name, url });
    await navigator.clipboard.writeText(url);
    say('Link copied. Paste it where you want to share this card.');
  } catch (error) {
    if (error.name !== 'AbortError') sheet(`<h2>Share this card</h2><label class="field" style="margin-top:1rem">Copy this link<input readonly value="${esc(url)}"></label>`).querySelector('input').select();
  }
}

function show(card, book) {
  const { name, number, mix } = card, long = [...name].length;
  document.title = `${name} on Cairn`;
  $('.one-words').innerHTML = `<h1 style="--fit:${long > 26 ? .6 : long > 16 ? .78 : 1}">${esc(name)}</h1>
    <p class="one-by"></p>
    <div class="one-invest" id="invest"></div>
    <p class="one-past">${past(card)}</p>
    <p class="one-do"><a class="pebble pebble--quiet pebble--small" href="/make/?from=${number}">Copy and change</a> <button class="pebble pebble--quiet pebble--small" type="button">Share</button></p>`;
  $('.one-do button').addEventListener('click', () => share(card));
  showPeople(card);
  investBox($('.one-invest'), { card, book });

  const parts = Object.entries(mix).sort((a, b) => b[1] - a[1]);
  $('[data-freeze]').textContent = freezing(mix, book);
  $('.one-parts').innerHTML = parts.map(([id, percent]) => {
    const asset = book.asset(id), { kind, ticker, name, good, freeze } = asset;
    return `<li><button class="one-part" type="button" data-id="${esc(id)}">
      <span class="one-stone" style="--big:${Math.max(.42, Math.sqrt(percent / parts[0][1])).toFixed(2)}"><img src="/art/stones/${esc(id)}.webp" alt="">${coin(id)}</span>
      <span class="one-name"><b>${kind === 'pool' ? 'Pool' : esc(ticker)}</b> ${esc(name.replace(/ pool$/, ''))}</span><span class="one-share">${percent}%</span>
      <span class="one-good">${esc(good)} <span>${esc(CAN[freeze](behind(asset)))}</span></span></button></li>`;
  }).join('');
  $('.one-parts').addEventListener('click', event => { const part = event.target.closest('.one-part'); if (part) assetSheet(part.dataset.id, book); });
  $('.one-slab').hidden = false;
  pastChart($('.one-chart'), { mix, history: book.history, assets: book.assets });

  // On a phone the place to put money in scrolls away, so a button follows and leads back to it.
  if (book.net) new IntersectionObserver(([box]) => { $('.one-jump').hidden = box.isIntersecting; }).observe($('.one-invest'));
}

function tell(title, text, button) {
  $('.one-place').classList.add('is-here');
  $('.one-words').innerHTML = `<h1 style="--fit:.78">${title}</h1><p class="lead" role="status">${text}</p><p class="one-do">${button}</p>`;
}

async function start() {
  try {
    const book = await openBook(), card = book.card(no);
    if (!card) {
      const newest = book.cards[0]?.number;
      goTo('pool-usdc-eurc');
      return tell(Number.isSafeInteger(no) && no > 0 ? `There is no card No. ${no}` : 'This link names no card', newest ? `Every card has a number, and the newest one is No. ${newest}.` : 'Nobody has made a card yet.', '<a class="pebble" href="/cards/">See all cards</a>');
    }
    showCard(card, book);
    show(card, book);
    await shine(card);
  } catch (error) {
    tell('This card did not load', esc(inWords(error)), '<button class="pebble" type="button">Try again</button>');
    $('.one-do button').addEventListener('click', start);
  }
}

frame('cards'); tilt();
if (document.body.dataset.place) goTo(document.body.dataset.place);
start();

addEventListener('cairn:changed', async ({ detail: { what } }) => {
  if (!$('.one-by')) return;     // there is no card on this page
  // The light comes at once, because reading everything again can take seconds.
  if (what === 'bought') { held = true; $('.one-card .card')?.classList.add('is-mine', 'one-lit'); }
  try {
    const book = await rereadBook(), card = book.card(no);
    showPeople(card);
    investBox($('.one-invest'), { card, book });
    await Promise.allSettled(document.getAnimations().filter(one => one.animationName === 'one-light').map(one => one.finished));
    await showCard(card, book);
    await shine(card);
  } catch (error) { say(inWords(error), true); }
});
