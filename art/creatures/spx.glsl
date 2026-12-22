// Strata: three broad slabs of canyon rock, asleep since long before the canyon, with a tuft of desert flowers for a nightcap.
#define SUN_DIR vec3(-.86, .40, .44)
#define SUN_COL vec3(2.25, 1.02, .64)
#define SUN_SIZE .10
#define FOG .016
#define FOG_COL (gHits++, vec3(.17, .19, .25))
#define APERTURE .06
#define FAR 40.
#define BOUND vec4(0., 1.15, 0., 1.75)
#define HEAD vec3(-.02, 1.04, .05)
#define HEAD_R vec3(1.03, .56, .80)
#define HEAD_TILT -.09
#define HEAD_SEED 4.
#define EYE .122
#define EYE_GAP .310
#define EYE_Y .0
#define IRIS vec3(.1, .5, .5)

int gHits = 0;                        // surfaces this light path has met, counted by the fog colour above
vec2 gBed = vec2(0);                  // which layer of rock the last hit was in, and how far up through it
vec3 gQ = vec3(0);                    // where on its flower the last hit was

// Rock laid down in beds: x which bed, y how far up through it. `n` beds to a unit; they swell and pinch as real ones do.
vec2 bed(vec3 p, float n) {
  float t = (p.y + .16 * (noise(p * vec3(1.2, .4, 1.2)) - .5)) * n; t += .40 * sin(t * 1.7 + 1.);
  return vec2(floor(t), fract(t));
}
float ledge(vec2 b) { return .55 * hash11(b.x * 1.31 + .5) + .45 * smoothstep(.0, .22, b.y) * smoothstep(1., .78, b.y); }   // hard beds stick out
vec3 rock(vec2 b, vec3 p, float gem) {       // gem 1: now and then a bed is turquoise
  float k = hash11(b.x * 1.37 + 4.2) * mix(.93, 1., gem);
  vec3 c = k < .20 ? vec3(.66, .24, .20) : k < .40 ? vec3(.76, .43, .13) : k < .62 ? vec3(.86, .70, .50) : k < .82 ? vec3(.80, .46, .36) : k < .94 ? vec3(.40, .12, .10) : vec3(.10, .40, .38);
  c *= .84 + .32 * noise(vec3(p.x * 2., p.y * 85., p.z * 2.));                   // fine lines inside each bed
  return c * mix(.50, 1., smoothstep(.0, .13, b.y) * smoothstep(1., .87, b.y));
}

vec3 sky(vec3 rd) {
  float h = rd.y, a = atan(rd.x, -rd.z);
  vec3 c = mix(vec3(.030, .300, .315), vec3(.004, .062, .100), smoothstep(.04, .25, h));
  c = mix(c, vec3(.82, .46, .36), .90 * exp(-max(h, 0.) * 19.));
  c = mix(c, vec3(1.35, .66, .33), .92 * exp(-max(h, 0.) * 24.) * exp(-a * a * 7.));
  float d = fbm(vec3(a * 3., h * 26., 7.));
  c = mix(c, vec3(.85, .40, .34), .5 * smoothstep(.50, .68, d) * smoothstep(.02, .06, h) * exp(-max(h, 0.) * 13.));
  float mesa = .010 + .026 * smoothstep(.02, -.02, abs(a + .10) - .055) + .016 * smoothstep(.02, -.01, abs(a - .13) - .04) + .004 * sin(a * 40.);
  c = mix(c, vec3(.17, .10, .17), smoothstep(.004, -.004, h - mesa));
  if (rd.z > 0.) c = mix(c, vec3(.25, .41, .50), .6 * smoothstep(.3, 1., dot(rd, normalize(vec3(-.2, .5, 1.)))));
  return c;
}

