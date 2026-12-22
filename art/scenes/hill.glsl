// One hill, five hours of a day. HOUR: 0 morning, 1 midday, 2 storm, 3 golden, 4 night. TALL=1 frames it for phones.
// Render with --layers 0 --size 1920x1080 --spp 400 --define HOUR=0, or --layers 0 --size 1080x1920 --spp 400 --define HOUR=0 TALL=1.
// Keep --spp a multiple of 4: the open sky is worked out in every fourth pass only.
#ifndef HOUR
#define HOUR 0
#endif
#ifndef TALL
#define TALL 0
#endif
#define FAR 900.
#define BOUND vec4(0., -900., 0., .1)

#if TALL
#define CAM_POS vec3(0., 1.12, 10.5)
#define CAM_AT vec3(0., 3.54, 0.)
#define FOV 60.
#define FOCUS 9.8
#else
#define CAM_POS vec3(0., 1.06, 9.)
#define CAM_AT vec3(0., 2.235, 0.)
#define FOV 50.
#define FOCUS 8.4
#endif
#define APERTURE .05

// SUN_*: the light. SUN_SEEN: where the sky shows it, when that is not where the light comes from. HAZE: thickness of the air.
// MIST: fog that lies low in the valley. AIR_TINT: distant land against the sky. SEA_COL and RIPPLE: the water and its waves.
// CLOUD_LIST: where each cloud's base sits (across, up), half its width, and its character, from far to near. CLOUD_TALL: height against width.
// WINDY: the grass leans. BREAK: where light falls through the storm (across, up).
#if HOUR == 0
#define SUN_DIR vec3(-.80, .215, -.42)
#define SUN_COL vec3(4.6, 3.0, 1.7)
#define HAZE .0045
#define MIST .0120
#define MIST_COL vec3(1.02, .86, .78)
#define AIR_TINT vec3(.56, .76, 1.22)
#define SEA_COL vec3(.05, .13, .19)
#define RIPPLE .07
#define CLOUD_SUN vec3(1.25, .74, .48)
#define CLOUD_TOP vec3(.52, .52, .62)
#define CLOUD_BASE vec3(.52, .47, .56)
#define CLOUD_TALL .42
#if TALL
#define CLOUD_LIST vec4[](vec4(.16, .10, .16, 5.), vec4(-.20, .17, .20, 8.), vec4(.22, .34, .20, 1.))
#else
#define CLOUD_LIST vec4[](vec4(.34, .066, .16, 5.), vec4(-.30, .085, .14, 8.), vec4(.66, .125, .24, 1.), vec4(-.66, .19, .25, 2.))
#endif
#elif HOUR == 1
#define SUN_DIR vec3(-.42, .80, .30)
#define SUN_COL vec3(3.0, 2.8, 2.35)
#define HAZE .005
#define MIST .0
#define AIR_TINT vec3(.72, .88, 1.)
#define SEA_COL vec3(.008, .125, .215)
#define RIPPLE .09
#define CLOUD_SUN vec3(1.05, .98, .88)
#define CLOUD_TOP vec3(.29, .37, .50)
#define CLOUD_BASE vec3(.19, .29, .49)
#define CLOUD_TALL 1.
#if TALL
#define CLOUD_LIST vec4[](vec4(.13, .055, .085, 5.), vec4(-.16, .075, .07, 8.), vec4(-.20, .19, .20, 1.), vec4(.25, .40, .17, 2.))
#else
#define CLOUD_LIST vec4[](vec4(.30, .045, .075, 5.), vec4(-.19, .050, .085, 8.), vec4(.46, .060, .10, 6.), vec4(-.40, .062, .06, 3.), vec4(-.61, .115, .235, 1.), vec4(.68, .185, .20, 2.))
#endif
#elif HOUR == 2
#define SUN_DIR vec3(-.34, .40, -.80)
#define SUN_COL vec3(.95, 1.08, 1.02)
#define SUN_SEEN vec3(-.19, .10, -1.)
#define HAZE .010
#define MIST .006
#define AIR_TINT vec3(.55, .70, .75)
#define SEA_COL vec3(.010, .045, .055)
#define RIPPLE .12
#define CLOUD_SUN vec3(.051, .083, .088)
#define CLOUD_TOP vec3(.042, .071, .088)
#define CLOUD_BASE vec3(.035, .057, .074)
#define CLOUD_TALL .62
#define WINDY
#if TALL
#define BREAK vec2(-.02, .125)
#define CLOUD_LIST vec4[](vec4(.02, .21, .44, 12.), vec4(.06, .245, .50, 7.), vec4(-.20, .132, .34, 5.), vec4(.26, .165, .36, 8.), vec4(-.16, .36, .46, 1.), vec4(.30, .50, .50, 2.), vec4(-.20, .66, .60, 6.), vec4(.36, .70, .62, 4.))
#else
#define BREAK vec2(-.02, .090)
#define CLOUD_LIST vec4[](vec4(-.04, .140, .42, 12.), vec4(.34, .145, .36, 7.), vec4(.10, .090, .30, 5.), vec4(-.36, .104, .34, 8.), vec4(.62, .112, .36, 6.), vec4(-.70, .175, .46, 1.), vec4(.22, .174, .50, 2.), vec4(-.30, .30, .62, 3.), vec4(.66, .285, .62, 9.), vec4(.12, .45, .80, 4.))
#endif
#elif HOUR == 3
#define SUN_DIR vec3(.46, .17, -.88)
#define SUN_COL vec3(6.2, 2.9, 1.1)
#if TALL
#define SUN_SEEN vec3(.205, .070, -1.)
#else
#define SUN_SEEN vec3(.275, .066, -1.)
#endif
#define HAZE .0042
#define MIST .0035
#define AIR_TINT vec3(.80, .66, .86)
#define SEA_COL vec3(.07, .06, .10)
#define RIPPLE .10
#define CLOUD_SUN vec3(1.35, .60, .27)
#define CLOUD_TOP vec3(.44, .27, .40)
#define CLOUD_BASE vec3(.50, .27, .31)
#define CLOUD_TALL .40
#if TALL
#define CLOUD_LIST vec4[](vec4(-.14, .085, .17, 5.), vec4(.20, .19, .19, 8.), vec4(-.20, .32, .24, 1.))
#else
#define CLOUD_LIST vec4[](vec4(-.28, .068, .18, 5.), vec4(.56, .088, .15, 8.), vec4(-.66, .135, .28, 1.), vec4(.66, .215, .26, 2.))
#endif
#else
#define SUN_DIR vec3(-.62, .60, .34)
#define SUN_COL vec3(.62, .78, 1.20)
#define HAZE .006
#define MIST .010
#define AIR_TINT vec3(.62, .74, 1.)
#define SEA_COL vec3(.010, .025, .060)
#define RIPPLE .07
#endif
#define FOG haze(ro, rd, t)
#define FOG_COL (mix(air(rd, .012) * AIR_TINT, MIST_COL, gMist) + shafts(rd))
#ifndef MIST_COL
#define MIST_COL air(rd, .012)
#endif
#ifndef SUN_SEEN
#define SUN_SEEN SUN_DIR
#endif
#ifndef BREAK
#define BREAK vec2(9.)
#endif

