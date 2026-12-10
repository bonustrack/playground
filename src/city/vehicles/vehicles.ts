import { SpotLight, Vector3 } from 'three';
import { angleDelta, clamp, hashText, pushOutOfRect } from '../core/math';
import type {
  CollideOptions,
  GameContext,
  MapMarker,
  RayHit,
  RayOptions,
  System,
  Vehicle,
  VehicleControls,
  VehicleModel,
  VehicleService,
  VehicleSpawn,
} from '../core/types';
import type { LocalPlayerDriver } from '../player/local';
import { PLAYER_RADIUS } from '../player/local';
import { BOUNDS, SEA_FROM } from '../world/layout';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, carSize, createFleet, seatOf, type CarFleet, type CarSize } from './models';

const CAR_ENTER_DISTANCE = 3.6;
const CAR_ROLL = 3.5;
const RUN_OVER_SPEED = 6;
const BULLET_TO_CAR = 0.25;
const BURN_MS = 5200;
const WRECK_RESPAWN_MS = 75000;
const CAR_BLAST_RADIUS = 7.5;
const CAR_BLAST_DAMAGE = 120;
const DAMAGE_FLUSH_MS = 120;
const SMOKE_RANGE = 90;

interface Handling {
  accel: number;
  top: number;
  reverse: number;
  brake: number;
  turn: number;
  mass: number;
}

const HANDLING: Record<VehicleModel, Handling> = {
  coupe: { accel: 10, top: 42, reverse: 10, brake: 34, turn: 2.35, mass: 1 },
  police: { accel: 8.4, top: 40, reverse: 10, brake: 32, turn: 2.2, mass: 1.25 },
  sedan: { accel: 6.6, top: 34, reverse: 9, brake: 29, turn: 2.1, mass: 1.15 },
  taxi: { accel: 6.3, top: 33, reverse: 9, brake: 29, turn: 2.05, mass: 1.15 },
  suv: { accel: 5.8, top: 32, reverse: 8.5, brake: 26, turn: 1.85, mass: 1.6 },
  van: { accel: 4.7, top: 28, reverse: 8, brake: 23, turn: 1.65, mass: 1.9 },
};

interface CarDamageEvent {
  h: [number, number, number][];
}

function isCarDamage(data: unknown): data is CarDamageEvent {
  if (!data || typeof data !== 'object') return false;
  const list = (data as { h?: unknown }).h;
  return (
    Array.isArray(list) &&
    list.length <= 16 &&
    list.every(
      (item) =>
        Array.isArray(item) &&
        item.length === 3 &&
        item.every((value) => typeof value === 'number' && Number.isFinite(value)) &&
        Math.abs(item[0] as number) < 100000 &&
        Math.abs(item[1] as number) < 100000 &&
        (item[2] as number) > 0 &&
        (item[2] as number) <= 400,
    )
  );
}

interface Car extends Vehicle {
  slot: number;
  heardAt: number;
  goalX: number;
  goalZ: number;
  goalYaw: number;
  goalSpeed: number;
  spin: number;
  pitch: number;
  size: CarSize;
  handling: Handling;
  circles: number[];
  burnAt: number;
  burnFor: number;
  wreckAt: number;
  lastBy: string;
  smokeAt: number;
  home: { x: number; z: number; yaw: number } | null;
}

function toCar(car: Vehicle, x: number, z: number): { a: number; b: number } {
  const dx = x - car.x;
  const dz = z - car.z;
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  return { a: dx * cos - dz * sin, b: dx * sin + dz * cos };
}

function fromCar(car: Vehicle, a: number, b: number): { x: number; z: number } {
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  return { x: car.x + a * cos + b * sin, z: car.z - a * sin + b * cos };
}

