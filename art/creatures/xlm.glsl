// Lumen: moonstone in front of a full moon, with a ring of pebbles and a small star it looks after.
#define SUN_DIR vec3(-.62, .62, .62)
#define SUN_COL vec3(1.75, 1.85, 2.3)
#define FOG .012
#define HEAD vec3(.02, 1.17, .02)
#define HEAD_R vec3(.78, .50, .66)
#define HEAD_TILT -.04
#define HEAD_SEED 2.
#define EYE .118
#define EYE_GAP .275
#define EYE_Y -.02
#define IRIS vec3(.25, .45, 1.)

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.);
  vec3 c = mix(vec3(.30, .25, .62), vec3(.018, .03, .17), smoothstep(-.02, .30, h));
  c = mix(c, vec3(.86, .46, .66), .42 * exp(-h * 16.));
  vec3 md = normalize(vec3(.012, .012, -1.)), mx = normalize(cross(md, vec3(0, 1, 0))), my = cross(mx, md);
  vec2 q = vec2(dot(rd, mx), dot(rd, my)); float r = length(q) / .112;
  if (dot(rd, md) > 0.) {
    float sea = fbm(vec3(q * 21., 3.)); vec3 moon = mix(vec3(.80, .74, .82), vec3(1.10, 1.02, .92), smoothstep(.36, .60, sea));
    c = mix(c, moon * 1.05, smoothstep(1.006, .994, r));
    c += vec3(.62, .55, .85) * (.42 * exp(-max(r - 1., 0.) * 3.4) + .10 * exp(-max(r - 1., 0.) * .9)) * step(1., r);
  }
  vec3 s = cells(rd * 46.);
  c += vec3(1., .95, .88) * smoothstep(.085, .0, s.x) * step(.45, s.z) * smoothstep(1.05, 1.5, r) * smoothstep(.04, .2, h) * 9. * s.z * s.z;
  return c;
}

Hit ground(vec3 p) {
  float r = length(p.xz);
  float hill = -.05 - .05 * r * r / (1. + .16 * r) + .20 * (fbm3(vec3(p.xz * .9, 1.)) - .45) * smoothstep(.7, 3., r);
  hill += .020 * noise(vec3(p.xz * 17., 2.)) + .012 * noise(vec3(p.xz * 43., 5.));
  Hit h = Hit((p.y - hill) * .7, 1);
  if (p.z < -6.) {
    float z = -p.z - 7., ridge = -1.75 + 1.25 * fbm3(vec3(p.x * .24, 4., floor(z / 8.) * 3.)) * (1. + z * .05);
    h = U(h, max((p.y - ridge) * .5, 0.) + .001 * z, 2);
  }
  vec3 q = p - vec3(-1.55, -.06, .55); h = U(h, sdStone(q, vec3(.26, .15, .2), 3.), 3);
  q = p - vec3(1.60, -.10, .15); h = U(h, sdStone(q, vec3(.34, .20, .28), 7.), 3);
  // star flowers in the moss
  vec2 g = floor(p.xz * 2.4); vec3 k = hash33(vec3(g, 4.)); vec2 c = (g + .2 + .6 * k.xy) / 2.4; float cr = length(c);
  if (k.z > .50 && cr > 1.05 && cr < 4.5 && c.y < 1.6) {
    float y = -.05 - .05 * cr * cr / (1. + .16 * cr) + .20 * (fbm3(vec3(c * .9, 1.)) - .45) * smoothstep(.7, 3., cr) + .10;
    h = U(h, (length(p - vec3(c.x, y, c.y)) - .010 - .011 * k.x) * .8, 4);
  }
  return h;
}

float star(vec3 p, float r) {
  p.xy *= rot(.16); p = abs(p);
  float d = pow(pow(p.x, .62) + pow(p.y, .62), 1. / .62) - r;
  return smax(d * .40, p.z - .06, .07);
}

Hit creature(vec3 p) {
  Hit h = Hit(sdStone(p - vec3(0, .34, 0), vec3(1., .42, .82), 1.), 100);
  h = U(h, HEAD_AT(p, 0));
  vec3 q = p - vec3(-.03, 1.79, .0); q.xy *= rot(.08);
  h = U(h, sdStone(q, vec3(.43, .22, .36), 4.), 100);
  vec3 a = p - vec3(-1.13, .86, .34); a.xy *= rot(.5); h = U(h, sdStone(a, vec3(.18, .12, .15), 5.), 100);
  a = p - vec3(1.14, .98, .32); a.xy *= rot(-.6); h = U(h, sdStone(a, vec3(.17, .12, .15), 6.), 100);
  h = U(h, star(p - vec3(.0, 2.33, .02), .30), 103);
  // ring of pebbles, tipped so its front dips below the chin
  vec3 r = p - vec3(0, .80, 0); r.xy *= rot(-.20); r.yz *= rot(-.24);
  float n = 30., id = floor(atan(r.z, r.x) / (2. * PI) * n + .5), th = id * 2. * PI / n;
  id = mod(id + n, n);
  vec3 c = vec3(cos(th), 0., sin(th)) * (1.46 + .05 * sin(id * 2.4)); c.y = .03 * sin(id * 1.7);
  h = U(h, (length(r - c) - .024 - .030 * hash11(id + 3.)) * .8, hash11(id + .5) > .70 ? 104 : 100);
  return h;
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    Mat a = stoneMat(vec3(.030, .060, .105), vec3(.045, .105, .125), p * .8, .15); a.spec = .05;
    a.alb = mix(a.alb, vec3(.07, .20, .19), smoothstep(.40, .72, fbm(p * 1.9))); a.bump = .8; return a;
  }
  if (m == 2) return plain(mix(vec3(.05, .06, .20), vec3(.13, .12, .32), smoothstep(-3., 0., p.y)), .9);
  if (m == 3) return stoneMat(vec3(.10, .12, .22), vec3(.17, .19, .32), p * 2., .5);
  if (m == 4) return glow(vec3(.75, 1.15, 2.1));
  if (m == 101 || m == 102 || m == 105) return FACE_MAT(m, p);
  if (m == 103) return glow(vec3(3.3, 2.5, 1.05));
  if (m == 104) return glow(vec3(2.6, 2.0, .95));
  Mat a = stoneMat(vec3(.44, .52, .80), vec3(.74, .77, .92), p * 1.25, .45);
  a.alb = mix(a.alb, vec3(.24, .38, .88), .75 * smoothstep(.045, .0, abs(fbm(p * 2.2 + 5.) - .5)));
  a.spec = .6; a.rough = .5; a.bump = .35;
  a.alb = mix(a.alb, vec3(.95, .42, .55), .55 * CHEEKS(p));
  lichen(a, p, n, vec3(.92, .62, .18), .17, 3.3);
  return a;
}
