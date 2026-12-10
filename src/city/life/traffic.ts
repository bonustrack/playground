import { angleDelta, clamp } from '../core/math';
import type { GameContext, Vehicle, VehicleModel } from '../core/types';
import { CAR_COLORS, type Actor, type LifeCar, type LifeWorld, type Ped } from './model';
import { DIRS, locateLane, segmentFrom, signalAt, type LaneNet, type LaneSegment } from './roads';

const STOP_BACK = 5.8;
const RIGHT_RADIUS = 5.2;
const LEFT_RADIUS = 8.8;
const RIGHT_SPEED = 5;
const LEFT_SPEED = 7;
const PLAN_AHEAD = 70;
const SPAWN_NEAR = 42;
const SPAWN_FAR = 92;
const DESPAWN_RANGE = 140;
const DESPAWN_SOFT = 96;
const FAR_RANGE = 110;
const HALF_LENGTH = 2.25;
const HALF_WIDTH = 0.95;
const TRAFFIC_MODELS: readonly VehicleModel[] = ['sedan', 'sedan', 'coupe', 'suv', 'taxi', 'van', 'sedan', 'suv'];

export interface Obstacle {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
  kind: 'car' | 'ped' | 'actor';
  id: string;
  self: Vehicle | null;
}

export interface Traffic {
  create: (role: LifeCar['role'], model: VehicleModel, color: number, x: number, z: number, yaw: number, id?: number) => LifeCar;
  remove: (car: LifeCar) => void;
  populate: (initial: boolean) => void;
  step: (dt: number, obstacles: readonly Obstacle[]) => void;
  route: (car: LifeCar) => boolean;
  spawnAt: (actor: Actor, near: number, far: number, role: LifeCar['role']) => LifeCar | null;
  onHorn: (listener: (car: LifeCar) => void) => void;
  onHitPed: (listener: (car: LifeCar, ped: Ped) => void) => void;
}

