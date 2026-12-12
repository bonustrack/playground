import { BEHIND_FACE, LAYERS, underneath, type AssetSpec, type Vec2 } from './assets';
import { createBackground, type Composite } from './background';
import type { Pose } from './face';
import { createFingerLight } from './finger';
import { createBeard, garmentTops } from './fit';
import type { Lighting } from './lighting';
import { bodyAnchor, buildMesh, placeBody, placeMesh, residualBuffer, type BodyFrame, type Mesh } from './mesh';
import { rampOf, slotOf, tintOf, TINT_CONTRAST, type HairColor, type FilterId } from './settings';

const VERTEX = `#version 300 es
in vec2 position;
in vec2 coord;
in float fade;
in float clip;
uniform vec2 size;
uniform vec2 offset;
out vec2 uv;
out float alpha;
out float clipped;
void main() {
  uv = coord;
  alpha = fade;
  clipped = clip;
  vec2 clip = (position + offset) / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D image;
uniform sampler2D person;
uniform sampler2D hair;
uniform sampler2D field;
uniform sampler2D detail;
uniform float layer;
uniform highp vec2 mouth[8];
uniform vec3 roots;
uniform highp vec4 receiver;
uniform highp vec3 chin;
uniform float contact;
uniform vec4 optics;
uniform highp vec3 palms[4];
uniform sampler2D frame;
uniform highp vec3 hairX;
uniform highp vec3 hairY;
uniform highp float reach;
uniform vec4 under;
uniform vec3 strandTone;
uniform float reveal;
uniform highp vec3 side;
uniform vec4 lighting;
uniform float clipping;
uniform highp vec2 size;
uniform float shadow;
uniform highp vec4 lipContact;
uniform float blur;
uniform float opacity;
uniform float tint;
uniform float skin;
uniform float uncover;
uniform vec3 skinTone;
uniform float lean;
uniform float profile[16];
uniform float flatten;
uniform vec3 ears;
uniform highp vec3 headX;
uniform vec2 range;
uniform vec3 low;
uniform vec3 mid;
uniform vec3 high;
uniform vec3 light;
uniform float contrast;
in vec2 uv;
in float alpha;
in float clipped;
out vec4 color;
const vec2 RING[16] = vec2[16](
  vec2(0.5, 0.0), vec2(0.354, 0.354), vec2(0.0, 0.5), vec2(-0.354, 0.354), vec2(-0.5, 0.0), vec2(-0.354, -0.354), vec2(0.0, -0.5), vec2(0.354, -0.354),
  vec2(0.924, 0.383), vec2(0.383, 0.924), vec2(-0.383, 0.924), vec2(-0.924, 0.383), vec2(-0.924, -0.383), vec2(-0.383, -0.924), vec2(0.383, -0.924), vec2(0.924, -0.383)
);
float strandsAt(highp vec2 at) {
  return at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 ? 0.0 : texture(hair, at).r;
}
vec3 chroma(vec3 c) {
  return vec3(c / (c.r + c.g + c.b + 0.02));
}
float undertone(vec3 c) {
  vec3 hue = chroma(c);
  float top = distance(hue, chroma(under.rgb));
  float level = dot(c, vec3(0.299, 0.587, 0.114)) / max(dot(under.rgb, vec3(0.299, 0.587, 0.114)), 0.02);
  return under.a * (1.0 - smoothstep(0.025, 0.05, top)) * smoothstep(0.015, 0.04, distance(hue, chroma(strandTone)) - top) * smoothstep(0.3, 0.45, level) * (1.0 - smoothstep(1.5, 1.9, level));
}
float matte(highp vec2 px, highp vec2 at, float p, out vec3 tone) {
  highp mat2 toHair = mat2(hairX.x, hairY.x, hairX.y, hairY.y);
  float lo = p;
  float hi = p;
  for (int k = 8; k < 16; k += 2) {
    float m = strandsAt(at + toHair * (RING[k] * reach));
    lo = min(lo, m);
    hi = max(hi, m);
  }
  tone = vec3(0.0);
  if (hi < 0.05) return 0.0;
  highp vec2 uvPx = px / size;
  vec3 pixel = texture(frame, uvPx).rgb;
  tone = pixel;
  highp vec2 nudge = vec2(1.1) / size;
  vec3 soft = (texture(frame, uvPx + nudge).rgb + texture(frame, uvPx - nudge).rgb + texture(frame, uvPx + vec2(nudge.x, -nudge.y)).rgb + texture(frame, uvPx - vec2(nudge.x, -nudge.y)).rgb) * 0.25;
  vec3 probe = mix(pixel, soft, 0.7);
  if (lo > 0.95) return 1.0 - undertone(probe);
  vec3 taps[8];
  float masks[8];
  float fw = 0.0;
  float bw = 0.0;
  for (int k = 0; k < 8; k++) {
    highp vec2 d = RING[k + 8] * reach;
    float m = strandsAt(at + toHair * d);
    taps[k] = texture(frame, (px + d) / size).rgb;
    masks[k] = m;
    fw += step(0.7, m);
    bw += step(m, 0.2);
  }
  float prior = smoothstep(0.3, 0.72, p);
  if (fw < 1.0) return prior * 0.5 * fw;
  if (bw < 1.0) return prior * (1.0 - undertone(probe));
  vec3 fore = vec3(0.0);
  float fsum = 0.0;
  for (int k = 0; k < 8; k++) {
    float w = smoothstep(0.7, 0.95, masks[k]);
    fore += taps[k] * w;
    fsum += w;
  }
  fore /= max(fsum, 0.001);
  float spread = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 off = taps[k] - fore;
    spread += smoothstep(0.7, 0.95, masks[k]) * dot(off, off);
  }
  spread = sqrt(spread / max(fsum, 0.001));
  float best = 1.0;
  float t = prior;
  vec3 back = pixel;
  for (int j = 0; j < 8; j++) {
    if (masks[j] > 0.2) continue;
    vec3 span = fore - taps[j];
    float length2 = dot(span, span);
    if (length2 < 0.004) continue;
    float k = clamp(dot(probe - taps[j], span) / length2, 0.0, 1.0);
    vec3 miss = probe - taps[j] - k * span;
    float cost = dot(miss, miss);
    if (cost < best) {
      best = cost;
      t = k;
      back = taps[j];
    }
  }
  vec3 span = fore - back;
  float length2 = dot(span, span);
  float sure = smoothstep(0.004, 0.03, length2) * (1.0 - smoothstep(0.004, 0.02, best));
  float to = max(0.45, 1.0 - 1.5 * spread / sqrt(max(length2, 0.0001)));
  float a = smoothstep(0.1, to, t);
  vec3 clean = mix(fore, clamp((probe - (1.0 - t) * back) / max(t, 0.01), 0.0, 1.0), smoothstep(0.3, 0.8, t));
  tone = mix(pixel, clean, sure);
  return mix(prior, a, sure * mix(0.45, 0.9, abs(2.0 * p - 1.0))) * mix(smoothstep(0.25, 0.55, p), smoothstep(0.1, 0.42, p), sure);
}
float skinness(vec3 c) {
  float total = c.r + c.g + c.b + 0.001;
  float toneTotal = skinTone.r + skinTone.g + skinTone.b + 0.001;
  float hue = abs(c.r / total - skinTone.r / toneTotal) + abs(c.g / total - skinTone.g / toneTotal);
  float level = dot(c, vec3(0.299, 0.587, 0.114)) / max(dot(skinTone, vec3(0.299, 0.587, 0.114)), 0.02);
  return (1.0 - smoothstep(0.03, 0.06, hue)) * smoothstep(0.5, 0.7, level) * (1.0 - smoothstep(1.5, 1.8, level));
}
vec3 skinBlend(highp vec2 px, highp vec2 at, vec3 dome) {
  float zone = smoothstep(-1.14, -0.78, at.y * 9.0 - 3.0);
  if (zone <= 0.0) return dome;
  vec3 sum = vec3(0.0);
  float found = 0.0;
  for (int k = 0; k < 16; k++) {
    vec3 c = texture(frame, (px + RING[k] * min(3.5, reach)) / size).rgb;
    float w = skinness(c) * smoothstep(0.55, 0.85, length(c) / max(length(skinTone), 0.01));
    sum += c * w;
    found += w;
  }
  return found > 0.5 ? mix(dome, sum / found, min(found / 10.0, 0.8) * zone) : dome;
}
void main() {
  float keep = 1.0;
  if (clipping > 0.0 && clipped > 0.0) {
    float inside = texture(person, vec2(gl_FragCoord.x / size.x, 1.0 - gl_FragCoord.y / size.y)).a;
    keep = mix(1.0, smoothstep(0.08, 0.7, inside), clipped);
  }
  highp vec3 spot = vec3(gl_FragCoord.x, size.y - gl_FragCoord.y, 1.0);
  highp vec2 at = vec2(dot(hairX, spot), dot(hairY, spot));
  float hairAlpha = 0.0;
  vec3 hairTone = vec3(0.0);
  if (reveal > 0.0) {
    vec2 strands = at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 ? vec2(0.0) : texture(hair, at).rg;
    if (reveal < 1.5) keep *= strands.g;
    else if (reach > 0.0) hairAlpha = matte(spot.xy, at, strands.r, hairTone);
    else keep *= 1.0 - smoothstep(0.2, 0.6, strands.r);
  }
  if (lipContact.w > 0.0 && uv.y < 0.2) {
    highp float edge = dot(lipContact.xyz, spot);
    keep *= smoothstep(-0.8, 0.8, edge);
  }
  for (int hand = 0; hand < 4; hand += 2) {
    highp vec3 wrist = palms[hand];
    if (wrist.z <= 0.0) continue;
    highp vec3 tip = palms[hand + 1];
    highp vec2 axis = tip.xy - wrist.xy;
    highp float t = clamp(dot(spot.xy - wrist.xy, axis) / max(dot(axis, axis), 0.1), 0.0, 1.0);
    float radius = distance(spot.xy, wrist.xy + axis * t) / wrist.z;
    if (radius >= 1.15) continue;
    vec3 palm = texture(frame, (wrist.xy + 0.46 * axis) / size).rgb;
    vec3 c = texture(frame, spot.xy / size).rgb;
    float matchColor = 1.0 - smoothstep(0.045, 0.12, distance(chroma(c), chroma(palm)));
    keep *= 1.0 - tip.z * matchColor * (1.0 - smoothstep(0.68, 1.15, radius));
  }
  if (roots.x > 0.0) {
    highp float outside = -1000.0;
    for (int i = 0; i < 8; i++) {
      highp vec2 edge = mouth[(i + 1) % 8] - mouth[i];
      outside = max(outside, dot(spot.xy - mouth[i], vec2(edge.y, -edge.x)) / max(length(edge), 0.1));
    }
    keep *= smoothstep(-0.8, 1.3, outside);
    if (roots.y > 0.0) keep *= max(smoothstep(roots.z - 0.06, roots.z + 0.04, abs(uv.x - 0.5)), smoothstep(roots.y - 0.035, roots.y + 0.02, uv.y));
  }
  if (shadow > 0.0) {
    vec2 local = (spot.xy - receiver.xy) / receiver.zw;
    float surface = 1.0 - smoothstep(0.88, 1.03, dot(local, local));
    if (contact == 2.0) surface *= 1.0 - smoothstep(-0.12, 0.3, local.y);
    if (contact == 3.0) surface = smoothstep(1.1, 1.6, local.y) * texture(person, spot.xy / size).a;
    float density = textureLod(image, uv, blur).a;
    float a = density * alpha * shadow * opacity * keep * surface * (1.0 - hairAlpha);
    color = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  vec4 texel = texture(image, uv, lighting.z);
  if (layer == 3.0 && uv.y < 0.1) {
    vec2 collar = (uv - vec2(0.333, -0.015)) / vec2(0.334, 0.18);
    vec4 inset = texture(detail, clamp(collar, 0.0, 1.0));
    float edge = smoothstep(0.18, 0.34, abs(collar.x - 0.5));
    texel += (1.0 - texel.a) * inset * edge;
  }
  if (layer == 4.0 && uv.y > 0.69) {
    vec2 visor = vec2(uv.x, (uv.y - 0.69) / 0.31);
    vec4 fabric = texture(detail, visor);
    texel = mix(texel, fabric, fabric.a * smoothstep(0.75, 0.9, uv.y) * (0.45 + 0.45 * optics.y));
  }
  if (layer == 1.0) {
    texel = texture(detail, vec2(uv.x, max(0.0, (uv.y - 0.19) / 0.81)), lighting.z);
    keep *= smoothstep(0.19, 0.29, uv.y);
  }
  if (layer == 2.0) keep *= 1.0 - smoothstep(0.35, 0.53, uv.y) * smoothstep(0.12, 0.9, texture(person, spot.xy / size).a);
  vec3 rgb = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  if (lipContact.w > 0.0 && uv.y < 0.2) {
    highp float edge = max(0.0, dot(lipContact.xyz, spot));
    rgb *= 1.0 - 0.3 * exp(-edge / max(0.04 * lipContact.w, 0.5));
  }
  if (optics.x > 0.0) {
    vec2 lens = abs(vec2(abs(uv.x - 0.5) - 0.257, uv.y - 0.51)) / vec2(0.191, 0.46);
    float r = optics.x == 1.0 ? length(lens) : pow(dot(lens * lens, lens * lens), 0.25);
    float inside = 1.0 - smoothstep(0.9, 1.02, r);
    vec2 lookup = uv * vec2(0.79, 0.7) + vec2(0.105, 0.15) + optics.zy * 0.13;
    vec3 reflected = texture(detail, lookup).rgb * optics.w;
    if (optics.x > 2.0) {
      texel.a *= 1.0 - inside * clamp(0.16 * light.g, 0.1, 0.24);
      rgb += reflected * inside * 0.07;
    } else {
      float glass = inside * (1.0 - texel.a);
      float density = texel.a + glass * 0.068;
      rgb = (texel.rgb + glass * (vec3(0.007, 0.009, 0.011) + 0.05 * reflected)) / max(0.001, density);
      texel.a = density;
    }
  }
  if (ears.x > 0.0) {
    float temple = (1.0 - smoothstep(ears.x - 0.04, ears.x, min(uv.x, 1.0 - uv.x))) * smoothstep(ears.y - 0.06, ears.y, uv.y);
    keep *= 1.0 - temple * smoothstep(-0.18, 0.28, ears.z * sign(uv.x - 0.5));
  }
  if (skin > 0.0) {
    float bin = clamp(uv.x * 16.0 - 0.5, 0.0, 15.0);
    int left = int(floor(bin));
    float across = mix(profile[left], profile[min(left + 1, 15)], fract(bin));
    float s = max(dot(rgb, vec3(0.299, 0.587, 0.114)), 0.001) / range.x * pow(range.x / max(across, 0.05), flatten * (1.0 - smoothstep(0.52, 0.62, uv.y)));
    float t = clamp(dot(headX, spot), -1.0, 1.0);
    vec3 base = texture(field, clamp(at, 0.0, 1.0)).rgb * (1.0 + lean * t);
    vec2 hotspot = (uv - vec2(0.5 + side.z * 0.45, 0.22 - lighting.y * 0.3)) * vec2(3.4, 5.0);
    float shine = exp(-dot(hotspot, hotspot));
    rgb = min(base * (1.0 + clamp(s - 1.0, -0.28, 0.14) * 0.72 + range.y * shine), vec3(1.0));
    if (reach > 0.0) {
      highp vec2 near = vec2(1.0) / size;
      highp vec2 here = spot.xy / size;
      vec3 seen = (texture(frame, here).rgb * 2.0 + texture(frame, here + near).rgb + texture(frame, here - near).rgb + texture(frame, here + vec2(near.x, -near.y)).rgb + texture(frame, here - vec2(near.x, -near.y)).rgb) / 6.0;
      float total = seen.r + seen.g + seen.b + 0.001;
      float toneTotal = skinTone.r + skinTone.g + skinTone.b + 0.001;
      float level = dot(seen, vec3(0.299, 0.587, 0.114)) / max(dot(skinTone, vec3(0.299, 0.587, 0.114)), 0.02);
      float bare = (1.0 - smoothstep(0.02, 0.04, abs(seen.r / total - skinTone.r / toneTotal) + abs(seen.g / total - skinTone.g / toneTotal))) * smoothstep(0.7, 0.85, level) * (1.0 - smoothstep(1.4, 1.7, level));
      float join = smoothstep(-1.18, -0.58, at.y * 9.0 - 3.0);
      rgb = mix(skinBlend(spot.xy, at, rgb), seen, join * bare);
      keep *= 1.0 - join * bare * (1.0 - uncover * 0.2);
    }
  } else if (tint > 0.0) {
    float l = 0.5 + (clamp((dot(rgb, vec3(0.299, 0.587, 0.114)) - range.x) / max(range.y - range.x, 0.01), 0.0, 1.0) - 0.5) * contrast;
    vec3 ramp = l < 0.5 ? mix(low, mid, l * 2.0) : mix(mid, high, l * 2.0 - 1.0);
    rgb = mix(rgb, ramp, tint * (0.82 - 0.16 * smoothstep(0.72, 0.94, l)));
  }
  if (contact == 4.0) {
    vec2 jaw = (spot.xy - chin.xy) / chin.z;
    jaw.x += side.z * 0.14;
    float distanceToJaw = length(jaw * vec2(1.0, 1.28) + vec2(0.0, 0.83));
    rgb *= 1.0 - 0.21 * (1.0 - smoothstep(0.74, 1.24, distanceToJaw));
  }
  float a = texel.a * alpha * opacity * keep;
  float shade = 1.0 + side.z * clamp((spot.x - side.x) / max(side.y, 1.0), -1.0, 1.0);
  shade += lighting.y * (0.5 - uv.y);
  vec3 gain = mix(vec3(1.0), light * light * max(shade, 0.5), lighting.x);
  vec3 lit = sqrt(max(rgb * rgb * gain, vec3(0.0)));
  lit *= 1.0 - lighting.w * smoothstep(0.7, 1.0, max(lit.r, max(lit.g, lit.b)));
  color = vec4(mix(lit, hairTone, hairAlpha) * a, a);
}`;

