import { Vector3 } from 'three';
import { pushOutOfRect, rayAabb, raySphere, type Vec3 } from '../core/math';
import type {
  CollideOptions,
  DamageService,
  DynamicCollider,
  Floor,
  HitSphere,
  RayHit,
  RayOptions,
  Solid,
  Surface,
  WorldService,
} from '../core/types';
import {
  BEACH_FROM,
  BOUNDS,
  CURB_HEIGHT,
  HALF,
  ROAD,
  SEA_FROM,
  seaFloor,
  WADE_TO,
  type Building,
  type CityLayout,
  type PropKind,
  type Rect,
} from './layout';

const CELL = 16;
const STEP_HEIGHT = 0.55;
const POST_HEIGHT = 3.2;

interface Post {
  x: number;
  z: number;
  r: number;
  height: number;
  kind: 'prop';
}

const POST_RADIUS: Partial<Record<PropKind, number>> = { hydrant: 0.24, bin: 0.32, news: 0.36, planter: 0.62, umbrella: 0.08 };
const BOX_SIZE: Partial<Record<PropKind, { width: number; depth: number; height: number }>> = {
  bench: { width: 1.9, depth: 0.62, height: 0.9 },
  shelter: { width: 4.2, depth: 1.7, height: 2.7 },
  tower: { width: 3.4, depth: 3.4, height: 4.2 },
  lounger: { width: 0.75, depth: 2, height: 0.5 },
};

function insideGrid(x: number, z: number): boolean {
  const edge = HALF + ROAD / 2;
  return x >= -edge && x <= edge && z >= -edge && z <= edge;
}

function onRoad(layout: CityLayout, x: number, z: number): boolean {
  if (!insideGrid(x, z)) return false;
  return layout.roads.some((line) => Math.abs(line - x) <= ROAD / 2 || Math.abs(line - z) <= ROAD / 2);
}

function inRect(rect: Rect, x: number, z: number, margin = 0): boolean {
  return x >= rect.minX - margin && x <= rect.maxX + margin && z >= rect.minZ - margin && z <= rect.maxZ + margin;
}

export interface WorldDriver extends WorldService {
  setDamage: (damage: DamageService) => void;
  onBuildingHidden: (listener: (id: string, hidden: boolean) => void) => void;
}

