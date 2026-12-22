// Fjord: tall slate with ice in its cracks and one small pine, standing in still water while the sun finds the gap.
#define CAM_POS vec3(0., .78, 7.4)
#ifdef PEBBLE
#define VIEW (HEAD + vec3(0., 1.6, 14.))
#else
#define VIEW CAM_POS
#endif
#define SUN_DIR vec3(.24, .21, -.95)
#define SUN_COL vec3(4.2, 2.7, 1.25)
#define SUN_SIZE .03
#define FOG .004
#define FOG_COL vec3(.62, .70, .76)
#define BOUND vec4(0., 1.24, 0., 1.72)
#define HEAD vec3(.02, 1.20, .03)
#define HEAD_R vec3(.69, .52, .60)
#define HEAD_TILT -.03
#define HEAD_SEED 3.
#define EYE .118
#define EYE_GAP .245
#define EYE_Y -.03
#define IRIS vec3(1.9, 1.25, .42)

// The mist is cool, and warms where the light comes through the gap between the cliffs.
vec3 mist(float x) { return mix(vec3(.60, .71, .77), vec3(1.04, .80, .50), .9 * exp(-pow((x - .100) * 14., 2.))); }

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.), front = step(rd.z, 0.);
  vec3 c = mix(vec3(.72, .80, .83), vec3(.17, .35, .47), smoothstep(.02, .38, h));
  c = mix(c, vec3(1.02, .76, .46), front * exp(-h * 6.5) * exp(-pow((rd.x - .075) * 3.4, 2.)));
  c = mix(c, vec3(.95, .80, .66), .5 * front * smoothstep(.48, .72, fbm3(vec3(rd.x * 2.6, rd.y * 15., 2.))) * smoothstep(.03, .14, h) * smoothstep(.34, .2, h));
  c += front * vec3(9., 5.4, 1.9) * exp(-pow((h - .010) * 210., 2.)) * exp(-pow((rd.x - .112) * 19., 2.));                              // a thin gold line of sun
  return c + vec3(.74, .82, .86) * smoothstep(-.1, .8, rd.z);                                                                          // soft cool light from behind the camera
}

// Three pairs of cliffs, one behind the other, each side cut by its own noise.
int cliffLayer(float z) { return z > -10. ? 0 : z > -23. ? 1 : 2; }
float cliff(vec3 p) {
  int k = cliffLayer(p.z); float f = float(k), front = k == 0 ? 4.4 : k == 1 ? 13.5 : 28., size = 1. + 1.2 * f;
  float mid = .075 * (7.4 + front), side = p.x > mid ? 1. : -1., u = (p.x - mid) * side;
  vec3 q = p / size; float n = fbm3(vec3(q.x * .55 + (f * 3. + side) * 7., q.y * .5, q.z * .6)) - .5, l = fract(q.y * .8 + n * .8 + .12 * q.x), ledge = min(l * 4., (1. - l) * 1.334);
  float edge = (k == 0 ? 1.95 : k == 1 ? 2.5 : 3.3) + (k == 0 ? .16 : k == 1 ? .30 : .75) * p.y - (k == 2 ? .8 : 1.4) * size * n + .22 * size * ledge;
  float top = (k == 0 ? 7. : k == 1 ? 8.2 : 6.5) + 3. * size * n - (side > 0. ? 1.6 : 0.) * size + .25 * u;
  float d = smax(smax(edge - u, p.z + front - 1.2 * size * n + .22 * size * ledge, .2 * size), p.y - top, .3 * size) * .38;
  return k == 0 ? min(d, p.z + 11.5) : k == 1 ? min(d, p.z + 25.) : d;
}

Hit ground(vec3 p) {
  float r = length(p.xz);
  Hit h = Hit((p.y + .07 + (.0022 * sin(r * 11.) + .004 * (noise(p * vec3(2.2, 1., 5.)) - .5)) * smoothstep(5., 1., r)) * .9, 1);
  vec3 q = p - vec3(.03, -.11, .08); float rock = sdStone(q, vec3(1.13, .19, .88), 2.) - .10 * (fbm3(p * 2.6) - .5);      // the flat rock it stands on
  h = U(h, smax(rock, q.y - .10 - .05 * noise(p * 3.), .05) * .8, 2);
  vec3 c = p - vec3(-1.80, .03, -3.6); c.xz *= rot(-.55);                                                                    // one lit cabin, for scale
  h = U(h, sdStone(c - vec3(-.1, -.10, 0), vec3(.62, .14, .34), 4.), 2);
  h = U(h, sdBox(c - vec3(0, .10, 0), vec3(.17, .11, .12), .01), 4);
  h = U(h, max(abs(c.x) - .205, max(dot(vec2(abs(c.z), c.y - .34), vec2(.64, .77)), .195 - c.y)) * .9, 5);
  if (p.z < -2.4) h = U(h, cliff(p), 3); else h.d = min(h.d, p.z + 3.);
  return h;
}

