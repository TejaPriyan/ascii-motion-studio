/** GLSL ES 3.00 sources for the glyph pass and the effect passes. */

export const VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
const vec3 LUMA = vec3(0.299, 0.587, 0.114);

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash31(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash21(vec2(i, 3.7)), hash21(vec2(i + 1.0, 3.7)), f);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

export const GLYPHS = `${HEAD}
uniform highp sampler2D uGrid;
uniform sampler2D uAtlas;
uniform vec2 uOutSize;
uniform vec4 uRect;       // content x, y, width, height in pixels from the top-left
uniform vec2 uGridSize;
uniform vec2 uAtlasPitch; // one atlas slot, in texels
uniform vec2 uAtlasGlyph; // glyph area inside a slot
uniform vec2 uAtlasSize;
uniform vec3 uBg;
uniform float uBackdrop;
uniform float uTransparent;

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uOutSize;
  vec2 local = (px - uRect.xy) / uRect.zw;
  if (local.x < 0.0 || local.y < 0.0 || local.x >= 1.0 || local.y >= 1.0) {
    fragColor = uTransparent > 0.5 ? vec4(0.0) : vec4(uBg, 1.0);
    return;
  }
  vec2 g = local * uGridSize;
  vec2 cell = min(floor(g), uGridSize - 1.0);
  vec2 f = g - cell;
  vec4 data = texelFetch(uGrid, ivec2(cell), 0);
  int index = int(data.a * 255.0 + 0.5);
  vec2 slot = vec2(float(index % 16), float(index / 16));
  vec2 at = slot * uAtlasPitch + 1.0 + f * uAtlasGlyph;
  float cover = texture(uAtlas, at / uAtlasSize).a;
  if (uTransparent > 0.5) {
    float a = cover + uBackdrop * (1.0 - cover);
    fragColor = vec4(data.rgb * a, a);
  } else {
    fragColor = vec4(mix(mix(uBg, data.rgb, uBackdrop), data.rgb, cover), 1.0);
  }
}`;

export const GEOMETRY = `${HEAD}
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec3 uBg;
uniform float uTransparent;
uniform vec2 uZoom;
uniform vec2 uShake;
uniform vec2 uDrift;
uniform vec2 uWave;
uniform vec2 uRipple;
uniform vec2 uGlitch;
uniform vec2 uVhs;
uniform vec2 uInterf;

void main() {
  vec2 uv = vUv;

  float zoom = 1.0 + uZoom.x * 0.14 * pow(0.5 + 0.5 * sin(uZoom.y * 5.0), 2.0);
  uv = (uv - 0.5) / zoom + 0.5;
  uv += uShake;
  if (uDrift.x != 0.0) uv.x = fract(uv.x + uDrift.x);
  if (uDrift.y != 0.0) uv.y = fract(uv.y + uDrift.y);

  if (uWave.x > 0.0) {
    uv.x += uWave.x * 0.028 * sin(uv.y * 17.0 + uWave.y * 4.0);
    uv.y += uWave.x * 0.008 * sin(uv.x * 13.0 + uWave.y * 3.1);
  }

  if (uRipple.x > 0.0) {
    float aspect = uRes.x / uRes.y;
    vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
    float r = length(c);
    float push = sin(r * 48.0 - uRipple.y * 9.0) * exp(-r * 2.2) * uRipple.x * 0.022;
    uv += (c / max(r, 0.0001)) * push / vec2(aspect, 1.0);
  }

  float tear = 0.0;
  if (uGlitch.x > 0.0) {
    float tick = floor(uGlitch.y * 9.0);
    float burst = step(1.0 - uGlitch.x * 0.6 - 0.1, hash21(vec2(tick, 7.0)));
    float bands = 8.0 + floor(hash21(vec2(tick, 1.0)) * 26.0);
    float band = floor(uv.y * bands);
    if (hash21(vec2(band, tick)) < uGlitch.x * (0.22 + 0.4 * burst)) {
      float shift = (hash21(vec2(band, tick + 3.0)) - 0.5) * 0.26 * uGlitch.x;
      uv.x += shift;
      tear = 0.012 * uGlitch.x + abs(shift) * 0.12;
    }
    vec2 block = floor(uv * vec2(11.0, 21.0));
    if (burst > 0.5 && hash21(block + tick) < uGlitch.x * 0.07) {
      uv += (vec2(hash21(block + 1.3), hash21(block + 2.9)) - 0.5) * 0.12;
    }
  }

  if (uVhs.x > 0.0) {
    uv.x += sin(uv.y * 210.0 + uVhs.y * 31.0) * 0.0011 * uVhs.x
          + (noise1(uv.y * 55.0 + uVhs.y * 8.0) - 0.5) * 0.007 * uVhs.x;
    float line = 1.0 - fract(uVhs.y * 0.17);
    float track = smoothstep(0.07, 0.0, abs(uv.y - line));
    uv.x += track * uVhs.x * 0.03 * (0.4 + sin(uv.y * 260.0 + uVhs.y * 40.0));
    if (uv.y < 0.045) uv.x += (0.045 - uv.y) * uVhs.x * (1.2 + 0.6 * sin(uVhs.y * 19.0));
  }

  if (uInterf.x > 0.0) {
    float tick = floor(uInterf.y * 15.0);
    float line = floor(uv.y * uRes.y / 3.0);
    float zone = step(0.72, noise1(uv.y * 11.0 - uInterf.y * 6.0));
    uv.x += (hash21(vec2(line, tick)) - 0.5) * 0.018 * uInterf.x * zone;
  }

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = uTransparent > 0.5 ? vec4(0.0) : vec4(uBg, 1.0);
  } else {
    vec4 c = texture(uTex, uv);
    if (tear > 0.0) {
      c.r = texture(uTex, uv + vec2(tear, 0.0)).r;
      c.b = texture(uTex, uv - vec2(tear, 0.0)).b;
      c.a = max(c.a, max(c.r, c.b));
    }
    fragColor = c;
  }
}`;

