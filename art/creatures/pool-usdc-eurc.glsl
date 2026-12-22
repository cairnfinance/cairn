// Sound: Haven and Fjord either side of a strait, joined by a causeway of flat sea stones on a grey-blue morning.
#define CAM_POS vec3(0., .90, 7.4)
#ifdef PEBBLE
#define VIEW (HEAD + vec3(0., 1.6, 14.))
#else
#define VIEW CAM_POS
#endif
#define SUN_DIR vec3(-.42, .66, .62)
#define SUN_COL vec3(1.22, 1.18, 1.10)
#define SUN_SIZE .35
#define FOG .006
#define FOG_COL vec3(.58, .69, .78)
#define BOUND vec4(0., 1.16, 0., 1.82)
#define HEAD vec3(-.72, 1.03, .06)
#define HEAD_R vec3(.68, .46, .58)
#define HEAD_TILT .13
#define HEAD_SEED 4.
#define EYE .112
#define EYE_GAP .235
#define EYE_Y -.02
#define IRIS vec3(.12, .50, 1.15)

const vec3 HEAD2 = vec3(.72, 1.26, .06), HEAD2_R = vec3(.55, .50, .50);   // Fjord's head
const float TILT2 = -.12;
const vec3 LAMP = vec3(-.665, 1.455, .04), CAP = vec3(.665, 1.70, .06), MIST = vec3(.66, .76, .84);

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.), front = step(rd.z, 0.);
  vec3 c = mix(vec3(.80, .86, .88), vec3(.30, .48, .63), smoothstep(.0, .30, h));
  float cloud = fbm(vec3(rd.x * 2.4 + .6 * rd.y, rd.y * 8., 3.)); c = mix(c, vec3(.88, .90, .90), .65 * front * smoothstep(.40, .66, cloud) * smoothstep(.0, .08, h));
  c = mix(c, vec3(.34, .46, .57), .45 * front * smoothstep(.55, .80, fbm3(vec3(rd.x * 2.1 + 4., rd.y * 9., 6.))) * smoothstep(.05, .2, h));
  c += front * vec3(.58, .48, .30) * exp(-9. * length((rd.xy - vec2(.12, .05)) * vec2(1., 1.7)));                         // the sun, somewhere behind the cloud
  return c + vec3(.22, .26, .28) * smoothstep(-.1, .9, rd.z);
}

// ---- the strait: one big near cliff on the left, a far one on the right, open sea between
float cliff(vec3 p) {
  bool near = p.z > -13.; float size = near ? 1.05 : 2.6, side = near ? -1. : 1.; vec3 q = p / size;
  float n = fbm3(vec3(q.x * .6 + side * 7., q.y * .55, q.z * .6)) - .5, l = fract(q.y * 1.1 + n * .9 - .10 * q.x), ledge = min(l * 4., (1. - l) * 1.334);
  float edge = (near ? .10 : 3.2) + (near ? .34 : .40) * p.y - (near ? 2.1 : 1.2) * size * n + .20 * size * ledge, top = (near ? 5.6 : 4.4) + 1.5 * size * n - (near ? 0. : .20 * p.x);
  float d = smax(smax(edge - side * p.x, p.z + (near ? 6.4 : 17.) - 1.7 * size * n + .20 * size * ledge, .12 * size), p.y - top, .25 * size) * .27;
  return near ? min(d, p.z + 15.) : d;
}
// Flat sea stones in a line: one under each of the pair, one between them, then a chain that bends away to both shores.
float causeway(vec3 p) {
  float d = 9.;
  for (int i = min(uFrame, 0); i < 14; i++) {
    float k = float(i - 5), side = mod(k, 2.) < .5 ? 1. : -1., n = floor(k * .5); vec3 h = hash33(vec3(i, 2., 4.));
    vec3 c = i == 0 ? vec3(-.84, -.125, .05) : i == 1 ? vec3(.84, -.125, .05) : i < 5 ? vec3((float(i) - 3.) * .37 + .02, -.12, .80 - .16 * abs(float(i) - 3.)) : vec3(side * (1.68 + .30 * n - .055 * n * n), -.115, -.45 - .82 * n);
    vec3 r = i == 0 ? vec3(.70, .155, .60) : i == 1 ? vec3(.62, .155, .56) : i < 5 ? vec3(.155 + .035 * h.x, .105, .13 + .03 * h.y) : vec3(.27 + .08 * h.x, .11, .24 + .06 * h.y);
    d = min(d, sdStone(p - c, r, h.z * 9.));
  }
  return smax(d, p.y - .005 - .03 * noise(p * 4.), .05);
}

