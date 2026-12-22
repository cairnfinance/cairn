// Rebuilds public/data/validators.json: the organisations that keep Stellar in agreement.
// Run: node data/validators.mjs    Nothing is written unless every check passes.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const RADAR = 'https://radar.withobsrvr.com/api/v1'; // Obsrvr Radar listens to the validators every few minutes
const LEDGERS = 'https://horizon.stellar.org/ledgers?order=desc&limit=200';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(50_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

// Every validator a quorum set names, at any depth. A quorum set is one validator's own published list of who it listens to.
const named = q => [...q.validators, ...q.innerQuorumSets.flatMap(named)];

function build(net, ledgers) {
  const live = net.nodes.filter(n => n.isValidating);
  const silent = live.filter(n => !n.quorumSet);
  if (silent.length) throw new Error(`${silent.length} validators have no quorum set in this snapshot, so trust cannot be counted`);
  const listens = live.map(n => ({ key: n.publicKey, to: new Set(named(n.quorumSet)) }));
  const liveKeys = new Set(live.map(n => n.publicKey));
  const coreKeys = new Set(net.transitiveQuorumSet); // the validators every other one depends on, directly or not

  const orgs = net.organizations.map(o => {
    const own = new Set(o.validators);
    return {
      id: o.homeDomain.split('.').at(-2), // shortcut: ".co.uk" style domains would give "co", the clash check below catches two of them
      name: o.name || o.homeDomain,
      url: o.url,
      core: o.validators.some(k => coreKeys.has(k)),
      nodes: o.validators.length,
      validating: o.validators.filter(k => liveKeys.has(k)).length,
      trustedBy: listens.filter(v => !own.has(v.key) && [...v.to].some(k => own.has(k))).length,
      keys: o.validators, // every ledger header names one of these, so the page can light the stone that put it forward
    };
  }).sort((a, b) => b.core - a.core || b.trustedBy - a.trustedBy || a.name.localeCompare(b.name));
  if (new Set(orgs.map(o => o.id)).size !== orgs.length) throw new Error('two organisations share an id');

  const rules = new Set(net.nodes.filter(n => coreKeys.has(n.publicKey)).map(n => {
    const { threshold, validators, innerQuorumSets: groups } = n.quorumSet;
    return JSON.stringify([threshold, groups.length, validators.length, ...new Set(groups.map(g => `${g.threshold} of its ${g.validators.length}`))]);
  }));
  const [need, of, loose, each, ...odd] = rules.size === 1 ? JSON.parse([...rules][0]) : [];
  if (!each || loose || odd.length || of !== orgs.filter(o => o.core).length)
    throw new Error(`the core validators no longer share one simple rule, so rewrite agreementNeeds by hand: ${[...rules].join(' ')}`);

  const closed = ledgers._embedded.records.map(l => Date.parse(l.closed_at));
  const ledgerSeconds = Number(((closed[0] - closed.at(-1)) / (closed.length - 1) / 1000).toFixed(2));
  if (!(ledgerSeconds > 1 && ledgerSeconds < 60)) throw new Error(`ledger time looks wrong: ${ledgerSeconds} seconds`);

  return {
    asOf: net.time,
    source: RADAR,
    orgs,
    network: {
      ledgerSeconds,
      mustAgree: need,
      agreementNeeds: `At least ${need} of the ${of} core organisations must agree before a ledger closes, and each one counts once ${each} validators agree.`,
    },
  };
}

// Self-check on a made-up network of three organisations: own validators and silent ones never count as trust.
{
  const q = { threshold: 2, validators: [], innerQuorumSets: ['a', 'b'].map(k => ({ threshold: 1, validators: [k], innerQuorumSets: [] })) };
  const node = (publicKey, isValidating = true) => ({ publicKey, isValidating, quorumSet: q });
  const org = (k, validators = [k]) => ({ homeDomain: `${k}.org`, name: k, url: null, validators });
  const out = build(
    { time: 't', nodes: [node('a'), node('b'), node('c'), node('d', false)], transitiveQuorumSet: ['a', 'b'], organizations: [org('c', ['c', 'd']), org('a'), org('b')] },
    { _embedded: { records: [{ closed_at: '2026-01-01T00:00:10Z' }, { closed_at: '2026-01-01T00:00:05Z' }, { closed_at: '2026-01-01T00:00:00Z' }] } },
  );
  assert.deepEqual(out.orgs.map(o => [o.id, o.core, o.nodes, o.validating, o.trustedBy, ...o.keys]), [['a', true, 1, 1, 2, 'a'], ['b', true, 1, 1, 2, 'b'], ['c', false, 2, 1, 0, 'c', 'd']]);
  assert.equal(out.network.ledgerSeconds, 5);
  assert.equal(out.network.mustAgree, 2);
}

const data = build(...await Promise.all([getJson(RADAR), getJson(LEDGERS)]));
await writeFile(new URL('../public/data/validators.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log(`${data.orgs.length} organisations, ${data.network.ledgerSeconds} seconds a ledger, as of ${data.asOf}\n${data.network.agreementNeeds}`);
