// One card is one basket: a stack of stones on a slab, with the percentages cut into the slab.
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const signed = n => { const whole = Math.round(n); return (whole > 0 ? '+' : whole < 0 ? '−' : '') + Math.abs(whole) + '%'; };

// The twelve backdrops. A maker picks one; 0 means the one that belongs to the biggest share.
export const PLACES = ['xlm', 'usdc', 'eurc', 'ustry', 'cetes', 'tesouro', 'xaum', 'btc', 'aqua', 'pool-xlm-usdc', 'pool-xlm-aqua', 'pool-usdc-eurc'];
const PALE_TEXT = ['eurc', 'cetes', 'tesouro', 'btc'];     // these stones are dark, so their letters are light
export const coins = id => id.startsWith('pool-') ? id.slice(5).split('-') : [id];
export const coin = id => `<i class="coins">${coins(id).map(one => `<i class="coin" style="background-image:url(/art/coins/${esc(one)}.svg)"></i>`).join('')}</i>`;

// Where each stone lies, in units where the stack is 100 wide. The biggest share is at the bottom.
// Heights follow the square root of the share: a small part stays visible and a big one still looks big.
// With `ratio(id)`, a price next to its first day, heights are exact instead: the stack is as tall as the basket is worth.
export function lay(mix, tall = 74, ratio) {
  const ids = Object.keys(mix).sort((a, b) => mix[b] - mix[a]), rest = .9;            // stones sink a little into each other
  const raw = ids.map(id => ratio ? mix[id] : Math.sqrt(mix[id])), unit = Math.min(tall / (raw.reduce((a, b) => a + b, 0) * rest), ratio ? Infinity : 40 / raw[0]);
  let y = 0;
  return ids.map((id, i) => {
    const full = raw[i] * unit, h = full * (ratio?.(id) ?? 1);
    const at = { id, w: Math.min(84 * (raw[i] / raw[0]) ** .5, full * 4), h, x: 50 + ((i * 37) % 11 - 5) * .5 * (i ? 1 : 0), y };
    y += h * rest;
    return at;
  });
}

const label = (id, assets) => id.startsWith('pool-') ? 'POOL' : id === 'btc' ? 'BTC' : assets.find(asset => asset.id === id).ticker;
function place({ id, w, h, x, y }, i, assets) {
  const pool = id.startsWith('pool-'), size = Math.max(0, Math.min(h * .6, (w * .78 - h * (pool ? 1 : .68)) / (label(id, assets).length * .44)));
  return `--w:${w.toFixed(2)};--h:${h.toFixed(2)};--x:${x.toFixed(2)};--y:${y.toFixed(2)};--t:${size.toFixed(2)};z-index:${i}`;
}
const stoneHTML = (at, i, assets) => `<span class="stone${PALE_TEXT.includes(at.id) ? ' stone--dark' : ''}" data-asset="${esc(at.id)}" style="${place(at, i, assets)}"><span class="stone__body"><img src="/art/stones/${esc(at.id)}.webp" alt="" draggable="false"><span class="stone__mark">${coin(at.id)}<b>${esc(label(at.id, assets))}</b></span></span></span>`;
export const stackHTML = (mix, assets, tall = 74) => `<span class="stack" style="--tall:${tall}" aria-hidden="true">${lay(mix, tall).map((at, i) => stoneHTML(at, i, assets)).join('')}</span>`;

// A stack that can change inside `el`: new stones drop in, shares glide, and a bad day makes it shake (0 to about 3).
export function liveStack(el, assets, tall = 74) {
  el.innerHTML = `<span class="stack is-live" style="--tall:${tall}" aria-hidden="true"></span>`;
  const box = el.firstElementChild, stones = new Map();
  return (mix, { ratio, shake = 0 } = {}) => {
    for (const [id, stone] of stones) if (!Object.hasOwn(mix, id)) { stone.remove(); stones.delete(id); }
    lay(mix, tall, ratio).forEach((at, i) => {
      if (!stones.has(at.id)) {
        box.insertAdjacentHTML('beforeend', stoneHTML(at, i, assets));
        stones.set(at.id, box.lastElementChild); box.lastElementChild.classList.add('is-new');
      }
      stones.get(at.id).style.cssText = place(at, i, assets);
    });
    box.classList.toggle('is-shaking', shake > 0); box.style.setProperty('--shake', shake);
  };
}

// What to call somebody: the name they chose, or the ends of their address on Stellar.
export const who = ({ name, address }) => name || `${address.slice(0, 4)}…${address.slice(-4)}`;
export const people = n => n === 1 ? '1 person holds it' : n ? `${n.toLocaleString('en')} people hold it` : 'Nobody holds it yet';
// "by Asha", and "by Jonas, run by Mei" when somebody else manages it.
export const by = ({ maker, manager }) => maker ? `by ${who(maker)}${manager && (manager.address ?? manager.name) !== (maker.address ?? maker.name) ? `, run by ${who(manager)}` : ''}` : '';

