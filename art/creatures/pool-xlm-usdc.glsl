// Mere: Lumen and Haven leaning on each other in a round pond at the blue hour, one star and one lamp between them.
#define CAM_POS vec3(0., 1.25, 7.4)
#ifdef PEBBLE
#define VIEW (HEAD + vec3(0., 1.6, 14.))
#else
#define VIEW CAM_POS
#endif
#define SUN_DIR vec3(-.50, .62, .62)
#define SUN_COL vec3(.92, 1.06, 1.42)
#define SUN_SIZE .30
#define FOG .008
#define FOG_COL vec3(.10, .22, .34)
#define BOUND vec4(0., 1.12, 0., 1.80)
#define HEAD vec3(-.70, 1.18, .06)
#define HEAD_R vec3(.67, .49, .57)
#define HEAD_TILT .15
#define HEAD_SEED 2.
#define EYE .114
#define EYE_GAP .235
#define EYE_Y -.02
#define IRIS vec3(.25, .45, 1.)

const vec3 HEAD2 = vec3(.70, 1.11, .06), HEAD2_R = vec3(.71, .46, .59);   // Haven's head
const float TILT2 = -.14;
const vec3 LAMP = vec3(.735, 1.545, .04), STAR = vec3(-.76, 2.04, .04);

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.), front = step(rd.z, 0.);
  vec3 c = mix(vec3(.95, .47, .26), vec3(.34, .52, .52), smoothstep(.0, .085, h));
  c = mix(c, vec3(.07, .27, .42), smoothstep(.05, .19, h)); c = mix(c, vec3(.010, .038, .14), smoothstep(.13, .30, h));
  c = mix(c, vec3(.98, .55, .40), .55 * front * smoothstep(.52, .74, fbm3(vec3(rd.x * 2.4 + 2., rd.y * 26., 2.))) * smoothstep(.015, .05, h) * smoothstep(.16, .07, h));
  // a thin crescent with a faint glow
  vec3 md = normalize(vec3(-.004, .132, -1.)), mx = normalize(cross(md, vec3(0, 1, 0))), my = cross(mx, md); vec2 q = vec2(dot(rd, mx), dot(rd, my)) / .027; float r = length(q);
  c += front * (vec3(1.9, 1.75, 1.35) * smoothstep(1.03, .97, r) * smoothstep(.95, 1.03, length(q - vec2(-.42, .30))) + vec3(.16, .22, .26) * exp(-max(r - .6, 0.) * .55));
  vec3 s = cells(rd * 52.); c += front * vec3(.9, .95, 1.) * smoothstep(.075, .0, s.x) * step(.55, s.z) * smoothstep(.12, .3, h) * 5. * s.z * s.z * smoothstep(1.5, 2.5, r);
  return c + vec3(.20, .26, .34) * smoothstep(-.1, .9, rd.z);
}

// ---- the pond
const vec2 POND = vec2(0., .95);                 // centre, with a radius of 3.3
float bank(vec2 x) { float r = length(x - POND) - 3.3 - .22 * (noise(vec3(x * 1.1, 3.)) - .5); return -.16 + .34 * smoothstep(-.10, .42, r) + .22 * (fbm3(vec3(x * .8, 1.)) - .4) * smoothstep(.2, 2., r) - .045 * max(r, 0.) * max(r, 0.) / (1. + .16 * max(r, 0.)); }
float rings(vec2 x) {
  float a = length(x - vec2(-.72, 0)), b = length(x - vec2(.76, 0));
  return .0125 * (sin(a * 12.5) * exp(-a * .8) + sin(b * 12.5 + 1.) * exp(-b * .8)) + (.004 + .016 * smoothstep(1.2, 2.6, x.y)) * (noise(vec3(x.x * 1.6, x.y * 4., 1.)) - .5);
}
// Reeds: x distance, y 1 for the brown head
vec2 reeds(vec3 p) {
  p.xz -= vec2(.15 * sin(p.x * 2.3 + 1.), .05) * p.y * p.y;                                       // the whole bed bends together, so no reed can leave its cell
  vec2 g = floor(p.xz * 5.); vec3 k = hash33(vec3(g, 5.)); vec2 c = (g + .3 + .4 * k.xy) / 5.; float r = length(c - POND) - 3.3, side = smoothstep(.35, 1.1, abs(c.x) - .35 * k.x);
  if (r < -.35 || r > 1.4 || c.y > .6 || k.z < .30 + .6 * (1. - side)) return vec2(.12, 0.);
  float h = mix(.55, 1.65, fract(k.z * 7.3)) * (.55 + .45 * side), y = p.y / h;
  float d = length(p.xz - c - (k.xy - .5) * .06 * y), brown = step(.45, fract(k.z * 13.7)) * smoothstep(.70, .73, y) * smoothstep(.93, .90, y);
  return vec2(max(d - mix(.013, .004, clamp(y, 0., 1.)) - .026 * brown, p.y - h) * .55, brown);
}
float pads(vec3 p, out float id) {
  const vec4 P[5] = vec4[5](vec4(-1.28, 1.05, .25, .4), vec4(1.12, 1.62, .30, 2.2), vec4(1.72, -.55, .32, 4.), vec4(-1.85, -.75, .28, 5.3), vec4(-.62, 2.05, .19, 1.2));
  float d = 9.; for (int i = min(uFrame, 0); i < 5; i++) {
    vec3 q = p - vec3(P[i].x, .012, P[i].y); float r = length(q.xz), a = atan(q.z, q.x) - P[i].w; a = abs(atan(sin(a), cos(a)));
    float e = max(max(r - P[i].z, .035 - a * r * .8), abs(q.y - .02 * smoothstep(.7, 1., r / P[i].z)) - .006); if (e < d) { d = e; id = float(i); }
  }
  return d * .7;
}

