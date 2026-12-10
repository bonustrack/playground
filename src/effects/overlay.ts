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

const UNDERLAY_VERTEX = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const UNDERLAY_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform sampler2D person;
uniform vec2 size;
uniform vec2 anchor;
uniform float scale;
uniform vec4 area;
uniform vec2 tile;
uniform vec3 region;
uniform vec2 tilt;
uniform float lod;
uniform vec3 light;
uniform float opacity;
out vec4 color;
float wave(float t) {
  return 1.0 - abs(fract(t * 0.5) * 2.0 - 1.0);
}
void main() {
  vec2 screen = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 body = (screen - anchor) / scale;
  vec2 head = body - vec2(0.0, 0.4);
  vec2 local = vec2(tilt.x * head.x + tilt.y * head.y, -tilt.y * head.x + tilt.x * head.y) + vec2(0.0, 0.4);
  float below = smoothstep(region.x, region.x + 0.25, local.y);
  float side = smoothstep(region.y, region.y + 0.25, abs(local.x));
  float chest = smoothstep(region.z, region.z + 0.35, body.y);
  float a = below * max(side, chest) * smoothstep(0.08, 0.7, texture(person, screen / size).a) * opacity;
  if (a <= 0.004) discard;
  vec4 texel = textureLod(image, area.xy + area.zw * vec2(wave(body.x / tile.x), wave(body.y / tile.y)), lod);
  vec3 rgb = texel.a > 0.0 ? texel.rgb / texel.a : vec3(0.0);
  color = vec4(rgb * light * a, a);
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

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const FIT_RANGE = [0.65, 1.05] as const;
const FIT_GUESS = 0.85;
const FIT_RATE = 0.15;

function shoulders(pose: Pose, person: ImageData, width: number, height: number, rows: readonly Vec2[]): number | null {
  const [hx, hy] = bodyAnchor(pose);
  const sx = person.width / width;
  const sy = person.height / height;
  const column = Math.round(hx * sx);
  const solid = (x: number, y: number): boolean => at(person.data, (y * person.width + x) * 4 + 3) >= 128;
  for (let index = rows.length - 1; index >= 0; index--) {
    const [row, half] = rows[index] ?? [0, 1];
    const y = Math.round((hy + pose.scale * row) * sy);
    if (y < 0 || y >= person.height - 1 || column < 0 || column >= person.width || !solid(column, y)) continue;
    let left = column;
    let right = column;
    while (left > 0 && solid(left - 1, y)) left--;
    while (right < person.width - 1 && solid(right + 1, y)) right++;
    return (right - left + 1) / sx / (2 * pose.scale * half);
  }
  return null;
}

interface Loaded {
  mesh: Mesh;
  texture: WebGLTexture;
  vao: WebGLVertexArrayObject;
  positions: WebGLBuffer;
  buffers: WebGLBuffer[];
  range: [number, number];
  ember: [number, number] | null;
  fit: number;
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

function study(image: HTMLImageElement, spec: AssetSpec): { occupied: (column: number, row: number) => boolean; range: [number, number] } {
  const [columns, rows] = spec.grid;
  const width = columns * 4;
  const height = rows * 4;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return { occupied: () => true, range: [0, 1] };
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
  const occupied = (column: number, row: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = column + dx;
        const r = row + dy;
        if (c >= 0 && r >= 0 && c < columns && r < rows && filled[r * columns + c] === 1) return true;
      }
    }
    return false;
  };
  return { occupied, range: [low, Math.max(low + 0.05, high)] };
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
  const guardSize = uniform(guardProgram, 'size');
  const guardOffset = uniform(guardProgram, 'offset');
  const underlayProgram = compile(gl, UNDERLAY_VERTEX, UNDERLAY_FRAGMENT);
  const under = {
    image: uniform(underlayProgram, 'image'),
    person: uniform(underlayProgram, 'person'),
    size: uniform(underlayProgram, 'size'),
    anchor: uniform(underlayProgram, 'anchor'),
    scale: uniform(underlayProgram, 'scale'),
    area: uniform(underlayProgram, 'area'),
    tile: uniform(underlayProgram, 'tile'),
    region: uniform(underlayProgram, 'region'),
    tilt: uniform(underlayProgram, 'tilt'),
    lod: uniform(underlayProgram, 'lod'),
    light: uniform(underlayProgram, 'light'),
    opacity: uniform(underlayProgram, 'opacity'),
  };
  const underlayVao = gl.createVertexArray();
  const underlayPositions = gl.createBuffer();
  gl.bindVertexArray(underlayVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, underlayPositions);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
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

  const guardVao = gl.createVertexArray();
  const guardPositions = gl.createBuffer();
  const guardFades = gl.createBuffer();
  const guardIndices = gl.createBuffer();
  const guardCount = GUARD.length;
  const guardData = new Float32Array((guardCount * 2 + 1) * 2);
  {
    gl.bindVertexArray(guardVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, guardPositions);
    gl.bufferData(gl.ARRAY_BUFFER, guardData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const fades = new Float32Array(guardCount * 2 + 1);
    fades[0] = 1;
    for (let i = 0; i < guardCount; i++) {
      fades[1 + i] = 1;
      fades[1 + guardCount + i] = 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, guardFades);
    gl.bufferData(gl.ARRAY_BUFFER, fades, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttrib2f(1, 0, 0);
    gl.disableVertexAttribArray(3);
    gl.vertexAttrib1f(3, 0);
    const indices: number[] = [];
    for (let i = 0; i < guardCount; i++) {
      const j = (i + 1) % guardCount;
      indices.push(0, 1 + i, 1 + j);
      indices.push(1 + i, 1 + guardCount + i, 1 + j, 1 + j, 1 + guardCount + i, 1 + guardCount + j);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, guardIndices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  const release = (id: string): void => {
    const item = loaded.get(id);
    if (!item) return;
    gl.deleteTexture(item.texture);
    gl.deleteVertexArray(item.vao);
    for (const buffer of item.buffers) gl.deleteBuffer(buffer);
    loaded.delete(id);
  };

  const drawGuard = (pose: Pose): void => {
    const points = pose.points;
    let cx = 0;
    let cy = 0;
    for (const index of GUARD) {
      cx += at(points, index * 3);
      cy += at(points, index * 3 + 1);
    }
    cx /= guardCount;
    cy /= guardCount;
    const feather = pose.scale * 0.05;
    guardData[0] = cx;
    guardData[1] = cy;
    GUARD.forEach((index, i) => {
      const x = at(points, index * 3);
      const y = at(points, index * 3 + 1);
      const length = Math.hypot(x - cx, y - cy) || 1;
      const nx = (x - cx) / length;
      const ny = (y - cy) / length;
      guardData[2 + i * 2] = x - nx * feather;
      guardData[3 + i * 2] = y - ny * feather;
      guardData[2 + (guardCount + i) * 2] = x + nx * feather;
      guardData[3 + (guardCount + i) * 2] = y + ny * feather;
    });
    gl.useProgram(guardProgram);
    gl.uniform2f(guardSize, canvas.width, canvas.height);
    gl.uniform2f(guardOffset, 0, 0);
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(guardVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, guardPositions);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, guardData);
    gl.drawElements(gl.TRIANGLES, guardCount * 9, gl.UNSIGNED_SHORT, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };

  const drawUnderlay = (item: Loaded, pose: Pose, options: DrawOptions): void => {
    const layer = item.mesh.spec.underlay;
    const pins = item.mesh.spec.pins;
    if (!layer || !options.person || pins.length < 2) return;
    const [[[x0], [u0]] = [[0, 0], [0, 0]], [[x1], [u1]] = [[1, 0], [1, 0]]] = pins;
    const pixels = Math.abs((x1 - x0) / (u1 - u0 || 1));
    const [width, height] = item.mesh.spec.size;
    const [px, py, pw, ph] = layer.patch;
    const [ax, ay] = bodyAnchor(pose);
    gl.useProgram(underlayProgram);
    gl.uniform1i(under.image, 0);
    gl.uniform1i(under.person, 1);
    gl.uniform2f(under.size, canvas.width, canvas.height);
    gl.uniform2f(under.anchor, ax, ay);
    gl.uniform1f(under.scale, pose.scale);
    gl.uniform4f(under.area, px / width, py / height, pw / width, ph / height);
    gl.uniform2f(under.tile, pw / pixels, ph / pixels);
    gl.uniform3f(under.region, layer.neck, layer.side, layer.chest);
    const roll = Math.atan2(at(pose.rotation, 3), at(pose.rotation, 0));
    gl.uniform2f(under.tilt, Math.cos(roll), Math.sin(roll));
    gl.uniform1f(under.lod, Math.max(0, Math.log2(pixels / Math.max(1, pose.scale))));
    gl.uniform3fv(under.light, options.light);
    gl.uniform1f(under.opacity, options.opacity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, item.texture);
    gl.bindVertexArray(underlayVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(program);
  };

  const fitBody = (item: Loaded, pose: Pose, person: ImageData | null): number => {
    const rows = item.mesh.spec.body?.fit;
    if (!rows) return 1;
    const measured = person ? shoulders(pose, person, canvas.width, canvas.height, rows) : null;
    const target = measured === null ? null : Math.min(FIT_RANGE[1], Math.max(FIT_RANGE[0], measured));
    item.fit = item.fit === 0 ? (target ?? FIT_GUESS) : target === null ? item.fit : item.fit + (target - item.fit) * FIT_RATE;
    return item.fit;
  };

  const drawAsset = (item: Loaded, pose: Pose, options: DrawOptions): void => {
    const { mesh } = item;
    placeMesh(mesh, pose, residuals, fitBody(item, pose, options.person));
    gl.bindVertexArray(item.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, item.positions);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.screen);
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
      const { occupied, range } = study(image, spec);
      const mesh = buildMesh(spec, occupied);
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
        fit: 0,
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
      if (options.person && ordered.some(({ spec }) => spec.clip)) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, personTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, options.person);
        gl.activeTexture(gl.TEXTURE0);
      }
      for (const { spec, item } of ordered) {
        const isBehind = BEHIND_FACE.includes(slotOf(spec.id));
        if (!isBehind && behind && !guarded) {
          drawGuard(pose);
          guarded = true;
          gl.useProgram(program);
        }
        if (isBehind) behind = true;
        item.usedAt = performance.now();
        drawUnderlay(item, pose, options);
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
      gl.deleteBuffer(underlayPositions);
      gl.deleteVertexArray(underlayVao);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
