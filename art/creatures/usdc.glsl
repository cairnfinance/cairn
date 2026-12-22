// Haven: sea-worn porcelain with cobalt glaze, keeping a small lamp lit in a quiet harbour.
#define CAM_POS vec3(0., 1.25, 7.4)
#ifdef PEBBLE
#define VIEW (HEAD + vec3(0., 1.6, 14.))
#else
#define VIEW CAM_POS
#endif
#define SUN_DIR vec3(-.66, .74, .40)
#define SUN_COL vec3(2.15, 1.90, 1.52)
#define FOG .006
#define HEAD vec3(.0, 1.20, .04)
#define HEAD_R vec3(.87, .49, .74)
#define HEAD_TILT .015
#define HEAD_SEED 4.
#define EYE .124
#define EYE_GAP .29
#define EYE_Y -.035
#define IRIS vec3(.12, .50, 1.15)

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.);
  vec3 c = mix(vec3(.30, .70, .84), vec3(.055, .33, .72), smoothstep(-.02, .20, h));
  c = mix(c, vec3(.016, .12, .46), smoothstep(.12, .46, h));
  c = mix(c, vec3(.62, .68, .74), .24 * smoothstep(.0, .8, rd.z));                // soft white light from behind the camera
  return c;
}

// ---- the bay. The sea bends away like a very small planet, which keeps the horizon below the face.
float dip(float r) { r = max(r - 1.8, 0.); return .050 * r * r / (1. + .16 * r); }
float seaY(vec2 x) {
  return -.085 - dip(length(x)) + .012 * noise(vec3(x * vec2(1.7, 2.6), 1.)) + .006 * noise(vec3(x * vec2(4.2, 6.1) + 3., 2.)) + .0022 * noise(vec3(x * 13., 3.));
}
float sandY(vec2 x) {
  vec2 q = x * rot(.42); float r = length(q * vec2(.70, 1.02)) + .5 * (noise(vec3(x * .9, 3.)) - .5);
  return .02 - .15 * smoothstep(.8, 2.1, r) - .20 * smoothstep(1.8, 4., r) - 1.2 * smoothstep(3., 9., r) - .42 * smoothstep(1.7, 4., x.y) - dip(length(x))
       + .010 * noise(vec3(q * vec2(3., 9.), 4.)) + .004 * noise(vec3(x * 26., 5.));
}
float bar2(vec2 p, vec2 b, float k) { vec2 q = abs(p) - b + k; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - k; }

float breakwater(vec3 p) {
  vec2 c = p.xz - vec2(1.5, 1.1); float R = length(c), a = atan(c.x, -c.y), y = p.y + dip(length(p.xz)), d = 9.;
  for (int i = min(uFrame, 0); i < 4; i++) {                                                       // two rows, and in each the two nearest rocks, so none is cut off
    float k = float(i & 1), n = 6.5 + 1.5 * k, id = floor(a * n) + (i > 1 ? sign(fract(a * n) - .5) : 0.), th = (id + .5) / n; vec3 s = hash33(vec3(id, k, 6.));
    vec3 q = vec3((a - th) * 5.2, y + .02 - .27 * k - .07 * s.x, R - 5.2 - .14 * (s.y - .5));
    if (th < .14 + .1 * k) d = min(d, sdStone(q, vec3(.47 - .08 * k, .30 - .06 * k, .42 - .10 * k) * (.88 + .3 * s.z), s.x * 9.));
  }
  return d * .5;
}
float cloud(vec3 p, vec3 at, float size, float s) {
  float d = 99.; p = (p - at) / size;
  for (int j = 0; j < 7; j++) {
    float u = (float(j) - 3.) / 3.; vec3 k = hash33(vec3(s, j, 8.));
    d = smin(d, length(p - vec3(u * 2.7 + k.x * .5, (1. - u * u) * (.35 + .8 * k.y), k.z)) - (.52 + (1. - u * u) * (.45 + .55 * k.z)), .4);
  }
  return smax(d, -.25 - p.y + .25 * noise(p), .35) * size;
}
float clouds(vec3 p) {
  float d = min(cloud(p, vec3(7.6, 1.5, -31.), 1.5, 2.), min(cloud(p, vec3(-8.6, 3.6, -33.), 1.1, 5.), cloud(p, vec3(4.9, 7.2, -35.), .42, 7.)));
  return (d - .45 * (fbm3(p * 1.1) - .5)) * .7;
}