export const DATAMOSH = `${HEAD}
uniform sampler2D uTex;
uniform sampler2D uPrev;
uniform vec2 uMosh;
uniform float uHasPrev;

void main() {
  vec4 current = texture(uTex, vUv);
  if (uHasPrev < 0.5) { fragColor = current; return; }
  vec2 block = floor(vUv * vec2(18.0, 30.0));
  float tick = floor(uMosh.y * 3.0);
  float region = noise2(block * 0.23 + tick * 0.71);
  float pick = hash31(vec3(block, tick));
  if (region > 1.0 - uMosh.x * 0.68 && pick < 0.45 + uMosh.x * 0.45) {
    float beat = floor(uMosh.y * 1.7);
    vec2 motion = vec2(hash31(vec3(block * 0.37, beat)), hash31(vec3(block * 0.37 + 9.0, beat))) - 0.5;
    motion = motion * 0.03 * uMosh.x + vec2(0.0, 0.004 * uMosh.x);
    fragColor = mix(texture(uPrev, vUv + motion), current, 0.035);
  } else {
    fragColor = current;
  }
}`;

export const COLOR = `${HEAD}
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uSplit;
uniform vec2 uChroma;
uniform vec2 uShift;
uniform vec2 uCWave;
uniform vec3 uWaveA;
uniform vec3 uWaveB;
uniform vec2 uNeon;
uniform vec3 uNeonA;
uniform vec3 uNeonB;
uniform vec2 uVhs;

vec3 hueRotate(vec3 c, float angle) {
  const vec3 k = vec3(0.57735);
  float ca = cos(angle);
  return c * ca + cross(k, c) * sin(angle) + k * dot(k, c) * (1.0 - ca);
}

vec4 splitSample(vec2 uv) {
  vec2 offset = vec2(0.0);
  if (uSplit.x > 0.0) {
    float jump = (hash21(vec2(floor(uSplit.y * 12.0), 3.0)) - 0.5)
               * step(0.78, hash21(vec2(floor(uSplit.y * 7.0), 5.0)));
    offset.x = uSplit.x * (0.008 + 0.004 * sin(uSplit.y * 3.0) + 0.018 * jump);
  }
  if (uChroma.x > 0.0) {
    vec2 dir = uv - 0.5;
    float breathe = 1.0 + 0.25 * sin(uChroma.y * 2.0);
    offset += (dir * dot(dir, dir) * 0.1 + dir * 0.007) * uChroma.x * breathe;
  }
  vec4 g = texture(uTex, uv);
  if (offset == vec2(0.0)) return g;
  vec4 r = texture(uTex, uv + offset);
  vec4 b = texture(uTex, uv - offset);
  return vec4(r.r, g.g, b.b, max(max(r.a, g.a), b.a));
}

void main() {
  vec4 c = splitSample(vUv);

  if (uVhs.x > 0.0) {
    vec3 acc = vec3(0.0);
    float reach = (1.0 + uVhs.x * 3.0) * max(1.0, uRes.x / 720.0);
    for (int i = -3; i <= 3; i++) {
      acc += splitSample(vUv + vec2((float(i) * reach + 3.0 * uVhs.x) / uRes.x, 0.0)).rgb;
    }
    acc /= 7.0;
    vec3 chroma = acc - dot(acc, LUMA);
    vec3 soft = vec3(dot(c.rgb, LUMA)) * 0.75 + dot(acc, LUMA) * 0.25 + chroma * 0.95;
    c.rgb = mix(c.rgb, soft, min(1.0, uVhs.x) * 0.85);
    c.rgb = mix(c.rgb, c.rgb * vec3(1.08, 0.97, 0.92) + 0.018, min(1.0, uVhs.x) * 0.7);
    c.a = max(c.a, max(c.r, max(c.g, c.b)));
  }

  if (uShift.x > 0.0) {
    c.rgb = mix(c.rgb, clamp(hueRotate(c.rgb, uShift.y * 1.8), 0.0, 1.0), min(1.0, uShift.x));
  }

  if (uCWave.x > 0.0) {
    float phase = (vUv.x * 0.7 + (1.0 - vUv.y)) * 7.0 - uCWave.y * 3.0;
    vec3 tint = mix(uWaveA, uWaveB, 0.5 + 0.5 * sin(phase * 0.5));
    float band = 0.5 + 0.5 * sin(phase);
    float peak = max(c.r, max(c.g, c.b));
    c.rgb = mix(c.rgb, tint * peak * 1.3, min(1.0, uCWave.x * (0.35 + 0.95 * band)));
  }

  if (uNeon.x > 0.0) {
    float amount = min(1.0, uNeon.x);
    float grey = dot(c.rgb, LUMA);
    vec3 vivid = max(vec3(0.0), mix(vec3(grey), c.rgb, 1.0 + 1.3 * amount));
    float band = 0.5 + 0.5 * sin(vUv.y * 4.0 + vUv.x * 2.5 + uNeon.y * 1.6);
    float peak = max(c.r, max(c.g, c.b));
    c.rgb = mix(vivid, mix(uNeonA, uNeonB, band) * peak * 1.4, amount * 0.65);
    c.rgb = pow(clamp(c.rgb, 0.0, 1.0), vec3(1.0 - 0.25 * amount));
  }

  fragColor = clamp(c, 0.0, 1.0);
}`;

