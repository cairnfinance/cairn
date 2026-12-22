// Local illustrations only. No wallet, asset pricing, saved baskets or transactions.
export const assets = {
  apple: { name: 'Apple', color: '#e4eeff' },
  gold: { name: 'Gold', color: '#8faefc' },
  bitcoin: { name: 'Bitcoin', color: '#527af0' },
  xlm: { name: 'XLM', color: '#c4a5ff' },
  usdc: { name: 'USDC', color: '#73e7ef' },
};

export const samples = {
  summit: { name: 'Summit', mix: { apple: 50, gold: 30, bitcoin: 20 }, price: 10 },
  digital: { name: 'Digital mix', mix: { bitcoin: 45, xlm: 35, usdc: 20 }, price: 5 },
  everyday: { name: 'Everyday', mix: { xlm: 50, usdc: 50 }, price: 1 },
};

// Distribute whole units. Largest remainders get the leftover units, including ties.
function split(parts, total) {
  const sum = parts.reduce((a, b) => a + b, 0);
  const result = parts.map(part => Math.floor(part * total / sum));
  const left = total - result.reduce((a, b) => a + b, 0);
  parts.map((part, i) => ({ i, rem: part * total % sum }))
    .sort((a, b) => b.rem - a.rem)
    .slice(0, left)
    .forEach(({ i }) => result[i]++);
  return result;
}

export function setWeight(mix, id, value) {
  const others = Object.keys(mix).filter(key => key !== id);
  const percent = Math.max(1, Math.min(100 - others.length, Math.round(value)));
  // Keep at least 1% per selected ingredient. Handle the minimum independently
  // so a small allocation can grow again when the slider is moved back.
  const weights = split(others.map(key => mix[key]), 100 - percent);
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] > 0) continue;
    weights[weights.indexOf(Math.max(...weights))]--;
    weights[i] = 1;
  }
  const next = { ...mix, [id]: percent };
  others.forEach((key, i) => { next[key] = weights[i]; });
  return next;
}

export function toggleAsset(mix, id) {
  const count = Object.keys(mix).length;
  if (Object.hasOwn(mix, id)) {
    if (count <= 2) return mix;
    const next = { ...mix };
    delete next[id];
    const [first] = Object.keys(next);
    return setWeight(next, first, next[first] * 100 / (100 - mix[id]));
  }
  return setWeight(mix, id, 100 / (count + 1));
}

// Whole dollars stay short. Anything else always shows both cent digits.
const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const dollars = value => (Number.isInteger(value) ? whole : exact).format(value);

export function previewAmount(sample, raw) {
  // Accept "$1,000" as displayed, but only with correctly grouped thousands.
  let input = raw.trim().replace(/^\$\s*/, '');
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(input)) input = input.replaceAll(',', '');
  if (!/^(?:\d{1,6}(?:\.\d{0,2})?|\.\d{1,2})$/.test(input)) return null;
  const cents = Math.round(Number(input) * 100);
  if (cents < 1 || cents > 10000000) return null;
  const portions = split(Object.values(sample.mix), cents);
  return {
    total: cents / 100,
    shares: cents / (100 * sample.price),
    amounts: Object.fromEntries(Object.keys(sample.mix).map((id, i) => [id, portions[i] / 100])),
  };
}
