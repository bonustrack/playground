import type { AssetSpec } from './assets';
import { LANDMARKS, type Pose } from './face';
import { DRAPE_COLUMNS, GARMENT_NECK, type BodyFrame } from './mesh';
import { TEMPLATE } from './template';

const WIDE = 1.28;
const WIDE_RANGE = [1.05, 2] as const;
const BEYOND = 1.08;
const MARGIN = 1.04;
const SHOULDER = -0.08;
const SHOULDER_RANGE = [-0.3, 0.2] as const;
const SLOPE = 0.25;
const JAW_DROP = 0.02;
const STEEP = 1.2;
const NECK_BELOW = 0.02;
const OVERLAP = 0.02;
const EDGE_ROWS = [0, 0.1, 0.2] as const;
const EDGE_FROM = 0.3;
const EDGE_TO = 1.1;
const SCAN_FROM = -1;
const SCAN_TO = 0.4;
const BORDER = 0.05;
const SIDE_BORDER = 0.08;
const RATE = 0.35;
const JAW = [172, 397] as const;
const BEARD = 0.35;
const BEARD_HALF = 0.95;
const CHIN_LINE = [132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361];
const GARMENT_TOP = [0.1, 0.32] as const;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const median = (values: number[]): number | null => (values.length === 0 ? null : (values.sort((a, b) => a - b)[values.length >> 1] ?? null));

export interface Fit {
  frame: (body: BodyFrame, face: Pose, person: ImageData | null, width: number, height: number) => BodyFrame;
  reset: () => void;
}

const fallbackProfile = (across: number): number[] => {
  const outer = DRAPE_COLUMNS[DRAPE_COLUMNS.length - 1] ?? 0;
  const side = DRAPE_COLUMNS.map((column) => SHOULDER - SLOPE * (outer - column) * across);
  return [...side, ...side];
};

export function createFit(): Fit {
  let wide: number | null = null;
  let shift: number | null = null;
  let tops: number[] | null = null;
  const profile = new Float64Array(DRAPE_COLUMNS.length * 2);
  const ease = (current: number | null, target: number): number => (current === null ? target : current + (target - current) * RATE);

  const measure = (body: BodyFrame, head: Pose, person: ImageData, width: number, height: number): void => {
    const { ux, uy } = body;
    const span = body.width;
    const sx = person.width / width;
    const sy = person.height / height;
    const step = 1 / (span * Math.max(sx, sy));
    const border = Math.round(person.width * BORDER);
    const pixel = (u: number, v: number): [number, number] => [Math.round((body.x + (ux * u - uy * v) * span) * sx), Math.round((body.y + (uy * u + ux * v) * span) * sy)];
    const sample = (u: number, v: number): number => {
      const [x, y] = pixel(u, v);
      if (x < 0 || y < 0 || x >= person.width || y >= person.height) return -1;
      return at(person.data, (y * person.width + x) * 4 + 3) >= 128 ? 1 : 0;
    };
    const inside = (u: number, v: number): boolean => {
      const [x, y] = pixel(u, v);
      return x >= border && y >= 0 && x < person.width - border && y < person.height;
    };
    const edges = [-1, 1].map((side) => {
      const found: number[] = [];
      const cut: number[] = [];
      for (const v of EDGE_ROWS) {
        if (sample(side * EDGE_FROM, v) !== 1) continue;
        for (let u = EDGE_FROM; u <= EDGE_TO; u += step) {
          const hit = sample(side * u, v);
          if (hit === 1) continue;
          (hit === 0 && inside(side * u, v) ? found : cut).push(u - step / 2);
          break;
        }
      }
      return { edge: median(found), cut: median(cut) };
    });
    const [left = null, right = null] = edges.map(({ edge }) => edge);
    const both = left !== null && right !== null;
    const reach = Math.max(left ?? 0, right ?? 0, ...edges.map(({ cut }) => (cut ?? 0) * BEYOND));
    const measured = both ? left + right : reach > 0 ? 2 * reach : null;
    if (measured !== null) wide = ease(wide, Math.min(WIDE_RANGE[1], Math.max(WIDE_RANGE[0], measured * MARGIN)));
    shift = ease(shift, both ? (right - left) / 2 : 0);
    const across = wide ?? WIDE;
    const centre = shift ?? 0;
    const top = (u: number): number | null => {
      let seen = false;
      for (let v = SCAN_FROM; v <= SCAN_TO; v += step) {
        const hit = sample(centre + u, v);
        if (hit < 0) continue;
        if (hit === 0) {
          seen = true;
          continue;
        }
        return seen ? v : null;
      }
      return null;
    };
    const clear = (u: number): boolean => {
      const [x] = pixel(centre + u, 0);
      return x >= person.width * SIDE_BORDER && x < person.width * (1 - SIDE_BORDER);
    };
    const jaw = Math.max(
      ...JAW.map((index) => {
        const dx = at(head.points, index * 3) - body.x;
        const dy = at(head.points, index * 3 + 1) - body.y;
        return (dy * ux - dx * uy) / span;
      }),
    );
    const sides = [-1, 1].map((side) => {
      const found: (number | null)[] = [];
      let last: number | null = null;
      for (let column = DRAPE_COLUMNS.length - 1; column >= 0; column--) {
        const u = (DRAPE_COLUMNS[column] ?? 0) * across;
        const v = clear(side * u) ? top(side * u) : null;
        const gap = column < DRAPE_COLUMNS.length - 1 ? ((DRAPE_COLUMNS[column + 1] ?? 0) - (DRAPE_COLUMNS[column] ?? 0)) * across : 0;
        const fits: boolean = v !== null && v >= jaw && (last === null ? v >= SHOULDER_RANGE[0] && v <= SHOULDER_RANGE[1] : last - v <= STEEP * gap && v - last <= STEEP * gap);
        found[column] = fits ? v : null;
        last = fits ? v : last === null ? null : last - SLOPE * gap;
      }
      return found;
    });
    if (!sides.some((found) => found.some((v) => v !== null))) return;
    const reachOf = (column: number): number => (DRAPE_COLUMNS[column] ?? 0) * across;
    const filled = sides.flatMap((found, side) => {
      const known = found.map((v, column) => v ?? sides[1 - side]?.[column] ?? null);
      known[0] ??= jaw + JAW_DROP * across;
      return known.map((value, column) => {
        if (value !== null && value !== undefined) return value;
        let inner = column - 1;
        while (inner > 0 && (known[inner] ?? null) === null) inner--;
        let outer = column + 1;
        while (outer < known.length && (known[outer] ?? null) === null) outer++;
        const from = known[inner] ?? SHOULDER;
        const to = known[outer];
        if (to === null || to === undefined) return from + SLOPE * (reachOf(column) - reachOf(inner));
        return from + ((to - from) * (reachOf(column) - reachOf(inner))) / (reachOf(outer) - reachOf(inner));
      });
    });
    tops = tops ? tops.map((value, slot) => ease(value, at(filled, slot))) : filled;
  };

  return {
    frame(body, face, person, width, height) {
      if (person) measure(body, face, person, width, height);
      const across = wide ?? WIDE;
      const centre = shift ?? 0;
      const current = tops ?? fallbackProfile(across);
      const base = (at(current, 0) + at(current, DRAPE_COLUMNS.length)) / 2 + NECK_BELOW * across;
      const line = base + GARMENT_NECK * across;
      for (let slot = 0; slot < profile.length; slot++) profile[slot] = (at(current, slot) - line) / across - OVERLAP;
      const span = body.width;
      return {
        x: body.x + (body.ux * centre - body.uy * line) * span,
        y: body.y + (body.uy * centre + body.ux * line) * span,
        ux: body.ux,
        uy: body.uy,
        width: span * across,
        height: body.height * across,
        profile,
      };
    },
    reset() {
      wide = null;
      shift = null;
      tops = null;
    },
  };
}

