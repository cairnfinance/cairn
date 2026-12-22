// Ita: wet black river stones in a cape of living moss, crowned with crystals, waking by a forest pool in the morning mist.
#define SUN_DIR vec3(-.62, .78, .34)
#define SUN_COL vec3(3.5, 3.1, 1.9)
#define SUN_SIZE .12
#define EYE_AT vec3(0., 1.25, 7.4)
// The fog itself is almost nothing. It is only the kit's hook for adding light shafts in front of whatever a ray hits.
#define FOG .0004
#define FOG_COL (shafts(ro, rd, t) / (1. - exp(-FOG * t)))
#define HEAD vec3(0., 1.15, .06)
#define HEAD_R vec3(.76, .50, .66)
#define HEAD_TILT .03
#define HEAD_SEED 6.
#define EYE .125
#define EYE_GAP .28
#define EYE_Y -.05
#define IRIS vec3(1.05, .34, 2.3)

// Light slanting down through gaps in the leaves, behind the creature.
vec3 shafts(vec3 ro, vec3 rd, float far) {
  if (rd.z > -.2) return vec3(0);
  float a = max((-.9 - ro.z) / rd.z, 0.), b = min((-9. - ro.z) / rd.z, far), sum = 0.; if (b <= a) return vec3(0);
  for (int i = 0; i < 5; i++) {
    vec3 p = ro + rd * mix(a, b, (float(i) + rand1()) / 5.);
    sum += smoothstep(.52, .74, noise(vec3((p.x * .84 + p.y * .54) * 2.7 + 3., p.z * .22, 5.))) * smoothstep(-.6, 2.4, p.y);
  }
  return vec3(1.65, 1.28, .55) * sum / 5. * min((b - a) * .16, 1.);
}
// The mist: a pale gold glow behind the head, green and dim towards the edges.
vec3 mist(vec3 rd) {
  float h = rd.y;
  if (rd.z > 0.) {   // what wet stone and eyes mirror: light falling between trunks
    float gap = smoothstep(.40, .62, noise(vec3(atan(rd.x, rd.z) * 3.2 + 4., 1.5, h * 1.2)));
    return mix(vec3(.07, .12, .08), vec3(1.15, 1.12, .82), gap * smoothstep(-.05, .45, h));
  }
  vec2 g = vec2(rd.x / max(-rd.z, .2), h - .035) * vec2(5.0, 5.4);
  return mix(mix(vec3(.17, .33, .22), vec3(.10, .22, .15), smoothstep(.05, .3, h)), vec3(.98, .91, .58), exp(-dot(g, g)));
}
vec3 sky(vec3 rd) { return mist(rd) + shafts(EYE_AT, rd, 20.); }

float land(vec2 p) {
  float shore = p.y + .30 * sin(p.x * 1.7 + .4) + .10 * sin(p.x * 4.6);
  return -.02 - .30 * smoothstep(.95, 1.9, shore) + .10 * smoothstep(1.2, 2.6, abs(p.x)) + .05 * sin(p.x * 2.3 + 1.) * sin(p.y * 1.9) * smoothstep(.9, 2., length(p)) - .035 * max(-p.y - 1.5, 0.);
}
// A ring of arching fern fronds.
float fern(vec3 p, float n, float e) {
  float w = 2. * PI / n, k = (floor(atan(p.z, p.x) / w) + .5) * w;
  p.xz = vec2(cos(k) * p.x + sin(k) * p.z, cos(k) * p.z - sin(k) * p.x);
  p.xy = vec2(cos(e) * p.x + sin(e) * p.y, cos(e) * p.y - sin(e) * p.x);
  float t = clamp(p.x, 0., 1.); p.y += .55 * t * t;
  float tooth = abs(fract(t * 15. - abs(p.z) * 6.) - .5) * 2., wide = .125 * pow(sin(PI * min(t * .80 + .16, 1.)), .8) * (.30 + .70 * tooth);
  return max(max(abs(p.z) - wide, abs(p.y + .3 * abs(p.z)) - .010), abs(p.x - .5) - .5) * .5;
}
// A broad soft leaf standing along y and facing z, bowed at the tip and folded along its rib.
vec2 gLeaf; float gNear;   // where we are on the nearest leaf
float broad(vec3 p, float bow) {
  float t = clamp(p.y, 0., 1.); p.x -= bow * t * t; p.z += .34 * t * t - .42 * abs(p.x);
  float d = max(max(abs(p.x) - .30 * pow(sin(PI * pow(t, .66)), .82), abs(p.z) - .006), abs(p.y - .5) - .5) * .55;
  if (d < gNear) { gNear = d; gLeaf = vec2(t, p.x); }
  return d;
}

