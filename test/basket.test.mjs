import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX, decode, encode, even, isMix, loadShelf, saveShelf, setWeight, toggle } from '../public/basket.js';

const { assets } = JSON.parse(readFileSync(new URL('../public/data/assets.json', import.meta.url)));
const live = assets.filter(asset => asset.status === 'live').map(asset => asset.id), locked = assets.find(asset => asset.status !== 'live').id;

test('percentages stay whole and above zero, add up to 100, and a locked one never moves', () => {
  let seed = 7;
  const dice = n => (seed = seed * 48271 % 2147483647) % n;   // the same walk every time, so a failure can be repeated
  for (let round = 0, mix = {}; round < 4000; round++) {
    const ids = Object.keys(mix), id = live[dice(live.length)], kept = ids.filter(() => !dice(3)), before = mix;
    const change = ids.includes(id) ? dice(4) : 3;
    mix = change === 0 ? even(mix, kept) : change < 3 ? setWeight(mix, id, dice(130) - 10, kept) : toggle(mix, id, kept);
    if (!Object.keys(mix).length) continue;                     // the last asset was taken out
    const story = JSON.stringify({ round, before, change, id, kept, mix });
    assert.ok(isMix(mix, assets), story);
    // With everything else locked, the one that changes has to fill what is left. Taking an asset out may need a locked one to grow.
    if (Object.hasOwn(mix, id) || kept.every(key => key === id)) for (const key of kept) if (key !== id) assert.equal(mix[key], before[key], story);
  }
});

test('a basket never holds more than eight assets, a locked asset or a broken percentage', () => {
  const full = live.slice(0, MAX).reduce((mix, id) => toggle(mix, id), {});
  assert.equal(Object.keys(full).length, MAX);
  assert.equal(toggle(full, live[MAX]), full, 'a ninth one stays out');
  for (const bad of [{}, null, { [locked]: 100 }, { gold: 100 }, { xlm: 99 }, { xlm: 101 }, { xlm: 100, usdc: 0 }, { xlm: 50.5, usdc: 49.5 }, { xlm: 150, usdc: -50 }, { xlm: '100' }]) {
    assert.ok(!isMix(bad, assets), JSON.stringify(bad));
  }
});

test('a link gives back exactly the mix that made it, and nothing else gets in', () => {
  for (const mix of [{ xlm: 100 }, { 'pool-xlm-usdc': 35, xlm: 40, usdc: 25 }]) assert.deepEqual(decode(encode(mix), assets), mix);
  for (const bad of ['', null, 'xlm', 'xlm-100.', 'xlm-60.xlm-40', 'xlm-1e2', 'constructor-100', '__proto__-100', 'xlm-040.usdc-060x', `${locked}-100`]) {
    assert.equal(decode(bad, assets), null, String(bad));
  }
});

test('a damaged or blocked storage never breaks the page', () => {
  const empty = { names: {}, held: {}, draft: null }, blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  for (const saved of [null, 'x{', '[]', 'null', '{"names":7,"held":null}']) assert.deepEqual(loadShelf({ getItem: () => saved }), empty, String(saved));
  assert.deepEqual(loadShelf(blocked), empty);
  saveShelf(empty, blocked);
});
