// Bastion: a small granite keep that has stood for centuries, in the last honey light of the day.
#define SUN_DIR vec3(-.80, .44, .46)
#define SUN_COL vec3(4.5, 3.25, 1.85)
#define FOG .009
#define FOG_COL vec3(.95, .74, .48)
#define HEAD vec3(0., 1.22, .0)
#define HEAD_R vec3(.77, .47, .62)
#define HEAD_TILT .025
#define HEAD_SEED 4.
#define EYE .122
#define EYE_GAP .285
#define EYE_Y -.10
#define IRIS vec3(1.5, .74, .10)

float clouds(vec2 q) { return fbm(vec3(q * vec2(4.2, 8.5), 2.)) + .30 * exp(-pow((q.y - .06 - .10 * q.x) * 8., 2.)) - .25 * smoothstep(.12, .30, q.y); }
vec3 sky(vec3 rd) {
  float h = rd.y, az = rd.x / max(-rd.z, .2);
  vec3 c = mix(vec3(1.25, .86, .44), vec3(.62, .76, .86), smoothstep(-.10, .16, h));
  c = mix(c, vec3(.11, .33, .72), smoothstep(.08, .46, h));
  if (rd.z > 0.) return c * .62;
  c += vec3(.50, .27, .06) * exp(-max(h + .06, 0.) * 9.) * smoothstep(.5, -.8, az);
  float a = clouds(vec2(az, h)), b = clouds(vec2(az, h) + vec2(-.035, .022));
  c = mix(c, mix(vec3(.74, .62, .66), vec3(1.45, 1.16, .82), smoothstep(-.10, .14, a - b)), smoothstep(.50, .72, a));
  // blue hills, nearer ones darker, each fading into mist at its foot
  for (int i = 0; i < 4; i++) {
    float f = float(i), top = -.050 - .026 * f + .12 * abs(az + .03) + (.14 - .022 * f) * (fbm3(vec3(az * (8. + 5. * f) + f * 9., 3., 1.)) - .5);
    vec3 k = mix(vec3(.34, .50, .82), vec3(.035, .13, .17), f / 3.);
    c = mix(c, mix(k, vec3(1., .80, .54), .42 * smoothstep(.0, .06, top - h)), smoothstep(-.001, .001, top - h));
  }
  return c;
}

// Noise shared by every stone, so each field is worked out once per step.
float gLump, gPatch, gFluff;
// Moss grows in small round cushions, finely furred.
float fuzz(vec3 p) { float c = cells(p * 10.).x; return .74 * (1. - c * c) + .15 * noise(p * 28.) + .11 * noise(p * 60.); }
void feel(vec3 p) { gLump = fbm3(p * 2.1 + 8.) - .5; gPatch = noise(p * vec3(3.4, 2.2, 3.4) + 4.); gFluff = fuzz(p); }

float land(vec2 p) {
  float r = length(p);
  return -.05 * r * r / (1. + .22 * r) + .05 * sin(p.x * 1.1 + 1.) * sin(p.y * .9 + .4) * smoothstep(.8, 2.5, r);
}
// Soft cone blades on a jittered grid. The four cells around the point are enough, because steps never cross further.
float grass(vec3 p, float y) {
  float r = length(p.xz), tall = .15 * smoothstep(9., 3., r) * (1. - .55 * smoothstep(1.6, .6, r));
  if (y > .3) return y - .22;
  float d = y, k = 15.; vec2 g = floor(p.xz * k - .5);
  for (int i = 0; i < 4; i++) {
    vec2 c = g + vec2(i & 1, i >> 1); vec3 h = hash33(vec3(c, 7.));
    float H = tall * (.35 + 1.0 * h.z * h.z), t = clamp(y / H, 0., 1.);
    vec2 q = p.xz - (c + .15 + .7 * h.xy) / k - (h.yx - .5) * .10 * t * t;
    d = min(d, length(vec2(length(q) - .0125 * (1. - t), max(y - H, 0.))));
  }
  return min(d * .62, .5 / k);
}

float block(vec3 p, vec3 b, float r, float s) {
  p.x += .018 * sin(p.y * 4.1 + s * 2.3); p.y += .022 * sin(p.x * 3.3 + s * 5.1);
  return (sdBox(p, b, r) - gLump * .055) * .85;
}
// Lays a cushion of moss on a stone from height `top` up, thick on the ledge and creeping down where the noise lets it.
Hit moss(Hit h, float d, float y, float top) {
  float t = smoothstep(.0, .24, y - top + .62 * (gPatch - .56)) * (.030 + .066 * gFluff);
  return t > .004 ? U(h, d - t * .85, 106) : h;
}

