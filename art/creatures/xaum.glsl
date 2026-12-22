// Aurel: three old gold nuggets asleep in a cave, crowned with quartz, under the one shaft of light that finds them.
#define SUN_DIR LEAN
#define SUN_COL (vec3(7.5, 5.0, 2.5) * shaftAt(p))
#define SUN_SIZE .05
#define FOG .02
#define FOG_COL air(ro, rd, t)
#define FAR 30.
#define BOUND vec4(0., 1.2, 0., 1.85)
#ifdef PEBBLE
#define HEAD_R vec3(.79, .56, .68)
#else
#define HEAD_R vec3(.80, .53, .68)
#endif
#define HEAD vec3(.02, 1.17, .04)
#define HEAD_TILT .09
#define HEAD_SEED 3.
#define EYE .124
#define EYE_GAP .285
#define EYE_Y -.03
#define IRIS vec3(1.0, .30, 1.45)

int gHits = 0;                        // surfaces this light path has met, counted by the air
const vec3 LEAN = vec3(.2120, .9669, -.1413);        // the way the shaft of light leans

// ---- light
float shaftAt(vec3 p) { vec3 d = p - vec3(-.12, 0., -.35); d -= LEAN * dot(d, LEAN); return smoothstep(1.15, .55, length(d)); }
float erf1(float x) { return tanh(1.19 * x); }
// Dusty air: a little plum haze everywhere, and the glow of the shaft (behind the creature) summed up along the ray.
vec3 air(vec3 ro, vec3 rd, float t) {
  gHits++;
  vec3 n = cross(rd, LEAN), o = ro - vec3(-.22, 0., -1.9); float s = max(length(n), .25), at = -dot(cross(o, LEAN), n) / (s * s), off = dot(o, n) / s;
  float beam = smoothstep(.95, .30, abs(off)) * (.55 + .9 * noise(vec3(off * 5.5, 2., 1.))) + .30 * smoothstep(.16, .02, abs(off - 1.22)) + .20 * smoothstep(.12, .0, abs(off + 1.16));
  float sum = beam * .6 / s * (erf1(1.5 * s * (t - at)) - erf1(-1.5 * s * at));
  return vec3(.036, .013, .058) + vec3(1., .53, .17) * sum * .27 / (1. - exp(-.02 * t));
}
float box(vec3 rd, vec3 at, vec2 size, float soft) {   // a soft light panel, somewhere behind the camera
  at = normalize(at); vec3 x = normalize(cross(at, vec3(0, 1, 0))), y = cross(x, at); float z = dot(rd, at);
  vec2 q = abs(vec2(dot(rd, x), dot(rd, y)) / max(z, .01)) - size;
  return z < .05 ? 0. : smoothstep(soft, -soft, max(q.x, q.y));
}
// Nobody sees this sky directly. It is what the gold has to mirror: warm panel left, thin cool one right, the opening above.
vec3 sky(vec3 rd) {
  vec3 c = mix(vec3(.030, .012, .040), vec3(.085, .040, .090), smoothstep(-.4, .8, rd.y));
  c += vec3(1.15, .90, .66) * pow(max(dot(rd, normalize(vec3(-.18, .12, 1.))), 0.), 5.);
  c += vec3(3.4, 2.75, 1.95) * box(rd, vec3(-.80, .55, .55), vec2(.42, .60), .22);
  c += vec3(1.5, 1.0, 1.7) * box(rd, vec3(1., .22, .40), vec2(.12, .80), .08);
  c += vec3(7., 4.9, 2.6) * smoothstep(.88, .985, dot(rd, LEAN));
  return c;
}

