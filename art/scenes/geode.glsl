// The card pack: a round grey stone that cracks, glows and splits. STATE 0 whole, 1 first crack, 2 wide cracks, 3 left half, 4 right half.
// One seam runs through every state, so the first crack is also the edge the two halves break along. The camera never moves.
//   for s in 0 1 2 3 4; do art/.venv/Scripts/python art/render.py scenes/geode.glsl --out public/art/geode/$s --layers 1 --size 720x720 \
//     --spp 250 --bloom .75 --define STATE=$s && mv public/art/geode/$s-creature.webp public/art/geode/$s.webp; done
#ifndef STATE
#define STATE 0
#endif
#define CAM_POS vec3(0., 1.5, 10.)
#define CAM_AT vec3(0., 0., 0.)
#define FOV 20.4
#define APERTURE 0.
#define BOUND vec4(0., 0., 0., 2.)
#define SUN_DIR vec3(-.55, .85, .55)
#define SUN_COL vec3(2.1, 2.0, 1.85)

// The soft daylight of the stone sprites, with a window and a dark side for the crystals to mirror.
vec3 sky(vec3 rd) {
  vec3 c = mix(vec3(.62, .60, .58), vec3(.62, .74, .95), smoothstep(-.2, .7, rd.y)) * .95;
  c *= mix(.72, 1., smoothstep(.35, -.25, rd.x));
  return c + vec3(1.5, 1.45, 1.35) * smoothstep(.80, .90, dot(rd, normalize(vec3(-.55, .62, .56))));
}
Hit ground(vec3 p) { return Hit(p.y + 1.07, 1); }

// ---------------------------------------------------------------- the seam and the cracks
const vec2 K[9] = vec2[](vec2(-1.3, .02), vec2(-.92, .10), vec2(-.66, -.07), vec2(-.40, .09), vec2(-.12, -.06), vec2(.16, .08), vec2(.44, -.10), vec2(.72, .07), vec2(1.3, -.04));
float seam(vec3 p) {
  float x = K[0].y;
  for (int i = 0; i < 8; i++) x = mix(x, K[i + 1].y, clamp((p.y - K[i].x) / (K[i + 1].x - K[i].x), 0., 1.));
  return x + .07 * sin(p.z * 4.1 + 1.) * smoothstep(.75, .3, p.z) + .018 * (noise(p * 9.) - .5);
}
// Side cracks as lines on the stone's front, measured in angle from the middle: start, end, and width at each end.
float crack(vec2 s, vec2 a, vec2 b, float wa, float wb) {
  vec2 pa = s - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h) - mix(wa, wb, h);
}
// Below zero inside a crack.
float cracks(vec3 p) {
  float r = length(p), side = abs(p.x - seam(p));
  vec3 n = p / max(r, .001); vec2 s = n.xy / max(length(n.xy), .001) * acos(clamp(n.z, -1., 1.)); s += .035 * (vec2(noise(p * 8.), noise(p * 8. + 9.)) - .5);
#if STATE == 1
  float d = side - .044 * smoothstep(-.20, .45, p.y) * smoothstep(-.5, .1, p.z) + .25 * smoothstep(-.02, -.34, p.y);   // closes, then its glow fades
  d = min(d, crack(s, vec2(-.10, .456), vec2(-.36, .37), .020, .012)); d = min(d, crack(s, vec2(-.36, .37), vec2(-.50, .18), .012, -.004));
  d = min(d, crack(s, vec2(.078, .80), vec2(.32, .73), .018, .010)); d = min(d, crack(s, vec2(.32, .73), vec2(.42, .57), .010, -.004));
#else
  float d = side - .125 * smoothstep(1.3, .1, abs(p.y));
  d = min(d, crack(s, vec2(-.10, .456), vec2(-.40, .37), .095, .075)); d = min(d, crack(s, vec2(-.40, .37), vec2(-.60, .14), .075, .085));
  d = min(d, crack(s, vec2(-.60, .14), vec2(-.98, .10), .085, .050)); d = min(d, crack(s, vec2(-.98, .10), vec2(-1.40, -.12), .050, .0));
  d = min(d, crack(s, vec2(.078, .80), vec2(.36, .72), .080, .065)); d = min(d, crack(s, vec2(.36, .72), vec2(.58, .48), .065, .070));
  d = min(d, crack(s, vec2(.58, .48), vec2(1.02, .52), .070, .040)); d = min(d, crack(s, vec2(1.02, .52), vec2(1.40, .75), .040, .0));
  d = min(d, crack(s, vec2(.08, .16), vec2(.42, .02), .100, .085)); d = min(d, crack(s, vec2(.42, .02), vec2(.62, -.26), .085, .075));
  d = min(d, crack(s, vec2(.62, -.26), vec2(1.02, -.28), .075, .045)); d = min(d, crack(s, vec2(1.02, -.28), vec2(1.45, -.05), .045, .0));
  d = min(d, crack(s, vec2(-.06, -.12), vec2(-.38, -.28), .095, .080)); d = min(d, crack(s, vec2(-.38, -.28), vec2(-.52, -.62), .080, .055));
  d = min(d, crack(s, vec2(-.52, -.62), vec2(-.86, -.86), .055, .0)); d = min(d, crack(s, vec2(-.60, .14), vec2(-.38, -.28), .060, .060));
  d = min(d, crack(s, vec2(.09, -.42), vec2(.38, -.62), .080, .055)); d = min(d, crack(s, vec2(.38, -.62), vec2(.52, -1.0), .055, .0));
#endif
  return d * .7 * min(r, 1.);
}

