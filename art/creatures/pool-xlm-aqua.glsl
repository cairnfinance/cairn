// Eddy: Lumen and Brook playing at the edge of a glowing whirlpool while the drops wind up around them under the aurora.
#define CAM_POS vec3(0., 1.25, 7.4)
#ifdef PEBBLE
#define VIEW (HEAD + vec3(0., 1.6, 14.))
#else
#define VIEW CAM_POS
#endif
#define SUN_DIR vec3(-.50, .66, .60)
#define SUN_COL vec3(.95, 1.08, 1.45)
#define SUN_SIZE .20
#define FOG .006
#define FOG_COL vec3(.02, .09, .12)
#define BOUND vec4(0., 1.26, 0., 1.90)
#define HEAD vec3(-.75, 1.14, .06)
#define HEAD_R vec3(.63, .48, .55)
#define HEAD_TILT .13
#define HEAD_SEED 2.
#define EYE .116
#define EYE_GAP .225
#define EYE_Y -.01
#define IRIS vec3(.25, .45, 1.)

const vec3 HEAD2 = vec3(.74, 1.30, .06), HEAD2_R = vec3(.60, .44, .53);   // Brook's head
const float TILT2 = -.20;
const vec3 STAR = vec3(-.82, 2.00, .04);
const vec2 EYE_OF = vec2(.02, 1.05);                                       // the middle of the whirlpool

vec3 curtain(vec2 d, float base, float seed) {
  float foot = base + .050 * sin(d.x * 7. + seed) + .055 * (noise(vec3(d.x * 5., seed, 1.)) - .5), up = d.y - foot;
  float rays = .45 + .75 * noise(vec3(d.x * 26. + 2. * noise(vec3(d.x * 6., seed, 4.)), d.y * 2.5, seed)), veil = .25 + .95 * smoothstep(.25, .75, noise(vec3(d.x * 4.2, seed, 2.)));
  vec3 c = mix(vec3(.16, 1.05, .52), vec3(.04, .42, .46), smoothstep(.0, .09, up)); c = mix(c, vec3(.22, .10, .46), smoothstep(.06, .20, up));
  return c * rays * veil * smoothstep(-.012, .010, up) * exp(-max(up, 0.) * 9.);
}
vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.), front = step(rd.z, 0.);
  vec3 c = mix(vec3(.030, .115, .150), vec3(.006, .018, .060), smoothstep(.0, .26, h));
  c += front * (1.05 * curtain(rd.xy, .105, 1.) + .55 * curtain(rd.xy, .150, 5.));
  vec3 s = cells(rd * 50.); c += front * vec3(.9, 1., 1.) * smoothstep(.080, .0, s.x) * step(.45, s.z) * smoothstep(.05, .2, h) * 5. * s.z * s.z;
  return c + vec3(.13, .20, .27) * smoothstep(-.1, .9, rd.z) + vec3(.03, .20, .13) * smoothstep(.2, .8, h);
}

