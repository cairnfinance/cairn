// Cracking a stone: three taps, five cards. `room` is where the stone sits, `onOpen()` runs when it splits.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(done => setTimeout(done, still() ? 0 : ms));
const some = (least, most) => least + Math.random() * (most - least);
const ROCK = ['#8b93a3', '#b3bac6', '#6d7486'], CRYSTAL = ['#7b4fd6', '#f2a93b', '#d9c9ff', '#3d3fb8'];
let split;                                  // the stone that opened last: the cards fly out of it

// Which five cards a stone holds: by different makers as far as possible, and those in `last` (numbers) only when there is nothing else.
export function pickFive(cards, last = []) {
  const all = cards.map(card => [Math.random() + last.includes(card.number), card]).sort(([a], [b]) => a - b).map(([, card]) => card);
  const makers = new Set(), id = card => card.maker.address ?? card.maker.name;
  const first = all.filter(card => !makers.has(id(card)) && makers.add(id(card)));
  return [...new Set([...first, ...all])].slice(0, 5);
}

// `say(text, state)` tells what happened after the first and the second tap. A room that already has a stone gets the new one from above.
export function makeGeode(room, { say = () => {}, onOpen }) {
  const old = room.querySelector('.geode'), stone = document.createElement('button');
  stone.type = 'button'; stone.className = 'geode'; stone.dataset.state = 0;
  stone.setAttribute('aria-label', 'Crack the stone. It takes three taps.');
  stone.innerHTML = `<span class="geode__light"></span><span class="geode__body">${[0, 1, 2, 3, 4].map(n => `<img src="/art/geode/${n}.webp" alt="" width="720" height="720" draggable="false">`).join('')}</span>`;
  old?.remove(); room.append(stone);
  const body = stone.lastElementChild;

  function loose(kind, style, frames, options) {
    const bit = document.createElement('i'); bit.className = kind; bit.style.cssText = style;
    stone.append(bit); bit.animate(frames, options).onfinish = () => bit.remove();
  }
  // What a blow does to everything around it: pieces fly from `x`, `y` (percent of the picture) and fall, dust rolls out, the ground gives way.
  function blow(force, pieces, colours, x = 48, y = 40) {
    if (still()) return;
    const unit = stone.offsetWidth / 100;
    for (let i = 0; i < pieces; i++) {
      const side = some(-32, 32) * force, up = some(20, 74) * force, turn = some(-600, 600), size = some(1.2, 3.8);
      loose('geode__bit', `left:${x}%;top:${y}%;width:${size}%;height:${size * some(.6, 1)}%;background:${colours[i % colours.length]}`, Array.from({ length: 9 }, (_, step) => {
        const t = step / 8;
        return { transform: `translate(${side * t * unit}px, ${(90 * t * t - up * t) * unit}px) rotate(${turn * t}deg)`, opacity: t < .8 ? 1 : 0 };
      }), some(620, 920));
    }
    for (const side of [-1, -.6, .6, 1]) loose('geode__dust', '', [{ transform: `translate(${side * 8 * unit}px) scale(.3)`, opacity: .8 },
      { transform: `translate(${side * some(20, 30) * force * unit}px, ${some(-4, 0) * unit}px) scale(${force})`, opacity: 0 }], { duration: some(420, 640), easing: 'cubic-bezier(.1, .7, .3, 1)' });
    room.animate({ translate: ['0 0', `0 ${5 * force}px`, `0 ${-3 * force}px`, `0 ${force}px`, '0 0'] }, 240);
  }

  if (old && !still()) {
    body.animate([{ transform: 'translateY(-150%) rotate(-14deg)', easing: 'cubic-bezier(.5, 0, 1, .7)' }, { transform: 'scale(1.06, .92)', offset: .6, easing: 'ease-out' },
      { transform: 'translateY(-2.5%) scale(.985, 1.02)', offset: .8 }, { transform: 'none' }], 580);
    setTimeout(blow, 340, 1.2, 0);
  }

  stone.addEventListener('click', async event => {
    const state = Number(stone.dataset.state) + 1;
    if (state > 3) return;
    stone.dataset.state = state;
    navigator.vibrate?.(state === 3 ? [25, 60, 90] : 22 * state);
    // It leans away from the finger. A key press has no place, so it lands near the top.
    const box = stone.getBoundingClientRect(), x = event.detail ? 100 * (event.clientX - box.left) / box.width : 44, y = event.detail ? 100 * (event.clientY - box.top) / box.height : 24;
    const lean = Math.max(-1, Math.min(1, (x - 48) / 26)) * (1.6 + state);
    blow(.6 + state * .2, 4 + state * 3, ROCK, x, y);
    if (state < 3) {
      if (!still()) body.animate([{ transform: 'none' }, { transform: `translateY(1.4%) rotate(${lean}deg) scale(1.035, .95)`, offset: .16 }, { transform: `translateY(-1.4%) rotate(${lean * -.7}deg) scale(.985, 1.025)`, offset: .46 },
        { transform: `rotate(${lean * .3}deg)`, offset: .74 }, { transform: 'none' }], { duration: 320 + 60 * state, easing: 'ease-out' });
      return say(state === 1 ? 'It cracked. Two more taps.' : 'Light is coming out. One more tap.', state);
    }
    stone.disabled = true; split = stone;
    await wait(280);                        // the light fills the stone before it gives way
    stone.classList.add('is-open'); blow(1.7, 26, [...ROCK, ...CRYSTAL]);
    onOpen();
  });
  return stone;
}

