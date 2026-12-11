import type { AssetSpec, Vec2 } from './assets';
import { LANDMARKS, project, type Pose } from './face';
import { TEMPLATE } from './template';

const LINKS = 4;
const FACE_POINTS = 468;

export interface Mesh {
  spec: AssetSpec;
  count: number;
  uv: Float32Array;
  base: Float32Array;
  links: Int16Array;
  weights: Float32Array;
  indices: Uint16Array;
  screen: Float32Array;
  fades: Float32Array;
  alphas: Float32Array;
  hangs: Float32Array;
  drops: Float32Array;
  clips: Float32Array;
  rises: Float32Array;
}

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

type Affine = [number, number, number, number, number, number];

function solve3(m: number[], b: number[]): number[] {
  const [a = 0, bb = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, i = 0] = m;
  const det = a * (e * i - f * h) - bb * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return [0, 0, 0];
  const [x = 0, y = 0, z = 0] = b;
  return [
    (x * (e * i - f * h) - bb * (y * i - f * z) + c * (y * h - e * z)) / det,
    (a * (y * i - f * z) - x * (d * i - f * g) + c * (d * z - y * g)) / det,
    (a * (e * z - y * h) - bb * (d * z - y * g) + x * (d * h - e * g)) / det,
  ];
}

function pinAffine(pins: AssetSpec['pins']): Affine {
  if (pins.length === 2) {
    const [[[ax, ay], [bx, by]] = [[0, 0], [0, 0]], [[cx, cy], [dx, dy]] = [[1, 0], [1, 0]]] = pins;
    const ux = cx - ax;
    const uy = cy - ay;
    const vx = dx - bx;
    const vy = dy - by;
    const norm = ux * ux + uy * uy || 1;
    const re = (vx * ux + vy * uy) / norm;
    const im = (vy * ux - vx * uy) / norm;
    return [re, -im, bx - (re * ax - im * ay), im, re, by - (im * ax + re * ay)];
  }
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const rx = [0, 0, 0];
  const ry = [0, 0, 0];
  for (const [[x, y], [u, v]] of pins) {
    const row = [x, y, 1];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) m[r * 3 + c] = at(m, r * 3 + c) + at(row, r) * at(row, c);
      rx[r] = at(rx, r) + at(row, r) * u;
      ry[r] = at(ry, r) + at(row, r) * v;
    }
  }
  const [a = 0, b = 0, c = 0] = solve3(m, rx);
  const [d = 0, e = 0, f = 0] = solve3(m, ry);
  return [a, b, c, d, e, f];
}

function faceDepth(x: number, y: number): number {
  const best = [Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];
  const depth = [0, 0, 0, 0, 0, 0];
  for (let index = 0; index < FACE_POINTS; index++) {
    const d = (at(TEMPLATE, index * 3) - x) ** 2 + (at(TEMPLATE, index * 3 + 1) - y) ** 2;
    if (d >= at(best, 5)) continue;
    let slot = 5;
    while (slot > 0 && d < at(best, slot - 1)) {
      best[slot] = at(best, slot - 1);
      depth[slot] = at(depth, slot - 1);
      slot--;
    }
    best[slot] = d;
    depth[slot] = at(TEMPLATE, index * 3 + 2);
  }
  let sum = 0;
  let total = 0;
  for (let slot = 0; slot < best.length; slot++) {
    const weight = 1 / (at(best, slot) + 1e-4);
    sum += weight * at(depth, slot);
    total += weight;
  }
  return sum / total;
}

function depthAt(spec: AssetSpec, x: number, y: number, anchor: Vec2): number {
  const surface = spec.surface;
  if (surface.kind === 'shell') {
    const [cx, cy, cz] = surface.center;
    const [rx, ry, rz] = surface.radius;
    const dx = (x - cx) / rx;
    const dy = Math.min(0, y - cy) / ry;
    const reach = dx * dx + dy * dy;
    const depth = reach > 1 && surface.wrap ? cz + rz * surface.wrap * Math.min(1, Math.sqrt(reach - 1)) : cz - rz * Math.sqrt(Math.max(0, 1 - reach));
    return surface.hug === undefined ? depth : Math.max(depth, faceDepth(x, y) - surface.hug);
  }
  if (surface.kind === 'body') return 0;
  if (surface.kind === 'face') return faceDepth(x, y) - surface.lift;
  const base = faceDepth(anchor[0], anchor[1]) - surface.lift;
  if (surface.kind === 'plane') return base + surface.wrap * x * x;
  return base - surface.slope * Math.hypot(x - anchor[0], y - anchor[1]);
}

function remap(stops: readonly Vec2[] | undefined, value: number, fallback: number): number {
  if (!stops || stops.length < 2) return fallback;
  let index = 1;
  while (index < stops.length - 1 && value > (stops[index]?.[0] ?? 0)) index++;
  const [fromIn, fromOut] = stops[index - 1] ?? [0, 0];
  const [toIn, toOut] = stops[index] ?? [1, 1];
  return fromOut + ((value - fromIn) / (toIn - fromIn || 1)) * (toOut - fromOut);
}

