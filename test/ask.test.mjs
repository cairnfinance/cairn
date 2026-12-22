import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askHandler, limitFromEnv, modelFromEnv, rules, shape } from '../lib/ask.mjs';
import { previewServer } from '../server.mjs';

const origin = 'https://cairnfinance.xyz';
const asset = (id, status = 'live') => ({
  id, status, name: 'The ' + id, by: null, good: 'Good.', risk: 'Risk.', freeze: 'nobody',
  lockedReason: status === 'live' ? null : 'Nobody stands behind it.',
  facts: { year: { pct: 1 }, worstFall: { pct: 2 }, yearlyPct: null, sell1000: { costPct: 0 } },
});
const assets = [...['xlm', 'usdc', 'xaum', 'btc', 'eurc', 'ustry', 'cetes', 'tesouro', 'aqua'].map(id => asset(id)), asset('aapl', 'locked')];
const you = text => ({ who: 'you', text });
const ask = { say: [you('half lumens, half dollars')], mix: null };
const req = (body = ask, { site = origin, method = 'POST', type = 'application/json', ip = '203.0.113.7' } = {}) => new Request(origin + '/api/ask', {
  method, headers: { Origin: site, 'Content-Type': type, 'x-real-ip': ip },
  body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
});
const parts = mix => Object.entries(mix).map(([id, percent]) => ({ id, percent }));
// A model that gives the listed answers one after another, and remembers what it was asked.
function fake(...answers) {
  const asked = [];
  const model = async prompt => {
    asked.push(prompt);
    const { mix = {}, name = null, text = 'Done.' } = answers.shift();
    return { mix: Array.isArray(mix) ? mix : parts(mix), name, text };
  };
  return { asked, model };
}
const free = async () => {};
const send = async (model, body, options) => {
  const response = await askHandler(model, free, assets)(req(body, options));
  return { status: response.status, ...await response.json() };
};