// ---- place
float spike(vec3 p, vec4 a, float r) { return sdCone(p, a.xyz, a.xyz + vec3(.05, a.w, .03), r, .012); }
Hit ground(vec3 p) {
  float n = fbm3(vec3(p.xz * 1.35, 2.));
  float g = max(-.24 + .12 * n, -.50 + .85 * smoothstep(-1.3, -4., p.z) + .35 * (n - .5));
  float d = (p.y - g) * .62;
  const vec4 S[5] = vec4[5](vec4(-1.42, -.15, .42, .36), vec4(1.38, -.17, .30, .44), vec4(-1.02, -.17, 1.02, .19), vec4(.98, -.17, 1.0, .24), vec4(1.70, -.16, .85, .20));
  if (p.y < .4) for (int i = min(uFrame, 0); i < 5; i++) d = min(d, sdStone(p - S[i].xyz, S[i].w * vec3(1., .58, .85), float(i) * 1.7) - .05 * (noise(p * 7.) - .5));
  Hit h = Hit(d, 1);
  float ring = length(p.xz - vec2(.62, 2.0));
  h = U(h, p.y + .14 + .0022 * sin(ring * 26.) * exp(-ring * 1.3) + .003 * noise(vec3(p.xz * 2.2, 1.)), 2);
  // cave wall, open towards us
  vec3 q = vec3(p.x, p.y * .38, p.z);
  float w = 5.0 - length(vec2(p.x * 1.18, p.z - .9)) - 1.9 * (fbm3(q * .62 + 3.) - .30) - .22 * abs(noise(q * vec3(3.2, 2., 3.2)) - .5);
  d = max(w, p.z - 2.4) * .62;
  const vec4 A[9] = vec4[9](vec4(-1.72, 4.7, -1.7, -2.15), vec4(-1.28, 4.7, -2.5, -1.55), vec4(-2.12, 4.7, -2.2, -2.9), vec4(1.98, 4.7, -1.6, -2.45), vec4(1.52, 4.7, -2.7, -1.35), vec4(2.35, 4.7, -2.3, -3.1),
                            vec4(-2.02, -.4, -1.6, 1.42), vec4(1.95, -.4, -1.7, 1.12), vec4(-1.55, -.4, -2.3, .82));
  if (p.z < -.4) {
    float rough = .12 * (noise(p * vec3(3.4, 1.6, 3.4)) - .5), e = 9.;
    for (int i = min(uFrame, 0); i < 9; i++) e = min(e, spike(p, A[i], .35));
    d = smin(d, (e - rough) * .7, .22);
  } else d = min(d, p.z + .9);
  h = U(h, d, 3);
  // gold dust, thickest inside the light. Only rays straight from the camera look for it
  if (gHits == 0) {
    const float s = .55; vec3 i = floor(p / s), k = hash33(i + 5.), c = (i + .25 + .5 * k) * s, f = abs(p / s - i - .5);
    vec2 v = vec2(abs(c.x), c.y - 1.25) * 7.4 / (7.4 - c.z);            // where the camera sees it, measured on the creature's plane
    bool free = c.z < -1.1 || v.x > (v.y > 1.4 ? 0. : v.y > .55 ? .70 : v.y > -.1 ? 1. : 1.5);      // never over the creature: that would cut a hole in its layer
    h.d = min(h.d, (.5 - max(f.x, max(f.y, f.z))) * s + .12);           // longer steps jump over the speck next door
    if (free && fract(k.x * 9.1) < .75 * shaftAt(c) + .06 && c.y > .1 && c.z > -3.) h = U(h, (length(p - c) - .0035 - .009 * k.y * k.y) * .8, 4);
  }
  return h;
}