int gHits = 0;            // how many things the ray has touched
bool gBounced = false;    // true once that is more than none, so only the camera sees the detailed sky
bool gLost = false;       // true when the ray is given up: what it could still bring would hardly show
bool gMirror = false;     // true when that something was water, which reflects the detailed sky
float gMist = 0.;         // how much of the air along the last ray was mist
float gBlade = 0.;        // the blade of grass nearest to the last point asked about
bool gDew = false;        // that point is on a drop of dew
const float SEA = -4.;
#ifdef WINDY
const float GRASS_STEP = .45;   // leaning blades need shorter steps
#else
const float GRASS_STEP = .66;
#endif

float sq(float x) { return x * x; }
// A colour typed as it should look on screen (0 to 255), turned into the light that the develop step shows as that colour.
vec3 ink(float r, float g, float b) {
  vec3 c = pow(vec3(r, g, b) / 255., vec3(2.2)); float m = max(c.r, max(c.g, c.b));
  if (m > .76) c *= (.0576 / (1.004 - min(m, .93)) + .52) / m;
  return c + .04;
}

// ---------------------------------------------------------------- air and sky
// Four colours from the horizon to the top of the picture, blended without visible bands.
vec3 ramp(float h, vec3 a, vec3 b, vec3 c, vec3 d) {
  float t = clamp(h / .54, 0., 1.) * 3.; vec4 w = exp(-1.6 * (t - vec4(0, 1, 2, 3)) * (t - vec4(0, 1, 2, 3)));
  return (a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w);
}
// The colour of the open sky. `h` is the height above the horizon, 0 to about .54; `rd` only matters for the glow around the sun.
vec3 air(vec3 rd, float h) {
  float s = max(dot(rd, normalize(SUN_DIR)), 0.); h = max(h, 0.);
#if HOUR == 0
  vec3 c = ramp(h, ink(250., 212., 180.), ink(230., 222., 220.), ink(166., 208., 240.), ink(108., 177., 235.));
  c += vec3(.62, .32, .12) * pow(s, 5.) * exp(-h * 2.5);
#elif HOUR == 1
  vec3 c = ramp(h, ink(222., 242., 251.), ink(180., 224., 250.), ink(128., 199., 248.), ink(84., 167., 240.));
#elif HOUR == 2
  vec3 c = ramp(h, ink(138., 164., 164.), ink(80., 108., 114.), ink(36., 58., 68.), ink(22., 39., 49.));
  s = max(dot(rd, normalize(vec3(-.19, .02, -1.))), 0.); c += vec3(.55, .54, .40) * pow(s, 46.) * exp(-h * 9.);
#elif HOUR == 3
  vec3 c = ramp(h, ink(250., 190., 112.), ink(246., 172., 142.), ink(222., 162., 188.), ink(158., 146., 212.));
  s = max(dot(rd, normalize(SUN_SEEN)), 0.);
  c += vec3(.38, .15, .03) * pow(s, 9.) + vec3(.55, .27, .07) * pow(s, 90.) + vec3(1.3, .85, .4) * pow(s, 1500.);
  if (!gBounced) c = mix(c, vec3(7., 5.2, 3.), smoothstep(.99955, .99965, s));
#else
  vec3 c = ramp(h, ink(58., 84., 138.), ink(36., 52., 108.), ink(21., 29., 76.), ink(13., 17., 50.));
#endif
  return c;
}
// Light that falls through a break in the storm, fanning out towards the sea.
vec3 shafts(vec3 rd) {
#if HOUR == 2
  if (gBounced || rd.z > -.1) return vec3(0);
  vec2 p = rd.xy / -rd.z - BREAK - vec2(0, .19); if (p.y > -.06) return vec3(0);
  float a = p.x / -p.y;
  float beam = exp(-sq((a + .54) * 2.1)) * (.30 + .90 * smoothstep(.25, .75, noise(vec3(a * 6.5, 1., 4.))) + .35 * noise(vec3(a * 19., 2., 7.)));
  return vec3(.34, .37, .29) * beam * smoothstep(-.06, -.20, p.y) * smoothstep(-BREAK.y - .27, -BREAK.y - .19, p.y);
#else
  return vec3(0);
#endif
}
#ifdef CLOUD_LIST
// Clouds are heaps of round puffs with a flat base, about two wide and one high. Below zero is inside.
float heap(vec3 p, float seed, bool fine) {
  float d = 9.;
  for (int i = min(uFrame, 0); i < 12; i++) {
    vec3 r = hash33(vec3(i, seed, 3.)); bool low = i < 7; float x = (low ? (float(i) - 3.) * .27 : (float(i) - 9.) * .21) + .16 * (r.x - .5), k = 1. - x * x;
    float R = low ? .13 + .23 * k * (.55 + .6 * r.y) : .17 + .15 * r.y;
    d = smin(d, length(p - vec3(x, low ? R * .45 : .24 + .30 * k * r.z, .4 * (r.z - .5))) - R, .07);
  }
  if (d < .3) { d -= .13 * (.75 - cells(p * 3.3 + seed).x) * smoothstep(-.05, .15, p.y); if (fine) d -= .055 * (.7 - cells(p * 8. + seed).x); }
  return smax(d, -p.y - .03 * sin(p.x * 7. + seed), .09);
}
// Lays one cloud over the picture. `at` is where its base sits (across, up, on a wall one step away), `size` half its width.
void cloud(inout vec3 c, vec3 rd, vec2 at, vec2 size, float seed) {
  vec3 S = vec3(size.x, size.y, size.x), o = -vec3(at, -1.) / S, d = rd / S, k = o + vec3(0, -.42, 0); k /= vec3(1.25, .75, .8); vec3 e = d / vec3(1.25, .75, .8);
  float A = dot(e, e), B = dot(k, e), D = B * B - A * (dot(k, k) - 1.); if (D < 0.) return;
  float t = max((-B - sqrt(D)) / A, .05), dt = ((-B + sqrt(D)) / A - t) / 12.; if (dt <= 0.) return; t += dt * rand1();
  vec3 l = normalize(normalize(SUN_SEEN) / S), glowing = CLOUD_SUN * (1. + 1.6 * pow(max(dot(rd, normalize(SUN_SEEN)), 0.), 12.)), sum = vec3(0); float through = 1., scale = length(d);
  for (int i = min(uFrame, 0); i < 12; i++) {   // few steps are enough: every pass starts them at another point
    vec3 p = o + d * t; float deepIn = -heap(p, seed, true), q = clamp(deepIn * 9., 0., 1.);
    if (q > .01) {
      float deep = 0., s = .06; vec3 w = p; for (int j = min(uFrame, 0); j < 4; j++) { w += l * s; deep += s * clamp(-heap(w, seed, false) * 9., 0., 1.); s *= 1.9; }
      float sun = .55 * exp(-9. * deep) + .33 * exp(-3. * deep) + .16 * exp(-.9 * deep);
      vec3 look = glowing * sun + mix(CLOUD_BASE, CLOUD_TOP, smoothstep(-.05, .75, p.y)) * (.72 + .28 * exp(-6. * deepIn));
      float T = exp(-q * dt * scale * 26.); sum += through * (1. - T) * look; through *= T; if (through < .02) break;
    }
    t += dt;
  }
#if HOUR == 2
  sum *= 1. - .42 * smoothstep(.12, .50, at.y);   // the storm is darkest overhead
#endif
  c = mix(sum + through * c, c, exp(-14. * at.y) * .85);   // low clouds are far away, so the air covers them
}
#endif
vec3 stars(vec3 rd) {
  float s = dot(rd, normalize(vec3(.404, -.860, -.311))), milk = exp(-s * s * 52.), px = uRes.y / tan(radians(FOV) * .5) * (TALL == 1 ? .35 : .5);   // stars are larger for phones, which show the picture smaller
  float dust = fbm(rd * 7. + 3.), lane = smoothstep(.36, .62, fbm(rd * vec3(9., 16., 9.) + 8.));
  vec3 c = milk * mix(vec3(.024, .030, .066), vec3(.058, .060, .128), smoothstep(.30, .72, dust)) * (.45 + .75 * lane);
  for (int k = min(uFrame, 0); k < 3; k++) {   // a few bright ones, many small ones, dust
    float N = k == 0 ? 20. : k == 1 ? 58. : 135.; vec3 q = rd * N, g = floor(q), h = hash33(g + float(k) * 40.), w = hash33(g + 17.);
    float d = length(q - g - .2 - .6 * h) / N * px, keep = k == 0 ? .86 : k == 1 ? .70 - .25 * milk : .58 - .45 * milk;
    float b = max(w.x - keep, 0.) / (1. - keep); c += (k == 0 ? 9. : k == 1 ? 3.2 : 1.1) * b * b * b * exp(-d * d * (k == 0 ? 1.1 : 2.4)) * mix(vec3(.72, .85, 1.), vec3(1., .86, .70), w.y * w.y);
  }
  return c * smoothstep(.02, .20, rd.y);
}
vec3 aurora(vec3 rd) {
  float x = rd.x / -rd.z, y = rd.y / -rd.z; vec3 c = vec3(0);
  for (int k = min(uFrame, 0); k < 2; k++) {
    float f = float(k), foot = .055 + .045 * f + .030 * sin(x * (4.2 - f) + 1. + f * 2.) + .018 * sin(x * 9.7 + f * 4.), u = (y - foot);
    float fold = .55 + .75 * noise(vec3(x * 13. + 2.5 * noise(vec3(x * 5., f, 1.)), f * 5., 2.)), place = exp(-sq((x + .34 - .55 * f) * 2.3));
    c += fold * place * smoothstep(-.018, .02, u) * exp(-max(u, 0.) * (9. + 4. * f)) * mix(vec3(.026, .185, .138), vec3(.090, .054, .185), smoothstep(.02, .20, u));
  }
  return c;
}
vec3 clouds(vec3 c, vec3 rd) {
#ifdef CLOUD_LIST
  const vec4 L[] = CLOUD_LIST;
  for (int i = min(uFrame, 0); i < L.length(); i++) cloud(c, rd, L[i].xy, L[i].z * vec2(1., CLOUD_TALL), L[i].w);
#endif
#if HOUR == 4
  c += stars(rd) + aurora(rd);
#endif
#if HOUR == 2
  c += shafts(rd) * smoothstep(BREAK.y + .06, BREAK.y - .03, rd.y / -rd.z);
#endif
  return c;
}
vec3 sky(vec3 rd) {
  if (gBounced) return gMirror ? clouds(air(rd, rd.y), rd) : air(rd, rd.y);
  // The camera sees the sky through a pinhole, so it stays sharp however soft the lens makes the grass.
  vec4 r = rand4(); vec2 uv = (2. * (gl_FragCoord.xy + (vec2(r.x + r.y, r.z + r.w) - 1.) * .85) - uRes) / uRes.y;
  vec3 f = normalize(CAM_AT - CAM_POS), x = normalize(cross(f, vec3(0, 1, 0))), y = cross(x, f); f /= tan(radians(FOV) * .5);
  float share = 1.;
#ifdef CLOUD_LIST
  // Clouds are slow but need few passes: for pixels well above the land, one pass in four counts four times.
  if (normalize((2. * gl_FragCoord.y / uRes.y - 1.) * y + f).y > .11) { if (uFrame % 4 != 0) return vec3(0); share = 4.; }
#endif
  rd = normalize(uv.x * x + uv.y * y + f);
  return clouds(air(rd, normalize(uv.y * y + f).y), rd) * share;
}
// How thick the air is along a ray: a thin even haze, and mist that lies in the valley.
float haze(vec3 a, vec3 d, float t) {
  float k = .9, y = abs(d.y) < .0005 ? .0005 : d.y;
  float m = exp(-(a.y + 2.6) * k) * (1. - exp(clamp(-y * k * t, -30., 9.))) / (y * k);
  m = MIST * (.5 + noise(vec3((a.xz + d.xz * t) * .11, 3.))) * min(m, 60.) / max(t, .01); gMist = m / (HAZE + m); return HAZE + m;
}

