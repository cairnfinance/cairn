// Downloads for the asset data. Every failure throws with the address in it; nothing is ever filled in quietly.
import { inflateRawSync } from 'node:zlib';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

export const RAW = new URL('./raw/', import.meta.url);

export async function get(url, { as = 'json', tries = 3, ...init } = {}) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(45_000) });
      if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 160)}`);
      return as === 'json' ? await r.json() : as === 'text' ? await r.text() : Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (n >= tries) throw new Error(`Could not download ${url}: ${e.message}`);
      const busy = e.message.startsWith('HTTP 429'), wait = (busy ? 20 : 1.5) * n;
      if (busy) console.warn(`${new URL(url).host} says that we ask too often. Trying again in ${wait} seconds.`);
      await new Promise((ok) => setTimeout(ok, 1000 * wait));
    }
  }
}

// Reads one saved download, or makes it and saves it. `node data/build.mjs --fresh` ignores what is saved.
export async function saved(name, make) {
  const file = new URL(name, RAW);
  if (!process.argv.includes('--fresh')) {
    try { return await readFile(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const text = await make();
  await mkdir(RAW, { recursive: true });
  // Downloads run side by side, and one that fails stops the script. Renaming last means that it never leaves half a file behind.
  await writeFile(new URL(name + '.part', RAW), text);
  await rename(new URL(name + '.part', RAW), file);
  return text;
}

// Reads a zip through read(from, to), so the same code opens a small file in memory and picks single files out of a huge one online.
async function openZip(read, total) {
  const tail = await read(Math.max(0, total - 65_557), total - 1);
  const end = tail.lastIndexOf(Buffer.from('504b0506', 'hex')), far = tail.lastIndexOf(Buffer.from('504b0607', 'hex'));
  if (end < 0) throw new Error('Not a zip file: no index at the end');
  let size = tail.readUInt32LE(end + 12), at = tail.readUInt32LE(end + 16);
  if (at === 0xffffffff && far >= 0) {
    const pos = Number(tail.readBigUInt64LE(far + 8)), big = await read(pos, pos + 55);
    size = Number(big.readBigUInt64LE(40)); at = Number(big.readBigUInt64LE(48));
  }
  const dir = await read(at, at + size - 1), files = new Map();
  for (let p = 0; p < dir.length; ) {
    const n = dir.readUInt16LE(p + 28), x = dir.readUInt16LE(p + 30), c = dir.readUInt16LE(p + 32);
    let packed = dir.readUInt32LE(p + 20), start = dir.readUInt32LE(p + 42);
    for (let q = p + 46 + n; q < p + 46 + n + x; q += 4 + dir.readUInt16LE(q + 2)) { // field 1 holds sizes over 4 GB
      if (dir.readUInt16LE(q) !== 1) continue;
      let r = q + 4;
      if (dir.readUInt32LE(p + 24) === 0xffffffff) r += 8;
      if (packed === 0xffffffff) { packed = Number(dir.readBigUInt64LE(r)); r += 8; }
      if (start === 0xffffffff) start = Number(dir.readBigUInt64LE(r));
    }
    files.set(dir.toString('utf8', p + 46, p + 46 + n), { packed, start, method: dir.readUInt16LE(p + 10) });
    p += 46 + n + x + c;
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) throw new Error('The zip has no file called ' + name);
    const head = await read(f.start, f.start + 29), from = f.start + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const body = await read(from, from + f.packed - 1);
    return (f.method === 8 ? inflateRawSync(body) : body).toString('utf8');
  };
}

export async function unzip(url, name) {
  const all = await get(url, { as: 'bytes' });
  return (await openZip(async (a, b) => all.subarray(a, b + 1), all.length))(name);
}

// Kraken publishes its whole history as one 9.5 GB zip cut into parts. This downloads only the index and the files asked for.
const PARTS = 'https://assets.kraken.com/marketing/institutions/Kraken_OHLCVT_Full.zip.part0';
let kraken;
export async function krakenFile(name) {
  kraken ??= (async () => {
    const sizes = [];
    for (let p = 0; ; p++) {
      const r = await fetch(PARTS + p, { method: 'HEAD', signal: AbortSignal.timeout(45_000) });
      if (!r.ok) break;
      sizes.push(Number(r.headers.get('content-length')));
    }
    if (!sizes.length) throw new Error('Could not find the Kraken archive at ' + PARTS + '0');
    const part = sizes[0];
    return openZip(async (from, to) => {
      const out = [];
      for (let at = from, end; at <= to; at = end + 1) {
        const p = Math.floor(at / part);
        end = Math.min(to, (p + 1) * part - 1);
        const b = await get(PARTS + p, { as: 'bytes', headers: { range: `bytes=${at - p * part}-${end - p * part}` } });
        if (b.length !== end - at + 1) throw new Error('Kraken archive: a range came back the wrong size');
        out.push(b);
      }
      return Buffer.concat(out);
    }, sizes.reduce((a, b) => a + b));
  })();
  return (await kraken)(name);
}
