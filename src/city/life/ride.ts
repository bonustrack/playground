import type { CrimeKind, GameContext, Vec3 } from '../core/types';
import type { LifeCar, LifeWorld } from './model';
import type { People } from './people';
import { RIDE_DELAY_MS } from './replica';
import { pushSample, type JackEvent, type RideEvent } from './sync';

const JACK_DISTANCE = 2.6;
const RIDE_EVERY_MS = 100;

export interface Rides {
  jackable: () => { car: LifeCar; distance: number } | null;
  jack: (car: LifeCar) => void;
  sync: (now: number) => void;
  onRide: (event: RideEvent, from: string) => void;
  onJack: (event: JackEvent, from: string) => void;
}

export function createRides(ctx: GameContext, world: LifeWorld, people: People, crime: (kind: CrimeKind, at: Vec3) => void): Rides {
  let riding: LifeCar | null = null;
  let rideClock = 0;
  const me = (): string => ctx.me().id;

  const jackDriver = (car: LifeCar, by: string): void => {
    const vehicle = car.vehicle;
    const cos = Math.cos(vehicle.yaw);
    const sin = Math.sin(vehicle.yaw);
    const x = vehicle.x - 1.7 * cos + 0.2 * sin;
    const z = vehicle.z + 1.7 * sin + 0.2 * cos;
    const placed = ctx.world.collide(x, z, 0.4, { vehicles: false });
    if (!world.peds.has(car.id)) {
      const ped = people.spawn(false, placed.x, placed.z, vehicle.yaw + Math.PI / 2, car.id);
      ped.job = 'flee';
      ped.mode = 'hurt';
      ped.flinch = 1;
      ped.fromX = vehicle.x;
      ped.fromZ = vehicle.z;
      ped.until = world.now + 9000;
      ped.vx = -cos * 3;
      ped.vz = sin * 3;
    }
    car.role = 'ride';
    car.rider = by;
    car.riderAt = world.now;
    car.driver = false;
    car.passenger = false;
    car.siren = false;
    vehicle.siren = false;
    car.path.length = 0;
  };

  const jack = (car: LifeCar): void => {
    const vehicle = car.vehicle;
    const at = { x: vehicle.x, y: 0, z: vehicle.z };
    if (world.authority) jackDriver(car, me());
    else {
      car.role = 'ride';
      car.rider = me();
      car.riderAt = world.now;
      car.driver = false;
      car.passenger = false;
      ctx.net.emit('life.j', { c: car.id });
    }
    vehicle.driver = null;
    if (!ctx.vehicles.enter(vehicle.id)) return;
    ctx.audio.play('door', { position: { x: vehicle.x, y: 0.8, z: vehicle.z } });
    crime('carjack', at);
  };

  const jackable = (): { car: LifeCar; distance: number } | null => {
    const state = ctx.player.state;
    if (state.car >= 0 || state.downAt) return null;
    let best: LifeCar | null = null;
    let bestDistance = JACK_DISTANCE;
    for (const car of world.cars.values()) {
      if (car.role !== 'traffic' || !car.driver) continue;
      const vehicle = car.vehicle;
      if (Math.abs(vehicle.speed) > 4.5) continue;
      const dx = state.x - vehicle.x;
      const dz = state.z - vehicle.z;
      if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
      const cos = Math.cos(vehicle.yaw);
      const sin = Math.sin(vehicle.yaw);
      const a = dx * cos - dz * sin;
      const b = dx * sin + dz * cos;
      const distance = Math.hypot(Math.max(0, Math.abs(a) - ctx.vehicles.halfWidth), Math.max(0, Math.abs(b) - ctx.vehicles.halfLength));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = car;
      }
    }
    return best ? { car: best, distance: bestDistance } : null;
  };

  const syncRide = (now: number): void => {
    const vehicle = ctx.vehicles.mine();
    const car = vehicle ? world.byVehicle.get(vehicle.id) : undefined;
    if (riding && riding !== car) {
      const left = riding;
      riding = null;
      if (world.cars.get(left.id) === left) {
        left.role = 'parked';
        left.rider = '';
        left.riderAt = now;
        left.vehicle.driver = null;
        const event: RideEvent = {
          c: left.id,
          x: Math.round(left.vehicle.x * 100),
          z: Math.round(left.vehicle.z * 100),
          w: Math.round(left.vehicle.yaw * 1000),
          s: 0,
          e: 1,
        };
        ctx.net.emit('life.r', event);
      }
      delete ctx.player.extras.ride;
    }
    if (!car || !vehicle) return;
    if (riding !== car) {
      riding = car;
      if (car.model === 'police' && car.role !== 'ride') crime('cop', { x: vehicle.x, y: 0, z: vehicle.z });
      car.role = 'ride';
      car.driver = false;
      car.passenger = false;
      car.siren = false;
      vehicle.siren = false;
    }
    car.rider = me();
    car.riderAt = now;
    ctx.player.extras.ride = car.id;
    rideClock -= ctx.clock.dt * 1000;
    if (rideClock > 0) return;
    rideClock = RIDE_EVERY_MS;
    const event: RideEvent = {
      c: car.id,
      x: Math.round(vehicle.x * 100),
      z: Math.round(vehicle.z * 100),
      w: Math.round(Math.atan2(Math.sin(vehicle.yaw), Math.cos(vehicle.yaw)) * 1000),
      s: Math.round(vehicle.speed * 100),
    };
    ctx.net.emit('life.r', event);
  };

  const onRide = (event: RideEvent, from: string): void => {
    const car = world.cars.get(event.c);
    if (!car) return;
    const now = world.now;
    if (ctx.vehicles.mine() === car.vehicle) {
      if (from < me() && !event.e) ctx.vehicles.exit();
      else return;
    }
    const x = event.x / 100;
    const z = event.z / 100;
    const yaw = event.w / 1000;
    car.rider = event.e ? '' : from;
    car.role = event.e ? 'parked' : 'ride';
    car.riderAt = now;
    car.driver = false;
    car.passenger = false;
    car.siren = false;
    car.vehicle.siren = false;
    car.vehicle.driver = event.e ? null : from;
    car.speedGoal = event.e ? 0 : event.s / 100;
    if (event.e) {
      car.samples.length = 0;
      pushSample(car.samples, { t: now - RIDE_DELAY_MS, x, z, yaw });
      car.vehicle.speed = 0;
      return;
    }
    pushSample(car.samples, { t: now, x, z, yaw });
  };

  return {
    jackable,
    jack,
    sync: syncRide,
    onRide,
    onJack: (event, from) => {
      const car = world.cars.get(event.c);
      if (!car) return;
      if (world.authority) jackDriver(car, from);
      else {
        car.role = 'ride';
        car.rider = from;
        car.riderAt = world.now;
        car.driver = false;
      }
      car.vehicle.driver = from;
    },
  };
}
