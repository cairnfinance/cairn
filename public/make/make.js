// The workbench. A sentence, a slider and a typed number all move the same stack.
import { MAX, decode, encode, even, isMix, loadShelf, saveShelf, setWeight, split, toggle, usable } from '/basket.js';
import { facts, me, openBook, openWallet } from '/book.js';
import { PLACES, cardHTML, cardLink, coin, esc, liveStack, signed, stackHTML, tilt, who } from '/card.js';
import { frame, inWords, say, sheet } from '/frame.js';
import { assetSheet } from '/asset.js';
import { pastChart } from '/chart.js';
import { nameSheet } from '/name.js';

frame('make', 'morning'); tilt();
const $ = selector => document.querySelector(selector), has = (mix, id) => Object.hasOwn(mix, id), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bench = $('.make-bench'), title = $('.make-title'), line = $('.make-facts'), log = $('.make-log'), ideas = $('.make-ideas'), list = $('.make-list'), picker = $('[data-picker]'), wait = $('[data-wait]');
const input = $('#make-say'), send = $('.make-say .pebble'), hello = log.firstElementChild, hint = line.textContent, waiting = wait.innerHTML;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 1140px)'), finger = matchMedia('(pointer: coarse)');
const tell = text => { $('[data-tell]').textContent = text; }, listed = names => new Intl.ListFormat('en-GB').format(names);

/* ---------------------------------------------------------------- what is on the bench */

const BLANK = { mix: {}, locked: [], name: '', typed: false, look: 0, from: null };   // `typed`: a person chose the name, so the AI keeps off it
const steps = [];                                                                     // how the bench was before each change
let book, state = BLANK, picking = false, last = {}, held = false, chart, finishing;

// Quick changes with the same handle are one step for Undo: a whole drag, or five taps on the plus.
const goesOn = handle => Boolean(handle) && handle === last.handle && (held || Date.now() - last.at < 1000);
function change(next, handle) {
  const before = state;
  state = { ...state, ...next };
  state.locked = state.locked.filter(id => has(state.mix, id));
  if (same(before, state)) state = before;
  else {
    if (!goesOn(handle)) { steps.push(before); last = { handle, from: before }; }
    last.at = Date.now();
  }
  draw();
}
function undo() {
  while (same(steps.at(-1), state)) steps.pop();      // somebody dragged a stone away and back again
  if (steps.length) state = { ...steps.pop() };       // a copy, so that the Undo under an old answer does not take a later change for its own
  last = {}; draw(); tell('Undone.');
}

// Several new stones land one after the other, the biggest first.
let stack, onSlab = {}, falling;
function place(mix) {
  clearTimeout(falling);
  const fresh = Object.keys(mix).filter(id => !has(onSlab, id)).sort((a, b) => mix[b] - mix[a]), later = calm.matches ? [] : fresh.slice(1);
  onSlab = Object.fromEntries(Object.entries(mix).filter(([id]) => !later.includes(id)));
  stack(onSlab);
  if (later.length) falling = setTimeout(place, 150, mix);
}
function newStack() { stack = liveStack($('.make-stack'), book.assets, wide.matches ? 90 : 74); onSlab = {}; }

const rows = new Map();
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="make-shackle" d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3"/><rect x="5" y="11" width="14" height="10" rx="3.5"/></svg>';
function makeRow(id) {
  const name = esc(book.asset(id).name), row = document.createElement('li');
  row.className = 'make-part'; row.dataset.id = id; row.style.setProperty('--stone', `url(/art/stones/${id}.webp)`);
  row.innerHTML = `${coin(id)}<span class="make-part__name">${name}</span>
    <input class="make-slide" type="range" min="1" max="100" aria-label="${name}">
    <span class="make-step"><button class="make-tap" type="button" data-do="less" aria-label="1 less ${name}">−</button><span class="make-num num"><input inputmode="numeric" maxlength="3" autocomplete="off" aria-label="${name} in percent">%</span><button class="make-tap" type="button" data-do="more" aria-label="1 more ${name}">+</button></span>
    <button class="make-tap make-lock" type="button" data-do="lock" aria-label="Lock ${name}">${LOCK}</button>
    <button class="make-tap make-out" type="button" data-do="out" aria-label="Take out ${name}">×</button>`;
  rows.set(id, row);
  return row;
}

