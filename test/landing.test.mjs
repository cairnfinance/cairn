import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { storeFromEnv, waitlistHandler } from '../lib/waitlist.mjs';
import { previewServer } from '../server.mjs';

const origin = 'https://cairnfinance.xyz';
const payload = { email: ' Pilot@Example.com ', pilotConsent: true };
const req = (body = payload, method = 'POST', site = origin) =>
  new Request(origin + '/api/waitlist', {
    method, headers: { Origin: site, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const kv = { KV_REST_API_URL: 'https://example.invalid', KV_REST_API_TOKEN: 'mock' };

test('signup stores only a normalized email, timestamp and permissions for 45 days', async () => {
  const calls = [];
  const handle = waitlistHandler({ put: (...args) => calls.push(args) }, () => new Date(0));
  const response = await handle(req({ ...payload, extra: 'discard' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(calls, [[{ email: 'pilot@example.com', pilotConsent: true, betaConsent: false,
    joinedAt: '1970-01-01T00:00:00.000Z' }, 45 * 86400]]);
});

test('the optional beta consent uses a longer expiry only when explicitly checked', async () => {
  const ttl = [];
  const handle = waitlistHandler({ put: (_, seconds) => ttl.push(seconds) });
  for (const betaConsent of [true, false, 'true']) await handle(req({ ...payload, betaConsent }));
  assert.deepEqual(ttl, [180, 45, 45].map(n => n * 86400));
});

test('invalid email, missing consent, cross-site requests and spam do not write', async () => {
  let count = 0;
  const handle = waitlistHandler({ put() { count++; }, remove() { count++; } });
  assert.equal((await handle(req({ ...payload, email: 'bad' }))).status, 400);
  assert.equal((await handle(req({ ...payload, pilotConsent: false }))).status, 400);
  assert.equal((await handle(req(payload, 'POST', 'https://elsewhere.example'))).status, 403);
  assert.equal((await handle(req(payload, 'DELETE', 'https://elsewhere.example'))).status, 403);
  assert.equal((await handle(req({ ...payload, website: 'autofill' }))).status, 200);
  assert.equal((await handle(req({ ...payload, extra: 'x'.repeat(2050) }))).status, 400);
  assert.equal(count, 0);
});

test('a missing or failing database cannot confirm a subscription', async () => {
  assert.equal(storeFromEnv({}), null);
  const failed = storeFromEnv(kv, async () => Response.json({ error: 'unavailable' }));
  for (const store of [null, failed]) {
    assert.equal((await waitlistHandler(store)(req())).status, 503);
    assert.equal((await waitlistHandler(store)(req(payload, 'DELETE'))).status, 503);
  }
});

test('duplicate emails use the same scoped key and removal is idempotent', async () => {
  const cmds = [];
  const store = storeFromEnv(kv, async (url, options) => {
    assert.equal(url, kv.KV_REST_API_URL);
    const args = JSON.parse(options.body);
    cmds.push(args);
    return Response.json({ result: args[0] === 'SET' ? 'OK' : 0 });
  });
  const handle = waitlistHandler(store);
  for (const method of ['POST','POST','DELETE','DELETE']) {
    const form = method === 'POST' ? payload : { email: 'pilot@example.com' };
    assert.equal((await handle(req(form, method))).status, 200);
  }
  assert.deepEqual(cmds.map(row => row[0]), ['SET','SET','DEL','DEL']);
  assert.match(cmds[0][1], /^cairn:pilot:v1:[0-9a-f]{64}$/);
  assert.equal(new Set(cmds.map(row => row[1])).size, 1);
  assert.deepEqual(cmds[0].slice(-2), ['EX', 45 * 86400]);
});

const text = html => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
// Words that would make a basket of assets sound like a game or a sure thing. docs/product.md has the whole list.
const banned = /[!—–]|\b(decks?|gacha|pok[eé]mon|nfts?|rewards?|airdrops?|rare|passive income|risk.free|guarante\w*|vaults?|rwas?)\b/i;

test('every page has working links, files, modules and plain words', async t => {
  const s = previewServer();
  await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  t.after(() => s.close());
  const url = 'http://127.0.0.1:' + s.address().port;
  const get = async path => { const r = await fetch(url + path); assert.equal(r.status, 200, path); return r; };
  const pages = {}, files = new Set(['/img/og.jpg', '/art/back.svg']);
  for (const path of ['/', '/cards/', '/card/', '/make/', '/mine/']) {
    const html = pages[path] = await (await get(path)).text();
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, path + ' repeats an id');
    for (const [, id] of html.matchAll(/aria-labelledby="([^"]+)"/g)) assert.ok(ids.includes(id), path + ' has no label ' + id);
    for (const [, file] of html.matchAll(/(?:src|srcset|href|action)="(\/(?!api\/|\/)[^"#?]+)/g)) files.add(file);
    // The box that puts money in is written by its script, so its own link is the one exception.
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id) || id === 'invest', path + ' has no section ' + id);
    assert.doesNotMatch(text(html), banned, path);
  }
  for (const file of files) {
    const body = await (await get(file)).text();
    // Modules, and scripts that only load when they are needed.
    if (file.endsWith('.js') && !file.startsWith('/vendor/')) for (const [, from] of body.matchAll(/'(\/[\w./-]+\.js)'/g)) files.add(from);
    if (file.endsWith('.css')) for (const [, asset] of body.matchAll(/url\((\/[^)]+)\)/g)) files.add(asset);
  }
  // Pictures whose names are put together in a script.
  const { assets } = JSON.parse(await readFile(new URL('../public/data/assets.json', import.meta.url)));
  for (const { id, status } of assets) {
    for (const one of id.startsWith('pool-') ? id.slice(5).split('-') : [id]) await get(`/art/coins/${one}.svg`);
    if (status === 'live') for (const kind of ['stones', 'cards']) await get(`/art/${kind}/${id}.webp`);
  }

  const home = pages['/'];
  assert.equal([...home.matchAll(/<form\b[^>]*data-waitlist/g)].length, 1);
  assert.match(home, /action="\/api\/waitlist"/);
  for (const field of ['email', 'website', 'pilot', 'beta']) assert.ok(home.indexOf(`name="${field}"`) < home.indexOf('type="submit"'), field);
  for (const method of ['POST', 'DELETE']) {
    const r = await fetch(url + '/api/waitlist', {
      method, headers: { Origin: url, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    assert.deepEqual(await r.json(), { ok: true });
  }
  for (const file of [
    '/testnet/', '/basket/0', '/.env', '/.git/config', '/lib/waitlist.mjs', '/server.mjs', '/%2e%2e/server.mjs', '/data/%2e%2e/%2e%2e/package.json',
    '/..%2fpackage.json', '/private/hackathon-submission.md', '/docs/research/facilitator.md', '/docs/research/scorecard.html', '/docs/research/scoring.cjs',
  ]) assert.equal((await fetch(url + file)).status, 404, file);
});