Hit ground(vec3 p) {
  Hit h = Hit((p.y - sandY(p.xz)) * .75, 1);
  h = U(h, (p.y - seaY(p.xz)) * .8, 2);
  if (p.z < -.6) h = U(h, breakwater(p), 3);
  vec3 q = p - vec3(-.93, .055, 1.22); q.yz *= rot(.62); q.xz *= rot(.3); float a = atan(q.x, q.z); a = abs(mod(a + PI / 5., 2. * PI / 5.) - PI / 5.);
  vec3 k = vec3(length(q.xz) * vec2(sin(a), cos(a)), q.y).xzy;                                       // a starfish, then two glazed pebbles
  h = U(h, (sdCone(k * vec3(1., 1.5, 1.), vec3(0), vec3(0, 0, .15), .058, .022) - .005 * noise(p * 70.)) * .6, 5);
  h = U(h, sdStone(p - vec3(1.12, -.035, 1.10), vec3(.085, .05, .07), 3.), 6);
  h = U(h, sdStone(p - vec3(1.27, -.055, 1.18), vec3(.05, .035, .045), 8.), 7);
  if (p.z < -20.) h = U(h, clouds(p), 4); else h.d = min(h.d, p.z + 24.);
  return h;
}

Hit lantern(vec3 q) {
  float r = length(q.xz), y = q.y; vec2 c = vec2(r, y);
  float wall = max(r - mix(.185, .135, clamp((y - .04) / .24, 0., 1.)), abs(y - .14) - .15) - .012;
  Hit h = Hit(smin(wall, bar2(c - vec2(0, .015), vec2(.215, .04), .03), .05), 106);
  h = U(h, bar2(c - vec2(0, .305), vec2(.195, .024), .018), 104);
  h = U(h, bar2(c - vec2(0, .405), vec2(.085, .085), .05), 103);
  float a = atan(q.z, q.x), n = 6.; a = mod(a + PI / n, 2. * PI / n) - PI / n; vec2 k = r * vec2(cos(a), sin(a));
  h = U(h, max(length(k - vec2(.135, 0)) - .014, abs(y - .40) - .09), 106);
  float roof = max(dot(c - vec2(.215, .485), normalize(vec2(.18, .205))), .478 - y) - .012;
  h = U(h, smin(roof, length(q - vec3(0, .70, 0)) - .036, .03), 104);
  return h;
}

Hit creature(vec3 p) {
  Hit h = Hit(sdStone(p - vec3(0, .40, 0), vec3(1.32, .51, 1.02), 1.), 110);
  h = U(h, HEAD_AT(p, 0));
  h = U(h, sdStone(p - vec3(-.02, 1.76, .02), vec3(.53, .20, .45), 4.), 111);
  vec3 a = p - vec3(-1.22, 1.02, .46); a.xy *= rot(.45); h = U(h, sdStone(a, vec3(.19, .125, .16), 5.), 112);
  a = p - vec3(1.22, .98, .46); a.xy *= rot(-.5); h = U(h, sdStone(a, vec3(.19, .125, .16), 6.), 112);
  vec3 q = p - vec3(-.03, 1.925, .02); q.xy *= rot(.05);
  return U(h, lantern(q));
}

// A bright window mirrored in anything glossy. Painted on, so it adds a crisp wet highlight without adding grain.
vec3 shine(vec3 p, vec3 n) { return vec3(.56, .54, .50) * smoothstep(.90, .925, dot(reflect(normalize(p - VIEW), n), normalize(vec3(-.62, .62, .58)))); }

float line(float v, float at, float w) { return smoothstep(w + .022, w - .022, abs(v - at)); }
Mat porcelain(vec3 p, vec3 n, vec3 at, vec3 r, float kind) {
  vec3 q = p - at;
  float a = atan(q.x / r.x, q.z / r.z), v = q.y / r.y + .10 * (noise(vec3(sin(a) * 2.2, cos(a) * 2.2, kind)) - .5) + .03 * (noise(q * 14.) - .5);
  float g = 0., wash = 0.;
  if (kind < .5) {                                                                                 // body: a painted sea
    float wave = .15 * pow(1. - abs(sin(a * 6.5)), 1.5), top = v - wave;
    g = max(smoothstep(.022, -.022, top - .02) * smoothstep(-.022, .022, v + .34), max(line(top, .115, .024), line(v, -.45, .028)));
    float low = v - .11 * pow(1. - abs(cos(a * 6.5)), 1.5); wash = .55 * smoothstep(.03, -.03, low + .13);
  }
  else if (kind < 1.5) g = max(line(v, .66, .11), max(line(v, .47, .026), line(v, -.80, .05)));   // head
  else g = line(v, .02, .20);
  float brush = noise(vec3(a * 3., v * 26., kind)) * .5 + noise(q * 9.) * .5;
  vec3 white = mix(vec3(.63, .67, .73), vec3(.75, .75, .73), smoothstep(.3, .7, fbm3(q * 2.4 + kind)));
  vec3 k = cells(q * 5. + .5 * noise(q * 6.) + kind); white *= 1. - .16 * smoothstep(.05, .0, k.y - k.x);        // fine crackle in the glaze
  vec3 blue = mix(vec3(.012, .045, .36), vec3(.06, .19, .68), smoothstep(.30, .72, brush));
  blue = mix(blue, vec3(.09, .30, .74), wash);
  return Mat(mix(white, blue, g), .05, 0., 2.2, shine(p, n), .02, 0., vec3(1));
}

