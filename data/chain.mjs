// Asks a contract on Stellar a question. Nothing is signed or sent: a public server works out the answer and tells us.
// shortcut: data/pools.mjs carries its own copy of this reader. Merge the two when that file is next changed.
import assert from 'node:assert/strict';
import { get } from './fetch.mjs';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const int = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const long = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt.asUintN(64, n)); return b; };
// The 32 bytes behind an address. Pools keep their two tokens in the order of these bytes.
export const bytesOf = (address) => {
  let held = 0n;
  for (const c of address) held = (held << 5n) | BigInt(B32.indexOf(c));
  return Buffer.from(held.toString(16).padStart(70, '0'), 'hex').subarray(1, 33);
};
// The kinds of answer a question can carry with it.
export const yes = (flag) => Buffer.concat([int(0), int(Number(flag))]);
export const amount = (n) => Buffer.concat([int(10), long(n >> 64n), long(n)]);
export const huge = (n) => Buffer.concat([int(11), ...[192n, 128n, 64n, 0n].map((shift) => long(n >> shift))]);

function open(base64) {
  const b = Buffer.from(base64, 'base64');
  let at = 0;
  const u32 = () => b.readUInt32BE((at += 4) - 4), u64 = () => b.readBigUInt64BE((at += 8) - 8);
  const text = () => { const n = u32(), s = b.subarray(at, at + n).toString(); at += Math.ceil(n / 4) * 4; return s; };
  const value = () => {
    const type = u32();
    if (type === 1) return null;
    if (type === 0 || type === 3 || type === 4) return u32();
    if (type === 9 || type === 10) return BigInt.asIntN(128, (u64() << 64n) | u64());
    if (type === 11) return [u64(), u64(), u64(), u64()].reduce((all, part) => (all << 64n) | part);
    if (type === 14 || type === 15) return text();
    if (type === 16) return u32() ? Array.from({ length: u32() }, value) : [];
    if (type === 17) return u32() ? Object.fromEntries(Array.from({ length: u32() }, () => [value(), value()])) : {};
    throw new Error(`Stellar answered with a value type (${type}) this reader does not know`);
  };
  return value();
}

export async function ask(contract, question, ...details) {
  const name = Buffer.alloc(4 + Math.ceil(question.length / 4) * 4);
  name.writeUInt32BE(question.length); name.write(question, 4);
  const transaction = Buffer.concat([
    int(2), int(0), Buffer.alloc(32), int(100), int(0), int(1), int(0), int(0), // an empty account, a fee, no limits, no memo
    int(1), int(0), int(24), int(0), int(1), bytesOf(contract), name, int(details.length), ...details, int(0), int(0), int(0),
  ]).toString('base64');
  const { result, error } = await get('https://mainnet.sorobanrpc.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateTransaction', params: { transaction } }) });
  if (error || result.error) throw new Error(`${contract} could not answer ${question}: ${(error?.message ?? result.error).split('\n')[0]}`);
  return open(result.results[0].xdr);
}

// Self-check: a negative amount and a number wider than 128 bits both survive the round trip.
assert.equal(open(amount(-5n).toString('base64')), -5n);
assert.equal(open(huge(1n << 200n).toString('base64')), 1n << 200n);
