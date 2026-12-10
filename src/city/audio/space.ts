import type { Vec3 } from '../core/types';
import type { CityLayout } from '../world/layout';
import { BEACH_FROM, SEA_FROM } from '../world/layout';

export type SpaceName = 'open' | 'street' | 'canyon' | 'room' | 'hall';

export interface Hearing {
  x: number;
  y: number;
  z: number;
  yaw: number;
  indoor: boolean;
  room: string | null;
  roomKind: string;
  building: number;
}

export interface Probe {
  space: SpaceName;
  wet: number;
  echoLeft: number;
  echoRight: number;
  feedback: number;
  echo: number;
  enclosure: number;
  height: number;
  beach: number;
  sea: number;
  park: number;
  elevation: number;
}

export interface Spatial {
  readonly hearing: Hearing;
  distance: (position: Vec3) => number;
  blocked: (position: Vec3) => boolean;
  buildingAt: (x: number, z: number) => number;
  probe: () => Probe;
  ready: () => boolean;
  build: (layout: CityLayout) => void;
}

const RAYS = 12;
const RAY_RANGE = 70;
const HALL_KINDS = /garage|warehouse|mall|club|hall|gym|church|station|parking|hangar|factory|arena|lobby|bank/;

export function airCutoff(distance: number): number {
  return 20000 / (1 + distance / 45);
}

export function attenuation(distance: number, reference: number, range: number, rolloff: number): number {
  if (distance >= range) return 0;
  const near = Math.min(1, reference / Math.max(reference, distance)) ** rolloff;
  const edge = Math.min(1, (range - distance) / (range * 0.3));
  return near * edge * edge * (3 - 2 * edge);
}