// ---------------------------------------------------------------- crystals
// A bed of six-sided points seen along direction n. x: height 0 to 1, y: this crystal's number, z: this facet's number.
vec3 bed(vec3 n, float k) {
  vec3 q = n * k, i = floor(q), f = q - i, best = vec3(0);
  for (int a = 0; a < 27; a++) {
    vec3 g = vec3(a % 3, (a / 3) % 3, a / 9) - 1., h = hash33(i + g + 40.), o = g + h - f; float off = dot(o, n);
    o -= n * off; vec3 t = normalize(cross(n, h - .5 + .01)), b = cross(n, t); vec2 u = vec2(dot(o, t), dot(o, b));
    vec3 e = abs(vec3(u.x, .5 * u.x + .866 * u.y, .5 * u.x - .866 * u.y)); float m = max(e.x, max(e.y, e.z));
    float top = (.55 + .45 * h.x) * (1.15 - m / (.50 + .30 * h.y)) - .8 * abs(off);
    if (top > best.x) best = vec3(top, h.z, hash11(h.z * 97. + (m == e.x ? sign(u.x) : m == e.y ? 2. + sign(.5 * u.x + .866 * u.y) : 5. + sign(.5 * u.x - .866 * u.y)) * 7.));
  }
  return best;
}

// The white quartz ring of a wishing stone, 0 to 1.
float ring(vec3 p) {
  float h = dot(p, vec3(.30, .92, -.24)) + .05 * sin(atan(p.z, p.x) * 2. + 1.) + .03 * (noise(p * 5.) - .5) - .20;
  return max(smoothstep(.046, .034, abs(h)), .8 * smoothstep(.013, .007, abs(h + .105 + .02 * sin(p.x * 5.))));
}
float rind(vec3 p) {
  p.xz *= 1. + .10 * p.y; p.y *= .955;   // a little egg-shaped
  float r = length(p); vec3 n = p / max(r, .001);
  return r - 1. - .065 * (noise(n * 1.9 + 3.) - .5) - .014 * (noise(n * 5.5) - .5) - ring(p) * .012;
}

const vec3 WARM = vec3(1., .47, .07), HOT = vec3(4.6, 3.3, 1.35);

// From the picture to the unbroken stone: the halves are turned to show their insides.
#if STATE > 2
const float SIDE = STATE == 3 ? 1. : -1.;
vec3 toStone(vec3 p) { p -= vec3(-.66 * SIDE, -.02, 0); p.xz *= rot(-.74 * SIDE); p.yz *= rot(.16); p.xy *= rot(.10 * SIDE); return p; }
#else
vec3 toStone(vec3 p) { return p; }
#endif

Hit creature(vec3 p) {
#if STATE == 0
  return Hit(rind(p) * .8, 100);
#elif STATE < 3
  float r = length(p), c = cracks(p), d = rind(p) - .022 * smoothstep(.10, .0, c) * float(STATE - 1);
  d = smax(d, -c, .010);
  if (r > 1.12) return Hit(d * .7, 100);
  #if STATE == 1
  float core = r - .76;
  #else
  float core = (r - .58 - .27 * bed(p / r, 4.6).x) * .4;
  #endif
  return d * .7 < core ? Hit(d * .7, 100) : Hit(core, 103);
#else
  p = toStone(p);
  float r = length(p), out_ = rind(p), side = (p.x - seam(p)) * SIDE * .8, in_ = (.80 - .23 * bed(p / max(r, .001), 4.6).x - r) * .4;
  float d = max(max(out_, in_), side);
  return Hit(d * .85, d == side ? 101 : d == in_ ? 102 : 100);
#endif
}

