import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPANS, lookBack, scale } from '../public/chart.js';

const history = JSON.parse(readFileSync(new URL('../public/data/history.json', import.meta.url)));
const { series } = history, last = series.xlm.length - 1, near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} and ${b}`);
const dayOf = index => new Date(Date.parse(history.from) + index * 864e5);

test('every span ends on the last day and starts that many years before it', () => {
  const [year, three, all] = SPANS.map(([, , days]) => lookBack({ xlm: 100 }, history, days));
  // Cards count a year as 365 days, so leap years may move the first day by one.
  const ago = years => { const date = new Date(history.to); return date.setUTCFullYear(date.getUTCFullYear() - years); };
  for (const [years, { start }] of [[1, year], [3, three]]) assert.ok(Math.abs(dayOf(start) - ago(years)) <= 864e5, `${years}: ${dayOf(start)}`);
  assert.equal(all.start, 0);
  for (const { start, values } of [year, three, all]) { assert.equal(+dayOf(start + values.length - 1), Date.parse(history.to)); near(values[0], 100, 'the first day'); }
});

test('one asset does what its price did, and a mix is the sum of its parts', () => {
  const start = last - 365, grew = id => series[id][last] / series[id][start];
  near(lookBack({ xlm: 100 }, history, 365).values.at(-1), 100 * grew('xlm'), 'lumens');
  near(lookBack({ xlm: 60, xaum: 40 }, history, 365).values.at(-1), 60 * grew('xlm') + 40 * grew('xaum'), 'lumens and gold');
});

test('a basket that does not move is flat, has no fall and is not blown up by the scale', () => {
  const { values, fall } = lookBack({ xlm: 50, usdc: 50 }, { series: { xlm: Array(400).fill(.2), usdc: Array(400).fill(1) } }, 365);
  assert.ok(values.length === 366 && values.every(value => value === 100));
  assert.equal(fall.pct, 0);
  assert.deepEqual(scale(values), { low: 90, high: 110, step: 10 });
});

test('the scale holds every value, always shows the $100 line and has few lines', () => {
  for (const id of Object.keys(series)) for (const [, , days] of SPANS) {
    const { values } = lookBack({ [id]: 100 }, history, days), { low, high, step } = scale(values);
    assert.ok(low >= 0 && low <= Math.min(...values) && high >= Math.max(...values), id);
    assert.ok((100 - low) % step === 0 && (high - low) / step <= 5, `${id}: ${low} to ${high} by ${step}`);
  }
});

test('the marked fall is the deepest one there is', () => {
  const { values, fall } = lookBack({ xlm: 25, ustry: 75 }, history, 365);
  let deepest = 0;
  for (let from = 0; from < values.length; from++) for (let to = from; to < values.length; to++) deepest = Math.max(deepest, 100 * (1 - values[to] / values[from]));
  near(fall.pct, deepest, 'the depth');
  near(100 * (1 - values[fall.to] / values[fall.from]), deepest, 'the two marked days');
});