export function createTraffic(ctx: GameContext, world: LifeWorld, lanes: LaneNet, random: () => number): Traffic {
  const hornListeners: ((car: LifeCar) => void)[] = [];
  const hitListeners: ((car: LifeCar, ped: Ped) => void)[] = [];
  const segmentCenters = lanes.segments.map((segment) => ({ x: (segment.sx + segment.ex) / 2, z: (segment.sz + segment.ez) / 2 }));

  const create = (role: LifeCar['role'], model: VehicleModel, color: number, x: number, z: number, yaw: number, id?: number): LifeCar => {
    const carId = id ?? world.nextId++;
    world.nextId = Math.max(world.nextId, carId + (role === 'police' || model === 'police' ? 3 : 1));
    const vehicle = ctx.vehicles.spawn({ model, color: CAR_COLORS[color % CAR_COLORS.length] ?? '#8a9199', x, z, yaw });
    vehicle.driver = role === 'parked' ? null : 'npc';
    vehicle.y = ctx.world.floorAt(x, z, 0.5);
    const car: LifeCar = {
      id: carId,
      role,
      model,
      color,
      vehicle,
      driver: role === 'traffic' || role === 'police',
      passenger: role === 'police',
      siren: false,
      horn: 0,
      brake: false,
      rider: '',
      riderAt: 0,
      path: [],
      lengths: [],
      limits: [],
      stops: [],
      cursor: 0,
      seg: -1,
      node: -1,
      heading: 0,
      cruise: role === 'police' ? 20 : 10.5 + random() * 3.5,
      blockedFor: 0,
      blockedBy: '',
      honkAt: 0,
      panicUntil: 0,
      target: '',
      arrived: false,
      crew: [],
      stuckFor: 0,
      spawnedAt: world.now,
      samples: [],
      speedGoal: 0,
      steerGoal: 0,
      ignore: '',
      ignoreUntil: 0,
      nudgeUntil: 0,
      holdUntil: 0,
    };
    world.cars.set(carId, car);
    world.byVehicle.set(vehicle.id, car);
    return car;
  };

  const remove = (car: LifeCar): void => {
    world.cars.delete(car.id);
    world.byVehicle.delete(car.vehicle.id);
    if (ctx.vehicles.mine()?.id === car.vehicle.id) return;
    ctx.vehicles.despawn(car.vehicle.id);
  };

  const reset = (car: LifeCar): void => {
    car.path.length = 0;
    car.lengths.length = 0;
    car.limits.length = 0;
    car.stops.length = 0;
    car.cursor = 0;
  };

  const push = (car: LifeCar, x: number, z: number, limit: number): void => {
    const count = car.path.length / 2;
    if (count > 0) {
      const px = car.path[(count - 1) * 2] ?? 0;
      const pz = car.path[(count - 1) * 2 + 1] ?? 0;
      const step = Math.hypot(x - px, z - pz);
      if (step < 0.05) {
        car.limits[count - 1] = Math.min(car.limits[count - 1] ?? Infinity, limit);
        return;
      }
      car.lengths.push((car.lengths[count - 1] ?? 0) + step);
    } else car.lengths.push(0);
    car.path.push(x, z);
    car.limits.push(limit);
  };

  const lastPoint = (car: LifeCar): { x: number; z: number; s: number } => {
    const count = car.path.length / 2;
    return { x: car.path[(count - 1) * 2] ?? 0, z: car.path[(count - 1) * 2 + 1] ?? 0, s: car.lengths[count - 1] ?? 0 };
  };

  const chooseTurn = (car: LifeCar, segment: LaneSegment): number => {
    const options: number[] = [];
    for (const turn of [0, 1, 3]) {
      const dir = (segment.dir + turn) % 4;
      if (segmentFrom(lanes, segment.next, dir)) options.push(dir);
    }
    if (options.length === 0) return (segment.dir + 2) % 4;
    const target = car.target ? world.actors.find((actor) => actor.id === car.target) : undefined;
    if (car.role === 'police' && target && car.siren) {
      let best = options[0] ?? segment.dir;
      let bestScore = Infinity;
      for (const dir of options) {
        const next = segmentFrom(lanes, segment.next, dir);
        if (!next) continue;
        const score = Math.hypot(next.ex - target.x, next.ez - target.z) + (dir === segment.dir ? -4 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = dir;
        }
      }
      return best;
    }
    let total = 0;
    const weights = options.map((dir) => {
      const next = segmentFrom(lanes, segment.next, dir);
      let weight = dir === segment.dir ? 0.56 : dir === (segment.dir + 1) % 4 ? 0.24 : 0.2;
      if (next && world.actors.length > 0) {
        let nearest = Infinity;
        for (const actor of world.actors) nearest = Math.min(nearest, Math.hypot(actor.x - next.ex, actor.z - next.ez));
        if (nearest > DESPAWN_RANGE - 30) weight *= 0.2;
      }
      total += weight;
      return weight;
    });
    let roll = random() * total;
    for (const [index, dir] of options.entries()) {
      roll -= weights[index] ?? 0;
      if (roll <= 0) return dir;
    }
    return options[0] ?? segment.dir;
  };

  const extend = (car: LifeCar): boolean => {
    const segment = lanes.segments[car.seg];
    if (!segment) return false;
    const [fx, fz] = DIRS[segment.dir] ?? [0, 0];
    const end = lastPoint(car);
    const endS = end.s + Math.hypot(segment.ex - end.x, segment.ez - end.z);
    const dir2 = chooseTurn(car, segment);
    const next = segmentFrom(lanes, segment.next, dir2);
    if (!next) return false;
    const turn = (dir2 - segment.dir + 4) % 4;
    car.stops.push({ s: endS - STOP_BACK, axis: segment.dir % 2 === 0 ? 'z' : 'x', node: segment.next * 4 + turn });
    if (turn === 0) {
      push(car, segment.ex, segment.ez, Infinity);
    } else {
      const [gx, gz] = DIRS[dir2] ?? [0, 0];
      const qx = fx !== 0 ? next.sx : segment.sx;
      const qz = fz !== 0 ? next.sz : segment.sz;
      const radius = turn === 1 ? RIGHT_RADIUS : LEFT_RADIUS;
      const limit = turn === 1 ? RIGHT_SPEED : LEFT_SPEED;
      const t1x = qx - fx * radius;
      const t1z = qz - fz * radius;
      const t2x = qx + gx * radius;
      const t2z = qz + gz * radius;
      const ox = t1x + gx * radius;
      const oz = t1z + gz * radius;
      push(car, t1x, t1z, limit);
      const a1 = Math.atan2(t1z - oz, t1x - ox);
      const a2 = Math.atan2(t2z - oz, t2x - ox);
      const sweep = angleDelta(a1, a2);
      for (let step = 1; step <= 6; step++) {
        const angle = a1 + (sweep * step) / 6;
        push(car, ox + Math.cos(angle) * radius, oz + Math.sin(angle) * radius, limit);
      }
    }
    car.seg = next.id;
    car.heading = dir2;
    return true;
  };

  const startRoute = (car: LifeCar, segment: LaneSegment, along: number): void => {
    reset(car);
    const [fx, fz] = DIRS[segment.dir] ?? [0, 0];
    push(car, segment.sx + fx * along, segment.sz + fz * along, Infinity);
    car.seg = segment.id;
    car.heading = segment.dir;
    while ((car.lengths[car.lengths.length - 1] ?? 0) < PLAN_AHEAD) if (!extend(car)) break;
  };

  const route = (car: LifeCar): boolean => {
    const located = locateLane(lanes, car.vehicle.x, car.vehicle.z, car.vehicle.yaw);
    if (!located) return false;
    startRoute(car, located.segment, located.along);
    return true;
  };

  const trim = (car: LifeCar): void => {
    if (car.cursor < 10) return;
    const drop = car.cursor - 1;
    const removed = car.lengths[drop] ?? 0;
    car.path.splice(0, drop * 2);
    car.limits.splice(0, drop);
    car.lengths.splice(0, drop);
    for (let index = 0; index < car.lengths.length; index++) car.lengths[index] = (car.lengths[index] ?? 0) - removed;
    for (const stop of car.stops) stop.s -= removed;
    while (car.stops.length > 0 && (car.stops[0]?.s ?? 0) < -20) car.stops.shift();
    car.cursor = 1;
  };

  const progress = (car: LifeCar): number => {
    const { x, z } = car.vehicle;
    const count = car.path.length / 2;
    let bestS = car.lengths[car.cursor] ?? 0;
    let bestDistance = Infinity;
    let bestIndex = car.cursor;
    for (let index = car.cursor; index < Math.min(count - 1, car.cursor + 4); index++) {
      const ax = car.path[index * 2] ?? 0;
      const az = car.path[index * 2 + 1] ?? 0;
      const bx = car.path[index * 2 + 2] ?? 0;
      const bz = car.path[index * 2 + 3] ?? 0;
      const dx = bx - ax;
      const dz = bz - az;
      const length = dx * dx + dz * dz;
      const t = length > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / length, 0, 1) : 0;
      const distance = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (distance < bestDistance - 0.01) {
        bestDistance = distance;
        bestIndex = index;
        bestS = (car.lengths[index] ?? 0) + Math.sqrt(length) * t;
      }
    }
    car.cursor = bestIndex;
    return bestS;
  };

  const pointAt = (car: LifeCar, s: number, out: { x: number; z: number }): void => {
    const count = car.path.length / 2;
    let index = car.cursor;
    while (index < count - 2 && (car.lengths[index + 1] ?? 0) < s) index++;
    const s0 = car.lengths[index] ?? 0;
    const s1 = car.lengths[index + 1] ?? s0;
    const t = s1 > s0 ? clamp((s - s0) / (s1 - s0), 0, 1.5) : 0;
    const ax = car.path[index * 2] ?? 0;
    const az = car.path[index * 2 + 1] ?? 0;
    const bx = car.path[index * 2 + 2] ?? ax;
    const bz = car.path[index * 2 + 3] ?? az;
    out.x = ax + (bx - ax) * t;
    out.z = az + (bz - az) * t;
  };

  const along = { x: 0, z: 0 };

  const found: { gap: number; speed: number; kind: Obstacle['kind'] | null; id: string } = { gap: Infinity, speed: 0, kind: null, id: '' };

  const obstacleAhead = (
    car: LifeCar,
    s: number,
    reach: number,
    obstacles: readonly Obstacle[],
  ): { gap: number; speed: number; kind: Obstacle['kind'] | null; id: string } => {
    const vehicle = car.vehicle;
    const count = car.path.length / 2;
    let best = Infinity;
    let bestSpeed = 0;
    let bestKind: Obstacle['kind'] | null = null;
    let bestId = '';
    const ignoring = car.ignoreUntil > world.now ? car.ignore : '';
    for (const obstacle of obstacles) {
      if (obstacle.self === vehicle) continue;
      if (Math.abs(obstacle.x - vehicle.x) > reach + 6 || Math.abs(obstacle.z - vehicle.z) > reach + 6) continue;
      if (ignoring && obstacle.id === ignoring) continue;
      const width = HALF_WIDTH + obstacle.r + (obstacle.kind === 'car' ? 0.15 : 0.45);
      const fx = -Math.sin(vehicle.yaw);
      const fz = -Math.cos(vehicle.yaw);
      const local = (obstacle.x - vehicle.x) * fx + (obstacle.z - vehicle.z) * fz;
      if (local < 0.5) continue;
      for (let index = Math.max(0, car.cursor - 1); index < count - 1; index++) {
        const s0 = car.lengths[index] ?? 0;
        if (s0 > s + reach) break;
        const ax = car.path[index * 2] ?? 0;
        const az = car.path[index * 2 + 1] ?? 0;
        const bx = car.path[index * 2 + 2] ?? 0;
        const bz = car.path[index * 2 + 3] ?? 0;
        const dx = bx - ax;
        const dz = bz - az;
        const length = Math.hypot(dx, dz);
        if (length < 1e-3) continue;
        const t = clamp(((obstacle.x - ax) * dx + (obstacle.z - az) * dz) / (length * length), 0, 1);
        const lateral = Math.hypot(ax + dx * t - obstacle.x, az + dz * t - obstacle.z);
        if (lateral > width) continue;
        const at = s0 + length * t;
        if (at < s - 1) continue;
        const gap = at - s - HALF_LENGTH - (obstacle.kind === 'car' ? HALF_LENGTH : obstacle.r);
        if (gap < best) {
          best = gap;
          bestSpeed = (obstacle.vx * dx + obstacle.vz * dz) / length;
          bestKind = obstacle.kind;
          bestId = obstacle.id;
        }
        break;
      }
    }
    found.gap = best;
    found.speed = bestSpeed;
    found.kind = bestKind;
    found.id = bestId;
    return found;
  };

  const oncoming = (car: LifeCar, node: number): boolean => {
    const segment = lanes.segments[car.seg];
    if (!segment) return false;
    const intersection = Math.floor(node / 4);
    for (const other of world.cars.values()) {
      if (other === car || other.role === 'parked') continue;
      const otherSegment = lanes.segments[other.seg];
      if (!otherSegment) continue;
      const point = lanes.intersection(Math.floor(intersection / 7), intersection % 7);
      const away = Math.hypot(other.vehicle.x - point.x, other.vehicle.z - point.z);
      if (away > 34 || away < 7 || Math.abs(other.vehicle.speed) < 1) continue;
      const fx = -Math.sin(other.vehicle.yaw);
      const fz = -Math.cos(other.vehicle.yaw);
      const toward = (point.x - other.vehicle.x) * fx + (point.z - other.vehicle.z) * fz;
      const mine = -Math.sin(car.vehicle.yaw) * fx + -Math.cos(car.vehicle.yaw) * fz;
      if (toward > 0 && mine < -0.7) return true;
    }
    return false;
  };

  const steerTo = (vehicle: Vehicle, x: number, z: number, speed: number): number => {
    const desired = Math.atan2(-(x - vehicle.x), -(z - vehicle.z));
    const alpha = angleDelta(vehicle.yaw, desired);
    const distance = Math.max(2, Math.hypot(x - vehicle.x, z - vehicle.z));
    const v = Math.max(1, Math.abs(speed));
    const turnRate = 2.1 * Math.min(1, v / 7) * (1 - Math.min(0.4, v / 75));
    const needed = (2 * v * Math.sin(alpha)) / distance;
    return clamp(-needed / Math.max(0.2, turnRate), -1, 1) * (speed < 0 ? -1 : 1);
  };

  const control = (car: LifeCar, goal: number, steer: number, dt: number): void => {
    const vehicle = car.vehicle;
    const v = vehicle.speed;
    let throttle = 0;
    let brake = false;
    if (goal < 0.15 && Math.abs(v) < 0.8) {
      brake = true;
      throttle = 0;
    } else if (goal > v + 0.3) throttle = clamp((goal - v) * 0.35, 0.12, 1);
    else if (goal < v - 0.25) throttle = -clamp((v - goal) * 0.2, 0.05, 1);
    car.brake = throttle < -0.05 || brake;
    car.speedGoal = goal;
    car.steerGoal = steer;
    ctx.vehicles.drive(vehicle, { throttle, steer, brake }, dt);
  };

  const hitPeds = (car: LifeCar): void => {
    const vehicle = car.vehicle;
    if (Math.abs(vehicle.speed) < 3.2) return;
    const cos = Math.cos(vehicle.yaw);
    const sin = Math.sin(vehicle.yaw);
    for (const ped of world.peds.values()) {
      if (!ped.alive || Math.abs(ped.x - vehicle.x) > 3 || Math.abs(ped.z - vehicle.z) > 3) continue;
      const dx = ped.x - vehicle.x;
      const dz = ped.z - vehicle.z;
      const a = dx * cos - dz * sin;
      const b = dx * sin + dz * cos;
      if (Math.abs(a) > HALF_WIDTH + 0.35 || Math.abs(b) > HALF_LENGTH + 0.3) continue;
      for (const listener of hitListeners) listener(car, ped);
    }
  };

  const ahead2 = { x: 0, z: 0 };

  const slide = (car: LifeCar, s: number, goal: number, dt: number): void => {
    const vehicle = car.vehicle;
    const v = vehicle.speed;
    const change = goal > v ? Math.min(goal - v, 4 * dt) : -Math.min(v - goal, 9 * dt);
    vehicle.speed = Math.max(0, v + change);
    car.brake = change < -0.05;
    car.speedGoal = goal;
    const next = s + vehicle.speed * dt;
    pointAt(car, next, along);
    pointAt(car, next + 2, ahead2);
    vehicle.x = along.x;
    vehicle.z = along.z;
    if (Math.hypot(ahead2.x - along.x, ahead2.z - along.z) > 0.2) {
      const yaw = Math.atan2(-(ahead2.x - along.x), -(ahead2.z - along.z));
      const turn = angleDelta(vehicle.yaw, yaw);
      vehicle.yaw += turn;
      vehicle.steer += (clamp((-turn / Math.max(dt, 1e-3)) * 0.4, -1, 1) - vehicle.steer) * Math.min(1, dt * 6);
    }
    vehicle.y = ctx.world.floorAt(vehicle.x, vehicle.z, vehicle.y + 0.3);
    const wheels = vehicle as Vehicle & { spin?: number };
    if (typeof wheels.spin === 'number') wheels.spin += (vehicle.speed / 0.36) * dt;
  };

  const drive = (car: LifeCar, dt: number, obstacles: readonly Obstacle[], seconds: number, far: boolean): void => {
    const vehicle = car.vehicle;
    if ((car.lengths[car.lengths.length - 1] ?? 0) - (car.lengths[car.cursor] ?? 0) < PLAN_AHEAD) {
      if (!extend(car) && car.path.length === 0) route(car);
    }
    const s = progress(car);
    trim(car);
    const v = Math.max(0, vehicle.speed);
    const panic = car.panicUntil > world.now;
    const urgent = car.role === 'police' && car.siren;
    let goal = panic ? 19 : urgent ? car.cruise : car.cruise;
    const count = car.path.length / 2;
    for (let index = car.cursor; index < count; index++) {
      const at = (car.lengths[index] ?? 0) - s;
      if (at > 45) break;
      const limit = car.limits[index] ?? Infinity;
      if (limit === Infinity || at < -1) continue;
      goal = Math.min(goal, Math.sqrt(limit * limit + 2 * 3.2 * Math.max(0, at)) * (urgent ? 1.35 : 1));
    }
    for (const stop of car.stops) {
      const distance = stop.s - s;
      if (distance < -3.2 || (distance < -0.4 && v > 1.5)) continue;
      if (distance > 60) break;
      const signal = signalAt(stop.axis, seconds);
      const turn = stop.node % 4;
      let halt = signal.color === 'red' || (signal.color === 'yellow' && distance > (v * v) / 9 + 1);
      if (!halt && turn === 3 && distance < 14 && oncoming(car, stop.node)) halt = true;
      if (urgent || panic) halt = false;
      if (halt) goal = Math.min(goal, Math.sqrt(2 * 3.4 * Math.max(0, distance - 0.3)));
      if (urgent && signal.color === 'red' && distance < 16) goal = Math.min(goal, 9);
      break;
    }
    const reach = 10 + v * 2.4;
    const ahead = obstacleAhead(car, s, reach, obstacles);
    if (ahead.kind) {
      const margin = ahead.kind === 'car' ? 1.6 : 2.2;
      const room = ahead.gap - margin;
      const follow = room <= 0 ? 0 : Math.sqrt(2 * 4.5 * room) + Math.max(0, ahead.speed) * 0.85;
      if (follow < goal) {
        goal = follow;
        if (goal < 1) {
          car.blockedFor += dt;
          car.blockedBy = `${ahead.kind}:${ahead.id}`;
        }
      }
    }
    if (!ahead.kind || goal > 1) {
      car.blockedFor = Math.max(0, car.blockedFor - dt * 2);
      if (car.blockedFor === 0) car.blockedBy = '';
    }
    if (car.blockedFor > 1.8 && ahead.kind === 'actor' && world.now - car.honkAt > 2600 + random() * 2500) {
      car.honkAt = world.now;
      car.horn = world.now;
      for (const listener of hornListeners) listener(car);
    }
    if (ahead.kind === 'car' && car.blockedFor > 2.5 && car.ignoreUntil < world.now) {
      const other = world.byVehicle.get(ahead.id);
      const parked = !other || other.role === 'parked' || other.role === 'ride';
      const mutual = other && other.blockedBy === `car:${vehicle.id}` && other.blockedFor > 2;
      if (parked && car.blockedFor > 3) {
        car.ignore = ahead.id;
        car.ignoreUntil = world.now + 4500;
        car.nudgeUntil = world.now + 4500;
      } else if (mutual && car.id < (other?.id ?? 0)) {
        car.ignore = ahead.id;
        car.ignoreUntil = world.now + 2500;
      }
      if (world.now - car.honkAt > 4500 && car.blockedFor > 3) {
        car.honkAt = world.now;
        car.horn = world.now;
        for (const listener of hornListeners) listener(car);
      }
    }
    pointAt(car, s + clamp(3.5 + v * 0.55, 4.5, 15), along);
    if (car.nudgeUntil > world.now) {
      const fx = -Math.sin(vehicle.yaw);
      const fz = -Math.cos(vehicle.yaw);
      along.x += fz * 3.4;
      along.z += -fx * 3.4;
      goal = Math.min(goal, 5);
    }
    car.stuckFor = Math.abs(vehicle.speed) < 0.3 ? car.stuckFor + dt : 0;
    if (far) {
      slide(car, s, goal, dt);
      return;
    }
    const steer = steerTo(vehicle, along.x, along.z, Math.max(v, 2));
    control(car, goal, steer, dt);
    hitPeds(car);
  };

  const pursue = (car: LifeCar, target: Actor, dt: number): void => {
    const vehicle = car.vehicle;
    const lead = clamp(Math.hypot(target.x - vehicle.x, target.z - vehicle.z) / 25, 0, 1);
    const tx = target.x + target.vx * lead;
    const tz = target.z + target.vz * lead;
    const steer = steerTo(vehicle, tx, tz, Math.max(4, vehicle.speed));
    const speed = Math.hypot(target.vx, target.vz);
    const distance = Math.hypot(tx - vehicle.x, tz - vehicle.z);
    const goal = distance < 9 ? Math.max(3, speed * 0.9) : Math.min(27, speed + 8);
    control(car, goal, steer, dt);
    hitPeds(car);
  };

  const visible = (x: number, z: number, range = 95): boolean => {
    for (const actor of world.actors) {
      const dx = x - actor.x;
      const dz = z - actor.z;
      const distance = Math.hypot(dx, dz);
      if (distance > range) continue;
      if (actor.me) {
        const look = ctx.camera.look;
        if ((dx * look.x + dz * look.z) / ((distance || 1) * (Math.hypot(look.x, look.z) || 1)) > 0.35) return true;
        continue;
      }
      if ((dx * -Math.sin(actor.yaw) + dz * -Math.cos(actor.yaw)) / (distance || 1) > 0.25) return true;
    }
    return false;
  };

  const clearAt = (x: number, z: number, room: number): boolean => {
    for (const vehicle of ctx.vehicles.list()) if (Math.abs(vehicle.x - x) < room && Math.abs(vehicle.z - z) < room) return false;
    for (const actor of world.actors) if (Math.hypot(actor.x - x, actor.z - z) < 9) return false;
    return true;
  };

  const spawnAt = (actor: Actor, near: number, far: number, role: LifeCar['role']): LifeCar | null => {
    for (let attempt = 0; attempt < 16; attempt++) {
      const index = Math.floor(random() * lanes.segments.length);
      const segment = lanes.segments[index];
      const center = segmentCenters[index];
      if (!segment || !center) continue;
      const away = Math.hypot(center.x - actor.x, center.z - actor.z);
      if (away < near || away > far) continue;
      const length = Math.hypot(segment.ex - segment.sx, segment.ez - segment.sz);
      const distance = 6 + random() * (length - 16);
      const [fx, fz] = DIRS[segment.dir] ?? [0, 0];
      const x = segment.sx + fx * distance;
      const z = segment.sz + fz * distance;
      if (!clearAt(x, z, 13)) continue;
      if (near > 20 && visible(x, z)) continue;
      const yaw = Math.atan2(-fx, -fz);
      const model = role === 'police' ? 'police' : (TRAFFIC_MODELS[Math.floor(random() * TRAFFIC_MODELS.length)] ?? 'sedan');
      const car = create(role, model, Math.floor(random() * CAR_COLORS.length), x, z, yaw);
      startRoute(car, segment, distance);
      if (near < 20) car.vehicle.speed = car.cruise * 0.6;
      return car;
    }
    return null;
  };

  const populate = (initial: boolean): void => {
    if (world.actors.length === 0) return;
    for (const car of [...world.cars.values()]) {
      if (car.role === 'ride') continue;
      let nearest = Infinity;
      for (const actor of world.actors) nearest = Math.min(nearest, Math.hypot(actor.x - car.vehicle.x, actor.z - car.vehicle.z));
      const stuck = car.stuckFor > 30 && nearest > 50;
      const unseen = nearest > DESPAWN_SOFT && car.role === 'traffic' && !visible(car.vehicle.x, car.vehicle.z, DESPAWN_RANGE);
      if (nearest > DESPAWN_RANGE || unseen || stuck || (car.role === 'parked' && nearest > 120 && world.now - car.riderAt > 60000))
        remove(car);
    }
    let traffic = 0;
    for (const car of world.cars.values()) if (car.role === 'traffic') traffic += 1;
    let budget = initial ? world.carTarget * 3 : 1;
    while (traffic < world.carTarget && budget > 0) {
      budget -= 1;
      const actor = world.actors[Math.floor(random() * world.actors.length)];
      if (!actor) break;
      if (spawnAt(actor, initial ? 14 : SPAWN_NEAR, SPAWN_FAR, 'traffic')) traffic += 1;
    }
  };

  const step = (dt: number, obstacles: readonly Obstacle[]): void => {
    const seconds = Date.now() / 1000;
    for (const car of world.cars.values()) {
      if (car.role === 'ride' || car.role === 'parked') continue;
      if ((car.role === 'police' && car.arrived) || car.holdUntil > world.now) {
        control(car, 0, 0, dt);
        continue;
      }
      const target = car.target ? world.actors.find((actor) => actor.id === car.target) : undefined;
      if (car.role === 'police' && target && target.car && car.siren) {
        const distance = Math.hypot(target.x - car.vehicle.x, target.z - car.vehicle.z);
        if (distance < 42 && !target.hidden) {
          pursue(car, target, dt);
          car.path.length = 0;
          continue;
        }
      }
      if (car.path.length === 0 && !route(car)) {
        control(car, 0, 0, dt);
        continue;
      }
      let nearest = Infinity;
      for (const actor of world.actors) nearest = Math.min(nearest, Math.abs(actor.x - car.vehicle.x) + Math.abs(actor.z - car.vehicle.z));
      const far = nearest > FAR_RANGE && Math.abs(car.vehicle.speed) < 16 && !car.siren;
      drive(car, dt, obstacles, seconds, far);
    }
  };

  return {
    create,
    remove,
    populate,
    step,
    route,
    spawnAt,
    onHorn: (listener) => {
      hornListeners.push(listener);
    },
    onHitPed: (listener) => {
      hitListeners.push(listener);
    },
  };
}
