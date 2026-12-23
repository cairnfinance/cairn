// Everything the scripts share: starting the private network, encoding arguments, sending transactions, deploying.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  Account, Address, BASE_FEE, Contract, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, hash, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';

const NAME = 'cairn-local';
const PORT = process.env.PORT ?? '8123';
export const local = {
  passphrase: 'Standalone Network ; February 2017', rpc: `http://localhost:${PORT}/rpc`,
  horizon: `http://localhost:${PORT}`, friendbot: `http://localhost:${PORT}/friendbot`,
};
export const ONE = 10_000_000n;
export const LATER = 10n ** 12n; // a deadline that never comes
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
export const built = (name) => `target/wasm32v1-none/release/${name}.wasm`;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// ---- arguments for the contracts -------------------------------------------------------------------------------------

export const addr = (a) => new Address(a).toScVal();
export const i128 = (n) => nativeToScVal(n, { type: 'i128' });
export const u64 = (n) => nativeToScVal(n, { type: 'u64' });
export const u32 = (n) => nativeToScVal(n, { type: 'u32' });
export const text = (s) => nativeToScVal(s, { type: 'string' });
export const bytes = (b) => xdr.ScVal.scvBytes(b);
export const list = (items) => xdr.ScVal.scvVec(items);
const raw = (a) => new Address(a).toBuffer();
/** The order the contracts insist on: by the 32 raw bytes of the address, not by its text. */
export const sortRecipe = (components) => [...components].sort((a, b) => Buffer.compare(raw(a.token), raw(b.token)));
export const recipeArg = (components) => list(components.map((c) => nativeToScVal(
  { token: new Address(c.token), units: c.units }, { type: { token: ['symbol', null], units: ['symbol', 'i128'] } },
)));
export const call = (id, method, ...args) => new Contract(id).call(method, ...args);

// ---- the private network ---------------------------------------------------------------------------------------------

export const isRunning = () => Boolean(docker('ps', '-q', '--filter', `name=^${NAME}$`));
export const removeNetwork = () => docker('rm', '-f', NAME);
export const howToRemove = `docker rm -f ${NAME}`;

/** Costs only mean something once mainnet's settings are in force: new storage is paid 120 days ahead there. */
async function hasMainnetSettings(server) {
  const key = xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId.configSettingStateArchival }));
  const { entries } = await server.getLedgerEntries(key);
  return entries[0].val.configSetting.stateArchivalSettings.minPersistentTtl === 2_073_600;
}

export async function startNetwork() {
  if (!isRunning()) {
    docker('run', '-d', '--rm', '--name', NAME, '--memory', '2g', '-p', `127.0.0.1:${PORT}:8000`,
      // Mainnet's own limits and fees. Quickstart's default is testnet's, where new storage costs a seventeenth of the price.
      '-v', `${fileURLToPath(new URL('mainnet-limits.json', import.meta.url))}:/opt/stellar-default/local/core/etc/config-settings/p30/mainnet.json:ro`,
      'stellar/quickstart:latest', '--local', '--protocol-version', '30', '--limits', 'mainnet', '--enable', 'rpc,horizon');
  }
  const { server } = connect(local);
  for (let i = 0; i < 600; i++) { // half a minute on a quiet computer, several on a busy one
    const ready = await fetch(`${local.friendbot}?addr=${Keypair.random().publicKey()}`).then((r) => r.ok, () => false);
    const horizon = ready && await fetch(local.horizon).then((r) => r.ok, () => false);
    if (horizon && (await hasMainnetSettings(server).catch(() => false))) return;
    await sleep(1000);
  }
  throw new Error('the local network did not start');
}

// ---- transactions ----------------------------------------------------------------------------------------------------

/** `fee` is the most to bid per operation, on top of what the contract calls cost. `onSent` hears about every labelled transaction. */
export function connect({ rpc: url, passphrase, friendbot, friendbotPause = 0 }, { fee = BASE_FEE, onSent } = {}) {
  const server = new rpc.Server(url, { allowHttp: url.startsWith('http://') });
  const touched = new Map(); // every stored piece of a contract that was read or written so far
  const note = ({ resources: { footprint } }) => [...footprint.readOnly, ...footprint.readWrite]
    .filter((k) => k.type === 'contractCode' || k.type === 'contractData').forEach((k) => touched.set(k.toXDR('base64'), k));

  /** Signs once with each of `signers`, sends and waits. The first signer pays. */
  async function submit(signers, ops, label, stored) {
    const build = new TransactionBuilder(await server.getAccount(signers[0].publicKey()), { fee, networkPassphrase: passphrase });
    [ops].flat().forEach((op) => build.addOperation(op));
    if (stored) build.setSorobanData(stored);
    let tx = build.setTimeout(120).build();
    if (stored || tx.operations[0].type === 'invokeHostFunction') {
      tx = await server.prepareTransaction(tx);
      note(tx.toEnvelope().v1.tx.ext.sorobanData);
    }
    signers.forEach((s) => tx.sign(s));
    let sent = await server.sendTransaction(tx);
    for (let i = 0; sent.status === 'TRY_AGAIN_LATER' && i < 10; i++) {
      await sleep(2000);
      sent = await server.sendTransaction(tx); // the same transaction, so it can only ever happen once
    }
    if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') throw new Error(`${label ?? 'transaction'} refused: ${JSON.stringify(sent.errorResult ?? sent.status)}`);
    const done = await server.pollTransaction(sent.hash, { attempts: 150, sleepStrategy: () => 400 });
    if (done.status !== 'SUCCESS') throw new Error(`${label ?? 'transaction'} failed: ${sent.hash}`);
    if (label) onSent?.(label, tx, done);
    return { hash: sent.hash, result: done.returnValue && scValToNative(done.returnValue) };
  }
  const send = async (...args) => (await submit(...args)).result;

  /** Reads without a transaction. */
  async function read(id, method, ...args) {
    const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee, networkPassphrase: passphrase })
      .addOperation(call(id, method, ...args)).setTimeout(60).build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    note(sim.transactionData.build());
    return scValToNative(sim.result.retval);
  }

  /** Pays for `days` of storage for everything touched so far. Stellar archives what nobody pays for. */
  const keep = (who, days) => submit([who], Operation.extendFootprintTtl({ extendTo: days * 17_280 }), `keep for ${days} days`,
    new SorobanDataBuilder().setReadOnly([...touched.values()]).build());

  /** Asks friendbot for one account at a time, and backs off when it is busy. */
  let line = Promise.resolve();
  const fund = (...keys) => (line = line.then(async () => {
    for (const k of keys) {
      for (let i = 0; !(await fetch(`${friendbot}?addr=${k.publicKey()}`).then((r) => r.ok, () => false)); i++) {
        if (i === 6) throw new Error('friendbot did not answer');
        await sleep(2000 * 2 ** i);
      }
      await sleep(friendbotPause);
    }
  }));

  return {
    server, submit, send, read, fund, keep,
    balance: (token, who) => read(token, 'balance', addr(who)),
    async upload(who, path, label) {
      const wasm = file(path);
      await send([who], Operation.uploadContractWasm({ wasm }), label && `${label} (${wasm.length} bytes)`);
      return hash(wasm);
    },
    deploy: (who, wasmHash, args, label, salt = Keypair.random().rawPublicKey()) => send([who], Operation.createCustomContract({
      address: new Address(who.publicKey()), wasmHash, constructorArgs: args, salt,
    }), label),
  };
}