// Two ridges at dusk: a lone peak, and a hazier range behind it.
float hills(vec3 p) {
  float x = p.x; bool near = p.z > -15.;
  float top = near ? -.42 + 1.95 * exp(-.72 * sqrt((x - .36) * (x - .36) + .015)) + .40 * noise(vec3(x * .9, 3., 1.)) + .10 * noise(vec3(x * 3.7, 1., 1.))
                   : -.10 + 1.25 * noise(vec3(x * .36 + 4., 2., 6.)) + .30 * noise(vec3(x * 1.3, 5., 2.));
  return max(p.y - top, abs(p.z + (near ? 11. : 20.)) - .5) * .5;
}
Hit ground(vec3 p) {
  float f = bank(p.xz); Hit h = Hit((p.y - f - .05 * noise(p * vec3(9., 3., 9.)) * smoothstep(-.02, .1, f)) * .6, 1);
  h = U(h, (p.y - rings(p.xz)) * .85, 2);
  float id; h = U(h, pads(p, id), 3);
  if (p.y > 1.8) h.d = min(h.d, p.y - 1.7); else if (p.z > -4.2) { vec2 r = reeds(p); h = U(h, r.x, r.y > .5 ? 5 : 4); }   // beyond the far bank there are none
  if (p.z < -8.) h = U(h, hills(p), 6);
  // fireflies over the reeds
  vec2 g = floor(p.xz * .95); vec3 k = hash33(vec3(g, 9.)); vec3 c = vec3((g + .2 + .6 * k.xy) / .95, .45 + 1.0 * fract(k.z * 9.)).xzy;
  if (k.z > .30 && c.z < -.7 && c.z > -5. && abs(c.x) > .5) h = U(h, (length(p - c) - .016 - .012 * k.x) * .8, 7);
  return h;
}

// ---- the pair
float bar2(vec2 p, vec2 b, float k) { vec2 q = abs(p) - b + k; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - k; }
vec3 lampSpace(vec3 p) { vec3 q = (p - LAMP) / .86; q.xy *= rot(TILT2 * .8); return q; }
Hit lantern(vec3 q) {
  float r = length(q.xz), y = q.y; vec2 c = vec2(r, y);
  float wall = max(r - mix(.185, .135, clamp((y - .04) / .24, 0., 1.)), abs(y - .14) - .15) - .012;
  Hit h = Hit(smin(wall, bar2(c - vec2(0, .015), vec2(.215, .04), .03), .05), 106);
  h = U(h, bar2(c - vec2(0, .305), vec2(.195, .024), .018), 107);
  h = U(h, bar2(c - vec2(0, .405), vec2(.085, .085), .05), 108);
  float a = atan(q.z, q.x), n = 6.; a = mod(a + PI / n, 2. * PI / n) - PI / n; vec2 k = r * vec2(cos(a), sin(a));
  h = U(h, max(length(k - vec2(.135, 0)) - .014, abs(y - .40) - .09), 106);
  float roof = max(dot(c - vec2(.215, .485), normalize(vec2(.18, .205))), .478 - y) - .012;
  h = U(h, smin(roof, length(q - vec3(0, .70, 0)) - .036, .03), 107);
  h.d *= .86; return h;
}
float star(vec3 p, float r) { p.xy *= rot(.16); p = abs(p); float d = pow(pow(p.x, .62) + pow(p.y, .62), 1. / .62) - r; return smax(d * .40, p.z - .05, .06); }

