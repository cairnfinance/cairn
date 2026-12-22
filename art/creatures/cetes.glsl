// Tezon: warm volcanic stones full of little holes, crowned with agave, laughing at a pink highland sunset.
#define SUN_DIR vec3(-.80, .46, .50)
#define SUN_COL vec3(4.4, 2.85, 1.55)
#define HEAD vec3(.03, 1.13, .03)
#define HEAD_R vec3(.84, .55, .70)
#define HEAD_TILT -.05
#define HEAD_SEED 3.
#define EYE .140
#define EYE_GAP .315
#define EYE_Y .0
#define IRIS vec3(1.3, .42, .30)

vec3 sky(vec3 rd) {
  float h = rd.y, az = rd.x / max(-rd.z, .2);
  vec3 c = mix(vec3(1.40, .74, .30), vec3(1.12, .25, .40), smoothstep(-.05, .10, h));
  c = mix(c, vec3(.34, .13, .46), smoothstep(.09, .27, h));
  if (rd.z > 0.) return mix(vec3(.50, .26, .34), vec3(.30, .27, .62), smoothstep(-.1, .5, h));   // cool light fills the shadows
  vec2 g = vec2(az + .06, h - .01) * vec2(4.6, 8.); c += vec3(.42, .30, .10) * exp(-dot(g, g));
  // feathery clouds lit from below
  float k = fbm(vec3(az * 6. + 2. * fbm3(vec3(az * 5., h * 9., 1.)), h * 24. - az * 3., 4.)), top = smoothstep(.03, .12, h);
  c = mix(c, mix(vec3(1.45, .66, .34), vec3(1.20, .36, .46), top), .8 * smoothstep(.50, .74, k + .05 * top));
  // the volcano, and its thin smoke leaning in the wind
  const float X = .112, Y = .078;
  float up = max(h - Y, 0.), dx = az - X - 2.2 * up * up - .006 * sin(up * 60.) * smoothstep(.0, .06, up), wd = .0045 + .11 * up;
  c = mix(c, vec3(1.35, .78, .66), .85 * exp(-dx * dx / (wd * wd)) * smoothstep(-.004, .004, h - Y) * exp(-up * 5.));
  float side = abs(az - X), rim = -.13 + .218 * min(exp(-side * 4.4), .945 + .010 * sin(az * 260.)) + .010 * (fbm3(vec3(az * 60., 2., 2.)) - .5) * smoothstep(.0, .1, side);
  if (h < rim) {
    float ridge = fbm3(vec3((az - X) * 60. / (1. + 14. * (Y - h)), h * 12., 3.));
    float u = (az - X) * 4.4 / log(.225 / max(h + .13, .004)); // -1 to 1 across the cone at this height
    vec3 v = mix(vec3(.13, .075, .30), vec3(.52, .15, .33), smoothstep(.45, -.75, u + 1.3 * (ridge - .5)));
    v = mix(v, vec3(1.15, .60, .62), smoothstep(.0, .010, h - .038 - .09 * (ridge - .5)) * .95);
    c = mix(v, vec3(1.25, .50, .32), .75 * smoothstep(-.045, -.125, h));
  }
  return c;
}

