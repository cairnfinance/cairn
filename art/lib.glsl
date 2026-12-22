// Shared parts of the cairnling renderer: random numbers, noise, stone shapes, materials.
precision highp float;
precision highp int;
precision highp sampler2D;

uniform vec2 uRes;
uniform int uFrame;
uniform int uLayer;      // 0 whole picture, 1 creature only (with alpha), 2 scene only (keeps the creature's shadow)
uniform sampler2D uPrev;
out vec4 outColor;

const float PI = 3.14159265359;

// ---------------------------------------------------------------- random
uvec4 gSeed;
void nextSeed() {
  gSeed = gSeed * 1664525u + 1013904223u;
  gSeed.x += gSeed.y * gSeed.w; gSeed.y += gSeed.z * gSeed.x;
  gSeed.z += gSeed.x * gSeed.y; gSeed.w += gSeed.y * gSeed.z;
  gSeed ^= gSeed >> 16u;
  gSeed.x += gSeed.y * gSeed.w; gSeed.y += gSeed.z * gSeed.x;
  gSeed.z += gSeed.x * gSeed.y; gSeed.w += gSeed.y * gSeed.z;
}
vec4 rand4() { nextSeed(); return vec4(gSeed) / 4294967296.0; }
float rand1() { return rand4().x; }

// ---------------------------------------------------------------- noise
float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= .5; }
  return s;
}
float fbm3(vec3 p) { return .57 * noise(p) + .29 * noise(p * 2.03 + 11.7) + .14 * noise(p * 4.1 + 5.3); }
// x: distance to the nearest cell point, y: to the second, z: that cell's id
vec3 cells(vec3 p) {
  vec3 i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z), h = hash33(i + g); float d = length(g + h - f);
    if (d < a) { b = a; a = d; id = h.x; } else if (d < b) b = d;
  }
  return vec3(a, b, id);
}

// ---------------------------------------------------------------- shapes
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float sdSphere(vec3 p, float r) { return length(p) - r; }
float sdEllipsoid(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.) / k1; }
float sdBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h) - r; }
float sdCone(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h) - mix(ra, rb, h); }
float sdTorus(vec3 p, float R, float r) { return length(vec2(length(p.xz) - R, p.y)) - r; }
// A river stone: a squashed ball with soft, uneven sides. `s` changes its character.
float sdStone(vec3 p, vec3 r, float s) {
  p.x += .09 * r.x * sin(p.y / r.y * 1.7 + s * 3.1);
  p.y += .10 * r.y * sin(p.x / r.x * 1.5 + s * 5.7) + .05 * r.y * cos(p.z / r.z * 2.1 + s);
  float d = sdEllipsoid(p, r);
  float lump = noise(p * (1.35 / max(r.x, .2)) * 1.3 + s * 17.) - .5;
  return (d - lump * .10 * min(r.x, r.y)) * .86;
}

// How far forward a stone's skin is at (x, y) from its centre.
float skin(vec2 c, vec3 r) { return r.z * sqrt(max(.04, 1. - dot(c * c, 1. / (r.xy * r.xy)))); }

struct Mat {
  vec3 alb;     // colour
  float rough;  // 0 mirror to 1 chalk
  float metal;  // 0 or 1
  float spec;   // strength of the clear top layer (wet stone, glaze), 0 to 1
  vec3 emi;     // light it gives off
  float bump;   // how rough the surface feels
  float glass;  // 0 or 1, clear like water or ice
  vec3 tint;    // colour light picks up inside glass
};
struct Hit { float d; int m; };
Hit U(Hit a, Hit b) { return a.d < b.d ? a : b; }
Hit U(Hit a, float d, int m) { return a.d < d ? a : Hit(d, m); }

// ---------------------------------------------------------------- the face every cairnling shares
// A creature file sets HEAD, HEAD_R, HEAD_TILT, HEAD_SEED, EYE, EYE_GAP, EYE_Y and IRIS, then calls HEAD_AT(p, mood).
// Moods: 0 calm, 1 sleepy, 2 happy, 3 worried, 4 eyes squeezed shut.
// Eyes are part 101, the glints 102, carved lines 105: send those to FACE_MAT(m, p). The stone itself is part 100.
#define HEAD_AT(p, mood) headStone(p, HEAD, HEAD_R, HEAD_TILT, HEAD_SEED, EYE, EYE_GAP, EYE_Y, mood)
#define FACE_MAT(m, p) faceMat(m, (p) - (HEAD), EYE, EYE_Y, IRIS)
#define CHEEKS(p) cheeks((p) - (HEAD), EYE, EYE_GAP, EYE_Y)

