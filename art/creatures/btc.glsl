// Cinder: a small volcano that woke up. Black crust outside, fire inside, and a flame in the crater on its head.
#define SUN_DIR vec3(-.80, .62, .52)
#define SUN_COL vec3(2.3, 1.55, 1.75)
#define SUN_SIZE .14
#define FOG .0015
#define FOG_COL (gHits++, vec3(.40, .05, .10))
#define BOUND vec4(0., 1.3, 0., 1.75)
#define HEAD vec3(0., 1.17, .04)
#ifdef PEBBLE
#define HEAD_R vec3(.80, .57, .70)    // the big head has to fit the sprite's frame
#define EYE .125
#define EYE_GAP .285
#else
#define HEAD_R vec3(.91, .65, .77)
#define EYE .138
#define EYE_GAP .315
#endif
#define EYE_Y -.07
#define HEAD_TILT .05
#define HEAD_SEED 2.
#define IRIS vec3(2.7, .72, .03)

int gHits = 0;                        // surfaces this light path has met, counted by the fog colour above
vec3 gQ = vec3(0);                    // where on its own stone the last hit was, in stone sizes
// One random number per light path. Moving a shape with it blurs that shape: soft edges on the fire, embers with trails.
float dice(float k) { return fract(hash13(vec3(gl_FragCoord.xy, k)) + float(uFrame) * .61803399); }

// x: how far from the nearest crack, y: which plate this is
vec2 crust(vec3 p) {
  p += .35 * vec3(noise(p * 1.7), noise(p * 1.7 + 7.), noise(p * 1.7 + 13.));
  vec3 i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.;
  for (int k = min(uFrame, 0); k < 27; k++) {
    vec3 g = vec3(k % 3, k / 3 % 3, k / 9) - 1., h = hash33(i + g); float d = length(g + h - f);
    if (d < a) { b = a; a = d; id = h.x; } else if (d < b) b = d;
  }
  return vec2(b - a, id);
}
// 0 over the face, 1 everywhere else: the cracks stay away from the eyes.
float calm(vec3 p) {
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT);
  return q.z < 0. ? 1. : smoothstep(.80, 1.12, length((q.xy - vec2(0, EYE_Y - .03)) / vec2(EYE_GAP + EYE * 2.1, EYE * 2.35)));
}
// Two slanted strokes above the eyes, lower in the middle: calm, but not to be pushed around. Below zero is inside.
float brow(vec3 p) {
#if defined(PEBBLE) && PEBBLE > 2
  return 9.;
#endif
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT); q.x = abs(q.x);
  vec2 a = EYE * vec2(1.09, .98), b = EYE * vec2(2.68, 1.70); float t = clamp(dot(q.xy - a, b - a) / dot(b - a, b - a), 0., 1.);
  return q.z < 0. ? 9. : length(q.xy - mix(a, b, t)) - mix(.024, .010, t);
}
vec3 fire(float t) { return mix(mix(vec3(1.5, .07, .16), vec3(3.2, .75, .07), smoothstep(0., .5, t)), vec3(4.2, 2.6, .75), smoothstep(.45, 1., t)); }

vec3 sky(vec3 rd) {
  float h = rd.y + .07, a = atan(rd.x, -rd.z), r = length(vec2(a, (h - .055) * 1.25));
  vec3 c = mix(vec3(.16, .012, .055), vec3(.010, .005, .022), smoothstep(.0, .24, h));
  c = mix(c, vec3(.80, .045, .17), exp(-r * r * 26.));
  c = mix(c, vec3(1.55, .40, .08), exp(-r * r * 75.));
  // ash clouds, lit from the crater
  vec3 q = vec3(a * 5.5, h * 17., 6.); q.xy += .8 * vec2(noise(q * 1.1), noise(q * 1.3 + 5.));
  float d = fbm(q), under = clamp((d - fbm(q - vec3(sign(a) * .16, .24, 0))) * 6., 0., 1.);
  float k = smoothstep(.38, .56, d) * smoothstep(.10, .20, r);
  c = mix(c, vec3(.008, .003, .011) + vec3(1.5, .17, .22) * under * exp(-r * 8.), k * .95);
  // the mountain
  float v = abs(a + .012), top = .125 - .50 * max(v - .03, 0.) * (1. - 1.2 * v) + .014 * (noise(vec3(a * 48., 1., 1.)) - .5);
  c = mix(c, vec3(.028, .006, .016), smoothstep(.004, -.004, h - top));
  if (rd.z > 0.) c = mix(c, vec3(.52, .36, .40), .6 * smoothstep(.55, 1., dot(rd, normalize(vec3(-.5, .40, 1.)))));
  return c;
}

