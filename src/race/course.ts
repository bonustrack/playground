export type PieceRole = 'floor' | 'wall' | 'hitter' | 'bumper' | 'tile' | 'door' | 'fakeDoor' | 'gate' | 'deco';
export type PieceLook =
  | 'floor'
  | 'finishFloor'
  | 'rail'
  | 'platform'
  | 'bar'
  | 'pivot'
  | 'puncher'
  | 'tile'
  | 'disk'
  | 'arm'
  | 'door'
  | 'pillar'
  | 'gate'
  | 'hammer'
  | 'pole'
  | 'bumper'
  | 'beam'
  | 'arch'
  | 'banner';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll?: number;
}

export interface Piece {
  shape: 'box' | 'cylinder';
  size: [number, number, number];
  pose: Pose;
  pitch?: number;
  color: string;
  accent: string;
  role: PieceRole;
  look: PieceLook;
  motion?: (t: number) => Pose;
}

export interface Checkpoint {
  distance: number;
  height: number;
}

export interface Course {
  pieces: Piece[];
  checkpoints: Checkpoint[];
  finishDistance: number;
  finishHeight: number;
  fallHeight: number;
  length: number;
}

export const TRACK_WIDTH = 14;
const HALF = TRACK_WIDTH / 2;
const FLOOR_THICKNESS = 1;
const EXTRA_SECTIONS = 2;
const FLOOR_PAINTS: readonly (readonly [string, string])[] = [
  ['#ff9fca', '#ffc6e0'],
  ['#86cffc', '#bfe6ff'],
  ['#ffd45e', '#ffe7a3'],
  ['#93e382', '#c6f2bb'],
  ['#b59dff', '#dad0ff'],
];
const HITTER_PAINTS: readonly (readonly [string, string])[] = [
  ['#ff4f8b', '#ffffff'],
  ['#7b5cff', '#ffffff'],
  ['#ff9f1c', '#ffffff'],
  ['#14c3b0', '#ffffff'],
];
const TILE_PAINTS = ['#ff7eb6', '#6cc9ff', '#ffd166', '#7fe39a', '#b69cff'];