Hit ground(vec3 p) {
  float L = land(p.xz), y = p.y - L;
  Hit h = Hit((y - .030 * noise(p * 7.) - .016 * noise(p * 23.)) * .7, 1);
  float water = p.y + .115 + .0016 * sin(p.x * 7. + 2. * sin(p.z * 5.)) + .0012 * sin(p.z * 17. + p.x * 4.);
  h = U(h, water, 2);
  // ferns on both sides
  vec3 q = p - (p.x < 0. ? vec3(-1.62, .02, -.75) : vec3(1.70, .04, -1.05)); float s = p.x < 0. ? .95 : 1.1;
  float b = length(q - vec3(0, .3, 0)) - 1.05;
  if (b < .1) h = U(h, fern(q / s, 15., .98) * s, 3); else h.d = min(h.d, b);
  // three small mushrooms
  if (length(p - vec3(-1.12, .05, .62)) < .5) for (int i = 0; i < 3; i++) {
    float f = float(i), S = .115 - .030 * f; vec3 o = p - vec3(-1.10 + .17 * sin(f * 2.2), -.01, .60 + .20 * sin(f * 4.1)); o.x -= .12 * (f - 1.) * o.y;
    vec3 u = o - vec3(0, S * 1.55, 0); float cap = max(sdEllipsoid(u, S * vec3(.92, .72, .92)), -u.y - .03 * S);
    h = U(U(h, sdCapsule(o, vec3(0), vec3(0, S * 1.6, 0), S * .20) , 8), smax(cap, -sdEllipsoid(u + vec3(0, S * .25, 0), S * vec3(.85, .5, .85)), .01) * .8, 9);
  } else h.d = min(h.d, length(p - vec3(-1.12, .05, .62)) - .38);
  // pebbles along the shore
  vec2 g = floor(p.xz * 3.4), c; vec3 k = hash33(vec3(g, 6.)); c = (g + .3 + .4 * k.xy) / 3.4;
  if (k.z > .52 && c.y > .8 && c.y < 2.1 && y < .3) h = U(h, sdEllipsoid(p - vec3(c.x, max(land(c), -.15), c.y), vec3(.035 + .10 * k.x * k.x) * vec3(1.25, .75, 1.)) * .8, 4);
  // big leaves close to the camera
  if (p.z > 3.2 && p.z < 5.8) {
    gNear = 9.;
    q = p - vec3(-.52, -.18, 4.6); h = U(h, broad(q / .62, -.36) * .62, 5);
    q = p - vec3(-.80, -.12, 4.2); q.xy *= rot(.04); h = U(h, broad(q / .84, .06) * .84, 5);
    q = p - vec3(.66, -.16, 4.5); h = U(h, broad(q / .60, .34) * .60, 5);
    q = p - vec3(.84, 2.20, 4.3); q.xy *= rot(-2.66); h = U(h, broad(q / .84, .10) * .84, 5);
  } else h.d = min(h.d, p.z > 4.5 ? p.z - 5.7 : 3.3 - p.z);
  // trees, leaving a bright way open behind the head
  if (p.z < -1.9 && p.z > -17.) {
    vec2 S = vec2(1.55, 2.3), G = floor(p.xz / S), C = (G + .5) * S; k = hash33(vec3(G, 21.));
    float e = min(S.x * .5 - abs(p.x - C.x), S.y * .5 - abs(p.z - C.y)) + .06; C += (k.xy - .5) * S * .45;
    float r = (.10 + .17 * k.z) * (1. + 1.1 * exp(-(p.y + .15) * 3.2) + .06 * sin(p.y * 7. + k.x * 9.));
    vec2 u = p.xz - C; u.x += (k.y - .5) * .30 * p.y + .05 * sin(p.y * 1.5 + k.x * 6.);
    if (abs(C.x) > .75 - .10 * p.z) e = min(e, (length(u) - r) * .8);
    h = U(h, e, 7);
  } else h.d = min(h.d, p.z > 0. ? p.z + 1.95 : max(p.z + 1.95, .05));
  // drifting seeds, none of them in front of her: that would leave a hole in the cut-out
  for (int i = 1; i < 18; i++) {
    float f = float(i); vec3 a = vec3(sin(f * 2.4 + .5) * 1.75, .35 + 2.1 * fract(f * .618), 1.6 * cos(f * 1.7) - .5);
    h = U(h, length(p - a) - .013 - .008 * fract(f * .37), 6);
  }
  return h;
}

float gFluff, gPatch, gHead;
// Moss grows in small round cushions, finely furred.
float fuzz(vec3 p) { float c = cells(p * 8.).x; return .72 * (1. - c * c) + .16 * noise(p * 26.) + .12 * noise(p * 58.); }
void feel(vec3 p) { gFluff = fuzz(p); gPatch = noise(p * 3.1 + 7.); }

