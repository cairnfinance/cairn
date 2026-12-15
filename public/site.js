const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Nav turns solid after scrolling; the hero frame stands up as you scroll.
const nav = $('.nav'), menuBtn = $('.menu-btn'), menu = $('#menu'), frame = $('.frame');
const setMenu = open => { menuBtn.setAttribute('aria-expanded', open); nav.classList.toggle('open', open); };
menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
$$('.nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));
nav.addEventListener('focusout', event => {
  if (nav.classList.contains('open') && event.relatedTarget !== menuBtn && !menu.contains(event.relatedTarget)) {
    setMenu(false);
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    menuBtn.focus();
  }
});
document.addEventListener('click', event => {
  if (nav.classList.contains('open') && !nav.contains(event.target)) setMenu(false);
});
let ticking = false;
function onScroll() {
  ticking = false;
  nav.classList.toggle('solid', scrollY > 24);
  if (!calm) frame.style.setProperty('--p', Math.min(1, scrollY / (innerHeight * .5)).toFixed(3));
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
onScroll();

// The strip scrolls by exactly half its width, so it needs a second copy.
const track = $('.track');
[...track.children].forEach(s => { const c = s.cloneNode(true); c.setAttribute('aria-hidden', 'true'); track.append(c); });

// A basket drawn as a cairn: one stone per asset, biggest at the base (same drawing as the app).
const SERIES = ['#4465C8', '#F3A76C', '#5AB7AA', '#A994DB', '#E6879B'];
const JX = [0, -3, 2.5, -2, 3], JR = [0, -4, 3, -3, 4];
function cairn(ws) {
  const st = ws.map((w, i) => ({ w, c: SERIES[i % 5] })).sort((a, b) => b.w - a.w), max = st[0].w, f = n => n.toFixed(1);
  let y = 97;
  st.forEach((s, i) => { s.rx = (10 + 36 * Math.pow(s.w / max, .75)) * (1 - .06 * i); s.ry = s.rx * .39; });
  st.forEach((s, i) => { y -= i ? (st[i - 1].ry + s.ry) * .78 : s.ry; s.cx = 50 + JX[i % 5] * s.rx / 30; s.cy = y; s.rot = JR[i % 5]; });
  const top = y - st[st.length - 1].ry, k = top < 3 ? 94 / (97 - top) : 1;
  const stones = st.map(s => {
    const e = `cx="${f(s.cx)}" cy="${f(s.cy)}" rx="${f(s.rx)}" ry="${f(s.ry)}" transform="rotate(${s.rot} ${f(s.cx)} ${f(s.cy)})"`;
    return `<ellipse ${e} fill="${s.c}" stroke="rgba(0,0,0,.3)" stroke-width=".6"/><ellipse ${e} fill="url(#gloss)"/>`;
  }).join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="97" rx="38" ry="3" fill="rgba(16,22,58,.22)"/><g transform="translate(50 97) scale(${k.toFixed(3)}) translate(-50 -97)">${stones}</g></svg>`;
}
console.assert((cairn([50, 30, 20]).match(/<ellipse/g) || []).length === 7, 'one shadow plus two ellipses per stone');

// App screens, drawn in HTML so they stay sharp and say the same thing as the page. One example basket throughout.
const row = (k, v) => `<div class="a-row"><span>${k}</span><b>${v}</b></div>`;
const list = (name, sub, ws) => `<div class="a-li"><i>${cairn(ws)}</i><span><b>${name}</b><small>${sub}</small></span></div>`;
const field = (k, v) => `<div class="a-f"><small>${k}</small><b>${v}</b></div>`;
const head = (t, s) => `<h4>${t}</h4><p>${s}</p>`;
const cta = (...b) => `<div class="a-cta">${b.map((t, i) => `<span class="${i ? 'alt' : ''}">${t}</span>`).join('')}</div>`;
const SCREENS = {
  baskets: ['List of baskets with a button to create one', head('Explore', 'Open one, or build your own.') + list('Everyday', 'XLM 60% · USDC 40%', [60, 40]) + list('Mostly Dollars', 'XLM 20% · USDC 80%', [20, 80]) + list('Mostly Lumens', 'XLM 72% · USDC 28%', [72, 28]) + cta('Create basket')],
  basket: ['The Everyday basket: weights, reserves and shares, fully backed', `<div class="a-pic">${cairn([60, 40])}</div>` + head('Everyday', 'XLM 60% · USDC 40%') + '<div class="a-ok">✓ Fully backed</div>' + row('XLM in vault', '124') + row('USDC in vault', '62') + row('Shares', '124') + cta('Deposit', 'Redeem')],
  create: ['Form to create a basket of XLM at 60% and USDC at 40%', head('Build', 'Pick 2 to 5 assets and their weights.') + field('Name', 'Everyday') + field('Testnet XLM', '60%') + field('Testnet USDC', '40%') + '<div class="a-note">Assets and weights can’t be changed after you create the basket.</div>' + cta('Review basket')],
  connect: ['Continue with a passkey or connect Varial', `<div class="a-pic">${cairn([60, 40])}</div>` + head('Connect', 'Your keys stay on your device.') + row('Create a passkey wallet', '›') + row('Use an existing passkey', '›') + row('Varial mobile', '›') + row('Varial extension', '›') + '<div class="a-note">Cairn never asks for a recovery phrase.</div>'],
  add: ['Depositing 3 XLM and 1.5 USDC in proportion to the reserves for 3 shares', head('Deposit', 'In proportion to the reserves.') + '<div class="a-big">3<small>shares</small></div>' + row('You put in', '3 XLM') + row('', '1.5 USDC') + row('You receive', '3 shares') + cta('Approve with passkey')],
  shares: ['Your shares: 3 shares with 3 XLM and 1.5 USDC behind them', head('Your shares', 'Everyday') + `<div class="a-pic">${cairn([60, 40])}</div><div class="a-big">3<small>shares</small></div>` + row('XLM behind them', '3') + row('USDC behind them', '1.5') + cta('Redeem')],
  redeem: ['Redeeming 1 share for 1 XLM and 0.5 USDC', head('Redeem', 'Get back what’s behind your shares.') + '<div class="a-big">1<small>share</small></div>' + row('You return', '1 share') + row('You receive', '1 XLM') + row('', '0.5 USDC') + cta('Approve with passkey')],
  proof: ['Public page of the Everyday basket showing that every share is backed', '<div class="a-url">Example · Stellar Testnet</div>' + `<div class="a-pic">${cairn([60, 40])}</div>` + head('Everyday', 'XLM 60% · USDC 40%') + '<div class="a-ok">✓ Fully backed</div>' + row('Behind one share', '1 XLM') + row('', '0.5 USDC') + row('Recorded reserve', '124 XLM') + row('Vault balance', '124 XLM') + cta('View on Stellar Expert')],
};
$$('[data-screen]').forEach(el => {
  const [label, html] = SCREENS[el.dataset.screen];
  el.innerHTML = `<div class="app" role="img" aria-label="Example. ${label}">${html}</div>`;
});
$$('[data-cairn]').forEach(el => { el.innerHTML = cairn(el.dataset.cairn.split(',').map(Number)); });

// Basket rail arrows
const rail = $('.rail');
$$('[data-dir]').forEach(b => b.addEventListener('click', () => rail.scrollBy({ left: +b.dataset.dir * ($('.bk', rail).offsetWidth + 20), behavior: calm ? 'auto' : 'smooth' })));

const fitRail = () => { $('.rail-btns').style.display = rail.scrollWidth > rail.clientWidth + 1 ? '' : 'none'; };
addEventListener('resize', fitRail);

// How-it-works tabs (arrow keys, Home and End move between them)
const tabs = $$('[role="tab"]');
function pick(t, focus) {
  tabs.forEach(x => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; });
  if (focus) t.focus();
}
tabs.forEach((t, i) => {
  const panel = document.getElementById(t.getAttribute('aria-controls'));
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', t.id);
  t.addEventListener('click', () => pick(t));
  t.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: tabs.length - 1 - i }[e.key];
    if (d !== undefined) { e.preventDefault(); pick(tabs[(i + d + tabs.length) % tabs.length], true); }
  });
});
pick(tabs[0]);
document.documentElement.classList.add('enhanced');
fitRail();
