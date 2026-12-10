import { BEACH_FROM, BLOCK, GRID, HALF, LANE_OFFSET, ROAD } from '../world/layout';
import { trafficLight } from '../world/props';

const LINES: readonly number[] = Array.from({ length: GRID + 1 }, (_, index) => -HALF + index * BLOCK);
const WALK_LINE = ROAD / 2 + 1.6;
const LAST_LINE = GRID;
const BOX = ROAD / 2;
export const SIGNAL_CYCLE = 34;
export const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

interface WalkNode {
  id: number;
  x: number;
  z: number;
  edges: number[];
  beach: boolean;
}

export interface WalkEdge {
  id: number;
  a: number;
  b: number;
  cross: 'x' | 'z' | null;
  ox: number;
  oz: number;
  latMin: number;
  latMax: number;
  length: number;
  sand: boolean;
}

export interface WalkGraph {
  nodes: WalkNode[];
  edges: WalkEdge[];
}

const GRID_SIDE = (GRID + 1) * 2;
const BEACH_COLUMNS = [BEACH_FROM + 11, BEACH_FROM + 23];

function coord(index: number): number {
  return (LINES[index >> 1] ?? 0) + (index & 1 ? WALK_LINE : -WALK_LINE);
}

function validCity(index: number): boolean {
  return index >= 1 && index <= GRID_SIDE - 2;
}

export function buildWalkGraph(): WalkGraph {
  const nodes: WalkNode[] = [];
  const edges: WalkEdge[] = [];
  const at = new Map<string, number>();
  const node = (x: number, z: number, beach: boolean): number => {
    const key = `${x.toFixed(2)}:${z.toFixed(2)}`;
    const found = at.get(key);
    if (found !== undefined) return found;
    const id = nodes.length;
    nodes.push({ id, x, z, edges: [], beach });
    at.set(key, id);
    return id;
  };
  const link = (
    a: number,
    b: number,
    cross: 'x' | 'z' | null,
    ox: number,
    oz: number,
    latMin: number,
    latMax: number,
    sand: boolean,
  ): void => {
    const from = nodes[a];
    const to = nodes[b];
    if (!from || !to) return;
    const id = edges.length;
    edges.push({ id, a, b, cross, ox, oz, latMin, latMax, length: Math.hypot(to.x - from.x, to.z - from.z), sand });
    from.edges.push(id);
    to.edges.push(id);
  };
  const promenade = GRID_SIDE - 1;
  for (let gx = 1; gx <= promenade; gx++) {
    for (let gz = 1; gz <= GRID_SIDE - 2; gz++) {
      const x = coord(gx);
      const z = coord(gz);
      const here = node(x, z, false);
      if (gx < promenade && validCity(gx)) {
        const right = node(coord(gx + 1), z, false);
        if (gx % 2 === 1) {
          const side = gz % 2 === 1 ? 1 : -1;
          link(here, right, null, 0, side, 0.25, 1.05, false);
        } else link(here, right, 'z', 0, 1, -0.9, 0.9, false);
      }
      if (gz < GRID_SIDE - 2) {
        const down = node(x, coord(gz + 1), false);
        if (gx === promenade) link(here, down, null, 1, 0, -1.2, 1.2, false);
        else if (gz % 2 === 1) {
          const side = gx % 2 === 1 ? 1 : -1;
          link(here, down, null, side, 0, 0.25, 1.05, false);
        } else link(here, down, 'x', 1, 0, -0.9, 0.9, false);
      }
    }
  }
  for (let gz = 1; gz <= GRID_SIDE - 2; gz++) {
    const z = coord(gz);
    const shore = node(coord(promenade), z, false);
    let previous = shore;
    for (const x of BEACH_COLUMNS) {
      const sand = node(x, z, true);
      const before = nodes[previous];
      if (before) link(previous, sand, null, 0, 1, -2, 2, true);
      previous = sand;
      if (gz < GRID_SIDE - 2) link(sand, node(x, coord(gz + 1), true), null, 1, 0, -2.5, 2.5, true);
    }
  }
  return { nodes, edges };
}

