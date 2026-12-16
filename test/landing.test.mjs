import test from 'node:test';
import assert from 'node:assert/strict';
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

test('static preview has working section links, assets and a standalone form', async t => {
  const s = previewServer();
  await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  t.after(() => s.close());
  const url = 'http://127.0.0.1:' + s.address().port;
  const html = await (await fetch(url)).text();
  assert.match(html, /Next Testnet pilot coming soon/);
  assert.match(html, /No real investments or trades/);
  assert.match(html, /Three shares would give you 3 XLM and 1.5 USDC/);
  for (const amount of ['100', '10']) {
    assert.ok(html.includes('href="#baskets" data-mode="invest" data-amount="' + amount + '"'));
  }
  for (const number of [0, 1, 2]) {
    assert.ok(html.includes('aria-controls="step-' + number + '"'));
    assert.ok(html.includes('id="step-' + number + '"'));
    assert.ok(html.includes('data-scene="' + number + '"'));
  }
  assert.equal([...html.matchAll(/<form\b/g)].length, 1);
  assert.ok(html.indexOf('name="pilot"') < html.indexOf('type="submit"'));
  assert.ok(html.indexOf('name="beta"') < html.indexOf('type="submit"'));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'SVG and page anchor IDs must be unique');
  for (const action of ['create', 'invest', 'copy']) {
    assert.ok(html.includes('href="#baskets" data-mode="' + action + '"'));
    assert.ok(html.includes('data-mode="' + action + '" aria-pressed='));
  }
  assert.match(html, /action="\/api\/waitlist"/);
  assert.ok([...html.matchAll(/href="#waitlist"/g)].length >= 3);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(html.includes('id="' + id + '"'), 'Missing section ' + id);
  }
  const assets = [...html.matchAll(/(?:src|href)="(\/(?!api\/)[^"]+)"/g)].map(match => match[1]);
  for (const file of new Set([...assets, '/examples.js', '/img/og.png', '/img/sky.webp', '/hand.js', '/fonts/jetbrainsmono.woff2'])) {
    assert.equal((await fetch(url + file)).status, 200, file);
  }
  for (const file of [
    '/testnet/', '/basket/0', '/.env', '/.git/config', '/lib/waitlist.mjs',
    '/docs/research/facilitator.md', '/docs/research/scorecard.html', '/docs/research/scoring.cjs',
  ]) {
    assert.equal((await fetch(url + file)).status, 404, file);
  }
  for (const method of ['POST', 'DELETE']) {
    const r = await fetch(url + '/api/waitlist', {
      method, headers: { Origin: url, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    assert.deepEqual(await r.json(), { ok: true });
  }
  for (const name of ['turn-1','turn-2','turn-3','turn-4','compact-1','compact-2']) {
    const frameSheet = await fetch(url + '/media/' + name + '.webp');
    assert.equal(frameSheet.status, 200);
    assert.equal(frameSheet.headers.get('content-type'), 'image/webp');
    const bytes = Buffer.from(await frameSheet.arrayBuffer());
    assert.equal(bytes.toString('ascii',8,12), 'WEBP');
  }
});
