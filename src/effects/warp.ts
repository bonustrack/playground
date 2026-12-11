import type { Pull, Vec2 } from './assets';
import { project, type Pose } from './face';
import { TEMPLATE } from './template';

const INNER = [
  [308, 308],
  [415, 324],
  [310, 318],
  [311, 402],
  [312, 317],
  [13, 14],
] as const;
const JAW = [454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148] as const;

export const WARP_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D frame;
uniform sampler2D image;
uniform vec2 size;
uniform vec2 corner;
uniform vec2 pull;
uniform vec2 along;
uniform vec2 down;
uniform float span;
uniform float spread;
uniform float hold;
uniform float open;
uniform float lip;
uniform float crease;
uniform vec3 lips[${INNER.length + 1}];
uniform vec4 jaw[${JAW.length - 1}];
uniform vec4 inner;
uniform vec2 teeth;
uniform vec3 tone;
uniform vec4 tip;
uniform float cover;
in vec2 uv;
in float alpha;
in float clipped;
out vec4 color;
vec2 lipAt(float u) {
  vec3 a = lips[0];
  for (int k = 1; k < ${INNER.length + 1}; k++) {
    vec3 b = lips[k];
    if (u < b.x || k == ${INNER.length}) return mix(a.yz, b.yz, clamp((u - a.x) / max(b.x - a.x, 0.001), 0.0, 1.0));
    a = b;
  }
  return a.yz;
}
float within(vec2 p) {
  vec2 middle = corner + along * span;
  float best = 1e8;
  float side = 0.0;
  for (int k = 0; k < ${JAW.length - 1}; k++) {
    vec2 a = jaw[k].xy;
    vec2 ab = jaw[k].zw - a;
    vec2 n = vec2(-ab.y, ab.x);
    float reach = distance(p, a + ab * clamp(dot(p - a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0));
    if (reach < best) {
      best = reach;
      side = dot(p - a, n) * dot(middle - a, n) < 0.0 ? -reach : reach;
    }
  }
  return side;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float face = within(p);
  vec2 moved = p - corner - pull;
  vec2 q = p - pull * exp(-dot(moved, moved) / spread) * smoothstep(0.0, hold, face);
  float u = dot(q - corner, along) / span;
  vec2 line = lipAt(u);
  float d = dot(q - corner, down) - line.x;
  float g = open * smoothstep(-0.02, 0.12, u) * sqrt(1.0 - smoothstep(0.45, 1.1, u));
  float h = g + line.y;
  float e = min(crease, 0.5 * g);
  float edge = abs(d) - h;
  float shifted = edge > 0.0 ? d - sign(d) * (g - e) * exp(-edge / lip) : d * line.y / max(h, 0.001);
  vec2 source = q + down * (shifted - d);
  vec3 skin = texture(frame, source / size).rgb;
  vec2 border = min(uv, 1.0 - uv);
  float keep = smoothstep(0.0, 0.1, min(border.x, border.y)) * smoothstep(0.0, 1.5, face + cover);
  if (cover > 0.0) {
    vec2 axis = tip.zw - tip.xy;
    float t = clamp(dot(p - tip.xy, axis) / max(dot(axis, axis), 0.001), 0.0, 1.0);
    float reach = distance(p, tip.xy + axis * t) / cover;
    float above = -h - d;
    float a = smoothstep(-0.8, 0.8, above) * (1.0 - smoothstep(0.7, 1.0, reach)) * keep;
    float shadow = 0.3 * (1.0 - smoothstep(0.3, 0.5, reach)) * smoothstep(-0.8, 0.8, -above) * exp(-max(-above, 0.0) / (0.4 * lip)) * keep;
    color = vec4(skin * a, a + (1.0 - a) * shadow);
    return;
  }
  float real = smoothstep(0.35, 0.75, line.y / max(h, 0.001));
  float gap = max(min(1.5 * crease, 0.35 * h), 0.001);
  float rise = abs(d) < gap ? 0.093 * d / gap : sign(d) * 0.093 + (d - sign(d) * gap) / teeth.x;
  vec2 spot = vec2(1.0 - abs(1.0 - mod(max(u, 0.0) / 0.8, 2.0)), clamp(0.537 + rise, 0.0, 1.0));
  vec4 texel = textureLod(image, inner.xy + inner.zw * spot, teeth.y);
  vec3 enamel = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  float soft = 0.4 * lip;
  float shade = mix(0.8, 1.15, smoothstep(0.0, 0.6, u)) * (1.0 - 0.35 * exp(-(d + h) / soft)) * (1.0 - 0.15 * exp(-(h - d) / soft));
  vec3 mouth = mix(mix(enamel, vec3(dot(enamel, vec3(0.299, 0.587, 0.114))), 0.25) * tone * shade, skin, real);
  float a = keep * smoothstep(0.05, 0.6, distance(source, p) + max(1.0 - edge, 0.0));
  color = vec4(mix(skin, mouth, smoothstep(-1.0, 1.0, -edge) * smoothstep(0.0, 1.5, h)) * a, a);
}`;

const SPREAD = 0.22;
const REACH = 3;
const HOLD = 0.22;
const LIP = 0.1;
const CREASE = 0.02;
const TEETH = 0.3;
const INSET = 6;
const SHARPEN = 0.6;
const COVER = 0.2;
const CHEEK: readonly [number, number, number] = [0.72, 0.6, 0.1];
const PATCH = 3;
const TONE_EVERY = 8;
const TONE_RATE = 0.3;
const GAIN_RANGE = [0.45, 1.5] as const;
const ENAMEL = [1.65, 0.7, 1.05] as const;
const WARMTH = 0.2;

const TURN = [0.15, 0.6] as const;
const TURN_CLOSE = 0.6;
const PARTED = [0.025, 0.07] as const;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const luma = (rgb: ArrayLike<number>): number => 0.299 * at(rgb, 0) + 0.587 * at(rgb, 1) + 0.114 * at(rgb, 2);

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface Warp {
  draw: (pose: Pose, pull: Pull, atlas: Vec2, frame: HTMLCanvasElement, image: WebGLTexture, width: number, height: number, light: readonly number[]) => void;
  cover: (pose: Pose, pull: Pull, atlas: Vec2, image: WebGLTexture, width: number, height: number) => void;
  light: () => readonly [number, number, number] | null;
  dispose: () => void;
}

export function createWarp(gl: WebGL2RenderingContext, program: WebGLProgram): Warp {
  const probe = document.createElement('canvas');
  probe.width = PATCH * 2;
  probe.height = PATCH * 2;
  const context = probe.getContext('2d', { willReadFrequently: true });
  const positions = new Float32Array(8);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, positions.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const coords = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, coords);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.disableVertexAttribArray(2);
  gl.vertexAttrib1f(2, 1);
  gl.disableVertexAttribArray(3);
  gl.vertexAttrib1f(3, 0);
  gl.bindVertexArray(null);
  const uniform = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const u = {
    size: uniform('size'),
    offset: uniform('offset'),
    frame: uniform('frame'),
    image: uniform('image'),
    corner: uniform('corner'),
    pull: uniform('pull'),
    along: uniform('along'),
    down: uniform('down'),
    span: uniform('span'),
    spread: uniform('spread'),
    hold: uniform('hold'),
    open: uniform('open'),
    lip: uniform('lip'),
    crease: uniform('crease'),
    lips: uniform('lips'),
    jaw: uniform('jaw'),
    inner: uniform('inner'),
    teeth: uniform('teeth'),
    tone: uniform('tone'),
    tip: uniform('tip'),
    cover: uniform('cover'),
  };
  const point = new Float64Array(3);
  const gain: [number, number, number] = [1, 1, 1];
  const tone: [number, number, number] = [1, 1, 1];
  const lips = new Float32Array((INNER.length + 1) * 3);
  const jaw = new Float32Array((JAW.length - 1) * 4);
  let toned = false;
  let frames = 0;

  const sampleTone = (pose: Pose, pull: Pull, frame: HTMLCanvasElement): void => {
    if (!context) return;
    project(pose, CHEEK[0], CHEEK[1], CHEEK[2], point);
    const x = Math.round(at(point, 0));
    const y = Math.round(at(point, 1));
    if (x < PATCH || y < PATCH || x >= frame.width - PATCH || y >= frame.height - PATCH) return;
    context.drawImage(frame, x - PATCH, y - PATCH, PATCH * 2, PATCH * 2, 0, 0, PATCH * 2, PATCH * 2);
    const data = context.getImageData(0, 0, PATCH * 2, PATCH * 2).data;
    const sum = [0, 0, 0];
    for (let index = 0; index < data.length; index += 4) for (let channel = 0; channel < 3; channel++) sum[channel] = at(sum, channel) + at(data, index + channel);
    const pixels = data.length / 4;
    for (let channel = 0; channel < 3; channel++) {
      const target = Math.min(GAIN_RANGE[1], Math.max(GAIN_RANGE[0], at(sum, channel) / pixels / 255 / Math.max(0.05, at(pull.tone, channel))));
      gain[channel] = toned ? at(gain, channel) + (target - at(gain, channel)) * TONE_RATE : target;
    }
    toned = true;
  };

  const shine = (pull: Pull, light: readonly number[]): void => {
    const cheek = [0, 1, 2].map((channel) => at(gain, channel) * at(pull.tone, channel));
    const level = Math.max(0.05, luma(cheek));
    const exposure = Math.max(0.05, luma(light));
    const white = Math.min(ENAMEL[2] * exposure, Math.max(ENAMEL[1] * exposure, ENAMEL[0] * level));
    for (let channel = 0; channel < 3; channel++) tone[channel] = white * (1 + WARMTH * (at(cheek, channel) / level - 1)) * (1 + 0.5 * (at(light, channel) / exposure - 1));
  };

  const render = (pose: Pose, pull: Pull, atlas: Vec2, image: WebGLTexture, width: number, height: number, cover: boolean): void => {
    const s = pose.scale;
    const r = pose.rotation;
    const x = (index: number): number => at(pose.points, index * 3);
    const y = (index: number): number => at(pose.points, index * 3 + 1);
    const cx = x(pull.corner);
    const cy = y(pull.corner);
    const mx = (x(13) + x(14)) / 2;
    const my = (y(13) + y(14)) / 2;
    const face = (fx: number, fy: number): [number, number] => [(at(r, 0) * fx + at(r, 1) * fy) * s, (at(r, 3) * fx + at(r, 4) * fy) * s];
    const [dx, dy] = face(pull.toward[0] * pull.strength, pull.toward[1] * pull.strength);
    const span = Math.max(1, Math.hypot(mx - cx, my - cy));
    const ax = (mx - cx) / span;
    const ay = (my - cy) / span;
    const flip = at(r, 1) * -ay + at(r, 4) * ax >= 0 ? 1 : -1;
    const nx = -ay * flip;
    const ny = ax * flip;
    const away = at(r, 6) * Math.sign(at(TEMPLATE, pull.corner * 3));
    let last = 0;
    let wide = 0;
    INNER.forEach(([upper, lower], index) => {
      const ox = (x(upper) + x(lower)) / 2 - cx;
      const oy = (y(upper) + y(lower)) / 2 - cy;
      last = Math.max(last + 0.02, (ox * ax + oy * ay) / span);
      lips[(index + 1) * 3] = last;
      lips[(index + 1) * 3 + 1] = ox * nx + oy * ny;
      lips[(index + 1) * 3 + 2] = Math.max(0, ((x(lower) - x(upper)) * nx + (y(lower) - y(upper)) * ny) / 2);
      wide = Math.max(wide, at(lips, (index + 1) * 3 + 2) / s);
    });
    for (let index = 0; index < JAW.length - 1; index++) {
      const from = JAW[index] ?? 0;
      const to = JAW[index + 1] ?? 0;
      jaw.set([x(from), y(from), x(to), y(to)], index * 4);
    }
    const [hx, hy] = face(pull.hook[0], pull.hook[1]);
    const reach = REACH * SPREAD * s + Math.hypot(dx, dy);
    const tipX = cx + dx + hx;
    const tipY = cy + dy + hy;
    const left = cover ? Math.min(tipX, cx + dx) - COVER * s : cx + dx - reach;
    const top = cover ? Math.min(tipY, cy + dy) - COVER * s : cy + dy - reach;
    const right = cover ? Math.max(tipX, cx + dx) + COVER * s : cx + dx + reach;
    const bottom = cover ? Math.max(tipY, cy + dy) + COVER * s : cy + dy + reach;
    positions.set([left, top, right, top, left, bottom, right, bottom]);
    const [px, py, pw, ph] = pull.teeth;
    const lod = Math.max(0, Math.log2(Math.max((pw - INSET * 2) / (0.8 * span), (ph - INSET * 2) / (TEETH * s))) - SHARPEN);
    gl.useProgram(program);
    gl.uniform2f(u.size, width, height);
    gl.uniform2f(u.offset, 0, 0);
    gl.uniform1i(u.frame, 5);
    gl.uniform1i(u.image, 0);
    gl.uniform2f(u.corner, cx, cy);
    gl.uniform2f(u.pull, dx, dy);
    gl.uniform2f(u.along, ax, ay);
    gl.uniform2f(u.down, nx, ny);
    gl.uniform1f(u.span, span);
    gl.uniform1f(u.spread, 2 * (SPREAD * s) ** 2);
    gl.uniform1f(u.hold, HOLD * s);
    gl.uniform1f(u.open, pull.open * s * (1 - TURN_CLOSE * smoothstep(TURN[0], TURN[1], away)) * (1 - smoothstep(PARTED[0], PARTED[1], wide)));
    gl.uniform1f(u.lip, LIP * s);
    gl.uniform1f(u.crease, CREASE * s);
    gl.uniform3fv(u.lips, lips);
    gl.uniform4fv(u.jaw, jaw);
    gl.uniform4f(u.inner, (px + INSET) / atlas[0], (py + INSET) / atlas[1], (pw - INSET * 2) / atlas[0], (ph - INSET * 2) / atlas[1]);
    gl.uniform2f(u.teeth, TEETH * s, lod);
    gl.uniform3fv(u.tone, tone);
    gl.uniform4f(u.tip, tipX, tipY, cx + dx, cy + dy);
    gl.uniform1f(u.cover, cover ? COVER * s : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    draw(pose, pull, atlas, frame, image, width, height, light) {
      if (frames++ % TONE_EVERY === 0) sampleTone(pose, pull, frame);
      shine(pull, light);
      render(pose, pull, atlas, image, width, height, false);
    },
    cover(pose, pull, atlas, image, width, height) {
      render(pose, pull, atlas, image, width, height, true);
    },
    light: () => (toned ? gain : null),
    dispose() {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(coords);
    },
  };
}
