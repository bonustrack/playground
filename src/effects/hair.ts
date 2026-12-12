import { project, type Pose } from './face';
import type { BodyFrame } from './mesh';
import { GUARD, type HairTexture, type Rgb, type SkinTone } from './overlay';
import type { PersonMask, Tracker } from './vision';

const SIZE = 256;
const STRIP = 128;
const SPAN = 9;
const LEFT = 4.5;
const TOP = 3;
const PLATE = 192;
const SKIN_MS = 400;
const STALE_MS = 400;
const FOREHEAD = [151, 108, 337, 69, 299];
const CHEEKS = [50, 280, 205, 425];
const LEFT_CHEEK = [50, 205, 187, 123, 147, 116];
const RIGHT_CHEEK = [280, 425, 411, 352, 376, 345];
const TONE_RANK = 0.35;
const CORE = [33, 133, 159, 145, 263, 362, 386, 374, 1, 98, 327, 2, 61, 291, 17, 152];
const CORE_SCALE = 1.12;
const BARE_ABOVE = -1.25;
const BARE_ON = 0.08;
const BARE_OFF = 0.16;
const BARE_LEAST = 30;
const MOVED = 0.25;
const MOVED_SCALE = 0.06;
const MOVED_TURN = 0.08;
const OUTSIDE = '#b4b4b4';
const FEATHER = 3;
const SKULL = { y: -0.4, depth: 0.95, wide: 1.1, tall: 1.37, low: 0.35, shade: 0.25 };
const CROWN = -1.45;
const BROW = -0.55;
const HAIRLINE_BAND = 0.25;
const HAIRLINE_SAMPLES = 24;
const HAIRLINE_SPAN = 0.45;
const TONE_RATE = 0.35;
const COLUMN_END = 0.6;
const DOME_FALL = 0.22;
const COLUMN_BAND = 0.2;
const COLUMN_REACH = 0.95;
const COLUMN_HUE = 0.08;
const COLUMN_LEAST = 6;
const COLUMN_SKIP = 2;
const COLUMN_GAIN = [0.65, 1.2] as const;
const COLUMN_BLUR = 0.25;
const ABOVE_SKIP = 2;
const CHEST = [3, 5.8, 1.4] as const;
const TONE_LEAST = 30;

export type StripMode = 'all' | 'outside';

interface Head {
  x: number;
  y: number;
  scale: number;
  cos: number;
  sin: number;
  turn: number;
}

interface PersonAlpha {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface StripInput {
  mode: StripMode;
  person: PersonAlpha;
  body: BodyFrame;
  backdrop: boolean;
  moved: boolean;
  width: number;
  height: number;
}

export interface Hair {
  ready: () => boolean;
  version: () => number;
  bare: () => boolean;
  stale: (pose: Pose) => boolean;
  capture: (frame: CanvasImageSource, width: number, height: number, pose: Pose, model: Tracker<PersonMask>, now: number) => boolean;
  strip: (pose: Pose, input: StripInput) => void;
  texture: (pose: Pose) => HairTexture;
  skin: () => SkinTone | null;
  skinSource: () => string;
  side: () => number;
  paint: (target: CanvasRenderingContext2D, pose: Pose, opacity: number, cut: boolean) => void;
  reset: () => void;
}

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function headOf(pose: Pose): Head {
  const roll = Math.atan2(at(pose.rotation, 3), at(pose.rotation, 0));
  return { x: at(pose.shift, 0), y: at(pose.shift, 1), scale: pose.scale, cos: Math.cos(roll), sin: Math.sin(roll), turn: at(pose.rotation, 2) };
}

const movedFrom = (from: Head, to: Head): boolean =>
  Math.hypot(to.x - from.x, to.y - from.y) > MOVED * from.scale || Math.abs(to.scale / from.scale - 1) > MOVED_SCALE || Math.abs(to.turn - from.turn) > MOVED_TURN;

function convex(points: (readonly [number, number])[]): (readonly [number, number])[] {
  const order = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain: (readonly [number, number])[] = [];
  for (const pass of [order, [...order].reverse()]) {
    const start = chain.length;
    for (const point of pass) {
      while (chain.length >= start + 2 && cross(chain[chain.length - 2] ?? point, chain[chain.length - 1] ?? point, point) <= 0) chain.pop();
      chain.push(point);
    }
    chain.pop();
  }
  return chain;
}

type Affine = [number, number, number, number, number, number];

function cropTransform(head: Head, size: number): Affine {
  const k = size / (SPAN * head.scale);
  const { x, y, cos, sin } = head;
  return [k * cos, -k * sin, k * sin, k * cos, -k * (cos * x + sin * y) + (LEFT * size) / SPAN, -k * (-sin * x + cos * y) + (TOP * size) / SPAN];
}

function frameTransform(head: Head, size: number): Affine {
  const m = (head.scale * SPAN) / size;
  const { x, y, cos, sin, scale } = head;
  return [cos * m, sin * m, -sin * m, cos * m, x - cos * scale * LEFT + sin * scale * TOP, y - sin * scale * LEFT - cos * scale * TOP];
}

const apply = (t: readonly number[], x: number, y: number): [number, number] => [at(t, 0) * x + at(t, 2) * y + at(t, 4), at(t, 1) * x + at(t, 3) * y + at(t, 5)];

function canvas(width: number, height: number, cpu = false): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d', { willReadFrequently: cpu });
  if (!context) throw new Error('No 2D canvas');
  return [element, context];
}

function spread(source: Float32Array, target: Float32Array, scratch: Float32Array, size: number, radius: number, grow: boolean): void {
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const to = Math.min(size - 1, x + radius);
      let value = source[row + Math.max(0, x - radius)] ?? 0;
      for (let k = Math.max(0, x - radius) + 1; k <= to; k++) {
        const next = source[row + k] ?? 0;
        if (grow ? next > value : next < value) value = next;
      }
      scratch[row + x] = value;
    }
  }
  for (let y = 0; y < size; y++) {
    const from = Math.max(0, y - radius);
    const to = Math.min(size - 1, y + radius);
    for (let x = 0; x < size; x++) {
      let value = scratch[from * size + x] ?? 0;
      for (let k = from + 1; k <= to; k++) {
        const next = scratch[k * size + x] ?? 0;
        if (grow ? next > value : next < value) value = next;
      }
      target[y * size + x] = value;
    }
  }
}