// card: { number, name, look, maker, manager, mix, year, fall, people }, as book.js gives it. Everything but name and mix may be missing.
// `held` makes it shine, `down` shows its back, `eager` is for pictures above the fold, `attrs` go on the element itself.
export function cardHTML(card, assets, { tag = 'button', held = false, down = false, eager = false, attrs = '' } = {}) {
  const parts = Object.entries(card.mix).sort((a, b) => b[1] - a[1]), many = parts.length > 4;
  const credit = by(card);
  const facts = [card.year != null && ['Past year', signed(card.year)], card.fall != null && ['Worst fall', signed(-card.fall)]].filter(Boolean);
  const rows = many ? Math.ceil(parts.length / 2) : parts.length, foot = facts.length || card.people != null;
  // The stack gets the room between the slab and the title, so a long title makes it a little shorter.
  const long = card.name.length, size = long > 22 ? 7.6 : long > 14 ? 9.2 : 11, title = 8.6 + Math.ceil(long * size / 115) * size * .96 + (credit ? 7 : 0);
  const plate = rows * (many ? 8.4 : 9) + (foot ? 11 : 1.5) + 5.5, tall = Math.min(78, (140 - 2.3 - plate - title) / .86);
  const name = id => assets.find(a => a.id === id);
  const spoken = `${card.name}${card.number ? `, number ${card.number}` : ''}${credit ? `, ${credit}` : ''}. ${parts.map(([id, p]) => `${p}% ${name(id).name}`).join(', ')}.${facts.map(([k, v]) => ` ${k} ${v}.`).join('')}${card.people != null ? ` ${people(card.people)}.` : ''}`;
  return `<${tag} class="card${down ? ' is-down' : ''}${held ? ' is-mine' : ''}"${tag === 'button' ? ' type="button"' : ''} aria-label="${esc(spoken)}" style="--plate:${plate};--foot:${foot ? 11 : 1.5};--name:${size}" ${attrs}>
<span class="card__body"><span class="card__face"><img class="card__scene" src="/art/cards/${esc(PLACES[card.look - 1] ?? parts[0][0])}.webp" alt="" width="800" height="1120" ${eager ? '' : 'loading="lazy"'} decoding="async" draggable="false">
<span class="card__foil"></span><span class="card__plate"></span>${stackHTML(card.mix, assets, tall)}
<span class="card__head"><span><span class="card__name">${esc(card.name)}</span>${credit ? `<span class="card__by">${esc(credit)}</span>` : ''}</span>${card.number ? `<span class="card__no">No. ${card.number}</span>` : ''}</span>
<span class="card__parts${many ? ' card__parts--two' : ''}">${parts.map(([id, percent]) => `<span class="part">${coin(id)}<b>${esc(id.startsWith('pool-') ? 'Pool' : name(id).ticker)}</b><span class="part__name">${esc(name(id).name.replace(/ pool$/, ''))}</span><span class="part__share">${percent}%</span></span>`).join('')}</span>
${foot ? `<span class="card__foot">${facts.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}${card.people != null ? `<span>${card.people ? card.people.toLocaleString('en') : 'No'} holder${card.people === 1 ? '' : 's'}${card.people ? '' : ' yet'}</span>` : ''}</span>` : ''}
<span class="card__glare"></span></span><span class="card__back"></span></span></${tag}>`;
}

// A card that opens its own page.
export const cardLink = (card, assets, options) => cardHTML(card, assets, { tag: 'a', attrs: `href="/card/?no=${card.number}"`, ...options });

// One listener for every card on the page: it leans towards the pointer.
export function tilt(root = document) {
  // The card somebody opens travels with them: its page shows this copy at once, before anything has loaded.
  root.addEventListener('click', e => {
    const card = e.target.closest?.('a.card');
    if (!card) return;
    // Only one card can travel, also after somebody came back to this page.
    root.querySelectorAll('a.card').forEach(other => { other.style.viewTransitionName = other === card ? 'card' : ''; });
    try { sessionStorage.setItem('cairn.carry', card.outerHTML); } catch { /* private window */ }
  });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let held;
  const drop = () => { if (held) { held.classList.remove('is-held'); for (const p of ['--rx', '--ry', '--gx', '--gy', '--lift']) held.style.removeProperty(p); held = null; } };
  root.addEventListener('pointermove', e => {
    const card = e.target.closest?.('.card');
    if (card !== held) drop();
    if (!card) return;
    held = card;
    const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    card.classList.add('is-held');
    const set = (k, v) => card.style.setProperty(k, v);
    set('--ry', (x - .5) * 22 + 'deg'); set('--rx', (.5 - y) * 18 + 'deg'); set('--gx', x * 100 + '%'); set('--gy', y * 100 + '%'); set('--lift', 1);
  }, { passive: true });
  root.addEventListener('pointerleave', drop);
  root.addEventListener('pointercancel', drop);
}