float river(vec2 p) {                 // distance to the middle of the lava stream: one long bend, near left to far right
  float z = p.y + 2.2, x = z > 0. ? -2.6 - 1.6 * z : -2.6 * cos(z * .44) + .17 * z * sin(z * .22) + .35 * sin(z * 2.1), s = z > 0. ? 1.6 : 1.1 * sin(z * .44) + .6 * cos(z * 2.1);
  return abs(p.x - x) / sqrt(1. + s * s);
}
float level(float r) { return -.09 - .016 * max(r - 9., 0.) * max(r - 9., 0.); }
// Below zero is lava: the stream, and a few pools far out on the plain.
float lava(vec2 p) {
  if (p.y > -.4) return 9.;
  float d = river(p) - .10 - .34 * noise(vec3(p * 1.1, 8.));
  return p.y < -4. ? min(d, 1.6 * (.86 - noise(vec3(p * vec2(.62, .50), 5.)))) : d;
}
Hit ground(vec3 p) {
  float r = length(p.xz), g = level(r), bed = lava(p.xz);
  float rope = noise(vec3(p.xz * 2.6 + 1.5 * noise(vec3(p.xz * 1.1, 4.)), 1.));
  g += (.20 * (fbm3(vec3(p.xz * .7, 1.)) - .50) * smoothstep(.8, 3., r) + .055 * abs(rope - .5)) * smoothstep(-.1, .7, bed) + .016 * noise(vec3(p.xz * 19., 2.));
  Hit h = Hit((p.y - g + .06 * smoothstep(.12, -.05, bed)) * .62, 1);
  return U(h, (p.y - level(r) + .05 * smoothstep(-.10, .06, bed) + (bed > .1 ? .1 : 0.)) * .62, 2);
}

float flame(vec3 p) {
  float y = max(p.y, 0.);
  p.x += .16 * sin(y * 5.0 + .6) * y; p.z += .10 * sin(y * 4.3 + 2.) * y;
  float d = sdCone(p, vec3(0, .08, 0), vec3(.02, 1.02, 0), .25, .005);
  d = smin(d, sdCone(p, vec3(-.20, .06, .02), vec3(-.38, .64, 0), .15, .004), .11);
  d = smin(d, sdCone(p, vec3(.20, .06, .02), vec3(.36, .50, .02), .14, .004), .11);
  return d + .08 * (noise(p * vec3(6.5, 4.2, 6.5)) - .5) * smoothstep(.0, .5, y);
}
float fireAt(vec3 p) { return flame((p - vec3(.0, 1.68, 0.)) / vec3(1.25, 1.05, 1.1)) * 1.05; }
// The jagged rim the flame burns in: two shards a side, the right side a little shorter.
float shard(vec3 p, vec3 at, vec3 lean, float w) {
  p -= at; float y = p.y / lean.y; p.xz -= lean.xz * y;
  return max(abs(p.x) * .92 + abs(p.z) * .66 - w * (1. - y), -p.y - .22) * .6;
}
float crest(vec3 p) {
  float s = p.x > 0. ? .82 : 1.; p.x = abs(p.x);
  return min(shard(p, vec3(.36, 0., .0), vec3(.17, .50 * s, .02), .150), shard(p, vec3(.20, .03, .27), vec3(.06, .25 / s, .08), .125));
}

Hit stone(Hit h, vec3 p, vec3 at, vec3 r, float tilt, float seed) {
  p -= at; p.xy *= rot(tilt);
  float d = sdStone(p, r, seed);
  if (d < h.d) gQ = p / r;
  return U(h, d, 100);
}
Hit creature(vec3 p) {
  Hit h = HEAD_AT(p, 0); gQ = (p - HEAD) / HEAD_R;
  float top = crest(p - vec3(-.02, 1.70, .0));
  if (h.m == 100) h.d = smin(h.d, top, .08); else h = U(h, top, 100);
  h = stone(h, p, vec3(.02, .16, .0), vec3(.70, .27, .58), .03, 1.);
  h = stone(h, p, vec3(-.03, .50, .02), vec3(.52, .19, .46), -.08, 4.);
  h = stone(h, p, vec3(-1.10, .74, .52), vec3(.23, .18, .20), .5, 5.);
  h = stone(h, p, vec3(1.10, .84, .50), vec3(.23, .18, .20), -.6, 8.);
  if (h.m == 100 && h.d < .12) h.d = (h.d + max(.045 * smoothstep(.20, .02, crust(p * 2.7).x) * calm(p), .022 * smoothstep(.012, -.012, brow(p)))) * .82;
  h = U(h, (fireAt(p) + .055 * dice(3.)) * .7, 103);
  // embers, only where they do not cross the face
  const float s = .36; vec3 i = floor(p / s), k = hash33(i + 3.), c = (i + .25 + .5 * k) * s, q = p - c;
  float wall = (.5 - max(abs(fract(p.x / s) - .5), max(abs(fract(p.y / s) - .5), abs(fract(p.z / s) - .5)))) * s + .06;
  bool on = fract(k.x * 7.3) > .44 && c.y > .5 && c.y < 2.62 && length(c.xz) < (c.y > 1.75 ? .25 + .95 * (c.y - 1.5) : 1.5) && (c.y > 1.75 || abs(c.x) > 1.05);
  float t = dice(5.) - .5; q.y -= .035 * k.x * t; q.x -= .03 * (k.y - .5) * t;
  h.d = min(h.d, wall);
  if (on) h = U(h, (length(q) - .006 - .013 * k.z * k.z * k.z) * .8, 104);
  return h;
}