function soften(values: Float32Array, scratch: Float32Array, size: number, radius: number): void {
  const span = radius * 2 + 1;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = at(values, row) * (radius + 1);
    for (let d = 1; d <= radius; d++) sum += at(values, row + Math.min(size - 1, d));
    for (let x = 0; x < size; x++) {
      scratch[row + x] = sum / span;
      sum += at(values, row + Math.min(size - 1, x + radius + 1)) - at(values, row + Math.max(0, x - radius));
    }
  }
  for (let x = 0; x < size; x++) {
    let sum = at(scratch, x) * (radius + 1);
    for (let d = 1; d <= radius; d++) sum += at(scratch, Math.min(size - 1, d) * size + x);
    for (let y = 0; y < size; y++) {
      values[y * size + x] = sum / span;
      sum += at(scratch, Math.min(size - 1, y + radius + 1) * size + x) - at(scratch, Math.max(0, y - radius) * size + x);
    }
  }
}

function fillPolygon(polygon: readonly (readonly [number, number])[], size: number, target: Float32Array): void {
  target.fill(0);
  let minX = size;
  let minY = size;
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of polygon) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const crossings: number[] = [];
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(size - 1, Math.ceil(maxY)); y++) {
    const py = y + 0.5;
    crossings.length = 0;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i] ?? [0, 0];
      const [xj, yj] = polygon[j] ?? [0, 0];
      if (yi > py !== yj > py) crossings.push(((xj - xi) * (py - yi)) / (yj - yi) + xi);
    }
    if (crossings.length === 0) continue;
    for (let x = Math.max(0, Math.floor(minX)); x <= Math.min(size - 1, Math.ceil(maxX)); x++) {
      const px = x + 0.5;
      let hit = false;
      for (const crossing of crossings) if (px < crossing) hit = !hit;
      if (hit) target[y * size + x] = 1;
    }
  }
}

interface Level {
  width: number;
  height: number;
  color: Float32Array;
  weight: Float32Array;
}

function pyramid(width: number, height: number): Level[] {
  const levels: Level[] = [];
  let w = width;
  let h = height;
  for (;;) {
    levels.push({ width: w, height: h, color: new Float32Array(w * h * 3), weight: new Float32Array(w * h) });
    if (w <= 2 || h <= 2) return levels;
    w = Math.ceil(w / 2);
    h = Math.ceil(h / 2);
  }
}

interface Tap {
  index: [number, number, number, number];
  weight: [number, number, number, number];
}

const newTap = (): Tap => ({ index: [0, 0, 0, 0], weight: [0, 0, 0, 0] });

function aim(tap: Tap, width: number, height: number, fx: number, fy: number): Tap {
  const x = Math.min(width - 1, Math.max(0, fx));
  const y = Math.min(height - 1, Math.max(0, fy));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const ax = x - x0;
  const ay = y - y0;
  tap.index[0] = y0 * width + x0;
  tap.index[1] = y0 * width + x1;
  tap.index[2] = y1 * width + x0;
  tap.index[3] = y1 * width + x1;
  tap.weight[0] = (1 - ax) * (1 - ay);
  tap.weight[1] = ax * (1 - ay);
  tap.weight[2] = (1 - ax) * ay;
  tap.weight[3] = ax * ay;
  return tap;
}

function read(values: Float32Array, tap: Tap, stride = 1, channel = 0): number {
  const { index, weight } = tap;
  return (
    at(values, index[0] * stride + channel) * weight[0] +
    at(values, index[1] * stride + channel) * weight[1] +
    at(values, index[2] * stride + channel) * weight[2] +
    at(values, index[3] * stride + channel) * weight[3]
  );
}

function pullPush(levels: Level[]): Float32Array {
  for (let index = 1; index < levels.length; index++) {
    const fine = levels[index - 1];
    const coarse = levels[index];
    if (!fine || !coarse) break;
    coarse.color.fill(0);
    coarse.weight.fill(0);
    for (let y = 0; y < fine.height; y++) {
      for (let x = 0; x < fine.width; x++) {
        const from = y * fine.width + x;
        const to = (y >> 1) * coarse.width + (x >> 1);
        coarse.weight[to] = at(coarse.weight, to) + at(fine.weight, from) / 4;
        for (let channel = 0; channel < 3; channel++) coarse.color[to * 3 + channel] = at(coarse.color, to * 3 + channel) + at(fine.color, from * 3 + channel) / 4;
      }
    }
  }
  const tap = newTap();
  for (let index = levels.length - 2; index >= 0; index--) {
    const fine = levels[index];
    const coarse = levels[index + 1];
    if (!fine || !coarse) continue;
    for (let y = 0; y < fine.height; y++) {
      for (let x = 0; x < fine.width; x++) {
        const spot = y * fine.width + x;
        const known = Math.min(1, at(fine.weight, spot));
        if (known >= 1) continue;
        aim(tap, coarse.width, coarse.height, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5);
        for (let channel = 0; channel < 3; channel++) fine.color[spot * 3 + channel] = at(fine.color, spot * 3 + channel) + (1 - known) * read(coarse.color, tap, 3, channel);
        fine.weight[spot] = known + (1 - known) * read(coarse.weight, tap);
      }
    }
  }
  const top = levels[0];
  if (!top) return new Float32Array(0);
  for (let spot = 0; spot < top.weight.length; spot++) {
    const weight = Math.max(1e-4, at(top.weight, spot));
    for (let channel = 0; channel < 3; channel++) top.color[spot * 3 + channel] = at(top.color, spot * 3 + channel) / weight;
  }
  return top.color;
}

const ROW_SAMPLES = 4;
const ROW_SKIP = 2;
const NECK_HALF = 0.95;
const NECK_DROP = 0.75;
const SHOULDER_FALL = 0.45;
const SHOULDER_OUT = 0.44;
const ARM_SLOPE = 1.2;
const BIN = 0.1;
const BINS = 50;

const leftSide = new Float32Array(3);
const rightSide = new Float32Array(3);

function sideAverage(color: Float32Array, known: Float32Array, row: number, from: number, step: number, width: number, out: Float32Array): boolean {
  let found = 0;
  let skipped = 0;
  let first = -1;
  out.fill(0);
  for (let x = from; x >= 0 && x < width && found < ROW_SAMPLES; x += step) {
    const spot = row + x;
    if (at(known, spot) <= 0) continue;
    if (first < 0) first = spot;
    if (skipped < ROW_SKIP) {
      skipped += 1;
      continue;
    }
    out[0] = at(out, 0) + at(color, spot * 3);
    out[1] = at(out, 1) + at(color, spot * 3 + 1);
    out[2] = at(out, 2) + at(color, spot * 3 + 2);
    found += 1;
  }
  if (found > 0) {
    for (let channel = 0; channel < 3; channel++) out[channel] = at(out, channel) / found;
    return true;
  }
  if (first < 0) return false;
  for (let channel = 0; channel < 3; channel++) out[channel] = at(color, first * 3 + channel);
  return true;
}