Mat gem(vec3 b) {
  vec3 c = mix(vec3(.030, .055, .46), vec3(.27, .07, .60), smoothstep(.15, .65, b.y)); c = mix(c, vec3(.52, .48, 1.), smoothstep(.35, .95, b.x) * .75);
  bool gold = b.y > .80; if (gold) c = mix(vec3(.62, .28, .02), vec3(1., .74, .22), smoothstep(.1, .8, b.x));
  Mat a = Mat(c * (.55 + .9 * b.z), .05, 0., 1., c * (.10 + .55 * b.z * b.z), 0., 0., vec3(1));
  if (b.z > .955) a.emi += vec3(3.2, 3.0, 3.6);
  return a;
}
// What a broken face shows, from the skin inwards: grey rind, chalk, blue agate, gold, then the roots of the crystals.
Mat bands(vec3 p, float deep) {
  deep += .016 * (noise(p * 7.) - .5) + .006 * noise(p * 26.);
  vec3 c = mix(vec3(.19, .19, .205), vec3(.66, .64, .60), smoothstep(.070, .080, deep));
  c = mix(c, vec3(.20, .28, .60), smoothstep(.105, .110, deep)); c = mix(c, vec3(.60, .64, .80), smoothstep(.128, .133, deep));
  c = mix(c, vec3(.86, .50, .10), smoothstep(.150, .155, deep));
  // roots of the crystals: milky, then violet, in fine columns
  float a = atan(p.y, p.z), col = noise(vec3(a * 26., deep * 3., 2.)) * .7 + noise(vec3(a * 61., deep * 5., 5.)) * .3;
  c = mix(c, mix(vec3(.66, .60, .86), vec3(.17, .08, .50), smoothstep(.0, .09, deep - .178 + .10 * (col - .5))), smoothstep(.174, .180, deep));
  return Mat(c, .30, 0., .7, vec3(0), .10, 0., vec3(1));
}
Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) return plain(vec3(.55, .53, .50), .9);
  p = toStone(p); float r = length(p), deep = -rind(p);
  if (m == 102) { vec3 b = bed(p / r, 4.6); Mat a = gem(b); a.alb *= mix(1., .55, smoothstep(.30, .75, abs(p.x))); a.emi += WARM * 1.3 * b.z * b.z * smoothstep(.36, .08, b.x) * smoothstep(.30, .75, abs(p.x)); return a; }
  if (m == 103) {
#if STATE == 1
    return glow(mix(WARM * 2.4, HOT, smoothstep(.0, .016, -cracks(p))));
#else
    vec3 b = bed(p / r, 4.6); Mat a = gem(b); a.emi = a.emi * .8 + mix(WARM * 2.2, HOT, smoothstep(.34, .10, b.x)) * smoothstep(.62, .22, b.x) * (.18 + 1.1 * b.z * b.z); return a;
#endif
  }
  if (m == 101 || deep > .035) return bands(p, deep);
  Mat a = stoneMat(vec3(.165, .172, .195), vec3(.255, .262, .285), p * 1.2, .35); a.bump = .16; a.spec = .45; a.rough = .55;
  // speckled like an egg, with the ring, and a little gold dust
  vec3 k = cells(p * 15.); a.alb *= 1. - .45 * step(.55, k.z) * smoothstep(.34, .26, k.x + .12 * (noise(p * 60.) - .5));
  a.alb = mix(a.alb, vec3(.72, .70, .66) * (.88 + .24 * noise(p * 22.)), ring(p));
  k = cells(p * 31.); if (k.z > .93 && k.x < .20) { a.alb = vec3(.95, .62, .20); a.rough = .3; a.spec = 1.; }
#if STATE == 1 || STATE == 2
  float c = cracks(p);
  a.alb = mix(a.alb, vec3(.46, .44, .42), smoothstep(.012, .003, c) * .6);   // fresh broken edge
  a.emi = WARM * (STATE == 1 ? .50 : .70) * exp(-max(c, 0.) * 34.);
#endif
  return a;
}