// ---- creature
vec2 gUp = vec2(0);                   // last quartz hit: how far up its crystal (0 root, 1 tip), and how close to an edge
float lumps(vec3 p) { return .64 * noise(p * 2.6 + 2.) + .26 * noise(p * 5.6 + 9.) + .10 * noise(p * 12. + 4.); }
float calm(vec3 p) {                  // 0 over the face, 1 everywhere else
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT);
  return q.z < 0. ? 1. : smoothstep(.72, 1.30, length((q.xy - vec2(0, EYE_Y - .03)) / vec2(EYE_GAP + EYE * 1.9, EYE * 2.3)));
}
vec3 quartz(vec3 p, vec3 at, vec3 dir, float r, float len) {
  p -= at; vec3 y = normalize(dir), x = normalize(cross(y, vec3(.1, .2, 1))), z = cross(x, y);
  vec3 q = vec3(dot(p, x), dot(p, y), dot(p, z)); q.xz = abs(q.xz * rot(len * 9.));
  float hex = max(q.x * .866 + q.z * .5, q.z) + q.y * .05;
  float side = hex - r, tip = hex * .84 + (q.y - len) * .54;
  return vec3(max(max(side, tip), -q.y - .1), q.y / len, min(min(abs(q.x * .866 - q.z * .5), q.z), abs(side - tip)));
}
Hit creature(vec3 p) {
  Hit h = HEAD_AT(p, 1);
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT);
  // slightly fuller lids: the kit's upper glint pokes through its own
  vec3 e = vec3(abs(q.x) - EYE_GAP, q.y - EYE_Y, q.z - skin(vec2(EYE_GAP, EYE_Y), HEAD_R) + EYE * .30);
  h = U(h, smax(sdEllipsoid(e, EYE * vec3(1.15, 1.34, .97)), EYE * .16 - e.y, EYE * .12), 100);
  q = p - vec3(.0, .18, -.02); q.xy *= rot(-.02); h = U(h, sdStone(q, vec3(1.13, .34, .90), 5.), 100);
  q = p - vec3(-.03, .60, .02); q.xy *= rot(-.06); h = U(h, sdStone(q, vec3(.86, .25, .72), 9.), 100);
  q = p - vec3(-1.14, .72, .52); q.xy *= rot(.5); h = U(h, sdStone(q, vec3(.20, .14, .17), 5.), 100);
  q = p - vec3(1.20, .86, .50); q.xy *= rot(-.4); h = U(h, sdStone(q, vec3(.20, .14, .17), 6.), 100);
  if (h.m == 100 && h.d < .2) h.d = (h.d - .13 * (lumps(p) - .5) * calm(p)) * .82;
  const vec3 A[12] = vec3[12](vec3(-.03, 1.60, 0), vec3(-.19, 1.58, .05), vec3(.15, 1.56, .04), vec3(-.35, 1.48, .0), vec3(.32, 1.44, .02), vec3(-.10, 1.57, .19), vec3(.09, 1.55, .20),
                              vec3(.80, .52, .22), vec3(.74, .58, .36), vec3(.84, .40, .34), vec3(-.88, .20, .46), vec3(-.80, .26, .56));
  const vec3 D[12] = vec3[12](vec3(-.05, 1, -.03), vec3(-.30, 1, .05), vec3(.27, 1, .0), vec3(-.62, 1, .05), vec3(.62, 1, .0), vec3(-.16, 1, .30), vec3(.20, 1, .34),
                              vec3(1, .62, .12), vec3(.72, 1, .35), vec3(1, .16, .38), vec3(-.8, .62, .5), vec3(-.45, .9, .6));
  const vec2 R[12] = vec2[12](vec2(.115, .92), vec2(.092, .68), vec2(.088, .60), vec2(.072, .44), vec2(.070, .40), vec2(.062, .34), vec2(.056, .28),
                              vec2(.085, .50), vec2(.070, .36), vec2(.055, .30), vec2(.070, .30), vec2(.050, .22));
  // the crown when high up, the side clusters lower down
  bool high = p.y > 1.25; vec3 d = vec3(high ? length(p - vec3(-.02, 1.95, .05)) - .62 : min(length(p - vec3(.92, .62, .34)) - .52, length(p - vec3(-.92, .28, .56)) - .30), 0, 1);
  if (d.x > .25) return Hit(min(h.d, d.x), h.m);
  d.x = 9.;
  for (int i = min(uFrame, 0) + (high ? 0 : 7); i < (high ? 7 : 12); i++) { e = quartz(p, A[i], D[i], R[i].x, R[i].y); if (e.x < d.x) d = e; }
  gUp = d.yz; return U(h, d.x, 103);
}

