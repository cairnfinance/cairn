// Copies the mainnet ledger entries that tests-aquarius needs into vendor/aquarius/mainnet-pools.txt.
//   node aquarius-snapshot.mjs       RPC_URL picks another mainnet RPC server
// Only reads: it simulates the calls the tests make, to learn which entries they touch. No key, nothing signed or sent.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Account, Asset, Keypair, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { addr, bytes, call, list } from './network.mjs';

const ROUTER = 'CBQDHNBFBZYE4MKPWBSJOPIYLW4SFSXAXUTSXJN76GNKYVYPCKWC6QUK';
const ISSUERS = { USDC: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', AQUA: 'GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA' };
const contractOf = (asset) => asset.contractId(Networks.PUBLIC);
const XLM = contractOf(Asset.native());
const [USDC, AQUA] = Object.entries(ISSUERS).map(([code, issuer]) => contractOf(new Asset(code, issuer)));
// The deepest ordinary pools. XLM comes first in both, because pools sort their tokens by address.
const XLM_USDC = { tokens: [XLM, USDC], index: 'b2e02fcfca6c96f8ad5cbd84e7784a777b36d9c96a2459402c4f458462aab7f0' };
const XLM_AQUA = { tokens: [XLM, AQUA], index: '9ac7a9cde23ac2ada11105eeaa42e43c2ea8332ca0aa8f41f58d7160274d718e' };
// Contracts that own the tokens, to stand in for the user in the simulations: two other Aquarius pools.
const OWNS_USDC = 'CBBMQBNHB2FYVZYV7VNHOJHUMTFJLR4PUMRVQYNW6RHIKZO2NQMIBUCV';
const OWNS_AQUA = 'CA4HTZNY2RBZWEQE5GBMNREZMFRPAZSVJ6OGPC7T3VM7NHRJYFAVID2S';

const server = new rpc.Server(process.env.RPC_URL ?? 'https://mainnet.sorobanrpc.com');
const keys = new Map();
const remember = (key) => keys.set(key.toXDR('base64'), key);

/** Simulates a call and remembers the entries it touches. */
async function look(contract, method, ...args) {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee: '100', networkPassphrase: Networks.PUBLIC })
    .addOperation(call(contract, method, ...args)).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  const { readOnly, readWrite } = sim.transactionData.build().resources.footprint;
  [...readOnly, ...readWrite].forEach(remember);
  return scValToNative(sim.result.retval);
}

const u32 = (n) => nativeToScVal(n, { type: 'u32' });
const u128 = (n) => nativeToScVal(BigInt(n) * 10_000_000n, { type: 'u128' }); // in whole tokens
const tokens = (pool) => list(pool.tokens.map(addr));
const index = (pool) => bytes(Buffer.from(pool.index, 'hex'));
const path = (...steps) => list(steps.map(([pool, out]) => list([tokens(pool), index(pool), addr(out)])));

for (const pool of [XLM_USDC, XLM_AQUA]) {
  const id = await look(ROUTER, 'get_pool', tokens(pool), index(pool));
  await Promise.all([
    look(id, 'get_reserves'), look(id, 'get_total_shares'),
    ...[[0, 1], [1, 0]].flatMap(([a, b]) => ['estimate_swap', 'estimate_swap_strict_receive'].map((quote) => look(id, quote, u32(a), u32(b), u128(1)))),
  ]);
}
const share = await look(ROUTER, 'share_id', tokens(XLM_USDC), index(XLM_USDC));
await Promise.all([
  look(ROUTER, 'swap_chained_strict_receive', addr(OWNS_USDC), path([XLM_USDC, XLM]), addr(USDC), u128(1), u128(100)),
  look(ROUTER, 'swap_chained_strict_receive', addr(OWNS_USDC), path([XLM_USDC, XLM], [XLM_AQUA, AQUA]), addr(USDC), u128(1), u128(100)),
  look(ROUTER, 'swap_chained', addr(OWNS_USDC), path([XLM_USDC, USDC]), addr(XLM), u128(100), u128(0)),
  look(ROUTER, 'swap_chained', addr(OWNS_AQUA), path([XLM_AQUA, XLM], [XLM_USDC, USDC]), addr(AQUA), u128(10_000), u128(0)),
  look(ROUTER, 'deposit', addr(OWNS_USDC), tokens(XLM_USDC), index(XLM_USDC), list([u128(100), u128(100)]), u128(0)),
  look(share, 'balance', addr(OWNS_USDC)),
]);
// Minting test USDC reads the issuer's flags.
Object.values(ISSUERS).forEach((g) => remember(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(g).xdrAccountId() }))));

// One request, so every entry is from the same ledger.
const { entries, latestLedger } = await server.getLedgerEntries(...keys.values());
const { closeTime } = await server.getLatestLedger();
const lines = entries.map((e) => [e.key.toXDR('base64'), e.val.toXDR('base64'), e.liveUntilLedgerSeq ?? 0].join(' '));
const folder = new URL('../vendor/aquarius/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('mainnet-pools.txt', folder), `# ledger ${latestLedger} time ${closeTime}\n${lines.join('\n')}\n`);
console.log(`wrote vendor/aquarius/mainnet-pools.txt: ${entries.length} entries as of ledger ${latestLedger}`);