Hit ground(vec3 p) {
  Hit h = Hit((p.y + .07 - .006 * noise(vec3(p.x * 1.7, p.z * 5., 1.)) - .0035 * noise(vec3(p.x * 5., p.z * 12., 2.)) - .10 * noise(vec3(p.x * .35, p.z * .9, 3.)) * smoothstep(-4., -9., p.z)) * .85, 1);
  if (p.y < .3) h = U(h, causeway(p) * .9, 2);
  if (p.z < -3.6) h = U(h, cliff(p), 3); else h.d = min(h.d, p.z + 4.4);
  return h;
}

// ---- the pair
float bar2(vec2 p, vec2 b, float k) { vec2 q = abs(p) - b + k; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - k; }
vec3 lampSpace(vec3 p) { vec3 q = (p - LAMP) / .86; q.xy *= rot(HEAD_TILT * .7); return q; }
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


const vec4 STONE[4] = vec4[4](vec4(-.79, .33, 0., .05), vec4(.79, .43, 0., -.05), vec4(-.12, .72, .55, .5), vec4(.13, .74, .55, -.5));   // bodies, then the two hands that touch
const vec4 STONE_S[4] = vec4[4](vec4(.77, .42, .64, 1.), vec4(.62, .51, .56, 1.), vec4(.135, .10, .12, 5.), vec4(.135, .10, .12, 6.));
Hit creature(vec3 p) {
  Hit h = Hit(9., 100);
  for (int i = min(uFrame, 0); i < 2; i++) {                                                      // loops that start this way build much faster
    Hit a = headStone(p, i == 0 ? HEAD : HEAD2, i == 0 ? HEAD_R : HEAD2_R, i == 0 ? HEAD_TILT : TILT2, i == 0 ? HEAD_SEED : 3., EYE, EYE_GAP - .015 * float(i), EYE_Y, 0);
    a.m += 20 * i; h = U(h, a);                                                                   // Fjord's face parts are 120 and up
  }
  for (int i = min(uFrame, 0); i < 4; i++) { vec3 q = p - STONE[i].xyz; q.xy *= rot(STONE[i].w); h = U(h, sdStone(q, STONE_S[i].xyz, STONE_S[i].w), 110 + i); }
  h = U(h, lantern(lampSpace(p)));
  // Fjord's snow cap and its pine
  vec3 q = p - HEAD2; q.xy *= rot(TILT2); float a = atan(q.z, q.x), hang = .30 + .035 * sin(a * 3. + 1.) + .025 * sin(a * 5. + .5);
  h = U(h, smax(sdStone(q - vec3(0, .022, 0), HEAD2_R + vec3(.022, .015, .022), 3.) - .010, hang - q.y, .05), 114);
  q = p - CAP; q.xy *= rot(TILT2 * .6);
  if (length(q - vec3(0, .25, 0)) < .5) { Hit t = pine(q); t.m += 12; h = U(h, t); } else h.d = min(h.d, length(q - vec3(0, .25, 0)) - .4);   // stem 115, needles 116
  return h;
}