interface Builder {
  pieces: Piece[];
  checkpoints: Checkpoint[];
  random: () => number;
  distance: number;
  height: number;
  paint: number;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function between(b: Builder, min: number, max: number): number {
  return min + b.random() * (max - min);
}

function whole(b: Builder, min: number, max: number): number {
  return Math.min(max, Math.floor(between(b, min, max + 1)));
}

function floorPaint(b: Builder): readonly [string, string] {
  b.paint += 1;
  return FLOOR_PAINTS[b.paint % FLOOR_PAINTS.length] ?? ['#ffffff', '#ffffff'];
}

function hitterPaint(b: Builder): readonly [string, string] {
  return HITTER_PAINTS[whole(b, 0, HITTER_PAINTS.length - 1)] ?? ['#ff4f8b', '#ffffff'];
}

function addFloor(b: Builder, from: number, to: number, rails: boolean, look: PieceLook = 'floor'): void {
  const [color, accent] = floorPaint(b);
  b.pieces.push({
    shape: 'box',
    size: [TRACK_WIDTH, FLOOR_THICKNESS, to - from],
    pose: { x: 0, y: b.height - FLOOR_THICKNESS / 2, z: -(from + to) / 2, yaw: 0 },
    color,
    accent,
    role: 'floor',
    look,
  });
  if (!rails) return;
  for (const side of [-1, 1]) {
    b.pieces.push({
      shape: 'box',
      size: [0.5, 1.2, to - from],
      pose: { x: side * (HALF + 0.25), y: b.height + 0.6, z: -(from + to) / 2, yaw: 0 },
      color: '#ffffff',
      accent: color,
      role: 'wall',
      look: 'rail',
    });
  }
}

function startSection(b: Builder, length: number, rails = true): number {
  const from = b.distance;
  addFloor(b, from, from + length, rails);
  b.checkpoints.push({ distance: from + 1.5, height: b.height });
  return from;
}

function sliders(b: Builder): void {
  startSection(b, 4);
  b.distance += 4;
  const count = whole(b, 3, 5);
  const elevators = b.random() < 0.35;
  const speed = between(b, 1.1, 1.8);
  for (let index = 0; index < count; index++) {
    const size = between(b, 3, 3.8);
    const center = b.distance + 1.5 + size / 2;
    const [color, accent] = floorPaint(b);
    const offset = b.random() * 10;
    const amplitude = between(b, 3, 4.6);
    const lane = between(b, -3, 3);
    const top = b.height;
    b.pieces.push({
      shape: 'box',
      size: [size, 0.6, size],
      pose: { x: elevators ? lane : 0, y: top - 0.3, z: -center, yaw: 0 },
      color,
      accent,
      role: 'floor',
      look: 'platform',
      motion: elevators
        ? (t) => ({ x: lane, y: top - 0.3 + Math.sin(t * speed + offset) * 1.1, z: -center, yaw: 0 })
        : (t) => ({ x: Math.sin(t * speed + offset) * amplitude, y: top - 0.3, z: -center, yaw: 0 }),
    });
    b.distance = center + size / 2;
  }
  b.distance += 1.5;
}

function sweepers(b: Builder): void {
  const length = between(b, 24, 32);
  const from = startSection(b, length);
  const bars = whole(b, 2, 4);
  for (let index = 0; index < bars; index++) {
    const distance = from + 7 + ((length - 12) * (index + 0.5)) / bars;
    const direction = b.random() < 0.5 ? 1 : -1;
    const speed = between(b, 1.5, 2.4);
    const offset = b.random() * 10;
    const doubled = b.random() < 0.55;
    const [color, accent] = hitterPaint(b);
    const levels = doubled ? [0.45, 2.45] : [0.45];
    for (const [level, lift] of levels.entries()) {
      const turn = level === 0 ? direction : -direction;
      const y = b.height + lift;
      b.pieces.push({
        shape: 'box',
        size: [TRACK_WIDTH - 1, 0.7, 0.7],
        pose: { x: 0, y, z: -distance, yaw: 0 },
        color,
        accent,
        role: 'hitter',
        look: 'bar',
        motion: (t) => ({ x: 0, y, z: -distance, yaw: turn * (t * speed + offset) }),
      });
    }
    const pivotHeight = doubled ? 3 : 1.6;
    b.pieces.push({
      shape: 'cylinder',
      size: [0.55, pivotHeight, 0.55],
      pose: { x: 0, y: b.height + pivotHeight / 2, z: -distance, yaw: 0 },
      color: '#ffffff',
      accent: color,
      role: 'wall',
      look: 'pivot',
    });
  }
  b.distance += length;
}

function punchOffset(t: number, phase: number, cycle: number): number {
  const local = (((t + phase) % cycle) + cycle) % cycle;
  const rest = cycle - 1.4;
  if (local < rest) return 0;
  if (local < rest + 0.25) return (local - rest) / 0.25;
  if (local < rest + 0.7) return 1;
  return 1 - (local - rest - 0.7) / 0.7;
}

function punchers(b: Builder): void {
  const length = between(b, 20, 27);
  const from = startSection(b, length, false);
  const count = whole(b, 4, 7);
  let side = b.random() < 0.5 ? -1 : 1;
  for (let index = 0; index < count; index++) {
    const distance = from + 5 + ((length - 9) * index) / Math.max(1, count - 1);
    const offset = b.random() * 10;
    const cycle = between(b, 1.9, 2.6);
    const rest = side * (HALF + 3.2);
    const reach = side * 6;
    const [color, accent] = hitterPaint(b);
    const y = b.height + 1;
    b.pieces.push({
      shape: 'box',
      size: [6, 2, 2.4],
      pose: { x: rest, y, z: -distance, yaw: 0 },
      color,
      accent,
      role: 'hitter',
      look: 'puncher',
      motion: (t) => ({ x: rest - reach * punchOffset(t, offset, cycle), y, z: -distance, yaw: 0 }),
    });
    side = -side;
  }
  b.distance += length;
}

function tiles(b: Builder): void {
  startSection(b, 3);
  b.distance += 3.5;
  const rows = whole(b, 7, 11);
  const columns = 6;
  const size = 2;
  const gap = 0.35;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      b.pieces.push({
        shape: 'box',
        size: [size, 0.5, size],
        pose: {
          x: (column - (columns - 1) / 2) * (size + gap) + (row % 2 === 0 ? 0 : 0.35),
          y: b.height - 0.25,
          z: -(b.distance + size / 2 + row * (size + gap)),
          yaw: 0,
        },
        color: TILE_PAINTS[(row * 2 + column) % TILE_PAINTS.length] ?? '#ff7eb6',
        accent: '#ffffff',
        role: 'tile',
        look: 'tile',
      });
    }
  }
  b.distance += rows * (size + gap) + 0.4;
}

