// Turns the summed light into a finished picture: soft glow around bright parts, then colours that stay rich when bright.
precision highp float;
uniform sampler2D uSum;
uniform float uN, uBloom, uExposure;
uniform vec2 uRes;
uniform int uLayer;
out vec4 o;

vec4 at(vec2 c) { return texelFetch(uSum, ivec2(clamp(c, vec2(0), uRes - 1.)), 0) / uN; }
vec3 bright(vec3 c) { float l = max(c.r, max(c.g, c.b)); return min(c, vec3(12)) * smoothstep(1., 2.6, l); }

// Khronos PBR neutral: keeps a colour's hue as it gets brighter.
vec3 tone(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), off = x < .08 ? x - 6.25 * x * x : .04;
  c -= off;
  float p = max(c.r, max(c.g, c.b)); const float s = .76;
  if (p < s) return c;
  float d = 1. - s, np = 1. - d * d / (p + d - s);
  c *= np / p;
  float g = 1. - 1. / (.15 * (p - np) + 1.);
  return mix(c, vec3(np), g);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main() {
  vec2 c = gl_FragCoord.xy; vec4 s = at(c);
  vec3 halo = vec3(0); float w = 0., turn = hash(c) * 6.283;
  for (int i = 1; i <= 90; i++) {
    float f = float(i) / 90., r = f * f * .085 * uRes.y, a = float(i) * 2.39996 + turn, k = exp(-3.2 * f);
    halo += k * bright(at(c + r * vec2(cos(a), sin(a))).rgb); w += k;
  }
  halo *= uBloom / w;
  vec3 v = tone((s.rgb + halo) * uExposure);
  vec3 srgb = mix(12.92 * v, 1.055 * pow(max(v, 0.), vec3(1. / 2.4)) - .055, step(.0031308, v));
  srgb += (hash(c + 7.) - .5) / 255.;
  if (uLayer != 1) { o = vec4(srgb, 1); return; }
  // Creature on its own: the colour is stored without the see-through part mixed in, as image files expect.
  float a = clamp(max(s.a, max(halo.r, max(halo.g, halo.b)) * uExposure), 0., 1.);
  vec3 u = tone((s.rgb + halo) * uExposure / max(a, .001));
  u = mix(12.92 * u, 1.055 * pow(max(u, 0.), vec3(1. / 2.4)) - .055, step(.0031308, u));
  o = vec4(clamp(u, 0., 1.), a);
}