// ---- materials
vec3 tilted(vec3 p, vec3 at, float t) { p -= at; p.xy *= rot(t); return p; }
vec3 shine(vec3 p, vec3 n) { return vec3(.46, .49, .52) * smoothstep(.90, .93, dot(reflect(normalize(p - VIEW), n), normalize(vec3(-.60, .62, .58)))); }
vec3 lampLight(vec3 p, vec3 n) {
#ifdef PEBBLE
  return vec3(0);
#endif
  vec3 a = LAMP + vec3(.02, .36, .1) - p; float d = dot(a, a); return vec3(1., .56, .18) * .26 * max(dot(n, a) / sqrt(d) + .25, 0.) / (.06 + d);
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
Mat slate(vec3 p, vec3 n, float seed, float veins) {
  vec3 q = p + seed * 3.7; q.xy *= rot(.22);
  float layer = noise(vec3(q.x * 1.6, q.y * 15., q.z * 1.6)), big = fbm3(q * 1.7);
  vec3 c = mix(vec3(.020, .085, .115), vec3(.105, .255, .295), smoothstep(.22, .78, layer * .65 + big * .35));
  float w = fbm(q * 1.7 + 4.) - .5, gap = noise(q * 2.3 + 8.);
  float v = abs(fract(dot(q, vec3(.42, .86, .28)) * 1.15 + w * 1.1 + .30) - .5), u = abs(fract(dot(q, vec3(-.88, .40, .26)) * .95 + w * 1.5 + .62) - .5);
  float vein = max(smoothstep(.030, .012, v) * smoothstep(.22, .42, gap), smoothstep(.018, .006, u) * smoothstep(.68, .45, gap)), haze = veins * smoothstep(.13, .0, min(v, u * 1.4)); vein *= veins;
  c = mix(c, vec3(.30, .52, .58), .35 * haze); c = mix(c, vec3(.72, .90, .94), .9 * vein);
  Mat m = Mat(c, mix(.42, .12, vein), 0., mix(.8, 1.6, vein), shine(p, n) * .3 * veins, .35 * (1. - vein), 0., vec3(1));
  lichen(m, p, n, vec3(.80, .87, .92), .22, 3.1);                                                 // a dusting of snow on whatever faces up
  return m;
}


Mat material(int m, vec3 p, vec3 n) {
  vec3 v = normalize(p - VIEW);
  if (m == 1) {
    // Calm sea: deep and grey-blue below you, a soft mirror further out, lost in haze at the end.
    float F = .04 + .96 * pow(1. - clamp(dot(n, -v), 0., 1.), 5.), far = smoothstep(5., 34., -p.z);
    Mat a = Mat(vec3(.90, .97, 1.) * F * (1. - .8 * far), .05, 1., 0., vec3(.040, .105, .150) * (1. - F), 0., 0., vec3(1));
    a.emi = mix(a.emi, MIST, .8 * far); return a;
  }
  if (m == 2) {
    float wet = smoothstep(-.010, -.055, p.y + .02 * noise(p * 9.));
    Mat a = stoneMat(vec3(.20, .24, .27), vec3(.40, .43, .44), p * 1.6, .5); a.alb *= 1. - .62 * wet; a.spec = mix(.3, 1.2, wet); a.rough = mix(.6, .1, wet); return a;
  }
  if (m == 3) {
    bool near = p.z > -13.; float low = exp(-max(p.y + .1, 0.) / (near ? .55 : 1.3)), fog = clamp((near ? .05 : .55) + low * .55, 0., .96);
    vec3 c = mix(vec3(.030, .055, .075), vec3(.130, .170, .190), noise(vec3(p.x * 2.6, p.y * .6, p.z * 2.6)));
    c = mix(c, vec3(.17, .24, .16), smoothstep(.50, .78, n.y + .5 * (fbm3(p * 1.3) - .5)));                                // thin grass on the ledges
    return Mat(c * (1. - fog), .95, 0., .1, MIST * fog, .5, 0., vec3(1));
  }
  if (m == 114) return Mat(vec3(.88, .91, .94), .7, 0., .3, vec3(0), .25, 0., vec3(1));
  if (m == 115) return plain(vec3(.16, .09, .05), .9);
  if (m == 116) { Mat a = plain(mix(vec3(.03, .12, .07), vec3(.12, .30, .16), noise(p * 60.)), .8); a.alb = mix(a.alb, vec3(.82, .88, .92), .8 * smoothstep(.55, .85, n.y + .4 * (noise(p * 25.) - .5))); return a; }
  vec3 t = lampSpace(p);
  if (m == 108) return glow(mix(vec3(2.2, 1.1, .16), vec3(3.6, 2.6, 1.), smoothstep(.085, .01, length(t.xy - vec2(0, .40)))));
  Mat a; bool two = m >= 120; if (two) m -= 20;
  const vec3 GOLD = vec3(1.9, 1.25, .42);
  if (m == 101 || m == 102 || m == 105) {
    vec3 q = two ? tilted(p, HEAD2, TILT2) : tilted(p, HEAD, HEAD_TILT);
    a = faceMat(m, q, EYE, EYE_Y, two || q.x > 0. ? GOLD : IRIS);                                   // the shared head has one eye from each of them
    if (m == 101) a.emi += .5 * shine(p, n); return a;
  }
  if (m == 106) {
    float door = max(length(vec2(t.x, max(t.y - .10, 0.))) - .034, -t.z), ring = abs(t.y - .215) - .013;
    a = Mat(mix(vec3(.66, .66, .65), vec3(.02, .07, .44), smoothstep(.006, -.006, min(door, ring))), .1, 0., 1.6, shine(p, n), .06, 0., vec3(1));
  } else if (m == 107) a = Mat(vec3(.02, .07, .44), .12, 0., 1., shine(p, n), .05, 0., vec3(1));
  else {
    vec3 at = m == 100 ? (two ? HEAD2 : HEAD) : STONE[m - 110].xyz, r = m == 100 ? (two ? HEAD2_R : HEAD_R) : STONE_S[m - 110].xyz;
    vec3 q = tilted(p, at, m == 100 ? (two ? TILT2 : HEAD_TILT) : STONE[m - 110].w);
    // How much of the stone is slate. Haven's head is half and half, along a soft wandering seam.
    float seam = q.x * .92 + q.y * .38 + .07 * sin(q.y * 8. + 1.) + .20 * (fbm3(p * 2.6) - .5);
    float dark = m == 100 && !two ? smoothstep(-.03, .03, seam) : m == 100 || m == 111 || m == 113 ? 1. : 0.;
    float face = m == 100 ? smoothstep(.75, 1.25, length((q.xy + vec2(0, .08)) / vec2(.44, .30))) : 1.;
    a = porcelain(q + at, n, at, r, m == 100 ? 1. : m == 110 ? 0. : 2.); Mat b = slate(p, n, float(m) * .37, face);
    vec2 e = vec2(abs(q.x) - EYE_GAP, (q.y - EYE_Y) / 1.15);
#if !defined(PEBBLE) || PEBBLE < 4
    if (m == 100) b.alb = mix(b.alb, vec3(.42, .60, .66), .55 * smoothstep(EYE * 1.9, EYE * 1.1, length(e)) * step(0., q.z));   // frost keeps the face clear on slate
#endif
#ifdef PEBBLE
    a.alb *= .84; b.alb *= .60; b.spec *= .45; b.bump *= .15; b.rough = max(b.rough, .5);             // the deck's daylight is far brighter
#endif
    a.alb = mix(a.alb, b.alb, dark); a.rough = mix(a.rough, b.rough, dark); a.spec = mix(a.spec, b.spec, dark); a.bump = mix(a.bump, b.bump, dark); a.emi = mix(a.emi, b.emi * .4, dark);
    if (m == 100) a.alb = mix(a.alb, vec3(.95, .50, .45), .45 * cheeks(q, EYE, EYE_GAP, EYE_Y));
  }
  a.emi += a.alb * lampLight(p, n);
  return a;
}
