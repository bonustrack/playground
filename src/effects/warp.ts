import type { Pull } from './assets';
import { project, type Pose } from './face';

export const WARP_FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D image;
in vec2 uv;
in float alpha;
in float clipped;
out vec4 color;
void main() {
  color = vec4(texture(image, uv).rgb * alpha, alpha);
}`;

const GRID = 16;
const CROP = 128;
const REACH = 0.8;
const FALLOFF = 0.32;
const LIP = 0.11;
const CHEEK: readonly [number, number, number] = [0.72, 0.6, 0.1];
const PATCH = 3;
const TONE_EVERY = 8;
const TONE_RATE = 0.3;
const GAIN_RANGE = [0.45, 1.5] as const;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface Warp {
  draw: (pose: Pose, pull: Pull, frame: HTMLCanvasElement, width: number, height: number) => void;
  cover: (pose: Pose, pull: Pull, width: number, height: number) => void;
  light: () => readonly [number, number, number] | null;
  dispose: () => void;
}

export function createWarp(gl: WebGL2RenderingContext, program: WebGLProgram): Warp {
  const crop = document.createElement('canvas');
  crop.width = CROP;
  crop.height = CROP;
  const context = crop.getContext('2d', { willReadFrequently: true });
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const count = (GRID + 1) * (GRID + 1);
  const positions = new Float32Array(count * 2);
  const coords = new Float32Array(count * 2);
  const fades = new Float32Array(count);
  const indices: number[] = [];
  for (let row = 0; row < GRID; row++) {
    for (let column = 0; column < GRID; column++) {
      const p = row * (GRID + 1) + column;
      indices.push(p, p + 1, p + GRID + 1, p + 1, p + GRID + 2, p + GRID + 1);
    }
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [0, 1, 2].map((slot) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, (slot === 2 ? fades : positions).byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, slot === 2 ? 1 : 2, gl.FLOAT, false, 0, 0);
    return buffer;
  });
  gl.disableVertexAttribArray(3);
  gl.vertexAttrib1f(3, 0);
  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const size = gl.getUniformLocation(program, 'size');
  const offset = gl.getUniformLocation(program, 'offset');
  const image = gl.getUniformLocation(program, 'image');
  const point = new Float64Array(3);
  const gain: [number, number, number] = [1, 1, 1];
  const area = { left: 0, top: 0, span: 1 };
  let toned = false;
  let frames = 0;

  const sampleTone = (pose: Pose, pull: Pull): void => {
    if (!context) return;
    project(pose, CHEEK[0], CHEEK[1], CHEEK[2], point);
    const x = Math.round(((at(point, 0) - area.left) / area.span) * CROP);
    const y = Math.round(((at(point, 1) - area.top) / area.span) * CROP);
    if (x < PATCH || y < PATCH || x >= CROP - PATCH || y >= CROP - PATCH) return;
    const data = context.getImageData(x - PATCH, y - PATCH, PATCH * 2, PATCH * 2).data;
    const sum = [0, 0, 0];
    for (let index = 0; index < data.length; index += 4) for (let channel = 0; channel < 3; channel++) sum[channel] = at(sum, channel) + at(data, index + channel);
    const pixels = data.length / 4;
    for (let channel = 0; channel < 3; channel++) {
      const target = Math.min(GAIN_RANGE[1], Math.max(GAIN_RANGE[0], at(sum, channel) / pixels / 255 / Math.max(0.05, at(pull.tone, channel))));
      gain[channel] = toned ? at(gain, channel) + (target - at(gain, channel)) * TONE_RATE : target;
    }
    toned = true;
  };

  const render = (pose: Pose, pull: Pull, width: number, height: number, lip: boolean): void => {
    const scale = pose.scale;
    const cx = at(pose.points, pull.corner * 3);
    const cy = at(pose.points, pull.corner * 3 + 1);
    const r = pose.rotation;
    const [tx, ty] = pull.toward;
    const dx = (at(r, 0) * tx + at(r, 1) * ty) * pull.strength * scale;
    const dy = (at(r, 3) * tx + at(r, 4) * ty) * pull.strength * scale;
    const spread = 2 * (FALLOFF * scale) ** 2;
    const radius = LIP * scale;
    const half = lip ? radius : area.span / 2;
    const left = lip ? cx + dx - half : area.left;
    const top = lip ? cy + dy - half : area.top;
    for (let row = 0; row <= GRID; row++) {
      for (let column = 0; column <= GRID; column++) {
        const vertex = row * (GRID + 1) + column;
        const gx = (column / GRID) * 2 - 1;
        const gy = (row / GRID) * 2 - 1;
        const px = left + (gx + 1) * half;
        const py = top + (gy + 1) * half;
        const weight = Math.exp(-((px - cx) ** 2 + (py - cy) ** 2) / spread);
        positions[vertex * 2] = px;
        positions[vertex * 2 + 1] = py;
        coords[vertex * 2] = (px - dx * weight - area.left) / area.span;
        coords[vertex * 2 + 1] = (py - dy * weight - area.top) / area.span;
        fades[vertex] = lip ? 1 - smoothstep(0.35, 1, Math.hypot(gx, gy)) : 1 - smoothstep(0.7, 1, Math.max(Math.abs(gx), Math.abs(gy)));
      }
    }
    gl.useProgram(program);
    gl.uniform2f(size, width, height);
    gl.uniform2f(offset, 0, 0);
    gl.uniform1i(image, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(vao);
    [positions, coords, fades].forEach((data, slot) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[slot] ?? null);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    });
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  };

  return {
    draw(pose, pull, frame, width, height) {
      if (!context) return;
      const reach = REACH * pose.scale;
      area.left = at(pose.points, pull.corner * 3) - reach;
      area.top = at(pose.points, pull.corner * 3 + 1) - reach;
      area.span = reach * 2;
      context.drawImage(frame, area.left, area.top, area.span, area.span, 0, 0, CROP, CROP);
      if (frames++ % TONE_EVERY === 0) sampleTone(pose, pull);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, crop);
      render(pose, pull, width, height, false);
    },
    cover(pose, pull, width, height) {
      if (context) render(pose, pull, width, height, true);
    },
    light: () => (toned ? gain : null),
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteVertexArray(vao);
      for (const buffer of [...buffers, indexBuffer]) gl.deleteBuffer(buffer);
    },
  };
}
