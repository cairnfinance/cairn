// Seven standing stones for the night circle. WHICH: 0 to 6. LIT: 1 the carving glows, 0 it is only cut into the stone.
// Render with --layers 1 --size 260x420. The ground is at the same height for all of them, and bumpy, so the lower edge of the picture is not a straight cut.
#ifndef WHICH
#define WHICH 0
#endif
#ifndef LIT
#define LIT 1
#endif
#define CAM_POS vec3(0., 3.05, 14.)
#define CAM_AT vec3(0., 1.60, 0.)
#define FOV 16.4
#define APERTURE 0.
#define BOUND vec4(0., 1.55, 0., 2.05)
#define SUN_DIR vec3(-.62, .66, .42)
#define SUN_COL vec3(1.18, 1.42, 1.98)
#define SUN_SIZE .10

// SIZE: half width at the foot, height, half depth. TOP: half width at the top, slope of the top, how round it is. LEAN: sideways lean and bend.
// MARK: where the carving sits (across, up) and how big it is.
#if WHICH == 0
#define SIZE vec3(.60, 2.95, .42)
#define TOP vec3(.47, .10, .50)
#define LEAN vec2(.05, .02)
#define MARK vec3(-.01, 1.84, .305)
#elif WHICH == 1
#define SIZE vec3(.80, 2.62, .36)
#define TOP vec3(.66, -.62, .30)
#define LEAN vec2(-.04, .0)
#define MARK vec3(.04, 1.46, .50)
#elif WHICH == 2
#define SIZE vec3(.88, 2.18, .50)
#define TOP vec3(.50, .08, .85)
#define LEAN vec2(.02, .0)
#define MARK vec3(-.02, 1.14, .46)
#elif WHICH == 3
#define SIZE vec3(.68, 3.12, .44)
#define TOP vec3(.30, .25, .55)
#define LEAN vec2(-.03, -.02)
#define MARK vec3(.02, 1.32, .46)
#elif WHICH == 4
#define SIZE vec3(.52, 2.78, .40)
#define TOP vec3(.62, .42, .35)
#define LEAN vec2(.03, .0)
#define MARK vec3(.02, 1.50, .46)
#elif WHICH == 5
#define SIZE vec3(.74, 2.42, .40)
#define TOP vec3(.44, .55, .45)
#define LEAN vec2(-.10, -.03)
#define MARK vec3(-.02, 1.26, .47)
#else
#define SIZE vec3(.62, 2.86, .43)
#define TOP vec3(.42, -.30, .60)
#define LEAN vec2(-.16, .075)
#define MARK vec3(.0, 1.55, .42)
#endif

vec3 sky(vec3 rd) { return mix(vec3(.030, .045, .090), vec3(.055, .080, .165), smoothstep(-.2, .8, rd.y)) + vec3(.08, .11, .20) * pow(max(dot(rd, normalize(SUN_DIR)), 0.), 3.); }
Hit ground(vec3 p) { return Hit((p.y + .09 * noise(vec3(p.x * 7., 0., p.z * 7.) + float(WHICH))) * .8, 1); }

// ---------------------------------------------------------------- carvings, drawn about one unit around the middle
float arc(vec2 p, float r, float open) { vec2 e = vec2(sin(open), cos(open)); p.x = abs(p.x); return e.y * p.x > e.x * p.y ? length(p - e * r) : abs(length(p) - r); }
float coil(vec2 p, float gap, float turns) { float r = length(p), a = atan(p.y, p.x) / (2. * PI); return abs(r - gap * (clamp(round(r / gap - a), 0., turns) + a)); }
float mark(vec2 p) {
  const float w = .085;
#if WHICH == 0       // three rings, each broken in a different place, around a dot
  vec2 q = p * rot(2.2), k = p * rot(-1.1);
  return min(min(arc(p * rot(.5), 1.08, 2.80), arc(q, .72, 2.62)), arc(k, .38, 2.35)) - w * .9;
#elif WHICH == 1     // a spiral
  return min(coil(p, .40, 2.) - w, length(p) - .13);
#elif WHICH == 2     // soft diamonds, one inside the other, around a dot
  vec2 q = abs(p); float k = (q.x * .95 + q.y * .78 + .16 * length(p) - .10) * .86;
  return min(min(abs(k - .98), abs(k - .54)) - w, length(p) - .17);
#elif WHICH == 3     // a fern, its leaves shorter towards the tip
  float d = segment(p, vec2(0, 1.55), vec2(0, -1.55)), i = clamp(round((p.y + .72 - abs(p.x) * .62) / .56), -1., 3.); vec2 q = vec2(abs(p.x), p.y + .72 - i * .56);
  float l = .80 - .15 * i; return min(d, segment(q - vec2(0, .16 * q.x * (l - q.x)), vec2(0), vec2(l, .62 * l))) - w * .9;
#elif WHICH == 4     // a winding stream with a stone resting in every bend
  float s = sin(p.y * 2.9), k = sqrt(1. + pow(.42 * 2.9 * cos(p.y * 2.9), 2.)), e = max(abs(p.y) - 1.62, 0.), i = clamp(round((p.y * 2.9 / PI) - .5), -2., 1.);
  float d = length(vec2(abs(p.x - .42 * s) / k, e)) - w, side = mod(i, 2.) < .5 ? 1. : -1.; return min(d, length(p - vec2(-side * .16, (i + .5) * PI / 2.9)) - .15);
#elif WHICH == 5     // one ring, and small hollows scattered like seeds
  float d = min(abs(length(p - vec2(-.12, .62)) - .50) - w, length(p - vec2(-.12, .62)) - .17);
  const vec3 o[8] = vec3[8](vec3(.60, .10, .13), vec3(.12, -.20, .16), vec3(-.48, -.16, .11), vec3(.62, -.52, .17), vec3(-.18, -.68, .14), vec3(.26, -.98, .12), vec3(-.60, -1.02, .16), vec3(.80, -1.18, .10));
  for (int i = 0; i < 8; i++) d = min(d, length(p - o[i].xy) - o[i].z); return d;
#else                // two bands around the stone with a row of dots between them
  float y = p.y - .06 * sin(p.x * 2.4 + .5), i = round(p.x / .47);
  return min(min(abs(y - .50), abs(y + .50)) - w * .9, min(length(vec2(p.x - i * .47, y)) - .145, abs(y - .92) - w * .45));
#endif
}