float segment(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
// Presses an even dark groove into the stone wherever `line` is below zero, following the stone's own skin.
void carve(inout Hit h, float stone, float line, float z, float size) {
  float g = max(max(line, -(stone + size * .16)), -z);
  if (-g > h.d) h.m = 105;
  h.d = smax(h.d, -g, size * .07);
}
Hit face(float stone, vec3 q, vec3 r, float size, float gap, float y, int mood) {
  vec3 e = vec3(abs(q.x) - gap, q.y - y, q.z - skin(vec2(gap, y), r) + size * .30);
  Hit h = Hit(stone, 100);
  if (mood == 2) carve(h, stone, max(abs(length(e.xy + vec2(0, size * .55)) - size) - size * .15, -e.y - size * .10), q.z, size);
  else if (mood == 4) {
    vec2 a = vec2(-.75, 0) * size;
    carve(h, stone, min(segment(e.xy, a, vec2(.75, .55) * size), segment(e.xy, a, vec2(.75, -.55) * size)) - size * .14, q.z, size);
  } else {
    h.d = smax(stone, -sdEllipsoid(e - vec3(0, 0, size * .55), size * vec3(1.34, 1.38, .95)), size * .5);
    float eye = sdEllipsoid(e, size * vec3(1., 1.18, .74));
    h = U(h, eye, 101);
    vec3 g = vec3(q.x - (q.x > 0. ? gap : -gap), e.yz);                // glints sit on the same side of both eyes
    h = U(h, sdSphere(g - size * vec3(-.30, .42, .66), size * .20), 102);
    h = U(h, sdSphere(g - size * vec3(.34, -.46, .60), size * .095), 102);
    if (mood == 1 || mood == 3) {                                       // lids: level and low, or lifted in the middle
      float cut = mood == 1 ? size * .16 - e.y : size * .50 - e.y - .42 * e.x;
      h = U(h, smax(sdEllipsoid(e, size * vec3(1.13, 1.32, .90)), cut, size * .12), 100);
    }
  }
  bool down = mood > 2;
  vec2 k = q.xy - vec2(0, y - size * (down ? 2.05 : 1.));
  float arc = abs(length(k) - size * .78) - size * .105;
  carve(h, stone, max(arc, down ? size * .40 - k.y : k.y + size * .40), q.z, size);
  return h;
}
Hit headStone(vec3 p, vec3 at, vec3 r, float tilt, float seed, float size, float gap, float y, int mood) {
  vec3 q = p - at; q.xy *= rot(tilt);
  return face(sdStone(q, r, seed), q, r, size, gap, y, mood);
}
// The shared parts of a face. `iris` is the colour that wakes up in the lower half of the eyes.
Mat faceMat(int m, vec3 q, float size, float y, vec3 iris) {
  if (m == 102) return Mat(vec3(.02), .5, 0., 0., vec3(2.6, 2.7, 3.), 0., 0., vec3(1));
  if (m == 105) return Mat(vec3(.045, .030, .05), .9, 0., .05, vec3(0), 0., 0., vec3(1));
  float t = smoothstep(.75, -1.05, (q.y - y) / size);
  return Mat(vec3(.010, .011, .022), .06, 0., 1., iris * t * t * .55, 0., 0., vec3(1));
}
// Where the cheeks are, 0 to 1. Mix a warm colour in with it.
#ifdef PLAIN
float cheeks(vec3 q, float size, float gap, float y) { return 0.; }
#else
float cheeks(vec3 q, float size, float gap, float y) { return smoothstep(size * 1.05, 0., length(vec2(abs(q.x) - gap - size * 1.05, q.y - y + size * 1.15))) * step(0., q.z); }
#endif

// ---------------------------------------------------------------- materials
Mat stoneMat(vec3 a, vec3 b, vec3 p, float grain) {
  float n = fbm3(p * 2.1), s = noise(p * 38.) * noise(p * 71.);
  vec3 c = mix(a, b, smoothstep(.32, .68, n));
  c *= 1. - grain * .55 * smoothstep(.32, .55, s);
  c += grain * .16 * smoothstep(.62, .8, noise(p * 52. + 9.));
  return Mat(c, .78, 0., .22, vec3(0), .5, 0., vec3(1));
}
Mat plain(vec3 c, float rough) { return Mat(c, rough, 0., .2, vec3(0), 0., 0., vec3(1)); }
Mat glow(vec3 c) { return Mat(vec3(.02), .5, 0., .0, c, 0., 0., vec3(1)); }
// Lichen and moss sit on the parts that face the sky.
void lichen(inout Mat m, vec3 p, vec3 n, vec3 c, float amount, float scale) {
  float k = fbm(p * scale + 3.) + .42 * n.y - (1.02 - amount);
  float e = smoothstep(0., .07, k);
  m.alb = mix(m.alb, c * (.78 + .5 * noise(p * 60.)), e);
  m.rough = mix(m.rough, .95, e); m.spec = mix(m.spec, .02, e); m.bump = mix(m.bump, .7, e);
}