// A young pine: a stem with whorls of drooping branches that shorten towards the tip.
Hit pine(vec3 p) {
  float stem = sdCone(p, vec3(0, -.06, 0), vec3(0, .56, 0), .022, .006); Hit h = Hit(stem, 103);
  for (int i = min(uFrame, 0); i < 6; i++) {                                                     // starting this way keeps the shader quick to build
    float k = float(i) / 5., y = .11 + .40 * k, len = mix(.215, .05, k), n = 7.;
    float a = atan(p.z, p.x) + float(i) * 1.1; a = (fract(a * n / (2. * PI)) - .5) * 2. * PI / n; float r = length(p.xz);
    vec3 q = vec3(r * cos(a), p.y - y, r * sin(a)); float t = clamp(q.x / len, 0., 1.);
    q.y += .07 * t * (1. - .35 * t) * (1. - .5 * k) - .03 * t * t;
    float w = mix(.040, .012, t) * (1. - .35 * k);
    h = U(h, (length(vec3(max(abs(q.x - len * .5) - len * .5, 0.), q.y * 1.25, q.z)) - w + .010 * noise(vec3(q.x * 90., q.y * 90., q.z * 130.))) * .7, 104);
  }
  return h;
}

Hit creature(vec3 p) {
  Hit h = Hit(sdStone(p - vec3(0, .40, 0), vec3(.86, .50, .74), 1.), 110);
  h = U(h, HEAD_AT(p, 0));
  vec3 q = p - vec3(-.02, 1.84, .02); q.xy *= rot(.06);
  float top = sdStone(q, vec3(.45, .27, .40), 6.); h = U(h, top, 111);
  // snow: a soft thick cap that hangs over the edge in lobes
  float a = atan(q.z, q.x), hang = .02 + .05 * sin(a * 3. + 1.) + .035 * sin(a * 5. + .5);
  h = U(h, smax(sdStone(q - vec3(0, .025, 0), vec3(.475, .285, .425), 6.) - .012, hang - q.y, .06), 106);
  vec3 b = p - vec3(-1.02, 1.00, .36); b.xy *= rot(.5); h = U(h, sdStone(b, vec3(.165, .12, .14), 5.), 112);
  b = p - vec3(1.03, .94, .36); b.xy *= rot(-.5); h = U(h, sdStone(b, vec3(.165, .12, .14), 7.), 112);
  b = p - vec3(.0, 2.10, .02); b.xy *= rot(-.07);
  if (length(b - vec3(0, .25, 0)) < .5) h = U(h, pine(b)); else h.d = min(h.d, length(b - vec3(0, .25, 0)) - .4);
  return h;
}

// The low sun behind catches every edge that turns towards the gap.
vec3 rim(vec3 p, vec3 n) { return vec3(1.9, 1.15, .42) * pow(1. - clamp(dot(n, normalize(VIEW - p)), 0., 1.), 2.6) * smoothstep(.1, .9, dot(n, normalize(vec3(.88, .42, -.2)))); }
vec3 shine(vec3 p, vec3 n) { return vec3(.13, .15, .16) * smoothstep(.72, 1., dot(reflect(normalize(p - VIEW), n), normalize(vec3(-.55, .62, .60)))); }