// ---------------------------------------------------------------- land
float dome(vec2 p) {
  vec2 q = p / vec2(p.x < 0. ? 7.4 : 8.6, p.y > 0. ? 6.4 : 9.); float k = dot(q, q);
  return -.17 - 1.75 * k / (1. + .22 * k) + .22 * (noise(vec3(p * .42, 1.)) - .5) * smoothstep(1.7, 5., length(p))
    + .17 * exp(-(p.y + 3.) * (p.y + 3.) * .42 - p.x * p.x * .045);
}
float vale(vec2 p) {
  float x = p.x * (TALL == 1 ? 2. : 1.), z = -p.y;
  float a = -2.9 + 2.9 * smoothstep(-3., -25., x) + 1.0 * smoothstep(8., 24., x) + 1.0 * (noise(vec3(x * .12, z * .05, 2.)) - .5);
  float b = -5.5 + 5.3 * smoothstep(4., 52., x) + 3.8 * smoothstep(-22., -52., x) + 1.5 * (noise(vec3(x * .06, z * .03, 7.)) - .5);
  float u = (z - 24. - 2.5 * sin(x * .11)) / 8.5, v = (z - 60. + .12 * x) / 15.;
  a = mix(-5.2, a, exp(-u * u)); b = mix(-6., b, exp(-v * v));
  return smax(a, b, .8) + .12 * noise(vec3(p * .7, 5.));
}
float peaks(vec2 p) {
  float x = p.x * (TALL == 1 ? 2. : 1.), z = -p.y, u = (z - 185.) / 30.;
  float top = -2. + 8.5 * smoothstep(-8., -62., x) * smoothstep(-190., -95., x) + 6.5 * smoothstep(34., 105., x) + 9. * (fbm3(vec3(x * .040, 3., z * .012)) - .45);
  return mix(-12., top, exp(-u * u)) + 3.2 * (fbm3(vec3(p * .11, 1.)) - .5);
}