export function createWorld(layout: CityLayout): WorldDriver {
  const solids: (Solid | null)[] = [];
  const posts: Post[] = [];
  const grid = new Map<string, { solids: number[]; posts: number[] }>();
  const floors = new Set<Floor>();
  const colliders = new Set<DynamicCollider>();
  const buildingSolids = new Map<string, number[]>();
  const disabled = new Set<number>();
  const byId = new Map(layout.buildings.map((building) => [building.id, building]));
  let damage: DamageService | null = null;
  let hiddenListener: (id: string, hidden: boolean) => void = () => undefined;
  const spheres: HitSphere[] = [];
  const direction = new Vector3();
  const stamps: number[] = [];
  let generation = 0;

  const cellsOf = (minX: number, maxX: number, minZ: number, maxZ: number): string[] => {
    const keys: string[] = [];
    for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
      for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) keys.push(`${cx}:${cz}`);
    }
    return keys;
  };
  const bucket = (key: string): { solids: number[]; posts: number[] } => {
    let found = grid.get(key);
    if (!found) {
      found = { solids: [], posts: [] };
      grid.set(key, found);
    }
    return found;
  };
  const addSolidInternal = (solid: Solid): number => {
    const index = solids.length;
    solids.push(solid);
    for (const key of cellsOf(solid.minX, solid.maxX, solid.minZ, solid.maxZ)) bucket(key).solids.push(index);
    return index;
  };
  const addPost = (post: Post): void => {
    const index = posts.length;
    posts.push(post);
    for (const key of cellsOf(post.x - post.r, post.x + post.r, post.z - post.r, post.z + post.r)) bucket(key).posts.push(index);
  };

  for (const building of layout.buildings) {
    const indices = building.tiers.map((tier) =>
      addSolidInternal({
        minX: tier.minX,
        maxX: tier.maxX,
        minY: tier.bottom,
        maxY: tier.top + (tier.top >= building.height - 0.01 ? 1.2 : 0),
        minZ: tier.minZ,
        maxZ: tier.maxZ,
        kind: 'building',
        id: building.id,
        surface: building.style === 'glass' ? 'glass' : 'concrete',
      }),
    );
    buildingSolids.set(building.id, indices);
  }
  for (const lamp of layout.lamps) addPost({ x: lamp.x, z: lamp.z, r: 0.17, height: POST_HEIGHT * 2, kind: 'prop' });
  for (const signal of layout.signals) addPost({ x: signal.x, z: signal.z, r: 0.2, height: POST_HEIGHT * 2, kind: 'prop' });
  for (const palm of layout.palms) addPost({ x: palm.x, z: palm.z, r: 0.3, height: POST_HEIGHT * 3, kind: 'prop' });
  for (const prop of layout.props) {
    const radius = POST_RADIUS[prop.kind];
    if (radius !== undefined) {
      addPost({ x: prop.x, z: prop.z, r: radius, height: prop.kind === 'umbrella' ? 2.4 : 1.1, kind: 'prop' });
      continue;
    }
    const size = BOX_SIZE[prop.kind];
    if (!size) continue;
    const across = Math.abs(Math.sin(prop.yaw)) > 0.5;
    const halfX = (across ? size.depth : size.width) / 2;
    const halfZ = (across ? size.width : size.depth) / 2;
    addSolidInternal({
      minX: prop.x - halfX,
      maxX: prop.x + halfX,
      minY: 0,
      maxY: size.height,
      minZ: prop.z - halfZ,
      maxZ: prop.z + halfZ,
      kind: 'prop',
      surface: prop.kind === 'tower' || prop.kind === 'lounger' ? 'wood' : 'metal',
    });
  }

  const groundAt = (x: number, z: number): number => {
    if (x >= SEA_FROM) return seaFloor(x);
    if (x >= BEACH_FROM) return 0;
    if (!insideGrid(x, z)) return 0;
    return onRoad(layout, x, z) ? 0 : CURB_HEIGHT;
  };

  const floorAt = (x: number, z: number, y: number): number => {
    let best = -Infinity;
    for (const floor of floors) {
      if (floor.y > y + STEP_HEIGHT || !inRect(floor, x, z)) continue;
      best = Math.max(best, floor.y);
    }
    const ground = groundAt(x, z);
    if (ground <= y + STEP_HEIGHT) best = Math.max(best, ground);
    return best === -Infinity ? ground : best;
  };

  const surfaceAt = (x: number, z: number, y = 0): Surface => {
    let zone: Floor | null = null;
    for (const floor of floors) {
      if (floor.surface && inRect(floor, x, z) && Math.abs(floor.y - y) < 1.5 && (!zone || floor.y > zone.y)) zone = floor;
    }
    if (zone?.surface) return zone.surface;
    if (x >= SEA_FROM) return 'water';
    if (x >= BEACH_FROM) return 'sand';
    if (onRoad(layout, x, z)) return 'asphalt';
    if (layout.parks.some((park) => inRect(park, x, z))) return 'grass';
    return 'concrete';
  };

  const blocks = (solid: Solid, y: number, height: number): boolean => solid.maxY > y + STEP_HEIGHT && solid.minY < y + height;

  const collide = (x: number, z: number, radius: number, options: CollideOptions = {}): { x: number; z: number; hit: boolean } => {
    const y = options.y ?? 0;
    const height = options.height ?? 1.8;
    let hit = false;
    for (let pass = 0; pass < 2; pass++) {
      generation += 1;
      for (const key of cellsOf(x - radius, x + radius, z - radius, z + radius)) {
        const cell = grid.get(key);
        if (!cell) continue;
        for (const index of cell.solids) {
          if (stamps[index] === generation || disabled.has(index)) continue;
          stamps[index] = generation;
          const solid = solids[index];
          if (!solid || !blocks(solid, y, height)) continue;
          if (x + radius < solid.minX || x - radius > solid.maxX || z + radius < solid.minZ || z - radius > solid.maxZ) continue;
          const pushed = pushOutOfRect(x, z, radius, solid);
          if (!pushed.hit) continue;
          x = pushed.x;
          z = pushed.z;
          hit = true;
        }
        if (pass > 0) continue;
        for (const index of cell.posts) {
          const post = posts[index];
          if (!post || y > post.height) continue;
          const dx = x - post.x;
          const dz = z - post.z;
          const distance = Math.hypot(dx, dz);
          const reach = radius + post.r;
          if (distance < reach && distance > 1e-4) {
            x = post.x + (dx / distance) * reach;
            z = post.z + (dz / distance) * reach;
            hit = true;
          }
        }
      }
    }
    if (options.vehicles !== false) {
      for (const collider of colliders) {
        const pushed = collider.collide(x, z, radius, options);
        if (!pushed) continue;
        x = pushed.x;
        z = pushed.z;
        hit = hit || pushed.hit;
      }
    }
    x = Math.min(WADE_TO, Math.max(BOUNDS.minX, x));
    z = Math.min(BOUNDS.maxZ, Math.max(BOUNDS.minZ, z));
    return { x, z, hit };
  };

  const raycast = (origin: Vec3, dir: Vec3, maxDistance: number, options: RayOptions = {}): RayHit | null => {
    direction.set(dir.x, dir.y, dir.z);
    const length = direction.length();
    if (length < 1e-9) return null;
    direction.divideScalar(length);
    let best: RayHit | null = null;
    let bestT = maxDistance;
    const take = (hit: Omit<RayHit, 'point'> & { point?: Vector3 }): void => {
      bestT = hit.distance;
      best = { ...hit, point: hit.point ?? new Vector3(origin.x, origin.y, origin.z).addScaledVector(direction, hit.distance) };
    };
    if (direction.y < -1e-6) {
      const floorY = floors.size > 0 ? floorAt(origin.x, origin.z, origin.y) : 0;
      const t = (floorY - origin.y) / direction.y;
      if (t >= 0 && t < bestT) {
        const point = new Vector3(origin.x, origin.y, origin.z).addScaledVector(direction, t);
        take({
          distance: t,
          point,
          normal: new Vector3(0, 1, 0),
          kind: 'ground',
          id: null,
          part: null,
          surface: surfaceAt(point.x, point.z, floorY),
        });
      }
    }
    for (const [index, solid] of solids.entries()) {
      if (!solid || disabled.has(index)) continue;
      const hit = rayAabb(origin, direction, solid, bestT);
      if (!hit || hit.t >= bestT) continue;
      const normal = new Vector3();
      normal.setComponent(hit.axis, hit.sign);
      take({
        distance: hit.t,
        normal,
        kind: solid.kind ?? 'object',
        id: solid.id ?? null,
        part: null,
        surface: solid.surface ?? 'concrete',
      });
    }
    for (const post of posts) {
      const ox = origin.x - post.x;
      const oz = origin.z - post.z;
      const a = direction.x * direction.x + direction.z * direction.z;
      if (a < 1e-9) continue;
      const b = ox * direction.x + oz * direction.z;
      const c = ox * ox + oz * oz - post.r * post.r;
      const discriminant = b * b - a * c;
      if (discriminant < 0) continue;
      const t = (-b - Math.sqrt(discriminant)) / a;
      if (t < 0 || t >= bestT) continue;
      const y = origin.y + direction.y * t;
      if (y < 0 || y > post.height) continue;
      const point = new Vector3(origin.x, origin.y, origin.z).addScaledVector(direction, t);
      take({
        distance: t,
        point,
        normal: new Vector3(point.x - post.x, 0, point.z - post.z).normalize(),
        kind: 'prop',
        id: null,
        part: null,
        surface: 'metal',
      });
    }
    let via: RayHit | null = null;
    if (options.vehicles !== false) {
      for (const collider of colliders) {
        const hit = collider.raycast(origin, direction, bestT, options.ignore, options);
        if (!hit || hit.distance >= bestT) continue;
        if (hit.pierced) {
          if (!via || hit.distance < via.distance) via = hit;
          continue;
        }
        take(hit);
      }
    }
    if (options.actors && damage) {
      for (const target of damage.targets()) {
        if (target.id === options.ignore || !target.alive()) continue;
        spheres.length = 0;
        target.spheres(spheres);
        for (const sphere of spheres) {
          const t = raySphere(origin, direction, sphere.x, sphere.y, sphere.z, sphere.r);
          if (t === null || t >= bestT || t < (options.skipNear ?? 0)) continue;
          const point = new Vector3(origin.x, origin.y, origin.z).addScaledVector(direction, t);
          take({
            distance: t,
            point,
            normal: new Vector3(point.x - sphere.x, point.y - sphere.y, point.z - sphere.z).normalize(),
            kind: 'actor',
            id: target.id,
            part: sphere.part,
            surface: 'flesh',
          });
        }
      }
    }
    const found = best as RayHit | null;
    const window = via as RayHit | null;
    if (found && window && !found.via && window.distance < found.distance && window.id) found.via = { id: window.id, point: window.point };
    return found;
  };

  return {
    layout,
    bounds: { minX: BOUNDS.minX, maxX: WADE_TO, minZ: BOUNDS.minZ, maxZ: BOUNDS.maxZ },
    raycast,
    collide,
    floorAt,
    surfaceAt,
    isIndoors: (x, z, y = 0) => {
      for (const floor of floors) if (floor.indoor && inRect(floor, x, z) && Math.abs(floor.y - y) < 3) return true;
      return false;
    },
    building: (id) => byId.get(id),
    buildingAt: (x, z): Building | undefined => layout.buildings.find((building) => inRect(building, x, z, 0.8)),
    addSolid: (solid) => {
      const index = addSolidInternal(solid);
      return () => {
        solids[index] = null;
      };
    },
    addFloor: (floor) => {
      floors.add(floor);
      return () => {
        floors.delete(floor);
      };
    },
    addCollider: (collider) => {
      colliders.add(collider);
      return () => {
        colliders.delete(collider);
      };
    },
    setBuildingHidden: (id, hidden) => {
      hiddenListener(id, hidden);
    },
    setBuildingSolid: (id, solid) => {
      for (const index of buildingSolids.get(id) ?? []) {
        if (solid) disabled.delete(index);
        else disabled.add(index);
      }
    },
    setDamage: (service) => {
      damage = service;
    },
    onBuildingHidden: (listener) => {
      hiddenListener = listener;
    },
  };
}
