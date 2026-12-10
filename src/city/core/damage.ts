import { round } from './math';
import type { DamageEvent, DamageService, DamageSource, DamageTarget, GameContext, HitSphere, Vec3 } from './types';

const EXPLOSION_SHAKE_RANGE = 40;
const SHIELDED = 0.12;

function falloff(distance: number, radius: number): number {
  if (distance >= radius) return 0;
  const t = distance / radius;
  return 1 - t * t;
}

export function createDamage(context: () => GameContext): DamageService & { start: () => void; dispose: () => void } {
  const targets = new Map<string, DamageTarget>();
  const listeners = new Set<(event: DamageEvent) => void>();
  const spheres: HitSphere[] = [];
  const unsubscribes: (() => void)[] = [];

  const notify = (event: DamageEvent): void => {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch (error) {
        console.error('city damage listener failed', error);
      }
    }
  };

  const deliver = (target: DamageTarget, amount: number, source: DamageSource): void => {
    if (amount <= 0 || !target.alive()) return;
    target.receive(amount, source);
    notify({ targetId: target.id, kind: target.kind, amount, source });
  };

  const nearestDistance = (target: DamageTarget, center: Vec3): number => {
    spheres.length = 0;
    target.spheres(spheres);
    let best = Infinity;
    for (const sphere of spheres) {
      const distance = Math.max(0, Math.hypot(sphere.x - center.x, sphere.y - center.y, sphere.z - center.z) - sphere.r);
      best = Math.min(best, distance);
    }
    return best;
  };

  const exposed = (ctx: GameContext, center: Vec3, target: DamageTarget): boolean => {
    spheres.length = 0;
    target.spheres(spheres);
    const from = { x: center.x, y: center.y + 0.35, z: center.z };
    for (const sphere of spheres) {
      const dx = sphere.x - from.x;
      const dy = sphere.y - from.y;
      const dz = sphere.z - from.z;
      const length = Math.hypot(dx, dy, dz);
      if (length <= sphere.r + 0.4) return true;
      const reach = length - sphere.r * 0.6;
      const hit = ctx.world.raycast(from, { x: dx / length, y: dy / length, z: dz / length }, reach, { vehicles: false });
      if (!hit || hit.kind === 'actor' || hit.distance >= reach - 0.05) return true;
    }
    return false;
  };

  const blast = (center: Vec3, radius: number, damage: number, source: DamageSource): void => {
    const ctx = context();
    ctx.fx.explosion(center, radius);
    const listener = ctx.camera.camera.position;
    const away = Math.hypot(listener.x - center.x, listener.y - center.y, listener.z - center.z);
    ctx.audio.play('explosion', { position: center, intensity: Math.min(1, radius / 8) });
    if (away < EXPLOSION_SHAKE_RANGE) ctx.camera.shake(Math.max(0.1, 1 - away / EXPLOSION_SHAKE_RANGE) * 0.9, 0.6);
    ctx.events.emit('explosion', { center, radius, by: source.by });
    for (const target of [...targets.values()]) {
      if (target.kind === 'player') continue;
      const reach = falloff(nearestDistance(target, center), radius);
      if (reach <= 0) continue;
      const amount = damage * reach * (exposed(ctx, center, target) ? 1 : SHIELDED);
      if (amount >= 1) deliver(target, Math.round(amount), { ...source, from: center });
    }
  };

  return {
    register: (target) => {
      targets.set(target.id, target);
      return () => {
        if (targets.get(target.id) === target) targets.delete(target.id);
      };
    },
    target: (id) => targets.get(id),
    targets: () => targets.values(),
    apply: (targetId, amount, source) => {
      const target = targets.get(targetId);
      if (target) deliver(target, amount, source);
    },
    explosion: (center, radius, damage, source, local) => {
      const ctx = context();
      blast(center, radius, damage, source);
      if (local || source.by !== ctx.me().id) return;
      ctx.net.send({
        t: 'boom',
        id: ctx.me().id,
        weapon: source.weapon,
        x: round(center.x, 100),
        y: round(center.y, 100),
        z: round(center.z, 100),
        radius: round(radius, 100),
        damage: Math.round(damage),
      });
    },
    onDamage: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      targets.clear();
      listeners.clear();
    },
    start: () => {
      const ctx = context();
      unsubscribes.push(
        ctx.net.on('hit', (packet) => {
          const target = targets.get(packet.target);
          if (!target || target.kind === 'player') return;
          const amount = Math.min(ctx.weapons.maxDamage(packet.weapon), packet.damage);
          const from = packet.fx !== undefined && packet.fz !== undefined ? { x: packet.fx, y: 0, z: packet.fz } : undefined;
          deliver(target, amount, {
            by: packet.id,
            byName: ctx.players.nameOf(packet.id),
            weapon: packet.weapon,
            ...(packet.part ? { part: packet.part } : {}),
            ...(from ? { from } : {}),
          });
        }),
        ctx.net.on('boom', (packet) => {
          const damage = Math.min(ctx.weapons.maxDamage(packet.weapon), packet.damage);
          blast({ x: packet.x, y: packet.y, z: packet.z }, packet.radius, damage, {
            by: packet.id,
            byName: ctx.players.nameOf(packet.id),
            weapon: packet.weapon,
          });
        }),
      );
    },
  };
}