// Three crossed grids of leaning, tapering blades: two make the soft lawn, the third a few long ones that catch the light.
// `h` is the height above the soil, `tall` how high the lawn grows here.
float blades(vec3 p, float h, float tall) {
  float d = h, a = 6.283 * noise(vec3(p.xz * .42, 4.)) + 1.; gDew = false;
#ifdef WINDY
  float gust = noise(vec3(p.x * .55 - p.z * .3, p.z * .8, 5.)); a = .35 + .9 * (gust - .5);
#endif
  for (int k = 0; k < 3; k++) {
    bool lng = k == 2; float C = lng ? .150 : .050, T = lng ? tall * 1.75 : tall, y = max(h, 0.) / T, w = lng ? .0085 : .0078;
#ifdef WINDY
    vec2 q = p.xz - (lng ? 1.25 : .85) * (.6 + .8 * gust) * T * y * y * vec2(cos(a), sin(a));
#else
    vec2 q = p.xz - (lng ? .30 : .55) * T * y * y * vec2(cos(a + float(k) * 1.3), sin(a + float(k) * 1.3));
#endif
    if (k > 0) q = q * mat2(.8, .6, -.6, .8) + 5. * float(k);
    vec2 i = floor(q / C);
    for (int n = 0; n < 9; n++) {
      vec2 o = i + vec2(n % 3 - 1, n / 3 - 1); vec3 r = hash33(vec3(o, float(k) * 9.));
      float H = .50 + .50 * r.z; if (lng && r.z < .55) continue;
      vec2 c = (o + .5 + .7 * (r.xy - .5) + (fract(r.yx * 7.) - .5) * (lng ? 1.7 : 1.1) * y * y) * C;
      float e = length(q - c), f = e - w * (1. - y / H) - .0008;
      if (y > H) f = length(vec2(f, (y - H) * T));
      if (f < d) { d = f; gBlade = lng ? 1. + r.x : r.x; gDew = false; }
#if HOUR == 0
      f = length(vec2(e, (y - H) * T + .002)) - .0018; if (f < d && fract(r.x * 31.) < (lng ? .22 : .016)) { d = f; gBlade = fract(r.y * 13.); gDew = true; }
#endif
    }
  }
  return d;
}
float slabEdge(vec2 p) { float a = atan(p.y, p.x); return 1.59 + .035 * sin(a * 2. + .6) + .026 * sin(a * 5. + 4.) + .012 * sin(a * 9. + 2.); }
float slab(vec3 p) {
  float chip = noise(p * vec3(2.6, 11., 2.6)), r = length(p.xz);
  vec2 w = vec2(r - slabEdge(p.xz) - .05 * smoothstep(.0, -.12, p.y) + .045 * chip, abs(p.y + .14) - .14 + .012 * smoothstep(1.2, 1.6, r)); const float k = .06;
  w += k; return length(max(w, 0.)) + min(max(w.x, w.y), 0.) - k - .005 * noise(p * 5.);
}
const vec4 PEBBLE_AT[7] = vec4[7](vec4(-2.75, .04, .95, .36), vec4(-3.22, .02, 1.32, .17), vec4(2.65, .03, 1.45, .25), vec4(3.05, .0, 1.10, .13), vec4(-1.30, .0, 2.75, .13), vec4(4.60, .05, -.65, .40), vec4(-5.0, .03, .3, .28));