Mat material(int m, vec3 p, vec3 n) {
  bool seen = gHits < 2;              // bounced light takes an even glow instead of thin cracks: same light, far less speckle
  if (m == 1) {
    float near = exp(-1.15 * max(length(p.xz - vec2(0, .1)) - .55, 0.));
    Mat a = stoneMat(vec3(.010, .009, .012), vec3(.026, .021, .028), p * 1.4, .4);
    a.spec = .6; a.rough = .45; a.bump = .9;
    a.emi = vec3(.9, .10, .02) * exp(-max(lava(p.xz), 0.) * 9.);
    if (!seen) { a.emi += vec3(.85, .16, .02) * near * near; return a; }
    float e = crust(vec3(p.xz * 2.3, .5)).x, w = .10 * near * smoothstep(.35, .65, fbm3(p * 1.3 + 4.)) + .03 * near;
    a.emi += fire(near * smoothstep(w, w * .2, e)) * smoothstep(w, w * .4, e) * near + vec3(.55, .05, .02) * exp(-e * 9.) * near * near;
    return a;
  }
  if (m == 2) {
    float e = lava(p.xz) / .3 + 1., k = fbm(vec3(p.xz * 3.4, 2.) + 1.5 * noise(vec3(p.xz * 2., 1.)));
    return glow(fire(clamp(1.10 - e * .6 - .8 * smoothstep(.45, .72, k), 0., 1.)) * (1. - .7 * smoothstep(.5, .7, k)) * (seen ? 1. : .6));
  }
  if (m == 101 || m == 102) return FACE_MAT(m, p);
  if (m == 105) return glow(vec3(3.4, 1.15, .12));      // a dark mouth would vanish on black stone, so the fire shows through
  if (m == 103) {
    // the more fire we look through, the hotter its colour. Kept nearly solid: see-through light turns pale when the card's layers are stacked
    vec3 v = normalize(p - vec3(0, 1.25, 7.4)); float deep = 0.;
    for (int i = min(uFrame, 0); i < 10; i++) deep = max(deep, -fireAt(p + v * .06 * float(i)));
    float t = clamp(deep * 5.2 - .22 * (p.y - 1.75), 0., 1.);
    vec3 c = mix(mix(vec3(1.15, .06, .09), vec3(1.9, .60, .03), smoothstep(0., .32, t)), mix(vec3(2.9, 1.55, .16), vec3(4.4, 3.1, 1.1), smoothstep(.65, 1., t)), smoothstep(.3, .7, t));
    return glow(c * (seen ? 1. : .7));
  }
  if (m == 104) return glow(seen ? vec3(2.2, .66, .05) : vec3(0));
#ifdef PEBBLE
  gQ = (p - HEAD) / HEAD_R;
#endif
  float heat = smoothstep(.75, -.95, gQ.y), quiet = calm(p);
  heat = max(heat, .9 * smoothstep(.42, .20, length(p - vec3(0, 1.74, 0))));
  Mat a = stoneMat(vec3(.009, .008, .011), vec3(.030, .025, .032), p * 1.3, .08);
  a.spec = 1.; a.rough = .33; a.bump = .13;
  if (!seen) { a.emi = vec3(1.0, .20, .03) * heat * heat * quiet; return a; }
  vec2 c = crust(p * 2.7); a.alb *= .75 + .5 * c.y;
  float w = (.03 + .15 * heat * heat) * (.55 + .9 * noise(p * 4.)) * quiet, k = smoothstep(w, w * .25, c.x);
  a.emi = fire(k * (.35 + .75 * heat)) * k * (.35 + .8 * heat) * step(.01, quiet);
  a.emi += vec3(.60, .045, .03) * exp(-c.x * 8.) * heat * quiet;
  a.emi = mix(a.emi, vec3(3.4, 1.15, .12), smoothstep(.006, -.004, brow(p)));
  return a;
}