function disks(b: Builder): void {
  startSection(b, 4);
  b.distance += 4;
  const count = whole(b, 2, 3);
  for (let index = 0; index < count; index++) {
    const radius = between(b, 4.2, 5.2);
    const center = b.distance + between(b, 0.8, 1.4) + radius;
    const direction = b.random() < 0.5 ? 1 : -1;
    const speed = between(b, 0.6, 1);
    const [color, accent] = floorPaint(b);
    const top = b.height;
    b.pieces.push({
      shape: 'cylinder',
      size: [radius, 0.6, radius],
      pose: { x: 0, y: top - 0.3, z: -center, yaw: 0 },
      color,
      accent,
      role: 'floor',
      look: 'disk',
      motion: (t) => ({ x: 0, y: top - 0.3, z: -center, yaw: direction * t * speed }),
    });
    const arms = 2;
    const [armColor, armAccent] = hitterPaint(b);
    for (let arm = 0; arm < arms; arm++) {
      const start = arm * Math.PI;
      const reach = radius / 2;
      b.pieces.push({
        shape: 'box',
        size: [0.6, 1.2, radius - 0.6],
        pose: { x: 0, y: top + 0.6, z: -center, yaw: 0 },
        color: armColor,
        accent: armAccent,
        role: 'hitter',
        look: 'arm',
        motion: (t) => {
          const angle = direction * t * speed + start;
          return { x: Math.sin(angle) * reach, y: top + 0.6, z: -center + Math.cos(angle) * reach, yaw: angle };
        },
      });
    }
    b.distance = center + radius;
  }
  b.distance += 1;
}

function doors(b: Builder): void {
  const rows = whole(b, 2, 4);
  const length = rows * 9 + 6;
  const from = startSection(b, length);
  for (let row = 0; row < rows; row++) {
    const distance = from + 6 + row * 9;
    const count = whole(b, 4, 6);
    const width = TRACK_WIDTH / count;
    const fake = new Set<number>();
    const wanted = 1;
    while (fake.size < wanted) fake.add(whole(b, 0, count - 1));
    for (let door = 0; door < count; door++) {
      b.pieces.push({
        shape: 'box',
        size: [width - 0.5, 3, 0.5],
        pose: { x: -HALF + width * (door + 0.5), y: b.height + 1.5, z: -distance, yaw: 0 },
        color: '#5aa9ff',
        accent: '#bfe0ff',
        role: fake.has(door) ? 'fakeDoor' : 'door',
        look: 'door',
      });
    }
    for (let pillar = 0; pillar <= count; pillar++) {
      b.pieces.push({
        shape: 'box',
        size: [0.5, 3.6, 0.7],
        pose: { x: -HALF + width * pillar, y: b.height + 1.8, z: -distance, yaw: 0 },
        color: '#ffffff',
        accent: '#5aa9ff',
        role: 'wall',
        look: 'pillar',
      });
    }
  }
  b.distance += length;
}

function ramp(b: Builder): void {
  startSection(b, 4);
  b.distance += 4;
  const rise = b.height > 2.5 && b.random() < 0.5 ? -between(b, 2, 3.5) : between(b, 2.5, 4.5);
  const run = between(b, 10, 14);
  const pitch = Math.atan2(rise, run);
  const slope = Math.hypot(rise, run);
  const [color, accent] = floorPaint(b);
  b.pieces.push({
    shape: 'box',
    size: [TRACK_WIDTH, FLOOR_THICKNESS, slope],
    pose: {
      x: 0,
      y: b.height + rise / 2 - (FLOOR_THICKNESS / 2) * Math.cos(pitch),
      z: -(b.distance + run / 2) - (FLOOR_THICKNESS / 2) * Math.sin(pitch),
      yaw: 0,
    },
    pitch,
    color,
    accent,
    role: 'floor',
    look: 'floor',
  });
  b.distance += run;
  b.height += rise;
}

