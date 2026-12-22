import test from 'node:test';
import assert from 'node:assert/strict';
import { assets, dollars, samples, setWeight, toggleAsset, previewAmount } from '../public/examples.js';

function checkMix(mix) {
  assert.equal(Object.values(mix).reduce((sum, n) => sum + n, 0), 100);
  assert.ok(Object.values(mix).every(n => Number.isInteger(n) && n >= 1));
}

test('customizing a mix leaves the original unchanged and sliders always total 100%', () => {
  const initial = Object.freeze({ ...samples.summit.mix });
  let mix = setWeight(initial, 'apple', 40);
  assert.deepEqual(mix, { apple: 40, gold: 36, bitcoin: 24 });
  assert.deepEqual(initial, { apple: 50, gold: 30, bitcoin: 20 });
  for (const symbol of ['xlm', 'usdc', 'apple', 'bitcoin', 'gold']) {
    mix = toggleAsset(mix, symbol);
    checkMix(mix);
    for (const id of Object.keys(mix)) {
      assert.ok(Object.hasOwn(assets, id));
      for (const value of [1, 2, 33, 68, 97, 99, 100]) {
        mix = setWeight(mix, id, value);
        checkMix(mix);
      }
    }
  }
  assert.deepEqual(Object.keys(mix), ['xlm', 'usdc']);
  assert.deepEqual(toggleAsset(mix, 'xlm'), mix);
});

test('the sample split and share counts agree with the examples', () => {
  assert.deepEqual(previewAmount(samples.summit, '100'), {
    total: 100, shares: 10, amounts: { apple: 50, gold: 30, bitcoin: 20 },
  });
  for (const count of [1, 3, 5]) {
    const quote = previewAmount(samples.everyday, String(count));
    assert.equal(quote.shares, count);
    assert.deepEqual(quote.amounts, { xlm: count * 0.5, usdc: count * 0.5 });
  }
});

test('allocations reconcile to the cent, including tiny amounts and rounding ties', () => {
  for (const preset of Object.values(samples)) {
    for (const raw of ['0.01', '.03', '2.99', '25', '90.55', '98123.98', '100000']) {
      const { amounts, total } = previewAmount(preset, raw);
      const cents = Object.values(amounts).reduce((sum, n) => sum + Math.round(n * 100), 0);
      assert.equal(cents, Math.round(total * 100));
    }
  }
});

test('amounts typed the way the page displays them are accepted', () => {
  for (const [raw, total] of [['1,000', 1000], ['$1,000', 1000], ['$ 25', 25], ['100,000.00', 100000]]) {
    assert.equal(previewAmount(samples.summit, raw)?.total, total, raw);
  }
  for (const raw of ['1,5', '10,00', '1,0000', ',100', '$', '$-5', '1,000,000']) {
    assert.equal(previewAmount(samples.summit, raw), null, raw);
  }
});

test('dollar amounts show no cents or both cent digits', () => {
  assert.deepEqual([0, 5, 1000, 12.5, 7.05, 49999.99].map(dollars),
    ['$0', '$5', '$1,000', '$12.50', '$7.05', '$49,999.99']);
});

test('invalid amounts never produce an investment illustration', () => {
  for (const raw of ['0', '-5', '1e3', 'Infinity', '', '1.222', '100000.01', 'hello', '.']) {
    assert.equal(previewAmount(samples.summit, raw), null);
  }
});