Hit ground(vec3 p) {
  feel(p);
  float y = p.y - land(p.xz);
  Hit h = Hit(grass(p, y), 1);
  // ruined wall with a gap where the keep stands
  vec3 q = p - vec3(0, -.42, -2.3); q.xz *= rot(.10);
  if (abs(q.z) < .5 && q.y < 1.5) {
    float R = .30, row = floor(q.y / R), sx = .56, off = mod(row, 2.) * .5;
    float id = floor(q.x / sx + off); vec3 k = hash33(vec3(id, row, 3.));
    vec3 c = q - vec3((id + .5 - off) * sx, (row + .5) * R, 0.);
    float top = q.x < 0. ? smoothstep(-.95, -1.75, q.x) * 4.4 : smoothstep(1.15, 1.7, q.x) * 2.7;
    float d = min(sx * .5 - abs(c.x), R * .5 - abs(c.y)) + .012;
    if (row + k.x * .9 < top) {
      float s = block(c - (k - .5) * .02, vec3(sx * .5 - .010, R * .5 - .010, .22), .07, k.y * 9.);
      h = U(h, s, 2); h = moss(h, s, row + 1.4 + k.x * .9 < top ? -1. : c.y, .14);
      if (h.m == 106) h.m = 6;   // numbers from 100 up are cut out with the creature, and this moss stays with the wall
    }
    h.d = min(h.d, d);
  } else h.d = min(h.d, max(max(abs(q.z) - .4, q.y - 1.4), .05));
  // daisies and buttercups
  vec2 g = floor(p.xz * 2.7); vec3 k = hash33(vec3(g, 9.)); vec2 c = (g + .2 + .6 * k.xy) / 2.7; float R = length(c - vec2(0, .3));
  if (k.z > .56 && R > 1.15 && R < 4.6 && y < .4) {
    q = p - vec3(c.x, land(c) + .115 + .05 * k.x, c.y);
    h = U(h, max(length(q.xz) - .006, q.y) * .8, 1);
    q.yz *= rot(-.75); q.xy *= rot(.5 * k.y - .1);
    float a = atan(q.z, q.x), l = length(q.xz);
    h = U(h, max(l - .040 * (.74 + .26 * cos(a * 7.)), abs(q.y - l * .25) - .006) * .55, k.y > .45 ? 4 : 5);
    h = U(h, sdSphere(q - vec3(0, .008, 0), .0135), 5);
  }
  // leaves of a tree we never see, only its shade on the grass in front
  q = p - vec3(-4.9, 2.4, 5.9); float r = length(q) - 2.3;
  if (r < .3) h = U(h, max(max(abs(dot(q, vec3(-.777, .427, .447))) - .03, (.44 - noise(q * 3.1)) * .25), r), 3); else h.d = min(h.d, r);
  return h;
}

// The head: the shared face pressed into a cut block, under a heavy brow. The stone sprite uses it too.
Hit keepHead(vec3 p, vec3 at, vec3 r, float tilt, float seed, float size, float gap, float y, int mood) {
#ifdef PEBBLE
  feel(p);
#endif
  vec3 q = p - at; q.xy *= rot(tilt);
  float d = block(q, r, .24, seed);
  Hit h = moss(face(d, q, vec3(9., 9., r.z), size, gap, y, mood), d, q.y - .5 * smoothstep(.62, .95, abs(q.x) / r.x), r.y + .02);
  vec3 b = q - vec3(0, y + size * 2.45, r.z - .01); b.y += (mood == 3 ? .36 : .20) * b.x * b.x;
  d = block(b, vec3(gap + size * 2.2, size * .86, .24), .085, seed + 2.);
  h = U(h, d, 100);
  // moss for eyebrows
  float e = (abs(b.x) - gap - .02) * 5.6, k = (b.y - .06) * 8., t = smoothstep(.0, .8, 1. - e * e - k * k + .8 * (gPatch - .5)) * (.022 + .064 * gFluff);
  if (t > .004) h = U(h, d - t * .85, 106);
  h.d *= .7; return h;
}
#define headStone keepHead

// A robin that lives on the battlements.
Hit bird(vec3 p) {
  p -= vec3(.42, 2.405, .16); p.xz *= rot(.55); p.xy *= rot(-.12);
  if (length(p) > .5) return Hit(length(p) - .4, 108);
  float body = smin(sdEllipsoid(p, vec3(.115, .098, .092)), sdSphere(p - vec3(-.085, .088, 0), .068), .05);
  body = smin(body, sdCone(p, vec3(.07, .01, 0), vec3(.23, .045, 0), .040, .018), .04);
  Hit h = Hit(body, 108);
  vec3 q = vec3(p.x, p.y, abs(p.z));
  h = U(h, sdEllipsoid(q - vec3(.035, .015, .082), vec3(.095, .055, .022)), 109);
  h = U(h, sdCone(p, vec3(-.145, .085, 0), vec3(-.190, .078, 0), .017, .003), 110);
  h = U(h, sdSphere(q - vec3(-.125, .108, .043), .0135), 111);
  h = U(h, sdCapsule(q, vec3(0, -.05, .025), vec3(-.01, -.17, .03), .006), 110);
  return h;
}

