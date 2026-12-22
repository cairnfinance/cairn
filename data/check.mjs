// Fails if anything in public/data/assets.json or public/data/history.json is missing, out of range or does not add up.
//   node data/check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { worstFall as deepest } from '../public/basket.js';
import { assets as wanted, SHARE_AGE, SMALLEST_POOL } from './assets.mjs';
import { events as typed } from './events.mjs';

const DAY = 864e5;
const read = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url)));
const today = read('assets'), history = read('history'), { asOf, window, assets } = today, { from, to, series, events } = history;
const number = (n, low, high, what) => assert.ok(typeof n === 'number' && n >= low && n <= high, `${what} is ${n}, not between ${low} and ${high}`);
const day = (d, what, first = window.from, last = window.to) => assert.ok(/^\d{4}-\d\d-\d\d$/.test(d) && d >= first && d <= last, `${what} is ${d}, not a day from ${first} to ${last}`);
const apart = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY, at = (d) => apart(from, d);
const fields = (o, names, what) => assert.deepEqual(Object.keys(o), names.trim().split(/\s+/), `${what} does not have exactly the fields that docs/data.md lists`);
// Public words: no hype, no promises, no long dashes, no jargon, and nothing left over from the card game.
const words = (text, what) => {
  assert.ok(typeof text === 'string' && text.trim(), `${what} is empty`);
  assert.doesNotMatch(text, /[!—–]|guarant|risk.free|undefined|null|NaN|1970|\b(vault|NAV|TVL|RWA|smart contract wallet|card|deck|storm|season|guardian|creature|game|attack|defence)s?\b/i, what);
};
const links = (list, what) => assert.ok(list.length && list.every((url) => url.startsWith('https://')), `${what} needs links that start with https://`);

fields(today, 'asOf window assets', 'assets.json'); fields(history, 'from to series events', 'history.json');
assert.ok(Date.parse(asOf) <= Date.now(), 'asOf is not a time, or it is in the future');
number(apart(window.from, window.to), 1825, 1826, 'the length of the five years in days');
assert.deepEqual([from, to], ['2022-05-01', window.to], 'the days that history.json covers');
assert.deepEqual(assets.map((a) => a.id), wanted.map((a) => a.id), 'the list of assets is not the one in assets.mjs');

for (const a of assets) {
  const { shares, pair } = wanted.find((w) => w.id === a.id), { year, worstFall, sell1000, sell10000, holders, yearlyPct, insideUsd } = a.facts, locked = a.status === 'locked';
  fields(a, `id kind ticker name by ${pair ? 'pair' : ''} status lockedReason issuer contract freeze ${shares ? '' : 'price'} good risk facts history sources`, a.id);
  fields(a.facts, `year worstFall yearlyPct sell1000 sell10000 holders ${pair ? 'insideUsd' : ''}`, `${a.id} facts`);
  assert.equal(a.kind, pair ? 'pool' : 'asset', `${a.id} kind`); assert.deepEqual(a.pair, pair, `${a.id} pair`);
  for (const key of ['ticker', 'name', 'good', 'risk']) words(a[key], `${a.id} ${key}`);
  if (a.issuer) words(a.by, `${a.id} by`); else assert.equal(a.by, null, `${a.id} has nobody behind it on Stellar, so "by" must be empty`);
  for (const key of ['source', 'licence']) words(a.history[key], `${a.id} history ${key}`);
  if (a.history.standIn !== null) words(a.history.standIn, `${a.id} standIn`);
  links([...a.sources, a.history.url], `${a.id} sources`);
  assert.ok(['nobody', 'can-freeze', 'can-freeze-and-take-back'].includes(a.freeze), `${a.id} freeze is ${a.freeze}`);

  // The facts, each inside the five years. Prices of company shares are never newer than 30 days.
  const last = shares ? new Date(Date.parse(asOf) - SHARE_AGE * DAY).toISOString().slice(0, 10) : window.to;
  number(year.pct, -100, 10_000, `${a.id} year`); number(worstFall.pct, 0, 100, `${a.id} worstFall`);
  for (const d of [year.from, year.to]) day(d, `${a.id} year`, window.from, last);
  number(apart(year.to, last), 0, shares ? 1 : 0, `the days between the end of the year of ${a.id} and its last price`);
  number(apart(year.from, year.to), 365, 366, `the length of the year of ${a.id} in days`);
  if (worstFall.pct) { for (const d of [worstFall.from, worstFall.to]) day(d, `${a.id} worstFall`, window.from, last); assert.ok(worstFall.from < worstFall.to, `${a.id} worstFall runs backwards`); }
  else assert.deepEqual([worstFall.from, worstFall.to], [null, null], `${a.id} never fell, but worstFall has dates`);
  number(worstFall.pct, -year.pct - 0.1, 100, `${a.id} lost more in one year than in its worst fall, which`);
  if (yearlyPct !== null) number(yearlyPct, 0, 100, `${a.id} yearlyPct`);
  for (const [name, sale] of Object.entries({ sell1000, sell10000 })) {
    if (shares) assert.deepEqual(sale, { costPct: null, venue: null, checked: null }, `${a.id} ${name}`);
    else { number(sale.costPct, 0, 100, `${a.id} ${name}`); words(sale.venue, `${a.id} ${name} venue`); assert.ok(Date.parse(sale.checked) <= Date.parse(asOf), `${a.id} ${name} time`); }
  }

  // What is locked: company shares always, and a pool for as long as it holds too little money.
  assert.ok(locked || a.status === 'live', `${a.id} status is ${a.status}`);
  assert.equal(locked, Boolean(shares || (pair && insideUsd < SMALLEST_POOL)), `${a.id} should ${locked ? 'be live' : 'be locked'}`);
  if (locked) words(a.lockedReason, `${a.id} lockedReason`); else assert.equal(a.lockedReason, null, `${a.id} is live but has a lockedReason`);
  if (!shares) {
    number(a.price.usd, 1e-6, 1e6, `${a.id} price`); links([a.price.source], `${a.id} price`);
    assert.ok(Date.parse(a.price.checked) <= Date.parse(asOf), `${a.id} price time`);
    assert.match(a.contract, /^C[A-Z2-7]{55}$/, `${a.id} contract`);
    if (pair) number(insideUsd, 1, 1e12, `${a.id} insideUsd`); else number(holders, 1, 1e9, `${a.id} holders`);
  }

  // The facts and the daily prices tell the same story. A fall counts the lowest price of a day, so between closes it can only look smaller.
  const line = series[a.id];
  if (line) {
    number(year.pct - 100 * (line[at(year.to)] / line[at(year.from)] - 1), -0.1, 0.1, `${a.id} year, next to its daily prices,`);
    number(deepest(line).pct, 0, worstFall.pct + 0.1, `the deepest fall in the daily prices of ${a.id}`);
    number(a.price.usd / line.at(-1), 0.5, 2, `${a.id} price today, as a multiple of its last daily price,`);
  }
  if (pair) {
    const [x, y] = pair.map((id) => 1 + assets.find((b) => b.id === id).facts.year.pct / 100);
    number(year.pct - 100 * (Math.sqrt(x * y) - 1), -0.2, 0.2, `${a.id} year, next to its two halves,`);
  }
}

