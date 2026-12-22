// What every page of the app shares: the hill behind it, the bar on top, the tabs of a phone, the footer, dialogs and short notices.
import { me } from '/book.js';
import { esc } from '/card.js';

const LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="50" rx="29" ry="10"/><ellipse cx="32" cy="28" rx="21" ry="8.5" transform="rotate(-5 32 28)"/><ellipse cx="32" cy="9" rx="13" ry="6.5" transform="rotate(5 32 9)"/></svg>';
const PAGES = [['cards', 'Cards'], ['make', 'Make a card'], ['mine', 'Mine']];

export const dollars = n => '$' + Number(n).toLocaleString('en', { minimumFractionDigits: n && n < 1000 ? 2 : 0, maximumFractionDigits: n < 1000 ? 2 : 0 });
export const longDay = date => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
// chain.js marks errors that carry words for people with `told`. Any other error means that we could not reach something.
export const inWords = error => error.told ? error.message : 'We could not reach Stellar. Check your connection and try again.';

// `here` is one of 'cards', 'make', 'mine', or anything else for a page without a tab.
// `hour` picks the light on the hill: 'morning', 'midday', 'golden' or 'night'. Without it the page brings its own background.
export function frame(here, hour) {
  const links = PAGES.map(([id, label]) => `<a href="/${id}/"${id === here ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `<a class="skip" href="#main">Skip to the page</a>
    <header class="bar bar--app"><a class="logo" href="/" aria-label="Cairn home">${LOGO}<span>cairn</span></a><nav aria-label="Main">${links}</nav><a class="purse" href="/mine/" hidden></a></header>
    ${hour ? `<div class="hill hill--mist" aria-hidden="true"><picture><source media="(max-aspect-ratio: 3/4)" srcset="/art/hill/${hour}-tall.webp"><img src="/art/hill/${hour}.webp" alt=""></picture></div>` : ''}`);
  document.body.insertAdjacentHTML('beforeend', `<footer class="foot foot--app"><p>Everything here runs on Stellar’s test network with play money. Cairn does not give financial advice, manage investments or promise returns. Asset names belong to their owners, and none of them sponsor or endorse Cairn.</p>
    <nav aria-label="Footer"><a href="/">What is Cairn?</a><a href="/#questions">Questions</a><a href="https://github.com/cairnfinance/cairn">Website code</a></nav></footer>
    <nav class="tabs" aria-label="Main, at the bottom">${links}</nav>`);
  Object.assign(document.body.dataset, { hour: hour ?? '', tone: hour === 'night' ? 'night' : 'day' });
  const purse = document.querySelector('.purse');
  const show = who => { purse.hidden = !who; if (who) purse.innerHTML = `<span>${esc(who.name || 'You')}</span> <b>${dollars(who.cash)}</b><span class="sr"> of play money</span>`; };
  show(me());
  addEventListener('cairn:me', event => show(event.detail));
}

// One short line at the bottom of the screen. `bad` keeps it there until it is tapped.
export function say(text, bad = false) {
  document.querySelector('.toast')?.remove();
  const toast = document.createElement('p');
  toast.className = `toast${bad ? ' is-bad' : ''}`; toast.setAttribute('role', bad ? 'alert' : 'status'); toast.textContent = text;
  // An open dialog covers everything else on the page, so the notice has to be inside it.
  (document.querySelector('dialog[open]') ?? document.body).append(toast);
  toast.addEventListener('click', () => toast.remove());
  if (!bad) setTimeout(() => toast.remove(), 5000);
}

// Opens a dialog with `html` inside. The first h2 names it and gets the focus. Escape, the cross and a tap outside close it, unless
// `dialog.dataset.busy` is set, which is how a dialog says that money is moving right now.
export function sheet(html, className = '') {
  const dialog = document.createElement('dialog'), title = `sheet-${Date.now()}`;
  dialog.className = `sheet ${className}`; dialog.setAttribute('aria-labelledby', title);
  dialog.innerHTML = `<button class="sheet__close" type="button" aria-label="Close">×</button>${html}`;
  const name = dialog.querySelector('h2'), busy = () => 'busy' in dialog.dataset;
  name.id = title; name.tabIndex = -1;
  dialog.addEventListener('cancel', event => { if (busy()) event.preventDefault(); });
  dialog.addEventListener('click', event => { if (event.detail < 2 && !busy() && (event.target === dialog || event.target.closest('.sheet__close'))) dialog.close(); });
  // Chrome lets a page refuse only the first Escape, and a blocked button leaves the focus outside the dialog. So the key is stopped here.
  // Another dialog on top of this one may still be closed.
  const hold = event => { if (event.key === 'Escape' && busy() && [...document.querySelectorAll('dialog[open]')].at(-1) === dialog) event.preventDefault(); };
  addEventListener('keydown', hold);
  dialog.addEventListener('close', () => { removeEventListener('keydown', hold); dialog.remove(); });
  document.body.append(dialog); dialog.showModal(); name.focus();
  return dialog;
}