// ---- place
float cactus(vec3 p, vec3 at, float r, float tall) {
  p -= at; float f = atan(p.z, p.x); p.y /= tall;
  return (length(p) - r * (1. + .07 * cos(f * 13.))) * .7;
}
Hit ground(vec3 p) {
  float r = length(p.xz), x = abs(p.x), side = sign(p.x);
  float drift = .30 * exp(-dot(p.xz - vec2(-1.16, .30), (p.xz - vec2(-1.16, .30)) * vec2(2.4, 2.6)));      // sand has blown up against it
  float g = -.09 + drift + .10 * (noise(vec3(p.xz * .8, 1.)) - .5) * smoothstep(.8, 2.5, r);
  float wave = .5 + .5 * sin(dot(p.xz, vec2(3.6, -12.)) + 6. * noise(vec3(p.xz * .7, 3.)) + 1.2 * noise(vec3(p.xz * 3., 4.)));
  g += .030 * wave * wave * smoothstep(.25, .60, noise(vec3(p.xz * .8, 9.)) + .18) * smoothstep(-2.5, -.5, p.z);
  Hit h = Hit((p.y - g) * .75, 1);
  if (p.z < .9) {
    vec2 b = bed(vec3(p.x * .4, p.y, p.z * .4) + vec3(0, side * 1.7, 0), 3.1);
    float w = 1.62 + .30 * max(p.y, 0.) + .85 * (noise(vec3(p.z * .62, side * 3., 1.)) - .25) + .22 * noise(vec3(p.z * 2.3, side * 5., p.y * .4)) - .34 * (ledge(b) - .5);
    float top = 2.5 + 1.5 * noise(vec3(p.z * .45, side * 2., 2.)) + .5 * (x - 1.6);
    float d = max(max(w - x, p.y - top), max(p.z - .3, -p.z - 15.)) * .5;
    if (d < h.d) gBed = b;
    h = U(h, d, 2);
  }
  if (p.z > -3.) {
    float c = min(min(cactus(p, vec3(1.42, .06, .55), .20, 1.05), cactus(p, vec3(1.70, .0, .20), .15, 1.2)), min(cactus(p, vec3(-1.29, -.01, 1.08), .13, 1.1), cactus(p, vec3(1.12, -.04, .92), .10, 1.)));
    h = U(h, c, 3);
    h = U(h, min(sdSphere(p - vec3(1.42, .285, .57), .045), min(sdSphere(p - vec3(1.70, .19, .22), .036), sdSphere(p - vec3(-1.29, .145, 1.10), .032))), 4);
  }
  return h;
}

