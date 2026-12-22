// Pippin: a fruit-shaped stone asleep in the orchard at dusk, under a leaf, with a sprig of blossom still open.
#define SUN_DIR vec3(-.86, .46, .40)
#define SUN_COL vec3(2.3, 1.15, .80)
#define SUN_SIZE .16
#define FOG .020
#define FOG_COL (gHits++, vec3(.34, .19, .36))
#define APERTURE .07
#define BOUND vec4(0., 1.2, 0., 1.75)
#define HEAD vec3(.02, 1.17, .06)
#define HEAD_R vec3(.80, .70, .73)
#define HEAD_TILT .13
#define HEAD_SEED 3.
#define EYE .128
#define EYE_GAP .300
#define EYE_Y -.10
#define IRIS vec3(.3, .5, .1)

int gHits = 0;                        // surfaces this light path has met, counted by the fog colour above
vec3 gQ = vec3(0);                    // where on a leaf or petal the last hit was

float box(vec3 rd, vec3 at, vec2 size, float soft) {   // a soft window of light in direction `at`
  at = normalize(at); vec3 x = normalize(cross(at, vec3(0, 1, 0))), y = cross(x, at); float z = dot(rd, at);
  vec2 q = abs(vec2(dot(rd, x), dot(rd, y)) / max(z, .01)) - size;
  return z < .05 ? 0. : smoothstep(soft, -soft, max(q.x, q.y));
}
vec3 sky(vec3 rd) {
  float h = rd.y, a = atan(rd.x, -rd.z);
  vec3 c = mix(vec3(.36, .22, .42), vec3(.035, .045, .17), smoothstep(-.02, .26, h));
  c = mix(c, vec3(.95, .36, .34), .85 * exp(-max(h, 0.) * 13.) * exp(-a * a * 5.));
  c = mix(c, vec3(1.40, .72, .38), .95 * exp(-max(h, 0.) * 20.) * exp(-a * a * 9.));
  float d = fbm(vec3(a * 3.5, h * 18., 3.));
  c = mix(c, vec3(.72, .30, .40), .5 * smoothstep(.45, .66, d) * smoothstep(.03, .09, h) * exp(-max(h, 0.) * 8.));
  // hills going blue with distance
  float far = -.012 + .020 * sin(a * 7. + 1.) + .014 * sin(a * 17.), near = -.050 + .024 * sin(a * 5. + 4.) + .010 * sin(a * 23.);
  c = mix(c, vec3(.40, .20, .33), smoothstep(.006, -.006, h - far));
  c = mix(c, vec3(.17, .115, .20), smoothstep(.006, -.006, h - near));
  if (rd.z > 0.) c = mix(c, vec3(.42, .36, .56), .55 * smoothstep(.3, 1., dot(rd, normalize(vec3(-.2, .45, 1.)))));
  return c;
}

