// Light particles over the hill: petals in the morning, rain in a storm, seeds at golden hour, fireflies at night.
const KINDS = {
  morning: { n: 16, make: s => ({ vx: 14 + s * 16, vy: 9 + s * 9, r: 2 + s * 2.4, colour: `rgba(255,${214 + s * 30 | 0},226,.85)`, sway: 20 }) },
  storm: { n: 150, make: s => ({ vx: -190, vy: 980 + s * 420, len: 15 + s * 15, colour: `rgba(214,230,244,${.16 + s * .24})` }) },
  golden: { n: 20, make: s => ({ vx: 9 + s * 12, vy: -5 - s * 7, r: 1.3 + s * 1.8, colour: 'rgba(255,232,178,.85)', sway: 16 }) },
  night: { n: 18, low: true, make: s => ({ vx: 5 - s * 10, vy: -3 + s * 5, r: 1.7 + s * 1.2, colour: 'rgba(214,255,170,1)', sway: 26, blink: true }) },
};

export function makeWeather(canvas) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const ctx = canvas.getContext('2d');
  let kind, bits = [], w = 0, h = 0, last = 0, frame = 0;
  const size = () => {
    const scale = Math.min(devicePixelRatio, 1.5);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * scale; canvas.height = h * scale; ctx.setTransform(scale, 0, 0, scale, 0, 0);
  };
  function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    ctx.clearRect(0, 0, w, h);
    const top = KINDS[kind].low ? h * .66 : 0;
    for (const b of bits) {
      b.x += (b.vx + (b.sway ?? 0) * Math.sin(now / 900 + b.at)) * dt; b.y += b.vy * dt;
      if (b.y > h + 20) b.y = top - 20; else if (b.y < top - 20) b.y = h + 20;
      if (b.x > w + 20) b.x = -20; else if (b.x < -20) b.x = w + 20;
      if (b.len) { ctx.strokeStyle = b.colour; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + b.vx * b.len / b.vy, b.y + b.len); ctx.stroke(); continue; }
      ctx.globalAlpha = b.blink ? Math.max(0, Math.sin(now / 700 + b.at * 3)) : 1;
      ctx.fillStyle = b.colour; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
      if (b.blink) { ctx.globalAlpha *= .22; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 4, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    frame = requestAnimationFrame(tick);
  }
  addEventListener('resize', size);
  return function set(next) {
    if (next === kind) return;
    kind = next; cancelAnimationFrame(frame); size(); ctx.clearRect(0, 0, w, h);
    if (!KINDS[kind] || still.matches) return;
    const { n, low, make } = KINDS[kind];
    bits = Array.from({ length: Math.round(n * Math.min(1, w / 900 + .35)) }, () => ({ x: Math.random() * w, y: low ? h * (.66 + .34 * Math.random()) : Math.random() * h, at: Math.random() * 7, ...make(Math.random()) }));
    last = performance.now(); frame = requestAnimationFrame(tick);
  };
}