function hammers(b: Builder): void {
  const length = between(b, 24, 30);
  const from = startSection(b, length);
  const count = whole(b, 3, 5);
  const pivotY = b.height + 7.5;
  const reach = 6;
  for (let index = 0; index < count; index++) {
    const distance = from + 6 + ((length - 10) * index) / Math.max(1, count - 1);
    const swing = between(b, 1, 1.25);
    const speed = between(b, 1.8, 2.5);
    const offset = b.random() * 10;
    const [color, accent] = hitterPaint(b);
    const angle = (t: number): number => Math.sin(t * speed + offset) * swing;
    b.pieces.push({
      shape: 'box',
      size: [1.5, 1.5, 1.9],
      pose: { x: 0, y: pivotY - reach, z: -distance, yaw: 0 },
      color,
      accent,
      role: 'hitter',
      look: 'hammer',
      motion: (t) => {
        const a = angle(t);
        return { x: Math.sin(a) * reach, y: pivotY - Math.cos(a) * reach, z: -distance, yaw: 0, roll: a };
      },
    });
    b.pieces.push({
      shape: 'cylinder',
      size: [0.12, reach, 0.12],
      pose: { x: 0, y: pivotY - reach / 2, z: -distance, yaw: 0 },
      color: '#ffffff',
      accent: color,
      role: 'deco',
      look: 'pole',
      motion: (t) => {
        const a = angle(t);
        return { x: (Math.sin(a) * reach) / 2, y: pivotY - (Math.cos(a) * reach) / 2, z: -distance, yaw: 0, roll: a };
      },
    });
    b.pieces.push({
      shape: 'box',
      size: [TRACK_WIDTH + 1.8, 0.5, 0.5],
      pose: { x: 0, y: pivotY + 0.25, z: -distance, yaw: 0 },
      color: '#ffffff',
      accent: color,
      role: 'deco',
      look: 'rail',
    });
    for (const side of [-1, 1]) {
      b.pieces.push({
        shape: 'box',
        size: [0.6, pivotY - b.height + 0.5, 0.6],
        pose: { x: side * (HALF + 0.6), y: (pivotY + b.height) / 2, z: -distance, yaw: 0 },
        color: '#ffffff',
        accent: color,
        role: 'deco',
        look: 'pillar',
      });
    }
  }
  b.distance += length;
}

function beams(b: Builder): void {
  startSection(b, 4);
  b.distance += 4;
  const count = whole(b, 4, 6);
  let x = between(b, -2, 2);
  let distance = b.distance;
  let turn = b.random() < 0.5 ? -1 : 1;
  const [color, accent] = floorPaint(b);
  for (let index = 0; index < count; index++) {
    const lean = turn * between(b, 0.25, 0.45);
    const step = 6;
    const nextX = Math.max(-4.5, Math.min(4.5, x + Math.sin(lean) * step));
    const nextDistance = distance + Math.cos(lean) * step;
    const angle = Math.atan2(nextX - x, nextDistance - distance);
    b.pieces.push({
      shape: 'box',
      size: [1.3, 0.5, Math.hypot(nextX - x, nextDistance - distance) + 1],
      pose: { x: (x + nextX) / 2, y: b.height - 0.25, z: -(distance + nextDistance) / 2, yaw: -angle },
      color,
      accent,
      role: 'floor',
      look: 'beam',
    });
    x = nextX;
    distance = nextDistance;
    turn = -turn;
  }
  b.distance = distance + 0.6;
}

