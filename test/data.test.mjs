import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { amounts, isMix, past } from '../public/basket.js';

const read = name => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url)));
const { assets } = read('assets'), { from, to, series } = read('history'), baskets = read('baskets');

test('the saved data is complete, in range and adds up', () => import('../data/check.mjs'));

test('every ready-made basket can really be held', () => {
  assert.ok(baskets.length);
  for (const { id, mix } of baskets) assert.ok(isMix(mix, assets), id);
});

test('every ready-made basket has a price today and a value on every day of the chart', () => {
  const last = (Date.parse(to) - Date.parse(from)) / 864e5;
  for (const { id, mix } of baskets) {
    const parts = amounts(mix, assets, 100), values = past(mix, series, 0, last);
    assert.equal(Math.round(100 * parts.reduce((sum, part) => sum + part.usd, 0)), 10_000, id);
    assert.ok(parts.every(part => part.tokens > 0 && Number.isFinite(part.tokens)), id);
    assert.ok(values.every(value => value > 0 && Number.isFinite(value)), id);
  }
});