function draw() {
  const { mix, locked, name, from } = state, ids = Object.keys(mix), some = ids.length > 0, free = ids.filter(id => !locked.includes(id)).length;
  saveShelf({ ...loadShelf(), draft: some ? state : null });
  place(mix);

  if (some !== Boolean(title.firstElementChild)) title.innerHTML = some ? '<button type="button" data-do="name" title="Change the name"></button>' : 'Make a card';
  if (some) title.firstElementChild.textContent = name || 'No name yet';
  title.style.setProperty('--fit', name.length > 26 ? .56 : name.length > 15 ? .74 : 1);
  const { year, fall } = some ? facts(mix, book.history) : {};
  line.innerHTML = some ? `<span>Past year <b class="num">${signed(year)}</b></span> <span>Worst fall <b class="num">${signed(-fall)}</b></span>` : hint;

  for (const [id, row] of rows) if (!has(mix, id)) { row.remove(); rows.delete(id); }
  ids.forEach((id, i) => {
    const row = rows.get(id) ?? makeRow(id), [slide, number] = row.querySelectorAll('input'), kept = locked.includes(id);
    if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
    slide.value = mix[id]; slide.style.setProperty('--v', (mix[id] - 1) / 99);
    if (number !== document.activeElement) number.value = mix[id];
    // With nobody left to give or take, this share cannot move.
    for (const control of [slide, number, ...row.querySelectorAll('.make-step button')]) control.disabled = kept || free < 2;
    row.classList.toggle('is-locked', kept); row.querySelector('.make-lock').setAttribute('aria-pressed', kept);
  });

  $('#make-inside').textContent = !some ? 'Pick a first stone' : picking ? 'Add an asset' : 'What is inside';
  $('[data-inside]').hidden = !some || picking; picker.hidden = some && !picking; $('.make-done').hidden = !some;
  for (const button of picker.querySelectorAll('[data-do="pick"]')) button.firstChild.data = has(mix, button.closest('[data-id]').dataset.id) ? 'Take out' : 'Add';
  $('.make-from').hidden = !from;
  if (from) $('.make-from').innerHTML = `Copied from <a href="/card/?no=${Number(from.number)}">${esc(from.name)}</a> by ${esc(from.by)}.`;
  const add = $('[data-do="add"]');
  add.disabled = ids.length >= MAX; add.textContent = add.disabled ? `${MAX} is the most` : 'Add an asset';
  $('[data-do="even"]').disabled = free < 2; $('.make-head [data-do="undo"]').disabled = steps.every(step => same(step, state)); $('[data-do="finish"]').hidden = !some;

  $('.make-past').hidden = !some;
  if (some) chart ? chart.show(mix) : chart = pastChart($('.chart'), { mix, history: book.history, assets: book.assets });

  suggest(some);
  for (const { button, step } of answers) button.hidden = steps.at(-1) !== step;
  finishing?.();
}

/* ---------------------------------------------------------------- by hand */

// A drag counts from where it began, so a stone that comes back leaves all the others as they were.
const move = (id, value) => change({ mix: setWeight((goesOn(id) ? last.from : state).mix, id, value, state.locked) }, id);
list.addEventListener('pointerdown', ({ target }) => { if (target.matches('.make-slide')) { held = true; last = {}; } });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { held = false; });
list.addEventListener('input', ({ target }) => { if (/^\s*\d{1,3}\s*$/.test(target.value)) move(target.closest('li').dataset.id, Number(target.value)); });
// Whatever somebody typed, the field ends up saying what the share really is.
list.addEventListener('change', ({ target }) => { target.value = state.mix[target.closest('li').dataset.id]; });
list.addEventListener('focusin', ({ target }) => { if (target.matches('.make-num input')) target.select(); });