test('a new basket comes back with a name, and only the known fields reach the model', async () => {
  const { asked, model } = fake({ mix: { xlm: 50, usdc: 50 }, name: 'First Light', text: 'Half and half — it can fall.' });
  const response = await askHandler(model, free, assets)(req({ ...ask, extra: 'x', say: [{ ...ask.say[0], extra: 'x' }] }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { text: 'Half and half, it can fall.', mix: { xlm: 50, usdc: 50 }, name: 'First Light' });
  const { spark, ...sent } = JSON.parse(asked[0]);
  assert.match(spark, /^[a-z]+$/);
  assert.deepEqual(sent, ask);
});

test('a question or an unchanged basket changes nothing', async () => {
  const mix = { xlm: 60, usdc: 40 }, body = { say: [you('hi'), { who: 'cairn', text: 'Hello.' }, you('what is this?')], mix };
  for (const answer of [{}, { mix: { usdc: 40, xlm: 60 }, name: 'Same Again' }]) {
    assert.deepEqual(await send(fake(answer).model, body), { status: 200, text: 'Done.', mix: null, name: null });
  }
  assert.deepEqual(await send(fake({ mix: { xlm: 30, usdc: 70 } }).model, body), { status: 200, text: 'Done.', mix: { xlm: 30, usdc: 70 }, name: null });
});

test('rounding is repaired, any other wrong basket is asked for once more', async () => {
  const thirds = fake({ mix: { xlm: 33, usdc: 33, xaum: 33 } });
  assert.deepEqual((await send(thirds.model)).mix, { xlm: 33, usdc: 34, xaum: 33 });
  assert.equal(thirds.asked.length, 1);

  const second = fake({ mix: { xlm: 70, usdc: 50 } }, { mix: { XLM: 58, usdc: 42 }, name: 'Two Coins' });
  assert.deepEqual(await send(second.model), { status: 200, text: 'Done.', mix: { xlm: 58, usdc: 42 }, name: 'Two Coins' });
  assert.match(second.asked[1], /"percent":70.*exactly 100/s);
});

test('locked, unknown, repeated, empty and too many assets never reach the page', async () => {
  const nine = Object.fromEntries(assets.slice(0, 9).map(({ id }, i) => [id, i ? 11 : 12]));
  for (const mix of [{ aapl: 50, xlm: 50 }, { doge: 100 }, [...parts({ xlm: 50 }), ...parts({ xlm: 50 })], { xlm: 100, usdc: 0 }, { xlm: 101, usdc: -1 }, nine]) {
    const { asked, model } = fake({ mix, name: 'Bad One' }, { mix, name: 'Bad One' });
    const { status, text, ...rest } = await send(model);
    assert.deepEqual([status, rest, asked.length], [200, { mix: null, name: null }, 2], JSON.stringify(mix));
    assert.match(text, /could not build/);
  }
  assert.deepEqual(shape(assets).properties.mix.items.properties.id.enum, assets.slice(0, 9).map(({ id }) => id));
});

test('wrong sites, wrong methods and malformed or long input stop before the limit and the model', async () => {
  let calls = 0;
  const count = async () => { calls++; }, handle = askHandler(count, count, assets);
  const say = (...lines) => ({ say: lines, mix: null });
  const cases = [
    [403, ask, { site: 'https://elsewhere.example' }], [405, ask, { method: 'GET' }], [415, ask, { type: 'text/plain' }],
    [413, { ...ask, extra: 'x'.repeat(10000) }],
    ...['', '{', 'null', '[]', '"hi"', {}, say(), say(you('')), say(you('  ')), say(you(5)), say(null), say(you('x'.repeat(501))),
      say({ who: 'system', text: 'hi' }), say(you('hi'), { who: 'cairn', text: 'hi' }), say(...Array(10).fill(you('hi'))),
      { ...ask, mix: { xlm: 90 } }, { ...ask, mix: { aapl: 100 } }, { ...ask, mix: 'xlm' }, { ...ask, mix: [100] }].map(body => [400, body]),
  ];
  for (const [status, body, options] of cases) {
    const response = await handle(req(body, options));
    assert.equal(response.status, status, JSON.stringify(body)?.slice(0, 80));
    assert.match((await response.json()).error, /^[A-Z].+\.$/);
  }
  assert.equal(calls, 0);
  assert.equal((await send(fake({}).model, { say: Array(9).fill(you('ह'.repeat(500))), mix: {} })).status, 200);
});

const env = { ANTHROPIC_API_KEY: 'mock-key', KV_REST_API_URL: 'https://example.invalid', KV_REST_API_TOKEN: 'mock' };
// Redis with only the two commands that are used.
function redis() {
  const values = new Map(), sent = [];
  return { values, sent, send: async (url, { body }) => {
    assert.equal(String(url), 'https://example.invalid/multi-exec');
    sent.push(body);
    return Response.json(JSON.parse(body).map(([command, key, value, ...rest]) => {
      if (command === 'INCR') return { result: values.set(key, values.get(key) + 1).get(key) };
      assert.deepEqual([command, ...rest], ['SET', 'EX', 86400, 'NX']);
      return { result: values.has(key) ? null : values.set(key, value) && 'OK' };
    }));
  } };
}

test('each visitor and the whole day have a limit, and no IP address is stored', async () => {
  const store = redis();
  let now = new Date('2026-12-23T23:00:00Z');
  const limit = limitFromEnv(env, store.send, () => now);
  const handle = askHandler(async () => ({ mix: [], name: null, text: 'Done.' }), limit, assets);
  const status = async ip => (await handle(req(ask, { ip }))).status;
  for (let i = 0; i < 100; i++) assert.equal(await status('203.0.113.7'), 200);
  assert.equal(await status('203.0.113.7'), 429);
  assert.equal(await status('203.0.113.8'), 200);
  assert.equal(store.values.get('cairn:ask:v1:2026-12-23:all'), 101, 'somebody over their limit does not use up the day');
  assert.ok(store.sent.every(body => !body.includes('203.0.113')));

  const people = () => store.values.size;
  const before = people();
  for (const ip of ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::9', '2001:db8:1:2:ffff::']) await status(ip);
  assert.equal(people(), before + 1, 'one home on IPv6 is one visitor');

  store.values.set('cairn:ask:v1:2026-12-23:all', 3000);
  const response = await handle(req(ask, { ip: '203.0.113.9' }));
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /tomorrow\.$/);

  const names = [...store.values.keys()];
  now = new Date('2026-12-24T01:00:00Z');
  assert.equal(await status('203.0.113.7'), 200);
  const fresh = [...store.values.keys()].filter(key => !names.includes(key)).map(key => key.split(':'));
  assert.ok(fresh.length === 2 && names.every(name => name.split(':').at(-1) === 'all' || name.split(':').at(-1) !== fresh[0].at(-1)), 'the same visitor looks different the next day');
});

test('without a key or a store the AI is off, on every path', async () => {
  assert.equal(modelFromEnv(assets, {}), null);
  for (const missing of ['ANTHROPIC_API_KEY', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) assert.equal(limitFromEnv({ ...env, [missing]: '' }), null);
  assert.equal(limitFromEnv({ ...env, KV_REST_API_URL: 'http://example.invalid' }), null);
  for (const [model, limit] of [[null, free], [async () => assert.fail(), null]]) {
    const response = await askHandler(model, limit, assets)(req());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'off' });
  }
});