export function buildMesh(spec: AssetSpec, occupied: (column: number, row: number) => boolean): Mesh {
  const [columns, rows] = spec.grid;
  const [width, height] = spec.size;
  const affine = pinAffine(spec.pins);
  const [a, b, c, d, e, f] = affine;
  const anchor = spec.pins[0]?.[1] ?? [0, 0];
  const count = (columns + 1) * (rows + 1);
  const uv = new Float32Array(count * 2);
  const base = new Float32Array(count * 3);
  const links = new Int16Array(count * LINKS).fill(-1);
  const weights = new Float32Array(count * LINKS);
  const controls = spec.controls.map((index) => [at(TEMPLATE, index * 3), at(TEMPLATE, index * 3 + 1)] as const);
  const spread = 2 * spec.reach * spec.reach;
  const fades = new Float32Array(count);
  const hangs = new Float32Array(count);
  const drops = new Float32Array(count);
  const clips = new Float32Array(count);
  const rises = new Float32Array(count);
  const edge = (value: number, size: number | undefined): number => {
    if (!size) return 1;
    const t = Math.min(1, Math.max(0, value / size));
    return t * t * (3 - 2 * t);
  };
  const ramp = (value: number, from: number, to: number): number => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const vertex = row * (columns + 1) + column;
      const u = column / columns;
      const v = row / rows;
      const px = u * width;
      const py = v * height;
      const plain = a * px + b * py + c;
      const shaped = remap(spec.columns, px, plain);
      const y = remap(spec.rows, py, d * px + e * py + f) + (spec.bend ?? 0) * shaped * shaped;
      const x = spec.lining && spec.body ? shaped + (plain - shaped) * ramp(y, spec.body.from, spec.body.to) : shaped;
      uv[vertex * 2] = u;
      uv[vertex * 2 + 1] = v;
      const fade = spec.fade;
      fades[vertex] = fade ? edge(v, fade.top) * edge(1 - v, fade.bottom) * edge(u, fade.left) * edge(1 - u, fade.right) : 1;
      base[vertex * 3] = x;
      base[vertex * 3 + 1] = y;
      base[vertex * 3 + 2] = depthAt(spec, x, y, anchor);
      if (spec.body) {
        hangs[vertex] = ramp(y, spec.body.from, spec.body.to);
        drops[vertex] = Math.max(0, y - spec.body.from);
      }
      if (spec.clip) clips[vertex] = ramp(y, spec.clip.from, spec.clip.to);
      if (spec.body?.rise) rises[vertex] = Math.min(1, Math.max(0, (y - spec.body.rise.from) / (spec.body.rise.to - spec.body.rise.from)));
      const ranked = controls
        .map(([cx, cy], link) => ({ link, weight: Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / spread) }))
        .sort((p, q) => q.weight - p.weight)
        .slice(0, LINKS);
      const total = ranked.reduce((sum, item) => sum + item.weight, 0);
      ranked.forEach((item, slot) => {
        links[vertex * LINKS + slot] = item.link;
        weights[vertex * LINKS + slot] = total > 1e-12 ? item.weight / total : slot === 0 ? 1 : 0;
      });
    }
  }
  const triangles: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!occupied(column, row)) continue;
      const p = row * (columns + 1) + column;
      const q = p + 1;
      const r = p + columns + 1;
      const s = r + 1;
      triangles.push(p, q, r, q, s, r);
    }
  }
  return { spec, count, uv, base, links, weights, indices: new Uint16Array(triangles), screen: new Float32Array(count * 2), fades, alphas: fades.slice(), hangs, drops, clips, rises };
}

const scratch = new Float64Array(3);

const HIDE_BEHIND = [0.15, 0.5] as const;

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const HEAD_CENTER = [0, 0.4, 1.1] as const;

export function bodyAnchor(pose: Pose): [number, number] {
  const point = new Float64Array(3);
  project(pose, HEAD_CENTER[0], HEAD_CENTER[1], HEAD_CENTER[2], point);
  return [at(point, 0) - pose.scale * HEAD_CENTER[0], at(point, 1) - pose.scale * HEAD_CENTER[1]];
}