const GROUPS = { 'Dollars and euros': ['usdc', 'eurc'], 'Government bonds': ['ustry', 'cetes', 'tesouro'], Gold: ['xaum'], Crypto: ['xlm', 'btc', 'aqua'] }, REST = 'Shares and others';
const groupOf = ({ id, kind }) => kind === 'pool' ? 'Pools' : Object.keys(GROUPS).find(name => GROUPS[name].includes(id)) ?? REST;
function makePicker() {
  const item = asset => {
    const { id, name, ticker, good, lockedReason } = asset, open = usable(asset), { year, fall } = open ? facts({ [id]: 100 }, book.history) : {};
    return `<li class="make-pick" data-id="${esc(id)}">${open ? stackHTML({ [id]: 100 }, book.assets, 40) : coin(id)}<h4>${esc(name)} <span class="soft">${esc(ticker)}</span></h4>
      ${open ? `<button class="pebble pebble--quiet pebble--small" type="button" data-do="pick">Add<span class="sr"> ${esc(name)}</span></button>` : ''}
      ${open ? `<p class="make-pick__facts"><span>Past year <b class="num">${signed(year)}</b></span> <span>Worst fall <b class="num">${signed(-fall)}</b></span></p>` : ''}
      <p>${open ? esc(good) : `<b>You cannot add it.</b> ${esc(lockedReason)}`} <button class="textlink" type="button" data-do="about">More<span class="sr"> about ${esc(name)}</span></button></p></li>`;
  };
  picker.innerHTML = [...Object.keys(GROUPS), 'Pools', REST].map(group => {
    const found = book.assets.filter(asset => groupOf(asset) === group);
    return found.length ? `<h3>${group}</h3><ul>${found.map(item).join('')}</ul>` : '';
  }).join('') + '<p class="make-done"><button class="pebble pebble--small" type="button" data-do="done">Done</button></p>';
}

/* ---------------------------------------------------------------- the talk */

const IDEAS = { start: ['Something calm, with a little gold', 'Half bitcoin, half dollars', 'Bonds from three countries'], change: ['Make it calmer', 'Add some gold', 'What can go wrong with this mix?'] };
const lines = [], answers = [];      // what both have said, for the next question, and the Undo buttons of the changes
let asking = null;

function suggest(some) {
  const set = some ? 'change' : 'start';
  ideas.hidden = log.children.length > 1;
  if (ideas.dataset.set === set) return;
  ideas.dataset.set = set;
  ideas.innerHTML = IDEAS[set].map(text => `<button class="chip" type="button" data-do="idea">${text}</button>`).join('');
}
function bubble(html, className = '') {
  const el = document.createElement('div');
  el.className = `make-line ${className}`; el.innerHTML = html; log.append(el); el.scrollIntoView({ block: 'nearest' });
  return el;
}
function stopAsking() { asking?.abort(); asking = null; send.disabled = false; }

const parting = (before, after) => [...new Set([...Object.keys(after), ...Object.keys(before)])].map(id => [id, (after[id] ?? 0) - (before[id] ?? 0)]).filter(([, by]) => by);