Mat gold(vec3 p, float face) {
  float l = lumps(p), low = smoothstep(.55, .36, l);
  Mat a = Mat(mix(vec3(1.00, .64, .21), vec3(.80, .36, .10), low), mix(.17, .44, low) + .12 * (fbm3(p * 8.) - .5), 1., 1., vec3(0), .06, 0., vec3(1));
  a.rough = mix(.40, a.rough, face); a.bump = mix(.03, .05 + .22 * low, face);
  a.alb = mix(a.alb, vec3(1., .63, .22), 1. - face);
  return a;
}
Mat material(int m, vec3 p, vec3 n) {
  if (m == 1 || m == 3) {
    Mat a = stoneMat(vec3(.020, .012, .030), vec3(.052, .031, .066), p * .9, .1); a.spec = m == 1 ? .6 : .4; a.rough = .5; a.bump = m == 1 ? .06 : .8;
    if (m == 1) return a;
    // ore: thin seams of gold, with flecks scattered beside them
    float v = abs(fbm3(p * vec3(.8, .45, .8) + 6.3) - .5), fleck = smoothstep(.50, .66, noise(p * vec3(11., 7., 11.)));
    float k = max(smoothstep(.012, .004, v) * (.35 + .65 * fleck), .7 * fleck * smoothstep(.030, .0, v)) * smoothstep(2.9, 2.0, p.y) * smoothstep(1.25, 1.7, abs(p.x));
    // light the dust throws sideways onto the walls
    vec3 s = vec3(-.22 + .22 * p.y, p.y, -1.9 - .14 * p.y) - p; float r = length(s);
    vec3 warm = vec3(3.6, 1.9, .95) * exp(-.55 * r) * (.25 + .75 * max(dot(n, s / r), 0.));
    a.emi = a.alb * warm;
    if (rand1() < k) { a = gold(p * 2., 1.); a.rough = .4; a.emi = a.alb * warm * .55; }
    return a;
  }
  if (m == 2) return Mat(vec3(.006, .003, .008), .0, 0., mix(1.25, .28, smoothstep(.8, 3.2, p.z)), vec3(0), 0., 0., vec3(1));   // still black water: only its shine
  if (m == 4) return glow(gHits < 2 ? vec3(3.2, 1.9, .55) * (.4 + 1.2 * hash13(floor(p / .55))) : vec3(0));
  if (m == 101 || m == 102 || m == 105) return FACE_MAT(m, p);
  if (m == 103) {
    // milky quartz: cloudy at the root, clearer and full of light towards the tip
    float veil = smoothstep(.35, .7, fbm3(p * vec3(7., 3., 7.))), up = clamp(gUp.x, 0., 1.);
    float edge = smoothstep(.010, .002, gUp.y);
    if (rand1() < .24 + .22 * up * (1. - veil)) return Mat(vec3(1), .02, 0., 1., vec3(0), 0., 1., vec3(.97, .95, .97));
    Mat a = Mat(vec3(.95, .91, .93), .06, 0., 1., mix(vec3(.05, .025, .06), vec3(.85, .74, .62), up * up * up) * (.5 + .8 * veil) + edge * vec3(.75, .66, .60), 0., 0., vec3(1));
    if (gHits < 2) a.emi += .26 * sky(reflect(normalize(p - vec3(0, 1.25, 7.4)), n));      // flat faces that flash
    return a;
  }
  Mat a = gold(p, calm(p));
  a.alb = mix(a.alb, vec3(1., .42, .30), .55 * CHEEKS(p));
#ifdef PEBBLE
  // the sprite's plain daylight has nothing to mirror, so the cave's lights are added by hand
  vec3 v = normalize(p - HEAD - vec3(0, 1.6, 14.)), e = vec3(0), g = vec3(lumps(p + vec3(.02, 0, 0)), lumps(p + vec3(0, .02, 0)), lumps(p + vec3(0, 0, .02))) - lumps(p);
  n = normalize(n - 5. * calm(p) * (g - n * dot(g, n)));                // the hammered lumps the sprite's plain stone lacks
  for (int i = min(uFrame, 0); i < 4; i++) { vec3 r = normalize(reflect(v, n) + a.rough * (rand4().xyz * 1.4 - .7)); e += sky(r) * .25; }
  a.emi = a.alb * e * .55; a.alb *= .55;
#endif
  return a;
}
