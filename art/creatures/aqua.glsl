// Brook: river glass mid-hop, with coral fins and the splash it just made still around its head.
#define CAM_POS vec3(0., 1.25, 7.4)
#ifdef PEBBLE
#define VIEW (HEAD + vec3(0., 1.6, 14.))
#define HEAD_TILT .07
#else
#define VIEW CAM_POS
#define HEAD_TILT .20
#endif
#define SUN_DIR vec3(-.62, .74, .18)
#define SUN_COL vec3(2.9, 2.65, 1.95)
#define FOG .004
#define FOG_COL vec3(.40, .62, .48)
#define BOUND vec4(.05, 1.30, 0., 1.62)
#define HEAD vec3(.03, 1.36, .05)
#define HEAD_R vec3(.76, .50, .62)
#define HEAD_SEED 1.
#define EYE .135
#define EYE_GAP .275
#define EYE_Y .0
#define IRIS vec3(.12, 1.35, 1.2)

vec3 sky(vec3 rd) {
  // A wood in the morning, far out of focus: deep shade, sun through the leaves top left, beams and a few soft discs.
  float h = rd.y, front = step(rd.z, 0.); vec2 d = rd.xy - vec2(-.24, .36); float r = length(d);
  vec3 c = mix(vec3(.010, .065, .050), vec3(.020, .190, .135), smoothstep(-.05, .30, h));
  c *= .55 + .9 * fbm3(vec3(rd.xy * 9., 1.));
  c += front * vec3(.80, .86, .36) * (exp(-r * 6.) + .20 * exp(-r * 3.4) * smoothstep(.40, .75, noise(vec3(atan(d.x, -d.y) * 11., 2., 1.))));
  vec3 k = cells(vec3(rd.xy * 15., 4.)); c += front * mix(vec3(.30, .52, .14), vec3(.80, .80, .30), k.z) * smoothstep(.34, .27, k.x) * step(.60, k.z) * .38 * smoothstep(.05, .16, h);
  return c + vec3(.66, .78, .80) * smoothstep(-.1, .9, rd.z) + vec3(.34, .46, .50) * smoothstep(.45, 1., h);
}

const vec2 LEAP = vec2(-.16, .12);                 // where it jumped from
float seaY(vec2 x) {
  float r = length(x - LEAP);
  return -.12 + .020 * sin(r * 13.) * exp(-r * .9) + .014 * noise(vec3(x.x * 1.5, x.y * 3.2, 1.)) + .005 * noise(vec3(x.x * 5., x.y * 8., 2.)) + .05 * exp(-3. * length(x - vec2(-1.72, -3.6)));
}
float bedY(vec2 x) { return -.34 - .10 * noise(vec3(x * 1.1, 3.)) - .22 * smoothstep(1., 4., x.y); }

const vec4 ROCK[6] = vec4[6](vec4(-1.98, -.05, -.9, 2.), vec4(2.0, .0, -1.4, 6.), vec4(1.75, .55, -3.6, 9.), vec4(-3.4, .3, -3.0, 4.), vec4(1.22, -.18, 1.0, 3.), vec4(-1.16, -.19, 1.35, 8.));
const vec3 ROCK_R[6] = vec3[6](vec3(.80, .50, .66), vec3(.95, .74, .75), vec3(1.15, 1.1, .8), vec3(1.0, 1.0, .9), vec3(.34, .15, .26), vec3(.26, .12, .20));
float rocks(vec3 p) {
  float d = 9.; for (int i = min(uFrame, 0); i < 6; i++) d = min(d, sdStone(p - ROCK[i].xyz, ROCK_R[i], ROCK[i].w));       // loops that start this way build much faster
  if (p.z > -2.2) return min(d, p.z + 3.1);                                                        // the back wall never comes nearer than this
  float n = fbm3(p * vec3(.8, .9, .8) + 2.) - .5, by = smoothstep(.25, 1., abs(p.x + 1.72)), top = 2.0 + (.55 + 1.1 * (noise(vec3(p.x * .9, 1., 2.)) - .4)) * by;
  float wall = smax(p.z + 4.55 - 1.9 * n * by - .30 * smoothstep(.35, .60, fract(p.y * .9 + n)) * by + .10 * p.y, p.y - top, .35) * .34;
  return min(d, wall);
}
float strands(vec3 p) { return noise(vec3(p.x * 9. + sin(p.y * 1.7) * .5, p.y * .55, 3.)) * .65 + noise(vec3(p.x * 25., p.y * 1.1, 5.)) * .35; }
float fall(vec3 p) {
  float w = .34 + .20 * noise(vec3(p.y * 1.6, 5., 1.)) + .16 * smoothstep(1.1, -.2, p.y), over = max(p.y - 1.45, 0.);
  return smax(smax(abs(p.x + 1.72 + .08 * sin(p.y * 1.5)) - w, p.z + 4.22 + .9 * over * over - .34 * (strands(p) - .3), .14), p.y - 2.02 - .14 * noise(vec3(p.x * 5., 1., 1.)), .22) * .5;
}