Hit creature(vec3 p) {
  vec3 q = p - vec3(0, .37, 0); q.x *= 1. + .10 * (q.y + .4);
  float d = block(q, vec3(.96, .42, .76), .22, 1.);
  // a small lit window in a stone frame
  float w = max(length(vec2(q.x, max(q.y + .02, 0.))) - .095, -q.y - .19);
  d = min(d, max(abs(w - .022) - .026, abs(q.z - .74) - .055) - .012);
  d = smax(d, -max(w, .58 - q.z), .02);
  Hit h = U(moss(Hit(d, 100), d, q.y, .38), max(w - .02, abs(q.z - .54) - .05), 107);
  // top block with worn battlements
  q = p - vec3(.02, 1.87, -.02); q.xz *= rot(.12); q.xy *= rot(-.03);
  d = block(q, vec3(.57, .21, .48), .12, 6.);
  vec3 a = vec3(abs(q.x), q.y - .30, abs(q.z));
  float m = min(sdBox(a - vec3(.42, 0, .33), vec3(.13, .17, .13), .06), min(sdBox(a - vec3(0, 0, .35), vec3(.12, .17, .11), .06), sdBox(a - vec3(.44, 0, 0), vec3(.11, .17, .11), .06)));
  m += -.06 * gLump + .13 * smoothstep(.1, .35, q.x) * smoothstep(.0, .3, q.y - .2);
  d = smin(d, m * .8, .05);
  h = moss(U(h, d, 100), d, q.y, .40);
  h.d *= .7;
  h = U(U(h, HEAD_AT(p, 0)), bird(p));
  a = p - vec3(-1.24, .86, .36); a.xy *= rot(.35); a.xz *= rot(.4); d = block(a, vec3(.155, .14, .15), .065, 5.); h = moss(U(h, d, 100), d, a.y, .19);
  a = p - vec3(1.24, .94, .36); a.xy *= rot(-.42); a.xz *= rot(-.4); d = block(a, vec3(.155, .14, .15), .065, 9.); h = moss(U(h, d, 100), d, a.y, .19);
  return h;
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    float y = p.y - land(p.xz), t = clamp(y / .13, 0., 1.);
    return plain(mix(vec3(.022, .075, .022), vec3(.23, .31, .065), t) * (.70 + .6 * noise(vec3(p.xz * 1.7, 1.))), .7);
  }
  if (m == 3) return plain(vec3(.05, .09, .02), .9);
  if (m == 101 || m == 102 || m == 105) return FACE_MAT(m, p);
  if (m == 106 || m == 6) {
    vec3 c = mix(vec3(.028, .070, .014), vec3(.150, .250, .042), smoothstep(.35, .92, fuzz(p)));
    c = mix(c, vec3(.26, .36, .09), .55 * pow(1. - abs(dot(n, normalize(p - vec3(0, 1.25, 7.4)))), 2.));   // light caught in the fur
    Mat a = plain(c, .95); a.spec = 0.; a.bump = 1.; return a;
  }
  if (m == 4) return plain(vec3(.82, .80, .74), .6);
  if (m == 5) return plain(vec3(.88, .52, .04), .6);
  if (m == 108 && p.x > .50) return plain(vec3(.24, .18, .13), .8);
  if (m == 108) return plain(mix(vec3(.78, .72, .62), vec3(.80, .22, .04), smoothstep(-.02, .03, dot(p - vec3(.42, 2.40, .16), vec3(-.8, .5, .3)))), .85);
  if (m == 109) return plain(vec3(.22, .17, .12), .8);
  if (m == 110) return plain(vec3(.16, .11, .07), .5);
  if (m == 111) return Mat(vec3(.01), .05, 0., 1., vec3(0), 0., 0., vec3(1));
  if (m == 107) { vec2 q = p.xy - vec2(0, .28); return glow(mix(vec3(2.6, 1.20, .30), vec3(.75, .20, .03), smoothstep(.0, .17, length(q)))); }
  // granite: fine crystals of cream, warm grey, rose and black mica
  float g = cells(p * 72.).z, w = fbm3(p * 2.);
  vec3 c = mix(vec3(.215, .205, .200), vec3(.345, .330, .310), smoothstep(.3, .7, w));
  c = g < .18 ? c * .50 : g < .36 ? mix(c, vec3(.60, .57, .52), .55) : g < .44 ? mix(c, vec3(.46, .32, .27), .40) : c;
  // round patches of old lichen, some silver, some gold
  vec3 s = cells(p * 3.1 + 2.); float e = s.x + .16 * (fbm3(p * 9.) - .5) * 2.;
  if (p.z > .3) e += .3 * smoothstep(1.3, .9, length((p.xy - HEAD.xy - vec2(0, -.08)) / vec2(.56, .34)));   // none on the face
  c = mix(c, s.z > .82 ? vec3(.62, .40, .10) : vec3(.50, .52, .43), .75 * step(.55, s.z) * smoothstep(.26, .20, e) * (.55 + .45 * smoothstep(.10, .22, e)));
  Mat a = Mat(c, .62, 0., .35, vec3(0), .30, 0., vec3(1));
  if (m == 2) a.alb *= vec3(.62, .64, .72);
  else a.alb = mix(a.alb, vec3(.80, .33, .22), .55 * CHEEKS(p));
  return a;
}
