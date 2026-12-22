// The organisations that keep Stellar in agreement. No page code here, so the tests can run all of it.

// Every ledger header is signed by the validator that put it forward. Finds that validator's organisation.
// Layout: https://github.com/stellar/stellar-xdr/blob/curr/Stellar-ledger.x
export function whoPutItForward(header, orgs) {
  try {
    const bytes = Uint8Array.from(atob(header), c => c.charCodeAt()), view = new DataView(bytes.buffer);
    let at = 80;                                                       // version, previous hash, tx set hash, close time
    for (let n = view.getUint32(76); n--;) at += 4 + Math.ceil(view.getUint32(at) / 4) * 4;   // upgrades
    at += { 1: 8, 2: 76, 3: 16, 4: 84 }[view.getUint32(at)];          // how far the key is, for each signed StellarValueType
    const bits = [6 << 3, ...bytes.slice(at, at + 32)].map(b => b.toString(2).padStart(8, '0')).join('');
    const key = bits.match(/.{5}/g).map(five => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(five, 2)]).join('');
    return orgs.find(org => org.keys.some(full => full.slice(0, 52) === key));
  } catch { /* a header we cannot read lights nothing */ }
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
// What happens when some of them go quiet.
export function outcome(asleep, total, mustAgree) {
  const left = total - asleep, who = `${WORDS[asleep] ?? asleep} ${asleep === 1 ? 'is' : 'are'} asleep`;
  if (!asleep) return { runs: true, text: 'Tap a stone to send it to sleep. It is only pretend.' };
  if (left >= mustAgree) return { runs: true, text: `${who}. ${left} still agree, so Stellar carries on.` };
  return { runs: false, text: `${who}. Only ${left} are left and it takes ${mustAgree}, so Stellar stops and waits. It would rather pause than guess.` };
}
