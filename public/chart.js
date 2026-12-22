// How a mix would have done, drawn from real daily prices.
//   pastChart(el, { mix, history, assets })  draws it in `el` and returns { show(mix) }, which draws another mix in its place.
//   Write class="chart" on `el` in the page itself: then its room is there before the prices are.
import { past, worstFall } from './basket.js';
import { esc } from './card.js';

// The button, how the sentence says it, and the days to look back. A year has 365 days here, as on the cards.
export const SPANS = [['1 year', 'a year ago', 365], ['3 years', 'three years ago', 1096], ['Since 2022', 'in May 2022', Infinity]];

// What $100 in a mix became on each day of a span, and its deepest fall. `start` is the first day, counted from history.from.
export function lookBack(mix, { series }, days) {
  const last = series.xlm.length - 1, start = Math.max(0, last - days), values = past(mix, series, start, last).map(value => value * 100);
  return { start, values, fall: worstFall(values) };
}

// Round dollar lines around the values. They never come closer than $90 and $110, so a basket that hardly moves looks like one.
export function scale(values) {
  const min = Math.min(90, ...values), max = Math.max(110, ...values);
  const step = [10, 20, 50].find(size => Math.ceil(max / size) - Math.floor(min / size) <= 4) ?? 100;
  return { low: Math.floor(min / step) * step, high: Math.ceil(max / step) * step, step };
}

const LEFT = 42, RIGHT = 12, TOP = 10, BOTTOM = 30;      // room around the line for the dollars, the pebble and the months
const money = value => `$${Math.round(value)}`;
// Made once: making one takes longer than all the sums, and a slider asks for a new picture twenty times a second.
const [short, dayMonth, monthOnly] = [{ day: 'numeric', month: 'short', year: 'numeric' }, { day: 'numeric', month: 'short' }, { month: 'short' }]
  .map(parts => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...parts }).format);
// "7 Oct to 4 Dec 2026", and both years when they differ.
const between = (from, to) => `${from.getUTCFullYear() === to.getUTCFullYear() ? dayMonth(from) : short(from)} to ${short(to)}`;
const link = (url, text) => url.startsWith('https://') ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);