Hit ground(vec3 p) {
  Hit h = Hit((p.y - seaY(p.xz)) * .8, 1);
  float moss = rocks(p); h = U(h, moss > .15 ? moss - .03 : (moss - .030 * noise(p * 19.) * smoothstep(.12, .0, moss)) * .66, 2);
  if (p.z < -3.) {
    h = U(h, fall(p), 3);
    vec3 q = p - vec3(-1.72, -.14, -3.80); h = U(h, (sdEllipsoid(q, vec3(.62, .15, .30)) - .20 * (fbm3(p * 6.) - .4)) * .6, 4);
  } else h.d = min(h.d, p.z + 3.4);
  return h;
}

// A webbed fan with ribs, opening along +y.
float fan(vec3 q, float R, float W, float N) {
  float r = length(q.xy), a = atan(q.x, q.y), u = a / W, rib = .5 + .5 * cos(u * N * PI);
  float edge = r - R * (1. - .30 * u * u) * (.87 + .13 * rib);
  return smax(smax(edge, (abs(a) - W) * r, .04), abs(q.z + .45 * r * r) - .012 - .020 * rib * (1. - .7 * r / R), .016) * .6;
}
vec3 headSpace(vec3 p) { vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT); return q; }
vec3 topSpace(vec3 p) { vec3 q = p - vec3(.27, 1.97, .02); q.xy *= rot(.42); return q; }
// A splash crown: a thin flaring wall of water whose points each let go of a drop.
float crown(vec3 q, float R, float H, float n) {
  float a = atan(q.z, q.x), r = length(q.xz), y = max(q.y, 0.), id = floor(a / (2. * PI) * n), k = hash11(mod(id + n, n) + n), u = fract(a / (2. * PI) * n) - .5;
  float tall = H * (.45 + .55 * k), h = tall * (1. - 2.4 * u * u * (1. + .4 * sin(id))), at = R + .55 * y + 1.6 * y * y;
  float sheet = smax(smax(abs(r - at) - .010 - .014 * smoothstep(h, h * .3, y), q.y - h, .03), -q.y - .06, .02);
  float R2 = R + .55 * tall + 1.6 * tall * tall; vec3 o = vec3(r * cos(u * 2. * PI / n) - R2 - .02, q.y - tall * 1.06, r * sin(u * 2. * PI / n));
  return min(sheet, length(o) - .022 - .022 * k) * .6;
}