// ---------------------------------------------------------------- the stone
float menhir(vec3 p) {
  float h = clamp(p.y / SIZE.y, 0., 1.), s = float(WHICH) * 3.7 + 1.;
  p.x -= LEAN.x * p.y + LEAN.y * p.y * p.y;
  float w = mix(SIZE.x, TOP.x, h * h * (3. - 2. * h) * .6 + h * .4) + .05 * sin(p.y * 2.3 + s), z = SIZE.z * (1.05 - .30 * h);
  vec2 q = abs(p.xz + vec2(0., .05 * sin(p.y * 1.7 + s))) - vec2(w, z) + .26;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .26;
  d = smax(d, (p.y - SIZE.y + TOP.y * p.x + TOP.z * p.x * p.x) * .85, .34);
  for (int i = 0; i < 4; i++) {   // a few broad faces, as if split from the rock long ago
    vec3 r = hash33(vec3(i, s, 2.)); vec3 n = normalize(vec3(r.x < .5 ? -1. : 1., .5 * r.y - .1, 1.1 * r.z - .35));
    d = smax(d, dot(p - vec3(0, SIZE.y * (.25 + .5 * r.y), 0), n) - dot(vec3(w, 0., z), abs(n)) * (.90 + .07 * r.z), .09);
  }
  return d - .085 * (noise(p * 1.7 + s) - .5) - .035 * (noise(p * 5. + s) - .5) - .006 * noise(p * 15.);
}
float gUp, gOwn;   // for the last blade of grass measured: how far up it the point is, and a number of its own
float grass(vec3 p) {   // blades around the foot, so the stone can stand on any hill
  float d = sdBox(p - vec3(0, .15, SIZE.z * .55), vec3(SIZE.x * 1.24 + .1, .30, SIZE.z * .60 + .22), .0); if (d > .15) return d;
  d = .2; int near = int((p.x / SIZE.x + 1.24) / 2.48 * 120.);   // the blades stand in order from left to right, so only those close by are measured
  for (int i = max(near - 18, 0); i < min(near + 19, 120); i++) {
    vec3 r = hash33(vec3(i, 7., WHICH)), k = hash33(vec3(i, 3., WHICH + 9)) - .5;
    float x = mix(-1.24, 1.24, (float(i) + r.x) / 120.), tall = mix(.10, .46, r.y * r.y * r.y) * (1. - .3 * step(abs(x), .8)) + .09;
    vec3 q = p - vec3(x * SIZE.x, -.09, SIZE.z * 1.12 * (1. - pow(abs(x) / 1.25, 5.)) + .20 * r.z);
    float y = clamp(q.y / tall, 0., 1.); q.xz -= (vec2(x * .10, .10) + k.xy * .34) * y * y * (.4 + tall);
    float e = length(vec3(q.xz, q.y - y * tall)) - .021 * (1.04 - y); if (e < d) { d = e; gUp = y * tall; gOwn = k.z + .5; }
  }
  return d * .7;
}
// How far a point is from the carving, seen from the front. The carving follows the lean of the stone.
float cut(vec3 p) { float y = MARK.y; return mark((p.xy - vec2(MARK.x + LEAN.x * y + LEAN.y * y * y, y)) / MARK.z) * MARK.z; }
Hit creature(vec3 p) {
  float s = menhir(p) * .80; Hit h = Hit(s, 100);
  carve(h, s, cut(p), p.z, .36);
  if (p.y < .6) h = U(h, grass(p), 106);
  return h;
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) return plain(vec3(.05, .09, .09), .9);
  if (m == 106) { grass(p); return plain(mix(vec3(.050, .125, .125), mix(vec3(.105, .240, .200), vec3(.190, .310, .245), gOwn), smoothstep(.05, .30, gUp)), .8); }
  if (m == 105) return LIT == 1 ? glow(mix(vec3(.42, .82, 1.90), vec3(1.25, 1.62, 2.20), smoothstep(.0, .075, -cut(p) / MARK.z))) : plain(vec3(.13, .15, .21), .9);
  Mat a = stoneMat(vec3(.17, .19, .24), vec3(.31, .335, .39), p * 1.2 + float(WHICH), .5); a.bump = .38; a.spec = .3;
  a.alb *= 1. - .45 * smoothstep(.55, .0, p.y);
  lichen(a, p, n, vec3(.17, .27, .25), .13, 2.6);
  if (LIT == 1 && p.z > 0.) { float d = max(cut(p), 0.); a.emi = vec3(.16, .30, .62) * (exp(-d * 17.) + .22 * exp(-d * 4.5)); }   // the light soaks into the stone around the carving
  return a;
}
