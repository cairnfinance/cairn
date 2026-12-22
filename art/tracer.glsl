// The light tracer. A creature file (art/creatures/<id>.glsl) comes before this one and supplies:
//   Hit creature(vec3 p)   Hit ground(vec3 p)   Mat material(int m, vec3 p, vec3 n)   vec3 sky(vec3 rd)
// and may override any of the settings below with #define. With PEBBLE set, only its head stone is drawn, as a sprite.
#ifdef PEBBLE
#undef CAM_POS
#undef CAM_AT
#undef FOV
#undef APERTURE
#undef FOG
#undef BOUND
#define STONE_R (HEAD_R * vec3(1.08, .92, 1.))
#define CAM_POS (HEAD + vec3(0., 1.6, 14.))
#define CAM_AT (HEAD)
#define FOV 5.3
#define APERTURE 0.
#define BOUND vec4(HEAD, 1.3)
#undef SUN_DIR
#undef SUN_COL
#define SUN_DIR vec3(-.55, .85, .55)
#define SUN_COL vec3(2.1, 2.0, 1.85)
// Sprites share one soft daylight, so stones from different scenes sit together in one deck.
vec3 studio(vec3 rd) { return mix(vec3(.62, .60, .58), vec3(.62, .74, .95), smoothstep(-.2, .7, rd.y)) * .95; }
#define SKY studio
#define SURFACE(m, p, n) (m == 1 ? plain(vec3(.55, .53, .50), .9) : material(m, p, n))
#else
#define SKY sky
#define SURFACE(m, p, n) material(m, p, n)
#endif
#ifndef CAM_POS
#define CAM_POS vec3(0., 1.25, 7.4)
#endif
#ifndef CAM_AT
#define CAM_AT vec3(0., .80, 0.)
#endif
#ifndef FOV
#define FOV 35.
#endif
#ifndef APERTURE
#define APERTURE .05
#endif
#ifndef FOCUS
#define FOCUS 6.7
#endif
#ifndef SUN_DIR
#define SUN_DIR vec3(-.55, .75, .5)
#endif
#ifndef SUN_COL
#define SUN_COL vec3(3.2, 2.9, 2.5)
#endif
#ifndef SUN_SIZE
#define SUN_SIZE .07
#endif
#ifndef BOUND
#define BOUND vec4(0., 1.2, 0., 1.9)
#endif
#ifndef FOG
#define FOG .0
#endif
#ifndef FAR
#define FAR 60.
#endif

#ifndef FOG_COL
#define FOG_COL SKY(normalize(vec3(-1., .05, -.4)))
#endif

bool gHide;

Hit map(vec3 p) {
#ifdef PEBBLE
  Hit h = Hit(p.y - HEAD.y + 1.6, 1);
#else
  Hit h = ground(p);
#endif
#if defined(PEBBLE) || !defined(PLAIN)
  if (!gHide) {
    float b = length(p - BOUND.xyz) - BOUND.w;
#ifdef PEBBLE
#ifdef PLAIN
    vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT);
    if (b > .4) h.d = min(h.d, b); else h = U(h, sdStone(q, STONE_R, HEAD_SEED), 100);
#else
    if (b > .4) h.d = min(h.d, b); else h = U(h, headStone(p, HEAD, STONE_R, HEAD_TILT, HEAD_SEED, EYE, EYE_GAP, EYE_Y, PEBBLE));
#endif
#else
    if (b > .4) h.d = min(h.d, b); else h = U(h, creature(p));
#endif
  }
#endif
  return h;
}
// Loops that start at ZERO stop the driver from pasting the whole scene into every call, which would take minutes to build.
#define ZERO min(uFrame, 0)
vec3 normalAt(vec3 p, float h) {
  vec3 n = vec3(0);
  for (int i = ZERO; i < 4; i++) { vec3 e = .5773 * (2. * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.); n += e * map(p + e * h).d; }
  return normalize(n);
}
// Returns the material number, or -1 for sky. Below zero distances are walked too, so it works inside glass.
int march(vec3 ro, vec3 rd, float far, int steps, bool inside, out float t) {
  t = .002;
  for (int i = 0; i < steps; i++) {
    Hit h = map(ro + rd * t);
    float d = inside ? -h.d : h.d;
    if (d < .00045 * (1. + t * .6)) return h.m;
    t += d;
    if (t > far) return -1;
  }
  return -1;
}

vec3 cosineDir(vec3 n) {
  vec4 r = rand4(); float a = 2. * PI * r.x, z = 1. - 2. * r.y, s = sqrt(max(0., 1. - z * z));
  return normalize(n * 1.0001 + vec3(s * cos(a), s * sin(a), z));
}
vec3 inBall() { vec4 r = rand4(); float a = 2. * PI * r.x, z = 1. - 2. * r.y, s = sqrt(max(0., 1. - z * z)); return pow(r.z, 1. / 3.) * vec3(s * cos(a), s * sin(a), z); }
vec3 bumped(vec3 p, vec3 n, float k) {
  const float e = .1; vec3 g = vec3(0); float c = 0.;
  for (int i = ZERO; i < 4; i++) {
    float v = fbm3(p * 24. + (i == 0 ? vec3(0) : e * vec3(i == 1, i == 2, i == 3)));
    if (i == 0) c = v; else g += (v - c) * 24. / e * vec3(i == 1, i == 2, i == 3);
  }
  return normalize(n - k * .035 * (g - n * dot(g, n)));
}

