import { Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import type { GameContext, MapMarker, Vec3 } from '../core/types';
import { isCityWeapon, type CityWeapon } from '../packets';
import { keep, keepGeometry } from '../render/geometry';
import { modelGroup, type WeaponModels } from './models';
import { cm } from './net';

const DROP_LIFE_MS = 45000;
const DROP_RADIUS = 1.5;
const MAX_DROPS = 12;

interface DropEvent {
  id: string;
  w: CityWeapon;
  a: number;
  x: number;
  y: number;
  z: number;
}

interface Drop extends DropEvent {
  until: number;
  group: Group;
  spinner: Group;
}

function isDropEvent(value: unknown): value is DropEvent {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Record<string, unknown>;
  return (
    typeof d.id === 'string' &&
    /^[\w:.-]{1,64}$/.test(d.id) &&
    isCityWeapon(d.w) &&
    typeof d.a === 'number' &&
    Number.isInteger(d.a) &&
    d.a > 0 &&
    d.a <= 400 &&
    [d.x, d.y, d.z].every((part) => typeof part === 'number' && Number.isFinite(part) && Math.abs(part) < 10_000)
  );
}

function isClaimEvent(value: unknown): value is { id: string } {
  if (typeof value !== 'object' || value === null) return false;
  const id = (value as Record<string, unknown>).id;
  return typeof id === 'string' && /^[\w:.-]{1,64}$/.test(id);
}

export interface Drops {
  drop: (weapon: CityWeapon, ammo: number, at: Vec3) => void;
  update: (now: number, time: number) => void;
  count: () => number;
}

export function createDrops(ctx: GameContext, models: WeaponModels, claim: (weapon: CityWeapon, ammo: number) => boolean): Drops {
  const drops = new Map<string, Drop>();
  const ring = keepGeometry(ctx.owned, new TorusGeometry(0.5, 0.04, 8, 40).rotateX(Math.PI / 2));
  const ringMaterial = keep(ctx.owned, new MeshBasicMaterial({ color: '#ffd23f', toneMapped: false }));
  ringMaterial.color.multiplyScalar(1.4);
  let serial = 0;
  let markersAt = 0;

  const remove = (id: string): void => {
    const found = drops.get(id);
    if (!found) return;
    ctx.three.scene.remove(found.group);
    drops.delete(id);
  };

  const spawn = (event: DropEvent): void => {
    if (drops.has(event.id)) return;
    if (drops.size >= MAX_DROPS) {
      const oldest = [...drops.values()].sort((a, b) => a.until - b.until)[0];
      if (oldest) remove(oldest.id);
    }
    const group = new Group();
    const spinner = new Group();
    const item = modelGroup(models, event.w === 'grenade' ? models.grenade : models.gun[event.w]);
    item.scale.setScalar(event.w === 'grenade' ? 2.6 : 1.25);
    spinner.add(item);
    spinner.position.y = 0.55;
    const halo = new Mesh(ring, ringMaterial);
    halo.position.y = 0.05;
    group.add(spinner, halo);
    const floor = ctx.world.floorAt(event.x, event.z, event.y + 0.5);
    group.position.set(event.x, floor, event.z);
    ctx.three.scene.add(group);
    drops.set(event.id, { ...event, y: floor, until: performance.now() + DROP_LIFE_MS, group, spinner });
  };

  ctx.onDispose(ctx.net.onEvent('weapons.drop', isDropEvent, (event) => spawn(event)));
  ctx.onDispose(ctx.net.onEvent('weapons.claim', isClaimEvent, ({ id }) => remove(id)));
  ctx.onDispose(() => {
    for (const id of [...drops.keys()]) remove(id);
  });

  return {
    drop: (weapon, ammo, at) => {
      serial += 1;
      const event: DropEvent = {
        id: `${ctx.me().id}:${serial}`,
        w: weapon,
        a: Math.max(1, Math.min(400, Math.round(ammo))),
        x: cm(at.x),
        y: cm(at.y),
        z: cm(at.z),
      };
      spawn(event);
      ctx.net.emit('weapons.drop', event);
    },
    update: (now, time) => {
      const state = ctx.player.state;
      const free = state.car < 0 && !state.downAt;
      for (const item of [...drops.values()]) {
        if (now > item.until) {
          remove(item.id);
          continue;
        }
        item.spinner.rotation.y = time * 1.8;
        item.spinner.position.y = 0.55 + Math.sin(time * 3 + item.x) * 0.08;
        if (!free || Math.hypot(item.x - state.x, item.z - state.z) > DROP_RADIUS || Math.abs(state.y - item.y) > 2) continue;
        if (!claim(item.w, item.a)) continue;
        remove(item.id);
        ctx.net.emit('weapons.claim', { id: item.id });
      }
      if (now - markersAt < 500) return;
      markersAt = now;
      const markers: MapMarker[] = [...drops.values()].map((item) => ({
        id: `drop-${item.id}`,
        x: item.x,
        z: item.z,
        kind: 'pickup',
        color: '#ffd23f',
      }));
      ctx.map.set('weapons-drops', markers);
    },
    count: () => drops.size,
  };
}
