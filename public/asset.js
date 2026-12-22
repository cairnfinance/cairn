// assetSheet(id, book) opens a dialog with what a beginner should know about one asset: what it does for you, what can go wrong, who can freeze it.
import { usable } from '/basket.js';
import { PLACES, coin, esc, stackHTML } from '/card.js';
import { dollars, longDay, sheet } from '/frame.js';

const FREEZE = {
  nobody: () => 'Nobody can freeze it or take it back.',
  'can-freeze': who => `${who} can freeze it. Then you cannot send or sell it until it is unfrozen.`,
  'can-freeze-and-take-back': who => `${who} can freeze it, so that you cannot send or sell it. They can also take it back from you.`,
};
const price = usd => usd < 1 ? `$${usd.toPrecision(3)}` : dollars(usd);
// The facts are rounded to one decimal already. Rounding them again would turn a fall of 48.55% into 48%.
const change = pct => `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`;
const where = venue => venue === 'Already dollars' ? 'it already is dollars' : `on ${venue.replace('Stellar built-in', 'Stellar’s own')}`;
// Two links to one website need two names, and most sources are the file in which a company lists its tokens.
const site = url => { const { host, pathname } = new URL(url); return host.replace(/^www\./, '') + (pathname.endsWith('/stellar.toml') ? ' (list of its tokens)' : ''); };

export function assetSheet(id, book) {
  const asset = book.asset(id), { facts, history } = asset, pool = asset.kind === 'pool', { year, worstFall } = facts;
  const maker = pool ? 'The people behind this pool, or behind what is in it,' : asset.by ?? 'The company that makes it';
  const [one, two] = (asset.pair ?? []).map(half => book.asset(half).ticker);
  const rows = [
    asset.price && ['Price', price(asset.price.usd), `checked ${longDay(asset.price.checked)}`],
    ['Past year', change(year.pct), `up to ${longDay(year.to)}`],
    ['Worst fall', worstFall.pct ? change(-worstFall.pct) : 'None',worstFall.pct ? `from ${longDay(worstFall.from)} to ${longDay(worstFall.to)}` : 'in the last five years'],
    facts.yearlyPct && [pool ? 'Fees a year' : 'Interest a year', `${facts.yearlyPct}%`, 'now, can change'],
    ...[[1000, facts.sell1000], [10000, facts.sell10000]].map(([usd, { costPct, venue }]) => costPct != null && [`Selling $${usd.toLocaleString('en')} costs`, costPct ? dollars(usd * costPct / 100) : 'Nothing', where(venue)]),
  ].filter(Boolean);
  const links = [...asset.sources.map(url => [url, site(url)]), [history.url, history.source]].filter(([url]) => url.startsWith('https://'));
  return sheet(`<div class="asset-top">${PLACES.includes(id) ? stackHTML({ [id]: 100 }, book.assets, 42) : coin(id)}
      <div><h2>${esc(asset.name)}</h2><p class="soft">${esc(asset.ticker)}${asset.by ? `, ${pool ? 'a pool on' : 'made by'} ${esc(asset.by)}` : ''}</p></div></div>
    ${usable(asset) ? '' : `<p class="asset-locked"><b>You cannot put this in a card.</b> ${esc(asset.lockedReason)}</p>`}
    <h3>What it does for you</h3><p>${esc(asset.good)}</p>
    ${pool ? `<h3>What is inside</h3><p>Half ${esc(one)} and half ${esc(two)}, ${dollars(facts.insideUsd)} in all right now. When one price moves, the pool swaps some of one for the other, so how much you have of each keeps changing.</p>` : ''}
    <h3>What can go wrong</h3><p>${esc(asset.risk)}</p>
    <h3>Who can freeze it</h3><p>${esc(FREEZE[asset.freeze](maker))}</p>
    <dl>${rows.map(([name, value, note]) => `<div><dt>${name} <span class="soft">${esc(note)}</span></dt><dd class="num">${value}</dd></div>`).join('')}</dl>
    ${history.standIn ? `<p class="asset-note soft">About the past: ${esc(history.standIn)}</p>` : ''}
    <p class="asset-note">Sources: ${links.map(([url, name]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>`).join(', ')}</p>
    ${usable(asset) ? `<a class="pebble pebble--quiet pebble--small" href="/cards/?with=${esc(id)}">Cards with ${esc(asset.name)}</a>` : ''}`, 'asset');
}