const vec4 STONE[4] = vec4[4](vec4(-.75, .37, 0., .05), vec4(.77, .34, 0., -.05), vec4(-.13, .80, .52, .5), vec4(.12, .78, .53, -.5));   // bodies, then the two hands that touch
const vec4 STONE_S[4] = vec4[4](vec4(.69, .46, .60, 1.), vec4(.77, .43, .64, 4.), vec4(.135, .10, .12, 5.), vec4(.135, .10, .12, 6.));
Hit creature(vec3 p) {
  Hit h = Hit(9., 100);
  for (int i = min(uFrame, 0); i < 2; i++) {                                                      // loops that start this way build much faster
    Hit a = headStone(p, i == 0 ? HEAD : HEAD2, i == 0 ? HEAD_R : HEAD2_R, i == 0 ? HEAD_TILT : TILT2, i == 0 ? HEAD_SEED : 4., EYE, EYE_GAP, EYE_Y, 0);
    a.m += 20 * i; h = U(h, a);                                                                   // Haven's face parts are 120 and up
  }
  for (int i = min(uFrame, 0); i < 4; i++) { vec3 q = p - STONE[i].xyz; q.xy *= rot(STONE[i].w); h = U(h, sdStone(q, STONE_S[i].xyz, STONE_S[i].w), 110 + i); }
  h = U(h, star(p - STAR, .25), 103);
  return U(h, lantern(lampSpace(p)));
}

// ---- materials
vec3 shine(vec3 p, vec3 n) { return vec3(.50, .54, .60) * smoothstep(.90, .93, dot(reflect(normalize(p - VIEW), n), normalize(vec3(-.60, .62, .58)))); }
// The two small lights fall on whatever is near them.
vec3 glowLight(vec3 p, vec3 n) {
  vec3 a = LAMP + vec3(.02, .36, .1) - p, b = STAR - p; float da = dot(a, a), db = dot(b, b);
#ifdef PEBBLE
  return vec3(0);
#endif
  return vec3(1., .56, .18) * .30 * max(dot(n, a) / sqrt(da) + .25, 0.) / (.06 + da) + vec3(1., .74, .32) * .24 * max(dot(n, b) / sqrt(db) + .25, 0.) / (.06 + db);
}
float line(float v, float at, float w) { return smoothstep(w + .022, w - .022, abs(v - at)); }
Mat porcelain(vec3 p, vec3 n, vec3 at, vec3 r, float kind) {
  vec3 q = p - at; float a = atan(q.x / r.x, q.z / r.z), v = q.y / r.y + .10 * (noise(vec3(sin(a) * 2.2, cos(a) * 2.2, kind)) - .5) + .03 * (noise(q * 14.) - .5), g, wash = 0.;
  if (kind < .5) {                                                                                 // body: a painted sea
    float wave = .15 * pow(1. - abs(sin(a * 5.)), 1.5), top = v - wave;
    g = max(smoothstep(.022, -.022, top - .06) * smoothstep(-.022, .022, v + .34), max(line(top, .165, .026), line(v, -.45, .028)));
    wash = .55 * smoothstep(.03, -.03, v - .11 * pow(1. - abs(cos(a * 5.)), 1.5) + .11);
  } else if (kind < 1.5) g = max(line(v, .66, .11), max(line(v, .46, .028), line(v, -.80, .05)));   // head
  else g = line(v, .02, .20);
  float brush = noise(vec3(a * 3., v * 26., kind)) * .5 + noise(q * 9.) * .5;
  vec3 white = mix(vec3(.60, .64, .70), vec3(.70, .70, .69), smoothstep(.3, .7, fbm3(q * 2.4 + kind)));
  vec3 k = cells(q * 5. + .5 * noise(q * 6.) + kind); white *= 1. - .16 * smoothstep(.05, .0, k.y - k.x);        // fine crackle in the glaze
  vec3 blue = mix(mix(vec3(.012, .045, .36), vec3(.06, .19, .68), smoothstep(.30, .72, brush)), vec3(.09, .30, .74), wash);
  return Mat(mix(white, blue, g), .05, 0., 2.2, shine(p, n), .02, 0., vec3(1));
}
Mat moonstone(vec3 p, vec3 n) {
  Mat a = stoneMat(vec3(.44, .52, .80), vec3(.74, .77, .92), p * 1.25, .45);
  a.alb = mix(a.alb, vec3(.24, .38, .88), .75 * smoothstep(.045, .0, abs(fbm(p * 2.2 + 5.) - .5)));
  a.alb *= vec3(.80, .85, 1.02); a.spec = .8; a.rough = .4; a.bump = .18;                          // a shade deeper than on its own card, so porcelain beside it stays white
  lichen(a, p, n, vec3(.92, .62, .18), .17, 3.3);
  return a;
}
vec3 tilted(vec3 p, vec3 at, float t) { p -= at; p.xy *= rot(t); return p; }