const vec4 STONE[4] = vec4[4](vec4(-.18, .68, 0., .13), vec4(.27, 1.97, .02, .42), vec4(-1.24, .80, .40, -.5), vec4(1.08, .84, .38, -.7));   // body, top, hands: centre and tilt
const vec4 STONE_S[4] = vec4[4](vec4(.82, .43, .68, 5.), vec4(.40, .20, .35, 3.), vec4(.17, .115, .14, 5.), vec4(.17, .115, .14, 6.));           // size and character
Hit creature(vec3 p) {
  Hit h = HEAD_AT(p, 2);
  for (int i = min(uFrame, 0); i < 4; i++) { vec3 q = p - STONE[i].xyz; q.xy *= rot(STONE[i].w); h = U(h, sdStone(q, STONE_S[i].xyz, STONE_S[i].w), 110 + i); }
  vec3 t = topSpace(p);
  // fins on both sides of the head, one frill on top
  vec3 f = headSpace(p); f.x = abs(f.x); f -= vec3(.62, .04, -.06); f.xy *= rot(1.10); h = U(h, fan(f, .46, .74, 4.), 103);
  h = U(h, fan(t - vec3(0, .12, -.03), .39, 1.02, 6.), 103);
  for (int i = min(uFrame, 0); i < 2; i++) h = U(h, crown(i == 0 ? t - vec3(0, .12, 0) : p - vec3(LEAP.x, -.10, LEAP.y), i == 0 ? .26 : .52, i == 0 ? .17 : .20, i == 0 ? 9. : 13.), 104);
  // loose drops: a ring flung off the head, a few falling from the body
  for (int i = min(uFrame, 0); i < 13; i++) {
    float k = float(i), u = (k - 4.) / 4.; vec3 r = hash33(vec3(k, 3., 7.)), c; bool low = i > 8;
    c = low ? vec3(-.18 + .60 * cos(k * 1.7), .08 + .22 * r.y, .15 + .5 * sin(k * 1.7)) : vec3(.36 + (.60 + .14 * r.y) * sin(u * 1.25 + .10 * r.x), 2.04 + (.54 + .18 * r.y) * cos(u * 1.25 + .10 * r.x), .24 * r.z - .12);
    vec3 dir = low ? vec3(0, 1, 0) : normalize(vec3(c.x - .33, c.y - 1.85, 0)), o = p - c; float along = dot(o, dir), size = low ? .035 + .03 * r.z : .040 + .042 * r.x * (1. - .5 * abs(u));
    h = U(h, (length(o - dir * along * .40) - size * (1. - .35 * clamp(along / size, -1., 1.))) * .75, 104);
  }
  return h;
}

vec3 shine(vec3 p, vec3 n) { return vec3(.95, .97, .90) * smoothstep(.915, .94, dot(reflect(normalize(p - VIEW), n), normalize(vec3(-.55, .66, .55)))); }