export function placeMesh(mesh: Mesh, pose: Pose, residuals: Float64Array, widen = 1, lift = 0): void {
  const { spec, count, base, links, weights, screen, hangs, drops, rises, fades, alphas } = mesh;
  const controls = spec.controls;
  for (let link = 0; link < controls.length; link++) {
    const index = controls[link] ?? 0;
    project(pose, at(TEMPLATE, index * 3), at(TEMPLATE, index * 3 + 1), at(TEMPLATE, index * 3 + 2), scratch);
    residuals[link * 2] = at(pose.points, index * 3) - at(scratch, 0);
    residuals[link * 2 + 1] = at(pose.points, index * 3 + 1) - at(scratch, 1);
  }
  const shell = spec.surface.kind === 'shell' ? spec.surface : null;
  const [cx, cy, cz] = shell ? shell.center : [0, 0, 0];
  const r = pose.rotation;
  const s = pose.scale;
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = [at(r, 0), at(r, 1), at(r, 2), at(r, 3), at(r, 4), at(r, 5), at(r, 6), at(r, 7), at(r, 8)];
  const tx = s * (r0 * cx + r1 * cy + r2 * cz) + at(pose.shift, 0);
  const ty = s * (r3 * cx + r4 * cy + r5 * cz) + at(pose.shift, 1);
  const drape = spec.body?.drape === true;
  const [hx, hy] = bodyAnchor(pose);
  const fallX = -s * r1;
  const fallY = s * (1 - r4);
  for (let vertex = 0; vertex < count; vertex++) {
    const x = at(base, vertex * 3);
    const y = at(base, vertex * 3 + 1);
    const z = at(base, vertex * 3 + 2);
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    let qx = r0 * dx + r1 * dy + r2 * dz;
    let qy = r3 * dx + r4 * dy + r5 * dz;
    if (shell) {
      const qz = r6 * dx + r7 * dy + r8 * dz;
      if (drape) alphas[vertex] = at(fades, vertex) * (1 - at(hangs, vertex) * smooth(HIDE_BEHIND[0], HIDE_BEHIND[1], qz - dz));
      const flat = Math.hypot(qx, qy);
      if (qz > 0 && flat > 1e-6) {
        const stretch = Math.hypot(flat, qz) / flat;
        qx *= stretch;
        qy *= stretch;
      }
    }
    let px = s * qx + tx;
    let py = s * qy + ty;
    const hang = at(hangs, vertex);
    if (hang > 0 && drape) {
      const drop = at(drops, vertex) * hang;
      px += fallX * drop;
      py += fallY * drop;
    } else if (hang > 0) {
      px += (hx + s * x * widen - px) * hang;
      py += (hy + s * y - py) * hang;
    }
    const follow = drape ? 1 : 1 - hang;
    for (let slot = 0; slot < LINKS; slot++) {
      const link = links[vertex * LINKS + slot] ?? -1;
      if (link < 0) break;
      const weight = at(weights, vertex * LINKS + slot) * follow;
      px += weight * at(residuals, link * 2);
      py += weight * at(residuals, link * 2 + 1);
    }
    screen[vertex * 2] = px;
    screen[vertex * 2 + 1] = py - s * lift * at(rises, vertex);
  }
}

export interface BodyFrame {
  x: number;
  y: number;
  ux: number;
  uy: number;
  width: number;
  height: number;
  profile?: ArrayLike<number>;
}

export const DRAPE_COLUMNS = [0.2, 0.28, 0.36, 0.44, 0.52, 0.6] as const;
export const GARMENT_NECK = 0.19;
const COLLAR = 0.45;
const NECK_HOLD = 0.1;
const HANG_FROM = 0.1;
const HANG_TO = 0.9;
const DRAPE_RANGE = [-0.12, 0.2] as const;
const offsets = new Float64Array(DRAPE_COLUMNS.length * 2);

const collar = (y: number): number => (y < -GARMENT_NECK ? -GARMENT_NECK + (y + GARMENT_NECK) * COLLAR : y);

function drapeAt(gx: number): number {
  const across = Math.abs(gx);
  const side = gx < 0 ? 0 : DRAPE_COLUMNS.length;
  const first = DRAPE_COLUMNS[0];
  if (across <= first) return at(offsets, side) * smooth(NECK_HOLD, first, across);
  for (let column = 1; column < DRAPE_COLUMNS.length; column++) {
    const to = DRAPE_COLUMNS[column] ?? 1;
    if (across > to) continue;
    const from = DRAPE_COLUMNS[column - 1] ?? 0;
    const t = (across - from) / (to - from);
    return at(offsets, side + column - 1) + (at(offsets, side + column) - at(offsets, side + column - 1)) * t;
  }
  return at(offsets, side + DRAPE_COLUMNS.length - 1);
}

export function placeBody(mesh: Mesh, frame: BodyFrame, widen = 1, tops?: ArrayLike<number>): void {
  const { count, base, screen } = mesh;
  const { x, y, ux, uy, width, height, profile } = frame;
  for (let slot = 0; slot < offsets.length; slot++) {
    offsets[slot] = profile && tops ? Math.min(DRAPE_RANGE[1], Math.max(DRAPE_RANGE[0], at(profile, slot) - collar(-at(tops, slot % DRAPE_COLUMNS.length)))) : 0;
  }
  for (let vertex = 0; vertex < count; vertex++) {
    const gx = at(base, vertex * 3);
    const gy = profile ? collar(at(base, vertex * 3 + 1)) : at(base, vertex * 3 + 1);
    const bx = gx * width * widen;
    const by = (gy + (profile ? drapeAt(gx) * (1 - smooth(HANG_FROM, HANG_TO, gy)) : 0)) * height;
    screen[vertex * 2] = x + ux * bx - uy * by;
    screen[vertex * 2 + 1] = y + uy * bx + ux * by;
  }
}

export const residualBuffer = (): Float64Array => new Float64Array(LANDMARKS * 2);