function fillRows(
  color: Float32Array,
  known: Float32Array,
  fallback: Float32Array,
  width: number,
  height: number,
  out: Float32Array,
  scratch: Float32Array,
  passes: number,
  region: Float32Array | null = null,
): void {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let x = 0;
    while (x < width) {
      const spot = row + x;
      if (at(known, spot) > 0) {
        out[spot * 3] = at(color, spot * 3);
        out[spot * 3 + 1] = at(color, spot * 3 + 1);
        out[spot * 3 + 2] = at(color, spot * 3 + 2);
        x += 1;
        continue;
      }
      let end = x;
      while (end < width && at(known, row + end) <= 0) end += 1;
      const hasLeft = sideAverage(color, known, row, x - 1, -1, width, leftSide);
      const hasRight = sideAverage(color, known, row, end, 1, width, rightSide);
      for (let k = x; k < end; k++) {
        const target = (row + k) * 3;
        const t = (k - x + 1) / (end - x + 1);
        for (let channel = 0; channel < 3; channel++) {
          const a = at(leftSide, channel);
          const b = at(rightSide, channel);
          out[target + channel] = hasLeft && hasRight ? a + (b - a) * t : hasLeft ? a : hasRight ? b : at(fallback, target + channel);
        }
      }
      x = end;
    }
  }
  for (let pass = 0; pass < passes; pass++) {
    scratch.set(out);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 0; x < width; x++) {
        const spot = y * width + x;
        if (at(known, spot) > 0 || (region !== null && at(region, spot) <= 0.5)) continue;
        const up = region === null || at(region, spot - width) > 0.5 ? spot - width : spot;
        const down = region === null || at(region, spot + width) > 0.5 ? spot + width : spot;
        for (let channel = 0; channel < 3; channel++) {
          out[spot * 3 + channel] = (at(scratch, up * 3 + channel) + 2 * at(scratch, spot * 3 + channel) + at(scratch, down * 3 + channel)) / 4;
        }
      }
    }
  }
}

function fillFromAbove(color: Float32Array, known: Float32Array, out: Float32Array, side: Float32Array, width: number, height: number): void {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let last = -Infinity;
    for (let x = 0; x < width; x++) {
      if (at(known, row + x) > 0) last = x;
      side[row + x] = x - last;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (at(known, row + x) > 0) last = x;
      side[row + x] = Math.min(at(side, row + x), last - x);
    }
  }
  for (let x = 0; x < width; x++) {
    let near = -1;
    let run = 0;
    let since = 0;
    for (let y = 0; y < height; y++) {
      const spot = y * width + x;
      if (at(known, spot) > 0) {
        run = since === 0 && near >= 0 ? run + 1 : 1;
        near = spot;
        since = 0;
        continue;
      }
      since += 1;
      if (near < 0) continue;
      const skip = Math.min(ABOVE_SKIP, run - 1);
      const from = near - skip * width;
      const up = since + skip;
      const across = at(side, spot);
      const weight = Number.isFinite(across) ? (across * across) / (across * across + up * up) : 1;
      for (let channel = 0; channel < 3; channel++) out[spot * 3 + channel] = at(out, spot * 3 + channel) + (at(color, from * 3 + channel) - at(out, spot * 3 + channel)) * weight;
    }
  }
}

const lum = (rgb: readonly number[]): number => 0.299 * at(rgb, 0) + 0.587 * at(rgb, 1) + 0.114 * at(rgb, 2);

function typical(list: Rgb[], least: number): Rgb | null {
  if (list.length < least) return null;
  list.sort((a, b) => lum(a) - lum(b));
  const from = Math.floor(list.length * 0.35);
  const to = Math.max(from + 1, Math.ceil(list.length * 0.65));
  const middle = list.slice(from, to);
  return [0, 1, 2].map((channel) => middle.reduce((sum, rgb) => sum + at(rgb, channel), 0) / middle.length) as Rgb;
}

const ease = (current: Rgb | null, next: Rgb): Rgb => (current ? [0, 1, 2].map((channel) => at(current, channel) + (at(next, channel) - at(current, channel)) * TONE_RATE) as Rgb : next);

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1] ?? 0;
}

