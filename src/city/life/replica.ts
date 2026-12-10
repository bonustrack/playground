import { angleDelta } from '../core/math';
import type { GameContext, Vehicle } from '../core/types';
import type { Helis } from './heli';
import type { LifeWorld } from './model';
import type { People } from './people';
import {
  CAR_FIELDS,
  carFlags,
  createClocks,
  decodeCar,
  decodePed,
  HELI_FIELDS,
  PED_FIELDS,
  pedAux,
  pedCode,
  pushSample,
  sampleAt,
  type CarSnapshot,
  type PedSnapshot,
} from './sync';
import type { Traffic } from './traffic';

const PED_DELAY_MS = 270;
const CAR_DELAY_MS = 180;
export const RIDE_DELAY_MS = 150;

export interface Replica {
  sendPeds: () => void;
  sendCars: () => void;
  applyPeds: (snapshot: PedSnapshot, from: string) => void;
  applyCars: (snapshot: CarSnapshot, from: string) => void;
  follow: (dt: number) => void;
  followRides: (dt: number) => void;
  lastAt: () => number;
  lastFrom: () => string;
}

export function createReplica(
  ctx: GameContext,
  world: LifeWorld,
  people: People,
  traffic: Traffic,
  helis: Helis,
  accept: (from: string) => boolean,
): Replica {
  const clocks = createClocks();
  const hornSeen = new Map<number, boolean>();
  const interpolated = { x: 0, z: 0, yaw: 0 };
  let lastSnapshotAt = 0;
  let snapshotFrom = '';

  const sendPeds = (): void => {
    const data: number[] = [];
    for (const ped of world.peds.values()) {
      const armed = ped.police && ped.alive && (ped.mode === 'aim' || ped.job === 'chase');
      data.push(ped.id, Math.round(ped.x * 10), Math.round(ped.z * 10), Math.round(ped.yaw * 100), pedCode(ped, armed), pedAux(ped));
      if (data.length >= PED_FIELDS * 110) break;
    }
    const snapshot: PedSnapshot = { t: Math.round(performance.now()), p: data };
    ctx.net.emit('life.p', snapshot);
  };

  const sendCars = (): void => {
    const data: number[] = [];
    const riders: (number | string)[] = [];
    for (const car of world.cars.values()) {
      const vehicle = car.vehicle;
      data.push(
        car.id,
        Math.round(vehicle.x * 10),
        Math.round(vehicle.z * 10),
        Math.round(vehicle.yaw * 100),
        Math.round(vehicle.speed * 10),
        carFlags(car, world.now),
      );
      if (car.role === 'ride' && car.rider) riders.push(car.id, car.rider);
      if (data.length >= CAR_FIELDS * 46) break;
    }
    const air: number[] = [];
    for (const heli of helis.list.values()) {
      air.push(
        heli.id,
        Math.round(heli.x * 10),
        Math.round(heli.y * 10),
        Math.round(heli.z * 10),
        Math.round(heli.yaw * 100),
        Math.round(heli.aimX * 10),
        Math.round(heli.aimZ * 10),
        heli.leaving ? 1 : 0,
      );
      if (air.length >= HELI_FIELDS * 4) break;
    }
    const snapshot: CarSnapshot = {
      t: Math.round(performance.now()),
      c: data,
      ...(riders.length > 0 ? { r: riders } : {}),
      ...(air.length > 0 ? { h: air } : {}),
    };
    ctx.net.emit('life.c', snapshot);
  };

  const applyPeds = (snapshot: PedSnapshot, from: string): void => {
    if (world.authority || !accept(from)) return;
    const now = performance.now();
    const at = snapshot.t + clocks.offset(from, snapshot.t, now);
    lastSnapshotAt = now;
    snapshotFrom = from;
    const seen = new Set<number>();
    const data = snapshot.p;
    for (let index = 0; index + PED_FIELDS <= data.length; index += PED_FIELDS) {
      const id = data[index] ?? 0;
      const x = (data[index + 1] ?? 0) / 10;
      const z = (data[index + 2] ?? 0) / 10;
      const yaw = (data[index + 3] ?? 0) / 100;
      const code = decodePed(data[index + 4] ?? 0);
      const aux = data[index + 5] ?? 0;
      seen.add(id);
      let ped = world.peds.get(id);
      if (ped && ped.police !== code.police) {
        people.remove(ped);
        ped = undefined;
      }
      if (!ped) {
        ped = people.spawn(code.police, x, z, yaw, id);
        ped.fall = code.alive ? 0 : 1;
      }
      if (ped.alive && !code.alive) ctx.fx.puff({ x: ped.x, y: ped.y + 0.7, z: ped.z }, '#ffffff', 1.6);
      ped.alive = code.alive;
      ped.sampleMode = code.mode;
      ped.aux = aux;
      ped.job = code.armed ? 'chase' : code.alive ? 'stroll' : 'down';
      pushSample(ped.samples, { t: at, x, z, yaw });
    }
    for (const ped of world.peds.values()) if (!seen.has(ped.id)) people.remove(ped);
  };

  const applyCars = (snapshot: CarSnapshot, from: string): void => {
    if (world.authority || !accept(from)) return;
    const now = performance.now();
    const at = snapshot.t + clocks.offset(from, snapshot.t, now);
    lastSnapshotAt = now;
    snapshotFrom = from;
    const riders = new Map<number, string>();
    const list = snapshot.r ?? [];
    for (let index = 0; index + 1 < list.length; index += 2) riders.set(Number(list[index]), String(list[index + 1]));
    const seen = new Set<number>();
    const data = snapshot.c;
    const mine = ctx.vehicles.mine();
    for (let index = 0; index + CAR_FIELDS <= data.length; index += CAR_FIELDS) {
      const id = data[index] ?? 0;
      const x = (data[index + 1] ?? 0) / 10;
      const z = (data[index + 2] ?? 0) / 10;
      const yaw = (data[index + 3] ?? 0) / 100;
      const speed = (data[index + 4] ?? 0) / 10;
      const flags = decodeCar(data[index + 5] ?? 0);
      seen.add(id);
      let car = world.cars.get(id);
      if (car && car.model !== flags.model) {
        traffic.remove(car);
        car = undefined;
      }
      if (!car) car = traffic.create(flags.role, flags.model, flags.color, x, z, yaw, id);
      if (mine === car.vehicle) continue;
      const wasHorn = hornSeen.get(id) ?? false;
      if (flags.horn && !wasHorn) ctx.audio.play('horn', { position: { x, y: 1, z } });
      hornSeen.set(id, flags.horn);
      const rider = riders.get(id) ?? '';
      const fresh = car.role === 'ride' && now - car.riderAt < 1000;
      car.role = flags.role;
      car.driver = flags.driver;
      car.passenger = flags.passenger;
      car.brake = flags.brake;
      car.siren = flags.siren;
      car.vehicle.siren = flags.siren;
      car.rider = rider;
      car.vehicle.driver = flags.role === 'parked' ? null : flags.role === 'ride' ? rider || 'npc' : flags.driver ? 'npc' : null;
      car.speedGoal = speed;
      if (!fresh) pushSample(car.samples, { t: at, x, z, yaw });
    }
    for (const car of world.cars.values()) {
      if (seen.has(car.id) || mine === car.vehicle) continue;
      traffic.remove(car);
      hornSeen.delete(car.id);
    }
    const flying = new Set<number>();
    const air = snapshot.h ?? [];
    for (let index = 0; index + HELI_FIELDS <= air.length; index += HELI_FIELDS) {
      const id = air[index] ?? 0;
      flying.add(id);
      helis.mirror(
        id,
        (air[index + 1] ?? 0) / 10,
        (air[index + 2] ?? 0) / 10,
        (air[index + 3] ?? 0) / 10,
        (air[index + 4] ?? 0) / 100,
        (air[index + 5] ?? 0) / 10,
        (air[index + 6] ?? 0) / 10,
        (air[index + 7] ?? 0) === 1,
      );
    }
    helis.prune(flying);
  };

  const steer = (vehicle: Vehicle, x: number, z: number, yaw: number, speed: number, dt: number): void => {
    const turn = angleDelta(vehicle.yaw, yaw);
    const jump = Math.hypot(x - vehicle.x, z - vehicle.z) > 12;
    vehicle.x = x;
    vehicle.z = z;
    vehicle.yaw = jump ? yaw : vehicle.yaw + turn;
    vehicle.speed += (speed - vehicle.speed) * Math.min(1, dt * 6);
    vehicle.steer += (Math.max(-1, Math.min(1, (-turn / Math.max(dt, 1e-3)) * 0.5)) - vehicle.steer) * Math.min(1, dt * 6);
    vehicle.lean += (Math.max(-0.06, Math.min(0.06, turn * 0.6)) - vehicle.lean) * Math.min(1, dt * 6);
    vehicle.y += (ctx.world.floorAt(vehicle.x, vehicle.z, vehicle.y + 0.3) - vehicle.y) * Math.min(1, dt * 12);
    const wheels = vehicle as Vehicle & { spin?: number };
    if (typeof wheels.spin === 'number') wheels.spin += (vehicle.speed / 0.36) * dt;
  };

  const followCars = (dt: number, ridesOnly: boolean): void => {
    const now = world.now;
    const mine = ctx.vehicles.mine();
    for (const car of world.cars.values()) {
      const vehicle = car.vehicle;
      if (mine === vehicle || (ridesOnly && car.role !== 'ride')) continue;
      const delay = car.role === 'ride' ? RIDE_DELAY_MS : CAR_DELAY_MS;
      if (!sampleAt(car.samples, now - delay, interpolated)) continue;
      steer(vehicle, interpolated.x, interpolated.z, interpolated.yaw, car.speedGoal, dt);
    }
  };

  const follow = (dt: number): void => {
    const now = world.now;
    for (const ped of world.peds.values()) {
      if (!sampleAt(ped.samples, now - PED_DELAY_MS, interpolated)) continue;
      const moved = Math.hypot(interpolated.x - ped.x, interpolated.z - ped.z);
      const jump = moved > 6;
      ped.speed = jump ? 0 : ped.speed + (moved / Math.max(dt, 1e-3) - ped.speed) * Math.min(1, dt * 10);
      ped.vx = jump ? 0 : (interpolated.x - ped.x) / Math.max(dt, 1e-3);
      ped.vz = jump ? 0 : (interpolated.z - ped.z) / Math.max(dt, 1e-3);
      ped.x = interpolated.x;
      ped.z = interpolated.z;
      ped.yaw = interpolated.yaw;
      ped.mode = ped.sampleMode;
      if (ped.mode === 'fly' || ped.mode === 'rest') ped.y += (ped.aux / 10 - ped.y) * Math.min(1, dt * 14);
      else ped.y += (ctx.world.floorAt(ped.x, ped.z, ped.y + 0.4) - ped.y) * Math.min(1, dt * 12);
      if (ped.mode === 'fly') ped.fallSpin += dt * 7.5;
      else ped.fallSpin = 0;
    }
    followCars(dt, false);
    helis.follow(dt);
  };

  return {
    sendPeds,
    sendCars,
    applyPeds,
    applyCars,
    follow,
    followRides: (dt) => {
      followCars(dt, true);
    },
    lastAt: () => lastSnapshotAt,
    lastFrom: () => snapshotFrom,
  };
}