Mat slate(vec3 p, vec3 n, float seed, float veins) {
  vec3 q = p + seed * 3.7; q.xy *= rot(.22);
  float layer = noise(vec3(q.x * 1.6, q.y * 15., q.z * 1.6)), big = fbm3(q * 1.7);
  vec3 c = mix(vec3(.020, .085, .115), vec3(.105, .255, .295), smoothstep(.22, .78, layer * .65 + big * .35));
  float w = fbm(q * 1.7 + 4.) - .5, gap = noise(q * 2.3 + 8.);
  float v = abs(fract(dot(q, vec3(.42, .86, .28)) * 1.15 + w * 1.1 + .30) - .5), u = abs(fract(dot(q, vec3(-.88, .40, .26)) * .95 + w * 1.5 + .62) - .5);
  float vein = max(smoothstep(.030, .012, v) * smoothstep(.22, .42, gap), smoothstep(.018, .006, u) * smoothstep(.68, .45, gap)), haze = veins * smoothstep(.13, .0, min(v, u * 1.4)); vein *= veins;
  c = mix(c, vec3(.30, .52, .58), .35 * haze); c = mix(c, vec3(.72, .90, .94), .9 * vein);
  Mat m = Mat(c, mix(.42, .12, vein), 0., mix(.8, 1.6, vein), shine(p, n) * veins + rim(p, n), .35 * (1. - vein), 0., vec3(1));
  lichen(m, p, n, vec3(.80, .87, .92), .22, 3.1);                                                 // a dusting of snow on whatever faces up
  return m;
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    // Still water: looking down you see dark depth, looking far you see a mirror, and far away it melts into the mist.
    vec3 v = normalize(p - VIEW); float F = .05 + .95 * pow(1. - clamp(-v.y, 0., 1.), 5.), far = smoothstep(3., 24., -p.z);
    Mat a = Mat(vec3(.88, .97, 1.) * F * (1. - .7 * far), .035, 1., 0., vec3(.012, .050, .066) * (1. - F), 0., 0., vec3(1));
    a.emi = mix(a.emi, mist(v.x), .7 * far); return a;
  }
  if (m == 2) {
    float wet = smoothstep(-.015, -.055, p.y + .02 * noise(p * 9.));
    Mat a = stoneMat(vec3(.045, .065, .075), vec3(.12, .15, .16), p * 1.6, .4); a.alb *= 1. - .5 * wet; a.spec = mix(.3, 1.2, wet); a.rough = mix(.6, .1, wet);
    if (wet < .5) lichen(a, p, n, vec3(.80, .87, .92), .52, 2.6); return a;
  }
  if (m == 3) {
    vec3 v = normalize(p - VIEW); float f = float(cliffLayer(p.z)), low = exp(-max(p.y + .1, 0.) / (.45 + .5 * f)), fog = clamp(.30 * f + (f < .5 ? .75 : 1.) * low * (.55 + .2 * f), 0., .97);
    float snow = smoothstep(.58, .74, n.y + .7 * (fbm3(p * vec3(1.1, 2.2, 1.1)) - .52)) * smoothstep(.9, 1.5, p.y), streak = noise(vec3(p.x * 1.6, p.y * .5, p.z * 1.6));
    vec3 c = mix(mix(vec3(.022, .050, .066), vec3(.070, .115, .135), streak), vec3(.74, .82, .88), snow);
    vec3 lit = vec3(.10, .07, .04) * max(0., n.x * sign(.075 - v.x)) * exp(-abs(v.x - .075) * 6.);
    return Mat(c * (1. - fog), .95, 0., .1, mist(v.x) * fog + lit * (1. - fog), .5, 0., vec3(1));
  }
  if (m == 4) {
    vec3 c = p - vec3(-1.80, .03, -3.6); c.xz *= rot(-.55);
    return max(abs(abs(c.x) - .075) - .032, abs(c.y - .11) - .038) < 0. && c.z > .1 ? glow(vec3(3.4, 1.9, .55)) : plain(vec3(.10, .055, .045), .9);
  }
  if (m == 5) return plain(vec3(.80, .87, .92), .9);
  if (m == 101) { Mat a = FACE_MAT(m, p); a.emi += .4 * shine(p, n); return a; }
  if (m == 102 || m == 105) return FACE_MAT(m, p);
  if (m == 103) return plain(vec3(.16, .09, .05), .9);
  if (m == 104) {
    Mat a = plain(mix(vec3(.03, .12, .07), vec3(.12, .30, .16), noise(p * 60.)), .8);
    a.alb = mix(a.alb, vec3(.82, .88, .92), .8 * smoothstep(.55, .85, n.y + .4 * (noise(p * 25.) - .5))); a.emi = .5 * rim(p, n); return a;
  }
  if (m == 106) return Mat(vec3(.93, .95, .97), .7, 0., .3, rim(p, n), .25, 0., vec3(1));
  vec3 q = p - HEAD;
  Mat a = slate(p, n, m == 110 ? 0. : m == 111 ? 2. : m == 112 ? 3. : 1., m == 100 ? smoothstep(.75, 1.25, length((q.xy + vec2(0, .08)) / vec2(.46, .30))) : 1.);   // no veins across the face
  if (m == 100) {
#if !defined(PEBBLE) || PEBBLE < 4
    vec2 e = vec2(abs(q.x) - EYE_GAP, (q.y - EYE_Y) / 1.15);
    a.alb = mix(a.alb, vec3(.42, .60, .66), .55 * smoothstep(EYE * 1.9, EYE * 1.1, length(e)) * step(0., q.z));   // frost around the eyes keeps the face clear
#endif
    a.alb = mix(a.alb, vec3(.90, .55, .42), .45 * CHEEKS(p));
#ifdef PEBBLE
    a.alb *= .60; a.spec *= .45; a.bump = 0.; a.rough = max(a.rough, .5); a.emi *= .45;                                    // the deck's daylight is far brighter than dawn
#endif
  }
  return a;
}
