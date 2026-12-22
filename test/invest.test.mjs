import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';

const site = path => new URL('../public' + path, import.meta.url).href;
module.registerHooks({ resolve: (name, context, next) => next(name.startsWith('/') ? site(name) : name, context) });
const { amountOf, amountProblem } = await import(site('/invest.js'));

test('an amount is read the way people type it, and nothing else becomes a number', () => {
  for (const [text, usd] of [['25', 25], ['$25', 25], [' 7.50 ', 7.5], ['25,50', 25.5], ['1,000', 1000], ['1,000.50', 1000.5], ['.5', .5]]) assert.equal(amountOf(text), usd, text);
  for (const text of ['', '.', '$', 'abc', '-5', '1e3', '7.505', '1.2.3', 'Infinity']) assert.ok(Number.isNaN(amountOf(text)), text);
});

test('an order is between $1 and $250, and leaves enough for the cut of the exchange', () => {
  assert.equal(amountProblem(1), ''); assert.equal(amountProblem(250), ''); assert.equal(amountProblem(250, 1140), '');
  assert.match(amountProblem(NaN), /^Type an amount/);
  assert.match(amountProblem(0), /smallest amount is \$1\./);
  assert.match(amountProblem(250.01, 1140), /most at a time is \$250\./);
  assert.equal(amountProblem(11, 12), '');
  assert.match(amountProblem(12, 12), /have \$12 of play money left\. Put in \$11 or less\./);
  assert.match(amountProblem(300, 12), /Put in \$11 or less\./);
  assert.match(amountProblem(1, .4), /have \$0\.40 of play money left, and that is too little/);
});