// ---- place
float lawn(vec2 p) { float r = length(p); return -.09 - .022 * r * r / (1. + .16 * r) + .16 * (fbm3(vec3(p * .7, 1.)) - .47) * smoothstep(.7, 3., r); }
Hit ground(vec3 p) {
  float g = lawn(p.xz), y = p.y - g;
  Hit h = Hit((y - .050 * noise(vec3(p.xz * 13., 2.)) - .035 * noise(vec3(p.xz * 31., 5.))) * .6, 1);
  // fallen petals
  vec2 s = floor(p.xz * 4.2); vec3 k = hash33(vec3(s, 6.)); vec2 c = (s + .25 + .5 * k.xy) / 4.2;
  if (y < .3 && fract(k.x * 7.7) < .30 - .11 * max(c.y - .6, 0.) && length(c) > .8) {
    vec3 q = p - vec3(c.x, g + .070, c.y); q.xz *= rot(k.z * 6.3); q.xy *= rot(.5 * (k.y - .5));
    h = U(h, sdEllipsoid(q, vec3(.050, .011, .034)) * .8, 2);
  }
  // two rows of trees a side, walking away from us
  if (p.z < .5) {
    vec3 t = vec3(abs(p.x) - 1.25, p.y, p.z + 40.); vec2 i = floor(t.xz / vec2(3.4, 3.8)); vec3 b = hash33(vec3(i, sign(p.x) + 3.));
    t.xz -= (i + .5) * vec2(3.4, 3.8) + .6 * (b.xy - .5);
    float trunk = sdCone(vec3(t.x + .08 * sin(p.y * 2. + b.z * 6.), t.y, t.z), vec3(0, g - .1, 0), vec3(.05, 2.2, 0), .13, .06);
    vec3 q = t - vec3(0, 2.35 + .3 * b.z, 0);
    float puff = smin(length(q * vec3(1., 1.25, 1.)) - 1.02, length(q - vec3(.45, -.38, .35)) - .62, .3);
    puff = smin(puff, length(q - vec3(-.50, -.30, .30)) - .60, .3);
    puff -= .42 * (fbm3(p * 2.3) - .45) + .10 * noise(p * 11.);
    if (i.x > -1. && i.x < 2. && i.y < 10.) { h = U(h, trunk * .7, 3); h = U(h, puff * .55, 4); }
    h.d = min(h.d, max(.25, 1.75 - max(abs(t.x), abs(t.z) * .95)));
  }
  // a very small cairn keeps it company
  vec3 v = p - vec3(1.30, -.02, .62);
  if (length(v) < .6) h = U(h, min(sdStone(v, vec3(.17, .085, .14), 3.), min(sdStone(v - vec3(.012, .135, 0), vec3(.115, .065, .10), 5.), sdStone(v - vec3(-.008, .235, 0), vec3(.07, .048, .065), 8.))), 6);
  // petals still falling, and the first fireflies
  const float w = .8; vec3 i = floor(p / w), e = hash33(i + 9.), o = (i + .2 + .6 * e) * w; vec3 q = p - o;
  vec3 f = abs(p / w - i - .5);
  if (p.y < 2.5 && p.z > -8.) h.d = min(h.d, (.5 - max(f.x, max(f.y, f.z))) * w + .1);      // longer steps jump over the firefly next door and leave slivers of it
  if (o.y > .1 && o.y < 3.2 && (o.z < -1.1 || abs(o.x) > 1.3)) {      // never in front of the creature: that would cut a hole in its layer
    if (e.z < .16) { q.xy *= rot(e.x * 6.); q.yz *= rot(e.y * 6.); h = U(h, sdEllipsoid(q, vec3(.050, .010, .034)) * .7, 2); }
    else if (e.z > .74 && o.y < 1.9 && o.z < 1. && o.z > -7.) h = U(h, (length(q) - .012 - .007 * max(-o.z, 0.)) * .8, 5);
  }
  return h;
}