export function createHair(): Hair {
  const [crop, cropCtx] = canvas(SIZE, SIZE);
  const [patch, patchCtx] = canvas(SIZE, SIZE, true);
  const [cutPatch, cutCtx] = canvas(SIZE, SIZE, true);
  const count = SIZE * SIZE;
  const strips = STRIP * STRIP;
  const raw = new Float32Array(count);
  const closed = new Float32Array(count);
  const smooth = new Float32Array(count);
  const scratch = new Float32Array(count);
  const wide = new Float32Array(count);
  const wider = new Float32Array(count);
  const soft = new Float32Array(count);
  const fringe = new Float32Array(count);
  const edgeMask = new Float32Array(count);
  const domeFall = new Float32Array(count);
  const faceFine = new Float32Array(count);
  const stripSoft = new Float32Array(count);
  const stripFringe = new Float32Array(count);
  const mask = new Uint8Array(count * 2);
  const grown = new Float32Array(strips);
  const stripScratch = new Float32Array(strips);
  const face = new Float32Array(strips);
  const core = new Float32Array(strips);
  const forehead = new Float32Array(strips);
  const shading = new Float32Array(strips);
  const bodyKnown = new Float32Array(strips);
  const bodyColor = new Float32Array(strips * 3);
  const bodyFill = new Float32Array(strips * 3);
  const bodyScratch = new Float32Array(strips * 3);
  const torso = new Float32Array(strips);
  const personAt = new Float32Array(strips);
  const bodyU = new Float32Array(strips);
  const bodyV = new Float32Array(strips);
  const binTop = new Float32Array(BINS * 2 + 1);
  const binHair = new Uint8Array(BINS * 2 + 1);
  const binLine = new Float32Array(BINS * 2 + 1);
  const blend = new Float32Array(strips);
  const bodyLevels = pyramid(STRIP, STRIP);
  const skinLevels = pyramid(STRIP, STRIP);
  const skinKnown = new Float32Array(strips);
  const skinFill = new Float32Array(strips * 3);
  const skinRegion = new Float32Array(strips);
  const regionMask = new Float32Array(strips);
  const skullPoint = new Float64Array(3);
  const tap = newTap();
  const plateTap = newTap();
  const field = new Uint8Array(STRIP * 4);
  const columnGain = new Float32Array(STRIP).fill(1);
  const strandTone = new Float32Array(3);
  const underTone = new Float32Array(4);
  const columnLevel = new Float32Array(SIZE);
  const columnScratch = new Float32Array(SIZE);
  const fillPixels = patchCtx.createImageData(SIZE, SIZE);
  const cutPixels = cutCtx.createImageData(SIZE, SIZE);
  const restColor = new Float32Array(strips * 3);
  const backShare = new Float32Array(strips);
  const bodyShare = new Float32Array(strips);
  let pixels: Uint8ClampedArray | null = null;
  let plateLevels: Level[] = [];
  let plate: Float32Array | null = null;
  let plateKnown: Float32Array | null = null;
  let plateFilled = new Float32Array(0);
  let plateScratch = new Float32Array(0);
  let plateSide = new Float32Array(0);
  let plateHeight = 0;
  let head: Head | null = null;
  let capturedAt = -Infinity;
  let version = 0;
  let painted = false;
  let fills = 0;
  let bodyKnownCount = 0;
  let skinMid: Rgb | null = null;
  let skinAt = -Infinity;
  let skinSource = '';
  let sideLight = 0;
  let fieldVersion = 0;
  let bareScore = 0;

  const reset = (): void => {
    head = null;
    capturedAt = -Infinity;
    painted = false;
    fills = 0;
    bodyKnownCount = 0;
    skinMid = null;
    skinSource = '';
    skinAt = -Infinity;
    sideLight = 0;
    bareScore = 0;
    plate = null;
    plateKnown = null;
    underTone.fill(0);
  };

  const toCrop = (pose: Pose, index: number, size: number): [number, number] => {
    const t = cropTransform(head ?? headOf(pose), size);
    return apply(t, at(pose.points, index * 3), at(pose.points, index * 3 + 1));
  };

  const patchAt = (pose: Pose, index: number): { rgb: [number, number, number]; hair: number } | null => {
    if (!pixels) return null;
    const [cx, cy] = toCrop(pose, index, SIZE);
    const x0 = Math.round(cx) - 2;
    const y0 = Math.round(cy) - 2;
    if (x0 < 0 || y0 < 0 || x0 + 5 > SIZE || y0 + 5 > SIZE) return null;
    let red = 0;
    let green = 0;
    let blue = 0;
    let strands = 0;
    for (let y = y0; y < y0 + 5; y++) {
      for (let x = x0; x < x0 + 5; x++) {
        const spot = y * SIZE + x;
        red += at(pixels, spot * 4) / 255 / 25;
        green += at(pixels, spot * 4 + 1) / 255 / 25;
        blue += at(pixels, spot * 4 + 2) / 255 / 25;
        strands += at(wide, spot) / 25;
      }
    }
    return { rgb: [red, green, blue], hair: strands };
  };

  const belowHairline = (from: number, to: number, top: number): Rgb[] => {
    if (!pixels) return [];
    const unit = SIZE / SPAN;
    const cx = LEFT * unit;
    const start = Math.floor((TOP + top) * unit);
    const crown = Math.max(1, Math.floor((TOP + CROWN - 0.3) * unit));
    const band = Math.max(2, Math.round(HAIRLINE_BAND * unit));
    const found: Rgb[] = [];
    for (let x = Math.round(cx + from * unit); x <= Math.round(cx + to * unit); x += 2) {
      if (x < 0 || x >= SIZE) continue;
      let line = -1;
      for (let y = start; y >= crown; y--) {
        if (at(wide, y * SIZE + x) > 0.4) {
          line = y;
          break;
        }
      }
      if (line < 0 || start - line < 4) continue;
      for (let y = line + 2; y <= Math.min(start, line + 2 + band); y++) {
        const spot = y * SIZE + x;
        if (at(wide, spot) > 0.1) continue;
        found.push([at(pixels, spot * 4) / 255, at(pixels, spot * 4 + 1) / 255, at(pixels, spot * 4 + 2) / 255]);
      }
    }
    return found;
  };

  const skinColumns = (fresh: boolean): void => {
    if (!pixels || !skinMid) return;
    const unit = SIZE / SPAN;
    const crown = Math.max(1, Math.floor((TOP + CROWN - 0.3) * unit));
    const bottom = Math.min(SIZE - 1, Math.floor((TOP + COLUMN_END) * unit));
    const band = Math.max(2, Math.round(COLUMN_BAND * unit));
    const midLevel = lum(skinMid);
    const midSum = skinMid[0] + skinMid[1] + skinMid[2] + 1e-3;
    let found = 0;
    let centre = 0;
    let centreCount = 0;
    for (let x = 0; x < SIZE; x++) {
      const hx = x / unit - LEFT;
      columnLevel[x] = -1;
      if (Math.abs(hx) > COLUMN_REACH) continue;
      let seen = -1;
      let total = 0;
      let count = 0;
      for (let y = crown; y <= bottom && count < band; y++) {
        const spot = y * SIZE + x;
        const strands = at(wide, spot);
        if (strands > 0.4) {
          seen = y;
          if (count > 0) break;
          continue;
        }
        if (seen < 0 || y - seen <= COLUMN_SKIP || strands > 0.1) continue;
        const r = at(pixels, spot * 4) / 255;
        const g = at(pixels, spot * 4 + 1) / 255;
        const b = at(pixels, spot * 4 + 2) / 255;
        const sum = r + g + b + 1e-3;
        const level = 0.299 * r + 0.587 * g + 0.114 * b;
        if (Math.abs(r / sum - skinMid[0] / midSum) + Math.abs(g / sum - skinMid[1] / midSum) > COLUMN_HUE || level < midLevel * 0.45 || level > midLevel * 1.7) {
          if (count > 0) break;
          continue;
        }
        total += level;
        count += 1;
      }
      if (count < 2) continue;
      columnLevel[x] = total / count;
      found += 1;
      if (Math.abs(hx) < 0.45) {
        centre += total / count;
        centreCount += 1;
      }
    }
    const middle = centreCount > 0 ? centre / centreCount : midLevel;
    let previous = -1;
    for (let x = 0; x <= SIZE; x++) {
      if (x < SIZE && at(columnLevel, x) < 0) continue;
      const right = x < SIZE ? at(columnLevel, x) : previous >= 0 ? at(columnLevel, previous) : middle;
      const left = previous >= 0 ? at(columnLevel, previous) : right;
      for (let k = previous + 1; k < x; k++) columnLevel[k] = previous < 0 || x >= SIZE ? left : left + ((right - left) * (k - previous)) / (x - previous);
      previous = x;
    }
    const radius = Math.max(1, Math.round(COLUMN_BLUR * unit));
    for (let pass = 0; pass < 2; pass++) {
      columnScratch.set(columnLevel);
      for (let x = 0; x < SIZE; x++) {
        let sum = 0;
        for (let d = -radius; d <= radius; d++) sum += at(columnScratch, Math.min(SIZE - 1, Math.max(0, x + d)));
        columnLevel[x] = sum / (radius * 2 + 1);
      }
    }
    for (let x = 0; x < STRIP; x++) {
      const level = found < COLUMN_LEAST ? middle : (at(columnLevel, x * 2) + at(columnLevel, x * 2 + 1)) / 2;
      const gain = Math.min(COLUMN_GAIN[1], Math.max(COLUMN_GAIN[0], level / Math.max(0.02, middle)));
      const next = fresh ? at(columnGain, x) + (gain - at(columnGain, x)) * TONE_RATE : gain;
      columnGain[x] = next;
      for (let channel = 0; channel < 3; channel++) field[x * 4 + channel] = Math.round(Math.min(1, Math.max(0, at(skinMid, channel) * next)) * 255);
      field[x * 4 + 3] = 255;
    }
    fieldVersion += 1;
  };

  const sampleTones = (source: Uint8ClampedArray, frameWidth: number, frameHeight: number, ta: number, tb: number, tc: number, td: number, te: number, tf: number): void => {
    const unit = SIZE / SPAN;
    const strands: Rgb[] = [];
    const top: Rgb[] = [];
    const color = (spot: number): Rgb => [at(source, spot * 4) / 255, at(source, spot * 4 + 1) / 255, at(source, spot * 4 + 2) / 255];
    for (let y = 1; y < SIZE; y += 3) {
      const hy = y / unit - TOP;
      for (let x = 1; x < SIZE; x += 3) {
        const spot = y * SIZE + x;
        if (at(smooth, spot) > 0.9) strands.push(color(spot));
        else if (hy > CHEST[0] && hy < CHEST[1] && Math.abs(x / unit - LEFT) < CHEST[2] && at(wide, spot) < 0.05) {
          const fx = ta * x + tc * y + te;
          const fy = tb * x + td * y + tf;
          if (fx >= 0 && fy >= 0 && fx < frameWidth && fy < frameHeight) top.push(color(spot));
        }
      }
    }
    const hairTone = typical(strands, TONE_LEAST);
    const topTone = typical(top, TONE_LEAST);
    if (hairTone) strandTone.set(hairTone);
    underTone.set(topTone && hairTone ? [...topTone, 1] : [0, 0, 0, 0]);
  };

  const leastHairy = (pose: Pose): Rgb | null => {
    const patches = [...FOREHEAD, ...CHEEKS].flatMap((index) => {
      const found = patchAt(pose, index);
      return found ? [found] : [];
    });
    patches.sort((a, b) => a.hair - b.hair);
    return patches[0]?.rgb ?? null;
  };

  const sampleSkin = (pose: Pose, now: number): void => {
    if (now - skinAt < SKIN_MS) return;
    skinAt = now;
    const clean = (list: number[]): Rgb[] =>
      list.flatMap((index) => {
        const found = patchAt(pose, index);
        return found && found.hair < 0.08 ? [found.rgb] : [];
      });
    let next = typical(belowHairline(-HAIRLINE_SPAN, HAIRLINE_SPAN, BROW), HAIRLINE_SAMPLES);
    let source = next ? 'hairline' : '';
    if (!next) {
      const patches = clean(FOREHEAD);
      const found = patches.length > 0 ? patches : clean(CHEEKS);
      found.sort((a, b) => lum(a) - lum(b));
      next = found[Math.floor((found.length - 1) * TONE_RANK)] ?? (skinMid ? null : leastHairy(pose));
      source = found.length === 0 ? (next ? 'fallback' : skinSource) : patches.length > 0 ? 'forehead' : 'cheeks';
    }
    skinSource = source;
    if (next) skinMid = ease(skinMid, next);
    const level = (list: number[]): number | null => {
      const values = list.flatMap((index) => {
        const spot = patchAt(pose, index);
        return spot && spot.hair < 0.3 ? [0.299 * spot.rgb[0] + 0.587 * spot.rgb[1] + 0.114 * spot.rgb[2]] : [];
      });
      return values.length > 1 ? median(values) : null;
    };
    const left = level(LEFT_CHEEK);
    const right = level(RIGHT_CHEEK);
    if (left !== null && right !== null && left + right > 0.02) {
      const next = Math.min(0.25, Math.max(-0.25, (1.2 * (right - left)) / (right + left)));
      sideLight += (next - sideLight) * 0.35;
    }
  };

  const capture: Hair['capture'] = (frame, frameWidth, frameHeight, pose, model, now) => {
    const current = headOf(pose);
    cropCtx.setTransform(1, 0, 0, 1, 0, 0);
    cropCtx.fillStyle = OUTSIDE;
    cropCtx.fillRect(0, 0, SIZE, SIZE);
    cropCtx.setTransform(...cropTransform(current, SIZE));
    cropCtx.drawImage(frame, 0, 0);
    cropCtx.setTransform(1, 0, 0, 1, 0, 0);
    const result = model.run(crop);
    if (!result) return false;
    const { data, width, height } = result;
    const [ta, tb, tc, td, te, tf] = frameTransform(current, SIZE);
    for (let y = 0; y < SIZE; y++) {
      const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / SIZE));
      for (let x = 0; x < SIZE; x++) {
        const fx = ta * (x + 0.5) + tc * (y + 0.5) + te;
        const fy = tb * (x + 0.5) + td * (y + 0.5) + tf;
        const seen = fx >= 0 && fy >= 0 && fx < frameWidth && fy < frameHeight;
        raw[y * SIZE + x] = seen ? at(data, sy * width + Math.min(width - 1, Math.floor(((x + 0.5) * width) / SIZE))) : 0;
      }
    }
    spread(raw, closed, scratch, SIZE, 2, true);
    spread(closed, closed, scratch, SIZE, 1, false);
    const cx = (LEFT * SIZE) / SPAN;
    const cy = ((TOP - 0.45) * SIZE) / SPAN;
    const rx = (1.3 * SIZE) / SPAN;
    const ry = (1.6 * SIZE) / SPAN;
    const fresh = head !== null && now - capturedAt < STALE_MS && !movedFrom(head, current);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const spot = y * SIZE + x;
        const ellipse = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        const value = ellipse <= 1 ? at(closed, spot) : at(raw, spot);
        smooth[spot] = fresh ? (at(smooth, spot) + value) / 2 : value;
      }
    }
    spread(smooth, wide, scratch, SIZE, 2, true);
    spread(wide, wider, scratch, SIZE, 2, true);
    soft.set(wide);
    soften(soft, scratch, SIZE, FEATHER);
    fringe.set(wide);
    soften(fringe, scratch, SIZE, 1);
    edgeMask.set(smooth);
    soften(edgeMask, scratch, SIZE, 1);
    stripSoft.set(wider);
    soften(stripSoft, scratch, SIZE, FEATHER);
    stripFringe.set(wider);
    soften(stripFringe, scratch, SIZE, 1);
    const unit = SIZE / SPAN;
    const fall = 1 / (DOME_FALL * unit);
    for (let y = 0; y < SIZE; y++) {
      const zone = smoothstep(CROWN, CROWN + 0.3, y / unit - TOP);
      for (let x = 0; x < SIZE; x++) {
        const spot = y * SIZE + x;
        const edge = x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1;
        const dome = Math.max(smoothstep(0.3, 0.6, at(wide, spot)), zone * smoothstep(0.04, 0.96, at(soft, spot)), y > 0 ? at(domeFall, spot - SIZE) - fall : 0);
        domeFall[spot] = dome;
        mask[spot * 2] = edge ? 0 : Math.round(at(edgeMask, spot) * 255);
        mask[spot * 2 + 1] = edge ? 0 : Math.round(dome * 255);
      }
    }
    pixels = cropCtx.getImageData(0, 0, SIZE, SIZE).data;
    sampleTones(pixels, frameWidth, frameHeight, ta, tb, tc, td, te, tf);
    head = current;
    capturedAt = now;
    version += 1;
    sampleSkin(pose, now);
    skinColumns(fresh);
    return true;
  };

  const shoulderLine = (toFrame: Affine, chinX: number, chinY: number, body: BodyFrame, iod: number): void => {
    const [ta, tb, tc, td, te, tf] = toFrame;
    const { ux, uy } = body;
    const span = (body.width * SHOULDER_OUT) / iod;
    binTop.fill(Infinity);
    binHair.fill(0);
    for (let y = 0; y < STRIP; y++) {
      for (let x = 0; x < STRIP; x++) {
        const spot = y * STRIP + x;
        const dx = ta * (x + 0.5) + tc * (y + 0.5) + te - chinX;
        const dy = tb * (x + 0.5) + td * (y + 0.5) + tf - chinY;
        const u = (dx * ux + dy * uy) / iod;
        const v = (dy * ux - dx * uy) / iod;
        bodyU[spot] = u;
        bodyV[spot] = v;
        const bin = Math.round(u / BIN) + BINS;
        if (bin < 0 || bin > BINS * 2 || v < 0) continue;
        if (v < 2.5 && at(grown, spot) > 0.3) binHair[bin] = 1;
        if (at(personAt, spot) > 0.5 && v < at(binTop, bin)) binTop[bin] = v;
      }
    }
    binLine.fill(NECK_DROP);
    for (const side of [-1, 1]) {
      const inner = Math.round((side * NECK_HALF) / BIN) + BINS;
      let outer = Math.round((side * span) / BIN) + BINS;
      let outerV = NECK_DROP + SHOULDER_FALL;
      let measured = false;
      let seen = false;
      for (let bin = inner; bin >= 0 && bin <= BINS * 2; bin += side) {
        if (at(binHair, bin) > 0) {
          seen = true;
          continue;
        }
        if (!seen) continue;
        const edge = at(binTop, bin);
        if (Number.isFinite(edge)) {
          outer = bin;
          outerV = Math.min(NECK_DROP + 2.5, Math.max(NECK_DROP - 0.3, edge));
          measured = true;
        }
        break;
      }
      const width = Math.max(1, Math.abs(outer - inner));
      for (let bin = inner; bin >= 0 && bin <= BINS * 2; bin += side) {
        const t = Math.abs(bin - inner) / width;
        const edge = at(binTop, bin);
        binLine[bin] = t <= 1 ? NECK_DROP + (outerV - NECK_DROP) * t * t : measured ? (Number.isFinite(edge) ? edge : Infinity) : outerV + (t - 1) * width * BIN * ARM_SLOPE;
      }
    }
    for (let spot = 0; spot < strips; spot++) {
      const bin = Math.min(BINS * 2, Math.max(0, Math.round(at(bodyU, spot) / BIN) + BINS));
      const line = at(binLine, bin);
      torso[spot] = Number.isFinite(line) ? smoothstep(line - 0.04, line + 0.12, at(bodyV, spot)) : 0;
    }
  };

  const updatePlate = (input: StripInput, toStrip: Affine, toCrop: Affine, source: Uint8ClampedArray): Float32Array | null => {
    const height = Math.max(1, Math.round((PLATE * input.height) / input.width));
    if (!plate || !plateKnown || height !== plateHeight) {
      plateHeight = height;
      plate = new Float32Array(PLATE * height * 3);
      plateKnown = new Float32Array(PLATE * height);
      plateLevels = pyramid(PLATE, height);
      plateFilled = new Float32Array(PLATE * height * 3);
      plateScratch = new Float32Array(PLATE * height * 3);
      plateSide = new Float32Array(PLATE * height);
    }
    const { person } = input;
    const scaleX = input.width / PLATE;
    const scaleY = input.height / height;
    const top = plateLevels[0];
    if (!top) return null;
    const [sa, sb, sc, sd, se, sf] = toStrip;
    const [ca, cb, cc, cd, ce, cf] = toCrop;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < PLATE; x++) {
        const spot = y * PLATE + x;
        const fx = (x + 0.5) * scaleX;
        const fy = (y + 0.5) * scaleY;
        const px = Math.min(person.width - 1, Math.floor((fx / input.width) * person.width));
        const py = Math.min(person.height - 1, Math.floor((fy / input.height) * person.height));
        const someone = at(person.data, (py * person.width + px) * 4 + 3) / 255;
        const ix = Math.floor(sa * fx + sc * fy + se);
        const iy = Math.floor(sb * fx + sd * fy + sf);
        const strands = ix >= 0 && iy >= 0 && ix < STRIP && iy < STRIP ? at(grown, iy * STRIP + ix) : 0;
        const cropX = Math.floor(ca * fx + cc * fy + ce);
        const cropY = Math.floor(cb * fx + cd * fy + cf);
        if (someone < 0.15 && strands < 0.15 && cropX >= 0 && cropY >= 0 && cropX < SIZE && cropY < SIZE) {
          const known = at(plateKnown, spot) > 0;
          const from = (cropY * SIZE + cropX) * 4;
          for (let channel = 0; channel < 3; channel++) {
            const value = at(source, from + channel) / 255;
            plate[spot * 3 + channel] = known ? at(plate, spot * 3 + channel) + (value - at(plate, spot * 3 + channel)) * 0.15 : value;
          }
          plateKnown[spot] = 1;
        }
        const weight = at(plateKnown, spot);
        top.weight[spot] = weight;
        for (let channel = 0; channel < 3; channel++) top.color[spot * 3 + channel] = at(plate, spot * 3 + channel) * weight;
      }
    }
    fillRows(plate, plateKnown, pullPush(plateLevels), PLATE, height, plateFilled, plateScratch, 2);
    fillFromAbove(plate, plateKnown, plateFilled, plateSide, PLATE, height);
    return plateFilled;
  };

  const strip: Hair['strip'] = (pose, input) => {
    const source = pixels;
    if (!head || !source) return;
    for (let y = 0; y < STRIP; y++) {
      for (let x = 0; x < STRIP; x++) {
        const a = y * 2 * SIZE + x * 2;
        grown[y * STRIP + x] = (at(wider, a) + at(wider, a + 1) + at(wider, a + SIZE) + at(wider, a + SIZE + 1)) / 4;
      }
    }
    const toStrip = cropTransform(head, STRIP);
    const toFrame = frameTransform(head, STRIP);
    const outline = GUARD.map((index) => apply(toStrip, at(pose.points, index * 3), at(pose.points, index * 3 + 1)));
    fillPolygon(outline, STRIP, face);
    soften(face, stripScratch, STRIP, 1);
    fillPolygon(
      outline.map(([x, y]) => [x * (SIZE / STRIP), y * (SIZE / STRIP)] as const),
      SIZE,
      faceFine,
    );
    soften(faceFine, scratch, SIZE, 1);
    const inner = convex(CORE.map((index) => apply(toStrip, at(pose.points, index * 3), at(pose.points, index * 3 + 1))));
    const middleX = inner.reduce((sum, [x]) => sum + x, 0) / Math.max(1, inner.length);
    const middleY = inner.reduce((sum, [, y]) => sum + y, 0) / Math.max(1, inner.length);
    fillPolygon(
      inner.map(([x, y]) => [middleX + (x - middleX) * CORE_SCALE, middleY + (y - middleY) * CORE_SCALE] as const),
      STRIP,
      core,
    );
    soften(core, stripScratch, STRIP, 1);
    const { body, person } = input;
    const unit = STRIP / SPAN;
    project(pose, 0, SKULL.y, SKULL.depth, skullPoint);
    const [skullX, skullY] = apply(toStrip, at(skullPoint, 0), at(skullPoint, 1));
    const [ta, tb, tc, td, te, tf] = toFrame;
    for (let y = 0; y < STRIP; y++) {
      for (let x = 0; x < STRIP; x++) {
        const fx = ta * (x + 0.5) + tc * (y + 0.5) + te;
        const fy = tb * (x + 0.5) + td * (y + 0.5) + tf;
        const px = Math.min(person.width - 1, Math.max(0, Math.floor((fx / input.width) * person.width)));
        const py = Math.min(person.height - 1, Math.max(0, Math.floor((fy / input.height) * person.height)));
        personAt[y * STRIP + x] = fx < 0 || fy < 0 || fx >= input.width || fy >= input.height ? 0 : at(person.data, (py * person.width + px) * 4 + 3) / 255;
      }
    }
    shoulderLine(toFrame, at(pose.points, 152 * 3), at(pose.points, 152 * 3 + 1), body, head.scale);
    const skin = skinMid ? [skinMid[0] / (skinMid[0] + skinMid[1] + skinMid[2] + 1e-3), skinMid[1] / (skinMid[0] + skinMid[1] + skinMid[2] + 1e-3)] : null;
    const bodyTop = bodyLevels[0];
    const skinBase = skinLevels[0];
    if (!bodyTop || !skinBase) return;
    const tone = skinMid ?? [0.75, 0.6, 0.5];
    const toneLevel = lum(tone);
    let knownBody = 0;
    let crownCount = 0;
    let crownHair = 0;
    for (let pass = 0; pass < 2 && knownBody < 12; pass++) {
      knownBody = 0;
      for (let y = 0; y < STRIP; y++) {
        for (let x = 0; x < STRIP; x++) {
          const spot = y * STRIP + x;
          const someone = at(personAt, spot);
          if (pass === 0) {
            const above = Math.max(0, skullY - y);
            const reach = Math.hypot((x - skullX) / (SKULL.wide * unit), above / (SKULL.tall * unit));
            forehead[spot] = (1 - smoothstep(0.9, 1, reach)) * (1 - smoothstep(SKULL.low, SKULL.low + 0.25, (y - skullY) / unit + SKULL.y));
            shading[spot] = 1 - SKULL.shade * smoothstep(0.45, 1, reach);
            blend[spot] = at(torso, spot) * smoothstep(0.02, 0.2, someone);
          }
          const a = (y * 2 * SIZE + x * 2) * 4;
          const red = at(source, a) / 255;
          const green = at(source, a + 1) / 255;
          const blue = at(source, a + 2) / 255;
          const total = red + green + blue + 1e-3;
          const skinLike = pass === 0 && skin !== null && Math.abs(red / total - at(skin, 0)) + Math.abs(green / total - at(skin, 1)) < 0.045;
          const known = someone > 0.7 && at(grown, spot) < 0.1 && at(torso, spot) > 0.5 && at(face, spot) < 0.01 && !skinLike ? 1 : 0;
          if (pass === 0) {
            const level = 0.299 * red + 0.587 * green + 0.114 * blue;
            const clear =
              skinLike && (at(face, spot) > 0.6 || at(forehead, spot) > 0.6) && at(grown, spot) < 0.05 && level > toneLevel * 0.7 && level < toneLevel * 1.35 ? 1 : 0;
            skinKnown[spot] = clear;
            skinBase.weight[spot] = clear;
            skinBase.color[spot * 3] = red * clear;
            skinBase.color[spot * 3 + 1] = green * clear;
            skinBase.color[spot * 3 + 2] = blue * clear;
            if (someone > 0.5 && at(forehead, spot) > 0.5 && (y + 0.5) / unit - TOP < BARE_ABOVE) {
              crownCount += 1;
              if (at(grown, spot) > 0.3) crownHair += 1;
            }
            skinRegion[spot] = Math.max(smoothstep(0.5, 1, at(face, spot)), at(forehead, spot));
          }
          knownBody += known;
          bodyTop.weight[spot] = known;
          bodyKnown[spot] = known;
          bodyTop.color[spot * 3] = red * known;
          bodyTop.color[spot * 3 + 1] = green * known;
          bodyTop.color[spot * 3 + 2] = blue * known;
          bodyColor[spot * 3] = red;
          bodyColor[spot * 3 + 1] = green;
          bodyColor[spot * 3 + 2] = blue;
        }
      }
    }
    let bodyHair = false;
    for (let spot = 0; spot < strips && !bodyHair; spot++) bodyHair = at(torso, spot) > 0.5 && at(grown, spot) > 0.3;
    const phase = fills % 3;
    const first = fills === 0;
    fills += 1;
    if (crownCount > BARE_LEAST) {
      const share = crownHair / crownCount;
      const target = share < BARE_ON ? 1 : share > BARE_OFF ? 0 : bareScore > 0.5 ? 1 : 0;
      bareScore = first ? target : bareScore + (target - bareScore) * 0.5;
    }
    if (bareScore > 0.5) {
      painted = false;
      return;
    }
    if (!bodyHair) bodyKnownCount = 0;
    else if (first || phase === 0 || bodyKnownCount === 0) {
      fillRows(bodyColor, bodyKnown, pullPush(bodyLevels), STRIP, STRIP, bodyFill, bodyScratch, 3, torso);
      bodyKnownCount = knownBody;
    }
    if (first || phase === 1) {
      for (let spot = 0; spot < strips; spot++) regionMask[spot] = at(skinRegion, spot) > 0.01 ? 1 : 0;
      fillRows(bodyColor, skinKnown, pullPush(skinLevels), STRIP, STRIP, skinFill, bodyScratch, 2, regionMask);
    }
    const plateFill = input.backdrop ? null : first || input.moved || phase === 2 || !plate ? updatePlate(input, toStrip, cropTransform(head, SIZE), source) : plateFilled;
    for (let spot = 0; spot < strips; spot++) {
      const skinWeight = at(skinRegion, spot);
      const bodyWeight = (bodyKnownCount > 0 ? at(blend, spot) : 0) * (1 - skinWeight);
      backShare[spot] = 1 - skinWeight - bodyWeight;
      bodyShare[spot] = bodyWeight;
      for (let channel = 0; channel < 3; channel++) restColor[spot * 3 + channel] = at(bodyFill, spot * 3 + channel) * bodyWeight + at(skinFill, spot * 3 + channel) * at(shading, spot) * skinWeight;
    }
    const fill = fillPixels.data;
    const cut = cutPixels.data;
    const toFrameFine = frameTransform(head, SIZE);
    const toPlateX = PLATE / input.width;
    const toPlateY = plateHeight / input.height;
    const fine = SIZE / SPAN;
    const ellipseX = skullX * (SIZE / STRIP);
    const ellipseY = skullY * (SIZE / STRIP) - 0.05 * fine;
    const [ma, mb, mc, md, me, mf] = toFrameFine;
    fill.fill(0);
    if (input.backdrop) cut.fill(0);
    for (let y = 1; y < SIZE - 1; y++) {
      for (let x = 1; x < SIZE - 1; x++) {
        const spot = y * SIZE + x;
        if (at(stripSoft, spot) <= 0.15 && at(stripFringe, spot) <= 0.25) continue;
        aim(tap, STRIP, STRIP, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5);
        const skinSide = read(skinRegion, tap);
        const feathered = smoothstep(0.15, 0.85, at(stripSoft, spot) + (at(soft, spot) - at(stripSoft, spot)) * skinSide);
        const crisp = smoothstep(0.25, 0.75, at(stripFringe, spot) + (at(fringe, spot) - at(stripFringe, spot)) * skinSide);
        if (feathered <= 0 && crisp <= 0) continue;
        const loose = crisp + (Math.max(crisp, feathered) - crisp) * read(bodyShare, tap);
        if (loose <= 0) continue;
        const inFace = at(faceFine, spot);
        const strands = loose + (smoothstep(0.45, 0.8, at(smooth, spot)) - loose) * inFace;
        const zone = input.mode === 'all' ? 1 : smoothstep(0, 0.15, (Math.hypot((x - ellipseX) / (1.3 * fine), (y - ellipseY) / (1.6 * fine)) - 1) * 1.45);
        let guard = read(core, tap);
        if (inFace > 0 && skin) {
          const red = at(source, spot * 4) / 255;
          const green = at(source, spot * 4 + 1) / 255;
          const blue = at(source, spot * 4 + 2) / 255;
          const total = red + green + blue + 1e-3;
          const ratio = (0.299 * red + 0.587 * green + 0.114 * blue) / toneLevel;
          const hue = Math.abs(red / total - at(skin, 0)) + Math.abs(green / total - at(skin, 1));
          guard = Math.max(guard, inFace * (1 - smoothstep(0.035, 0.07, hue)) * smoothstep(0.5, 0.68, ratio) * (1 - smoothstep(1.5, 1.8, ratio)));
        }
        const r = strands * (1 - guard) * zone;
        if (r <= 0) continue;
        const backWeight = read(backShare, tap);
        if (input.backdrop) {
          const kept = 1 - backWeight;
          cut[spot * 4 + 3] = Math.round(r * backWeight * 255);
          for (let channel = 0; channel < 3; channel++) fill[spot * 4 + channel] = Math.round((kept > 0.004 ? read(restColor, tap, 3, channel) / kept : 0) * 255);
          fill[spot * 4 + 3] = Math.round(r * kept * 255);
          continue;
        }
        const sampled = plateFill !== null && backWeight > 0;
        if (sampled) {
          const fx = ma * (x + 0.5) + mc * (y + 0.5) + me;
          const fy = mb * (x + 0.5) + md * (y + 0.5) + mf;
          aim(plateTap, PLATE, plateHeight, fx * toPlateX - 0.5, fy * toPlateY - 0.5);
        }
        for (let channel = 0; channel < 3; channel++) {
          const back = sampled ? read(plateFill, plateTap, 3, channel) : 0;
          fill[spot * 4 + channel] = Math.round((back * backWeight + read(restColor, tap, 3, channel)) * 255);
        }
        fill[spot * 4 + 3] = Math.round(r * 255);
      }
    }
    patchCtx.putImageData(fillPixels, 0, 0);
    if (input.backdrop) cutCtx.putImageData(cutPixels, 0, 0);
    painted = true;
  };

  return {
    ready: () => head !== null,
    version: () => version,
    bare: () => bareScore > 0.5,
    stale: (pose) => head !== null && movedFrom(head, headOf(pose)),
    capture,
    strip,
    texture(pose) {
      const current = headOf(pose);
      const k = 1 / (SPAN * current.scale);
      const { x, y, cos, sin } = current;
      return {
        data: mask,
        size: SIZE,
        version,
        field,
        fieldWidth: STRIP,
        fieldVersion,
        map: [k * cos, k * sin, -k * (cos * x + sin * y) + LEFT / SPAN, -k * sin, k * cos, k * (sin * x - cos * y) + TOP / SPAN],
        under: underTone,
        strands: strandTone,
      };
    },
    skin: () => (skinMid ? { mid: skinMid, side: sideLight } : null),
    skinSource: () => skinSource,
    side: () => sideLight,
    paint(target, pose, opacity, cut) {
      if (!painted) return;
      target.save();
      target.globalAlpha = opacity;
      target.imageSmoothingEnabled = true;
      target.setTransform(...frameTransform(headOf(pose), SIZE));
      if (cut) target.globalCompositeOperation = 'destination-out';
      target.drawImage(cut ? cutPatch : patch, 0, 0);
      target.restore();
    },
    reset,
  };
}