// ---- creature
float slab(vec3 q, vec3 r, float seed) { return smax(sdStone(q, r, seed), abs(q.y) - r.y * .80, r.y * .45); }
Hit layered(Hit h, vec3 q, float d, float n, float shift) {       // cuts beds into a stone
  if (d > .12) return U(h, d - .03, 106);
  vec2 b = bed(q + vec3(0, shift, 0), n); d = (d - .055 * (ledge(b) - .5)) * .72;
  if (d < h.d) gBed = b;
  return U(h, d, 106);
}
Hit tuft(vec3 p) {                    // a round cushion of small flowers
  float r = length(p); vec3 u = p / max(r, .001), best = vec3(0, 1, 0); float top = -1., id = 0.;
  if (r > .75) return Hit(r - .5, 107);
  for (int i = min(uFrame, 0); i < 26; i++) {
    float z = 1. - float(i) * .049, a = float(i) * 2.39996; vec3 d = vec3(sqrt(max(1. - z * z, 0.)) * vec2(cos(a), sin(a)), z).xzy; float k = dot(d, u);
    if (k > top) { top = k; best = d; id = float(i); }
  }
  float R = .082 + .034 * hash11(id + 2.), at = .275 + .07 * hash11(id + 7.);
  vec3 x = normalize(cross(best, vec3(.2, .1, 1.))), y = cross(x, best), q = vec3(dot(p, x), dot(p, y), dot(p, best) - at);
  float l = length(q.xy), f = atan(q.y, q.x), petal = R * (.50 + .50 * sqrt(abs(cos(f * 2.5 + id))));
  float d = max(abs(q.z - 1.9 * l * l) - .007, l - petal) * .55;
  Hit h = Hit((r - .25 - .02 * noise(p * 40.)) * .8, 108);
  if (d < h.d) gQ = vec3(l / R, id, f); h = U(h, d, 107);
  return U(h, (length(q - vec3(0, 0, .012)) - .024) * .8, 109);
}
Hit creature(vec3 p) {
  Hit h = HEAD_AT(p, 1);
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT);
  // fast asleep: the lids come all the way down and meet in a soft curve
  vec3 e = vec3(abs(q.x) - EYE_GAP, q.y - EYE_Y, q.z - skin(vec2(EYE_GAP, EYE_Y), HEAD_R) + EYE * .30);
  float lid = sdEllipsoid(e, EYE * vec3(1.16, 1.36, .97));
  h = Hit(smin(h.d, lid, .035), h.m == 105 ? 105 : 100);
  h.d = smax(h.d, abs(q.y) - .47, .18);
  carve(h, h.d, max(abs(length(e.xy - vec2(0, EYE * .80)) - EYE * 1.25) - EYE * .095, e.y - EYE * .02), q.z, EYE);
  // one thick pale bed carries the face, thin ones run above and below it
  float up = q.y + .055; vec3 v = vec3(q.x, sign(up) * max(abs(up) - .245, 0.), q.z);
  if (h.m == 100 && h.d < .12) { vec2 b = abs(up) < .245 ? vec2(0, .5) : bed(v + vec3(0, 8.06, 0), 17.); gBed = b; h.d = (h.d - .055 * (ledge(b) - .5) * smoothstep(.245, .262, abs(up))) * .72; }
  vec3 a = p - vec3(0, .235, .0); a.xy *= rot(.02); h = layered(h, a, slab(a, vec3(1.24, .43, .92), 2.), 15., 21.55);
  a = p - vec3(.05, 1.67, .02); a.xy *= rot(-.13); h = layered(h, a, slab(a, vec3(.74, .24, .60), 6.), 17., 7.97);
  // both hands under one cheek
  a = p - vec3(-.66, .66, .70); a.xy *= rot(-.55); h = layered(h, a, sdStone(a, vec3(.17, .115, .14), 5.), 8., .62);
  a = p - vec3(-.42, .61, .82); a.xy *= rot(-.25); h = layered(h, a, sdStone(a, vec3(.17, .115, .14), 6.), 8., .62);
  // it has slept so long that a cactus moved in
  h = U(h, cactus(p, vec3(.86, .60, .34), .115, 1.0), 110); h = U(h, sdSphere(p - vec3(.86, .725, .35), .030), 111);
  h = U(h, cactus(p, vec3(1.02, .575, .42), .062, 1.0), 110);
  return U(h, tuft(p - vec3(.10, 1.95, .04)));
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    Mat a = plain(mix(vec3(.46, .25, .22), vec3(.66, .42, .33), fbm3(vec3(p.xz * 1.3, 2.))), .95); a.spec = .04; a.bump = .10;
    a.alb *= (.90 + .20 * noise(p * 70.)) * mix(.92, .46, smoothstep(.6, 3.4, p.z)); return a;
  }
  if (m == 2) { Mat a = plain(rock(gBed, p * .5, 0.) * .85, .9); a.spec = .05; a.bump = .9; return a; }
  if (m == 3 || m == 110) { Mat a = plain(mix(vec3(.045, .15, .115), vec3(.13, .30, .20), noise(p * 14.)), .7); a.alb = mix(a.alb, vec3(.72, .62, .42), .55 * step(.78, noise(p * 55.))); return a; }
  if (m == 4 || m == 111) return plain(vec3(.95, .30, .42), .7);
  if (m == 107) {
    float k = hash11(gQ.y * 1.7 + 3.);
    vec3 c = k < .34 ? vec3(.93, .24, .40) : k < .60 ? vec3(.98, .80, .55) : k < .82 ? vec3(.97, .52, .16) : vec3(.96, .62, .66);
    Mat a = plain(mix(c * vec3(.75, .45, .55), c, smoothstep(.15, .75, gQ.x)), .7); a.emi = a.alb * .06; return a;
  }
  if (m == 108) return plain(vec3(.12, .24, .14), .9);
  if (m == 109) { Mat a = plain(vec3(.95, .66, .12), .7); a.emi = a.alb * .1; return a; }
  if (m == 101 || m == 102 || m == 105) return FACE_MAT(m, p);
  Mat a = plain(gBed == vec2(0, .5) ? vec3(.88, .67, .50) * (.90 + .20 * noise(vec3(p.x * 2., p.y * 60., p.z * 2.))) : rock(gBed, p, 1.), .8);
  a.spec = .16; a.bump = gBed == vec2(0, .5) ? .22 : .40; a.alb *= .92 + .16 * noise(p * 60.);
  if (m == 100) a.alb = mix(a.alb, vec3(.93, .36, .32), .60 * CHEEKS(p));
  return a;
}
