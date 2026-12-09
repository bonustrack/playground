export const BLOCK = 44;
export const ROAD = 12;
export const SIDEWALK = 3;
export const GRID = 6;
export const HALF = (GRID * BLOCK) / 2;
export const BEACH_FROM = HALF + ROAD / 2;
export const SEA_FROM = BEACH_FROM + 34;
export const BOUNDS = { minX: -HALF - 14, maxX: SEA_FROM + 6, minZ: -HALF - 14, maxZ: HALF + 14 } as const;

export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  color: string;
}

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export interface CarSpawn extends Spot {
  id: string;
  color: string;
}

export interface Park {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface World {
  buildings: Box[];
  parks: Park[];
  palms: Spot[];
  lamps: Spot[];
  cars: CarSpawn[];
  pickups: Spot[];
  spawns: Spot[];
  roads: number[];
}

const BUILDING_COLORS = [
  '#ffd6c2',
  '#ffb4a2',
  '#e5989b',
  '#b5838d',
  '#f6bd60',
  '#f7ede2',
  '#84a59d',
  '#a8dadc',
  '#cdb4db',
  '#ffc8dd',
  '#bde0fe',
  '#f4a261',
];
const CAR_COLORS = ['#ff4f8b', '#7b5cff', '#ffb000', '#14c3b0', '#ff7a3d', '#3d8bff', '#e8384f', '#f7f7f2'];

export function hashText(text: string): number {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function roadLines(): number[] {
  return Array.from({ length: GRID + 1 }, (_, index) => -HALF + index * BLOCK);
}

export function buildWorld(seed: number): World {
  const random = seededRandom(seed);
  const between = (min: number, max: number): number => min + random() * (max - min);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] ?? (list[0] as T);
  const roads = roadLines();
  const buildings: Box[] = [];
  const parks: Park[] = [];
  const palms: Spot[] = [];
  const lamps: Spot[] = [];
  const pickups: Spot[] = [];
  const spawns: Spot[] = [];

  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) {
      const minX = -HALF + column * BLOCK + ROAD / 2;
      const minZ = -HALF + row * BLOCK + ROAD / 2;
      const size = BLOCK - ROAD;
      const lot = { minX: minX + SIDEWALK, maxX: minX + size - SIDEWALK, minZ: minZ + SIDEWALK, maxZ: minZ + size - SIDEWALK };
      const centerX = (lot.minX + lot.maxX) / 2;
      const centerZ = (lot.minZ + lot.maxZ) / 2;
      const fromCenter = Math.hypot(centerX, centerZ) / HALF;
      const nearBeach = column === GRID - 1;
      if (random() < 0.16 && !(column === 2 && row === 2)) {
        parks.push(lot);
        pickups.push({ x: centerX, z: centerZ, yaw: 0 });
        for (let index = 0; index < 6; index++) {
          palms.push({ x: between(lot.minX + 2, lot.maxX - 2), z: between(lot.minZ + 2, lot.maxZ - 2), yaw: random() * Math.PI * 2 });
        }
        continue;
      }
      const tall = nearBeach ? [6, 16] : fromCenter < 0.45 ? [26, 70] : fromCenter < 0.8 ? [12, 36] : [8, 22];
      const split = random();
      const parts: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
      const gap = 2.5;
      if (split < 0.3) parts.push(lot);
      else if (split < 0.6) {
        const cut = between(lot.minX + 9, lot.maxX - 9);
        parts.push({ ...lot, maxX: cut - gap / 2 }, { ...lot, minX: cut + gap / 2 });
      } else {
        const cutX = between(lot.minX + 9, lot.maxX - 9);
        const cutZ = between(lot.minZ + 9, lot.maxZ - 9);
        parts.push(
          { minX: lot.minX, maxX: cutX - gap / 2, minZ: lot.minZ, maxZ: cutZ - gap / 2 },
          { minX: cutX + gap / 2, maxX: lot.maxX, minZ: lot.minZ, maxZ: cutZ - gap / 2 },
          { minX: lot.minX, maxX: cutX - gap / 2, minZ: cutZ + gap / 2, maxZ: lot.maxZ },
          { minX: cutX + gap / 2, maxX: lot.maxX, minZ: cutZ + gap / 2, maxZ: lot.maxZ },
        );
      }
      for (const part of parts) {
        const inset = random() < 0.4 ? between(0.5, 2.5) : 0.3;
        buildings.push({
          minX: part.minX + inset,
          maxX: part.maxX - inset,
          minZ: part.minZ + inset,
          maxZ: part.maxZ - inset,
          height: Math.round(between(tall[0] ?? 8, tall[1] ?? 20)),
          color: pick(BUILDING_COLORS),
        });
      }
    }
  }

  for (const line of roads) {
    for (const other of roads) {
      lamps.push({ x: line + ROAD / 2 + 0.8, z: other + ROAD / 2 + 0.8, yaw: Math.PI / 4 });
    }
  }

  for (const [index, line] of roads.entries()) {
    if (index % 2 === 1) continue;
    for (let offset = -HALF + 10; offset < HALF; offset += 11) {
      if (roads.some((cross) => Math.abs(cross - offset) < ROAD / 2 + 2)) continue;
      palms.push({ x: line - ROAD / 2 - 1.2, z: offset, yaw: random() * 6 }, { x: line + ROAD / 2 + 1.2, z: offset, yaw: random() * 6 });
    }
  }

  for (let z = -HALF; z < HALF; z += between(7, 12)) {
    palms.push({ x: BEACH_FROM + between(4, 12), z, yaw: random() * 6 });
    if (random() < 0.5) palms.push({ x: BEACH_FROM + between(16, 26), z: z + 3, yaw: random() * 6 });
  }

  const cars: CarSpawn[] = [];
  for (let index = 0; cars.length < 12 && index < 200; index++) {
    const alongX = random() < 0.5;
    const line = pick(roads);
    const along = between(-HALF + 8, HALF - 8);
    if (roads.some((cross) => Math.abs(cross - along) < ROAD / 2 + 4)) continue;
    const side = random() < 0.5 ? -1 : 1;
    const lane = line + side * (ROAD / 2 - 1.6);
    const spot = alongX ? { x: along, z: lane } : { x: lane, z: along };
    if (cars.some((car) => Math.hypot(car.x - spot.x, car.z - spot.z) < 9)) continue;
    const yaw = alongX ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : side > 0 ? 0 : Math.PI;
    cars.push({ id: `car-${cars.length}`, ...spot, yaw, color: pick(CAR_COLORS) });
  }

  for (let index = 0; pickups.length < 9 && index < 100; index++) {
    const line = pick(roads);
    const along = between(-HALF + 10, HALF - 10);
    const sideways = line + (random() < 0.5 ? -1 : 1) * (ROAD / 2 + 1.4);
    pickups.push(random() < 0.5 ? { x: along, z: sideways, yaw: 0 } : { x: sideways, z: along, yaw: 0 });
  }

  for (let index = 0; spawns.length < 18 && index < 200; index++) {
    const line = pick(roads);
    const along = between(-HALF + 6, HALF - 6);
    const sideways = line + (random() < 0.5 ? -1 : 1) * (ROAD / 2 + 1.5);
    spawns.push(random() < 0.5 ? { x: along, z: sideways, yaw: random() * 6 } : { x: sideways, z: along, yaw: random() * 6 });
  }

  return { buildings, parks, palms, lamps, cars, pickups, spawns, roads };
}

