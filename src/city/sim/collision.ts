export type Surface = 'concrete' | 'metal' | 'wood' | 'tile' | 'sand' | 'water';

export interface Box {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  surface: Surface;
}

export interface Hull {
  x: number;
  y: number;
  z: number;
  half: number;
  height: number;
}

export interface WorldHit {
  t: number;
  box: Box;
  axis: 0 | 1 | 2;
  sign: number;
}

export interface CollisionWorld {
  readonly boxes: readonly Box[];
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly floor: number;
}

const SKIN = 0.002;
const TOUCH = 0.0005;

export function createCollision(boxes: readonly Box[], floor: number): CollisionWorld {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box.minX);
    maxX = Math.max(maxX, box.maxX);
    minZ = Math.min(minZ, box.minZ);
    maxZ = Math.max(maxZ, box.maxZ);
  }
  return { boxes, minX, maxX, minZ, maxZ, floor };
}

export function hullBlocked(world: CollisionWorld, hull: Hull): boolean {
  const minX = hull.x - hull.half;
  const maxX = hull.x + hull.half;
  const minZ = hull.z - hull.half;
  const maxZ = hull.z + hull.half;
  const minY = hull.y;
  const maxY = hull.y + hull.height;
  for (const box of world.boxes) {
    if (box.minX < maxX && box.maxX > minX && box.minZ < maxZ && box.maxZ > minZ && box.minY < maxY && box.maxY > minY) return true;
  }
  return false;
}

function lowOf(box: Box, axis: 0 | 1 | 2): number {
  return axis === 0 ? box.minX : axis === 1 ? box.minY : box.minZ;
}

function highOf(box: Box, axis: 0 | 1 | 2): number {
  return axis === 0 ? box.maxX : axis === 1 ? box.maxY : box.maxZ;
}

function hullLow(hull: Hull, axis: 0 | 1 | 2): number {
  return axis === 0 ? hull.x - hull.half : axis === 1 ? hull.y : hull.z - hull.half;
}

function hullHigh(hull: Hull, axis: 0 | 1 | 2): number {
  return axis === 0 ? hull.x + hull.half : axis === 1 ? hull.y + hull.height : hull.z + hull.half;
}

export function sweep(world: CollisionWorld, hull: Hull, axis: 0 | 1 | 2, delta: number): number {
  if (delta === 0) return 0;
  const a: 0 | 1 | 2 = axis === 0 ? 1 : 0;
  const b: 0 | 1 | 2 = axis === 2 ? 1 : 2;
  const loA = hullLow(hull, a);
  const hiA = hullHigh(hull, a);
  const loB = hullLow(hull, b);
  const hiB = hullHigh(hull, b);
  const loAxis = hullLow(hull, axis);
  const hiAxis = hullHigh(hull, axis);
  let allowed = delta;
  for (const box of world.boxes) {
    if (!(lowOf(box, a) < hiA && highOf(box, a) > loA && lowOf(box, b) < hiB && highOf(box, b) > loB)) continue;
    if (allowed > 0) {
      const boxLo = lowOf(box, axis);
      if (boxLo < hiAxis - TOUCH) continue;
      const room = Math.max(0, boxLo - hiAxis - SKIN);
      if (room < allowed) allowed = room;
    } else {
      const boxHi = highOf(box, axis);
      if (boxHi > loAxis + TOUCH) continue;
      const room = Math.min(0, boxHi - loAxis + SKIN);
      if (room > allowed) allowed = room;
    }
  }
  return allowed;
}

export function raycast(
  world: CollisionWorld,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number,
  radius = 0,
): WorldHit | null {
  let best: WorldHit | null = null;
  let limit = maxT;
  let near = 0;
  let far = 0;
  let axis: 0 | 1 | 2 = 0;
  let sign = 0;
  const origin = [ox, oy, oz] as const;
  const direction = [dx, dy, dz] as const;
  const clip = (box: Box, slab: 0 | 1 | 2): boolean => {
    const start = origin[slab];
    const step = direction[slab];
    const lo = lowOf(box, slab) - radius;
    const hi = highOf(box, slab) + radius;
    if (step === 0) return start >= lo && start <= hi;
    let t0 = (lo - start) / step;
    let t1 = (hi - start) / step;
    let entry = -1;
    if (t0 > t1) {
      const swap = t0;
      t0 = t1;
      t1 = swap;
      entry = 1;
    }
    if (t0 > near) {
      near = t0;
      axis = slab;
      sign = entry;
    }
    if (t1 < far) far = t1;
    return near <= far;
  };
  for (const box of world.boxes) {
    near = 0;
    far = limit;
    sign = 0;
    if (!clip(box, 0) || !clip(box, 1) || !clip(box, 2)) continue;
    if ((sign === 0 && radius === 0) || near >= limit) continue;
    limit = near;
    best = { t: near, box, axis, sign };
  }
  return best;
}
