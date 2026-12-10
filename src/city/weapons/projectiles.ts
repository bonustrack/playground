import { AdditiveBlending, Group, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { GameContext, Surface, Vec3 } from '../core/types';
import { keep } from '../render/geometry';
import type { WeaponEffects } from './effects';
import { modelGroup, type WeaponModels } from './models';
import { WEAPONS } from './specs';

const GRENADE_RADIUS = 0.08;
const GRAVITY = 19;
const RESTITUTION = 0.38;
const FRICTION = 0.72;
const STEP = 1 / 60;
const ROCKET_LIFE_MS = 2800;
const WAIT_FOR_BOOM_MS = 1600;
const POOL = 10;

export type ProjectileKind = 'grenade' | 'rocket';

interface Projectile {
  serial: number;
  kind: ProjectileKind;
  owner: string;
  local: boolean;
  position: Vector3;
  velocity: Vector3;
  fuseAt: number;
  bornAt: number;
  group: Group;
  live: boolean;
  doneAt: number;
  trailAt: number;
  spinX: number;
  spinZ: number;
  resting: boolean;
}

export interface ProjectileView {
  kind: ProjectileKind;
  owner: string;
  local: boolean;
  x: number;
  y: number;
  z: number;
  fuseIn: number;
}

export interface Projectiles {
  throwGrenade: (from: Vec3, velocity: Vec3, fuseAt: number, owner: string, local: boolean) => void;
  fireRocket: (from: Vec3, direction: Vec3, owner: string, local: boolean) => void;
  explodeInHand: (at: Vec3, owner: string) => void;
  predict: (from: Vector3, velocity: Vector3, seconds: number, out: Vector3[]) => number;
  onBoom: (owner: string, center: Vec3) => void;
  update: (dt: number, now: number) => void;
  list: () => ProjectileView[];
}

export function createProjectiles(ctx: GameContext, models: WeaponModels, effects: WeaponEffects): Projectiles {
  const scene = ctx.three.scene;
  const items: Projectile[] = [];
  const move = new Vector3();
  const direction = new Vector3();
  const tangent = new Vector3();
  const normalPart = new Vector3();
  const look = new Vector3();
  let serial = 0;

  const glowMaterial = keep(
    ctx.owned,
    new SpriteMaterial({
      map: models.glowMaterial.map,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      color: '#ffc07a',
    }),
  );
  glowMaterial.color.multiplyScalar(2.5);

  const groups = (kind: ProjectileKind): Group[] =>
    Array.from({ length: POOL }, () => {
      const group = modelGroup(models, kind === 'grenade' ? models.grenade : models.rocket);
      if (kind === 'grenade') group.scale.setScalar(1.35);
      else {
        const glow = new Sprite(glowMaterial);
        glow.scale.setScalar(0.9);
        glow.position.z = 0.45;
        group.add(glow);
      }
      group.visible = false;
      scene.add(group);
      return group;
    });
  const pools: Record<ProjectileKind, Group[]> = { grenade: groups('grenade'), rocket: groups('rocket') };

  const take = (kind: ProjectileKind): Group | null => {
    const pool = pools[kind];
    const free = pool.find((group) => !items.some((item) => item.group === group));
    if (free) return free;
    const oldest = items.find((item) => item.kind === kind);
    if (!oldest) return null;
    remove(oldest);
    return oldest.group;
  };

  const remove = (item: Projectile): void => {
    item.group.visible = false;
    const index = items.indexOf(item);
    if (index >= 0) items.splice(index, 1);
  };

  const spawn = (kind: ProjectileKind, from: Vec3, velocity: Vec3, fuseAt: number, owner: string, local: boolean): Projectile | null => {
    const group = take(kind);
    if (!group) return null;
    serial += 1;
    const item: Projectile = {
      serial,
      kind,
      owner,
      local,
      position: new Vector3(from.x, from.y, from.z),
      velocity: new Vector3(velocity.x, velocity.y, velocity.z),
      fuseAt,
      bornAt: performance.now(),
      group,
      live: true,
      doneAt: 0,
      trailAt: 0,
      spinX: (Math.random() - 0.5) * 18,
      spinZ: (Math.random() - 0.5) * 12,
      resting: false,
    };
    group.position.copy(item.position);
    group.visible = true;
    items.push(item);
    return item;
  };

  const explode = (item: Projectile, at: Vec3): void => {
    const spec = WEAPONS[item.kind];
    item.live = false;
    item.group.visible = false;
    item.doneAt = performance.now();
    if (!item.local) return;
    remove(item);
    const me = ctx.me();
    ctx.damage.explosion({ x: at.x, y: at.y, z: at.z }, spec.radius, spec.damage, { by: me.id, byName: me.name, weapon: item.kind });
  };

  const bounceStep = (
    position: Vector3,
    velocity: Vector3,
    dt: number,
    options: { actors: boolean; ignore?: string },
  ): { impact: number; surface: Surface | null; resting: boolean } => {
    velocity.y -= GRAVITY * dt;
    velocity.multiplyScalar(1 - 0.04 * dt);
    move.copy(velocity).multiplyScalar(dt);
    const distance = move.length();
    let impact = 0;
    let surface: Surface | null = null;
    let rolling = false;
    if (distance > 1e-6) {
      direction.copy(move).divideScalar(distance);
      const hit = ctx.world.raycast(position, direction, distance + GRENADE_RADIUS, {
        actors: options.actors,
        vehicles: true,
        ...(options.ignore ? { ignore: options.ignore } : {}),
      });
      if (hit && hit.distance <= distance + GRENADE_RADIUS) {
        position.copy(hit.point).addScaledVector(hit.normal, GRENADE_RADIUS + 0.004);
        const along = velocity.dot(hit.normal);
        if (along < 0) {
          normalPart.copy(hit.normal).multiplyScalar(along);
          if (hit.normal.y > 0.7 && -along < 1.6) {
            velocity.sub(normalPart);
            rolling = true;
          } else {
            tangent.copy(velocity).sub(normalPart);
            velocity.copy(tangent).multiplyScalar(FRICTION).addScaledVector(normalPart, -RESTITUTION);
            impact = -along;
            surface = hit.surface;
          }
        }
      } else position.add(move);
    }
    const floor = ctx.world.floorAt(position.x, position.z, position.y + 0.1);
    if (position.y - GRENADE_RADIUS <= floor + 0.002) {
      position.y = floor + GRENADE_RADIUS;
      if (velocity.y < 0) {
        const down = -velocity.y;
        if (down > 1.6) {
          if (down > impact) {
            impact = down;
            surface = ctx.world.surfaceAt(position.x, position.z, floor);
          }
          velocity.y = down * RESTITUTION;
          velocity.x *= FRICTION;
          velocity.z *= FRICTION;
        } else {
          velocity.y = 0;
          rolling = true;
        }
      }
    }
    let resting = false;
    if (rolling) {
      const roll = Math.exp(-dt * 2.4);
      velocity.x *= roll;
      velocity.z *= roll;
      resting = Math.hypot(velocity.x, velocity.z) < 0.12;
      if (resting) {
        velocity.x = 0;
        velocity.z = 0;
      }
    }
    return { impact, surface, resting };
  };

  const stepGrenade = (item: Projectile, dt: number, now: number): void => {
    let left = dt;
    while (left > 1e-6 && item.live) {
      const step = Math.min(STEP, left);
      left -= step;
      const young = now - item.bornAt < 300;
      const result = bounceStep(item.position, item.velocity, step, { actors: true, ...(young ? { ignore: item.owner } : {}) });
      if (result.impact > 1.6)
        ctx.audio.play('bounce', {
          position: { x: item.position.x, y: item.position.y, z: item.position.z },
          intensity: Math.min(1, result.impact / 12),
          weapon: 'grenade',
          ...(result.surface ? { surface: result.surface } : {}),
        });
      item.resting = result.resting;
      if (!item.resting) {
        item.group.rotation.x += item.spinX * step * Math.min(1, item.velocity.length() / 4);
        item.group.rotation.z += item.spinZ * step * Math.min(1, item.velocity.length() / 4);
      }
    }
    item.group.position.copy(item.position);
  };

  const stepRocket = (item: Projectile, dt: number, now: number): void => {
    move.copy(item.velocity).multiplyScalar(dt);
    const distance = move.length();
    direction.copy(move).divideScalar(Math.max(1e-6, distance));
    const young = now - item.bornAt < 220;
    const hit = ctx.world.raycast(item.position, direction, distance + 0.3, {
      actors: true,
      vehicles: true,
      ...(young ? { ignore: item.owner } : {}),
    });
    if (hit) {
      const at = hit.point.clone().addScaledVector(direction, -0.25);
      item.position.copy(at);
      explode(item, at);
      return;
    }
    item.position.add(move);
    item.group.position.copy(item.position);
    look.copy(item.position).add(direction);
    item.group.lookAt(look);
    item.group.rotateY(Math.PI);
    if (now - item.trailAt > 22) {
      item.trailAt = now;
      const puffs = Math.min(6, Math.max(1, Math.ceil(distance / 1.2)));
      for (let index = 0; index < puffs; index++) {
        const back = 0.55 + (index / puffs) * distance;
        effects.smoke(
          { x: item.position.x - direction.x * back, y: item.position.y - direction.y * back, z: item.position.z - direction.z * back },
          0.5 + Math.random() * 0.15,
          1.6 + Math.random() * 0.8,
          0.25,
          '#d9d5ce',
        );
      }
    }
    if (now - item.bornAt > ROCKET_LIFE_MS) explode(item, item.position);
  };

  return {
    throwGrenade: (from, velocity, fuseAt, owner, local) => {
      spawn('grenade', from, velocity, fuseAt, owner, local);
    },
    fireRocket: (from, dir, owner, local) => {
      const speed = WEAPONS.rocket.speed;
      const item = spawn('rocket', from, { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed }, Infinity, owner, local);
      if (!item) return;
      look.copy(item.position).add(item.velocity);
      item.group.lookAt(look);
      item.group.rotateY(Math.PI);
    },
    explodeInHand: (at, owner) => {
      const spec = WEAPONS.grenade;
      const me = ctx.me();
      if (owner !== me.id) return;
      ctx.damage.explosion({ x: at.x, y: at.y, z: at.z }, spec.radius, spec.damage, { by: me.id, byName: me.name, weapon: 'grenade' });
    },
    predict: (from, velocity, seconds, out) => {
      const position = from.clone();
      const speed = velocity.clone();
      let count = 0;
      const steps = Math.ceil(seconds / (1 / 30));
      let travel = 0;
      const last = position.clone();
      for (let step = 0; step < steps && count < out.length; step++) {
        const result = bounceStep(position, speed, 1 / 30, { actors: false });
        travel += position.distanceTo(last);
        last.copy(position);
        if (travel >= 0.55 || step === 0) {
          travel = 0;
          out[count]?.copy(position);
          count += 1;
        }
        if (result.resting) break;
      }
      if (count < out.length) {
        out[count]?.copy(position);
        count += 1;
      }
      return count;
    },
    onBoom: (owner, center) => {
      let best: Projectile | null = null;
      let bestDistance = 30;
      for (const item of items) {
        if (item.local || item.owner !== owner) continue;
        const distance = item.position.distanceTo(new Vector3(center.x, center.y, center.z));
        if (distance < bestDistance) {
          bestDistance = distance;
          best = item;
        }
      }
      if (best) remove(best);
    },
    update: (dt, now) => {
      let exhaust: Vector3 | null = null;
      for (const item of [...items]) {
        if (!item.live) {
          if (now - item.doneAt > WAIT_FOR_BOOM_MS) remove(item);
          continue;
        }
        if (item.kind === 'grenade') {
          stepGrenade(item, dt, now);
          if (now >= item.fuseAt) explode(item, item.position);
        } else {
          stepRocket(item, dt, now);
          if (item.live) exhaust = item.position;
        }
      }
      effects.exhaust(exhaust ? { x: exhaust.x, y: exhaust.y, z: exhaust.z } : null);
    },
    list: () =>
      items
        .filter((item) => item.live)
        .map((item) => ({
          kind: item.kind,
          owner: item.owner,
          local: item.local,
          x: item.position.x,
          y: item.position.y,
          z: item.position.z,
          fuseIn: item.kind === 'grenade' ? Math.max(0, item.fuseAt - performance.now()) : 0,
        })),
  };
}
