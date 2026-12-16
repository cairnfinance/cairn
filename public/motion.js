import { handRenderer } from './hand.js';
const $ = s => document.querySelector(s);
const toggle = $('#menu');
const nav = $('#navigation');
function menu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  nav.inert = !open;
  nav.classList.toggle('open', open);
}
toggle.hidden = false;
menu(false);
toggle.addEventListener('click', () => menu(nav.inert));
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !nav.inert) {
    menu(false);
    toggle.focus();
  }
});
for (const type of ['click', 'focusin']) {
  document.addEventListener(type, ev => {
    if (!toggle.contains(ev.target) && (!nav.contains(ev.target) || type === 'click')) menu(false);
  });
}

const hero = $('.hero');
const still = $('.hand-still');
const canvas = $('.hand canvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const pause = $('#motion');
const manual = () => pause.getAttribute('aria-pressed') === 'true';
const paused = () => manual() || reduced.matches;
let inView = true;
let x = .5, y = .5, tx = x, ty = y, inputTime = -5000;
let renderer;
function stream(enabled) {
  if(enabled && renderer===undefined){
    // The static Cairn image is also the no-script and reduced-motion view.
    try { renderer=handRenderer(canvas,still) ?? null; }
    catch { renderer=null; }
  }
  renderer?.stream(enabled);
}
let tick = 0, last = 0;
const layers = [...hero.querySelectorAll('[data-depth]')];
const cards = [...hero.querySelectorAll('.quote')];
const foil = $('.foil');

function enter() {
  if (!tick && !paused() && inView && !document.hidden) tick = requestAnimationFrame(advance);
}
function point(ev) {
  if (paused()) return;
  const bounds = hero.getBoundingClientRect();
  tx = ev.clientX / bounds.width;
  ty = Math.max(0, Math.min(1, (ev.clientY - bounds.top) / bounds.height));
  inputTime = performance.now();
  wake();
}
hero.addEventListener('pointermove', point, {passive:true});
hero.addEventListener('pointerdown', point, {passive:true});
hero.addEventListener('pointerleave', ev => {
  // Touch devices send pointerleave immediately after a tap. Keep that pose
  // until the regular idle timeout so a tap works as well as a drag.
  if (ev.pointerType !== 'touch') {
    inputTime = -5000;
    wake();
  }
});
foil.addEventListener('pointermove', ev => {
  if (!paused()) foil.style.setProperty('--shine', (20 + ev.clientX / innerWidth * 60) + '%');
}, {passive:true});

function advance(t) {
  tick = 0;
  if (!inView || document.hidden) return;
  if (paused()) {
    if (!document.body.classList.contains('still')) motion();
    return;
  }
  const dt = Math.min(.07, (t - last) / 1000);
  last = t;
  const idle = t - inputTime > 4000;
  const k = 1 - Math.exp(-dt * (idle ? 2.2 : 7));
  const aimX = idle ? .5 + .34 * Math.sin(t*.0007) : tx;
  const aimY = idle ? .5 + .2 * Math.sin(t*.00045) : ty;
  x += (aimX - x) * k;
  y += (aimY - y) * k;
  const dx = x-.5, dy = y-.5;
  const px = Math.min(innerWidth/1432,innerHeight/860);
  const tilt = innerWidth >= 760;
  for (const layer of layers) {
    const depth = Number(layer.dataset.depth);
    const scale = tilt ? 1 : .4;
    const offset = 'translate3d('+(-dx*depth*16*px*scale)+'px,'+(-dy*depth*12*px*scale)+'px,0)';
    layer.style.transform = depth > 1 ? offset + ' rotateY('+dx*34+'deg) rotateX('+(-dy*30)+'deg) translateZ(2rem)' : offset;
  }
  for (const card of cards) {
    const cx = (card.offsetLeft + card.offsetWidth/2 + card.parentElement.offsetLeft)/hero.offsetWidth;
    const cy = (card.offsetTop + card.offsetHeight/2 + card.parentElement.offsetTop)/hero.offsetHeight;
    const rx = tilt ? Math.max(-1, Math.min(1,(x-cx)*1.45)) : 0;
    const ry = tilt ? Math.max(-1, Math.min(1,(y-cy)*1.38)) : 0;
    card.style.transform = 'perspective(90rem) translate3d('+12*dx*px+'px,'+12*dy*px+'px,0) rotateY('+rx*21+'deg) rotateX('+(-ry*17)+'deg)';
    card.style.setProperty('--light-x', (55+rx*44)+'%');
    card.style.setProperty('--light-y', (55+ry*44)+'%');
  }
  canvas.parentElement.style.transform = 'translate3d('+16*dx*px+'px,'+8*dy*px+'px,0) rotateX('+(-7*dy)+'deg) rotateZ('+2.2*dx+'deg)';
  renderer?.follow(idle ? x : aimX, dt);
  if (idle || Math.abs(x-tx)>.0004 || Math.abs(y-ty)>.0004 || t-inputTime < 1450) enter();
  else tick = -setTimeout(() => { tick = 0; enter(); },4005-(t-inputTime));
}
function wake() {
  if (tick < 0) {clearTimeout(-tick); tick = 0;}
  enter();
}
function motion() {
  const stopped = paused();
  document.body.classList.toggle('still', stopped);
  pause.hidden = reduced.matches;
  pause.setAttribute('aria-label', stopped ? 'Play animation' : 'Pause animation');
  pause.title = pause.getAttribute('aria-label');
  if (stopped) {
    for (const el of [...layers,...cards,canvas.parentElement]) el.style.removeProperty('transform');
    renderer?.still();
  } else wake();
  stream(inView && !document.hidden && !stopped);
  read();
}
pause.addEventListener('click', () => {
  pause.setAttribute('aria-pressed', String(!manual()));
  motion();
});
reduced.addEventListener('change', motion);
new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting;
  stream(inView && !paused() && !document.hidden);
  if (inView) wake();
}).observe(hero);
document.addEventListener('visibilitychange', motion);