// Throws the cards out of the stone, face down, into a hand. Then they turn over one by one, each when it can be seen:
// on a phone the hand is a row to swipe. Resolves when every card in view has turned over.
// `draw(card)` returns the card's HTML: use cardHTML with `down: true`, so that there is something to turn over.
export async function dealFan(fan, cards, draw) {
  const middle = (cards.length - 1) / 2;
  fan.innerHTML = cards.map((card, i) => `<div style="--i:${i - middle}">${draw(card)}</div>`).join('');
  const places = [...fan.children], centre = el => { const box = el.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; };
  // Somebody who taps a fourth time must not open the card that just landed under their finger.
  fan.inert = true;
  const [x, y] = centre(split?.isConnected ? split : fan), from = places.map(centre);
  if (!still()) await Promise.all(places.map((place, i) => place.animate([
    { translate: `${x - from[i][0]}px ${y - from[i][1]}px`, scale: .16, rotate: `${some(-50, 50)}deg`, opacity: 0, easing: 'cubic-bezier(.1, .7, .4, 1)' }, { opacity: 1, offset: .1 },
    { translate: '0 -9%', scale: 1.17, rotate: '0deg', offset: .62, easing: 'cubic-bezier(.6, 0, 1, .8)' }, { translate: '0 0', scale: .96, rotate: '0deg', offset: .84, easing: 'ease-out' },
    { translate: '0 0', scale: 1, rotate: '0deg' }], { duration: 660, delay: i * 85, fill: 'backwards' }).finished));
  // A card turns over once its picture is there, but a slow connection never holds the hand back for long.
  const late = new Promise(done => setTimeout(done, 2500));
  let line = wait(120);
  // Not img.decode(): that one only answers with a new frame, and on a quiet page it kept the cards face down until `late`.
  const here = img => img.complete || new Promise(done => { img.onload = img.onerror = done; });
  const turn = async place => {
    await Promise.race([late, Promise.all([...place.querySelectorAll('img')].map(here))]);
    place.firstElementChild.classList.remove('is-down');
    if (!still()) place.animate([{ scale: 1, translate: '0 0', filter: 'brightness(1)', zIndex: 6, easing: 'cubic-bezier(.2, .8, .4, 1)' }, { scale: 1.15, translate: '0 -8%', filter: 'brightness(1.5)', offset: .45, easing: 'cubic-bezier(.7, 0, 1, .7)' },
      { scale: .96, translate: '0 0', filter: 'brightness(1.12)', offset: .82, easing: 'ease-out' }, { scale: 1, translate: '0 0', filter: 'brightness(1)', zIndex: 6 }], 500);
    await wait(210);
  };
  await new Promise(done => {
    const watch = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) { watch.unobserve(target); line = line.then(() => turn(target)); }
      line.then(done);
    }, { threshold: .55 });
    places.forEach(place => watch.observe(place));
  });
  await wait(300);
  fan.inert = false;
  fan.scrollLeft = (fan.scrollWidth - fan.clientWidth) / 2;       // a row to swipe starts at its middle card, where the hand was dealt
}
