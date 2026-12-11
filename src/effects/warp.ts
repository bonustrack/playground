import type { Pull, Vec2 } from './assets';
import { project, type Pose } from './face';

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
uniform float open;
uniform float lip;
uniform vec4 inner;
uniform vec3 gain;
uniform vec3 tip;
in vec2 uv;
in float alpha;
in float clipped;
out vec4 color;
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 moved = p - corner - pull;
  vec2 q = p - pull * exp(-dot(moved, moved) / spread);
  float u = dot(q - corner, along) / span;
  float v = dot(q - corner, down);
  float gape = 0.5 * open * smoothstep(0.0, 0.26, u) * (1.0 - smoothstep(0.45, 1.0, u));
  float inside = gape - abs(v);
  float shifted = v - sign(v) * gape * exp(-max(abs(v) - gape, 0.0) / lip);
  vec2 source = corner + along * (u * span) + down * shifted;
  vec3 skin = texture(frame, source / size).rgb;
  vec2 edge = min(uv, 1.0 - uv);
  float fade = smoothstep(0.0, 0.12, min(edge.x, edge.y)) * smoothstep(0.05, 0.6, distance(source, p) + max(inside + 1.0, 0.0));
  if (tip.z > 0.0) {
    float a = smoothstep(0.0, 1.5, -v - gape) * (1.0 - smoothstep(0.7, 1.0, distance(p, tip.xy) / tip.z)) * fade;
    color = vec4(skin * a, a);
    return;
  }
  float b = clamp(v / max(2.0 * gape, 0.001) + 0.5, 0.0, 1.0);
  vec4 texel = texture(image, inner.xy + inner.zw * vec2(1.0 - clamp(u / 0.85, 0.0, 1.0), b));
  float shade = mix(0.3, 1.0, smoothstep(0.0, 0.35, u)) * (1.0 - 0.6 * pow(abs(2.0 * b - 1.0), 2.0));
  vec3 enamel = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  float level = dot(enamel, vec3(0.299, 0.587, 0.114));
  vec3 teeth = mix(enamel, vec3(level), 0.3) * dot(gain, vec3(0.299, 0.587, 0.114)) * shade * 1.08;
  float t = smoothstep(-1.6, 0.8, inside) * smoothstep(0.4, 1.5, gape);
  color = vec4(mix(skin, teeth, t) * fade, fade);
}`;

const SPREAD = 0.4;
const REACH = 3.2;
const LIP = 0.09;
const COVER = 0.3;
const CHEEK: readonly [number, number, number] = [0.72, 0.6, 0.1];
const PATCH = 3;
const TONE_EVERY = 8;
const TONE_RATE = 0.3;
const GAIN_RANGE = [0.45, 1.5] as const;

const TURN = [0.15, 0.6] as const;
const TURN_CLOSE = 0.6;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface Warp {
  draw: (pose: Pose, pull: Pull, atlas: Vec2, frame: HTMLCanvasElement, image: WebGLTexture, width: number, height: number) => void;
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
    open: uniform('open'),
    lip: uniform('lip'),
    inner: uniform('inner'),
    gain: uniform('gain'),
    tip: uniform('tip'),
  };
  const point = new Float64Array(3);
  const gain: [number, number, number] = [1, 1, 1];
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

  const render = (pose: Pose, pull: Pull, atlas: Vec2, image: WebGLTexture, width: number, height: number, cover: boolean): void => {
    const s = pose.scale;
    const r = pose.rotation;
    const cx = at(pose.points, pull.corner * 3);
    const cy = at(pose.points, pull.corner * 3 + 1);
    const mx = (at(pose.points, 13 * 3) + at(pose.points, 14 * 3)) / 2;
    const my = (at(pose.points, 13 * 3 + 1) + at(pose.points, 14 * 3 + 1)) / 2;
    const face = (x: number, y: number): [number, number] => [(at(r, 0) * x + at(r, 1) * y) * s, (at(r, 3) * x + at(r, 4) * y) * s];
    const [dx, dy] = face(pull.toward[0] * pull.strength, pull.toward[1] * pull.strength);
    const span = Math.max(1, Math.hypot(mx - cx, my - cy));
    const ax = (mx - cx) / span;
    const ay = (my - cy) / span;
    const flip = at(r, 1) * -ay + at(r, 4) * ax >= 0 ? 1 : -1;
    const [hx, hy] = face(pull.hook[0], pull.hook[1]);
    const reach = REACH * SPREAD * s + Math.hypot(dx, dy);
    const left = cx + dx - reach;
    const top = cy + dy - reach;
    positions.set([left, top, left + reach * 2, top, left, top + reach * 2, left + reach * 2, top + reach * 2]);
    const [px, py, pw, ph] = pull.teeth;
    gl.useProgram(program);
    gl.uniform2f(u.size, width, height);
    gl.uniform2f(u.offset, 0, 0);
    gl.uniform1i(u.frame, 5);
    gl.uniform1i(u.image, 0);
    gl.uniform2f(u.corner, cx, cy);
    gl.uniform2f(u.pull, dx, dy);
    gl.uniform2f(u.along, ax, ay);
    gl.uniform2f(u.down, -ay * flip, ax * flip);
    gl.uniform1f(u.span, span);
    gl.uniform1f(u.spread, 2 * (SPREAD * s) ** 2);
    gl.uniform1f(u.open, pull.open * s * (1 - TURN_CLOSE * smoothstep(TURN[0], TURN[1], Math.abs(at(r, 2)))));
    gl.uniform1f(u.lip, LIP * s);
    gl.uniform3fv(u.gain, gain);
    gl.uniform3f(u.tip, cx + dx + hx, cy + dy + hy, cover ? COVER * s : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.uniform4f(u.inner, px / atlas[0], py / atlas[1], pw / atlas[0], ph / atlas[1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    draw(pose, pull, atlas, frame, image, width, height) {
      if (frames++ % TONE_EVERY === 0) sampleTone(pose, pull, frame);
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