// ---- creature
float leaf(vec3 p, float len, float wide, float droop) {        // stalk end at zero, pointing along x
  float t = clamp(p.x / len, 0., 1.); p.y += droop * t * t; p.y -= .28 * abs(p.z);
  float w = wide * pow(max(sin(PI * pow(t, .82)), 0.), .80);
  return max(max(abs(p.z) - w, abs(p.y) - .009), max(-p.x, p.x - len)) * .55;
}
Hit creature(vec3 p) {
  Hit h = HEAD_AT(p, 1);
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT);
  // fast asleep: the lids come all the way down and meet in a soft curve
  vec3 e = vec3(abs(q.x) - EYE_GAP, q.y - EYE_Y, q.z - skin(vec2(EYE_GAP, EYE_Y), HEAD_R) + EYE * .30);
  float lid = sdEllipsoid(e, EYE * vec3(1.16, 1.36, .97));
  h = Hit(smin(h.d, lid, .035), h.m == 105 ? 105 : 100);
  carve(h, h.d, max(abs(length(e.xy - vec2(0, EYE * .80)) - EYE * 1.25) - EYE * .095, e.y - EYE * .02), q.z, EYE);
  if (h.m == 100) h.d = smax(h.d, .22 - length(q - vec3(.0, .86, .0)), .22);      // the dip the stalk grows from
  // two flatter stones, the lowest one mossy
  vec3 a = p - vec3(0, .11, .0), b = p - vec3(.03, .44, .02); b.xy *= rot(-.05);
  float low = sdStone(a, vec3(1.06, .26, .84), 2.), mid = sdStone(b, vec3(.80, .20, .66), 7.), moss = smoothstep(.02, .14, a.y + .22 * (fbm3(p * 2.6) - .5));
  h = U(h, low - moss * (.018 + .030 * noise(p * 26.)), 106);
  h = U(h, mid, 107);
  // the leaf it pulled over itself: a thin skin lying on both stones, cut to a leaf's outline
  vec2 u = p.xy - vec2(-.66, .47); u *= rot(.36); float t = clamp(u.x / 1.34, 0., 1.);
  float edge = abs(u.y) - .275 * pow(max(sin(PI * pow(t, .85)), 0.), .8) - .007 * sin(u.x * 64.);
  edge = max(edge, max(-u.x, u.x - 1.34) + .02);
  float lap = smin(low, mid, .16), cover = max(max(abs(lap - .055 - .018 * smoothstep(.10, .0, -edge) + .010 * smoothstep(.02, .0, abs(u.y))) - .010, edge), -p.z) * .6;
  if (cover < h.d) gQ = vec3(u.x / 1.34, u.y / .275, 0);
  h = U(h, cover, 108);
  // one petal has landed on it
  u = (p.xy - vec2(-.20, .17)) * rot(1.1); edge = (length(u / vec2(.056, .038)) - 1.) * .038;
  cover = max(max(abs(lap - .078 - 4. * u.x * u.x) - .007, edge), -p.z) * .6;
  if (cover < h.d) gQ = vec3(.5, .3, 0);
  h = U(h, cover, 111);
  // hands tucked over its edge
  a = p - vec3(-.23, .575, .69); a.xy *= rot(.2); h = U(h, sdStone(a, vec3(.13, .095, .11), 5.), 109);
  a = p - vec3(.22, .50, .74); a.xy *= rot(-.3); h = U(h, sdStone(a, vec3(.13, .095, .11), 6.), 109);
  // sprig: a short twig, two sleepy leaves, one blossom tucked in front
  q = p - vec3(.10, 1.76, .04);
  if (length(q - vec3(0, .28, .1)) < 1.) {
    float twig = smin(sdCone(q, vec3(-.03, -.12, 0), vec3(.05, .30, .0), .044, .034), sdCone(q, vec3(.0, .10, .02), vec3(-.19, .15, .20), .024, .018), .04);
    h = U(h, twig * .9, 110);
    a = q - vec3(.05, .27, .0); a.xy *= rot(-.38); a.yz *= rot(-.85); a.xz *= rot(.10);
    float d = leaf(a, .62, .170, .42); if (d < h.d) gQ = vec3(a.x / .60, a.z / .165, 1.); h = U(h, d, 108);
    a = q - vec3(.03, .28, -.02); a.x = -a.x; a.xy *= rot(-.86); a.yz *= rot(-.85); a.xz *= rot(-.05);
    d = leaf(a, .56, .155, .30); if (d < h.d) gQ = vec3(a.x / .54, a.z / .150, 1.); h = U(h, d, 108);
    a = q - vec3(-.25, .15, .29); a.xz *= rot(-.22); a.yz *= rot(.22); a.xy *= rot(.2); a /= .88;
    float turn = 2. * PI / 5., id = floor(atan(a.y, a.x) / turn + .5); b = a; b.xy *= rot(-id * turn);
    b.z -= .9 * b.x * b.x - .02; b.x -= .135;
    d = sdEllipsoid(b, vec3(.125, .098, .020)) * .62; if (d < h.d) gQ = vec3(b.x / .125 * .5 + .5, b.y / .098, 0); h = U(h, d, 111);
    turn = 2. * PI / 9.; id = floor(atan(a.y, a.x) / turn + .5); b = a; b.xy *= rot(-id * turn);
    h = U(h, sdCapsule(b, vec3(.012, 0, .0), vec3(.052, 0, .075), .006) * .88, 112); h = U(h, sdSphere(b - vec3(.055, 0, .080), .014) * .88, 113);
  }
  return h;
}