// ---- the whirlpool: x height, y how strongly it glows
vec2 whirl(vec2 x) {
  vec2 d = x - EYE_OF; float r = length(d) + .02, a = atan(d.y, d.x), wob = .9 * noise(vec3(x * 1.6, 2.)), wind = 3. * a + 12. * log(r) + wob, fade = exp(-r * .55);
  float hgt = -.40 * exp(-r * r * 3.4) + .050 * sin(wind) * fade * smoothstep(.05, .5, r) + .010 * noise(vec3(x * vec2(2.4, 5.), 1.));
  float arm = pow(.5 + .5 * sin(wind + 1.2), 9.), fine = pow(.5 + .5 * sin(6. * a + 24. * log(r) + 3. * wob), 6.) * noise(vec3(x * 7., 3.));
  return vec2(-.10 + hgt, (arm * (.55 + .7 * noise(vec3(x * 3.5, 6.))) + .35 * fine) * fade * 1.15 + 1.1 * exp(-r * r * 9.));
}
float rocks(vec3 p) {
  float d = 9.; const vec4 C[5] = vec4[5](vec4(-.86, -.16, -.02, 2.), vec4(.92, -.17, -.10, 6.), vec4(-1.95, -.10, -.9, 9.), vec4(2.05, -.12, -1.0, 4.), vec4(.1, -.22, -1.5, 3.));
  const vec3 R[5] = vec3[5](vec3(.78, .20, .60), vec3(.74, .18, .56), vec3(.70, .34, .5), vec3(.75, .38, .55), vec3(.6, .18, .4));
  for (int i = min(uFrame, 0); i < 5; i++) d = min(d, sdStone(p - C[i].xyz, R[i], C[i].w));
  return d - .05 * (fbm3(p * 3.) - .5);
}
// Two ranges under the aurora, one behind the other.
float peak(float x, float at, float tall, float steep) { return tall - steep * sqrt((x - at) * (x - at) + .02); }
float hills(vec3 p) {
  float x = p.x; bool near = p.z > -15.;
  float top = near ? max(max(peak(x, -2.7, 1.75, .85), peak(x, 3.5, 2.05, .62)), peak(x, -.5, .35, .30)) + .45 * (noise(vec3(x * 1.6, 3., 1.)) - .5) + .16 * noise(vec3(x * 5., 1., 1.))
                   : .15 + 1.9 * (1. - abs(2. * noise(vec3(x * .30 + 2., 2., 6.)) - 1.)) + .30 * noise(vec3(x * 1.7, 5., 2.));
  return max(p.y - top, abs(p.z + (near ? 11. : 20.)) - .5) * .5;
}
Hit ground(vec3 p) {
  Hit h = Hit((p.y - whirl(p.xz).x) * .55, 1); h = U(h, rocks(p) * .85, 2);
  if (p.z < -8.) h = U(h, hills(p), 3);
  else h.d = min(h.d, p.z + 9.);
  return h;
}

// ---- the pair
float star(vec3 p, float r) { p.xy *= rot(.16); p = abs(p); float d = pow(pow(p.x, .62) + pow(p.y, .62), 1. / .62) - r; return smax(d * .40, p.z - .05, .06); }

// A webbed fan with ribs, opening along +y.
float fan(vec3 q, float R, float W, float N) {
  float r = length(q.xy), a = atan(q.x, q.y), u = a / W, rib = .5 + .5 * cos(u * N * PI);
  float edge = r - R * (1. - .30 * u * u) * (.87 + .13 * rib);
  return smax(smax(edge, (abs(a) - W) * r, .04), abs(q.z + .45 * r * r) - .012 - .020 * rib * (1. - .7 * r / R), .016) * .6;
}
// A splash crown: a thin flaring wall of water whose points each let go of a drop.
float crown(vec3 q, float R, float H, float n) {
  float a = atan(q.z, q.x), r = length(q.xz), y = max(q.y, 0.), id = floor(a / (2. * PI) * n), k = hash11(mod(id + n, n) + n), u = fract(a / (2. * PI) * n) - .5;
  float tall = H * (.45 + .55 * k), h = tall * (1. - 2.4 * u * u * (1. + .4 * sin(id))), at = R + .55 * y + 1.6 * y * y;
  float sheet = smax(smax(abs(r - at) - .010 - .014 * smoothstep(h, h * .3, y), q.y - h, .03), -q.y - .06, .02);
  float R2 = R + .55 * tall + 1.6 * tall * tall; vec3 o = vec3(r * cos(u * 2. * PI / n) - R2 - .02, q.y - tall * 1.06, r * sin(u * 2. * PI / n));
  return min(sheet, length(o) - .022 - .022 * k) * .6;
}