export function createVehiclesSystem(): System {
  let ctx: GameContext;
  let fleet: CarFleet;
  const cars: Car[] = [];
  const byId = new Map<string, Car>();
  const runOverAt = new Map<string, number>();
  const unsubscribes: (() => void)[] = [];
  let spawnCount = 0;
  let headlight: SpotLight | null = null;

  const player = (): LocalPlayerDriver => ctx.player as LocalPlayerDriver;

  const addCar = (spec: VehicleSpawn & { id: string; networked: boolean }): Car => {
    const placement = fleet.allocate(spec.model, spec.color ?? '#c0c4c8');
    const size = carSize(spec.model);
    const reach = Math.max(0.2, size.halfLength - size.halfWidth - 0.05);
    const car: Car = {
      id: spec.id,
      index: cars.length,
      model: spec.model,
      networked: spec.networked,
      color: spec.color ?? '#c0c4c8',
      x: spec.x,
      y: 0,
      z: spec.z,
      yaw: spec.yaw,
      speed: 0,
      steer: 0,
      lean: 0,
      driver: spec.driver ?? null,
      health: 100,
      siren: false,
      headlights: false,
      slot: placement.slot,
      heardAt: 0,
      goalX: spec.x,
      goalZ: spec.z,
      goalYaw: spec.yaw,
      goalSpeed: 0,
      spin: 0,
      pitch: 0,
      size,
      handling: HANDLING[spec.model],
      circles: [-reach, 0, reach],
      burnAt: 0,
      burnFor: BURN_MS,
      wreckAt: 0,
      lastBy: '',
      smokeAt: 0,
      home: spec.networked ? { x: spec.x, z: spec.z, yaw: spec.yaw } : null,
    };
    cars.push(car);
    byId.set(car.id, car);
    return car;
  };

  const mine = (): Car | null => cars[ctx.player.state.car] ?? null;

  const pending = new Map<Car, number>();
  let flushAt = 0;
  const smokePoint = new Vector3();

  const nameOf = (id: string): string => (id === ctx.me().id ? ctx.me().name : ctx.players.nameOf(id));

  const explode = (car: Car): void => {
    if (car.wreckAt) return;
    car.wreckAt = ctx.clock.now;
    car.burnAt = 0;
    car.health = 0;
    car.siren = false;
    fleet.setWear(car.model, car.slot, 1, true);
    ctx.audio.loop(`car-fire:${car.id}`, null);
    const by = car.lastBy || 'traffic';
    ctx.damage.explosion(
      { x: car.x, y: car.y + 0.7, z: car.z },
      CAR_BLAST_RADIUS,
      CAR_BLAST_DAMAGE,
      { by, byName: car.lastBy ? nameOf(car.lastBy) : 'A car', weapon: 'explosion' },
      true,
    );
    car.speed *= 0.2;
    car.pitch = -0.05;
    if (mine() === car) exit();
    else if (car.driver && car.networked) car.driver = null;
  };

  const damageCar = (car: Car, amount: number, by: string, share: boolean): void => {
    if (car.wreckAt || !(amount > 0)) return;
    if (by) car.lastBy = by;
    if (share) pending.set(car, (pending.get(car) ?? 0) + amount);
    if (car.burnAt) {
      if (amount >= 60) car.burnFor = Math.min(car.burnFor, ctx.clock.now - car.burnAt + 250);
      return;
    }
    car.health = Math.max(0, car.health - amount);
    fleet.setWear(car.model, car.slot, (1 - car.health / 100) * 0.35, false);
    if (car.health > 0) return;
    car.burnAt = ctx.clock.now;
    car.burnFor = amount >= 150 ? 600 + (hashText(car.id) % 1000) : BURN_MS;
    if (mine() === car) ctx.hud.toast('Your car is on fire. Get out!', { tone: 'bad', ms: 3000 });
  };

  const flushDamage = (now: number): void => {
    if (pending.size === 0 || now < flushAt) return;
    flushAt = now + DAMAGE_FLUSH_MS;
    const list: [number, number, number][] = [];
    for (const [car, amount] of pending) {
      if (list.length >= 16) break;
      list.push([Math.round(car.x * 100), Math.round(car.z * 100), Math.min(400, Math.round(amount * 10) / 10)]);
    }
    pending.clear();
    ctx.net.emit('car.d', { h: list } satisfies CarDamageEvent);
  };

  const carNear = (x: number, z: number, reach: number): Car | null => {
    let best: Car | null = null;
    let bestDistance = reach;
    for (const car of cars) {
      const distance = Math.hypot(car.x - x, car.z - z);
      if (distance < bestDistance && !car.wreckAt) {
        bestDistance = distance;
        best = car;
      }
    }
    return best;
  };

  const restore = (car: Car): void => {
    if (!car.home) return;
    car.x = car.home.x;
    car.z = car.home.z;
    car.yaw = car.home.yaw;
    car.speed = 0;
    car.steer = 0;
    car.lean = 0;
    car.pitch = 0;
    car.health = 100;
    car.wreckAt = 0;
    car.burnAt = 0;
    car.lastBy = '';
    car.driver = null;
    fleet.setWear(car.model, car.slot, 0, false);
  };

  const wear = (now: number, dt: number): void => {
    const camera = ctx.three.camera.position;
    for (const car of cars) {
      if (car.burnAt && now - car.burnAt >= car.burnFor) explode(car);
      if (car.wreckAt && car.home && now - car.wreckAt > WRECK_RESPAWN_MS) {
        const crowded = Math.hypot(ctx.player.state.x - car.home.x, ctx.player.state.z - car.home.z) < 30;
        if (!crowded) restore(car);
      }
      const smoking = car.burnAt > 0 || car.health < 60 || (car.wreckAt > 0 && now - car.wreckAt < 30000);
      if (!smoking) continue;
      const distance = Math.hypot(camera.x - car.x, camera.z - car.z);
      if (distance > SMOKE_RANGE) continue;
      if (car.burnAt) ctx.audio.loop(`car-fire:${car.id}`, 'fire', { position: { x: car.x, y: car.y + 1, z: car.z }, volume: 0.8 });
      car.smokeAt -= dt * 1000;
      if (car.smokeAt > 0) continue;
      const front = car.wreckAt ? 0 : -car.size.halfLength + 0.85;
      const hood = fromCar(car, 0, front);
      smokePoint.set(hood.x, car.y + car.size.belt + 0.05, hood.z);
      if (car.burnAt) {
        ctx.fx.flame(smokePoint, 0.9 + Math.min(1, (now - car.burnAt) / car.burnFor) * 0.9);
        if (Math.random() < 0.4) ctx.fx.puff(smokePoint, '#1d1b1a', 1.6, 2.2, 2.4);
        car.smokeAt = 60;
      } else if (car.wreckAt) {
        ctx.fx.puff(smokePoint, '#2a2827', 1.8, 3, 1.6);
        car.smokeAt = 320;
      } else {
        const heavy = car.health < 30;
        ctx.fx.puff(smokePoint, heavy ? '#3b3937' : '#bdb8b2', heavy ? 1.3 : 0.9, heavy ? 2 : 1.4, heavy ? 1.6 : 1.1);
        car.smokeAt = heavy ? 130 : 260;
      }
    }
  };

  const nearestFree = (x: number, z: number, maxDistance: number): Car | null => {
    let best: Car | null = null;
    let bestDistance = maxDistance;
    for (const car of cars) {
      if (car.driver !== null || car.wreckAt) continue;
      const local = toCar(car, x, z);
      const outside = Math.hypot(Math.max(0, Math.abs(local.a) - car.size.halfWidth), Math.max(0, Math.abs(local.b) - car.size.halfLength));
      if (outside < bestDistance) {
        bestDistance = outside;
        best = car;
      }
    }
    return best;
  };

  const exit = (): void => {
    const state = ctx.player.state;
    const car = mine();
    state.car = -1;
    if (!car) return;
    car.driver = null;
    car.speed = 0;
    car.lean = 0;
    car.steer = 0;
    const door = fromCar(car, -(car.size.halfWidth + PLAYER_RADIUS + 0.3), 0.2);
    const placed = ctx.world.collide(door.x, door.z, PLAYER_RADIUS, { skipVehicle: car.id });
    Object.assign(state, { x: placed.x, z: placed.z, y: ctx.world.floorAt(placed.x, placed.z, 1), vx: 0, vz: 0, vy: 0 });
    ctx.audio.play('door', { position: { x: car.x, y: 0.8, z: car.z } });
    ctx.audio.loop('engine:me', null);
    ctx.events.emit('vehicle:exit', { id: car.id, by: ctx.me().id });
  };

  const enter = (id: string): boolean => {
    const state = ctx.player.state;
    const car = byId.get(id);
    if (!car || car.driver !== null || car.wreckAt || state.downAt) return false;
    if (state.car >= 0) exit();
    state.car = car.index;
    car.driver = ctx.me().id;
    car.speed = 0;
    Object.assign(state, { vx: 0, vz: 0, yaw: car.yaw, pitch: -0.12 });
    ctx.audio.play('door', { position: { x: car.x, y: 0.8, z: car.z } });
    ctx.events.emit('vehicle:enter', { id: car.id, by: ctx.me().id });
    return true;
  };

  const collideCar = (car: Car): number => {
    let crashed = 0;
    const radius = car.size.halfWidth + 0.05;
    for (const offset of car.circles) {
      const center = fromCar(car, 0, offset);
      const pushed = ctx.world.collide(center.x, center.z, radius, { vehicles: false, y: car.y });
      if (!pushed.hit) continue;
      car.x += pushed.x - center.x;
      car.z += pushed.z - center.z;
      crashed = Math.max(crashed, Math.abs(car.speed));
    }
    for (const other of cars) {
      if (other === car || Math.abs(other.x - car.x) > 6 || Math.abs(other.z - car.z) > 6) continue;
      const reach = radius + other.size.halfWidth + 0.05;
      for (const near of car.circles) {
        for (const far of other.circles) {
          const a = fromCar(car, 0, near);
          const b = fromCar(other, 0, far);
          const dx = a.x - b.x;
          const dz = a.z - b.z;
          const distance = Math.hypot(dx, dz);
          if (distance >= reach || distance < 1e-4) continue;
          const push = reach - distance;
          car.x += (dx / distance) * push;
          car.z += (dz / distance) * push;
          crashed = Math.max(crashed, Math.abs(car.speed) * 0.6);
        }
      }
    }
    return crashed;
  };

  const drive = (vehicle: Vehicle, controls: VehicleControls, dt: number): number => {
    const car = byId.get(vehicle.id);
    if (!car) return 0;
    const wrecked = car.wreckAt > 0;
    const throttle = wrecked ? 0 : controls.throttle;
    const brake = controls.brake || wrecked;
    const handling = car.handling;
    const top = handling.top * (car.burnAt ? 0.45 : car.health < 30 ? 0.8 : 1);
    const steerInput = wrecked ? 0 : clamp(controls.steer, -1, 1);
    car.steer += (steerInput - car.steer) * Math.min(1, dt * 8);
    const before = car.speed;
    const pace = Math.min(1, Math.abs(car.speed) / top);
    if (throttle > 0) car.speed += (car.speed < 0 ? handling.brake : handling.accel * (1.15 - 0.85 * pace * pace)) * dt * throttle;
    else if (throttle < 0) car.speed += (car.speed > 0 ? handling.brake : handling.accel * 0.7) * dt * throttle;
    else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), CAR_ROLL * dt);
    if (brake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), handling.brake * dt);
    if (car.speed > top) car.speed = Math.max(top, car.speed - handling.brake * 0.5 * dt);
    car.speed = clamp(car.speed, -handling.reverse, handling.top);
    const grip = Math.min(1, Math.abs(car.speed) / 7) * Math.sign(car.speed);
    car.yaw -= car.steer * handling.turn * grip * dt * (1 - Math.min(0.45, Math.abs(car.speed) / (handling.top * 2.2)));
    car.lean += (-car.steer * Math.min(1, Math.abs(car.speed) / 18) * 0.06 - car.lean) * Math.min(1, dt * 6);
    car.pitch += (clamp((car.speed - before) / Math.max(dt, 1e-3) / 400, -0.035, 0.035) - car.pitch) * Math.min(1, dt * 5);
    const steps = 2;
    let crashed = 0;
    for (let step = 0; step < steps; step++) {
      car.x += -Math.sin(car.yaw) * car.speed * (dt / steps);
      car.z += -Math.cos(car.yaw) * car.speed * (dt / steps);
      crashed = Math.max(crashed, collideCar(car));
    }
    car.x = clamp(car.x, BOUNDS.minX + 2, SEA_FROM - 2);
    car.z = clamp(car.z, BOUNDS.minZ + 2, BOUNDS.maxZ - 2);
    const floor = ctx.world.floorAt(car.x, car.z, car.y + 0.3);
    car.y += (floor - car.y) * Math.min(1, dt * 12);
    car.spin += (car.speed / 0.36) * dt;
    if (crashed > 0) {
      if (crashed > 7) ctx.audio.play('crash', { position: { x: car.x, y: 0.6, z: car.z }, intensity: Math.min(1, crashed / 20) });
      if (crashed > 7 && car === mine()) ctx.camera.shake(Math.min(0.6, crashed / 30), 0.3);
      if (crashed > 9 && car === mine()) damageCar(car, ((crashed - 8) * 2.6) / car.handling.mass, ctx.me().id, true);
      car.speed *= crashed > 4 ? -0.3 : 0.5;
    }
    return crashed;
  };

  const driveMine = (dt: number, now: number): void => {
    const car = mine();
    const state = ctx.player.state;
    if (!car) {
      state.car = -1;
      return;
    }
    const move = ctx.input.move();
    drive(car, { throttle: move.forward, steer: move.right, brake: ctx.input.held('brake') }, dt);
    const seat = seatOf(car);
    state.x = seat.x;
    state.z = seat.z;
    state.y = seat.y;
    state.vx = -Math.sin(car.yaw) * car.speed;
    state.vz = -Math.cos(car.yaw) * car.speed;
    if (now - player().lookedAt() > 1000) {
      state.yaw += angleDelta(state.yaw, car.yaw) * Math.min(1, dt * 2.5);
      state.pitch += (-0.12 - state.pitch) * Math.min(1, dt * 2);
    }
    if (Math.abs(car.speed) < RUN_OVER_SPEED) return;
    for (const remote of ctx.players.list()) {
      const anim = remote.state.anim;
      if (anim === 'down' || anim === 'drive' || now < (runOverAt.get(remote.id) ?? 0)) continue;
      const local = toCar(car, remote.position.x, remote.position.z);
      if (Math.abs(local.a) > car.size.halfWidth + 0.5 || Math.abs(local.b) > car.size.halfLength + 0.5 || remote.position.y > 1.8)
        continue;
      runOverAt.set(remote.id, now + 900);
      ctx.audio.play('bump', { position: { x: remote.position.x, y: 0.6, z: remote.position.z } });
      ctx.damage.apply(remote.id, Math.round(Math.min(100, 30 + Math.abs(car.speed) * 3)), {
        by: ctx.me().id,
        byName: ctx.me().name,
        weapon: 'car',
        from: { x: car.x, y: 0.6, z: car.z },
      });
    }
    for (const target of ctx.damage.targets()) {
      if (target.kind !== 'npc' || !target.alive() || now < (runOverAt.get(target.id) ?? 0)) continue;
      const spheres: { x: number; y: number; z: number; r: number; part: 'head' | 'body' | 'legs' }[] = [];
      target.spheres(spheres);
      const body = spheres[0];
      if (!body) continue;
      const local = toCar(car, body.x, body.z);
      if (Math.abs(local.a) > car.size.halfWidth + 0.4 || Math.abs(local.b) > car.size.halfLength + 0.4) continue;
      runOverAt.set(target.id, now + 900);
      ctx.audio.play('bump', { position: { x: body.x, y: 0.6, z: body.z } });
      ctx.damage.apply(target.id, Math.round(Math.min(100, 30 + Math.abs(car.speed) * 3)), {
        by: ctx.me().id,
        byName: ctx.me().name,
        weapon: 'car',
        from: { x: car.x, y: 0.6, z: car.z },
      });
    }
  };

  const syncRemote = (dt: number, now: number): void => {
    for (const car of cars) {
      if (!car.networked || !car.driver || car.driver === ctx.me().id) continue;
      if (now - car.heardAt > 1500) {
        car.driver = null;
        car.speed = 0;
        continue;
      }
      const ahead = Math.min(0.25, (now - car.heardAt) / 1000);
      const goalX = car.goalX - Math.sin(car.goalYaw) * car.goalSpeed * ahead;
      const goalZ = car.goalZ - Math.cos(car.goalYaw) * car.goalSpeed * ahead;
      const follow = Math.min(1, dt * 10);
      if (ahead < 0.25) {
        car.x -= Math.sin(car.yaw) * car.goalSpeed * dt;
        car.z -= Math.cos(car.yaw) * car.goalSpeed * dt;
      }
      car.x += (goalX - car.x) * follow;
      car.z += (goalZ - car.z) * follow;
      const turn = angleDelta(car.yaw, car.goalYaw);
      car.yaw += turn * follow;
      car.speed = car.goalSpeed;
      car.steer += (clamp(-turn * 4, -1, 1) - car.steer) * follow;
      car.lean += (clamp(turn * 0.5, -0.06, 0.06) - car.lean) * follow;
      car.spin += (car.speed / 0.36) * dt;
      car.y += (ctx.world.floorAt(car.x, car.z, car.y + 0.3) - car.y) * Math.min(1, dt * 12);
    }
  };

  const service: VehicleService = {
    halfWidth: CAR_HALF_WIDTH,
    halfLength: CAR_HALF_LENGTH,
    damage: (id, amount, by) => {
      const car = byId.get(id);
      if (car) damageCar(car, amount * BULLET_TO_CAR, by, by === ctx.me().id);
    },
    wrecked: (id) => (byId.get(id)?.wreckAt ?? 0) > 0,
    list: () => cars,
    get: (id) => byId.get(id),
    mine,
    nearest: (x, z, maxDistance) => nearestFree(x, z, maxDistance),
    enter,
    exit,
    spawn: (spec) => {
      spawnCount += 1;
      return addCar({ ...spec, id: `local-${spawnCount}`, networked: false });
    },
    despawn: (id) => {
      const car = byId.get(id);
      if (!car || car.networked) return;
      if (mine() === car) exit();
      if (car.burnAt) ctx.audio.loop(`car-fire:${car.id}`, null);
      pending.delete(car);
      fleet.release(car.model, car.slot);
      byId.delete(id);
      const index = cars.indexOf(car);
      if (index >= 0) cars.splice(index, 1);
      for (const [position, other] of cars.entries()) (other as { index: number }).index = position;
      const state = ctx.player.state;
      const current = cars.find((other) => other.driver === ctx.me().id);
      state.car = current ? current.index : -1;
    },
    drive,
  };

  return {
    name: 'vehicles',
    init: (context) => {
      ctx = context;
      fleet = createFleet(ctx.owned, ctx.three.scene);
      for (const spawn of ctx.world.layout.cars) addCar({ ...spawn, networked: true });
      ctx.provide('vehicles', service);
      unsubscribes.push(
        ctx.world.addCollider({
          collide: (x: number, z: number, radius: number, options: CollideOptions) => {
            let hit = false;
            for (const car of cars) {
              if (car.id === options.skipVehicle || Math.abs(car.x - x) > 4 || Math.abs(car.z - z) > 4) continue;
              if (options.y !== undefined && options.y > car.y + 1.5) continue;
              const local = toCar(car, x, z);
              const box = { minX: -car.size.halfWidth, maxX: car.size.halfWidth, minZ: -car.size.halfLength, maxZ: car.size.halfLength };
              const pushed = pushOutOfRect(local.a, local.b, radius, box);
              if (!pushed.hit) continue;
              const back = fromCar(car, pushed.x, pushed.z);
              x = back.x;
              z = back.z;
              hit = true;
            }
            return { x, z, hit };
          },
          raycast: (origin, direction, maxDistance, ignore, options?: RayOptions) => {
            let best: RayHit | null = null;
            let glass: RayHit | null = null;
            for (const car of cars) {
              if (car.id === ignore) continue;
              const dx = origin.x - car.x;
              const dz = origin.z - car.z;
              if (Math.hypot(dx, dz) > maxDistance + 5) continue;
              const cos = Math.cos(car.yaw);
              const sin = Math.sin(car.yaw);
              const ox = dx * cos - dz * sin;
              const oz = dx * sin + dz * cos;
              const vx = direction.x * cos - direction.z * sin;
              const vz = direction.x * sin + direction.z * cos;
              let tMin = 0;
              let tMax = best ? best.distance : maxDistance;
              let axis = -1;
              let sign = 0;
              const slabs: [number, number, number, number][] = [
                [ox, vx, -car.size.halfWidth, car.size.halfWidth],
                [origin.y - car.y, direction.y, 0.25, car.size.roof],
                [oz, vz, -car.size.halfLength, car.size.halfLength],
              ];
              let missed = false;
              for (const [index, [start, step, low, high]] of slabs.entries()) {
                if (Math.abs(step) < 1e-9) {
                  if (start < low || start > high) missed = true;
                  continue;
                }
                let t1 = (low - start) / step;
                let t2 = (high - start) / step;
                let entry = -1;
                if (t1 > t2) {
                  [t1, t2] = [t2, t1];
                  entry = 1;
                }
                if (t1 > tMin) {
                  tMin = t1;
                  axis = index;
                  sign = entry;
                }
                tMax = Math.min(tMax, t2);
                if (tMin > tMax) missed = true;
              }
              if (missed || axis < 0) continue;
              const localNormal = new Vector3(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
              const normal = new Vector3(
                localNormal.x * cos + localNormal.z * sin,
                localNormal.y,
                -localNormal.x * sin + localNormal.z * cos,
              );
              const entryY = origin.y - car.y + direction.y * tMin;
              const window = axis !== 1 && entryY > car.size.belt + 0.02 && !car.wreckAt;
              const hit: RayHit = {
                distance: tMin,
                point: new Vector3(origin.x, origin.y, origin.z).addScaledVector(new Vector3(direction.x, direction.y, direction.z), tMin),
                normal,
                kind: 'vehicle',
                id: car.id,
                part: null,
                surface: window ? 'glass' : 'metal',
              };
              if (window && options?.pierce) {
                if (!glass || tMin < glass.distance) glass = hit;
                continue;
              }
              best = hit;
            }
            if (glass && (!best || glass.distance < best.distance)) {
              if (!best) return { ...glass, pierced: true };
              best.via = { id: glass.id ?? '', point: glass.point };
            }
            return best;
          },
        }),
        ctx.net.on('state', (packet) => {
          const now = performance.now();
          const state = ctx.player.state;
          const car = packet.car ? byId.get(packet.car) : undefined;
          for (const other of cars) {
            if (other.networked && other.driver === packet.id && other !== car) {
              other.driver = null;
              other.speed = 0;
              other.lean = 0;
            }
          }
          if (!car || !car.networked || packet.carX === undefined || packet.carZ === undefined || packet.carYaw === undefined) return;
          const contested = state.car === car.index && packet.id > ctx.me().id;
          if (contested) return;
          if (car.wreckAt) restore(car);
          if (state.car === car.index) exit();
          if (car.driver !== packet.id) {
            car.x = packet.carX;
            car.z = packet.carZ;
            car.yaw = packet.carYaw;
          }
          car.driver = packet.id;
          car.heardAt = now;
          car.goalX = packet.carX;
          car.goalZ = packet.carZ;
          car.goalYaw = packet.carYaw;
          car.goalSpeed = packet.carSpeed ?? 0;
        }),
        ctx.net.onEvent('car.d', isCarDamage, (data, from) => {
          for (const [x, z, amount] of data.h) {
            const car = carNear(x / 100, z / 100, 4.5);
            if (car) damageCar(car, amount, from, false);
          }
        }),
        ctx.events.on('explosion', ({ center, radius, by }) => {
          for (const car of cars) {
            if (car.wreckAt) continue;
            const distance = Math.hypot(car.x - center.x, car.y + 0.6 - center.y, car.z - center.z);
            const reach = radius + 2;
            if (distance >= reach) continue;
            const falloff = 1 - (distance / reach) ** 2;
            damageCar(car, 260 * falloff, by, false);
          }
        }),
        ctx.events.on('remote:leave', ({ id }) => {
          for (const car of cars) {
            if (car.driver !== id) continue;
            car.driver = null;
            car.speed = 0;
          }
        }),
        ctx.interact.register('vehicles', () => {
          const state = ctx.player.state;
          if (state.car >= 0) return { id: 'exit-car', label: 'Get out', touchLabel: 'Exit', distance: 0, priority: 10, run: exit };
          if (state.downAt) return null;
          const car = nearestFree(state.x, state.z, CAR_ENTER_DISTANCE);
          if (!car) return null;
          const local = toCar(car, state.x, state.z);
          const distance = Math.hypot(
            Math.max(0, Math.abs(local.a) - car.size.halfWidth),
            Math.max(0, Math.abs(local.b) - car.size.halfLength),
          );
          return { id: `car:${car.id}`, label: 'Drive', touchLabel: 'Car', distance, run: () => void enter(car.id) };
        }),
        ctx.input.on('horn', () => {
          const car = mine();
          if (car) ctx.audio.play('horn', { position: { x: car.x, y: 1, z: car.z } });
        }),
      );
      headlight = new SpotLight('#fff2d8', 0, 38, 0.55, 0.45, 1.4);
      headlight.castShadow = false;
      ctx.three.scene.add(headlight, headlight.target);
      ctx.expose('cars', () =>
        cars.map((car) => ({
          id: car.id,
          model: car.model,
          x: car.x,
          z: car.z,
          yaw: car.yaw,
          speed: car.speed,
          driver: car.driver,
          health: Math.round(car.health),
          burning: car.burnAt > 0,
          wrecked: car.wreckAt > 0,
        })),
      );
      ctx.expose('damageCar', (id: string, amount: number) => {
        const car = byId.get(id);
        if (car) damageCar(car, amount, ctx.me().id, true);
      });
      ctx.expose('enterCar', (id: string) => {
        const car = byId.get(id);
        if (!car) return false;
        const door = fromCar(car, -(car.size.halfWidth + 0.8), 0);
        Object.assign(ctx.player.state, { x: door.x, z: door.z });
        return enter(id);
      });
    },
    update: (dt) => {
      const now = ctx.clock.now;
      if (ctx.player.state.car >= 0) {
        const steps = Math.ceil(dt / (1 / 30));
        for (let step = 0; step < steps; step++) driveMine(dt / steps, now);
      }
      syncRemote(dt, now);
      wear(now, dt);
      flushDamage(now);
      const car = mine();
      if (car) {
        const pace = Math.min(1, Math.abs(car.speed) / car.handling.top);
        const move = ctx.input.move();
        ctx.audio.loop('engine:me', 'engine', {
          rpm: 0.15 + pace * 0.85,
          throttle: Math.abs(move.forward),
          speed: car.speed,
          variant: car.model,
        });
      }
      const markers: MapMarker[] = [];
      for (const other of cars)
        if (other !== car && other.networked && !other.wreckAt)
          markers.push({ id: other.id, x: other.x, z: other.z, kind: 'car', color: other.color });
      ctx.map.set('vehicles', markers);
    },
    lateUpdate: () => {
      for (const car of cars) {
        fleet.place(car.model, car.slot, {
          x: car.x,
          y: car.y,
          z: car.z,
          yaw: car.yaw,
          lean: car.lean,
          pitch: car.pitch,
          steer: car.steer,
          spin: car.spin,
        });
        fleet.setSiren(car.model, car.slot, car.siren);
      }
      fleet.commit(ctx.clock.elapsed);
      const car = mine();
      if (headlight) {
        const night = ctx.env.night;
        headlight.intensity = car && night > 0.05 ? night * 160 : 0;
        if (car) {
          const ahead = fromCar(car, 0, -car.size.halfLength - 0.1);
          headlight.position.set(ahead.x, car.y + 0.75, ahead.z);
          const target = fromCar(car, 0, -car.size.halfLength - 14);
          headlight.target.position.set(target.x, 0, target.z);
          headlight.target.updateMatrixWorld();
        }
      }
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      ctx.audio.loop('engine:me', null);
      for (const car of cars) if (car.burnAt) ctx.audio.loop(`car-fire:${car.id}`, null);
    },
  };
}
