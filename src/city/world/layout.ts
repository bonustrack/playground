import { hashText, seededRandom } from '../core/math';

export const BLOCK = 44;
export const ROAD = 12;
export const SIDEWALK = 3;
export const CURB_HEIGHT = 0.14;
export const LANE_OFFSET = ROAD / 2 - 1.6;
export const GRID = 6;
export const HALF = (GRID * BLOCK) / 2;
export const BEACH_FROM = HALF + ROAD / 2;
export const SEA_FROM = BEACH_FROM + 34;
export const BOUNDS = { minX: -HALF - 14, maxX: SEA_FROM + 6, minZ: -HALF - 14, maxZ: HALF + 14 } as const;
export const WADE_TO = SEA_FROM + 14;

export function seaFloor(x: number): number {
  return x <= SEA_FROM ? 0 : -Math.min(0.95, (x - SEA_FROM) * 0.11);
}

export type FacadeStyle = 'glass' | 'deco' | 'brick' | 'condo' | 'stone';
export type District = 'downtown' | 'midtown' | 'outskirts' | 'beach';
export type RoofKind = 'flat' | 'parapet' | 'crown' | 'helipad';
export type PropKind = 'bench' | 'bin' | 'hydrant' | 'news' | 'shelter' | 'planter' | 'tower' | 'umbrella' | 'lounger';

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export interface Tier extends Rect {
  bottom: number;
  top: number;
}

export interface Entrance extends Spot {
  side: 'north' | 'south' | 'east' | 'west';
}

export interface Building extends Rect {
  id: string;
  index: number;
  height: number;
  floors: number;
  floorHeight: number;
  style: FacadeStyle;
  tint: string;
  district: District;
  roof: RoofKind;
  shops: boolean;
  tiers: Tier[];
  entrances: Entrance[];
}

export interface CarSpawn extends Spot {
  id: string;
  color: string;
  model: 'sedan' | 'coupe' | 'suv' | 'taxi';
}

export interface Prop extends Spot {
  kind: PropKind;
}

export interface CityLayout {
  seed: number;
  buildings: Building[];
  parks: Rect[];
  palms: Spot[];
  lamps: Spot[];
  signals: Spot[];
  props: Prop[];
  cars: CarSpawn[];
  pickups: Spot[];
  spawns: Spot[];
  roads: number[];
  skyline: Tier[];
}

export const FLOOR_HEIGHT: Record<FacadeStyle, number> = { glass: 4, deco: 3.6, brick: 3.4, condo: 3.4, stone: 3.8 };

const TINTS: Record<FacadeStyle, readonly string[]> = {
  glass: ['#cfe0ea', '#d8e4e6', '#c6d6e4', '#e2e6ea', '#cbdad6'],
  deco: ['#ffd9cf', '#ffe8c2', '#cdeee4', '#f7d4e6', '#d9e6ff', '#fff2dc', '#ffcfb8', '#d8f3ef'],
  brick: ['#e8d4c8', '#f0ddd2', '#dcc2b4', '#f2e2d8'],
  condo: ['#f4f1ec', '#ece7df', '#f6efe6', '#e6e2dc'],
  stone: ['#efe3cf', '#e9dcc8', '#f3e9d8', '#e2d4bf'],
};
const CAR_COLORS = [
  '#b3122e',
  '#0f2a4a',
  '#f2f2ee',
  '#1c1c1f',
  '#8a9199',
  '#c9a227',
  '#1f5e3b',
  '#d75f1c',
  '#5b6f8f',
  '#e8e4da',
  '#3a0f1e',
];
const CAR_MODELS: readonly CarSpawn['model'][] = ['sedan', 'sedan', 'coupe', 'suv', 'taxi'];

function roadLines(): number[] {
  return Array.from({ length: GRID + 1 }, (_, index) => -HALF + index * BLOCK);
}

export function seedOf(roomId: string): number {
  return hashText(roomId);
}

function districtOf(column: number, centerX: number, centerZ: number): District {
  if (column === GRID - 1) return 'beach';
  const fromCenter = Math.hypot(centerX + BLOCK * 0.5, centerZ) / HALF;
  if (fromCenter < 0.5) return 'downtown';
  if (fromCenter < 0.85) return 'midtown';
  return 'outskirts';
}

