import test from 'node:test';
import assert from 'node:assert/strict';
import { pickFive } from '../public/pack.js';

const card = (number, name, address = null) => ({ number, maker: { name, address } });
const numbers = hand => hand.map(one => one.number);
const makers = hand => new Set(hand.map(one => one.maker.address ?? one.maker.name)).size;

test('five different cards by five makers, and never the five of last time while there are others', () => {
  const crowd = Array.from({ length: 23 }, (_, i) => card(i + 1, i < 8 ? 'Cairn' : `Maker ${i % 12}`, i < 8 ? 'GCAIRN' : `G${i % 12}`));
  let last = [];
  for (let i = 0; i < 2000; i++) {
    const hand = pickFive(crowd, last);
    assert.equal(new Set(numbers(hand)).size, 5);
    assert.equal(makers(hand), 5);
    assert.ok(numbers(hand).every(n => !last.includes(n)), 'nothing from last time while others are left');
    last = numbers(hand);
  }
});

test('one maker with eight cards still gives five, and at least three of them are new', () => {
  const eight = Array.from({ length: 8 }, (_, i) => card(i + 1, 'Cairn'));
  let last = [];
  for (let i = 0; i < 2000; i++) {
    const hand = pickFive(eight, last);
    assert.equal(new Set(numbers(hand)).size, 5);
    if (last.length) assert.ok(numbers(hand).filter(n => !last.includes(n)).length === 3);
    last = numbers(hand);
  }
});

test('two makers: both are there', () => {
  for (let i = 0; i < 500; i++) assert.equal(makers(pickFive([...Array.from({ length: 200 }, (_, i) => card(i + 1, 'Busy')), card(201, 'Quiet')])), 2);
});

test('fewer than five cards, or none', () => {
  assert.equal(pickFive([card(1, 'A'), card(2, 'B')], [1, 2]).length, 2);
  assert.deepEqual(pickFive([]), []);
});

test('every card can come out', () => {
  const crowd = Array.from({ length: 23 }, (_, i) => card(i + 1, i < 8 ? 'Cairn' : `Maker ${i % 12}`)), seen = new Set();
  for (let i = 0; i < 600; i++) for (const n of numbers(pickFive(crowd))) seen.add(n);
  assert.equal(seen.size, 23);
});