vec3 tilted(vec3 p, vec3 at, float t) { p -= at; p.xy *= rot(t); return p; }
const vec4 STONE[4] = vec4[4](vec4(-.80, .38, 0., .05), vec4(.82, .58, 0., -.14), vec4(-1.36, 1.68, .26, .9), vec4(1.44, .98, .30, .6));   // bodies, then one raised hand each
const vec4 STONE_S[4] = vec4[4](vec4(.67, .44, .58, 1.), vec4(.63, .38, .55, 5.), vec4(.13, .095, .115, 5.), vec4(.13, .095, .115, 6.));
// Drops winding upwards around both of them, closing in towards the top. x distance, y 1 for the ones that glow.
vec2 spiral(vec3 p) {
  const float TURNS = 1.5, N = 44., SHIFT = .055; float a = atan(p.z, p.x) / (2. * PI), best = 9., lit = 0.;
  for (int i = min(uFrame, 0); i < 6; i++) {                                                      // three turns, and in each the two nearest drops, so none is cut off
    float u = (a + float(i >> 1) - SHIFT) / TURNS * N, id = floor(u + .5); if ((i & 1) == 1) id += u > id ? 1. : -1.;
    float s = id / N; if (s < 0. || s > 1.) continue;
    float th = (s * TURNS + SHIFT) * 2. * PI, k = hash11(id + 3.), R = mix(1.46, .30, pow(s, .85)) + .05 * (k - .5);
    vec3 c = vec3(cos(th) * R, .03 + 2.66 * pow(s, 1.35) + .03 * sin(id * 2.7), sin(th) * R), o = p - c, dir = normalize(vec3(-sin(th), .45, cos(th)));
    if (c.z > 0. && c.x > .22 && c.y > 1.) continue;                                              // keep Brook's frill clear
    float along = dot(o, dir), size = min((.026 + .034 * k * k) * (1.15 - .35 * s), .048 * R), d = (length(o - dir * along * .45) - size * (1. - .35 * clamp(along / size, -1., 1.))) * .7;
    if (d < best) { best = d; lit = step(.5, fract(id * .5 + .1)); }
  }
  return vec2(best, lit);
}
Hit creature(vec3 p) {
  Hit h = Hit(9., 100);
  for (int i = min(uFrame, 0); i < 2; i++) {                                                      // loops that start this way build much faster
    Hit a = headStone(p, i == 0 ? HEAD : HEAD2, i == 0 ? HEAD_R : HEAD2_R, i == 0 ? HEAD_TILT : TILT2, i == 0 ? HEAD_SEED : 1., EYE * (1. + .08 * float(i)), EYE_GAP, EYE_Y, i * 2);
    a.m += 20 * i; h = U(h, a);                                                                   // Brook's face parts are 120 and up
  }
  for (int i = min(uFrame, 0); i < 4; i++) h = U(h, sdStone(tilted(p, STONE[i].xyz, STONE[i].w), STONE_S[i].xyz, STONE_S[i].w), 110 + i);
  h = U(h, star(p - STAR, .24), 103);
  vec3 q = tilted(p, HEAD2, TILT2), f = q; f.x = abs(f.x); f -= vec3(.50, .04, -.06); f.xy *= rot(1.10); h = U(h, fan(f, .34, .74, 4.), 104);
  h = U(h, fan(q - vec3(0, .37, -.03), .34, 1.02, 6.), 104);
  h = U(h, crown(q - vec3(0, .38, 0), .22, .15, 9.), 106);
  vec2 s = spiral(p); return U(h, s.x, s.y > .5 ? 107 : 106);
}