// The head. On its own, as the stone sprite, it wears a cap of moss.
Hit wiseHead(vec3 p, vec3 at, vec3 r, float tilt, float seed, float size, float gap, float y, int mood) {
  vec3 q = p - at; q.xy *= rot(tilt);
  gHead = sdStone(q, r, seed);
  Hit h = face(gHead, q, r, size, gap, y, mood);
  if (mood == 0) {
    vec3 e = vec3(abs(q.x) - gap, q.y - y, q.z - skin(vec2(gap, y), r) + size * .30);
    h = U(h, smax(sdEllipsoid(e, size * vec3(1.13, 1.32, .90)), size * .80 - e.y - .16 * e.x, size * .12), 100);
  }
#ifdef PEBBLE
  feel(p);
  float t = smoothstep(.0, .22, q.y - r.y * .52 + .22 * q.x + .5 * (gPatch - .5) - .6 * smoothstep(.66, .92, abs(q.x) / r.x)) * (.030 + .085 * gFluff);
  if (t > .004) h = U(h, gHead - t * .86, 106);
  h.d *= .75;
#endif
  return h;
}
#define headStone wiseHead

// A thumbnail-sized golden toadlet, visiting.
Hit toadlet(vec3 p) {
  p -= vec3(1.20, 1.055, .47); if (length(p) > .4) return Hit(length(p) - .25, 110);
  p.xz *= rot(-.62); p.xy *= rot(.10); p /= 1.25;
  vec3 q = vec3(p.xy, abs(p.z)), t = q - vec3(.045, -.022, .050); t.xy *= rot(-.5);
  float d = smin(sdEllipsoid(p, vec3(.080, .050, .056)), sdEllipsoid(p - vec3(-.066, .024, 0), vec3(.050, .036, .049)), .03);
  d = smin(d, sdSphere(q - vec3(-.070, .052, .030), .021), .012);
  d = smin(d, sdEllipsoid(t, vec3(.048, .022, .018)), .012);
  d = smin(d, sdCapsule(q, vec3(-.030, -.010, .046), vec3(-.052, -.056, .060), .010), .012);
  d = smin(d, sdCapsule(q, vec3(.060, -.040, .062), vec3(.012, -.056, .072), .009), .012);
  Hit h = Hit(d * 1.2, 110);
  return U(h, sdSphere(q - vec3(-.080, .057, .041), .0145) * 1.2, 111);
}

float crystal(vec3 p, vec3 at, vec2 lean, float tall, float r) {
  p -= at; p.xy *= rot(lean.x); p.yz *= rot(lean.y); p.xz *= rot(at.x * 9.);
  vec2 q = abs(p.xz); float hex = max(q.x * .866 + q.y * .5, q.y);
  return max(max(hex - r * (1. - .12 * p.y / tall), hex * .88 + (p.y - tall) * .47), -p.y - .1) - .006;
}

Hit creature(vec3 p) {
  feel(p);
  float base = sdStone(p - vec3(0, .33, 0), vec3(.98, .41, .80), 2.), top = sdStone(p - vec3(-.03, 1.75, -.04), vec3(.43, .24, .38), 5.);
  Hit h = U(U(Hit(base, 100), HEAD_AT(p, 0)), top, 100);
  // the cape: a thick skin of moss over all three stones, open around the face and down the front
  vec2 q = (p.xy - vec2(0, 1.09)) / vec2(.60, .40);
  float open = max((1. - length(q)) * .45, p.y < .9 ? (.06 + 1.05 * (.84 - p.y) - abs(p.x)) * .7 : -1.);
  open = max(open, (1. - length((p.xy - vec2(-.02, 1.84)) / vec2(.40, .20))) * .3);
  open = min(open, p.z * .8 + .05) + .20 * (gPatch - .5);
  float on = max(smoothstep(.03, -.16, open) - .10, 0.) / .90, stones = min(min(base, gHead), top), body = smin(smin(base, gHead, .30), top, .16);
  if (on > .0) h = U(h, mix(stones, body, on) - on * (.030 + .105 * gFluff) * .86, 106);
  h.d *= .7;
  // hands
  vec3 a = p - vec3(-1.20, .84, .42); a.xy *= rot(.4); h = U(h, sdStone(a, vec3(.18, .12, .15), 5.), 100);
  a = p - vec3(1.20, .90, .42); a.xy *= rot(-.4); h = U(h, sdStone(a, vec3(.18, .12, .15), 6.), 100);
  h = U(h, toadlet(p));
  // crown
  float v = crystal(p, vec3(-.02, 1.92, -.02), vec2(.05, .0), .70, .105);
  v = min(v, crystal(p, vec3(.17, 1.90, .02), vec2(.50, -.10), .46, .075));
  v = min(v, crystal(p, vec3(-.27, 1.87, -.06), vec2(-.72, .10), .36, .062));
  float g = crystal(p, vec3(-.17, 1.91, .06), vec2(-.38, -.15), .52, .080);
  g = min(g, crystal(p, vec3(.28, 1.86, -.06), vec2(.85, .10), .34, .058));
  g = min(g, crystal(p, vec3(.06, 1.92, .16), vec2(.14, -.50), .34, .060));
  h = U(U(h, v, 108), g, 109);
  return h;
}

