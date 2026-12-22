import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { outcome, whoPutItForward } from '../public/circle.js';

const { orgs, network } = JSON.parse(readFileSync(new URL('../public/data/validators.json', import.meta.url)));
// Ledger 66132740, closed 2026-12-22T15:58:20Z, from https://horizon.stellar.org/ledgers/66132740
const HEADER = 'AAAAHtxURuppHx6KBaOhUU0E71OG+qFQRrt8Iy9Au+NePhHySn+P0LQCMgi85ek5EIhbf1u9DihQEyLgzg6mZMDfTksAAAAAayqeHAAAAAAAAAADAAABop55nqwAAAAAAsUlnka7dHFfp69mUW6kEQ18IpsXLwcYk6yphpesUysAAABA';

test('a real ledger names the organisation that put it forward', () => {
  assert.equal(whoPutItForward(HEADER, orgs)?.id, 'stellar');
  // The same signature in the older layout, which has no milliseconds.
  const old = Buffer.from(HEADER, 'base64');
  old.writeUInt32BE(1, 80);
  assert.equal(whoPutItForward(Buffer.concat([old.subarray(0, 84), old.subarray(92)]).toString('base64'), orgs)?.id, 'stellar');
});

test('a header that cannot be read lights nothing', () => {
  const basic = Buffer.from(HEADER, 'base64'); basic.writeUInt32BE(0, 80);
  for (const bad of ['', 'not base64 !', 'AAAA', HEADER.slice(0, 120), basic.toString('base64')]) assert.equal(whoPutItForward(bad, orgs), undefined);
  assert.equal(whoPutItForward(HEADER, orgs.filter(org => org.id !== 'stellar')), undefined);
});

test('the network runs while enough stones are awake, and stops one below that', () => {
  const total = orgs.filter(org => org.core).length, spare = total - network.mustAgree;
  for (let asleep = 0; asleep <= total; asleep++) assert.equal(outcome(asleep, total, network.mustAgree).runs, asleep <= spare);
  assert.match(outcome(3, 10, 7).text, /^Three are asleep\. 7 still agree/);
  assert.match(outcome(4, 10, 7).text, /^Four are asleep\. Only 6 are left and it takes 7/);
});