const statement = $('.manifesto');
const words = [];
for (const node of [...statement.childNodes]) {
  if (node.nodeType !== Node.TEXT_NODE) continue;
  const runs = node.textContent.split(/(\s+)/).map(part => {
    if (!part.trim()) return document.createTextNode(part);
    const word = document.createElement('span');
    word.textContent = part;
    words.push(word);
    return word;
  });
  node.replaceWith(...runs);
}
statement.classList.add('reading');
function read() {
  const top = statement.getBoundingClientRect().top;
  const fraction = paused() ? 1 : (.95 * innerHeight - top) / (.75 * innerHeight);
  words.forEach((span,i)=>span.classList.toggle('bright', i < fraction*words.length));
}
window.addEventListener('scroll',read,{passive:true});
window.addEventListener('resize',read);

const stats = $('.numbers');
const figures = [...stats.querySelectorAll('dd span')].map(el=>({el,value:Number(el.textContent)}));
const count = new IntersectionObserver(([entry])=>{
  if(entry.intersectionRatio < .4) return;
  count.disconnect();
  const start=performance.now();
  function step(t) {
    const elapsed=paused() ? 1 : Math.max(0,Math.min(1,(t-start)/1400));
    figures.forEach(({el,value})=>{ el.textContent=Math.round(value*(1-(1-elapsed)**3)); });
    if(elapsed<1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
},{threshold:[.4]});
count.observe(stats);
motion();

// Pair the pilot explanation with its illustrative phone screen.
// All three explanations remain readable when scripts are unavailable.
const steps=[...document.querySelectorAll('[data-step]')];
const scenes=[...document.querySelectorAll('[data-scene]')];
const preview=$('.preview');
const descriptions=[
  preview.getAttribute('aria-label'),
  'Mobile concept showing 10 test USDC split equally between XLM and USDC for 10 basket shares.',
  'Mobile concept showing 10 shares redeemable for 10 test XLM and 5 test USDC.'
];
function showStep(index) {
  steps.forEach((button,i)=>{
    const active=i===index;
    button.setAttribute('aria-expanded', String(active));
    button.setAttribute('aria-disabled', String(active));
    document.getElementById(button.getAttribute('aria-controls')).hidden=!active;
    scenes[i].hidden=!active;
  });
  preview.setAttribute('aria-label', descriptions[index]);
  $('.scene-label span').textContent='/ 0'+(index+1);
}
steps.forEach((button,i)=>{
  button.disabled=false;
  button.addEventListener('click',()=>showStep(i));
});
showStep(0);
preview.addEventListener('pointermove', ev=>{
  if(paused() || ev.pointerType!=='mouse') return;
  const box=preview.getBoundingClientRect();
  preview.style.setProperty('--rx',(9-12*(ev.clientY-box.top)/box.height)+'deg');
  preview.style.setProperty('--ry',(-17+24*(ev.clientX-box.left)/box.width)+'deg');
},{passive:true});
preview.addEventListener('pointerleave',()=>{
  preview.style.removeProperty('--rx');
  preview.style.removeProperty('--ry');
});

const reveal=new IntersectionObserver(entries=>{
  for(const item of entries){
    if(!item.isIntersecting) continue;
    if(!paused()) item.target.classList.add('arrive');
    reveal.unobserve(item.target);
  }
},{threshold:.13});
for(const el of document.querySelectorAll('.chapter-head,.object,.ring,.preview,.questions-layout,.signal,.signature')){
  reveal.observe(el);
}