const live = assets.filter((a) => a.status === 'live').map((a) => a.id);
assert.deepEqual(Object.keys(series), live, 'history.json must hold every asset that is live and no other');
for (const id of live) {
  assert.equal(series[id].length, at(to) + 1, `${id} does not have one price for each day`);
  series[id].forEach((n, i) => {
    number(n, 1e-6, 1e6, `${id}, ${i} days in,`);
    assert.equal(n, Number(n.toPrecision(5)), `${id}, ${i} days in, has more than 5 digits`);
    // Nothing here has halved or doubled in one day so far. A broken source is more likely, so look before you widen this.
    if (i) number(n / series[id][i - 1], 0.5, 2, `the change of ${id} in one day, ${i} days in,`);
  });
}
// A pool is worth twice the square root of its two sides multiplied, so its prices can be worked out again from theirs.
for (const p of wanted.filter((w) => w.pair && live.includes(w.id))) series[p.id].forEach((n, i) => number(n / (2 * Math.sqrt(series[p.pair[0]][i] * series[p.pair[1]][i])), 0.9998, 1.0002, `${p.id}, ${i} days in, next to its two sides,`));

assert.deepEqual(events, typed, 'history.json does not have the events in events.mjs');
assert.equal(new Set(events.map((e) => e.id)).size, events.length, 'two events share an id');
number(events.length, 6, 12, 'the number of events');
events.forEach((e, i) => {
  fields(e, 'id name from to what source', e.id);
  words(e.name, `${e.id} name`); words(e.what, `${e.id} what`); links([e.source], e.id);
  for (const d of [e.from, e.to]) day(d, e.id, from, to);
  number(apart(e.from, e.to) + 1, 5, 60, `the length of ${e.id} in days`);
  if (i) assert.ok(events[i - 1].from <= e.from, `${e.id} is out of order`);
  const moves = live.flatMap((id) => series[id].slice(at(e.from), at(e.to) + 1).map((n, _, part) => n / part[0]));
  assert.ok(Math.min(...moves) < 0.9 || Math.max(...moves) > 1.2, `nothing fell 10% or rose 20% during ${e.id}`);
});
// Our words say "87 cents in March 2023" in two places, so the prices must too.
const { pct, to: lowest } = assets.find((a) => a.id === 'usdc').facts.worstFall;
assert.deepEqual([Math.floor(100 - pct), lowest], [87, '2023-03-11'], 'the lowest USDC in cents, and its day');

console.log(`All good: ${assets.length} assets (${live.length} live), ${at(to) + 1} days of prices and ${events.length} events, made ${asOf}.`);