async function ask(said) {
  const text = said.trim().slice(0, 500);
  if (!text || !book || asking) return;
  const mine = bubble(`<span class="sr">You: </span>${esc(text)}`, 'make-line--you'), call = asking = new AbortController();
  const thinking = bubble('<span class="busy">Thinking</span>'), some = Object.keys(state.mix).length > 0;
  const slow = setTimeout(() => { thinking.firstElementChild.textContent = 'Still thinking. This can take half a minute.'; }, 7000), late = setTimeout(() => call.abort(), 55000);
  input.value = ''; send.disabled = true; suggest(some);
  if (finger.matches) input.blur();                                                   // the keyboard would cover the stones
  if (document.activeElement !== input) log.focus({ preventScroll: true });           // the button that asked is gone or off by now
  try {
    const response = await fetch('/api/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: call.signal,
      body: JSON.stringify({ say: [...lines, { who: 'you', text }].slice(-9), mix: some ? state.mix : null }),
    });
    const answer = await response.json().catch(() => null);
    if (asking !== call) return;                                                      // somebody started over while it was thinking
    thinking.remove();
    if (!response.ok || !answer) return sorry(response.status, answer?.error, text, mine);
    answer.text ||= 'Done.';
    lines.push({ who: 'you', text }, { who: 'cairn', text: answer.text });
    follow(answer);
  } catch {
    if (asking === call) { thinking.remove(); sorry(0, '', text, mine); }
  } finally {
    clearTimeout(slow); clearTimeout(late);
    if (asking === call) stopAsking();
  }
}

// A locked stone stays as it is, also when the AI moves it. The others share the room that is left.
function around(mix) {
  const kept = Object.fromEntries(state.locked.map(id => [id, state.mix[id]])), room = 100 - Object.values(kept).reduce((sum, part) => sum + part, 0);
  const others = Object.keys(mix).filter(id => !has(kept, id)).sort((a, b) => mix[b] - mix[a]).slice(0, Math.min(room, MAX - state.locked.length));
  if (!others.length) return state.mix;
  const parts = split(others.map(id => mix[id]), room - others.length);
  return { ...kept, ...Object.fromEntries(others.map((id, i) => [id, parts[i] + 1])) };
}
function follow({ text, mix, name }) {
  const before = state.mix, stays = [];
  if (isMix(mix, book.assets)) {
    stays.push(...state.locked.filter(id => mix[id] !== before[id]).map(id => book.asset(id).name));
    const next = state.locked.length ? around(mix) : mix;
    picking = false;
    // The stones that were there keep their places in the list.
    change({ mix: Object.fromEntries([...Object.keys(before), ...Object.keys(next)].filter(id => has(next, id)).map(id => [id, next[id]])), ...(typeof name === 'string' && name && bytes(name) <= ROOM && !state.typed && { name }) });
  }
  const moved = parting(before, state.mix);
  const el = bubble(`<span class="sr">Cairn: </span>${esc(text)}${stays.length ? ` ${esc(listed(stays))} ${stays.length > 1 ? 'stay the same, because you locked them' : 'stays the same, because you locked it'}.` : ''}${moved.length ? `
    <ul class="make-moves">${moved.map(([id, by]) => `<li>${coin(id)}${esc(book.asset(id).name)} <b class="num">${by > 0 ? '+' : '−'}${Math.abs(by)}</b></li>`).join('')}</ul><button class="textlink" type="button" data-do="undo">Undo</button>` : ''}`);
  if (moved.length) answers.push({ button: el.lastElementChild, step: steps.at(-1) });
}

function sorry(status, error, text, mine) {
  const words = {
    0: 'That did not go through. Check your connection.', 503: 'The AI is not switched on yet. You can make the whole card with the stones.',
    429: error || 'That was a lot of questions for one day. Come back tomorrow.', 413: 'That is too long for me. Say it in fewer words.', 400: 'I could not read that. Say it in other words.',
  }[status] ?? 'No answer came back this time.';
  const el = bubble(`${esc(words)} ${status === 503 || status === 429 ? '<button class="textlink" type="button" data-do="hand">Pick stones</button>' : status === 413 || status === 400 ? '' : '<button class="textlink" type="button">Try again</button>'}`);
  if (status === 413 || status === 400) input.value ||= text;
  el.querySelector('button:not([data-do])')?.addEventListener('click', () => { el.remove(); mine.remove(); ask(text); });
}

$('.make-say').addEventListener('submit', event => { event.preventDefault(); ask(input.value); });
input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); ask(input.value); } });

/* ---------------------------------------------------------------- finishing */

