import { Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import type { GameContext, MapMarker } from '../core/types';
import type { CityWeapon } from '../packets';
import { keep, keepGeometry } from '../render/geometry';
import type { Spot } from '../world/layout';
import { modelGroup, type WeaponModels } from './models';

const PICKUP_RESPAWN_MS = 30000;
const PICKUP_RADIUS = 1.6;

export type PickupKind = Extract<CityWeapon, 'rifle' | 'smg' | 'shotgun' | 'sniper' | 'grenade' | 'rocket' | 'bat'> | 'armor' | 'ammo';

const ROTATION: readonly PickupKind[] = ['rifle', 'shotgun', 'smg', 'armor', 'sniper', 'grenade', 'ammo', 'bat', 'rocket'];

const RING: Record<PickupKind, string> = {
  rifle: '#56f0ff',
  smg: '#56f0ff',
  shotgun: '#56f0ff',
  sniper: '#56f0ff',
  bat: '#56f0ff',
  grenade: '#ffb347',
  rocket: '#ff8a3d',
  armor: '#6d9bff',
  ammo: '#8ef0a8',
};

function pickupKind(index: number): PickupKind {
  return ROTATION[index % ROTATION.length] ?? 'rifle';
}

export interface Pickups {
  update: (now: number, time: number) => void;
  readyAt: number[];
  kinds: PickupKind[];
}

export function buildPickups(
  ctx: GameContext,
  spots: readonly Spot[],
  models: WeaponModels,
  onPick: (kind: PickupKind, index: number) => boolean,
): Pickups {
  const ring = keepGeometry(ctx.owned, new TorusGeometry(0.85, 0.06, 8, 48).rotateX(Math.PI / 2));
  const materials = new Map<string, MeshBasicMaterial>();
  const ringMaterial = (color: string): MeshBasicMaterial => {
    let material = materials.get(color);
    if (!material) {
      material = keep(ctx.owned, new MeshBasicMaterial({ color, toneMapped: false }));
      material.color.multiplyScalar(1.5);
      materials.set(color, material);
    }
    return material;
  };
  const kinds = spots.map((_, index) => pickupKind(index));
  const readyAt = spots.map(() => 0);
  const items = spots.map((spot, index) => {
    const kind = kinds[index] ?? 'rifle';
    const group = new Group();
    const spinner = new Group();
    const item =
      kind === 'armor'
        ? modelGroup(models, models.vest)
        : kind === 'ammo'
          ? modelGroup(models, models.crate)
          : kind === 'grenade'
            ? modelGroup(models, models.grenade)
            : modelGroup(models, models.gun[kind]);
    if (kind === 'grenade') item.scale.setScalar(3.2);
    else if (kind === 'armor') item.scale.setScalar(1.05);
    else if (kind === 'ammo') item.scale.setScalar(1.25);
    else if (kind === 'bat') {
      item.rotation.z = Math.PI / 2;
      item.position.x = -0.4;
      item.scale.setScalar(1.3);
    } else item.scale.setScalar(1.55);
    spinner.add(item);
    spinner.position.y = 1.1;
    const halo = new Mesh(ring, ringMaterial(RING[kind]));
    halo.position.y = 0.06;
    group.add(spinner, halo);
    group.position.set(spot.x, ctx.world.floorAt(spot.x, spot.z, 5), spot.z);
    ctx.three.scene.add(group);
    return { group, spinner };
  });
  let markersAt = 0;
  return {
    readyAt,
    kinds,
    update: (now, time) => {
      const player = ctx.player.state;
      for (const [index, item] of items.entries()) {
        const ready = (readyAt[index] ?? 0) <= now;
        item.group.visible = ready;
        if (!ready) continue;
        item.spinner.rotation.y = time * 1.4 + index;
        item.spinner.position.y = 1.1 + Math.sin(time * 2.4 + index) * 0.12;
        const spot = spots[index];
        if (!spot || player.car >= 0 || player.downAt || Math.hypot(spot.x - player.x, spot.z - player.z) > PICKUP_RADIUS) continue;
        if (Math.abs(player.y - item.group.position.y) > 2.5) continue;
        if (!onPick(kinds[index] ?? 'rifle', index)) continue;
        readyAt[index] = now + PICKUP_RESPAWN_MS;
      }
      if (now - markersAt < 500) return;
      markersAt = now;
      const markers: MapMarker[] = [];
      for (const [index, spot] of spots.entries()) {
        if ((readyAt[index] ?? 0) <= now)
          markers.push({ id: `pickup-${index}`, x: spot.x, z: spot.z, kind: 'pickup', color: RING[kinds[index] ?? 'rifle'] });
      }
      ctx.map.set('pickups', markers);
    },
  };
}