export interface Hit {
  t: number;
  normalX: number;
  normalZ: number;
}

export function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, box: Box, maxT: number): number | null {
  let tMin = 0;
  let tMax = maxT;
  const axes: [number, number, number, number][] = [
    [ox, dx, box.minX, box.maxX],
    [oy, dy, 0, box.height],
    [oz, dz, box.minZ, box.maxZ],
  ];
  for (const [origin, direction, low, high] of axes) {
    if (Math.abs(direction) < 1e-8) {
      if (origin < low || origin > high) return null;
      continue;
    }
    let t1 = (low - origin) / direction;
    let t2 = (high - origin) / direction;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  return tMin;
}

export function pushOutOfBox(x: number, z: number, radius: number, box: Box): { x: number; z: number; hit: boolean } {
  const nearestX = Math.max(box.minX, Math.min(x, box.maxX));
  const nearestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - nearestX;
  const dz = z - nearestZ;
  const distance = Math.hypot(dx, dz);
  if (distance >= radius) return { x, z, hit: false };
  if (distance > 1e-6) return { x: nearestX + (dx / distance) * radius, z: nearestZ + (dz / distance) * radius, hit: true };
  const pushes = [
    { x: box.minX - radius, z, cost: x - box.minX },
    { x: box.maxX + radius, z, cost: box.maxX - x },
    { x, z: box.minZ - radius, cost: z - box.minZ },
    { x, z: box.maxZ + radius, cost: box.maxZ - z },
  ].sort((a, b) => a.cost - b.cost);
  const best = pushes[0] ?? { x, z };
  return { x: best.x, z: best.z, hit: true };
}