function bumpers(b: Builder): void {
  const length = between(b, 22, 28);
  const from = startSection(b, length);
  const rows = whole(b, 4, 6);
  const lanes = [-4.5, -1.5, 1.5, 4.5];
  for (let row = 0; row < rows; row++) {
    const distance = from + 6 + ((length - 10) * row) / Math.max(1, rows - 1);
    const open = whole(b, 0, lanes.length - 1);
    const blocked = lanes.map((_, lane) => lane).filter((lane) => lane !== open);
    const picked = b.random() < 0.5 ? blocked : blocked.filter((_, index) => index !== whole(b, 0, blocked.length - 1));
    for (const lane of picked) {
      const [color, accent] = hitterPaint(b);
      b.pieces.push({
        shape: 'cylinder',
        size: [0.95, 1.4, 0.95],
        pose: { x: (lanes[lane] ?? 0) + between(b, -0.4, 0.4), y: b.height + 0.7, z: -distance, yaw: 0 },
        color,
        accent,
        role: 'bumper',
        look: 'bumper',
      });
    }
  }
  b.distance += length;
}

function jumps(b: Builder): void {
  startSection(b, 4);
  b.distance += 4;
  const count = whole(b, 4, 7);
  const [color, accent] = floorPaint(b);
  let x = 0;
  let height = b.height;
  for (let index = 0; index < count; index++) {
    const gap = between(b, 2.2, 3.2);
    const depth = between(b, 2.6, 3.4);
    const width = between(b, 3, 4.2);
    x = Math.max(-4, Math.min(4, x + between(b, -2.5, 2.5)));
    height = Math.max(b.height - 0.6, Math.min(b.height + 1.4, height + between(b, -0.5, 0.9)));
    const center = b.distance + gap + depth / 2;
    b.pieces.push({
      shape: 'box',
      size: [width, 0.6, depth],
      pose: { x, y: height - 0.3, z: -center, yaw: 0 },
      color,
      accent,
      role: 'floor',
      look: 'platform',
    });
    b.distance = center + depth / 2;
  }
  b.height = height;
  b.distance += 2;
}

const SECTIONS = [sliders, sweepers, punchers, tiles, disks, doors, ramp, hammers, beams, bumpers, jumps];

export function buildCourse(seed: number): Course {
  const b: Builder = { pieces: [], checkpoints: [], random: seededRandom(seed), distance: 0, height: 0, paint: 0 };
  b.paint = Math.floor(b.random() * FLOOR_PAINTS.length);

  addFloor(b, 0, 14, true);
  b.checkpoints.push({ distance: 3, height: 0 });
  b.pieces.push({
    shape: 'box',
    size: [TRACK_WIDTH, 4.5, 0.3],
    pose: { x: 0, y: 2.25, z: -13.8, yaw: 0 },
    color: '#ffffff',
    accent: '#ff4f8b',
    role: 'gate',
    look: 'gate',
  });
  b.distance = 14;

  const order = [...SECTIONS];
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(b.random() * (index + 1));
    [order[index], order[swap]] = [order[swap] ?? sliders, order[index] ?? sliders];
  }
  const extras = Array.from({ length: EXTRA_SECTIONS }, () => order[Math.floor(b.random() * order.length)] ?? sliders);
  for (const section of [...order, ...extras]) section(b);

  const from = startSection(b, 6);
  addFloor(b, from + 6, from + 20, true, 'finishFloor');
  const finishDistance = from + 8;
  b.pieces.push({
    shape: 'box',
    size: [TRACK_WIDTH + 2, 7, 1],
    pose: { x: 0, y: b.height, z: -finishDistance, yaw: 0 },
    color: '#ff4f8b',
    accent: '#ffd166',
    role: 'deco',
    look: 'arch',
  });
  b.pieces.push({
    shape: 'box',
    size: [6.2, 1.5, 0.3],
    pose: { x: 0, y: b.height + 5.3, z: -finishDistance, yaw: 0 },
    color: '#ffd166',
    accent: '#ff4f8b',
    role: 'deco',
    look: 'banner',
  });
  for (const side of [-1, 1]) {
    b.pieces.push({
      shape: 'cylinder',
      size: [0.05, 1.5, 0.05],
      pose: { x: side * 2.6, y: b.height + 6.75, z: -finishDistance, yaw: 0 },
      color: '#ffffff',
      accent: '#ffffff',
      role: 'deco',
      look: 'pole',
    });
  }
  b.distance += 20;

  return {
    pieces: b.pieces,
    checkpoints: b.checkpoints,
    finishDistance,
    finishHeight: b.height,
    fallHeight: Math.min(0, ...b.checkpoints.map((point) => point.height)) - 14,
    length: b.distance,
  };
}
