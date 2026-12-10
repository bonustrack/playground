import { Vector3 } from 'three';
import { angleDelta, clamp } from '../core/math';
import type { GameContext } from '../core/types';
import type { Actor, LifeCar, LifeWorld, Ped } from './model';
import type { People } from './people';
import type { Traffic } from './traffic';

const ARRIVE_DISTANCE = 26;
const SHOOT_RANGE = 19;
const LOST_AFTER_MS = 9000;
const HIT_CHANCE = [0, 0.27, 0.35, 0.41, 0.47, 0.53];
const VOLLEY_MS = [0, 520, 440, 380, 330, 290];
const UNITS = [0, 1, 2, 3, 4, 5];

export interface PoliceShot {
  officer: Ped;
  from: Vector3;
  to: Vector3;
  target: string;
  damage: number;
  hit: boolean;
}

export interface Police {
  step: (dt: number) => void;
  dispatch: () => void;
  noteShot: (by: string) => void;
  onShot: (listener: (shot: PoliceShot) => void) => void;
  muzzle: (ped: Ped, out: Vector3) => Vector3;
}

export function createPolice(ctx: GameContext, world: LifeWorld, people: People, traffic: Traffic, random: () => number): Police {
  const listeners: ((shot: PoliceShot) => void)[] = [];
  const shotsBy = new Map<string, number>();
  const firedAt = new Map<string, number>();
  const origin = new Vector3();
  const direction = new Vector3();
  const aimPoint = new Vector3();
  const lineFrom = new Vector3();
  const lineDirection = new Vector3();
  const clearShots = new Map<number, boolean>();

  const actor = (id: string): Actor | undefined => {
    for (const item of world.actors) if (item.id === id) return item;
    return undefined;
  };

  const muzzleAt = (ped: Ped, yaw: number, out: Vector3): Vector3 => {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const pitch = ped.aux / 100;
    const reach = 0.36 * Math.cos(pitch) + 0.24;
    const height = ped.look.height;
    return out.set(ped.x + fx * reach + rx * 0.4, ped.y + (0.74 + 0.36 * Math.sin(pitch)) * height, ped.z + fz * reach + rz * 0.4);
  };

  const muzzle = (ped: Ped, out: Vector3): Vector3 => muzzleAt(ped, ped.yaw, out);

  const clearLine = (ped: Ped, target: Actor): boolean => {
    muzzleAt(ped, Math.atan2(-(target.x - ped.x), -(target.z - ped.z)), lineFrom);
    lineDirection.set(target.x - lineFrom.x, target.y + 0.85 - lineFrom.y, target.z - lineFrom.z);
    const span = lineDirection.length();
    if (span < 2) return true;
    lineDirection.divideScalar(span);
    const hit = ctx.world.raycast(lineFrom, lineDirection, span, {
      vehicles: true,
      pierce: true,
      ignore: target.car ? undefined : target.id,
    });
    return !hit || hit.distance > span - 0.8;
  };

  const sees = (ped: Ped, target: Actor): boolean => {
    origin.set(ped.x, ped.y + 1.3, ped.z);
    direction.set(target.x - ped.x, target.y + 0.9 - origin.y, target.z - ped.z);
    const distance = direction.length();
    if (distance < 2) return true;
    direction.divideScalar(distance);
    const hit = ctx.world.raycast(origin, direction, distance, {
      vehicles: true,
      pierce: true,
      ignore: target.car ? undefined : target.id,
    });
    return !hit || hit.distance > distance - 1.2;
  };

  const deploy = (car: LifeCar): void => {
    const vehicle = car.vehicle;
    const cos = Math.cos(vehicle.yaw);
    const sin = Math.sin(vehicle.yaw);
    for (const [index, side] of [-1, 1].entries()) {
      const a = side * 1.65;
      const b = 0.1;
      const x = vehicle.x + a * cos + b * sin;
      const z = vehicle.z - a * sin + b * cos;
      const preferred = car.id + 1 + index;
      const officer = people.spawn(true, x, z, vehicle.yaw + side * 0.4, world.peds.has(preferred) ? undefined : preferred);
      officer.job = 'chase';
      officer.target = car.target;
      officer.car = car.id;
      officer.mode = 'run';
      officer.fromX = x;
      officer.fromZ = z;
      car.crew.push(officer.id);
    }
    car.driver = false;
    car.passenger = false;
    vehicle.driver = null;
    ctx.audio.play('door', { position: { x: vehicle.x, y: 0.8, z: vehicle.z } });
  };

  const board = (car: LifeCar): void => {
    car.driver = true;
    car.passenger = true;
    car.arrived = false;
    car.vehicle.driver = 'npc';
    car.path.length = 0;
    ctx.audio.play('door', { position: { x: car.vehicle.x, y: 0.8, z: car.vehicle.z } });
  };

  const leave = (car: LifeCar): void => {
    car.target = '';
    car.siren = false;
    car.vehicle.siren = false;
    car.cruise = 12;
    for (const id of car.crew) {
      const officer = world.peds.get(id);
      if (officer && officer.alive) officer.job = 'return';
    }
  };

  const fire = (ped: Ped, target: Actor): void => {
    const stars = clamp(target.wanted, 1, 5);
    const distance = Math.hypot(target.x - ped.x, target.z - ped.z);
    const speed = Math.hypot(target.vx, target.vz);
    let chance = (HIT_CHANCE[stars] ?? 0.4) * clamp(1.2 - distance / 38, 0.35, 1);
    if (speed > 6) chance *= 0.55;
    else if (speed > 2) chance *= 0.8;
    if (target.car) chance *= 0.7;
    const hit = random() < chance;
    const from = muzzle(ped, new Vector3());
    aimPoint.set(target.x, target.y + 0.85, target.z);
    if (!hit) {
      const side = (random() - 0.5) * 2;
      aimPoint.x += Math.cos(ped.yaw) * side * (0.8 + random());
      aimPoint.z -= Math.sin(ped.yaw) * side * (0.8 + random());
      aimPoint.y += (random() - 0.3) * 1.4;
    }
    direction.subVectors(aimPoint, from);
    const span = direction.length();
    direction.divideScalar(Math.max(1e-3, span));
    const blocked = ctx.world.raycast(from, direction, hit ? span : 90, {
      vehicles: true,
      pierce: true,
      ignore: target.car ? undefined : target.id,
    });
    const to = blocked ? blocked.point.clone() : from.clone().addScaledVector(direction, hit ? span : 90);
    const landed = hit && (!blocked || blocked.distance > span - 0.8);
    const damage = landed ? Math.round(6 + stars * 1.1 + random() * 3) : 0;
    for (const listener of listeners) listener({ officer: ped, from, to, target: landed ? target.id : '', damage, hit: landed });
    people.panic(ped.x, ped.z, 30, 0.7);
  };

  const officer = (ped: Ped, dt: number): void => {
    const car = world.cars.get(ped.car);
    if (ped.job === 'return') {
      if (!car || car.role !== 'police') {
        ped.job = 'stroll';
        ped.police = true;
        people.relocate(ped);
        return;
      }
      const cos = Math.cos(car.vehicle.yaw);
      const sin = Math.sin(car.vehicle.yaw);
      const side = car.crew.indexOf(ped.id) === 0 ? -1 : 1;
      const tx = car.vehicle.x + side * 1.5 * cos;
      const tz = car.vehicle.z - side * 1.5 * sin;
      ped.mode = 'walk';
      if (Math.hypot(tx - ped.x, tz - ped.z) < 1) {
        car.crew = car.crew.filter((id) => id !== ped.id);
        clearShots.delete(ped.id);
        people.remove(ped);
        if (car.crew.length === 0) board(car);
        return;
      }
      people.move(ped, tx, tz, 3.2, dt);
      return;
    }
    if (ped.job === 'stroll' || ped.job === 'rest') return;
    const target = actor(ped.target);
    if (!target || !target.alive || target.wanted === 0) {
      ped.job = car ? 'return' : 'stroll';
      if (!car) people.relocate(ped);
      return;
    }
    const distance = Math.hypot(target.x - ped.x, target.z - ped.z);
    if (car && (distance > 70 || (target.car && distance > 38))) {
      ped.job = 'return';
      return;
    }
    if (world.frame % 8 === ped.id % 8) {
      if (!target.hidden && sees(ped, target)) {
        ped.seen = world.now;
        ped.fromX = target.x;
        ped.fromZ = target.z;
        clearShots.set(ped.id, clearLine(ped, target));
      }
    }
    const visible = world.now - ped.seen < 700;
    if (!visible && world.now - ped.seen > LOST_AFTER_MS && ped.seen > 0) {
      ped.job = car ? 'return' : 'stroll';
      return;
    }
    const aggressive = target.wanted >= 2 || world.now - (shotsBy.get(target.id) ?? -Infinity) < 15000 || target.aiming;
    const clear = clearShots.get(ped.id) !== false;
    if (visible && clear && distance < SHOOT_RANGE && aggressive) {
      ped.mode = 'aim';
      ped.vx *= 0.7;
      ped.vz *= 0.7;
      ped.speed = 0;
      const toward = Math.atan2(-(target.x - ped.x), -(target.z - ped.z));
      ped.yaw += angleDelta(ped.yaw, toward) * Math.min(1, dt * 8);
      const rise = target.y + 0.9 - (ped.y + 1.05);
      ped.aux = Math.round(clamp(Math.atan2(rise, Math.max(1, distance)), -0.6, 0.6) * 100);
      if (ped.aimUntil === 0) ped.aimUntil = world.now + 350 + random() * 450;
      const volley = VOLLEY_MS[clamp(target.wanted, 1, 5)] ?? 400;
      const ready = world.now - (firedAt.get(target.id) ?? -Infinity) > volley;
      if (ready && world.now > ped.aimUntil && world.now > ped.shotAt && Math.abs(angleDelta(ped.yaw, toward)) < 0.25) {
        ped.shotAt = world.now + 700 + random() * (1100 - target.wanted * 90);
        firedAt.set(target.id, world.now);
        fire(ped, target);
      }
      return;
    }
    ped.aimUntil = 0;
    ped.aux = 0;
    const goalX = visible ? target.x : ped.fromX;
    const goalZ = visible ? target.z : ped.fromZ;
    const stopAt = aggressive ? 9 : 1.1;
    const away = Math.hypot(goalX - ped.x, goalZ - ped.z);
    if (away < stopAt && visible && !clear) {
      const side = ped.id % 2 === 0 ? 2 : -2;
      const reach = Math.max(0.01, away);
      ped.mode = 'walk';
      people.move(ped, ped.x + ((goalZ - ped.z) / reach) * side, ped.z - ((goalX - ped.x) / reach) * side, 3.2, dt);
      return;
    }
    if (away < stopAt) {
      ped.mode = aggressive ? 'aim' : 'idle';
      ped.speed = 0;
      const toward = Math.atan2(-(goalX - ped.x), -(goalZ - ped.z));
      ped.yaw += angleDelta(ped.yaw, toward) * Math.min(1, dt * 6);
      return;
    }
    ped.mode = 'run';
    people.move(ped, goalX, goalZ, away > 6 ? 5.4 : 3.2, dt);
  };

  const step = (dt: number): void => {
    for (const ped of world.peds.values()) {
      if (!ped.police || !ped.alive || ped.job === 'down') continue;
      officer(ped, dt);
    }
    for (const car of world.cars.values()) {
      if (car.role !== 'police' || !car.target) continue;
      const target = actor(car.target);
      if (!target || !target.alive || target.wanted === 0) {
        leave(car);
        continue;
      }
      if (car.arrived) {
        if (car.crew.length === 0 && Math.abs(car.vehicle.speed) < 0.8 && car.driver) deploy(car);
        continue;
      }
      const distance = Math.hypot(target.x - car.vehicle.x, target.z - car.vehicle.z);
      if (!target.car && distance < ARRIVE_DISTANCE && car.crew.length === 0) car.arrived = true;
    }
  };

  const dispatch = (): void => {
    let total = 0;
    const units = new Map<string, number>();
    for (const car of world.cars.values()) {
      if (car.role !== 'police') continue;
      total += 1;
      if (car.target) units.set(car.target, (units.get(car.target) ?? 0) + 1);
    }
    for (const car of world.cars.values()) {
      if (car.role !== 'police' || car.target || car.crew.length > 0) continue;
      let nearest = Infinity;
      for (const item of world.actors) nearest = Math.min(nearest, Math.hypot(item.x - car.vehicle.x, item.z - car.vehicle.z));
      const wanted = world.actors.find(
        (item) => item.wanted > 0 && item.alive && Math.hypot(item.x - car.vehicle.x, item.z - car.vehicle.z) < 120,
      );
      if (wanted && car.driver) {
        car.target = wanted.id;
        car.siren = true;
        car.vehicle.siren = true;
        car.cruise = 19 + wanted.wanted;
        units.set(wanted.id, (units.get(wanted.id) ?? 0) + 1);
        continue;
      }
      if (nearest > 90 || world.now - car.spawnedAt > 150000) {
        traffic.remove(car);
        total -= 1;
      }
    }
    for (const item of world.actors) {
      if (item.wanted <= 0 || !item.alive) continue;
      const desired = UNITS[clamp(item.wanted, 0, 5)] ?? 1;
      let have = units.get(item.id) ?? 0;
      while (have < desired && total < world.policeCap) {
        const car = traffic.spawnAt(item, 55, 115, 'police') ?? traffic.spawnAt(item, 30, 140, 'police');
        if (!car) break;
        car.target = item.id;
        car.siren = true;
        car.vehicle.siren = true;
        car.cruise = 19 + item.wanted;
        traffic.route(car);
        have += 1;
        total += 1;
      }
      units.set(item.id, have);
    }
  };

  return {
    step,
    dispatch,
    noteShot: (by) => {
      shotsBy.set(by, world.now);
    },
    onShot: (listener) => {
      listeners.push(listener);
    },
    muzzle,
  };
}