Mat material(int m, vec3 p, vec3 n) {
  if (m == 2) {
    // The pond: dark when you look down, a mirror when you look across.
    vec3 v = normalize(p - VIEW); float F = .05 + .95 * pow(1. - clamp(dot(n, -v), 0., 1.), 5.);
    return Mat(vec3(.92, .97, 1.) * F * mix(1., .6, smoothstep(1.4, 3.2, p.z)), .03, 1., 0., vec3(.006, .028, .046) * (1. - F), 0., 0., vec3(1));
  }
  if (m == 1) { Mat a = stoneMat(vec3(.020, .045, .040), vec3(.050, .100, .070), p * 1.2, .3); a.spec = .1; a.bump = .8; return a; }
  if (m == 3) return Mat(mix(vec3(.03, .13, .10), vec3(.08, .24, .15), noise(p * 7.)), .35, 0., .8, vec3(0), .1, 0., vec3(1));
  if (m == 4) return plain(mix(vec3(.03, .09, .06), vec3(.14, .26, .13), noise(p * vec3(20., 1.5, 20.))), .7);
  if (m == 5) return plain(vec3(.13, .060, .030), .9);
  if (m == 6) return Mat(vec3(.012, .040, .070), 1., 0., 0., p.z < -15. ? vec3(.105, .115, .165) : vec3(0), 0., 0., vec3(1));
  if (m == 7) return glow(vec3(3.2, 2.5, .7));
  if (m == 103) return glow(vec3(3.3, 2.5, 1.05));
  vec3 t = lampSpace(p);
  if (m == 108) return glow(mix(vec3(2.2, 1.1, .16), vec3(3.6, 2.6, 1.), smoothstep(.085, .01, length(t.xy - vec2(0, .40)))));
  Mat a; bool two = m >= 120; if (two) m -= 20;
  if (m == 101 || m == 102 || m == 105) {
    a = faceMat(m, two ? tilted(p, HEAD2, TILT2) : tilted(p, HEAD, HEAD_TILT), EYE, EYE_Y, two ? vec3(.12, .50, 1.15) : IRIS);
    if (m == 101) a.emi += .5 * shine(p, n); return a;
  }
  if (m == 106) {
    float door = max(length(vec2(t.x, max(t.y - .10, 0.))) - .034, -t.z), ring = abs(t.y - .215) - .013;
    a = Mat(mix(vec3(.70, .70, .69), vec3(.02, .07, .44), smoothstep(.006, -.006, min(door, ring))), .1, 0., 1.6, shine(p, n), .06, 0., vec3(1));
  } else if (m == 107) a = Mat(vec3(.02, .07, .44), .12, 0., 1., shine(p, n), .05, 0., vec3(1));
  else {
    vec3 at = m == 100 ? (two ? HEAD2 : HEAD) : STONE[m - 110].xyz, r = m == 100 ? (two ? HEAD2_R : HEAD_R) : STONE_S[m - 110].xyz;
    vec3 q = tilted(p, at, m == 100 ? (two ? TILT2 : HEAD_TILT) : STONE[m - 110].w);
    // How much of the stone is porcelain. Lumen's head is half and half, along a soft wandering seam.
    float seam = q.x * .80 + q.y * .55 + .10 * sin(q.y * 7. + 1.) + .22 * (fbm3(p * 2.6) - .5);
    float china = m == 100 && !two ? smoothstep(.035, -.035, seam) : m == 100 || m == 111 || m == 113 ? 1. : 0.;
    a = moonstone(p, n); Mat b = porcelain(q + at, n, at, r, m == 100 ? 1. : m == 111 ? 0. : 2.);
    a.alb = mix(a.alb, b.alb, china); a.rough = mix(a.rough, b.rough, china); a.spec = mix(a.spec, b.spec, china); a.bump = mix(a.bump, b.bump, china); a.emi = b.emi * mix(.25, 1., china);
    if (m == 100) a.alb = mix(a.alb, vec3(.95, .46, .52), .5 * cheeks(q, EYE, EYE_GAP, EYE_Y));
#ifdef PEBBLE
    a.alb *= .84;                                                                                   // the deck's daylight is brighter
#endif
  }
  a.emi += a.alb * glowLight(p, n);
  return a;
}