const SCENES = ['Full moon', 'Sandy beach', 'Cold fjord', 'Flower meadow', 'Volcano', 'Green forest', 'Sunbeam in a cave', 'Lava field', 'Waterfall', 'Lake at dusk', 'Northern lights', 'Misty cliffs'];   // in the order of PLACES
const ROOM = 48, bytes = text => new TextEncoder().encode(text).length, tidy = text => text.trim().replace(/\s+/g, ' ');
function roomLeft(name) {
  const used = bytes(name), some = used === name.length ? '' : ' Letters like ä take 2, and हि takes 6.';
  return used > ROOM ? `Too long by ${used - ROOM}.${some}` : some ? `${used} of ${ROOM} used.${some}` : `Room for ${ROOM - used} more ${ROOM - used === 1 ? 'letter' : 'letters'}.`;
}

function finish(rename) {
  const { mix, look } = state, [[biggest]] = Object.entries(mix).sort((a, b) => b[1] - a[1]);
  const scene = (value, file, text) => `<label><input type="radio" name="look" value="${value}"${value === look ? ' checked' : ''}><img src="/art/cards/${file}.webp" alt="" loading="lazy">${text}</label>`;
  const dialog = sheet(`<h2>Finish the card</h2>
    <form class="make-finish" novalidate>
      <div class="make-proof"></div>
      <div class="make-form">
        <div class="field"><label for="make-name">Name</label><input id="make-name" name="name" autocomplete="off" aria-describedby="make-room"><span class="hint" id="make-room"></span></div>
        <fieldset class="make-looks"><legend>Backdrop</legend>
          ${scene(0, biggest, '<span>The one that goes with the biggest stone</span>')}
          <div>${SCENES.map((name, i) => scene(i + 1, PLACES[i], `<span class="sr">${name}</span>`)).join('')}</div>
        </fieldset>
        ${book.net ? `<p>Everybody can see a published card. Its number and its first mix stay forever.</p>
        <p class="bad" role="alert"></p><p class="busy" role="status" hidden></p>
        <button class="pebble">Publish the card</button>` : `<p>Publishing opens with the next test of Cairn. Until then your draft stays in this browser.</p>
        <p class="make-new__do"><a class="pebble" href="/#waitlist">Join the waitlist</a> <button class="pebble pebble--quiet" type="button" data-do="link">Share this mix</button></p>`}
      </div>
    </form>`, 'make-sheet');
  const form = dialog.querySelector('form'), field = form.elements.name, bad = form.querySelector('.bad');
  finishing = () => {
    const { mix, name, look } = state;
    if (field.value !== name) field.value = name;
    dialog.querySelector('.make-proof').innerHTML = cardHTML({ name: tidy(name) || 'No name yet', look, mix, maker: { name: me()?.name || 'you' }, ...facts(mix, book.history) }, book.assets, { tag: 'div', eager: true, attrs: 'role="img"' });
    dialog.querySelector('#make-room').textContent = roomLeft(tidy(name));
    field.setAttribute('aria-invalid', bytes(tidy(name)) > ROOM);
  };
  form.addEventListener('input', () => {
    if (bad) bad.textContent = '';
    change({ name: field.value, typed: Boolean(field.value.trim()), look: Number(form.elements.look.value) }, 'finish');
  });
  form.addEventListener('submit', event => { event.preventDefault(); if (book.net && !('busy' in dialog.dataset)) publish(dialog, form); });
  dialog.addEventListener('close', () => { finishing = null; });
  finishing();
  if (rename) field.select();
}

