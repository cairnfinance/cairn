import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import module from 'node:module';
import { by, cardHTML, cardLink, lay } from '../public/card.js';

const read = name => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url)));
const { assets } = read('assets'), address = 'G' + 'A'.repeat(55);
module.registerHooks({ resolve: (name, context, next) => next(name.startsWith('/') ? new URL('../public' + name, import.meta.url).href : name, context) });

test('whatever somebody calls a card or themselves, it stays text', () => {
  const nasty = `"><script>x()</script><img src=x onerror='x()'>&`;
  const card = { number: 7, name: nasty, look: 99, mix: { xlm: 60, usdc: 40 }, maker: { address, name: nasty }, manager: { address: 'other', name: nasty }, year: 1, fall: 2, people: 3 };
  for (const html of [cardHTML(card, assets), cardLink(card, assets)]) {
    assert.doesNotMatch(html, /<script|<img src=x|onerror='/);
    assert.equal(html.match(/<img /g).length, 3, 'one backdrop and two stones');
    assert.ok(html.includes('/art/cards/xlm.webp'), 'a backdrop that does not exist becomes the one of the biggest share');
  }
});

test('the biggest share lies at the bottom, every stone has a size, and the stack fits its place', () => {
  for (const mix of [{ xlm: 100 }, { usdc: 1, xlm: 99 }, { xaum: 5, xlm: 15, usdc: 80 }, Object.fromEntries(assets.slice(0, 8).map(({ id }, i) => [id, i ? 12 : 16]))]) {
    const stones = lay(mix, 74), shares = stones.map(stone => mix[stone.id]);
    assert.deepEqual(shares, [...shares].sort((a, b) => b - a));
    assert.ok(stones.every((stone, i) => stone.h > 1 && stone.w > 5 && (!i || stone.y > stones[i - 1].y)), JSON.stringify(stones));
    assert.ok(stones.at(-1).y + stones.at(-1).h <= 74 * 1.12, 'too tall');
  }
});

test('a card says who made it, and who runs it only when that is somebody else', () => {
  const asha = { address, name: 'Asha' };
  assert.equal(by({ maker: asha, manager: asha }), 'by Asha');
  assert.equal(by({ maker: asha, manager: { address: 'GMEI', name: 'Mei' } }), 'by Asha, run by Mei');
  assert.equal(by({ maker: { address, name: '' } }), 'by GAAA…AAAA');
  assert.equal(by({}), '');
});

test('a name is short enough for the contract and is not an address', async () => {
  const { nameProblem } = await import('/name.js');
  for (const fine of ['A', 'Mei', 'ரேணு', 'x'.repeat(32)]) assert.equal(nameProblem(fine), '', fine);
  for (const bad of ['', 'x'.repeat(33), 'é'.repeat(17), address]) assert.notEqual(nameProblem(bad), '', bad);
});

test('without a network the pages show the ready-made cards, and a broken file is not taken for that', async t => {
  let answers = { network: 404 };
  t.mock.method(globalThis, 'fetch', async path => {
    const name = /^\/data\/(\w+)\.json$/.exec(path)[1], status = answers[name] ?? 200;
    return new Response(status === 200 ? JSON.stringify(read(name)) : '', { status });
  });
  const { openBook, rereadBook } = await import('/book.js'), book = await openBook(), ready = read('baskets');
  assert.equal(book.net, null);
  assert.deepEqual(book.cards.map(card => card.number), ready.map((_, i) => ready.length - i), 'newest first');
  assert.equal(book.card('1').name, ready[0].name);
  assert.ok(book.cards.every(card => card.people === null && Number.isFinite(card.year) && card.fall > 0));
  answers = { network: 500 };
  await assert.rejects(rereadBook(), /network/);
  answers = { network: 404 };
  assert.equal((await openBook()).cards.length, ready.length, 'the next try works again');
});