vec3 leafy(vec3 g) {                  // midrib, side veins, a lighter edge
  float rib = smoothstep(.10, .02, abs(g.y)), side = smoothstep(.30, .05, abs(fract(g.x * 9. - abs(g.y) * 1.6) - .5) * 2.);
  return mix(mix(vec3(.13, .33, .035), vec3(.27, .50, .07), .5 + .5 * g.y * g.y), vec3(.52, .70, .20), max(rib, .45 * side));
}
Mat material(int m, vec3 p, vec3 n) {
  if (m == 1) {
    Mat a = plain(mix(vec3(.030, .075, .030), vec3(.090, .165, .050), noise(vec3(p.xz * 13., 2.)) * .7 + .5 * fbm3(p * .9)), .95); a.spec = .05;
    a.alb = mix(a.alb, vec3(.045, .085, .070), .5 * smoothstep(.40, .7, fbm3(p * 1.3 + 8.))); return a;
  }
  if (m == 2) { Mat a = plain(mix(vec3(.90, .55, .62), vec3(.95, .82, .84), noise(p * 9.)), .7); a.emi = a.alb * .06; return a; }
  if (m == 3) return stoneMat(vec3(.050, .032, .034), vec3(.105, .070, .066), p * vec3(4., 1., 4.), .3);
  if (m == 4) { Mat a = plain(mix(vec3(.50, .20, .36), vec3(.86, .58, .68), smoothstep(.3, .75, noise(p * 7.) * .6 + .5 * noise(p * 17.))), .9); a.emi = a.alb * .05; return a; }
  if (m == 5) return glow(gHits < 2 ? vec3(2.5, 2.3, .55) : vec3(0));
  if (m == 6) return stoneMat(vec3(.20, .16, .17), vec3(.40, .34, .34), p * 3., .4);
  if (m == 101 || m == 102 || m == 105) return FACE_MAT(m, p);
  if (m == 106 || m == 107) {
    Mat a = stoneMat(vec3(.34, .27, .25), vec3(.58, .50, .45), p * 1.4, .4);
    if (m == 106) { float k = smoothstep(.02, .14, p.y - .11 + .22 * (fbm3(p * 2.6) - .5)); a.alb = mix(a.alb, mix(vec3(.10, .20, .03), vec3(.34, .48, .08), noise(p * 26.)), k); a.rough = mix(a.rough, .95, k); a.spec *= 1. - k; }
    return a;
  }
  if (m == 108) { Mat a = plain(leafy(gQ), .38); a.spec = .8; a.emi = a.alb * .05; return a; }
  if (m == 110) return stoneMat(vec3(.10, .055, .035), vec3(.22, .13, .08), p * vec3(9., 3., 9.), .3);
  if (m == 111) { Mat a = plain(mix(vec3(1., .93, .92), vec3(.98, .50, .62), smoothstep(.35, 1.05, length(gQ.xy * vec2(1., .8)))), .6); a.emi = a.alb * .10; return a; }
  if (m == 112) return plain(vec3(.75, .72, .35), .6);
  if (m == 113) { Mat a = plain(vec3(.95, .62, .10), .6); a.emi = a.alb * .15; return a; }
  // fruit skin: red streaks running from stalk to base over lime, tiny pale dots, a clear polish
  vec3 q = p - HEAD; q.xy *= rot(HEAD_TILT); q /= HEAD_R; if (m == 109) q = p * 3.;
  float f = atan(q.x, q.z), top = smoothstep(.55, 1.0, q.y);
  vec3 ring = vec3(sin(f), cos(f), 0.);
  float streak = .55 * noise(ring * 9. + vec3(0, 0, q.y * 1.1)) + .30 * noise(ring * 24. + vec3(4., 4., q.y * 1.7)) + .15 * noise(ring * 55. + vec3(8., 8., q.y * 2.5));
  float red = m == 109 ? .92 : smoothstep(.30, .62, streak + .34 - .42 * top - .30 * smoothstep(-.1, 1., q.x) * (1. - .5 * top) - .20 * smoothstep(-.55, -1., q.y));
  vec3 skin = mix(mix(vec3(.42, .56, .07), vec3(.78, .62, .12), smoothstep(.3, .7, streak)), mix(vec3(.62, .030, .035), vec3(.36, .008, .022), smoothstep(.45, .7, streak)), red);
  vec3 dot3 = cells(p * 12.); skin = mix(skin, vec3(.95, .70, .42), .5 * dot3.z * smoothstep(.13, .07, dot3.x));
  Mat a = Mat(skin, .10, 0., 1., vec3(0), .015, 0., vec3(1));
  if (m != 109) a.alb = mix(a.alb, vec3(.98, .36, .40), .60 * CHEEKS(p));
  // polish: the last bright patch of sky, mirrored
  vec3 r = reflect(normalize(p - vec3(0, 1.25, 7.4)), n);
  if (gHits < 2) a.emi = vec3(.40, .31, .29) * box(r, vec3(-.62, .78, .62), vec2(.17, .22), .13) + vec3(.07, .06, .09) * box(r, vec3(.9, .35, .5), vec2(.10, .5), .10);
  return a;
}