async function publish(dialog, form) {
  const { mix, look } = state, name = tidy(state.name), field = form.elements.name, bad = form.querySelector('.bad'), busy = form.querySelector('.busy'), button = form.querySelector('.pebble');
  bad.textContent = !name ? 'Give the card a name first.' : bytes(name) > ROOM ? 'That name is too long. Make it shorter.' : '';
  field.setAttribute('aria-invalid', Boolean(bad.textContent));
  if (bad.textContent) return field.focus();
  const work = on => { dialog.toggleAttribute('data-busy', on); busy.hidden = !on; button.hidden = on; for (const control of form.elements) control.disabled = on; };
  stopAsking(); work(true); busy.textContent = 'Opening your wallet.';
  try {
    const wallet = await openWallet();
    let { name: maker } = await wallet.me();
    // A busy dialog holds back Escape for every dialog, also for the one that asks for the name.
    if (!maker) { work(false); maker = await nameSheet(); work(true); }
    if (!maker) bad.textContent = 'Nothing is published yet. A card needs the name of its maker.';
    else {
      busy.textContent = 'Publishing the card.';
      const { number } = await wallet.publish({ name, look, mix }, text => { busy.textContent = text; });
      finishing = null; clear(); steps.length = 0; draw();
      return arrive(dialog, { number, name, look, mix, maker: { address: wallet.address, name: maker }, people: 0, ...facts(mix, book.history) });
    }
  } catch (error) { bad.textContent = inWords(error); }
  work(false); button.focus();
}

function arrive(dialog, card) {
  const title = dialog.querySelector('h2');
  title.textContent = `Published as card No. ${card.number}`;
  dialog.querySelector('form').outerHTML = `<div class="make-new">${cardLink(card, book.assets, { down: !calm.matches, eager: true })}
    <div><p>Everybody can see it now. Nobody holds it yet.</p>
    <p class="make-new__do"><a class="pebble" href="/card/?no=${card.number}">Put money in it</a> <button class="pebble pebble--quiet pebble--small" type="button" data-share>Share</button> <button class="pebble pebble--quiet pebble--small" type="button" data-again>Make another</button></p></div></div>`;
  delete dialog.dataset.busy; title.focus();
  dialog.querySelector('[data-share]').addEventListener('click', () => share(card.name, `/card/?no=${card.number}`));
  dialog.querySelector('[data-again]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => toTop($('#make-inside')));                    // the button that opened it is gone with the old card
  setTimeout(() => dialog.querySelector('.card').classList.remove('is-down'), 350);    // it arrives face down and turns over
}

async function share(title, path) {
  const url = location.origin + path;
  try {
    if (navigator.share && finger.matches) return await navigator.share({ title, url });
    await navigator.clipboard.writeText(url);
    say('Link copied. Paste it where you want to share it.');
  } catch (error) { if (error.name !== 'AbortError') say(`Copy this link: ${url}`, true); }
}

/* ---------------------------------------------------------------- buttons, keys and ways in */

function show(mode) {
  bench.dataset.mode = mode;
  for (const chip of document.querySelectorAll('.make-switch .chip')) chip.setAttribute('aria-pressed', chip.dataset.do === mode);
}
function toTop(target) { if (!wide.matches) scrollTo({ top: 0, behavior: 'instant' }); picker.scrollTop = 0; target?.focus({ preventScroll: true }); }
// An empty slab, and a talk that starts over too. Undo brings the stones back.
function clear() { stopAsking(); lines.length = answers.length = 0; log.replaceChildren(hello); picking = false; state = BLANK; }

const acts = {
  undo() { undo(); if (document.activeElement.closest?.('[hidden]') || document.activeElement === document.body) log.focus({ preventScroll: true }); },
  talk: () => { show('talk'); toTop(); },
  hand: () => { show('hand'); toTop($('#make-inside')); },
  idea: (id, button) => ask(button.textContent),
  add() { picking = true; draw(); toTop($('#make-inside')); },
  done() { picking = false; draw(); toTop($('[data-do="add"]:enabled') ?? $('#make-inside')); },
  less: id => move(id, state.mix[id] - 1),
  more: id => move(id, state.mix[id] + 1),
  lock: id => change({ locked: state.locked.includes(id) ? state.locked.filter(other => other !== id) : [...state.locked, id] }),
  even() { change({ mix: even(state.mix, state.locked) }); tell('All parts are even now.'); },
  about: id => assetSheet(id, book),
  pick(id) {
    const { mix, locked } = state, next = toggle(mix, id, locked), { name } = book.asset(id);
    if (next === mix) return say(Object.keys(mix).length < MAX ? 'Every stone inside is locked. Unlock one to make room.' : `A card holds up to ${MAX} assets. Take one out first.`);
    picking = true; change({ mix: next }); tell(has(next, id) ? `${name} is in, with ${next[id]}%.` : `${name} is out.`);
  },
  out(id) {
    const at = Object.keys(state.mix).indexOf(id), { name } = book.asset(id);
    change({ mix: toggle(state.mix, id, state.locked) }); tell(`${name} is out.`);
    (list.children[Math.min(at, list.children.length - 1)]?.querySelector('.make-out') ?? $('#make-inside')).focus();
  },
  restart() { const before = state; clear(); steps.push(before); last = {}; draw(); toTop($('#make-inside')); tell('The slab is empty.'); },
  name: () => finish(true),
  finish: () => finish(false),
  link: () => share('A mix on Cairn', `/make/?basket=${encode(state.mix)}`),
  load() { wait.innerHTML = waiting; load(); },
};
addEventListener('click', event => {
  const button = event.target.closest('[data-do]');
  if (button) acts[button.dataset.do](button.closest('[data-id]')?.dataset.id, button);
});
addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== 'z' || !steps.length || $('dialog[open]') || event.target.matches('textarea, input:not([type="range"])')) return;
  event.preventDefault(); undo();
});