#define ROWS vec2(.90, .96)
float land(vec2 p) {
  float b = max(-p.y - .3, 0.);
  return -.03 - .055 * b * b / (1. + b) + .030 * cos(p.x * 2. * PI / .45) * smoothstep(.9, 1.5, length(p)) + .02 * sin(p.x * 1.3 + p.y);
}
// One ring of thick, channelled, pointed leaves, n of them, lifted by angle e. gLeaf keeps how far along (x) and across (y) the leaf we are.
vec2 gLeaf; float gBest;
float ring(vec3 p, float n, float e, float turn) {
  float w = 2. * PI / n, a = atan(p.z, p.x) + turn, k = (floor(a / w) + .5) * w - turn;
  p.xz = vec2(cos(k) * p.x + sin(k) * p.z, cos(k) * p.z - sin(k) * p.x);
  p.xy = vec2(cos(e) * p.x + sin(e) * p.y, cos(e) * p.y - sin(e) * p.x);
  float t = clamp(p.x, 0., 1.);
  p.y -= .16 * t * t - .02 + 1.5 * p.z * p.z;
  float wide = (.085 + .20 * t) * pow(1. - t, .75) * (1. + .10 * abs(fract(t * 9.) - .5)) * 1.12, thick = .055 * (1. - t) + .010;
  float d = max(smax(abs(p.z) - wide, abs(p.y) - thick, .035), p.x - .995) * .55;
  if (d < gBest) { gBest = d; gLeaf = vec2(t, p.z / wide); }
  return d;
}
float agave(vec3 p) {
  gBest = 9.;
  float d = min(ring(p, 10., .30, .0), min(ring(p, 8., .72, .3), ring(p, 6., 1.08, .1)));
  return min(d, ring(p, 3., 1.38, .5));
}
Hit field(vec3 p) {
  vec2 s = ROWS, g = floor(p.xz / s), c = (g + .5) * s; vec3 k = hash33(vec3(g, 2.));
  float edge = min(s.x * .5 - abs(p.x - c.x), s.y * .5 - abs(p.z - c.y)) + .05, r = .31 + .09 * k.x;
  if (length(c - vec2(0, .1)) < 1.35 || c.y > .8 || p.y > .7) return Hit(edge, 1);
  vec3 q = p - vec3(c.x, land(c), c.y) - .10 * (k - .5); float b = length(q - vec3(0, r * .4, 0)) - r * 1.02;
  if (b < .1) { q.xz *= rot(k.y * 6.); b = agave(q / r) * r; }
  return Hit(min(b, edge), b < edge ? 2 : 1);
}
Hit ground(vec3 p) {
  float L = land(p.xz), y = p.y - L - .014 * noise(vec3(p.xz * 7., 2.)) - .007 * noise(vec3(p.xz * 29., 5.));
  Hit f = field(p), h = Hit(y * .75, 1);
  vec2 g = floor(p.xz * 3.1), c; vec3 k = hash33(vec3(g, 6.)); c = (g + .25 + .5 * k.xy) / 3.1;
  if (k.z > .45 && y < .2) h.d = smin(h.d, sdEllipsoid(p - vec3(c.x, L + .008, c.y), vec3(.022 + .05 * k.x * k.x) * vec3(1.2, .8, 1.)) * .8, .012);
  return f.d < h.d ? f : h;
}

// Tezontle: round pores where the stone's skin cuts through a cloud of little balls. `clear` closes them, for the face.
float gPore, gRough;
void feel(vec3 p) { vec3 c = cells(p * 15.); gPore = .013 + .021 * c.z - c.x / 15.; gRough = (noise(p * 5.5) - .5) * .045; }
float pores(float d, float clear) { d -= gRough * clear; return d > .1 ? d : smax(d, (gPore - .06 * (1. - clear)) * .85, .010); }

Hit laughHead(vec3 p, vec3 at, vec3 r, float tilt, float seed, float size, float gap, float y, int mood) {
#ifdef PEBBLE
  feel(p);
#endif
  vec3 q = p - at; q.xy *= rot(tilt);
  float d = sdStone(q, r, seed), clear = max(smoothstep(.62, 1.10, length((q.xy - vec2(0, y - size * .6)) / vec2(gap + size * 1.9, size * 2.6))), step(q.z, 0.));
  Hit h = face(pores(d, clear), q, r, size, gap, y, mood);
  if (mood == 2) {   // a wide open laugh over the shared smile
    vec2 k = q.xy - vec2(0, y - size * .92);
    float m = smax(length(k) - size * 1.22, k.y + size * .20, size * .12);
    h.d = smax(h.d, -max(m, -(d + size * .55)), size * .08);
    if (m < size * .02 && q.z > 0. && d < -size * .02) h.m = 105;
    h = U(h, max(sdEllipsoid(q - vec3(0, y - size * 2.10, skin(vec2(0, y), r) - size * .34), size * vec3(.80, .60, .42)), m + size * .05), 107);
  }
  return h;
}
#define headStone laughHead

// A monarch passing by. gWing keeps where on the wing we are.
vec3 gWing;
Hit monarch(vec3 p) {
  p -= vec3(1.02, 2.02, .42); if (length(p) > .5) return Hit(length(p) - .3, 108);
  p.xz *= rot(-.35); p.yz *= rot(-.95); p.xy *= rot(.30);
  vec3 q = vec3(abs(p.x), p.yz); q.xy *= rot(-.42);
  vec2 a = q.xz - vec2(.090, -.045), b = q.xz - vec2(.066, .062); a *= rot(.45); b *= rot(-.5);
  float w = min((length(a / vec2(.105, .056)) - 1.) * .056, (length(b / vec2(.072, .056)) - 1.) * .056);
  gWing = vec3(w, q.xz);
  Hit h = Hit(max(w, abs(q.y) - .0035) * .7, 108);
  return U(h, sdCapsule(p, vec3(0, .004, -.055), vec3(0, .004, .075), .0105), 109);
}