float flower(vec3 q, float R, float petals) {   // q: from the middle of the flower, y along its face
  float r = length(q.xz), a = atan(q.z, q.x);
  return max((r - R * (.74 + .26 * cos(a * petals))) * .55, abs(q.y - .35 * r * r / R) - .0045);
}

// A few flowers right in front of the lens, out of focus, to give the picture depth. xyz: from the camera, w: size.
#if TALL
const vec4 NEAR_AT[5] = vec4[5](vec4(-.76, -.60, -2.6, .100), vec4(-.50, -.735, -2.5, .080), vec4(-.88, -.77, -2.4, .095), vec4(.78, -.63, -2.7, .095), vec4(.53, -.76, -2.5, .072));
#else
const vec4 NEAR_AT[5] = vec4[5](vec4(-1.98, -.60, -2.6, .118), vec4(-1.66, -.745, -2.5, .090), vec4(-2.12, -.78, -2.4, .110), vec4(2.03, -.65, -2.7, .110), vec4(1.70, -.775, -2.5, .080));
#endif
// Night only: each square of grass may have one firefly above it. xyz: where it hangs, w: how bright.
vec4 firefly(vec2 p) {
  vec2 g = floor(p / 1.5); vec3 k = hash33(vec3(g, 31.)), j = hash33(vec3(g, 12.)); vec2 c = (g + .28 + .44 * k.xy) * 1.5;
  return vec4(c.x, dome(c) + .24 + .62 * j.x * j.x, c.y, k.z > .42 && length(c) > 2.1 ? .5 + .5 * j.y : 0.);
}
Hit ground(vec3 p) {
  Hit h = Hit(1e4, 0); if (gLost) return h;
  float r = length(p.xz);
  vec3 v = p - CAM_POS, e = normalize(v);
  bool aimed = !gBounced && dot(v, v) > 6.;   // on a ray from the camera, and far enough from the wide lens for `e` to be its direction
  if (aimed && e.y > .09) return h;           // nothing on the land reaches this high in the picture
  if (p.z > -9. && r < 30.) {
    float soil = dome(p.xz), y = p.y - soil;
    if (y > .40) {
      float s = (y - .36) * .85;
      if (aimed) {   // The camera's rays skim the hill. How fast they near it tells how far they can safely jump.
        float g = e.y - (dome(p.xz + e.xz * .05) - soil) * 20.; s = max(s, (g + sqrt(g * g + .5 * (y - .36))) * 3.);
      }
      h = Hit(s, 1);
    } else {
      float tall = .115 + .085 * noise(vec3(p.xz * 1.6, 8.)) - .03 * noise(vec3(p.xz * 5., 3.));
      int near = 0; float nd = 9.;
      for (int i = 0; i < 7; i++) { vec4 k = PEBBLE_AT[i]; float d = length(p.xz - k.xz) - k.w; if (d < nd) { nd = d; near = i; } }
#ifdef WINDY
      tall *= .86;
#endif
      tall *= mix(.42, 1., smoothstep(1.55, 2.5, r)) * mix(.5, 1., smoothstep(.0, .22, nd));
      float d = r < 1.40 ? y : blades(p, y, tall);
      h = Hit(d * GRASS_STEP, y < .012 ? 2 : gDew ? 14 : 1);
      if (nd < .2) { vec4 k = PEBBLE_AT[near]; h = U(h, sdStone(vec3(p.x - k.x, y - k.y, p.z - k.z), k.w * vec3(1.05, .62, .9), k.x * 3.), 7); }
      // flowers stand a little above the lawn, facing the light and the visitor
      vec2 g = floor(p.xz / .42); vec3 k = hash33(vec3(g, 21.)); vec2 c = (g + .28 + .44 * k.xy) * .42; float cr = length(c);
      if (cr > 2.0 && k.z < .10 + .55 * smoothstep(.45, .75, noise(vec3(c * .55, 6.)))) {
        vec3 k2 = hash33(vec3(g, 5.)); float up = .15 + .08 * k2.x; vec3 q = vec3(p.x - c.x, y - up, p.z - c.y);
        h = U(h, sdCapsule(q, vec3(.02 * (k2.y - .5), -up, 0.), vec3(0), .0042) * .8, 1);
        q.yz *= rot(-.75 - .4 * (k2.z - .5)); q.xy *= rot(1.1 * (k2.y - .5));
        bool daisy = k2.x < .55; float R = daisy ? .046 : .032;
        h = U(h, flower(q, R, daisy ? 9. : 5.), daisy ? 8 : k2.z < .55 ? 9 : 10);
        h = U(h, sdEllipsoid(q - vec3(0, .006, 0), vec3(.015, .010, .015)), 11);
      }
    }
    h = U(h, slab(p) * .85, 5);
    if (v.z > -3.6) for (int i = 0; i < 5; i++) {
      vec4 k = NEAR_AT[i]; vec3 q = v - k.xyz, w = hash33(vec3(i, 3., 8.)); float bend = .30 * (w.x - .5) * q.y * q.y - .22 * (w.y - .5) * q.y;
      float d = max(length(vec2(q.x - bend, q.z)) - .013, q.y);
      for (int j = 0; j < 3; j++) { vec3 t = hash33(vec3(i, j, 5.)) - .5; float up = q.y + .10 + .22 * (t.x + .5), o = max(up + .9, 0.); d = min(d, max(length(vec2(q.x - .34 * t.y - .38 * t.z * o * o, q.z - .2 * t.x)) - .020 * clamp(-up * 2.2, 0., 1.), up) * .8); }
      h = U(h, d * .85, 1);
      q.yz *= rot(-.95 - .5 * (w.z - .5)); q.xy *= rot(.9 * (w.y - .5)); bool daisy = i != 1 && i != 4;
      h = U(h, flower(q, k.w, daisy ? 11. : 5.), daisy ? 8 : i == 1 ? 9 : 10); h = U(h, sdEllipsoid(q - vec3(0, .012, 0), k.w * vec3(.32, .20, .32)), 11);
    }
#if HOUR == 4
    if (!gBounced && y < 1.4) {
      vec4 f = firefly(p.xz); if (f.w > 0.) h = U(h, length(p - f.xyz) - .085, 15);
      vec2 edge = (step(0., e.xz) - fract(p.xz / 1.5)) * 1.5 / e.xz; h.d = min(h.d, min(edge.x, edge.y) + .03);
    }
#endif
  }
  if (p.z < -5.) {
    float y = p.y - vale(p.xz);
    h = U(h, y * .6, 3);
    if (y < 2.4 && p.z > -90.) {   // small round trees in loose groves
      float C = p.z > -38. ? 1.3 : 2.2; vec2 g = floor(p.xz / C), b = abs(fract(p.xz / C) - .5); vec3 k = hash33(vec3(g, 2.)), k2 = hash33(vec3(g, 6.));
      vec2 c = (g + .42 + .16 * k.xy) * C; float gy = vale(c);
      if (gy > SEA + .35 && noise(vec3(c * .17, 9.)) + .34 * k.z > .80) {
        float s = C * (.20 + .15 * k2.x), tall = k2.y > .72 ? 1.75 : 1.2; vec3 q = p - vec3(c.x, gy + s * tall * .98, c.y);
        h = U(h, (sdEllipsoid(q, s * vec3(1., tall, 1.) * (tall > 1.5 ? .72 : 1.)) - .10 * s * noise(q * 4.5 / s + k.x * 9.)) * .8, 12);
        h = U(h, sdCapsule(q, vec3(0, -s * tall, 0), vec3(0), s * .12), 13);
      }
      vec2 edge = (step(0., e.xz) - fract(p.xz / C)) * C / e.xz;   // never jump past the edge of this cell into the next tree
      h.d = min(h.d, (gBounced ? (.5 - max(b.x, b.y)) * C : min(edge.x, edge.y)) + .04);
    }
    if (p.z < -100.) h = U(h, (p.y - peaks(p.xz)) * .5, 4);
    h = U(h, gBounced || v.y > -.01 ? p.y - SEA : length(v) * ((CAM_POS.y - SEA) / -v.y - 1.), 6);
  }
  return h;
}
Hit creature(vec3 p) { return Hit(1e4, 100); }