// A saved mix or somebody's card can hold an asset that nobody can add now. The rest shares its part, and the page says so.
function clean(mix) {
  mix = Object(mix);
  const gone = Object.keys(mix).filter(id => !usable(book.asset(id)));
  for (const id of gone) mix = toggle(mix, id);
  if (gone.length) say(`Nobody can add ${listed(gone.map(id => book.asset(id)?.name ?? id))} right now, so ${gone.length > 1 ? 'they are' : 'it is'} left out.`);
  return isMix(mix, book.assets) ? mix : {};
}
function open() {
  const url = new URL(location), way = name => { const text = url.searchParams.get(name); url.searchParams.delete(name); return text; };
  const draft = Object(loadShelf().draft), from = way('from'), basket = way('basket'), said = way('ask');
  const bad = text => { saveShelf({ ...loadShelf(), draft }); say(text, true); };           // a bad link must not cost anybody the draft
  history.replaceState(null, '', url);                                                // opening this page again shows the draft, not the link
  state = { ...BLANK, ...draft, mix: clean(draft.mix) };
  if (!Object.keys(state.mix).length) state = BLANK;
  if (from !== null) {
    const card = book.card(from);
    change({ ...BLANK, ...(card && { mix: clean(card.mix), look: card.look, from: { number: card.number, name: card.name, by: who(card.maker) } }) });
    if (!card) bad('There is no card with that number. Here is an empty slab.');
  } else if (basket !== null) {
    const mix = decode(basket, book.assets);
    change({ ...BLANK, mix: mix ?? {} });
    if (!mix) bad('That link holds no mix we can open. Here is an empty slab.');
  } else if (said) change(BLANK);
  else draw();
  show(said || !Object.keys(state.mix).length ? 'talk' : 'hand');
  if (said) ask(said);
}

async function load() {
  try { book = await openBook(); } catch {
    wait.innerHTML = '<p>The assets did not load. Check your connection and try again.</p><p><button class="pebble pebble--small" type="button" data-do="load">Try again</button></p>';
    return;
  }
  wait.hidden = true; newStack(); makePicker(); open();
  wide.addEventListener('change', () => { newStack(); place(state.mix); });
  // On smaller screens the hill covers the top of the page, and everything else has to stop underneath it.
  new ResizeObserver(() => document.documentElement.style.setProperty('--band', `${$('.make-stage').offsetHeight + 14}px`)).observe($('.make-stage'));
}
load();