// ---- materials
vec3 shine(vec3 p, vec3 n) { return vec3(.62, .70, .74) * smoothstep(.905, .935, dot(reflect(normalize(p - VIEW), n), normalize(vec3(-.58, .64, .56)))); }
Mat moonstone(vec3 p, vec3 n) {
  Mat a = stoneMat(vec3(.44, .52, .80), vec3(.74, .77, .92), p * 1.25, .45);
  a.alb = mix(a.alb, vec3(.24, .38, .88), .75 * smoothstep(.045, .0, abs(fbm(p * 2.2 + 5.) - .5)));
  a.spec = .8; a.rough = .4; a.bump = .18;
  lichen(a, p, n, vec3(.92, .62, .18), .17, 3.3);
  return a;
}
// River glass: milky and glowing in the middle, truly clear towards the rim.
Mat riverGlass(vec3 p, vec3 n, vec3 at, vec3 r) {
  vec3 q = p - at, v = normalize(p - VIEW); bool within = dot(n, q / (r * r)) < 0.;
  float c = clamp(dot(n, -v), 0., 1.);
  if (within || rand1() < .85 * pow(1. - c, 1.7)) return Mat(vec3(1), 0., 0., 0., vec3(0), 0., 1., vec3(.42, .93, .90));
  float swirl = fbm3(q * vec3(1.6, 3., 1.6) + at * 3.), y = q.y / r.y;
  vec3 a = mix(vec3(.02, .36, .42), vec3(.10, .66, .66), smoothstep(-.8, .7, y + 1.4 * (swirl - .5)));
  a = mix(a, vec3(.62, .93, .86), .55 * smoothstep(.035, .0, abs(swirl - .52)));
  float through = pow(max(dot(n, normalize(vec3(.62, -.55, .45))), 0.), 2.5);                      // sunlight gathering on the far side
  return Mat(a, .04, 0., 1.6, vec3(.02, .42, .36) * through * .9 + shine(p, n), .0, 0., vec3(1));
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    vec3 v = normalize(p - VIEW); float F = .04 + .96 * pow(1. - clamp(dot(n, -v), 0., 1.), 5.), g = whirl(p.xz).y, near = smoothstep(3.4, 1.7, p.z);
    vec3 light = mix(vec3(.03, .75, .62), vec3(.55, 1.5, 1.15), smoothstep(.35, 1.2, g)) * g * mix(.30, 1.35, near);
    return Mat(vec3(.9, 1., 1.) * F * mix(.45, 1., near), .02, 1., 0., vec3(.003, .030, .042) * (1. - F) + light, 0., 0., vec3(1));
  }
  if (m == 2) { float wet = smoothstep(.02, -.06, p.y); Mat a = stoneMat(vec3(.060, .085, .105), vec3(.160, .200, .225), p * 1.5, .4); a.spec = mix(.6, 1.2, wet); a.rough = mix(.45, .1, wet); a.alb = mix(a.alb, vec3(.03, .13, .08), .7 * smoothstep(.45, .7, fbm3(p * 2.4) + .2 * n.y)); return a; }
  if (m == 3) {
    float snow = smoothstep(.75, 1.25, p.y + 1.1 * (fbm3(p * vec3(2.2, 1.1, 1.)) - .5)), mistLow = smoothstep(1., -.3, p.y);
    return Mat(vec3(.004, .018, .032), 1., 0., 0., p.z < -15. ? vec3(.012, .070, .085) : vec3(.003, .020, .028) * mistLow + vec3(.020, .100, .100) * snow, 0., 0., vec3(1));
  }
  if (m == 103) return glow(vec3(3.3, 2.5, 1.05));
  if (m == 106) return Mat(vec3(1), 0., 0., 0., vec3(.05, .16, .14) + 1.8 * shine(p, n), 0., 1., vec3(.88, .99, .97));
  if (m == 107) { float c = clamp(dot(n, normalize(VIEW - p)), 0., 1.); return glow(mix(vec3(.03, .55, .50), vec3(.75, 2.6, 1.9), c * c) + 2. * shine(p, n)); }
  bool two = m >= 120; if (two) m -= 20;
  vec3 q = two ? tilted(p, HEAD2, TILT2) : tilted(p, HEAD, HEAD_TILT); const vec3 AQUA = vec3(.12, 1.35, 1.2);
  if (m == 101 || m == 102 || m == 105) { Mat a = faceMat(m, q, EYE, EYE_Y, two || q.x > 0. ? AQUA : IRIS); if (m == 101) a.emi += .4 * shine(p, n); return a; }   // the shared head has one eye from each
  if (m == 104) {
    vec3 f = q; float r = f.y > .40 ? length(f.xy - vec2(0, .37)) / .34 : length(vec2(abs(f.x), f.y) - vec2(.50, .04)) / .34; vec3 c = mix(vec3(.78, .10, .07), vec3(1., .50, .34), smoothstep(.25, 1., r));
    return Mat(c, .3, 0., .9, c * c * .20, .1, 0., vec3(1));
  }
  // How much of the stone is river glass. Lumen's head is half and half, along a soft wandering seam.
  float seam = q.x * .90 + q.y * .45 + .08 * sin(q.y * 8. + 1.) + .20 * (fbm3(p * 2.6) - .5), wet = m == 100 && !two ? smoothstep(-.04, .04, seam) : m == 100 || m == 111 || m == 113 ? 1. : 0.;
  Mat a;
  if (rand1() < wet) a = m == 100 ? riverGlass(p, n, two ? HEAD2 : HEAD, two ? HEAD2_R : HEAD_R) : riverGlass(p, n, STONE[m - 110].xyz, STONE_S[m - 110].xyz);
  else { a = moonstone(p, n); a.emi = shine(p, n) * .3; }
#ifdef PEBBLE
  if (a.glass < .5) { a.alb *= mix(.86, .60, wet); a.emi *= .8; }                                   // the deck's daylight is brighter
#endif
  if (wet > .5 && a.glass < .5) a.emi += vec3(.005, .070, .065);                                    // river glass holds a little of the glow
  if (m == 100 && a.glass < .5) a.alb = mix(a.alb, vec3(1., .45, .42), .55 * cheeks(q, EYE, EYE_GAP, EYE_Y));
  return a;
}
