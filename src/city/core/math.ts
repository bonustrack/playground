export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function round(value: number, places: number): number {
  return Math.round(value * places) / places;
}

export function hashText(text: string): number {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function seededRandom(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function raySphere(origin: Vec3, direction: Vec3, cx: number, cy: number, cz: number, radius: number): number | null {
  const ox = origin.x - cx;
  const oy = origin.y - cy;
  const oz = origin.z - cz;
  const b = ox * direction.x + oy * direction.y + oz * direction.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return null;
  const t = -b - Math.sqrt(discriminant);
  return t >= 0 ? t : null;
}

export interface Aabb {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export function rayAabb(origin: Vec3, direction: Vec3, box: Aabb, maxT: number): { t: number; axis: 0 | 1 | 2; sign: number } | null {
  let tMin = 0;
  let tMax = maxT;
  let axis: 0 | 1 | 2 = 0;
  let sign = 0;
  const lows = [box.minX, box.minY, box.minZ];
  const highs = [box.maxX, box.maxY, box.maxZ];
  const origins = [origin.x, origin.y, origin.z];
  const directions = [direction.x, direction.y, direction.z];
  for (let index = 0; index < 3; index++) {
    const start = origins[index] ?? 0;
    const step = directions[index] ?? 0;
    const low = lows[index] ?? 0;
    const high = highs[index] ?? 0;
    if (Math.abs(step) < 1e-9) {
      if (start < low || start > high) return null;
      continue;
    }
    let t1 = (low - start) / step;
    let t2 = (high - start) / step;
    let entrySign = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      entrySign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      axis = index as 0 | 1 | 2;
      sign = entrySign;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  return { t: tMin, axis, sign };
}

export function pushOutOfRect(
  x: number,
  z: number,
  radius: number,
  rect: { minX: number; maxX: number; minZ: number; maxZ: number },
): { x: number; z: number; hit: boolean } {
  const nearestX = Math.max(rect.minX, Math.min(x, rect.maxX));
  const nearestZ = Math.max(rect.minZ, Math.min(z, rect.maxZ));
  const dx = x - nearestX;
  const dz = z - nearestZ;
  const distance = Math.hypot(dx, dz);
  if (distance >= radius) return { x, z, hit: false };
  if (distance > 1e-6) return { x: nearestX + (dx / distance) * radius, z: nearestZ + (dz / distance) * radius, hit: true };
  const pushes = [
    { x: rect.minX - radius, z, cost: x - rect.minX },
    { x: rect.maxX + radius, z, cost: rect.maxX - x },
    { x, z: rect.minZ - radius, cost: z - rect.minZ },
    { x, z: rect.maxZ + radius, cost: rect.maxZ - z },
  ].sort((a, b) => a.cost - b.cost);
  const best = pushes[0] ?? { x, z };
  return { x: best.x, z: best.z, hit: true };
}