vec4 trace(vec3 ro, vec3 rd) {
  vec3 thr = vec3(1), L = vec3(0), waiting = vec3(0), nextO = ro, nextD = rd, sun = normalize(SUN_DIR);
  bool inside = false, shadow = false; int b = 0;
  // Each turn of this loop follows one ray: either the light path itself or a check towards the sun.
  for (int i = ZERO; i < 13; i++) {
    bool first = b == 0 && !shadow;
    gHide = first && uLayer == 2;
    float t; int m = march(ro, rd, shadow ? 14. : FAR, first ? 220 : shadow ? 72 : 110, inside, t);
    gHide = false;
    if (shadow) { if (m < 0) L += waiting; shadow = false; ro = nextO; rd = nextD; continue; }
    if (first && uLayer == 1 && m < 100) return vec4(0);             // creature parts use numbers from 100 up
    vec3 air = m < 0 ? SKY(rd) : FOG > 0. ? FOG_COL : vec3(0);
    if (m < 0) { L += thr * air; break; }
    if (b++ > 5) break;
    vec3 p = ro + rd * t, n = normalAt(p, .0012 * (1. + t * .25));
    if (inside) n = -n;
    Mat q = SURFACE(m, p, n);
    if (FOG > 0.) { float T = exp(-FOG * t); L += thr * (1. - T) * air; thr *= T; }
    if (inside) thr *= exp(-t * 2.4 * (1. - q.tint));
    L += thr * q.emi;
    if (q.glass > .5) {
      float eta = inside ? 1.33 : 1. / 1.33, c = min(1., dot(-rd, n)), F = .02 + .98 * pow(1. - c, 5.);
      vec3 r = refract(rd, n, eta);
      if (dot(r, r) < .5 || rand1() < F) { rd = reflect(rd, n); ro = p + n * .003; }
      else { rd = r; ro = p - n * .004; inside = !inside; }
      continue;
    }
    if (q.bump > 0.) n = bumped(p, n, q.bump);
    float c = clamp(dot(-rd, n), 0., 1.), F = mix(.04, 1., pow(1. - c, 5.)) * q.spec * (1. - .7 * q.rough);
    ro = p + n * .0035;
    if (q.metal > .5) {
      vec3 h = reflect(rd, n) + q.rough * inBall();
      rd = normalize(h); if (dot(rd, n) <= 0.) rd = normalize(rd - 2. * dot(rd, n) * n);
      thr *= mix(q.alb, vec3(1), pow(1. - c, 5.));
      continue;
    }
    if (rand1() < F) { rd = normalize(reflect(rd, n) + .28 * q.rough * inBall()); continue; }
    vec3 l = normalize(sun + SUN_SIZE * inBall()), v = rd; float nl = dot(n, l);
    if (nl > 0.) {
      float s = q.spec * .5 * pow(max(dot(n, normalize(l - v)), 0.), mix(220., 14., q.rough)) * mix(4., .3, q.rough);
      waiting = thr * SUN_COL * nl * (q.alb + s); shadow = true;
    }
    thr *= q.alb;
    if (b > 3) { float k = max(thr.x, max(thr.y, thr.z)); if (rand1() > k) { if (!shadow) break; thr = vec3(0); } else thr /= k; }
    nextO = ro; nextD = cosineDir(n);
    rd = shadow ? l : nextD;
  }
  return vec4(any(isnan(L)) ? vec3(0) : min(L, vec3(9)), 1.);
}

void main() {
  gSeed = uvec4(uvec2(gl_FragCoord.xy), uint(uFrame) * 7919u + 11u, 4129u); nextSeed(); nextSeed();
  vec4 r = rand4();
  vec2 j = vec2(r.x + r.y, r.z + r.w) - 1.;                          // soft-edged pixel
  vec2 uv = (2. * (gl_FragCoord.xy + j * .85) - uRes) / uRes.y;
  vec3 cp = CAM_POS, f = normalize(CAM_AT - cp), x = normalize(cross(f, vec3(0, 1, 0))), y = cross(x, f);
  float z = 1. / tan(radians(FOV) * .5);
  vec3 rd = normalize(uv.x * x + uv.y * y + z * f), at = cp + rd * FOCUS / dot(rd, f);
  vec4 k = rand4(); float a = 2. * PI * k.x, q = sqrt(k.y) * APERTURE;
  vec3 ro = cp + q * (cos(a) * x + sin(a) * y);
  vec4 c = trace(ro, normalize(at - ro));
  if (any(isnan(c)) || any(isinf(c))) c = vec4(0);
  outColor = c + (uFrame == 0 ? vec4(0) : texelFetch(uPrev, ivec2(gl_FragCoord.xy), 0));
}
