// What a basket is and what can be done with one. No page code here, so the tests and the server can run all of it.
// A basket is { assetId: percent }: whole percents that always add up to 100.
export const MAX = 8;
// Some assets can be read about but not used: the real thing is missing on Stellar, or its pool is nearly empty.
export const usable = asset => asset?.status === 'live';

export function isMix(mix, assets, allowed = usable) {
  const parts = Object.entries(Object(mix));
  return parts.length > 0 && parts.length <= MAX
    && parts.every(([id, percent]) => Number.isInteger(percent) && percent > 0 && allowed(assets.find(asset => asset.id === id)))
    && parts.reduce((sum, [, percent]) => sum + percent, 0) === 100;
}

// Shares `total` whole units in proportion to `parts`. The largest remainders get what is left over.
export function split(parts, total) {
  const sum = parts.reduce((a, b) => a + b, 0);
  const result = parts.map(part => Math.floor(part * total / sum));
  const left = total - result.reduce((a, b) => a + b, 0);
  parts.map((part, i) => ({ i, rem: part * total % sum }))
    .sort((a, b) => b.rem - a.rem)
    .slice(0, left)
    .forEach(({ i }) => result[i]++);
  return result;
}

// Sets one percentage. The others make room in proportion, except the locked ones, and nobody drops below 1%.
export function setWeight(mix, id, value, locked = []) {
  const fixed = Object.keys(mix).filter(key => key !== id && locked.includes(key));
  const others = Object.keys(mix).filter(key => key !== id && !locked.includes(key));
  const room = 100 - fixed.reduce((sum, key) => sum + mix[key], 0);
  const percent = others.length ? Math.max(1, Math.min(room - others.length, Math.round(value))) : room;
  const next = { ...mix, [id]: percent };
  const weights = others.length ? split(others.map(key => mix[key]), room - percent) : [];
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] > 0) continue;
    weights[weights.indexOf(Math.max(...weights))]--;
    weights[i] = 1;
  }
  others.forEach((key, i) => { next[key] = weights[i]; });
  return next;
}

// Adding takes an even share from the unlocked assets. Removing gives the share back to them.
export function toggle(mix, id, locked = []) {
  const ids = Object.keys(mix);
  if (!ids.includes(id)) {
    if (!ids.length) return { [id]: 100 };
    const free = ids.filter(key => !locked.includes(key)), room = free.reduce((sum, key) => sum + mix[key], 0);
    if (ids.length >= MAX || room <= free.length) return mix;
    return setWeight({ ...mix, [id]: 0 }, id, room / (free.length + 1), locked);
  }
  const { [id]: gone, ...rest } = mix, keys = Object.keys(rest);
  if (!keys.length) return {};
  const first = keys.find(key => !locked.includes(key)) ?? keys[0];
  const free = keys.filter(key => key === first || !locked.includes(key)), had = free.reduce((sum, key) => sum + rest[key], 0);
  return setWeight(rest, first, rest[first] * (had + gone) / had, keys.filter(key => !free.includes(key)));
}

export function even(mix, locked = []) {
  const free = Object.keys(mix).filter(key => !locked.includes(key)), next = { ...mix };
  split(free.map(() => 1), free.reduce((sum, key) => sum + mix[key], 0)).forEach((part, i) => { next[free[i]] = part; });
  return next;
}

// Links look like ?basket=xlm-40.usdc-60, so people can read what they are opening.
export const encode = mix => Object.entries(mix).map(([id, percent]) => id + '-' + percent).join('.');
export function decode(text, assets, allowed = usable) {
  const mix = {};
  for (const part of String(text ?? '').split('.')) {
    const [, id, percent] = /^([a-z][a-z0-9-]*)-(\d{1,3})$/.exec(part) ?? [];
    if (!id || Object.hasOwn(mix, id)) return null;
    mix[id] = Number(percent);
  }
  return isMix(mix, assets, allowed) ? mix : null;
}

// How much of each asset a sum of money buys at the listed prices.
export function amounts(mix, assets, usd) {
  return Object.keys(mix).map((id, i, ids) => {
    const dollars = split(ids.map(key => mix[key]), Math.round(usd * 100))[i] / 100;
    return { id, usd: dollars, tokens: dollars / assets.find(asset => asset.id === id).price.usd };
  });
}

// What a basket would have been worth each day, next to 1 on the first day, if nobody had touched it.
export function past(mix, series, from, to) {
  const ids = Object.keys(mix);
  return Array.from({ length: to - from + 1 }, (_, day) => ids.reduce((sum, id) => sum + mix[id] * series[id][from + day] / series[id][from], 0) / 100);
}

// The deepest fall from a high to a later low.
export function worstFall(values) {
  let high = 0, worst = { pct: 0, from: 0, to: 0 };
  values.forEach((value, day) => {
    if (value > values[high]) high = day;
    const pct = 100 * (1 - value / values[high]);
    if (pct > worst.pct) worst = { pct, from: high, to: day };
  });
  return worst;
}

// What one basket token holds, sorted the way the contract wants it: by address, where digits come after letters.
// One token is 100 dollars' worth at the network's fixed opening prices, so one link always means one token.
const rank = address => address.replace(/\d/g, '{$&');
export function recipe(mix, tokens) {
  return Object.keys(mix).map(id => ({ id, token: tokens[id].address, units: BigInt(Math.round(mix[id] / tokens[id].usd * 1e7)) }))
    .sort((a, b) => rank(a.token) < rank(b.token) ? -1 : 1);
}

// What this browser remembers: names you gave, what you hold, and the mix you were last working on.
const KEY = 'cairn.shelf.v1';
const empty = () => ({ names: {}, held: {}, draft: null });
// Reading `localStorage` throws when a browser blocks site data, so it happens inside the `try`.
export function loadShelf(storage) {
  try {
    const saved = { ...empty(), ...JSON.parse((storage ?? globalThis.localStorage).getItem(KEY)) };
    for (const key of ['names', 'held']) if (Object(saved[key]) !== saved[key]) saved[key] = {};
    return saved;
  } catch { return empty(); }
}
export function saveShelf(shelf, storage) {
  try { (storage ?? globalThis.localStorage).setItem(KEY, JSON.stringify(shelf)); } catch { /* private window: it lasts until the tab closes */ }
}
