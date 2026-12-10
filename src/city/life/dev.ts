import type { CrimeKind, GameContext } from '../core/types';
import type { Crowd } from './crowd';
import type { LifeCar, LifeWorld, Ped } from './model';
import type { People } from './people';
import type { Traffic } from './traffic';
import type { Wanted } from './wanted';

interface LifeDev {
  world: LifeWorld;
  people: People;
  traffic: Traffic;
  wanted: Wanted;
  crowd: Crowd;
  authorityId: () => string;
  jackable: () => LifeCar | null;
  jack: (car: LifeCar) => void;
  stats: () => Record<string, number>;
  cost: () => Record<string, unknown>;
}

export function exposeLife(ctx: GameContext, dev: LifeDev): void {
  const { world, people, traffic, wanted, crowd } = dev;
  ctx.expose('life', {
    npcs: () =>
      [...world.peds.values()].map((ped) => ({
        id: ped.id,
        x: ped.x,
        z: ped.z,
        mode: ped.mode,
        job: ped.job,
        police: ped.police,
        alive: ped.alive,
        target: ped.target,
        hp: ped.hp,
      })),
    traffic: () =>
      [...world.cars.values()].map((car) => ({
        id: car.id,
        vehicle: car.vehicle.id,
        role: car.role,
        model: car.model,
        x: car.vehicle.x,
        z: car.vehicle.z,
        yaw: car.vehicle.yaw,
        speed: car.vehicle.speed,
        siren: car.siren,
        driver: car.driver,
        rider: car.rider,
        target: car.target,
      })),
    wanted: () => wanted.level,
    wantedView: () => wanted.store.get(),
    setWanted: (value: number) => {
      wanted.set(value);
    },
    crime: (kind: CrimeKind) => {
      const state = ctx.player.state;
      wanted.crime(kind, { x: state.x, y: state.y, z: state.z });
    },
    authority: () => world.authority,
    authorityId: dev.authorityId,
    stats: dev.stats,
    cost: dev.cost,
    rendered: () => crowd.count(),
    counts: () => ({
      peds: [...world.peds.values()].filter((ped) => !ped.police).length,
      police: [...world.peds.values()].filter((ped) => ped.police).length,
      cars: [...world.cars.values()].filter((car) => car.role === 'traffic').length,
      policeCars: [...world.cars.values()].filter((car) => car.role === 'police').length,
      targets: { peds: world.pedTarget, cars: world.carTarget, police: world.policeCap },
    }),
    spawnCop: (x: number, z: number, yaw = 0, mode: Ped['mode'] = 'aim') => {
      if (!world.authority) return null;
      const ped = people.spawn(true, x, z, yaw);
      Object.assign(ped, { job: 'rest', mode, aux: 0 });
      return ped.id;
    },
    spawnPed: (x: number, z: number, yaw = 0) => {
      if (!world.authority) return null;
      const ped = people.spawn(false, x, z, yaw);
      ped.job = 'stroll';
      people.relocate(ped);
      return ped.id;
    },
    spawnCar: (x: number, z: number, yaw: number) => {
      if (!world.authority) return null;
      const car = traffic.create('traffic', 'sedan', 3, x, z, yaw);
      traffic.route(car);
      return car.id;
    },
    jackable: () => dev.jackable()?.id ?? null,
    jack: () => {
      const car = dev.jackable();
      if (!car) return null;
      dev.jack(car);
      return car.id;
    },
    holdCar: (id: number, seconds: number) => {
      const car = world.cars.get(id);
      if (!car || !world.authority) return false;
      car.holdUntil = world.now + seconds * 1000;
      return true;
    },
    lookAt: (id: number) => world.peds.get(id)?.look ?? null,
    hold: (id: number, mode: Ped['mode'], x: number, z: number, yaw: number) => {
      const ped = world.peds.get(id);
      if (!ped || !world.authority) return false;
      Object.assign(ped, { x, z, yaw, mode, job: 'rest', vx: 0, vz: 0, speed: 0 });
      ped.y = ctx.world.floorAt(x, z, 1);
      return true;
    },
  });
}