export function otherEnd(edge: WalkEdge, from: number): number {
  return edge.a === from ? edge.b : edge.a;
}

export function signalAt(axis: 'x' | 'z', seconds: number): { color: 'green' | 'yellow' | 'red'; left: number } {
  const offset = axis === 'x' ? SIGNAL_CYCLE / 2 : 0;
  const phase = (((seconds + offset) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  const color = trafficLight(axis, seconds);
  const left = color === 'red' ? SIGNAL_CYCLE - phase : color === 'yellow' ? 17 - phase : 14 - phase;
  return { color, left };
}

export interface LaneSegment {
  id: number;
  i: number;
  j: number;
  dir: number;
  sx: number;
  sz: number;
  ex: number;
  ez: number;
  next: number;
}

export interface LaneNet {
  segments: LaneSegment[];
  byKey: Map<string, number>;
  intersection: (i: number, j: number) => { x: number; z: number };
}

export function buildLanes(): LaneNet {
  const segments: LaneSegment[] = [];
  const byKey = new Map<string, number>();
  for (let i = 0; i <= LAST_LINE; i++) {
    for (let j = 0; j <= LAST_LINE; j++) {
      for (let dir = 0; dir < 4; dir++) {
        const [fx, fz] = DIRS[dir] ?? [0, 0];
        const ni = i + fx;
        const nj = j + fz;
        if (ni < 0 || nj < 0 || ni > LAST_LINE || nj > LAST_LINE) continue;
        const rx = -fz;
        const rz = fx;
        const cx = LINES[i] ?? 0;
        const cz = LINES[j] ?? 0;
        const nx = LINES[ni] ?? 0;
        const nz = LINES[nj] ?? 0;
        const id = segments.length;
        segments.push({
          id,
          i,
          j,
          dir,
          sx: cx + fx * BOX + rx * LANE_OFFSET,
          sz: cz + fz * BOX + rz * LANE_OFFSET,
          ex: nx - fx * BOX + rx * LANE_OFFSET,
          ez: nz - fz * BOX + rz * LANE_OFFSET,
          next: ni * (LAST_LINE + 1) + nj,
        });
        byKey.set(`${i}:${j}:${dir}`, id);
      }
    }
  }
  return { segments, byKey, intersection: (i, j) => ({ x: LINES[i] ?? 0, z: LINES[j] ?? 0 }) };
}

export function segmentFrom(net: LaneNet, node: number, dir: number): LaneSegment | undefined {
  const i = Math.floor(node / (LAST_LINE + 1));
  const j = node % (LAST_LINE + 1);
  const id = net.byKey.get(`${i}:${j}:${dir}`);
  return id === undefined ? undefined : net.segments[id];
}

export function locateLane(
  net: LaneNet,
  x: number,
  z: number,
  yaw: number,
): { segment: LaneSegment; along: number; offset: number } | null {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let best: { segment: LaneSegment; along: number; offset: number } | null = null;
  let bestScore = Infinity;
  for (const segment of net.segments) {
    const [dx, dz] = DIRS[segment.dir] ?? [0, 0];
    const facing = dx * fx + dz * fz;
    if (facing < 0.5) continue;
    const length = Math.hypot(segment.ex - segment.sx, segment.ez - segment.sz);
    const along = (x - segment.sx) * dx + (z - segment.sz) * dz;
    if (along < -BOX - 6 || along > length + 2) continue;
    const offset = (x - segment.sx) * -dz + (z - segment.sz) * dx;
    const score = Math.abs(offset) + Math.max(0, -along) * 0.5 + Math.max(0, along - length) + (1 - facing) * 4;
    if (score < bestScore) {
      bestScore = score;
      best = { segment, along: Math.max(0, Math.min(length, along)), offset };
    }
  }
  return best && bestScore < 6 ? best : null;
}