const LINING_FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D image;
uniform sampler2D inside;
uniform sampler2D person;
uniform highp vec2 size;
uniform float masked;
uniform vec3 rim;
uniform vec4 area;
uniform vec2 tile;
uniform vec4 hole;
uniform float shade;
uniform vec3 light;
uniform float opacity;
uniform float turn;
uniform float photographed;
in vec2 uv;
out vec4 color;
float wave(float t) {
  return 1.0 - abs(fract(t * 0.5) * 2.0 - 1.0);
}
void main() {
  vec2 spot = (uv - hole.xy) / hole.zw;
  float far = smoothstep(0.12, 0.4, abs(turn)) * smoothstep(0.0, 0.45, -spot.x * sign(turn));
  float reach = length(spot);
  float edge = (1.0 - reach) * length(spot * rim.xy) / max(reach, 0.001) / rim.z;
  float band = 1.0 - smoothstep(0.03, 0.12, edge);
  float upper = (1.0 - smoothstep(-0.45, 0.05, spot.y)) * smoothstep(0.3, 0.6, abs(spot.x)) * (1.0 - smoothstep(0.18, 0.32, edge));
  float back = masked > 0.0 ? 1.0 - smoothstep(0.3, 0.85, texture(person, vec2(gl_FragCoord.x / size.x, 1.0 - gl_FragCoord.y / size.y)).a) : 1.0;
  float cover = max(max(band, upper), max(back, far));
  float a = smoothstep(0.3, 0.7, texture(inside, uv).r) * (1.0 - smoothstep(0.5, 0.85, spot.y)) * cover * opacity;
  if (a <= 0.004) discard;
  vec2 sampleAt = photographed > 0.5 ? vec2(0.5, 0.44) + spot * vec2(0.39, 0.36) : area.xy + area.zw * vec2(wave(uv.x / tile.x + 0.5), wave(uv.y / tile.y));
  vec4 texel = texture(image, sampleAt, 1.0);
  vec3 rgb = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  rgb *= mix(shade * mix(0.55, 1.0, smoothstep(0.7, 1.1, reach)), 0.9, far) * light;
  color = vec4(rgb * a, a);
}`;

const SHAPE_FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D image;
uniform sampler2D inside;
in vec2 uv;
in float alpha;
in float clipped;
out vec4 color;
void main() {
  color = vec4(0.0, 0.0, 0.0, max(texture(image, uv).a, texture(inside, uv).r) * alpha);
}`;