Hit creature(vec3 p) {
  feel(p);
  vec3 q = p - vec3(-.02, .35, 0); q.xy *= rot(.03);
  Hit h = Hit(pores(sdStone(q, vec3(1.0, .43, .82), 5.), 1.), 100);
  h = U(h, HEAD_AT(p, 2));
  q = p - vec3(.05, 1.80, .0); q.xy *= rot(-.07);
  h = U(h, pores(sdStone(q, vec3(.45, .23, .40), 8.), 1.), 100);
  vec3 a = p - vec3(-1.18, 1.50, -.14); a.xy *= rot(-.7); h = U(h, pores(sdStone(a, vec3(.18, .14, .16), 5.), .8), 100);
  a = p - vec3(1.22, 1.50, .28); a.xy *= rot(.7); h = U(h, pores(sdStone(a, vec3(.18, .14, .16), 6.), .8), 100);
  q = p - vec3(.07, 1.93, .0); q.xy *= rot(-.05);
  h = U(h, monarch(p));
  if (length(q - vec3(0, .3, 0)) < .95) h = U(h, agave(q / .70) * .70, 106); else h.d = min(h.d, length(q - vec3(0, .3, 0)) - .85);
  return h;
}

// Evening haze over the scenery only, so the creature stays crisp.
Mat haze(Mat a, vec3 p) {
  float T = exp(-.055 * max(length(p.xz - vec2(0, 7.4)) - 8.8, 0.));
  a.alb *= T; a.spec *= T; a.emi += (1. - T) * vec3(1.05, .40, .36); return a;
}
Mat leaf(float s) {
  float t = gLeaf.x, z = abs(gLeaf.y);
  vec3 c = mix(vec3(.030, .145, .165), vec3(.115, .365, .365), smoothstep(.0, .55, t));
  c = mix(c, vec3(.36, .62, .50), .60 * smoothstep(.55, .95, z));
  c = mix(c, vec3(.22, .045, .05), smoothstep(.90, .955, t));
  Mat a = plain(c * s, .5); a.spec = .35; return a;
}
Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    Mat a = stoneMat(vec3(.070, .040, .058), vec3(.150, .078, .080), p * 1.1, .5); a.spec = .05; a.bump = .5; return haze(a, p);
  }
  if (m == 2) {
    vec2 s = ROWS, g = floor(p.xz / s), c = (g + .5) * s; vec3 k = hash33(vec3(g, 2.));
    vec3 q = p - vec3(c.x, land(c), c.y) - .10 * (k - .5); q.xz *= rot(k.y * 6.); agave(q / (.31 + .09 * k.x));
    return haze(leaf(.9), p);
  }
  if (m == 105) return Mat(vec3(.014, .006, .010), 1., 0., 0., vec3(0), 0., 0., vec3(1));
  if (m == 101 || m == 102) return FACE_MAT(m, p);
  if (m == 106) { vec3 q = p - vec3(.07, 1.93, .0); q.xy *= rot(-.05); agave(q / .70); return leaf(1.1); }
  if (m == 107) return plain(vec3(.80, .20, .20), .5);
  if (m == 109) return plain(vec3(.02, .015, .02), .6);
  if (m == 108) {
    monarch(p); float vein = abs(fract(atan(gWing.z, gWing.y) * 2.6 + .5) - .5) * length(gWing.yz);
    vec3 c = mix(vec3(.85, .24, .02), vec3(.015, .010, .015), max(smoothstep(-.016, -.011, gWing.x), smoothstep(.0050, .0032, vein)));
    c = mix(c, vec3(.85), smoothstep(-.008, -.0065, gWing.x) * step(.5, fract(atan(gWing.z, gWing.y) * 7.)) * smoothstep(-.002, -.004, gWing.x)); return plain(c, .7);
  }
  // terracotta, darker inside the holes
  float w = fbm3(p * 2.3); vec3 c = mix(vec3(.30, .050, .028), vec3(.50, .125, .055), smoothstep(.3, .7, w));
  c = mix(c, vec3(.12, .028, .028), .80 * smoothstep(.44, .66, fbm3(p * 1.7 + 6.)));
  // the face stays clear of holes
  float away = p.z > .3 ? smoothstep(.62, 1.10, length((p.xy - HEAD.xy - vec2(0, -.10)) / vec2(.58, .37))) : 1.;
  vec3 k = cells(p * 15.); c *= mix(1., .38, away * smoothstep(-.004, .010, .013 + .021 * k.z - k.x / 15.));
  k = cells(p * 34.); c *= 1. - .65 * away * smoothstep(.10, .0, k.x - .34 * k.z);
  Mat a = Mat(c, .9, 0., .05, vec3(0), .7, 0., vec3(1));
  a.alb = mix(a.alb, vec3(1., .34, .30), .85 * CHEEKS(p));
  return a;
}