function nearRoad(value: number, roads: readonly number[], margin: number): boolean {
  return roads.some((line) => Math.abs(line - value) < ROAD / 2 + margin);
}

export function buildLayout(seed: number): CityLayout {
  const random = seededRandom(seed);
  const between = (min: number, max: number): number => min + random() * (max - min);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] ?? (list[0] as T);
  const roads = roadLines();
  const buildings: Building[] = [];
  const parks: Rect[] = [];
  const palms: Spot[] = [];
  const lamps: Spot[] = [];
  const signals: Spot[] = [];
  const props: Prop[] = [];
  const pickups: Spot[] = [];
  const spawns: Spot[] = [];
  const skyline: Tier[] = [];

  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) {
      const minX = -HALF + column * BLOCK + ROAD / 2;
      const minZ = -HALF + row * BLOCK + ROAD / 2;
      const size = BLOCK - ROAD;
      const lot = { minX: minX + SIDEWALK, maxX: minX + size - SIDEWALK, minZ: minZ + SIDEWALK, maxZ: minZ + size - SIDEWALK };
      const centerX = (lot.minX + lot.maxX) / 2;
      const centerZ = (lot.minZ + lot.maxZ) / 2;
      const district = districtOf(column, centerX, centerZ);
      if (random() < 0.16 && !(column === 2 && row === 2) && district !== 'beach') {
        parks.push(lot);
        pickups.push({ x: centerX, z: centerZ, yaw: 0 });
        for (let index = 0; index < 6; index++) {
          palms.push({ x: between(lot.minX + 2, lot.maxX - 2), z: between(lot.minZ + 2, lot.maxZ - 2), yaw: random() * Math.PI * 2 });
        }
        continue;
      }
      const split = random();
      const parts: Rect[] = [];
      const gap = 2.5;
      if (split < (district === 'downtown' ? 0.55 : 0.3)) parts.push(lot);
      else if (split < 0.65) {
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
        const inset = random() < 0.4 ? between(0.5, 2.2) : 0.3;
        const rect = { minX: part.minX + inset, maxX: part.maxX - inset, minZ: part.minZ + inset, maxZ: part.maxZ - inset };
        const style: FacadeStyle =
          district === 'beach'
            ? 'deco'
            : district === 'downtown'
              ? random() < 0.6
                ? 'glass'
                : 'stone'
              : district === 'midtown'
                ? pick<FacadeStyle>(['brick', 'condo', 'stone', 'glass'])
                : pick<FacadeStyle>(['deco', 'brick', 'condo']);
        const floorHeight = FLOOR_HEIGHT[style];
        const range = district === 'beach' ? [3, 6] : district === 'downtown' ? [8, 19] : district === 'midtown' ? [4, 10] : [2, 6];
        const floors = Math.round(between(range[0] ?? 2, range[1] ?? 6));
        const height = floors * floorHeight;
        const tiers: Tier[] = [];
        const width = rect.maxX - rect.minX;
        const depth = rect.maxZ - rect.minZ;
        if (floors >= 9 && width > 14 && depth > 14) {
          const podium = Math.max(2, Math.round(floors * between(0.18, 0.32))) * floorHeight;
          const middle = Math.round(floors * between(0.7, 0.85)) * floorHeight;
          const firstInset = between(1.6, 3.2);
          const secondInset = firstInset + between(1.5, 3);
          tiers.push({ ...rect, bottom: 0, top: podium });
          tiers.push({
            minX: rect.minX + firstInset,
            maxX: rect.maxX - firstInset,
            minZ: rect.minZ + firstInset,
            maxZ: rect.maxZ - firstInset,
            bottom: podium,
            top: middle,
          });
          tiers.push({
            minX: rect.minX + secondInset,
            maxX: rect.maxX - secondInset,
            minZ: rect.minZ + secondInset,
            maxZ: rect.maxZ - secondInset,
            bottom: middle,
            top: height,
          });
        } else if (floors >= 5 && width > 11 && depth > 11 && random() < 0.5) {
          const lower = Math.round(floors * between(0.55, 0.75)) * floorHeight;
          const inset = between(1.4, 2.6);
          tiers.push({ ...rect, bottom: 0, top: lower });
          tiers.push({
            minX: rect.minX + inset,
            maxX: rect.maxX - inset,
            minZ: rect.minZ + inset,
            maxZ: rect.maxZ - inset,
            bottom: lower,
            top: height,
          });
        } else tiers.push({ ...rect, bottom: 0, top: height });
        const entrances: Entrance[] = [];
        const reach = SIDEWALK + inset + 0.5;
        const middleX = (rect.minX + rect.maxX) / 2;
        const middleZ = (rect.minZ + rect.maxZ) / 2;
        if (rect.minZ - minZ < reach) entrances.push({ x: middleX, z: rect.minZ - 0.6, yaw: 0, side: 'north' });
        if (minZ + size - rect.maxZ < reach) entrances.push({ x: middleX, z: rect.maxZ + 0.6, yaw: Math.PI, side: 'south' });
        if (rect.minX - minX < reach) entrances.push({ x: rect.minX - 0.6, z: middleZ, yaw: Math.PI / 2, side: 'west' });
        if (minX + size - rect.maxX < reach) entrances.push({ x: rect.maxX + 0.6, z: middleZ, yaw: -Math.PI / 2, side: 'east' });
        const roof: RoofKind =
          style === 'glass' && floors >= 12
            ? random() < 0.4
              ? 'helipad'
              : 'crown'
            : style === 'deco' || random() < 0.6
              ? 'parapet'
              : 'flat';
        buildings.push({
          id: `b${buildings.length}`,
          index: buildings.length,
          ...rect,
          height,
          floors,
          floorHeight,
          style,
          tint: pick(TINTS[style]),
          district,
          roof,
          shops: district === 'beach' || (district !== 'outskirts' && random() < 0.6) || random() < 0.25,
          tiers,
          entrances,
        });
      }
    }
  }

  const corner = ROAD / 2 + 0.55;
  const facing = (dx: number, dz: number): number => Math.atan2(-dx, -dz);
  for (const line of roads) {
    for (const other of roads) {
      signals.push({ x: line + corner, z: other + corner, yaw: facing(-1, 0) });
      signals.push({ x: line - corner, z: other - corner, yaw: facing(1, 0) });
      signals.push({ x: line - corner, z: other + corner, yaw: facing(0, -1) });
      signals.push({ x: line + corner, z: other - corner, yaw: facing(0, 1) });
    }
  }

  const blocked: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, radius: number): boolean =>
    blocked.every((spot) => Math.hypot(spot.x - x, spot.z - z) > spot.r + radius) &&
    !signals.some((signal) => Math.hypot(signal.x - x, signal.z - z) < radius + 1.4);

  for (const [index, line] of roads.entries()) {
    for (let segment = 0; segment < GRID; segment++) {
      const center = ((roads[segment] ?? 0) + (roads[segment + 1] ?? 0)) / 2;
      for (const side of [-1, 1]) {
        const curb = line + side * corner;
        const along = center + side * 7;
        lamps.push({ x: curb, z: along, yaw: facing(-side, 0) });
        lamps.push({ x: along, z: curb, yaw: facing(0, -side) });
        blocked.push({ x: curb, z: along, r: 0.8 }, { x: along, z: curb, r: 0.8 });
      }
    }
    if (index % 2 === 1) continue;
    for (const side of [-1, 1]) {
      for (let offset = -HALF + 10; offset < HALF; offset += 11) {
        if (nearRoad(offset, roads, 2)) continue;
        const x = line + side * (ROAD / 2 + 1.25);
        if (!free(x, offset, 1)) continue;
        palms.push({ x, z: offset, yaw: random() * 6 });
        blocked.push({ x, z: offset, r: 0.9 });
      }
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
    if (nearRoad(along, roads, 4)) continue;
    const side = random() < 0.5 ? -1 : 1;
    const lane = line + side * LANE_OFFSET;
    const spot = alongX ? { x: along, z: lane } : { x: lane, z: along };
    if (cars.some((car) => Math.hypot(car.x - spot.x, car.z - spot.z) < 9)) continue;
    const yaw = alongX ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : side > 0 ? 0 : Math.PI;
    cars.push({ id: `car-${cars.length}`, ...spot, yaw, color: pick(CAR_COLORS), model: pick(CAR_MODELS) });
  }

  for (let index = 0; pickups.length < 9 && index < 100; index++) {
    const line = pick(roads);
    const along = between(-HALF + 10, HALF - 10);
    const sideways = line + (random() < 0.5 ? -1 : 1) * (ROAD / 2 + 1.4);
    pickups.push(random() < 0.5 ? { x: along, z: sideways, yaw: 0 } : { x: sideways, z: along, yaw: 0 });
  }

  for (let index = 0; spawns.length < 18 && index < 400; index++) {
    const line = pick(roads);
    const along = between(-HALF + 6, HALF - 6);
    const side = random() < 0.5 ? -1 : 1;
    const alongX = random() < 0.5;
    const ahead = random() < 0.5 ? 1 : -1;
    if (nearRoad(along, roads, 3)) continue;
    const sideways = line + side * (ROAD / 2 + 1.9);
    if (Math.abs(sideways) > HALF) continue;
    const x = alongX ? along : sideways;
    const z = alongX ? sideways : along;
    if (!free(x, z, 2.2) || spawns.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 6)) continue;
    spawns.push({ x, z, yaw: alongX ? facing(ahead, 0) : facing(0, ahead) });
  }

  for (const spot of [...pickups, ...spawns]) blocked.push({ x: spot.x, z: spot.z, r: 3.2 });
  for (const building of buildings) for (const door of building.entrances) blocked.push({ x: door.x, z: door.z, r: 2.4 });
  const streetKinds: readonly PropKind[] = ['bench', 'bin', 'bin', 'hydrant', 'news', 'planter', 'bench'];
  for (let index = 0; props.length < 150 && index < 2000; index++) {
    const line = pick(roads);
    const side = random() < 0.5 ? -1 : 1;
    const along = between(-HALF + 8, HALF - 8);
    if (nearRoad(along, roads, 2.5)) continue;
    const kind = random() < 0.06 ? 'shelter' : pick(streetKinds);
    const offset = kind === 'hydrant' ? ROAD / 2 + 0.5 : kind === 'shelter' ? ROAD / 2 + 1.7 : ROAD / 2 + 0.75;
    const alongX = random() < 0.5;
    const across = line + side * offset;
    const x = alongX ? along : across;
    const z = alongX ? across : along;
    if (Math.abs(x) > BEACH_FROM - 1 && !alongX) continue;
    const radius = kind === 'shelter' ? 2.6 : kind === 'bench' ? 1.2 : 0.7;
    if (!free(x, z, radius)) continue;
    const yaw = alongX ? (side > 0 ? Math.PI : 0) : side > 0 ? -Math.PI / 2 : Math.PI / 2;
    props.push({ x, z, yaw, kind });
    blocked.push({ x, z, r: radius });
  }
  for (let z = -HALF + 20; z < HALF - 10; z += 58) {
    props.push({ x: BEACH_FROM + 22, z, yaw: -Math.PI / 2, kind: 'tower' });
    for (let cluster = 0; cluster < 3; cluster++) {
      const x = BEACH_FROM + between(9, 26);
      const cz = z + between(12, 42);
      props.push({ x, z: cz, yaw: random() * 6, kind: 'umbrella' });
      props.push({ x: x + 1.4, z: cz + 0.4, yaw: -Math.PI / 2, kind: 'lounger' });
      if (random() < 0.6) props.push({ x: x - 1.4, z: cz - 0.2, yaw: -Math.PI / 2, kind: 'lounger' });
    }
  }

  const skylineRandom = seededRandom(seed ^ 0x5bd1e995);
  for (let ring = 0; ring < 70; ring++) {
    const angle = Math.PI * 0.5 + (ring / 70) * Math.PI;
    const distance = 360 + skylineRandom() * 260;
    const x = Math.cos(angle) * distance - 40;
    const z = Math.sin(angle) * distance * 1.1;
    const width = 14 + skylineRandom() * 26;
    const depth = 14 + skylineRandom() * 26;
    const top = 18 + skylineRandom() * skylineRandom() * 110;
    skyline.push({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2, bottom: 0, top });
  }

  return { seed, buildings, parks, palms, lamps, signals, props, cars, pickups, spawns, roads, skyline };
}