export const BRIGHT = `${HEAD}
uniform sampler2D uTex;
uniform vec2 uTexel;
void main() {
  vec3 c = 0.25 * (
    texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb +
    texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb +
    texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb +
    texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb);
  float peak = max(c.r, max(c.g, c.b));
  fragColor = vec4(c * smoothstep(0.04, 0.5, peak), 1.0);
}`;

export const BLUR = `${HEAD}
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 c = texture(uTex, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDir * float(i) * 1.4;
    c += (texture(uTex, vUv + o).rgb + texture(uTex, vUv - o).rgb) * w[i];
  }
  fragColor = vec4(c, 1.0);
}`;

export const FINAL = `${HEAD}
uniform sampler2D uTex;
uniform sampler2D uGlowTex;
uniform vec2 uRes;
uniform float uTransparent;
uniform float uGlow;
uniform vec3 uGlowTint;
uniform float uGlowSplit;
uniform vec2 uScan;
uniform vec2 uNoise;
uniform vec2 uFlicker;
uniform vec2 uInterf;
uniform vec2 uVhs;

void main() {
  vec4 c = texture(uTex, vUv);

  if (uGlow > 0.0) {
    vec2 off = vec2(uGlowSplit * (uRes.y / 1080.0) / uRes.x, 0.0);
    vec3 glow;
    glow.r = texture(uGlowTex, vUv + off).r;
    glow.g = texture(uGlowTex, vUv).g;
    glow.b = texture(uGlowTex, vUv - off).b;
    glow = clamp(glow * uGlowTint * uGlow * 1.8, 0.0, 1.0);
    c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - glow);
  }

  if (uScan.x > 0.0) {
    float lineHeight = max(3.0, floor(uRes.y / 270.0));
    float y = (vUv.y * uRes.y) / lineHeight + uScan.y * 5.0;
    c.rgb *= 1.0 - min(1.0, uScan.x) * 0.62 * (0.5 + 0.5 * cos(y * 6.28318));
    float sweep = smoothstep(0.09, 0.0, abs(fract(vUv.y + uScan.y * 0.14) - 0.5));
    c.rgb += c.rgb * sweep * 0.45 * uScan.x;
  }

  if (uNoise.x > 0.0) {
    float grain = max(1.0, floor(uRes.y / 640.0));
    float n = hash31(vec3(floor(vUv * uRes / grain), mod(floor(uNoise.y * 24.0), 1024.0))) - 0.5;
    c.rgb += n * uNoise.x * 0.5;
  }

  if (uFlicker.x > 0.0) {
    c.rgb *= 1.0 + (hash21(vec2(floor(uFlicker.y * 20.0), 11.0)) - 0.62) * uFlicker.x * 0.5;
  }

  if (uInterf.x > 0.0) {
    float bar = sin(vUv.y * 9.0 - uInterf.y * 5.0);
    c.rgb *= 1.0 + smoothstep(0.65, 1.0, bar) * 0.5 * uInterf.x - smoothstep(0.55, 1.0, -bar) * 0.3 * uInterf.x;
    float line = floor(vUv.y * uRes.y / 2.0);
    float hit = step(0.996 - uInterf.x * 0.012, hash31(vec3(line, mod(floor(uInterf.y * 20.0), 1024.0), 5.0)));
    c.rgb += hit * step(0.35, hash21(vec2(floor(vUv.x * uRes.x / 3.0), line))) * uInterf.x * 0.75;
  }

  if (uVhs.x > 0.0) {
    float band = smoothstep(0.075, 0.0, vUv.y);
    float n = hash31(vec3(floor(vUv * uRes / vec2(4.0, 2.0)), mod(floor(uVhs.y * 30.0), 1024.0)));
    c.rgb += band * step(0.78, n) * uVhs.x * 0.65;
    c.rgb += (n - 0.5) * 0.06 * uVhs.x;
  }

  c.rgb = clamp(c.rgb, 0.0, 1.0);
  c.a = uTransparent > 0.5 ? max(c.a, max(c.r, max(c.g, c.b))) : 1.0;
  fragColor = c;
}`;