// Morning mist: far things take on the colour of the light behind them.
Mat haze(Mat a, vec3 p) {
  vec3 v = p - EYE_AT; float T = exp(-.20 * max(length(v) - 8.4, 0.));
  a.alb *= T; a.spec *= T; a.emi = mix(mist(normalize(v)), a.emi, T); return a;
}
Mat mossy(vec3 p, vec3 n, float bright) {
  float t = fuzz(p), u = noise(p * 2.3), rim = pow(1. - abs(dot(n, normalize(p - EYE_AT))), 2.);
  vec3 c = mix(vec3(.010, .045, .014), vec3(.125, .285, .055), smoothstep(.35, .92, t));
  c = mix(c, vec3(.205, .355, .080), .6 * smoothstep(.45, .8, u) * smoothstep(.6, .9, t));
  c = mix(c, vec3(.26, .44, .13), .55 * rim);   // light catches the fur at the edges
  Mat a = plain(c * bright, .95); a.spec = .0; a.bump = 1.; return a;
}
Mat wet(vec3 p, float k) {
  vec3 c = mix(vec3(.010, .022, .018), vec3(.034, .066, .050), smoothstep(.3, .7, fbm3(p * 2.4)));
  c = mix(c, vec3(.10, .17, .12), .6 * smoothstep(.022, .0, abs(fbm(p * 1.9 + 3.) - .5)));
  return Mat(c * k, .10, 0., 1., vec3(0), .05, 0., vec3(1));
}
Mat material(int m, vec3 p, vec3 n) {
  if (m < 5 || m == 7) {
    Mat a = mossy(p, n, .55); a.alb *= vec3(.62, .90, 1.15);
    if (m == 2) a = Mat(vec3(.006, .020, .016), .02, 0., 1., vec3(0), 0., 0., vec3(1));
    if (m == 3) { a = plain(vec3(.055, .17, .035), .6); a.emi = vec3(.010, .034, .006); }
    if (m == 4) a = wet(p * 2., 1.6);
    if (m == 7) { a.alb = mix(vec3(.030, .036, .024), a.alb, smoothstep(.45, .65, noise(p * vec3(4., 1.3, 4.)) - .25 * n.x)); a.bump = .8; }
    return haze(a, p);
  }
  if (m == 8 || m == 9) { Mat a = plain(m == 8 ? vec3(.62, .58, .42) : mix(vec3(.66, .30, .10), vec3(.80, .56, .26), smoothstep(.02, .16, p.y)), .5); a.emi = m == 9 ? vec3(.05, .025, .006) : vec3(.02, .018, .01); return a; }
  if (m == 5) {
    float x = abs(gLeaf.y), rib = max(smoothstep(.013, .004, x), .5 * smoothstep(.10, .02, abs(fract(gLeaf.x * 9. - x * 5.) - .5)));
    Mat a = plain(mix(vec3(.012, .070, .030), vec3(.075, .20, .075), rib), .35); a.emi = mix(vec3(.004, .030, .010), vec3(.02, .07, .02), rib); a.spec = .10; return a;
  }
  if (m == 6) return glow(vec3(2.5, 2.3, 1.3));
  if (m == 105) return plain(vec3(.72, .76, .48), .8);   // pale lines, or they would vanish on black stone
  if (m == 101 || m == 102) return FACE_MAT(m, p);
  if (m == 106) return mossy(p, n, 1.);
  if (m == 110) return Mat(vec3(.60, .27, .010), .3, 0., .6, vec3(0), 0., 0., vec3(1));
  if (m == 111) return Mat(vec3(.008), .04, 0., 1., vec3(0), 0., 0., vec3(1));
  if (m == 108) return Mat(vec3(.5), .0, 0., 1., vec3(.075, .020, .150), 0., 1., vec3(.10, -1.3, .74));
  if (m == 109) return Mat(vec3(.5), .0, 0., 1., vec3(.012, .090, .045), 0., 1., vec3(-1.3, .78, .0));
  Mat a = wet(p, 1.);
  // paler stone around the eyes keeps them clear, and a dusky blush
  vec2 e = vec2(abs(p.x - HEAD.x) - EYE_GAP, (p.y - HEAD.y - EYE_Y) / 1.15);
#ifndef PLAIN
  if (p.z > .3) a.alb = mix(a.alb, vec3(.085, .150, .110), .85 * smoothstep(2.1, 1.1, length(e) / EYE));
#endif
  a.alb = mix(a.alb, vec3(.42, .13, .22), .6 * CHEEKS(p));
  return a;
}