export function pastChart(el, { mix, history, assets }) {
  el.classList.add('chart');
  el.innerHTML = `<div class="chart-top"><p class="chart-say" role="status"></p>
    <div class="chips chart-spans" role="group" aria-label="How far to look back">${SPANS.map(([name], i) => `<button class="chip" type="button" aria-pressed="${!i}">${name}</button>`).join('')}</div></div>
    <p class="chart-day" aria-hidden="true"></p>
    <div class="chart-plot"><svg aria-hidden="true"><g class="chart-lines"></g><g class="chart-now"><path/><ellipse rx="9" ry="7"/></g></svg><input type="range" min="0" aria-label="Move along the days"></div>
    <p class="chart-fall"></p>
    <details class="chart-news"><summary>What happened in this time</summary><div></div></details>
    <details class="chart-from"><summary>Where these prices come from</summary><div></div></details>
    <div class="sr chart-table"></div>`;
  const $ = name => el.querySelector(`.chart-${name}`), slider = $('plot').querySelector('input'), [hair, pebble] = $('now').children, buttons = [...$('spans').children];
  const still = matchMedia('(prefers-reduced-motion: reduce)'), at = day => new Date(Date.parse(history.from) + day * 864e5), dayOf = date => (Date.parse(date) - Date.parse(history.from)) / 864e5;
  // `now` is what the chart says. `shown`, `low` and `high` are what is drawn: they glide towards it.
  let span = 0, now, last, shown, low, high, day, width = 0, height = 0, frame = 0;

  const x = i => LEFT + i * (width - LEFT - RIGHT) / last, y = value => TOP + (high - value) * (height - TOP - BOTTOM) / (high - low);
  const line = (from, to) => `M${shown.slice(from, to + 1).map((value, i) => `${x(from + i).toFixed(1)} ${y(value).toFixed(1)}`).join('L')}`;

  function draw() {
    if (!width || !now) return;
    const floor = height - BOTTOM, { from, to } = now.fall; let html = '';
    for (let value = now.low; value <= now.high; value += now.step) {
      const at = y(value);
      if (at > 0 && at < floor + TOP) html += `<path class="chart-grid${value === 100 ? ' is-start' : ''}" d="M${LEFT} ${at}H${width - RIGHT}"/><text x="${LEFT - 9}" y="${at + 5}" text-anchor="end">$${value}</text>`;
    }
    for (const [i, name] of now.months) html += `<path class="chart-grid is-start" d="M${x(i)} ${floor}v9"/><text x="${x(i) + 5}" y="${height - 7}">${name}</text>`;
    for (const event of now.events) html += `<circle class="chart-event" cx="${x(dayOf(event.from) - now.start)}" cy="${floor}" r="3.5"/>`;
    html += `<path class="chart-line" d="${line(0, last)}"/>`;
    if (now.fell) html += `<path class="chart-line is-worst" d="${line(from, to)}"/>${[from, to].map(i => `<circle class="chart-end" cx="${x(i)}" cy="${y(shown[i])}" r="5.5"/>`).join('')}`;
    $('lines').innerHTML = html;
    place();
  }

  // The pebble rests on the last day and rolls along the line to the day somebody points at.
  function place() {
    if (!width) return;
    $('now').setAttribute('transform', `translate(${x(day)})`);
    hair.setAttribute('d', day === last ? '' : `M0 ${TOP}V${height - BOTTOM}`);
    pebble.setAttribute('cy', y(shown[day]));
  }
  function read(to) {
    day = Math.max(0, Math.min(last, to));
    const date = at(now.start + day), iso = date.toISOString().slice(0, 10), event = now.events.findLast(one => one.from <= iso && iso <= one.to);
    slider.value = day; slider.setAttribute('aria-valuetext', `${short(date)}: ${money(now.values[day])}${event ? `. ${event.name}` : ''}`);
    $('day').innerHTML = `${short(date)} <b class="num">${money(now.values[day])}</b>${event ? ` <span>${esc(event.name)}</span>` : ''}`;
    place();
  }

  // Each picture goes a part of the way that is left, so a new mix in the middle of a glide only changes where it goes.
  function glide() {
    let left = 0;
    const near = (a, b) => { left = Math.max(left, Math.abs(b - a)); return a + (b - a) * .24; };
    shown = now.values.map((value, i) => near(shown[i], value)); low = near(low, now.low); high = near(high, now.high);
    if (left < .02) land(); else { draw(); frame = requestAnimationFrame(glide); }
  }
  function land() { cancelAnimationFrame(frame); frame = 0; shown = now.values; ({ low, high } = now); draw(); }

  function update() {
    const empty = !Object.keys(mix).length, [, ago, days] = SPANS[span], tell = text => { if ($('say').textContent !== text) $('say').textContent = text; };
    el.classList.toggle('is-empty', empty);
    if (empty) return tell('Add an asset to see how it would have done.');
    const found = lookBack(mix, history, days), { start, values, fall } = found, same = now?.start === start;
    now = { ...found, ...scale(values), fell: Math.round(fall.pct) > 0, events: history.events.filter(event => dayOf(event.from) >= start), months: same ? now.months : months(start, start + values.length - 1) };
    last = slider.max = values.length - 1;
    if (!same) day = last;
    tell(`$100 ${ago} would be ${money(values[last])} today.`);
    $('fall').innerHTML = now.fell ? `<i></i>The worst stretch: down ${Math.round(fall.pct)}% from ${between(at(start + fall.from), at(start + fall.to))}.` : 'It never fell by even 1% in this time.';
    $('news').hidden = !now.events.length;
    $('news').lastElementChild.innerHTML = now.events.map(event => `<p><b>${esc(event.name)}</b>, ${between(new Date(event.from), new Date(event.to))}. ${esc(event.what)} ${link(event.source, 'Read more')}</p>`).join('');
    $('from').lastElementChild.innerHTML = `<p>One price for each day, the last one of that day, up to ${short(at(start + last))}. A fall that was over by the evening does not show. The $100 is split as the mix says on the first day, and then nobody touches it.</p>${
      assets.filter(asset => Object.hasOwn(mix, asset.id)).map(({ ticker, history: { source, url, standIn } }) => `<p><b>${esc(ticker)}</b>: ${link(url, source)}. ${esc(standIn ?? '')}</p>`).join('')}`;
    $('table').innerHTML = `<table><caption>What $100 became</caption><tr><th scope="col">Day</th><th scope="col">Worth</th></tr>${[...new Set([0, fall.from, fall.to, last])].map(i => `<tr><td>${short(at(start + i))}</td><td>${money(values[i])}</td></tr>`).join('')}</table>`;
    // Another span has another number of days, so the old line is stretched to it before it glides.
    if (shown && shown.length !== values.length) shown = values.map((_, i) => shown[Math.round(i * (shown.length - 1) / last)]);
    if (!shown || still.matches) land(); else frame ||= requestAnimationFrame(glide);
    read(day);
  }

  // The first day of every third month in a short span, of every year in a long one. A name starts at its day, as on a ruler.
  function months(from, to) {
    const found = [];
    for (let i = from; i <= to - (to - from) * .1; i++) {
      const date = at(i), month = date.getUTCMonth();
      if (date.getUTCDate() === 1 && month % (to - from > 366 ? 12 : 3) === 0) found.push([i - from, month ? monthOnly(date) : date.getUTCFullYear()]);
    }
    return found;
  }

  $('spans').addEventListener('click', event => {
    const picked = buttons.indexOf(event.target.closest('button'));
    if (picked < 0 || picked === span) return;
    span = picked; buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === span)); update();
  });
  for (const type of ['pointerdown', 'pointermove']) slider.addEventListener(type, event => { const box = slider.getBoundingClientRect(); read(Math.round((event.clientX - box.left) / box.width * last)); });
  slider.addEventListener('input', () => read(Number(slider.value)));
  slider.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') read(last); });
  slider.addEventListener('blur', () => read(last));
  new ResizeObserver(([{ contentRect }]) => { ({ width, height } = contentRect); draw(); }).observe($('plot'));
  update();
  return { show(next) { mix = next; update(); } };
}