float caustic(vec2 x) {
  x += .35 * vec2(noise(vec3(x * 1.6, 7.)), noise(vec3(x * 1.6, 8.)));
  vec3 a = cells(vec3(x * 2.3, 1.)), b = cells(vec3(x * 3.7 + 4., 2.));
  float k = smoothstep(.34, 0., a.y - a.x) * .65 + smoothstep(.30, 0., b.y - b.x) * .4;
  return k * k * 1.6;
}
vec3 sand(vec2 x) {
  float g = noise(vec3(x * 90., 1.)), n = fbm3(vec3(x * 1.7, 2.));
  return mix(vec3(.50, .43, .32), vec3(.63, .57, .46), n) * (.88 + .20 * g);
}

Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    float above = p.y - seaY(p.xz), wet = smoothstep(.055, .012, above);
    return Mat(sand(p.xz) * mix(1., .62, wet), mix(.95, .25, wet), 0., mix(.05, .7, wet), vec3(0), .25, 0., vec3(1));
  }
  if (m == 2) {
    // Clear water: follow the bent view line down to the sand, then take away the red.
    vec3 v = refract(normalize(p - CAM_POS), n, 1. / 1.33); float deep = p.y - sandY(p.xz);
    vec2 x = p.xz; for (int i = 0; i < 3; i++) { x = p.xz + v.xz / max(-v.y, .2) * deep; deep = max(p.y - sandY(x), .0); }
    float s = deep / max(-v.y, .2);
    vec3 bed = mix(sand(x), vec3(.60, .64, .57), .55) * (mix(.98, .40, smoothstep(.0, .26, deep)) + .50 * caustic(x) * smoothstep(.0, .10, deep));
    vec3 c = bed * exp(-s * vec3(3.4, .55, .42)) + vec3(.0, .17, .25) * (1. - exp(-s * 1.4));
    float edge = p.y - sandY(p.xz) + .016 * (noise(vec3(p.xz * 11., 4.)) - .5);
    c = mix(c, vec3(.92, .95, .95), .8 * smoothstep(.020, .004, edge));
    return Mat(c, .0, 0., .8, vec3(0), 0., 0., vec3(1));
  }
  if (m == 3) {
    Mat a = stoneMat(vec3(.33, .37, .43), vec3(.56, .57, .57), p * 1.1, .4);
    a.alb = mix(a.alb, vec3(.06, .12, .12), smoothstep(.10, -.08, p.y + dip(length(p.xz))));
    return a;
  }
  if (m == 4) return Mat(vec3(.60), 1., 0., 0., vec3(.07, .11, .15), 0., 0., vec3(1));
  if (m == 5) return plain(mix(vec3(.90, .46, .10), vec3(.98, .72, .34), noise(p * 60.)), .8);
  if (m == 6) return Mat(vec3(.03, .10, .46), .1, 0., 1.4, vec3(0), .0, 0., vec3(1));
  if (m == 7) return Mat(vec3(.80, .80, .78), .1, 0., 1.4, vec3(0), .0, 0., vec3(1));
  if (m == 101) { Mat a = FACE_MAT(m, p); a.emi += .5 * shine(p, n); return a; }
  if (m == 102 || m == 105) return FACE_MAT(m, p);
  vec3 t = p - vec3(-.03, 1.925, .02); t.xy *= rot(.05);                                         // the lantern's own space
  if (m == 103) return glow(mix(vec3(2.0, 1.02, .13), vec3(3.4, 2.5, .95), smoothstep(.085, .01, length(t.xy - vec2(0, .40)))));
  if (m == 104) return Mat(vec3(.02, .07, .44), .12, 0., 1., shine(p, n), .05, 0., vec3(1));
  if (m == 106) {
    float door = max(length(vec2(t.x, max(t.y - .10, 0.))) - .034, -t.z), ring = abs(t.y - .215) - .013;
    return Mat(mix(vec3(.74, .74, .72), vec3(.02, .07, .44), smoothstep(.006, -.006, min(door, ring))), .1, 0., 1.6, shine(p, n), .06, 0., vec3(1));
  }
  if (m == 110) return porcelain(p, n, vec3(0, .40, 0), vec3(1.32, .51, 1.02), 0.);
  if (m == 111) return porcelain(p, n, vec3(-.02, 1.76, .02), vec3(.53, .20, .45), 2.);
  if (m == 112) return porcelain(p, n, vec3(1.22 * sign(p.x), 1., .46), vec3(.19, .125, .16), 3.);
  Mat a = porcelain(p, n, HEAD, HEAD_R, 1.);
#ifdef PEBBLE
  a.alb *= .76;                                                                                // the deck's daylight is brighter
#endif
  a.alb = mix(a.alb, vec3(.95, .50, .45), .45 * CHEEKS(p));
  return a;
}