// Light can pass through leaves and petals: sometimes a ray carries on from the far side of what it hit.
void thin(inout vec3 p, inout vec3 n, inout Mat a, float width, vec3 through) { if (rand1() < .45) { p -= n * width; n = -n; a.alb *= through; } }
// With the sun behind them, soft things far away show a bright edge.
vec3 rim(vec3 p, vec3 n) {
  vec3 v = normalize(p - CAM_POS), l = normalize(SUN_DIR); float back = max(dot(normalize(v.xz), normalize(l.xz)), 0.);
  return SUN_COL * back * pow(1. - clamp(-dot(v, n), 0., 1.), 2.2) * smoothstep(-.25, .5, dot(n, l)) * (1. - l.y);
}

Mat stuff(int m, bool first, inout vec3 p, inout vec3 n) {
  if (m == 1 || m == 2) {   // grass and the soil under it
    float y = clamp((p.y - dome(p.xz)) / .16, 0., 1.), v = noise(vec3(p.xz * .7, 2.)), u = fract(gBlade);
    vec3 c = mix(vec3(.034, .115, .020), mix(vec3(.21, .46, .05), vec3(.44, .58, .09), .65 * u + .6 * v - .12), y);
    if (gBlade > 1.) c = mix(c, vec3(.55, .66, .16), .45 * y);
    if (m == 2) return plain(c, .9);
    Mat a = plain(c, .5); a.spec = .3;
#if HOUR == 2
    a.alb *= vec3(.62, .70, .80); a.spec = .8; a.rough = .35;
#elif HOUR == 4
    vec4 f = firefly(p.xz); vec3 w = p - f.xyz; a.emi = f.w * vec3(.40, .29, .08) * (a.alb + .04) * exp(-dot(w, w) * 11.);
#endif
    thin(p, n, a, .016, vec3(1.35, 1.15, .55)); return a;
  }
  if (m == 3) {   // far meadows
    float v = noise(vec3(p.xz * .22, 1.)), w = noise(vec3(p.xz * 1.1, 3.));
    vec3 c = mix(vec3(.060, .165, .030), vec3(.17, .27, .045), smoothstep(.25, .75, v)); c *= .8 + .4 * w;
    Mat a = plain(c, .9); a.bump = .6; a.emi = c * rim(p, n) * .5; return a;
  }
  if (m == 4) return plain(mix(vec3(.06, .11, .12), vec3(.16, .19, .24), smoothstep(0., 9., p.y)), .9);
  if (m == 5) {   // the slab: pale, worn smooth on top, layered at the edge, mossy only where it meets the grass
    float side = smoothstep(-.012, -.05, p.y), r = length(p.xz), t = atan(p.z, p.x);
    Mat a = stoneMat(vec3(.235, .222, .200), vec3(.335, .315, .282), p * .9, .28); a.bump = .22 + .3 * side; a.rough = .7;
    a.alb *= 1. - .42 * side * smoothstep(.50, .66, noise(vec3(t * 5., p.y * 42., r * 2.)));
    a.alb = mix(a.alb, vec3(.42, .40, .37), .5 * smoothstep(.70, .80, noise(p * 21.)));
    float moss = smoothstep(.50, .72, noise(vec3(p.xz * 3.1, 4.)) + .40 * smoothstep(-.06, -.20, p.y) - .25 * (1. - side));
    a.alb = mix(a.alb, vec3(.085, .14, .035) * (.7 + .6 * noise(p * 50.)), moss * smoothstep(1.35, 1.6, r)); a.bump += .5 * moss * side;
#if HOUR == 2
    float pool = smoothstep(.44, .54, noise(vec3(p.xz * vec2(1.1, 1.5), 2.)) + .10 * noise(vec3(p.xz * 5., 1.))) * (1. - side) * smoothstep(1.56, 1.40, r);
    n = normalize(mix(n, vec3(0, 1, -.035), pool)); a.alb *= mix(.80, .45, pool); a.spec = 1.; a.rough = mix(.42, .02, pool); a.bump *= .8 * (1. - pool); gMirror = first && pool > .5;
#endif
    return a;
  }
  if (m == 7) {
    Mat a = stoneMat(vec3(.15, .15, .165), vec3(.27, .265, .26), p * 2.2, .5); lichen(a, p, n, vec3(.17, .23, .07), .08, 3.);
#if HOUR == 2
    a.alb *= .6; a.spec = 1.; a.rough = .3;
#endif
    return a;
  }
  if (m == 8) { Mat a = plain(vec3(.80, .79, .76) * (p.z > CAM_POS.z - 3.6 ? .66 : 1.), .7); thin(p, n, a, .012, vec3(1.)); return a; }
  if (m == 9) { Mat a = plain(vec3(.90, .62, .06), .6); thin(p, n, a, .012, vec3(1.)); return a; }
  if (m == 10) { Mat a = plain(vec3(.64, .44, .86), .7); thin(p, n, a, .012, vec3(1.)); return a; }
  if (m == 11) return plain(vec3(.88, .54, .05), .8);
  if (m == 12) {
    vec3 k = hash33(vec3(floor(p.xz / (p.z > -38. ? 1.3 : 2.2)), 3.)); Mat a = plain(mix(vec3(.045, .15, .035), vec3(.16, .26, .04), k.x), .9);
    a.bump = 1.; a.emi = a.alb * rim(p, n) * 1.5; return a;
  }
  if (m == 13) return plain(vec3(.12, .075, .045), .9);
  if (m == 14) return glow(SUN_COL * mix(.15, 2.6, gBlade * gBlade));   // dew: a few drops face the sun, most only shine a little
  // water: low ripples that stretch across the view
  vec3 v = normalize(p - CAM_POS); vec2 w = p.xz * vec2(.20, .62), q = v.xy / -v.z;
  float a1 = noise(vec3(w, 1.)) - .5, a2 = noise(vec3(w * 3.3, 4.)) - .5, b1 = noise(vec3(w, 9.)) - .5, b2 = noise(vec3(w * 3.3, 14.)) - .5;
  n = normalize(vec3(RIPPLE * (a1 + .7 * a2), 1., RIPPLE * (b1 + .7 * b2)));
  Mat a = plain(SEA_COL, .08); a.spec = .9;
  a.emi = SUN_COL * .9 * pow(max(dot(reflect(v, n), normalize(SUN_SEEN)), 0.), 900.);
#if HOUR == 2
  a.emi += vec3(1.5, 1.6, 1.3) * exp(-sq((q.x + .185) / .10) - sq((q.y + .030) / .014)) * smoothstep(-.35, .35, a2 + .6 * b1);
#endif
  gMirror = first; return a;
}
Mat material(int m, inout vec3 p, inout vec3 n) {
#if HOUR == 4
  if (m == 15) {   // a firefly: a point of light in a soft halo that the ray passes straight through
    // Once the lens has blurred it, its heart stays just under the brightness where the finished picture adds a glow of its own: around a light this small that glow falls apart into loose dots.
    vec4 f = firefly(p.xz); vec3 v = normalize(p - CAM_POS); float b = length(cross(v, f.xyz - CAM_POS)), k = max(1. - b * b / .0072, 0.), far = length(p - CAM_POS), core = clamp(far * .0015, .011, .018);
    Mat a = Mat(vec3(1), 0., 1., 0., mix(f.w * (vec3(.32, .25, .055) * pow(k, 4.) + vec3(.95, .78, .28) * pow(k, 18.)), vec3(1.40, 1.30, .86) * (1. + sq(APERTURE * (far - FOCUS) / FOCUS / core)), smoothstep(1.25, .5, b / core)), 0., 0., vec3(1));
    p += v * (2. * sqrt(.0073 * k) + .012); n = normalize(cross(v, vec3(0, 1, 0))); return a;
  }
#endif
  bool first = !gBounced; gBounced = true; gMirror = false;
  Mat a = stuff(m, first, p, n);
  if (++gHits > 2) {   // most light has been found by now: follow only some of the rays, and let those count for the others
    float keep = clamp(max(a.alb.x, max(a.alb.y, a.alb.z)), .1, .9); gLost = rand1() > keep; a.alb *= gLost ? 0. : 1. / keep; a.spec = gLost ? 0. : a.spec;
  }
#if HOUR == 4
  a.alb = mix(a.alb, dot(a.alb, vec3(.3, .6, .1)) * vec3(.66, .98, 1.30), .60);   // moonlight takes the colour out of things
#endif
  return a;
}

// The tracer picks a point in the pixel, a point on the lens, a point on the sun and a bounce for each ray. Chance would leave grain,
// so these four picks are spread evenly over all the passes instead. Every pixel starts at its own place, so no pattern shows.
int gPick = 0;
vec4 spread() {
  vec4 r = rand4(); if (gPick > 3) return r;
  const vec4 stride[4] = vec4[4](vec4(.41421356, .23606798, .64575131, .31662479), vec4(.75487767, .56984029, .1, .1), vec4(.73205081, .60555128, .12310563, .1), vec4(.35889894, .79583152, .1, .1));
  uvec4 seed = gSeed; gSeed = uvec4(uvec2(gl_FragCoord.xy), 977u + uint(gPick), 4129u); nextSeed(); nextSeed(); vec4 start = rand4(); gSeed = seed;
  return fract(start + float(uFrame) * stride[gPick++]);
}
#define rand4 spread