export function createBeard(): (pose: Pose) => Pose {
  const grown: Pose = { scale: 1, rotation: new Float64Array(9), shift: new Float64Array(3), points: new Float32Array(LANDMARKS * 3) };
  const weights = CHIN_LINE.map((index) => Math.max(0, 1 - (at(TEMPLATE, index * 3) / BEARD_HALF) ** 2));
  return (pose) => {
    grown.scale = pose.scale;
    grown.rotation = pose.rotation;
    grown.shift = pose.shift;
    grown.points.set(pose.points);
    const dx = at(pose.rotation, 1) * pose.scale * BEARD;
    const dy = at(pose.rotation, 4) * pose.scale * BEARD;
    CHIN_LINE.forEach((index, slot) => {
      const weight = at(weights, slot);
      grown.points[index * 3] = at(pose.points, index * 3) + dx * weight;
      grown.points[index * 3 + 1] = at(pose.points, index * 3 + 1) + dy * weight;
    });
    return grown;
  };
}

export function garmentTops(image: HTMLImageElement, spec: AssetSpec): number[] {
  const [[[left, row], [from]] = [[0, 0], [0, 0]], [[right], [to]] = [[1, 0], [1, 0]]] = spec.pins;
  const unit = (right - left) / (to - from || 1);
  const height = spec.size[1];
  const columns = DRAPE_COLUMNS.length * 2;
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return DRAPE_COLUMNS.map(() => GARMENT_NECK);
  DRAPE_COLUMNS.forEach((column, k) => {
    for (const [slot, side] of [
      [k * 2, -1],
      [k * 2 + 1, 1],
    ] as const) {
      context.drawImage(image, Math.round((left + right) / 2 + side * column * unit), 0, 1, height, slot, 0, 1, height);
    }
  });
  const data = context.getImageData(0, 0, columns, height).data;
  return DRAPE_COLUMNS.map((_, k) => {
    const first = (slot: number): number => {
      let y = 0;
      while (y < height && at(data, (y * columns + slot) * 4 + 3) <= 128) y++;
      return y;
    };
    const top = (first(k * 2) + first(k * 2 + 1)) / 2;
    return Math.min(GARMENT_TOP[1], Math.max(GARMENT_TOP[0], (row - top) / unit));
  });
}
