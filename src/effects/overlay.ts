import { BEHIND_FACE, LAYERS, type AssetSpec, type Vec2 } from './assets';
import type { Pose } from './face';
import { bodyAnchor, buildMesh, placeMesh, residualBuffer, type Mesh } from './mesh';
import { rampOf, slotOf, TINT_CONTRAST, type HairColor } from './settings';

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
uniform float clipping;
uniform highp vec2 size;
uniform float shadow;
uniform float blur;
uniform float opacity;
uniform float tint;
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
void main() {
  float keep = 1.0;
  if (clipping > 0.0 && clipped > 0.0) {
    float inside = texture(person, vec2(gl_FragCoord.x / size.x, 1.0 - gl_FragCoord.y / size.y)).a;
    keep = mix(1.0, smoothstep(0.08, 0.7, inside), clipped);
  }
  if (shadow > 0.0) {
    float a = textureLod(image, uv, blur).a * alpha * shadow * opacity * keep;
    color = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  vec4 texel = texture(image, uv);
  vec3 rgb = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  if (tint > 0.0) {
    float l = 0.5 + (clamp((dot(rgb, vec3(0.299, 0.587, 0.114)) - range.x) / max(range.y - range.x, 0.01), 0.0, 1.0) - 0.5) * contrast;
    vec3 ramp = l < 0.5 ? mix(low, mid, l * 2.0) : mix(mid, high, l * 2.0 - 1.0);
    rgb = mix(rgb, ramp, tint);
  }
  float a = texel.a * alpha * opacity * keep;
  color = vec4(rgb * light * a, a);
}`;

const LINING_FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D image;
uniform sampler2D inside;
uniform vec4 area;
uniform vec2 tile;
uniform vec4 hole;
uniform float shade;
uniform vec3 light;
uniform float opacity;
in vec2 uv;
out vec4 color;
float wave(float t) {
  return 1.0 - abs(fract(t * 0.5) * 2.0 - 1.0);
}
void main() {
  vec2 spot = (uv - hole.xy) / hole.zw;
  float a = smoothstep(0.3, 0.7, texture(inside, uv).r) * (1.0 - smoothstep(0.5, 0.85, spot.y)) * opacity;
  if (a <= 0.004) discard;
  vec4 texel = texture(image, area.xy + area.zw * vec2(wave(uv.x / tile.x + 0.5), wave(uv.y / tile.y)), 1.0);
  vec3 rgb = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  rgb *= shade * mix(0.55, 1.0, smoothstep(0.7, 1.1, length(spot))) * light;
  color = vec4(rgb * a, a);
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

const GUARD = [127, 234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454, 356, 300, 293, 334, 296, 336, 9, 107, 66, 105, 63, 70];

const FACE = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const FIT_RANGE = [0.65, 1.6] as const;
const FIT_GUESS = 0.85;
const FIT_RATE = 0.15;
const RISE_SLOPE = 1.55;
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
      lift = lift === null ? found : Math.min(lift, found);
    }
  }
  return lift;
}

const ease = (current: number | null, target: number | null, fallback: number): number =>
  current === null ? (target ?? fallback) : target === null ? current : current + (target - current) * FIT_RATE;

interface Lining {
  inside: WebGLTexture;
  hole: [number, number, number, number];
}

interface Loaded {
  mesh: Mesh;
  texture: WebGLTexture;
  vao: WebGLVertexArrayObject;
  positions: WebGLBuffer;
  buffers: WebGLBuffer[];
  range: [number, number];
  ember: [number, number] | null;
  fit: number | null;
  lift: number | null;
  lining: Lining | null;
  usedAt: number;
}

const KEEP = 10;

export interface DrawOptions {
  hairColor: HairColor;
  beardColor: HairColor;
  opacity: number;
  light: readonly [number, number, number];
  person: ImageData | null;
}

export interface Overlay {
  canvas: HTMLCanvasElement;
  load: (spec: AssetSpec, url: string) => Promise<void>;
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

function study(image: HTMLImageElement, spec: AssetSpec): { occupied: (column: number, row: number) => boolean; range: [number, number]; inside: Inside | null } {
  const [columns, rows] = spec.grid;
  const width = columns * 4;
  const height = rows * 4;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return { occupied: () => true, range: [0, 1], inside: null };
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
        if (c >= 0 && r >= 0 && c < columns && r < rows && filled[r * columns + c] === 1) return true;
      }
    }
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) if (inside?.data[(row * 4 + dy) * width + column * 4 + dx]) return true;
    return false;
  };
  return { occupied, range: [low, Math.max(low + 0.05, high)], inside };
}

export function createOverlay(): Overlay {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false });
  if (!context) throw new Error('No WebGL2');
  const gl = context;
  const program = compile(gl, VERTEX, FRAGMENT);
  const guardProgram = compile(gl, VERTEX, GUARD_FRAGMENT);
  const uniform = (target: WebGLProgram, name: string): WebGLUniformLocation | null => gl.getUniformLocation(target, name);
  const u = {
    size: uniform(program, 'size'),
    offset: uniform(program, 'offset'),
    image: uniform(program, 'image'),
    shadow: uniform(program, 'shadow'),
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
  };
  const loaded = new Map<string, Loaded>();
  const residuals = residualBuffer();
  const personTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, personTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });

  const release = (id: string): void => {
    const item = loaded.get(id);
    if (!item) return;
    gl.deleteTexture(item.texture);
    if (item.lining) gl.deleteTexture(item.lining.inside);
    gl.deleteVertexArray(item.vao);
    for (const buffer of item.buffers) gl.deleteBuffer(buffer);
    loaded.delete(id);
  };

  const makeGuard = (list: readonly number[], soft: number): ((pose: Pose) => void) => {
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
    return (pose) => {
      const points = pose.points;
      let cx = 0;
      let cy = 0;
      for (const index of list) {
        cx += at(points, index * 3);
        cy += at(points, index * 3 + 1);
      }
      cx /= count;
      cy /= count;
      const feather = pose.scale * soft;
      data[0] = cx;
      data[1] = cy;
      list.forEach((index, i) => {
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
  const cutFace = makeGuard(FACE, 0.08);

  const drawLining = (item: Loaded, options: DrawOptions): void => {
    const lining = item.mesh.spec.lining;
    if (!lining || !item.lining) return;
    const [width, height] = item.mesh.spec.size;
    const [px, py, pw, ph] = lining.patch;
    gl.useProgram(liningProgram);
    gl.uniform2f(line.size, canvas.width, canvas.height);
    gl.uniform2f(line.offset, 0, 0);
    gl.uniform1i(line.image, 0);
    gl.uniform1i(line.inside, 2);
    gl.uniform4f(line.area, px / width, py / height, pw / width, ph / height);
    gl.uniform2f(line.tile, pw / width, ph / height);
    gl.uniform4fv(line.hole, item.lining.hole);
    gl.uniform1f(line.shade, lining.shade);
    gl.uniform3fv(line.light, options.light);
    gl.uniform1f(line.opacity, options.opacity);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, item.lining.inside);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, item.texture);
    gl.bindVertexArray(item.vao);
    gl.drawElements(gl.TRIANGLES, item.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
  };

  const fitBody = (item: Loaded, pose: Pose, person: ImageData | null): [number, number] => {
    const body = item.mesh.spec.body;
    if (!body?.fit) return [1, 0];
    const lifted = person && body.rise ? rise(pose, person, canvas.width, canvas.height, item.fit ?? FIT_GUESS, body.rise) : null;
    item.lift = ease(item.lift, lifted, 0);
    const measured = person ? shoulders(pose, person, canvas.width, canvas.height, body.fit, item.lift) : null;
    item.fit = ease(item.fit, measured === null ? null : Math.min(FIT_RANGE[1], Math.max(FIT_RANGE[0], measured)), FIT_GUESS);
    return [item.fit, item.lift];
  };

  const place = (item: Loaded, pose: Pose, person: ImageData | null): void => {
    const [widen, lift] = fitBody(item, pose, person);
    placeMesh(item.mesh, pose, residuals, widen, lift);
    gl.bindBuffer(gl.ARRAY_BUFFER, item.positions);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, item.mesh.screen);
  };

  const drawAsset = (item: Loaded, pose: Pose, options: DrawOptions): void => {
    const { mesh } = item;
    gl.bindVertexArray(item.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, item.texture);
    const tint = mesh.spec.tint ? rampFor(mesh.spec.tint === 'hair' ? options.hairColor : options.beardColor) : null;
    gl.uniform1f(u.tint, tint ? 1 : 0);
    if (tint) {
      gl.uniform2f(u.range, item.range[0], item.range[1]);
      gl.uniform3fv(u.low, tint.subarray(0, 3));
      gl.uniform3fv(u.mid, tint.subarray(3, 6));
      gl.uniform3fv(u.high, tint.subarray(6, 9));
    }
    gl.uniform1f(u.clipping, options.person && mesh.spec.clip ? 1 : 0);
    const shadow = mesh.spec.shadow;
    if (shadow) {
      const r = pose.rotation;
      const down = shadow.offset * pose.scale;
      gl.uniform2f(u.offset, at(r, 1) * down, at(r, 4) * down);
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
    async load(spec, url) {
      if (loaded.has(spec.id)) return;
      const image = new Image();
      image.src = url;
      await image.decode();
      if (loaded.has(spec.id)) return;
      const { occupied, range, inside } = study(image, spec);
      const mesh = buildMesh(spec, occupied);
      const lining = inside ? { inside: gl.createTexture(), hole: inside.hole } : null;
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
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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
      gl.bufferData(gl.ARRAY_BUFFER, mesh.fades, gl.STATIC_DRAW);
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
        texture,
        vao,
        positions,
        buffers: [positions, coords, fades, clips, indices],
        range,
        ember: spec.ember ? [spec.ember[0] / width, spec.ember[1] / height] : null,
        fit: null,
        lift: null,
        lining,
        usedAt: performance.now(),
      });
      if (loaded.size > KEEP) {
        const [oldest] = [...loaded.entries()].filter(([id]) => id !== spec.id).sort((a, b) => a[1].usedAt - b[1].usedAt);
        if (oldest) release(oldest[0]);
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
      for (const { item } of ordered) place(item, pose, options.person);
      if (options.person && ordered.some(({ spec }) => spec.clip)) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, personTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, options.person);
        gl.activeTexture(gl.TEXTURE0);
      }
      for (const { item } of ordered) {
        if (!item.lining) continue;
        drawLining(item, options);
        cutFace(pose);
      }
      let guarded = false;
      let behind = false;
      gl.useProgram(program);
      gl.uniform2f(u.size, width, height);
      gl.uniform2f(u.offset, 0, 0);
      gl.uniform1i(u.image, 0);
      gl.uniform1i(u.person, 1);
      gl.uniform1f(u.contrast, TINT_CONTRAST);
      gl.uniform1f(u.opacity, options.opacity);
      gl.uniform3fv(u.light, options.light);
      for (const { spec, item } of ordered) {
        const isBehind = BEHIND_FACE.includes(slotOf(spec.id));
        if (!isBehind && behind && !guarded) {
          drawGuard(pose);
          guarded = true;
          gl.useProgram(program);
        }
        if (isBehind) behind = true;
        item.usedAt = performance.now();
        drawAsset(item, pose, options);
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
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
