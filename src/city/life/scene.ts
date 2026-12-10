import type { GameContext } from '../core/types';
import { seatOf } from '../vehicles/models';
import type { Crowd, CrowdPose } from './crowd';
import { lookFor, type Look } from './looks';
import { FEET_TO_ROOT, type LifeCar, type LifeWorld, type Ped } from './model';

export interface LifeScene {
  render: (dt: number) => void;
  placeRiders: () => void;
  prune: () => void;
}

export function createLifeScene(ctx: GameContext, world: LifeWorld, crowd: Crowd): LifeScene {
  const crewLooks = new Map<number, [Look, Look]>();
  const pose: CrowdPose = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    look: lookFor(0, 0, false, []),
    mode: 'walk',
    speed: 0,
    phase: 0,
    time: 0,
    fall: 0,
    fallSpin: 0,
    flinch: 0,
    aim: 0,
    seat: 0,
    gun: false,
    scale: 1,
  };

  const looksFor = (car: LifeCar): [Look, Look] => {
    let found = crewLooks.get(car.id);
    if (!found) {
      const isPolice = car.model === 'police';
      found = [
        lookFor(world.seed, isPolice ? car.id + 1 : car.id, isPolice, world.tops),
        lookFor(world.seed, car.id + 2, isPolice, world.tops),
      ];
      crewLooks.set(car.id, found);
    }
    return found;
  };

  const animate = (ped: Ped, dt: number): void => {
    ped.time += dt;
    const stride = ped.mode === 'run' ? 1.15 : 1;
    if (ped.speed > 0.3) ped.phase += dt * (3.4 + ped.speed * 1.35) * stride;
    const down = ped.mode === 'down' || ped.mode === 'fly' || ped.mode === 'rest' || !ped.alive;
    ped.fall += ((down ? 1 : 0) - ped.fall) * Math.min(1, dt * (down ? 5 : 3));
    if (!world.authority) ped.flinch = Math.max(0, ped.flinch - dt * 3);
  };

  const seated = (car: LifeCar): void => {
    const vehicle = car.vehicle;
    const [driverLook, passengerLook] = looksFor(car);
    const seat = seatOf(vehicle);
    const cos = Math.cos(vehicle.yaw);
    const sin = Math.sin(vehicle.yaw);
    pose.yaw = vehicle.yaw;
    pose.mode = 'idle';
    pose.speed = 0;
    pose.fall = 0;
    pose.fallSpin = 0;
    pose.flinch = 0;
    pose.aim = 0;
    pose.gun = false;
    pose.scale = 1;
    pose.time = world.now / 1000 + car.id;
    pose.phase = 0;
    if (car.driver) {
      pose.x = seat.x;
      pose.y = seat.y;
      pose.z = seat.z;
      pose.look = driverLook;
      pose.seat = 1;
      crowd.add(pose);
    }
    if (car.passenger) {
      pose.x = seat.x + 0.84 * cos;
      pose.y = seat.y;
      pose.z = seat.z - 0.84 * sin;
      pose.look = passengerLook;
      pose.seat = 2;
      crowd.add(pose);
    }
  };

  return {
    render: (dt) => {
      crowd.begin();
      for (const ped of world.peds.values()) {
        animate(ped, dt);
        pose.x = ped.x;
        pose.y = ped.y;
        pose.z = ped.z;
        pose.yaw = ped.yaw;
        pose.look = ped.look;
        pose.mode = ped.mode;
        pose.speed = ped.speed;
        pose.phase = ped.phase;
        pose.time = ped.time;
        pose.fall = ped.fall;
        pose.fallSpin = ped.mode === 'fly' ? ped.fallSpin : 0;
        pose.flinch = ped.flinch;
        pose.aim = ped.mode === 'aim' ? ped.aux / 100 : ped.mode === 'run' && !ped.police ? -1 : 0;
        pose.seat = 0;
        pose.gun = ped.police && ped.alive && (ped.mode === 'aim' || ped.job === 'chase');
        pose.scale = 1;
        crowd.add(pose);
      }
      for (const car of world.cars.values()) if (car.driver || car.passenger) seated(car);
      crowd.end();
    },
    placeRiders: () => {
      for (const avatar of ctx.players.avatars()) {
        if (avatar.isMe) continue;
        const remote = ctx.players.get(avatar.id);
        const ride = remote?.state.ride;
        if (!remote || ride === undefined || remote.state.anim !== 'drive') continue;
        const car = world.cars.get(ride);
        if (!car) continue;
        const seat = seatOf(car.vehicle);
        avatar.rig.root.position.set(seat.x, seat.y + FEET_TO_ROOT * 0.78, seat.z);
        avatar.rig.root.rotation.set(0, car.vehicle.yaw, 0, 'YXZ');
      }
    },
    prune: () => {
      for (const id of crewLooks.keys()) if (!world.cars.has(id)) crewLooks.delete(id);
    },
  };
}