const GUARD_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 uv;
in float alpha;
in float clipped;
out vec4 color;
void main() {
  color = vec4(0.0, 0.0, 0.0, alpha);
}`;

const rgb = (hex: string): [number, number, number] => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

const rampCache = new Map<HairColor, Float32Array | null>();

function rampFor(color: HairColor): Float32Array | null {
  if (!rampCache.has(color)) {
    const stops = rampOf(color);
    rampCache.set(color, stops ? new Float32Array(stops.flatMap((stop) => rgb(stop))) : null);
  }
  return rampCache.get(color) ?? null;
}

export const GUARD = [127, 234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454, 356, 300, 293, 334, 296, 336, 9, 107, 66, 105, 63, 70];

const FACE = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const PROFILE = [...FACE, 1, 4, 5, 195, 197, 6, 168, 98, 327, 2, 94, 19, 129, 358, 49, 279, 48, 278, 64, 294];

function hull(points: ArrayLike<number>, list: readonly number[], out: number[]): number {
  const order = [...list].sort((p, q) => at(points, p * 3) - at(points, q * 3) || at(points, p * 3 + 1) - at(points, q * 3 + 1));
  const cross = (o: number, a: number, b: number): number =>
    (at(points, a * 3) - at(points, o * 3)) * (at(points, b * 3 + 1) - at(points, o * 3 + 1)) - (at(points, a * 3 + 1) - at(points, o * 3 + 1)) * (at(points, b * 3) - at(points, o * 3));
  const chain: number[] = [];
  for (const pass of [order, [...order].reverse()]) {
    const start = chain.length;
    for (const index of pass) {
      while (chain.length >= start + 2 && cross(chain[chain.length - 2] ?? 0, chain[chain.length - 1] ?? 0, index) <= 0) chain.pop();
      chain.push(index);
    }
    chain.pop();
  }
  chain.forEach((index, i) => (out[i] = index));
  return chain.length;
}

const FIT_RANGE = [0.65, 1.6] as const;
const FIT_GUESS = 0.85;
const FIT_RATE = 0.15;
const RISE_SLOPE = 1.3;
const RISE_MARGIN = 0.2;

const solidAt = (person: ImageData, x: number, y: number): boolean => at(person.data, (y * person.width + x) * 4 + 3) >= 128;

function shoulders(pose: Pose, person: ImageData, width: number, height: number, rows: readonly Vec2[], lift: number): number | null {
  const [hx, hy] = bodyAnchor(pose);
  const sx = person.width / width;
  const sy = person.height / height;
  const column = Math.round(hx * sx);
  let widest: number | null = null;
  for (const [row, half] of rows) {
    const y = Math.round((hy + pose.scale * (row - lift)) * sy);
    if (y < 0 || y >= person.height - 1 || column < 0 || column >= person.width || !solidAt(person, column, y)) continue;
    let left = column;
    let right = column;
    while (left > 0 && solidAt(person, left - 1, y)) left--;
    while (right < person.width - 1 && solidAt(person, right + 1, y)) right++;
    widest = Math.max(widest ?? 0, (Math.max(column - left, right - column) + 0.5) / sx / (pose.scale * half));
  }
  return widest;
}

function rise(pose: Pose, person: ImageData, width: number, height: number, widen: number, shoulder: { from: number; to: number; at: readonly Vec2[] }): number | null {
  const [hx, hy] = bodyAnchor(pose);
  const sx = person.width / width;
  const sy = person.height / height;
  const most = (shoulder.to - shoulder.from) / RISE_SLOPE;
  let lift: number | null = null;
  for (const [ax, ay] of shoulder.at) {
    const share = (ay - shoulder.from) / (shoulder.to - shoulder.from);
    const top = Math.max(0, Math.floor((hy + pose.scale * (ay - most * share)) * sy));
    const bottom = Math.min(person.height - 1, Math.ceil((hy + pose.scale * ay) * sy));
    for (const side of [-1, 1]) {
      const column = Math.round((hx + side * pose.scale * ax * widen) * sx);
      if (column < 0 || column >= person.width) continue;
      let row = top;
      while (row <= bottom && !solidAt(person, column, row)) row++;
      const found = row > bottom ? 0 : Math.min(most, Math.max(0, (ay - (row / sy - hy) / pose.scale) / share + RISE_MARGIN));
      lift = lift === null ? found : Math.max(lift, found);
    }
  }
  return lift;
}

const ARM_ROW = 0.15;
const COSTUME_WIDEN = 1.3;

const ease = (current: number | null, target: number | null, fallback: number): number =>
  current === null ? (target ?? fallback) : target === null ? current : current + (target - current) * FIT_RATE;

interface Lining {
  inside: WebGLTexture;
  hole: [number, number, number, number];
  wrap: boolean;
}

interface Loaded {
  mesh: Mesh;
  bytes: number;
  extra: WebGLTexture | null;
  texture: WebGLTexture;
  vao: WebGLVertexArrayObject;
  positions: WebGLBuffer;
  alphas: WebGLBuffer;
  buffers: WebGLBuffer[];
  range: [number, number];
  skinLevel: number;
  profile: Float32Array;
  ember: [number, number] | null;
  fit: number | null;
  lift: number | null;
  reach: number;
  tops: number[] | null;
  lining: Lining | null;
  usedAt: number;
}

const CACHE_BYTES = (navigator.maxTouchPoints > 0 ? 16 : 32) * 1024 * 1024;
const MATTE_REACH = 4;
const SKIN_SHINE = 0.11;
const SKIN_LEAN = 0.5;
const SKIN_HALF = 0.8;
const PROFILE_BINS = 16;
const PROFILE_FLAT = 0.6;
const PROFILE_TURN = [0.1, 0.4] as const;

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const PLAIN_LIGHT = [1, 1, 1] as const;
const FACE_HALF = 1.1;

export type Rgb = [number, number, number];

export interface SkinTone {
  mid: Rgb;
  side: number;
}

export interface HairTexture {
  data: Uint8Array;
  size: number;
  version: number;
  field: Uint8Array;
  fieldWidth: number;
  fieldVersion: number;
  map: readonly number[];
  under: Float32Array;
  strands: Float32Array;
}

export interface DrawOptions {
  hairColor: HairColor;
  beardColor: HairColor;
  opacity: number;
  light: readonly [number, number, number];
  person: ImageData | null;
  frame: HTMLCanvasElement | null;
  hair: HairTexture | null;
  skin: SkinTone | null;
  lighting: Lighting;
  strengths: ReadonlyMap<FilterId, number>;
  body: BodyFrame | null;
  dome: boolean;
  punch: boolean;
  composited: boolean;
  hands: Float32Array | null;
  bare: boolean;
}

export interface Overlay {
  canvas: HTMLCanvasElement;
  background: (mask: HTMLCanvasElement, ...args: Parameters<Composite>) => void;
  pin: (specs: readonly AssetSpec[]) => void;
  load: (spec: AssetSpec, url: string, extra?: string) => Promise<void>;
  has: (spec: AssetSpec) => boolean;
  draw: (width: number, height: number, pose: Pose, specs: readonly AssetSpec[], options: DrawOptions) => void;
  ember: (spec: AssetSpec) => [number, number] | null;
  lost: () => boolean;
  dispose: () => void;
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader error');
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'position');
  gl.bindAttribLocation(program, 1, 'coord');
  gl.bindAttribLocation(program, 2, 'fade');
  gl.bindAttribLocation(program, 3, 'clip');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Link error');
  return program;
}

interface Band {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Study {
  occupied: (column: number, row: number) => boolean;
  range: [number, number];
  reference: (mesh: Mesh, band: Band) => number;
  profile: Float32Array;
  inside: Inside | null;
}

const FOREHEAD_BAND: Band = { left: -0.6, right: 0.6, top: -1.1, bottom: -0.55 };

interface Inside {
  data: Uint8Array;
  width: number;
  height: number;
  hole: [number, number, number, number];
}

function enclose(data: Uint8ClampedArray, width: number, height: number): Inside | null {
  const count = width * height;
  const outside = new Uint8Array(count);
  const queue: number[] = [];
  for (let x = 0; x < width; x++) queue.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) queue.push(y * width, y * width + width - 1);
  while (queue.length > 0) {
    const index = queue.pop() ?? 0;
    if (outside[index] === 1 || at(data, index * 4 + 3) >= 250) continue;
    outside[index] = 1;
    const x = index % width;
    if (x > 0) queue.push(index - 1);
    if (x < width - 1) queue.push(index + 1);
    if (index >= width) queue.push(index - width);
    if (index < count - width) queue.push(index + width);
  }
  const out = (x: number, y: number): boolean => x < 0 || y < 0 || x >= width || y >= height || outside[y * width + x] === 1;
  const mask = new Uint8Array(count);
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (out(x, y) || out(x - 1, y) || out(x + 1, y) || out(x, y - 1) || out(x, y + 1)) continue;
      mask[y * width + x] = 255;
      if (at(data, (y * width + x) * 4 + 3) >= 128) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) return null;
  return { data: mask, width, height, hole: [(x0 + x1 + 1) / 2 / width, (y0 + y1 + 1) / 2 / height, (x1 - x0 + 1) / 2 / width, (y1 - y0 + 1) / 2 / height] };
}

function reachOf(image: HTMLImageElement, spec: AssetSpec): number {
  const [[[left, top], [from]] = [[0, 0], [0, 0]], [[right], [to]] = [[1, 0], [1, 0]]] = spec.pins;
  const unit = (right - left) / (to - from || 1);
  const row = Math.round(top + ARM_ROW * unit);
  const canvas = document.createElement('canvas');
  canvas.width = spec.size[0];
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || row < 0 || row >= spec.size[1]) return 0;
  context.drawImage(image, 0, row, spec.size[0], 1, 0, 0, spec.size[0], 1);
  const data = context.getImageData(0, 0, spec.size[0], 1).data;
  const centre = (left + right) / 2;
  let most = 0;
  for (let x = 0; x < spec.size[0]; x++) if (at(data, x * 4 + 3) > 128) most = Math.max(most, Math.abs(x - centre));
  return most / unit;
}

function study(image: HTMLImageElement, spec: AssetSpec): Study {
  const [columns, rows] = spec.grid;
  const width = columns * 4;
  const height = rows * 4;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return { occupied: () => true, range: [0, 1], reference: () => 0.5, inside: null, profile: new Float32Array(PROFILE_BINS).fill(0.5) };
  context.drawImage(image, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height).data;
  const filled = new Uint8Array(columns * rows);
  const levels: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      const alpha = at(data, index + 3);
      if (alpha === 0) continue;
      filled[Math.floor(y / 4) * columns + Math.floor(x / 4)] = 1;
      if (alpha > 160) levels.push((0.299 * at(data, index) + 0.587 * at(data, index + 1) + 0.114 * at(data, index + 2)) / 255);
    }
  }
  levels.sort((a, b) => a - b);
  const low = levels[Math.floor(levels.length * 0.04)] ?? 0;
  const high = levels[Math.floor(levels.length * 0.985)] ?? 1;
  const inside = spec.lining ? enclose(data, width, height) : null;
  const occupied = (column: number, row: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = column + dx;
        const r = row + dy;
        if (spec.detail?.endsWith('-front') || slotOf(spec.id) === 'eyewear') return true;
        if (c >= 0 && r >= 0 && c < columns && r < rows && filled[r * columns + c] === 1) return true;
      }
    }
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) if (inside?.data[(row * 4 + dy) * width + column * 4 + dx]) return true;
    return false;
  };
  const reference = (mesh: Mesh, area: Band): number => {
    const band: number[] = [];
    for (let vertex = 0; vertex < mesh.count; vertex++) {
      const x = at(mesh.base, vertex * 3);
      const y = at(mesh.base, vertex * 3 + 1);
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) continue;
      const px = Math.min(width - 1, Math.floor(at(mesh.uv, vertex * 2) * width));
      const py = Math.min(height - 1, Math.floor(at(mesh.uv, vertex * 2 + 1) * height));
      const index = (py * width + px) * 4;
      if (at(data, index + 3) > 160) band.push((0.299 * at(data, index) + 0.587 * at(data, index + 1) + 0.114 * at(data, index + 2)) / 255);
    }
    band.sort((a, b) => a - b);
    return band[band.length >> 1] ?? levels[levels.length >> 1] ?? 0.5;
  };
  const profile = new Float32Array(PROFILE_BINS);
  if (spec.skin) {
    for (let bin = 0; bin < PROFILE_BINS; bin++) {
      const column: number[] = [];
      for (let y = Math.floor(height * 0.15); y < Math.floor(height * 0.6); y++) {
        for (let x = Math.floor((bin * width) / PROFILE_BINS); x < Math.floor(((bin + 1) * width) / PROFILE_BINS); x++) {
          const index = (y * width + x) * 4;
          if (at(data, index + 3) > 160) column.push((0.299 * at(data, index) + 0.587 * at(data, index + 1) + 0.114 * at(data, index + 2)) / 255);
        }
      }
      column.sort((a, b) => a - b);
      profile[bin] = column[column.length >> 1] ?? -1;
    }
    for (let pass = 0; pass < 2; pass++) for (let bin = 0; bin < PROFILE_BINS; bin++) if (at(profile, bin) < 0) profile[bin] = Math.max(at(profile, bin - 1), at(profile, bin + 1));
  }
  return { occupied, range: [low, Math.max(low + 0.05, high)], reference, inside, profile };
}

export function createOverlay(): Overlay {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false });
  if (!context) throw new Error('No WebGL2');
  const gl = context;
  const program = compile(gl, VERTEX, FRAGMENT);
  const guardProgram = compile(gl, VERTEX, GUARD_FRAGMENT);
  const shapeProgram = compile(gl, VERTEX, SHAPE_FRAGMENT);
  const fingerLight = createFingerLight();
  const shape = {
    size: gl.getUniformLocation(shapeProgram, 'size'),
    offset: gl.getUniformLocation(shapeProgram, 'offset'),
    image: gl.getUniformLocation(shapeProgram, 'image'),
    inside: gl.getUniformLocation(shapeProgram, 'inside'),
  };
  const uniform = (target: WebGLProgram, name: string): WebGLUniformLocation | null => gl.getUniformLocation(target, name);
  const u = {
    size: uniform(program, 'size'),
    offset: uniform(program, 'offset'),
    image: uniform(program, 'image'),
    detail: uniform(program, 'detail'),
    layer: uniform(program, 'layer'),
    roots: uniform(program, 'roots'),
    receiver: uniform(program, 'receiver'),
    contact: uniform(program, 'contact'),
    optics: uniform(program, 'optics'),
    palms: uniform(program, 'palms[0]'),
    chin: uniform(program, 'chin'),
    mouth: uniform(program, 'mouth[0]'),
    shadow: uniform(program, 'shadow'),
    lipContact: uniform(program, 'lipContact'),
    blur: uniform(program, 'blur'),
    opacity: uniform(program, 'opacity'),
    tint: uniform(program, 'tint'),
    range: uniform(program, 'range'),
    low: uniform(program, 'low'),
    mid: uniform(program, 'mid'),
    high: uniform(program, 'high'),
    light: uniform(program, 'light'),
    person: uniform(program, 'person'),
    clipping: uniform(program, 'clipping'),
    contrast: uniform(program, 'contrast'),
    hair: uniform(program, 'hair'),
    hairX: uniform(program, 'hairX'),
    hairY: uniform(program, 'hairY'),
    reveal: uniform(program, 'reveal'),
    side: uniform(program, 'side'),
    lighting: uniform(program, 'lighting'),
    skin: uniform(program, 'skin'),
    skinTone: uniform(program, 'skinTone'),
    uncover: uniform(program, 'uncover'),
    lean: uniform(program, 'lean'),
    profile: uniform(program, 'profile'),
    flatten: uniform(program, 'flatten'),
    ears: uniform(program, 'ears'),
    field: uniform(program, 'field'),
    frame: uniform(program, 'frame'),
    reach: uniform(program, 'reach'),
    headX: uniform(program, 'headX'),
    under: uniform(program, 'under'),
    strandTone: uniform(program, 'strandTone'),
  };
  const liningProgram = compile(gl, VERTEX, LINING_FRAGMENT);
  const line = {
    size: uniform(liningProgram, 'size'),
    offset: uniform(liningProgram, 'offset'),
    image: uniform(liningProgram, 'image'),
    inside: uniform(liningProgram, 'inside'),
    area: uniform(liningProgram, 'area'),
    tile: uniform(liningProgram, 'tile'),
    hole: uniform(liningProgram, 'hole'),
    shade: uniform(liningProgram, 'shade'),
    light: uniform(liningProgram, 'light'),
    opacity: uniform(liningProgram, 'opacity'),
    turn: uniform(liningProgram, 'turn'),
    photographed: uniform(liningProgram, 'photographed'),
    person: uniform(liningProgram, 'person'),
    masked: uniform(liningProgram, 'masked'),
    rim: uniform(liningProgram, 'rim'),
  };
  const lip = new Float32Array(16);
  const emptyHands = new Float32Array(12);
  let hasMustache = false;
  const loaded = new Map<string, Loaded>();
  const pins = new Set<string>();
  const residuals = residualBuffer();
  const personTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, personTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  const hairTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, hairTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array([0, 0]));
  const fieldTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  const frameTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, frameTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  let frameSize = [0, 0];
  let compose: Composite | null = null;
  const uploadFrame = (frame: HTMLCanvasElement): void => {
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, frameTexture);
    if (frame.width === frameSize[0] && frame.height === frameSize[1]) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      frameSize = [frame.width, frame.height];
    }
  };
  let lastMask: Uint8Array | null = null;
  let hairVersion = -1;
  let fieldVersion = -1;
  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });

  const release = (id: string): void => {
    const item = loaded.get(id);
    if (!item) return;
    gl.deleteTexture(item.texture);
    if (item.extra) gl.deleteTexture(item.extra);
    if (item.lining) gl.deleteTexture(item.lining.inside);
    gl.deleteVertexArray(item.vao);
    for (const buffer of item.buffers) gl.deleteBuffer(buffer);
    loaded.delete(id);
  };

  const makeGuard = (list: readonly number[], soft: number, convex = false): ((pose: Pose) => void) => {
    const count = list.length;
    const vao = gl.createVertexArray();
    const positions = gl.createBuffer();
    const data = new Float32Array((count * 2 + 1) * 2);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, positions);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const fades = new Float32Array(count * 2 + 1);
    fades[0] = 1;
    for (let i = 0; i < count; i++) fades[1 + i] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, fades, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttrib2f(1, 0, 0);
    gl.disableVertexAttribArray(3);
    gl.vertexAttrib1f(3, 0);
    const indices: number[] = [];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      indices.push(0, 1 + i, 1 + j);
      indices.push(1 + i, 1 + count + i, 1 + j, 1 + j, 1 + count + i, 1 + count + j);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const size = uniform(guardProgram, 'size');
    const offset = uniform(guardProgram, 'offset');
    const outline = [...list];
    return (pose) => {
      const points = pose.points;
      const used = convex ? hull(points, list, outline) : count;
      for (let i = used; i < count; i++) outline[i] = outline[used - 1] ?? 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < used; i++) {
        cx += at(points, (outline[i] ?? 0) * 3);
        cy += at(points, (outline[i] ?? 0) * 3 + 1);
      }
      cx /= used;
      cy /= used;
      const feather = pose.scale * soft;
      data[0] = cx;
      data[1] = cy;
      outline.forEach((index, i) => {
        const x = at(points, index * 3);
        const y = at(points, index * 3 + 1);
        const length = Math.hypot(x - cx, y - cy) || 1;
        const nx = (x - cx) / length;
        const ny = (y - cy) / length;
        data[2 + i * 2] = x - nx * feather;
        data[3 + i * 2] = y - ny * feather;
        data[2 + (count + i) * 2] = x + nx * feather;
        data[3 + (count + i) * 2] = y + ny * feather;
      });
      gl.useProgram(guardProgram);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform2f(offset, 0, 0);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, positions);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.drawElements(gl.TRIANGLES, count * 9, gl.UNSIGNED_SHORT, 0);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    };
  };
  const drawGuard = makeGuard(GUARD, 0.05);
  const cutFace = makeGuard(PROFILE, 0.08, true);
  const beard = createBeard();

  const keepInside = (item: Loaded): void => {
    if (!item.lining) return;
    gl.useProgram(shapeProgram);
    gl.uniform2f(shape.size, canvas.width, canvas.height);
    gl.uniform2f(shape.offset, 0, 0);
    gl.uniform1i(shape.image, 0);
    gl.uniform1i(shape.inside, 3);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, item.lining.inside);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, item.texture);
    gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
    gl.bindVertexArray(item.vao);
    gl.drawElements(gl.TRIANGLES, item.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };

  const drawLining = (item: Loaded, pose: Pose, options: DrawOptions): void => {
    const lining = item.mesh.spec.lining;
    if (!lining || !item.lining) return;
    const [width, height] = item.mesh.spec.size;
    const [px, py, pw, ph] = lining.patch;
    gl.useProgram(liningProgram);
    gl.uniform2f(line.size, canvas.width, canvas.height);
    gl.uniform2f(line.offset, 0, 0);
    gl.uniform1i(line.image, 0);
    gl.uniform1i(line.inside, 3);
    gl.uniform4f(line.area, px / width, py / height, pw / width, ph / height);
    gl.uniform2f(line.tile, pw / width, ph / height);
    gl.uniform4fv(line.hole, item.lining.hole);
    gl.uniform1f(line.shade, item.extra ? 1.16 : lining.shade);
    gl.uniform1f(line.photographed, item.extra ? 1 : 0);
    gl.uniform3fv(line.light, options.light);
    gl.uniform1f(line.opacity, options.opacity * (options.strengths.get(item.mesh.spec.id) ?? 1));
    gl.uniform1f(line.turn, at(pose.rotation, 2));
    gl.uniform1i(line.person, 1);
    gl.uniform1f(line.masked, options.person ? 1 : 0);
    const [[[left], [from]] = [[0, 0], [0, 0]], [[right], [to]] = [[1, 0], [1, 0]]] = item.mesh.spec.pins;
    gl.uniform3f(line.rim, item.lining.hole[2] * width, item.lining.hole[3] * height, Math.abs((right - left) / (to - from || 1)));
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, item.lining.inside);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, item.extra ?? item.texture);
    gl.bindVertexArray(item.vao);
    gl.drawElements(gl.TRIANGLES, item.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
  };

  const fitCostume = (item: Loaded, frame: BodyFrame): number => {
    if (!frame.armSpan || !item.reach) return 1;
    const rigid = item.mesh.spec.id === 'costume-knight' || item.mesh.spec.id === 'costume-samurai';
    const scale = frame.armSpan / (2 * item.reach);
    return Math.max(rigid ? 0.86 : 0.96, Math.min(rigid ? 1.08 : COSTUME_WIDEN, scale));
  };

  const fitBody = (item: Loaded, pose: Pose, person: ImageData | null): [number, number] => {
    const body = item.mesh.spec.body;
    if (!body?.fit) return [1, 0];
    const lifted = person && body.rise ? rise(pose, person, canvas.width, canvas.height, item.fit ?? FIT_GUESS, body.rise) : null;
    const close = smoothstep(0.14, 0.24, pose.scale / canvas.height);
    item.lift = ease(item.lift, Math.max(0.94 * close, Math.min(0.82 + 0.38 * close, lifted ?? 0)), 0);
    const measured = person ? shoulders(pose, person, canvas.width, canvas.height, body.fit, item.lift) : null;
    item.fit = ease(item.fit, measured === null ? null : Math.min(FIT_RANGE[1], Math.max(FIT_RANGE[0], measured * 1.045)), FIT_GUESS);
    return [item.fit, item.lift];
  };

  const place = (item: Loaded, pose: Pose, options: DrawOptions): void => {
    if (item.mesh.spec.surface.kind === 'body') {
      if (!options.body) return;
      placeBody(item.mesh, options.body, fitCostume(item, options.body), item.tops ?? undefined);
    } else {
      const [widen, lift] = fitBody(item, pose, options.person);
      placeMesh(item.mesh, pose, residuals, widen, lift, options.body);
      if (item.mesh.spec.body?.drape || item.mesh.spec.skin || item.mesh.spec.clip || item.mesh.spec.detail === 'lens-reflection' || item.mesh.spec.id.startsWith('beard-')) {
        gl.bindBuffer(gl.ARRAY_BUFFER, item.alphas);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, item.mesh.alphas);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, item.positions);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, item.mesh.screen);
  };

  const drawAsset = (item: Loaded, pose: Pose, options: DrawOptions, under = false, layer = 0): void => {
    const { mesh } = item;
    const spec = mesh.spec;
    if (spec.skin && !options.skin) return;
    const body = spec.surface.kind === 'body' ? options.body : null;
    if (spec.surface.kind === 'body' && !body) return;
    gl.bindVertexArray(item.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, item.texture);
    const lens = spec.detail === 'lens-reflection' ? spec.id === 'glasses-round' ? 1 : spec.id === 'glasses-black' ? 2 : 3 : 0;
    gl.uniform4f(u.optics, lens, at(pose.rotation, 5), at(pose.rotation, 2), item.extra ? 1 : 0);
    gl.uniform1f(u.layer, item.extra && spec.detail === 'knight-collar-inner' ? 3 : item.extra && spec.detail === 'cap-underside' ? 4 : layer);
    if (item.extra) {
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, item.extra);
      gl.activeTexture(gl.TEXTURE0);
    }
    const kind = tintOf(spec.id);
    const upper = hasMustache ? spec.upperLip : undefined;
    gl.uniform3f(u.roots, slotOf(spec.id) === 'beard' ? 1 : 0, upper?.[0] ?? 0, upper?.[1] ?? 0);
    const tint = spec.skin ? null : kind ? rampFor(kind === 'hair' ? options.hairColor : options.beardColor) : null;
    const skin = spec.skin ? options.skin : null;
    gl.uniform1f(u.opacity, options.opacity);
    gl.uniform1f(u.tint, tint ? 1 : 0);
    gl.uniform1f(u.skin, skin ? 1 : 0);
    gl.uniform1f(u.uncover, under ? 1 : 0);
    if (tint) {
      gl.uniform2f(u.range, item.range[0], item.range[1]);
      gl.uniform3fv(u.low, tint.subarray(0, 3));
      gl.uniform3fv(u.mid, tint.subarray(3, 6));
      gl.uniform3fv(u.high, tint.subarray(6, 9));
    }
    if (skin) {
      gl.uniform3f(u.skinTone, skin.mid[0], skin.mid[1], skin.mid[2]);
      gl.uniform2f(u.range, item.skinLevel, SKIN_SHINE);
      gl.uniform1f(u.lean, skin.side * SKIN_LEAN);
      gl.uniform1fv(u.profile, item.profile);
      gl.uniform1f(u.flatten, PROFILE_FLAT * smoothstep(PROFILE_TURN[0], PROFILE_TURN[1], Math.abs(at(pose.rotation, 2))));
      const ax = at(pose.rotation, 0);
      const ay = at(pose.rotation, 3);
      const length = Math.hypot(ax, ay) || 1;
      const reach = Math.max(1, SKIN_HALF * pose.scale * length) * length;
      gl.uniform3f(u.headX, ax / reach, ay / reach, -(ax * at(pose.shift, 0) + ay * at(pose.shift, 1)) / reach);
    }
    gl.uniform1f(u.contrast, TINT_CONTRAST);
    const [earLine = 0, earTop = 0] = spec.ears ?? [];
    gl.uniform3f(u.ears, earLine, earTop, at(pose.rotation, 2));
    let light = spec.skin ? PLAIN_LIGHT : options.light;
    if (spec.fingerTone) {
      const { points, scale } = pose;
      const x = (id: number): number => at(points, id * 3);
      const y = (id: number): number => at(points, id * 3 + 1);
      const dx = x(308) - x(311);
      const dy = y(308) - y(311);
      const length = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / length;
      const ny = dx / length;
      const gap = Math.max(0, (x(14) - x(13)) * nx + (y(14) - y(13)) * ny);
      const rest = Math.max(0, 0.09 * scale - gap * 0.6);
      gl.uniform4f(u.lipContact, nx, ny, rest - nx * x(310) - ny * y(310), scale);
      light = fingerLight(options.lighting.cheek, spec.fingerTone);
    } else gl.uniform4f(u.lipContact, 0, 0, 0, 0);
    gl.uniform3fv(u.light, light);
    const reveal = !options.hair ? 0 : spec.skin || (spec.trim && !options.bare) ? 1 : spec.behindHair && options.punch ? 2 : 0;
    gl.uniform1f(u.reveal, reveal);
    const { side, top, softness } = options.lighting;
    const metal = spec.id.includes('helmet') || spec.id === 'costume-knight' || spec.id === 'costume-samurai' || spec.id === 'crown';
    const response = metal ? 0.65 : body ? 0.9 : slotOf(spec.id) === 'eyewear' ? 0.75 : 0.85;
    gl.uniform4f(u.lighting, skin ? 0 : spec.fingerTone ? 1 : response, top, softness, metal ? 0.1 : 0);
    if (body) gl.uniform3f(u.side, body.x, body.width / 2, side);
    else gl.uniform3f(u.side, at(pose.shift, 0), FACE_HALF * pose.scale, side);
    gl.uniform1f(u.clipping, options.person && mesh.spec.clip ? 1 : 0);
    const shadow = mesh.spec.shadow;
    const shoulders = shadow?.receiver === 'shoulders';
    gl.uniform1f(u.contact, body ? 4 : shoulders ? 3 : slotOf(spec.id) === 'headwear' ? 2 : 1);
    if (shadow && (!shoulders || (options.person && layer !== 1))) {
      const down = Math.max(0.6, shadow.offset * pose.scale);
      gl.uniform2f(u.offset, -side * down * 1.8, down * (0.75 + top));
      gl.uniform1f(u.shadow, shadow.opacity);
      gl.uniform1f(u.blur, shadow.blur);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      gl.uniform2f(u.offset, 0, 0);
    }
    gl.uniform1f(u.shadow, 0);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
  };

  return {
    canvas,
    background(mask, frame, ...args) {
      if (canvas.width !== frame.width) canvas.width = frame.width;
      if (canvas.height !== frame.height) canvas.height = frame.height;
      compose ??= createBackground(gl, compile);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, personTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
      uploadFrame(frame);
      compose(frame, ...args);
    },
    pin(specs) {
      pins.clear();
      for (const spec of specs) pins.add(spec.id);
    },
    async load(spec, url, source) {
      if (loaded.has(spec.id)) return;
      const image = new Image();
      image.src = url;
      let detail = source ? new Image() : null;
      if (detail && source) detail.src = source;
      await Promise.all([image.decode(), detail?.decode().catch(() => { detail = null; })]);
      if (loaded.has(spec.id) || !pins.has(spec.id) || lost) return;
      const { occupied, range, reference, inside, profile } = study(image, spec);
      const mesh = buildMesh(spec, occupied);
      const median = spec.skin ? reference(mesh, FOREHEAD_BAND) : 0.5;
      const lining = inside ? { inside: gl.createTexture(), hole: inside.hole, wrap: spec.body?.fit !== undefined } : null;
      if (inside && lining) {
        gl.bindTexture(gl.TEXTURE_2D, lining.inside);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, inside.width, inside.height, 0, gl.RED, gl.UNSIGNED_BYTE, inside.data);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      const upload = (source: HTMLImageElement): WebGLTexture => {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
      };
      const texture = upload(image);
      const extra = detail ? upload(detail) : null;
      const bytes = (image.width * image.height + (detail ? detail.width * detail.height : 0)) * 16 / 3;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const positions = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, positions);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.screen.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const coords = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, coords);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.uv, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      const fades = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, fades);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.alphas, spec.body?.drape ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
      const clips = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, clips);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.clips, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
      const indices = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      const [width, height] = spec.size;
      loaded.set(spec.id, {
        mesh,
        bytes,
        extra,
        texture,
        vao,
        positions,
        alphas: fades,
        buffers: [positions, coords, fades, clips, indices],
        range,
        skinLevel: median,
        profile,
        ember: spec.ember ? [spec.ember[0] / width, spec.ember[1] / height] : null,
        fit: null,
        lift: null,
        reach: spec.surface.kind === 'body' ? reachOf(image, spec) : 0,
        tops: spec.surface.kind === 'body' ? garmentTops(image, spec) : null,
        lining,
        usedAt: performance.now(),
      });
      let total = [...loaded.values()].reduce((sum, item) => sum + item.bytes, 0);
      for (const [id, item] of [...loaded.entries()].sort((a, b) => a[1].usedAt - b[1].usedAt)) {
        if (total <= CACHE_BYTES) break;
        if (pins.has(id)) continue;
        release(id);
        total -= item.bytes;
      }
    },
    has: (spec) => loaded.has(spec.id),
    lost: () => lost || gl.isContextLost(),
    draw(width, height, pose, specs, options) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const ordered = specs
        .map((spec) => ({ spec, item: loaded.get(spec.id), layer: LAYERS[slotOf(spec.id)] }))
        .filter((entry): entry is { spec: AssetSpec; item: Loaded; layer: number } => entry.item !== undefined)
        .sort((a, b) => a.layer - b.layer);
      for (const { spec, item } of ordered) {
        place(item, pose, options);
        if (options.dome) for (const under of underneath(spec)) {
          const item = loaded.get(under.id);
          if (item) place(item, pose, options);
        }
      }
      if (!options.composited && options.person && ordered.some(({ spec }) => spec.clip || spec.body?.drape)) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, personTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, options.person);
        gl.activeTexture(gl.TEXTURE0);
      }
      let guarded = false;
      let lined = false;
      let behind = false;
      gl.useProgram(program);
      gl.uniform2f(u.size, width, height);
      gl.uniform2f(u.offset, 0, 0);
      gl.uniform1i(u.image, 0);
      gl.uniform1i(u.person, 1);
      gl.uniform1i(u.hair, 2);
      gl.uniform1i(u.field, 4);
      gl.uniform1i(u.frame, 5);
      gl.uniform1i(u.detail, 6);
      const hands = options.hands;
      gl.uniform3fv(u.palms, hands ?? emptyHands);
      const landmarks = pose.points;
      gl.uniform4f(u.receiver, (at(landmarks, 702) + at(landmarks, 1362)) / 2, at(landmarks, 13), pose.scale * 1.1, pose.scale * 1.42);
      gl.uniform3f(u.chin, at(landmarks, 456), at(landmarks, 457) + options.lighting.beard * pose.scale, pose.scale);
      hasMustache = ordered.some(({ spec }) => slotOf(spec.id) === 'mustache');
      if (ordered.some(({ spec }) => slotOf(spec.id) === 'beard')) {
        [78, 81, 13, 311, 308, 402, 14, 178].forEach((id, k) => {
          lip[k * 2] = at(pose.points, id * 3);
          lip[k * 2 + 1] = at(pose.points, id * 3 + 1);
        });
        gl.uniform2fv(u.mouth, lip);
      }
      gl.uniform1f(u.opacity, options.opacity);
      gl.uniform3fv(u.light, options.light);
      const hair = options.hair;
      if (!hair) lastMask = null;
      if (hair) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, hairTexture);
        if (lastMask !== hair.data) {
          lastMask = hair.data;
          fieldVersion = -1;
          hairVersion = -1;
        }
        if (hair.version !== hairVersion) {
          hairVersion = hair.version;
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, hair.size, hair.size, 0, gl.RG, gl.UNSIGNED_BYTE, hair.data);
        }
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
        if (hair.fieldVersion !== fieldVersion) {
          fieldVersion = hair.fieldVersion;
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hair.fieldWidth, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, hair.field);
        }
        const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = hair.map;
        gl.uniform3f(u.hairX, a, b, c);
        gl.uniform3f(u.hairY, d, e, f);
        const matted = options.frame && ordered.some(({ spec }) => (options.punch && spec.behindHair) || (options.skin && (spec.skin || (options.dome && underneath(spec).some((under) => under.skin)))));
        gl.uniform1f(u.reach, matted ? Math.min(5, MATTE_REACH / Math.max(1e-6, Math.hypot(a, d) * hair.size)) : 0);
        gl.uniform4fv(u.under, hair.under);
        gl.uniform3fv(u.strandTone, hair.strands);
      } else gl.uniform1f(u.reach, 0);
      const frame = options.frame && (hands || (hair && ordered.some(({ spec }) => (options.punch && spec.behindHair) || (options.skin && (spec.skin || (options.dome && underneath(spec).some((under) => under.skin))))))) ? options.frame : null;
      if (frame && !options.composited) uploadFrame(frame);
      gl.activeTexture(gl.TEXTURE0);
      const now = performance.now();
      for (const { item, spec } of ordered) {
        if (!item.extra || !spec.detail?.endsWith('-front')) continue;
        const opacity = options.opacity * (options.strengths.get(spec.id) ?? 1);
        const dome = spec.under && options.dome ? loaded.get(spec.under) : null;
        if (dome) drawAsset(dome, pose, { ...options, opacity }, true);
        drawAsset(item, pose, { ...options, opacity }, false, options.person ? 2 : 0);
      }
      let dressed = false;
      for (const { spec, item } of ordered) {
        const layer = LAYERS[slotOf(spec.id)];
        if (dressed && layer > LAYERS.costume) {
          dressed = false;
          for (const entry of ordered) if (entry.item.lining?.wrap) keepInside(entry.item);
          gl.useProgram(program);
        }
        if (layer === LAYERS.costume) dressed = true;
        if (!lined && layer >= LAYERS.headwear) {
          lined = true;
          for (const entry of ordered) {
            if (!entry.item.lining) continue;
            drawLining(entry.item, pose, options);
            cutFace(pose);
          }
          gl.useProgram(program);
          gl.activeTexture(gl.TEXTURE0);
        }
        const isBehind = BEHIND_FACE.includes(slotOf(spec.id));
        if (!isBehind && behind && !guarded) {
          drawGuard(pose);
          guarded = true;
          gl.useProgram(program);
        }
        if (isBehind) behind = true;
        item.usedAt = now;
        const opacity = options.opacity * (options.strengths.get(spec.id) ?? 1);
        if (options.dome && !(item.extra && spec.detail?.endsWith('-front'))) for (const under of underneath(spec)) {
          const item = loaded.get(under.id);
          if (!item) continue;
          item.usedAt = now;
          drawAsset(item, pose, { ...options, opacity: opacity * (under.skin ? 1 : spec.shaved ?? 1) }, true);
        }
        const front = item.extra && spec.detail?.endsWith('-front');
        drawAsset(item, pose, { ...options, opacity }, false, front ? 1 : 0);
        if (layer === LAYERS.costume) {
          cutFace(beard(pose, options.lighting.beard));
          gl.useProgram(program);
        }
      }
      if (behind && !guarded) drawGuard(pose);
    },
    ember(spec) {
      const item = loaded.get(spec.id);
      if (!item?.ember) return null;
      const [u0, v0] = item.ember;
      const [columns, rows] = spec.grid;
      const column = Math.min(columns - 1, Math.floor(u0 * columns));
      const row = Math.min(rows - 1, Math.floor(v0 * rows));
      const fx = u0 * columns - column;
      const fy = v0 * rows - row;
      const screen = item.mesh.screen;
      const corner = (c: number, r: number, axis: number): number => at(screen, (r * (columns + 1) + c) * 2 + axis);
      const lerp2 = (axis: number): number =>
        (1 - fy) * ((1 - fx) * corner(column, row, axis) + fx * corner(column + 1, row, axis)) +
        fy * ((1 - fx) * corner(column, row + 1, axis) + fx * corner(column + 1, row + 1, axis));
      return [lerp2(0), lerp2(1)];
    },
    dispose() {
      for (const id of [...loaded.keys()]) release(id);
      gl.deleteTexture(personTexture);
      gl.deleteTexture(hairTexture);
      gl.deleteTexture(frameTexture);
      gl.deleteTexture(fieldTexture);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