// River glass: milky and glowing in the middle, truly clear towards the rim.
Mat riverGlass(vec3 p, vec3 n, vec3 at, vec3 r) {
  vec3 q = p - at, v = normalize(p - VIEW); bool within = dot(n, q / (r * r)) < 0.;
  float c = clamp(dot(n, -v), 0., 1.);
  if (within || rand1() < .85 * pow(1. - c, 1.7)) return Mat(vec3(1), 0., 0., 0., vec3(0), 0., 1., vec3(.42, .93, .90));
  float swirl = fbm3(q * vec3(1.6, 3., 1.6) + at * 3.), y = q.y / r.y;
  vec3 a = mix(vec3(.02, .36, .42), vec3(.10, .66, .66), smoothstep(-.8, .7, y + 1.4 * (swirl - .5)));
  a = mix(a, vec3(.62, .93, .86), .55 * smoothstep(.035, .0, abs(swirl - .52)));
  float through = pow(max(dot(n, normalize(vec3(.62, -.55, .45))), 0.), 2.5);                      // sunlight gathering on the far side
  return Mat(a, .04, 0., 1.6, vec3(.02, .42, .36) * through * .9 + shine(p, n), .0, 0., vec3(1));
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    vec3 v = refract(normalize(p - VIEW), n, 1. / 1.33); float deep = p.y - bedY(p.xz);
    vec2 x = p.xz + v.xz / max(-v.y, .25) * deep; vec3 k = cells(vec3(x * vec2(3.4, 4.4) + .35 * noise(vec3(x * 2., 6.)), 2.)), t = hash33(vec3(k.z * 91., 1., 2.));
    vec3 bed = mix(mix(vec3(.20, .19, .17), vec3(.50, .44, .33), t.x), vec3(.20, .30, .12), .45 * t.y) * (.30 + .85 * smoothstep(.62, .20, k.x)) * (.7 + .6 * noise(vec3(x * 22., 1.)));
    bed += vec3(.10, .12, .08) * smoothstep(.20, .0, abs(fbm3(vec3(x * 2.6, 4.)) - .5) * 4.);                                      // light wandering over the bed
    float s = deep / max(-v.y, .25);
    vec3 c = bed * exp(-s * vec3(1.9, .50, .62)) + vec3(.01, .16, .15) * (1. - exp(-s * 1.2));
    float foam = smoothstep(.80, 1.05, noise(vec3(p.x * 7., p.z * 12., 1.)) * .55 + .75 * exp(-1.5 * length((p.xz - vec2(-1.72, -3.5)) * vec2(.8, 1.))) + .5 * smoothstep(.10, .0, abs(length(p.xz - LEAP) - .56)));
    c = mix(c, vec3(.88, .95, .93), foam * .8) * mix(1., .62, smoothstep(.6, 3.4, p.z));                // quieter and deeper towards the viewer
    return Mat(c, .0, 0., 1., vec3(0), 0., 0., vec3(1));
  }
  if (m == 2) {
    float wet = smoothstep(.10, -.02, p.y + .08 * (noise(p * 7.) - .5)), g = smoothstep(.05, .45, n.y + 1.1 * (fbm3(p * 2.2) - .5)) * (1. - wet);
    Mat a = stoneMat(vec3(.045, .055, .045), vec3(.13, .13, .10), p * 1.3, .4); a.spec = mix(.5, 1.1, wet); a.rough = mix(.5, .1, wet);
    vec3 moss = mix(vec3(.045, .13, .02), vec3(.30, .46, .05), smoothstep(.25, .75, noise(p * 19.) * .6 + fbm3(p * 3.) * .5));
    a.alb = mix(a.alb, moss, g); a.rough = mix(a.rough, 1., g); a.spec *= 1. - g; a.bump = g; return a;
  }
  if (m == 3) { float k = smoothstep(.25, .65, strands(p)); return Mat(mix(vec3(.16, .40, .40), vec3(.90, .95, .94), k), .3, 0., .5, vec3(.10, .15, .14) * k, .0, 0., vec3(1)); }
  if (m == 4) return Mat(vec3(.92, .97, .96), 1., 0., 0., vec3(.10, .13, .12), .5, 0., vec3(1));
  if (m == 101 || m == 102 || m == 105) { Mat a = faceMat(m, headSpace(p), EYE, EYE_Y, IRIS); if (m == 101) a.emi += .3 * shine(p, n); return a; }
  if (m == 103) {
    vec3 f = headSpace(p); float top = step(.52, f.y); f.x = abs(f.x); float r = top > .5 ? length(topSpace(p).xy - vec2(0, .12)) / .39 : length(f.xy - vec2(.62, .04)) / .46;
    vec3 c = mix(vec3(.78, .10, .07), vec3(1., .50, .34), smoothstep(.25, 1., r));
    return Mat(c, .3, 0., .9, c * c * .22, .1, 0., vec3(1));
  }
  if (m == 104) return Mat(vec3(1), 0., 0., 0., vec3(.085, .14, .14) + 1.6 * shine(p, n), 0., 1., vec3(.90, .98, .98));
  Mat a = m == 100 ? riverGlass(p, n, HEAD, HEAD_R) : riverGlass(p, n, STONE[m - 110].xyz, STONE_S[m - 110].xyz);
  if (m == 100 && a.glass < .5) a.alb = mix(a.alb, vec3(1., .45, .36), .6 * cheeks(headSpace(p), EYE, EYE_GAP, EYE_Y));
#ifdef PEBBLE
  a.alb *= .60; a.emi *= .8;                                                                    // the deck's daylight is brighter
#endif
  return a;
}
