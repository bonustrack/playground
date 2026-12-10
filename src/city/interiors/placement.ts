import { hashText } from '../core/math';
import type { Building, Entrance, Rect, Tier } from '../world/layout';
import { KINDS, type InteriorKind, type KindSpec } from './catalog';

export const FLOOR_Y = -40;
const MARGIN = 0.9;
const SPREAD = 70;

export interface Roof {
  tier: Tier;
  y: number;
  crown: Rect | null;
}

export interface Place {
  id: string;
  kind: InteriorKind;
  spec: KindSpec;
  building: Building;
  entrance: Entrance;
  yaw: number;
  inX: number;
  inZ: number;
  facadeX: number;
  facadeZ: number;
  originX: number;
  originZ: number;
  width: number;
  depth: number;
  height: number;
  outX: number;
  outZ: number;
  bounds: Rect;
  roof: Roof | null;
}

export interface WorldBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function toWorld(place: { originX: number; originZ: number; yaw: number }, lx: number, lz: number): { x: number; z: number } {
  const cos = Math.cos(place.yaw);
  const sin = Math.sin(place.yaw);
  return { x: place.originX + lx * cos + lz * sin, z: place.originZ - lx * sin + lz * cos };
}

export function toLocal(place: { originX: number; originZ: number; yaw: number }, x: number, z: number): { x: number; z: number } {
  const dx = x - place.originX;
  const dz = z - place.originZ;
  const cos = Math.cos(place.yaw);
  const sin = Math.sin(place.yaw);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

export function worldBox(
  place: { originX: number; originZ: number; yaw: number },
  x0: number,
  x1: number,
  z0: number,
  z1: number,
): WorldBox {
  const a = toWorld(place, x0, z0);
  const b = toWorld(place, x1, z1);
  return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
}

function roofOf(building: Building): Roof | null {
  const tier = building.tiers.at(-1);
  if (!tier || tier.maxX - tier.minX < 9 || tier.maxZ - tier.minZ < 9) return null;
  const crowned = building.roof === 'crown' || building.roof === 'helipad';
  const width = tier.maxX - tier.minX;
  const depth = tier.maxZ - tier.minZ;
  const cx = (tier.minX + tier.maxX) / 2;
  const cz = (tier.minZ + tier.maxZ) / 2;
  return {
    tier,
    y: building.height + (building.roof === 'parapet' ? 1 : 0.45),
    crown: crowned ? { minX: cx - width * 0.225, maxX: cx + width * 0.225, minZ: cz - depth * 0.225, maxZ: cz + depth * 0.225 } : null,
  };
}

function center(building: Building): { x: number; z: number } {
  return { x: (building.minX + building.maxX) / 2, z: (building.minZ + building.maxZ) / 2 };
}

function makePlace(spec: KindSpec, index: number, building: Building, entrance: Entrance, width: number, depth: number): Place {
  const inX = Math.sin(entrance.yaw);
  const inZ = Math.cos(entrance.yaw);
  const facadeX = entrance.x + inX * 0.6;
  const facadeZ = entrance.z + inZ * 0.6;
  const originX = facadeX + inX * MARGIN;
  const originZ = facadeZ + inZ * MARGIN;
  const frame = { originX, originZ, yaw: entrance.yaw };
  const box = worldBox(frame, -width / 2, width / 2, 0, depth);
  return {
    id: `${spec.kind}-${index}`,
    kind: spec.kind,
    spec,
    building,
    entrance,
    yaw: entrance.yaw,
    inX,
    inZ,
    facadeX,
    facadeZ,
    originX,
    originZ,
    width,
    depth,
    height: spec.height,
    outX: entrance.x - inX * 1.1,
    outZ: entrance.z - inZ * 1.1,
    bounds: box,
    roof: spec.kind === 'lobby' ? roofOf(building) : null,
  };
}

export function choosePlaces(buildings: readonly Building[]): Place[] {
  const chosen: Place[] = [];
  const used = new Set<string>();
  for (const spec of KINDS) {
    for (let index = 0; index < spec.count; index++) {
      let best: { score: number; building: Building; entrance: Entrance; width: number; depth: number } | null = null;
      for (const building of buildings) {
        if (used.has(building.id)) continue;
        if (spec.kind === 'lobby' && (building.height < 18 || !roofOf(building))) continue;
        const middle = center(building);
        let nearest = Infinity;
        for (const other of chosen) {
          const there = center(other.building);
          nearest = Math.min(nearest, Math.hypot(there.x - middle.x, there.z - middle.z));
        }
        for (const entrance of building.entrances) {
          const alongX = entrance.side === 'north' || entrance.side === 'south';
          const facade = alongX ? building.maxX - building.minX : building.maxZ - building.minZ;
          const deep = alongX ? building.maxZ - building.minZ : building.maxX - building.minX;
          const width = Math.min(spec.width[1], Math.floor((facade - MARGIN * 2) * 2) / 2);
          const depth = Math.min(spec.depth[1], Math.floor((deep - MARGIN * 2) * 2) / 2);
          if (width < spec.width[0] || depth < spec.depth[0]) continue;
          let score = (width / spec.width[1]) * 10 + (depth / spec.depth[1]) * 10;
          const rank = spec.districts.indexOf(building.district);
          score += rank >= 0 ? 30 - rank * 8 : 0;
          if (spec.styles.includes(building.style)) score += 12;
          if ((spec.kind === 'market' || spec.kind === 'guns') && building.shops) score += 8;
          if (spec.kind === 'lobby') {
            score += Math.min(40, building.height * 0.6);
            if (building.roof === 'flat' || building.roof === 'parapet') score += 14;
            if (building.style === 'glass' || building.style === 'deco') score += 10;
          }
          score += nearest < SPREAD ? -45 + nearest * 0.3 : Math.min(25, nearest / 8);
          score += (hashText(`${building.id}:${entrance.side}`) % 1000) / 1000;
          if (!best || score > best.score) best = { score, building, entrance, width, depth };
        }
      }
      if (!best) continue;
      used.add(best.building.id);
      chosen.push(makePlace(spec, index, best.building, best.entrance, best.width, best.depth));
    }
  }
  return chosen;
}