export function createSpatial(): Spatial {
  const hearing: Hearing = { x: 0, y: 1.2, z: 0, yaw: 0, indoor: false, room: null, roomKind: '', building: -1 };
  let tiers = new Float32Array(0);
  let owners = new Int32Array(0);
  let count = 0;
  let footprints = new Float32Array(0);
  let buildings = 0;
  let parks: Float32Array = new Float32Array(0);

  const hits = new Float32Array(RAYS);
  const tops = new Float32Array(RAYS);

  const segmentHits = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, skip: number): boolean => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const loX = Math.min(ax, bx);
    const hiX = Math.max(ax, bx);
    const loZ = Math.min(az, bz);
    const hiZ = Math.max(az, bz);
    for (let index = 0; index < count; index++) {
      if (owners[index] === skip) continue;
      const base = index * 6;
      const minX = tiers[base] ?? 0;
      const maxX = tiers[base + 1] ?? 0;
      const minZ = tiers[base + 2] ?? 0;
      const maxZ = tiers[base + 3] ?? 0;
      if (hiX < minX || loX > maxX || hiZ < minZ || loZ > maxZ) continue;
      let t0 = 0;
      let t1 = 1;
      if (Math.abs(dx) < 1e-9) {
        if (ax < minX || ax > maxX) continue;
      } else {
        const u0 = (minX - ax) / dx;
        const u1 = (maxX - ax) / dx;
        t0 = Math.max(t0, Math.min(u0, u1));
        t1 = Math.min(t1, Math.max(u0, u1));
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) {
        if (az < minZ || az > maxZ) continue;
      } else {
        const u0 = (minZ - az) / dz;
        const u1 = (maxZ - az) / dz;
        t0 = Math.max(t0, Math.min(u0, u1));
        t1 = Math.min(t1, Math.max(u0, u1));
        if (t0 > t1) continue;
      }
      const y0 = ay + dy * t0;
      const y1 = ay + dy * t1;
      if (Math.min(y0, y1) < (tiers[base + 5] ?? 0) && Math.max(y0, y1) > (tiers[base + 4] ?? 0)) return true;
    }
    return false;
  };

  const rayDistance = (ox: number, oy: number, oz: number, dx: number, dz: number, skip: number, slot: number): void => {
    let best = RAY_RANGE;
    let top = 0;
    for (let index = 0; index < count; index++) {
      if (owners[index] === skip) continue;
      const base = index * 6;
      if (oy > (tiers[base + 5] ?? 0) || oy < (tiers[base + 4] ?? 0)) continue;
      const minX = tiers[base] ?? 0;
      const maxX = tiers[base + 1] ?? 0;
      const minZ = tiers[base + 2] ?? 0;
      const maxZ = tiers[base + 3] ?? 0;
      let t0 = 0;
      let t1 = best;
      if (Math.abs(dx) < 1e-9) {
        if (ox < minX || ox > maxX) continue;
      } else {
        const u0 = (minX - ox) / dx;
        const u1 = (maxX - ox) / dx;
        t0 = Math.max(t0, Math.min(u0, u1));
        t1 = Math.min(t1, Math.max(u0, u1));
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) {
        if (oz < minZ || oz > maxZ) continue;
      } else {
        const u0 = (minZ - oz) / dz;
        const u1 = (maxZ - oz) / dz;
        t0 = Math.max(t0, Math.min(u0, u1));
        t1 = Math.min(t1, Math.max(u0, u1));
        if (t0 > t1) continue;
      }
      if (t0 < best) {
        best = t0;
        top = tiers[base + 5] ?? 0;
      }
    }
    hits[slot] = best;
    tops[slot] = top;
  };

  const buildingAt = (x: number, z: number): number => {
    for (let index = 0; index < buildings; index++) {
      const base = index * 4;
      if (
        x >= (footprints[base] ?? 0) &&
        x <= (footprints[base + 1] ?? 0) &&
        z >= (footprints[base + 2] ?? 0) &&
        z <= (footprints[base + 3] ?? 0)
      )
        return index;
    }
    return -1;
  };

  const parkDistance = (x: number, z: number): number => {
    let best = Infinity;
    for (let index = 0; index < parks.length; index += 4) {
      const dx = Math.max((parks[index] ?? 0) - x, 0, x - (parks[index + 1] ?? 0));
      const dz = Math.max((parks[index + 2] ?? 0) - z, 0, z - (parks[index + 3] ?? 0));
      best = Math.min(best, Math.hypot(dx, dz));
    }
    return best;
  };

  return {
    hearing,
    distance: (position) => Math.hypot(position.x - hearing.x, position.y - hearing.y, position.z - hearing.z),
    blocked: (position) => {
      if (count === 0) return false;
      const own = hearing.building;
      return segmentHits(hearing.x, hearing.y, hearing.z, position.x, position.y + 0.3, position.z, hearing.indoor ? -2 : own);
    },
    buildingAt,
    ready: () => count > 0,
    build: (layout) => {
      const list: number[] = [];
      const who: number[] = [];
      const prints: number[] = [];
      for (const [index, building] of layout.buildings.entries()) {
        prints.push(building.minX, building.maxX, building.minZ, building.maxZ);
        for (const tier of building.tiers) {
          list.push(tier.minX, tier.maxX, tier.minZ, tier.maxZ, tier.bottom, tier.top);
          who.push(index);
        }
      }
      tiers = new Float32Array(list);
      owners = new Int32Array(who);
      count = who.length;
      footprints = new Float32Array(prints);
      buildings = layout.buildings.length;
      parks = new Float32Array(layout.parks.flatMap((park) => [park.minX, park.maxX, park.minZ, park.maxZ]));
    },
    probe: () => {
      const { x, y, z } = hearing;
      const rightX = Math.cos(hearing.yaw);
      const rightZ = -Math.sin(hearing.yaw);
      let near = 0;
      let heightSum = 0;
      let heightCount = 0;
      let left = RAY_RANGE;
      let right = RAY_RANGE;
      const height = Math.max(1.2, y);
      for (let slot = 0; slot < RAYS; slot++) {
        const angle = (slot / RAYS) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        rayDistance(x, height, z, dx, dz, hearing.indoor ? -2 : hearing.building, slot);
        const distance = hits[slot] ?? RAY_RANGE;
        if (distance < 40) {
          near += 1;
          heightSum += tops[slot] ?? 0;
          heightCount += 1;
        }
        const side = dx * rightX + dz * rightZ;
        if (side > 0.3) right = Math.min(right, distance);
        else if (side < -0.3) left = Math.min(left, distance);
      }
      const enclosure = near / RAYS;
      const tall = heightCount > 0 ? heightSum / heightCount : 0;
      const beach = Math.max(0, Math.min(1, (x - (BEACH_FROM - 24)) / 40));
      const sea = Math.max(0, Math.min(1, 1 - (SEA_FROM - x) / 150));
      const park = Math.max(0, Math.min(1, 1 - parkDistance(x, z) / 45));
      const elevation = Math.max(0, Math.min(1, (y - 4) / 30));
      let space: SpaceName;
      if (hearing.indoor) space = HALL_KINDS.test(hearing.roomKind) ? 'hall' : 'room';
      else if (enclosure < 0.3 || elevation > 0.5) space = 'open';
      else if (enclosure > 0.62 && tall > 24) space = 'canyon';
      else space = 'street';
      const wet = { open: 0.32, street: 0.5, canyon: 0.62, room: 0.55, hall: 0.75 }[space];
      const outdoor = !hearing.indoor;
      const echoLeft = (2 * Math.max(8, Math.min(left, 60))) / 343;
      const echoRight = (2 * Math.max(8, Math.min(right, 60))) / 343;
      const walls = left < 60 || right < 60;
      return {
        space,
        wet,
        echoLeft,
        echoRight,
        feedback: outdoor ? (0.12 + enclosure * 0.3) * Math.min(1, Math.min(echoLeft, echoRight) / 0.1) : 0,
        echo: outdoor ? (walls ? 0.18 + enclosure * 0.4 : 0.06) * (1 - elevation * 0.6) : 0,
        enclosure,
        height: tall,
        beach,
        sea,
        park,
        elevation,
      };
    },
  };
}