test('a failure gives a plain sentence, and nothing typed or secret is logged', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const secret = 'my secret plan', body = { ...ask, say: [you(secret)] };
  const late = () => { throw new DOMException(secret, 'TimeoutError'); }, garbled = () => JSON.parse(secret);
  for (const model of [late, garbled, modelFromEnv(assets, env, async () => Response.json({ error: secret }, { status: 529 }))]) {
    const response = await askHandler(model, free, assets)(req(body));
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /try again/);
  }
  let asked = 0;
  for (const answer of [Response.json({ error: secret }), Response.json([{ result: 'OK' }, { error: secret }]), new Response(secret, { status: 500 })]) {
    const limit = limitFromEnv(env, async () => answer);
    assert.equal((await askHandler(async () => { asked++; }, limit, assets)(req(body))).status, 502);
  }
  assert.equal(asked, 0, 'no counting means no answer');
  const lines = log.mock.calls.map(({ arguments: args }) => args.join(' '));
  assert.deepEqual(lines, ['TimeoutError', 'SyntaxError', 'Claude answered 529', ...Array(3).fill('Storage unavailable')].map(line => 'Ask failed: ' + line));
});

test('the request to Claude is cached, capped and shaped, and odd endings are handled', async () => {
  const reply = { mix: [{ id: 'xlm', percent: 100 }], name: 'One Stone', text: 'All lumens.' };
  let next, sent;
  const model = modelFromEnv(assets, env, async (url, options) => { sent = { url, ...options, body: JSON.parse(options.body) }; return Response.json(next); });
  next = { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(reply) }] };
  assert.deepEqual(await model('hello'), reply);
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.headers['x-api-key'], 'mock-key');
  assert.ok(sent.signal instanceof AbortSignal);
  const { system, output_config, messages, max_tokens } = sent.body;
  assert.deepEqual(system, [{ type: 'text', text: rules(assets), cache_control: { type: 'ephemeral' } }]);
  assert.deepEqual(output_config.format, { type: 'json_schema', schema: shape(assets) });
  assert.deepEqual(messages, [{ role: 'user', content: 'hello' }]);
  assert.ok(max_tokens <= 4000);

  next = { stop_reason: 'refusal', content: [] };
  assert.match((await model('hello')).text, /only help with baskets/);
  next = { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"mix":' }] };
  await assert.rejects(model('hello'), /stopped early/);
});

test('the rules hold every fact in the real asset file', () => {
  const real = JSON.parse(readFileSync(new URL('../public/data/assets.json', import.meta.url))).assets, text = rules(real);
  assert.doesNotMatch(text, /undefined|null%|NaN|\[object|: null/);
  for (const { id, status, name, risk, facts, lockedReason } of real) {
    const line = text.split('\n').find(row => row.startsWith(status === 'live' ? id + ': ' + name : name + ': '));
    for (const fact of status === 'live' ? [risk, facts.worstFall.pct + '%'] : [lockedReason]) assert.ok(line?.includes(fact), id);
  }
});

test('the preview answers only its own page, and is off without a key or Claude Code', async () => {
  const { PATH, ANTHROPIC_API_KEY } = process.env, server = previewServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (site, body = JSON.stringify(ask)) => fetch(base + '/api/ask', { method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json' }, body });
  try {
    process.env.PATH = '';
    delete process.env.ANTHROPIC_API_KEY;
    const response = await post(base);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'off' });
    assert.equal((await post('https://elsewhere.example')).status, 403);
    assert.equal((await post(base, 'x'.repeat(20000))).status, 413);
    assert.equal((await fetch(base + '/api/ask')).status, 405);
  } finally {
    process.env.PATH = PATH;
    if (ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = ANTHROPIC_API_KEY;
    await new Promise(resolve => server.close(resolve));
  }
});
