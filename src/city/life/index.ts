import { Vector3 } from 'three';
import { hashText } from '../core/math';
import type { CityHitBy } from '../packets';
import type {
  CrimeKind,
  DamageSource,
  GameContext,
  HitSphere,
  LifeService,
  MapMarker,
  NpcView,
  System,
  SystemFactory,
  Vec3,
} from '../core/types';
import type { QualityLevel } from '../core/settings';
import { createCrowd, type Crowd } from './crowd';
import { exposeLife } from './dev';
import { createHelis, type Heli, type Helis } from './heli';
import { outfitAtlas } from './looks';
import { CAR_MODELS, FEET_TO_ROOT, pedIdOf, pedTargetId, type Actor, type LifeWorld, type Ped } from './model';
import { createPeople, type People } from './people';
import { createPolice, type Police, type PoliceShot } from './police';
import { buildLanes, buildWalkGraph } from './roads';
import { createReplica, type Replica } from './replica';
import { createRides, type Rides } from './ride';
import { createLifeScene, type LifeScene } from './scene';
import { isCarSnapshot, isFireEvent, isJackEvent, isKnockEvent, isPedSnapshot, isRideEvent, type FireEvent } from './sync';
import { createTraffic, type Obstacle, type Traffic } from './traffic';
import { createWanted, type Wanted } from './wanted';

const COUNTS: Record<QualityLevel, { peds: number; cars: number; police: number; shadows: boolean }> = {
  low: { peds: 18, cars: 7, police: 2, shadows: false },
  medium: { peds: 36, cars: 11, police: 3, shadows: true },
  high: { peds: 60, cars: 15, police: 5, shadows: true },
  ultra: { peds: 76, cars: 19, police: 6, shadows: true },
};
const PED_SNAPSHOT_MS = 150;
const CAR_SNAPSHOT_MS = 100;
const POPULATE_MS = 300;
const DISPATCH_MS = 600;
const MARKERS_MS = 250;
const START_WAIT_MS = 1200;
const STREAM_PACKETS = 8;
const STREAM_STALE_MS = 2000;

export function createLifeSystem(): System {
  let ctx: GameContext;
  let crowd: Crowd | null = null;
  let people: People;
  let traffic: Traffic;
  let police: Police;
  let wanted: Wanted;
  let helis: Helis;
  let replica: Replica;
  let scene: LifeScene;
  let rides: Rides;
  const random = Math.random;
  const world: LifeWorld = {
    seed: 0,
    peds: new Map(),
    cars: new Map(),
    byVehicle: new Map(),
    actors: [],
    nextId: 1,
    authority: false,
    tops: [],
    pedTarget: 24,
    carTarget: 9,
    policeCap: 3,
    frame: 0,
    now: 0,
  };
  const unsubscribes: (() => void)[] = [];
  const streams = new Map<string, { count: number; last: number }>();
  const actorPool: Actor[] = [];
  const obstacles: Obstacle[] = [];
  const obstaclePool: Obstacle[] = [];
  const blasts = new Set<Vec3>();
  const crimeAt = new Map<number, number>();
  const lastModes = new Map<number, Ped['mode']>();
  const hitBy = new Map<number, number>();
  const muzzle = new Vector3();
  let authorityId = '';
  let startedAt = 0;
  let decided = false;
  let pedClock = 0;
  let carClock = 50;
  let populateClock = 0;
  let dispatchClock = 0;
  let markerClock = 0;
  let panicAt = 0;
  let disabled = false;
  let warmed = false;
  const cost = { update: 0, late: 0, frames: 0, first: 0, worst: 0 };
  const phases = new Map<string, number>();
  const timed = (name: string, run: () => void): void => {
    if (!import.meta.env.DEV) {
      run();
      return;
    }
    const began = performance.now();
    run();
    const spent = performance.now() - began;
    if (spent > (phases.get(name) ?? 0)) phases.set(name, spent);
  };

  const me = (): string => ctx.me().id;

  const service: LifeService = {
    get wanted() {
      return wanted ? wanted.level : 0;
    },
    npcsNear: (x, z, radius) => {
      const views: NpcView[] = [];
      for (const ped of world.peds.values()) {
        if (Math.abs(ped.x - x) > radius || Math.abs(ped.z - z) > radius || Math.hypot(ped.x - x, ped.z - z) > radius) continue;
        views.push({
          id: pedTargetId(ped.id),
          x: ped.x,
          y: ped.y,
          z: ped.z,
          yaw: ped.yaw,
          kind: ped.police ? 'police' : 'pedestrian',
          alive: ped.alive,
        });
      }
      for (const car of world.cars.values()) {
        if (!car.driver) continue;
        const vehicle = car.vehicle;
        if (Math.hypot(vehicle.x - x, vehicle.z - z) > radius) continue;
        views.push({ id: `driver:${car.id}`, x: vehicle.x, y: vehicle.y, z: vehicle.z, yaw: vehicle.yaw, kind: 'driver', alive: true });
      }
      return views;
    },
    reportCrime: (kind, at, by) => {
      if (by && by !== me()) return;
      wanted.crime(kind, at, 0, true);
    },
    evasion: () => {
      const view = wanted ? wanted.store.get() : null;
      return view && view.level > 0 && view.evading ? Math.min(1, Math.max(0, view.progress)) : -1;
    },
    clearWanted: () => {
      wanted.clear('reset');
    },
  };

  const blastSource = (source: DamageSource): boolean => source.from !== undefined && blasts.has(source.from);

  const forwardHit = (ped: Ped, amount: number, source: DamageSource): void => {
    ctx.net.send({
      t: 'hit',
      id: me(),
      target: pedTargetId(ped.id),
      damage: Math.round(Math.min(1000, amount)),
      weapon: source.weapon,
      ...(source.part ? { part: source.part } : {}),
      ...(source.from ? { fx: Math.round(source.from.x * 100) / 100, fz: Math.round(source.from.z * 100) / 100 } : {}),
    });
  };

  const stats = { applied: 0, forwarded: 0 };

  const onPedDamage = (ped: Ped, amount: number, source: DamageSource): void => {
    if (world.authority) {
      stats.applied += 1;
      people.hurt(ped, amount, source);
      return;
    }
    if (source.by !== me() || blastSource(source)) return;
    ped.flinch = 1;
    stats.forwarded += 1;
    forwardHit(ped, amount, source);
  };

  const register = (ped: Ped): (() => void) =>
    ctx.damage.register({
      id: pedTargetId(ped.id),
      kind: 'npc',
      alive: () => ped.alive && world.peds.get(ped.id) === ped,
      spheres: (out: HitSphere[]) => {
        const height = ped.look.height;
        const root = ped.y + FEET_TO_ROOT * height - ped.fall * 0.3;
        out.push(
          { x: ped.x, y: root - 0.25 * height, z: ped.z, r: 0.46 * ped.look.girth, part: 'legs' },
          { x: ped.x, y: root + 0.15 * height, z: ped.z, r: 0.46 * ped.look.girth, part: 'body' },
          { x: ped.x, y: root + 0.55 * height, z: ped.z, r: 0.4 * ped.look.girth, part: 'head' },
        );
      },
      receive: (amount, source) => {
        onPedDamage(ped, amount, source);
      },
    });

  const actor = (index: number): Actor => {
    let found = actorPool[index];
    if (!found) {
      found = {
        id: '',
        me: false,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        vx: 0,
        vz: 0,
        car: false,
        alive: true,
        wanted: 0,
        hidden: false,
        aiming: false,
      };
      actorPool[index] = found;
    }
    return found;
  };

  const gatherActors = (): void => {
    const state = ctx.player.state;
    const mine = ctx.vehicles.mine();
    const view = wanted.store.get();
    let count = 0;
    const self = actor(count++);
    self.id = me();
    self.me = true;
    self.x = mine ? mine.x : state.x;
    self.y = state.y;
    self.z = mine ? mine.z : state.z;
    self.yaw = state.yaw;
    self.vx = state.vx;
    self.vz = state.vz;
    self.car = mine !== null;
    self.alive = state.downAt === 0;
    self.wanted = wanted.level;
    self.hidden = view.evading;
    self.aiming = ctx.weapons.isAiming();
    for (const remote of ctx.players.list()) {
      const item = actor(count++);
      const packet = remote.state;
      item.id = remote.id;
      item.me = false;
      item.x = remote.position.x;
      item.y = remote.position.y;
      item.z = remote.position.z;
      item.yaw = packet.yaw;
      item.vx = packet.vx;
      item.vz = packet.vz;
      item.car = packet.anim === 'drive';
      item.alive = packet.anim !== 'down';
      item.wanted = packet.wanted ?? 0;
      item.hidden = packet.hide === 1;
      item.aiming = packet.aim === 1;
    }
    world.actors.length = 0;
    for (let index = 0; index < count; index++) {
      const item = actorPool[index];
      if (item) world.actors.push(item);
    }
  };

  const obstacle = (index: number): Obstacle => {
    let found = obstaclePool[index];
    if (!found) {
      found = { x: 0, z: 0, r: 0, vx: 0, vz: 0, kind: 'car', id: '', self: null };
      obstaclePool[index] = found;
    }
    return found;
  };

  const gatherObstacles = (): void => {
    let count = 0;
    for (const vehicle of ctx.vehicles.list()) {
      const item = obstacle(count++);
      item.x = vehicle.x;
      item.z = vehicle.z;
      item.r = 1.05;
      item.vx = -Math.sin(vehicle.yaw) * vehicle.speed;
      item.vz = -Math.cos(vehicle.yaw) * vehicle.speed;
      item.kind = world.byVehicle.has(vehicle.id) ? 'car' : vehicle.driver ? 'actor' : 'car';
      item.id = vehicle.id;
      item.self = vehicle;
    }
    for (const ped of world.peds.values()) {
      const item = obstacle(count++);
      item.x = ped.x;
      item.z = ped.z;
      item.r = 0.45;
      item.vx = ped.vx;
      item.vz = ped.vz;
      item.kind = 'ped';
      item.id = pedTargetId(ped.id);
      item.self = null;
    }
    for (const person of world.actors) {
      if (person.car || Math.abs(person.y) > 2.5) continue;
      const item = obstacle(count++);
      item.x = person.x;
      item.z = person.z;
      item.r = 0.5;
      item.vx = person.vx;
      item.vz = person.vz;
      item.kind = 'actor';
      item.id = person.id;
      item.self = null;
    }
    obstacles.length = 0;
    for (let index = 0; index < count; index++) {
      const item = obstaclePool[index];
      if (item) obstacles.push(item);
    }
  };

  const candidate = (id: string, now: number): boolean => {
    const stream = streams.get(id);
    return stream !== undefined && stream.count >= STREAM_PACKETS && now - stream.last < STREAM_STALE_MS;
  };

  const electedId = (now: number): string => {
    let best = me();
    for (const remote of ctx.players.list()) if (candidate(remote.id, now) && remote.id < best) best = remote.id;
    return best;
  };

  const nearestWanted = (x: number, z: number): Actor | undefined => {
    let best: Actor | undefined;
    let bestDistance = Infinity;
    for (const item of world.actors) {
      if (item.wanted <= 0 || !item.alive) continue;
      const distance = Math.hypot(item.x - x, item.z - z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = item;
      }
    }
    return best;
  };

  const promote = (): void => {
    world.authority = true;
    const now = world.now;
    for (const ped of world.peds.values()) {
      ped.samples.length = 0;
      if (!ped.alive) {
        ped.job = 'down';
        ped.downAt = now;
        ped.mode = 'down';
        ped.fall = 1;
        continue;
      }
      if (ped.police) {
        const target = nearestWanted(ped.x, ped.z);
        ped.job = target ? 'chase' : 'stroll';
        ped.target = target?.id ?? '';
        if (!target) people.relocate(ped);
        continue;
      }
      if (ped.mode === 'run' || ped.mode === 'cower') {
        ped.job = 'flee';
        ped.fromX = ped.x + Math.sin(ped.yaw) * 6;
        ped.fromZ = ped.z + Math.cos(ped.yaw) * 6;
        ped.until = now + 5000;
        continue;
      }
      ped.job = 'stroll';
      people.relocate(ped);
    }
    for (const heli of helis.list.values()) {
      const target = nearestWanted(heli.x, heli.z);
      heli.target = target && target.wanted >= 3 ? target.id : '';
      heli.leaving = !heli.target;
      heli.spawnedAt = now;
    }
    for (const car of world.cars.values()) {
      car.samples.length = 0;
      if (car.role === 'traffic') traffic.route(car);
      if (car.role === 'police') {
        const target = nearestWanted(car.vehicle.x, car.vehicle.z);
        car.target = target?.id ?? '';
        car.crew = [...world.peds.values()].filter((ped) => ped.police && ped.car === car.id).map((ped) => ped.id);
        car.arrived = !car.driver;
        if (car.driver) traffic.route(car);
      }
    }
  };

  const demote = (): void => {
    world.authority = false;
    for (const ped of world.peds.values()) ped.samples.length = 0;
    for (const car of world.cars.values()) car.samples.length = 0;
  };

  const acceptFrom = (from: string): boolean => {
    const now = performance.now();
    if (from === authorityId) return true;
    if (world.authority && from < me() && candidate(from, now)) {
      demote();
      authorityId = from;
      return true;
    }
    if (!world.authority && (!authorityId || from < authorityId || now - replica.lastAt() > 3000)) {
      authorityId = from;
      return true;
    }
    return false;
  };

  const hasRemotes = (): boolean => ctx.players.list()[Symbol.iterator]().next().done !== true;

  const onFire = (event: FireEvent, local: boolean): void => {
    const officer = event.a ? undefined : world.peds.get(event.o);
    const heli = event.a ? helis.list.get(event.o) : undefined;
    const to = { x: event.x / 100, y: event.y / 100, z: event.z / 100 };
    const from = officer
      ? police.muzzle(officer, muzzle)
      : heli
        ? muzzle.set(heli.x + Math.cos(heli.yaw) * 1.1, heli.y - 0.6, heli.z - Math.sin(heli.yaw) * 1.1)
        : muzzle.set(to.x, to.y + 0.5, to.z);
    ctx.fx.tracer(from, to, { color: '#ffd9a0', width: 1, life: 0.06 });
    ctx.fx.puff(from, '#ffc46b', 0.32);
    ctx.fx.puff(to, event.h ? '#c8c0b8' : '#d8d2c8', event.h ? 0.55 : 0.5);
    ctx.audio.play('gunshot', { weapon: event.a ? 'sniper' : 'pistol', position: { x: from.x, y: from.y, z: from.z }, volume: 0.9 });
    if (!event.h) ctx.audio.play('impact', { position: to, surface: 'concrete' });
    if (officer) {
      officer.shotAt = world.now;
      officer.flinch = 0.4;
    }
    if (event.h === me() && event.d && ctx.player.alive()) {
      ctx.damage.apply(me(), event.d, {
        by: 'police',
        byName: 'Police',
        weapon: 'npc',
        part: 'body',
        from: { x: from.x, y: from.y, z: from.z },
      });
    }
    if (!local) people.panic(from.x, from.z, 24, 0.6);
  };

  const fireFromHeli = (heli: Heli, target: Actor): void => {
    const stars = Math.max(4, Math.min(5, target.wanted));
    const speed = Math.hypot(target.vx, target.vz);
    const chance = (stars === 5 ? 0.38 : 0.3) * (speed > 6 ? 0.5 : 1);
    const hit = random() < chance;
    const from = new Vector3(heli.x + Math.cos(heli.yaw) * 1.1, heli.y - 0.6, heli.z - Math.sin(heli.yaw) * 1.1);
    const aim = new Vector3(target.x, target.y + 0.9, target.z);
    if (!hit) aim.set(aim.x + (random() - 0.5) * 3, aim.y - 0.8, aim.z + (random() - 0.5) * 3);
    const direction = aim.clone().sub(from);
    const span = direction.length();
    direction.divideScalar(Math.max(1e-3, span));
    const blocked = ctx.world.raycast(from, direction, span + (hit ? 0 : 20), {
      vehicles: true,
      pierce: true,
      ignore: target.car ? undefined : target.id,
    });
    const to = blocked ? blocked.point : aim;
    const landed = hit && (!blocked || blocked.distance > span - 0.8);
    const event: FireEvent = {
      o: heli.id,
      x: Math.round(to.x * 100),
      y: Math.round(to.y * 100),
      z: Math.round(to.z * 100),
      a: 1,
      ...(landed ? { h: target.id, d: Math.round(12 + random() * 5) } : {}),
    };
    ctx.net.emit('life.f', event);
    onFire(event, true);
  };

  const fireFromPolice = (shot: PoliceShot): void => {
    const event: FireEvent = {
      o: shot.officer.id,
      x: Math.round(shot.to.x * 100),
      y: Math.round(shot.to.y * 100),
      z: Math.round(shot.to.z * 100),
      ...(shot.target ? { h: shot.target, d: Math.min(40, shot.damage) } : {}),
    };
    ctx.net.emit('life.f', event);
    onFire(event, true);
  };

  const commitCrime = (kind: CrimeKind, at: Vec3, extraMin?: number): void => {
    wanted.crime(kind, at, extraMin);
  };

  const onKnocked = (ped: Ped, by: string): void => {
    if (by !== me()) return;
    if (ped.police) commitCrime('cop', { x: ped.x, y: ped.y, z: ped.z }, 3);
    else commitCrime('murder', { x: ped.x, y: ped.y, z: ped.z });
  };

  const hazards = (now: number): void => {
    const state = ctx.player.state;
    if (state.car >= 0 || state.downAt) return;
    for (const car of world.cars.values()) {
      const vehicle = car.vehicle;
      const speed = Math.abs(vehicle.speed);
      if (speed < 5.5 || car.role === 'parked') continue;
      const dx = state.x - vehicle.x;
      const dz = state.z - vehicle.z;
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const cos = Math.cos(vehicle.yaw);
      const sin = Math.sin(vehicle.yaw);
      const a = dx * cos - dz * sin;
      const b = dx * sin + dz * cos;
      if (
        Math.abs(a) > ctx.vehicles.halfWidth + 0.5 ||
        Math.abs(b) > ctx.vehicles.halfLength + 0.5 ||
        Math.abs(state.y - vehicle.y - 0.4) > 1.4
      )
        continue;
      if (now < (hitBy.get(car.id) ?? 0)) continue;
      hitBy.set(car.id, now + 1100);
      ctx.audio.play('bump', { position: { x: state.x, y: state.y + 0.6, z: state.z } });
      ctx.damage.apply(me(), Math.round(Math.min(100, 30 + speed * 3)), {
        by: car.rider || 'traffic',
        byName: car.rider ? ctx.players.nameOf(car.rider) : 'A driver',
        weapon: 'car',
        from: { x: vehicle.x, y: 0.6, z: vehicle.z },
      });
    }
  };

  const sounds = (): void => {
    const listener = ctx.three.camera.position;
    let running = 0;
    let sumX = 0;
    let sumZ = 0;
    for (const ped of world.peds.values()) {
      const previous = lastModes.get(ped.id);
      if (previous !== ped.mode) {
        lastModes.set(ped.id, ped.mode);
        if (!ped.police && ped.alive && (ped.mode === 'run' || ped.mode === 'cower') && previous !== 'run' && previous !== 'cower') {
          if (world.now - panicAt > 900 && Math.hypot(ped.x - listener.x, ped.z - listener.z) < 70) panicAt = world.now;
        }
        if (previous && ped.mode === 'hurt') ctx.audio.play('hurt', { position: { x: ped.x, y: ped.y + 1.2, z: ped.z }, volume: 0.8 });
      }
      if (!ped.police && ped.alive && (ped.mode === 'run' || ped.mode === 'cower')) {
        const distance = Math.hypot(ped.x - listener.x, ped.z - listener.z);
        if (distance < 70) {
          running += 1;
          sumX += ped.x;
          sumZ += ped.z;
        }
      }
    }
    if (running > 0) {
      ctx.audio.loop('life:panic', 'crowd', {
        position: { x: sumX / running, y: 1.4, z: sumZ / running },
        volume: Math.min(1, 0.35 + running * 0.12) * (world.now - panicAt < 2500 ? 1 : 0.7),
        variant: 'panic',
      });
    } else ctx.audio.loop('life:panic', null);
  };

  const prune = (): void => {
    scene.prune();
    for (const id of hitBy.keys()) if (!world.cars.has(id)) hitBy.delete(id);
    for (const id of rammedAt.keys()) if (!world.cars.has(id < 0 ? -id - 1 : id)) rammedAt.delete(id);
    for (const id of crimeAt.keys()) if (!world.peds.has(id)) crimeAt.delete(id);
    for (const id of lastModes.keys()) if (!world.peds.has(id)) lastModes.delete(id);
  };

  const markers = (): void => {
    const list: MapMarker[] = [];
    const blink = Math.floor(world.now / 250) % 2 === 0;
    for (const car of world.cars.values()) {
      if (car.model !== 'police' || car.role === 'ride' || car.role === 'parked') continue;
      list.push({
        id: `life-car-${car.id}`,
        x: car.vehicle.x,
        z: car.vehicle.z,
        kind: 'police',
        color: car.siren && blink ? '#e5484d' : '#3d8bff',
      });
    }
    for (const ped of world.peds.values()) {
      if (!ped.police || !ped.alive) continue;
      list.push({ id: `life-cop-${ped.id}`, x: ped.x, z: ped.z, kind: 'police', color: blink ? '#3d8bff' : '#e5484d' });
    }
    for (const heli of helis.list.values())
      list.push({ id: `life-heli-${heli.id}`, x: heli.x, z: heli.z, kind: 'police', color: blink ? '#e5484d' : '#3d8bff' });
    ctx.map.set('life', list);
  };

  const applyQuality = (quality: QualityLevel): void => {
    const counts = COUNTS[quality];
    world.pedTarget = counts.peds;
    world.carTarget = counts.cars;
    world.policeCap = counts.police;
    crowd?.setShadows(counts.shadows);
  };

  const rammedAt = new Map<number, number>();

  const rams = (): void => {
    const now = world.now;
    for (const car of world.cars.values()) {
      if (car.role === 'ride') continue;
      const vehicle = car.vehicle;
      for (const person of world.actors) {
        if (!person.car) continue;
        const dx = vehicle.x - person.x;
        const dz = vehicle.z - person.z;
        if (Math.abs(dx) > 3.6 || Math.abs(dz) > 3.6) continue;
        const distance = Math.hypot(dx, dz);
        if (distance > 3.5 || distance < 0.01) continue;
        const relative = Math.hypot(person.vx + Math.sin(vehicle.yaw) * vehicle.speed, person.vz + Math.cos(vehicle.yaw) * vehicle.speed);
        if (relative < 4) continue;
        const push = Math.min(0.6, (3.5 - distance) * 0.35);
        vehicle.x += (dx / distance) * push;
        vehicle.z += (dz / distance) * push;
        if (now < (rammedAt.get(car.id) ?? 0)) continue;
        rammedAt.set(car.id, now + 1500);
        ctx.audio.play('crash', { position: { x: vehicle.x, y: 0.6, z: vehicle.z }, intensity: Math.min(1, relative / 20) });
        if (car.role === 'traffic' && car.driver) {
          car.panicUntil = now + 7000 + random() * 4000;
          car.horn = now;
          car.honkAt = now;
          ctx.audio.play('horn', { position: { x: vehicle.x, y: 1, z: vehicle.z } });
        }
      }
    }
  };

  const rammedPolice = (): void => {
    const mine = ctx.vehicles.mine();
    if (!mine || Math.abs(mine.speed) < 5) return;
    for (const car of world.cars.values()) {
      if (car.model !== 'police' || car.role === 'ride') continue;
      const vehicle = car.vehicle;
      if (Math.hypot(vehicle.x - mine.x, vehicle.z - mine.z) > 3.4) continue;
      const now = world.now;
      if (now < (rammedAt.get(-car.id - 1) ?? 0)) continue;
      rammedAt.set(-car.id - 1, now + 4000);
      commitCrime('cop', { x: vehicle.x, y: 0, z: vehicle.z });
    }
  };

  const panicTraffic = (x: number, z: number, radius: number): void => {
    for (const car of world.cars.values()) {
      if (car.role !== 'traffic') continue;
      if (Math.hypot(car.vehicle.x - x, car.vehicle.z - z) < radius) car.panicUntil = world.now + 7000 + random() * 5000;
    }
  };

  const updateLife = (dt: number): void => {
    const now = ctx.clock.now;
    world.now = now;
    world.frame += 1;
    gatherActors();
    if (!warmed) {
      warmed = true;
      for (const model of CAR_MODELS) {
        const spare = ctx.vehicles.spawn({ model, x: 0, z: -4000, yaw: 0 });
        ctx.vehicles.despawn(spare.id);
      }
    }
    if (!decided) {
      const waited = now - startedAt > START_WAIT_MS;
      if (replica.lastAt() > 0) {
        decided = true;
        authorityId = replica.lastFrom();
      } else if (waited || ctx.clock.frame > 2) {
        const elected = electedId(now);
        if (elected === me() || now - startedAt > START_WAIT_MS * 3) {
          decided = true;
          world.authority = elected === me();
          authorityId = elected;
          if (world.authority) {
            people.populate(true);
            traffic.populate(true);
          }
        }
      }
    }
    if (decided) {
      const elected = electedId(now);
      if (elected === me() && !world.authority) {
        const silent = now - replica.lastAt() > 2500 || !candidate(authorityId, now);
        if (silent || authorityId > me()) {
          authorityId = me();
          promote();
        }
      } else if (elected !== me() && world.authority && candidate(elected, now)) {
        authorityId = elected;
        demote();
      }
    }
    rides.sync(now);
    if (world.authority) {
      replica.followRides(dt);
      rams();
      gatherObstacles();
      timed('people', () => people.step(dt));
      timed('police', () => police.step(dt));
      timed('traffic', () => traffic.step(dt, obstacles));
      helis.step(dt);
      populateClock -= dt * 1000;
      if (populateClock <= 0) {
        populateClock = POPULATE_MS;
        timed('populatePeople', () => people.populate(false));
        timed('populateTraffic', () => traffic.populate(false));
      }
      dispatchClock -= dt * 1000;
      if (dispatchClock <= 0) {
        dispatchClock = DISPATCH_MS;
        timed('dispatch', () => {
          police.dispatch();
          helis.dispatch(random);
        });
      }
      pedClock -= dt * 1000;
      if (pedClock <= 0) {
        pedClock = PED_SNAPSHOT_MS;
        if (hasRemotes()) replica.sendPeds();
      }
      carClock -= dt * 1000;
      if (carClock <= 0) {
        carClock = CAR_SNAPSHOT_MS;
        if (hasRemotes()) replica.sendCars();
      }
    } else timed('follow', () => replica.follow(dt));
    hazards(now);
    rammedPolice();
    timed('wanted', () => wanted.update(dt));
    timed('sounds', () => sounds());
    blasts.clear();
    markerClock -= dt * 1000;
    if (markerClock <= 0) {
      markerClock = MARKERS_MS;
      markers();
      if (world.frame % 240 < 16) prune();
    }
  };

  return {
    name: 'life',
    init: (context) => {
      ctx = context;
      ctx.provide('life', service);
      if (import.meta.env.DEV && window.localStorage.getItem('city-life') === 'off') {
        disabled = true;
        wanted = createWanted(ctx, world, () => false);
        return;
      }
      world.seed = hashText(`life:${ctx.roomId}`);
      const graph = buildWalkGraph();
      const lanes = buildLanes();
      const atlas = outfitAtlas(world.seed);
      world.tops = atlas.tops;
      const outfits = ctx.textures.paint(atlas.width, atlas.height, atlas.draw);
      crowd = createCrowd(ctx, outfits);
      crowd.setCapacity(150);
      scene = createLifeScene(ctx, world, crowd);
      people = createPeople(ctx, world, graph, register, random);
      traffic = createTraffic(ctx, world, lanes, random);
      police = createPolice(ctx, world, people, traffic, random);
      helis = createHelis(ctx, world, (heli, target) => {
        fireFromHeli(heli, target);
      });
      replica = createReplica(ctx, world, people, traffic, helis, acceptFrom);
      rides = createRides(ctx, world, people, (kind, at) => commitCrime(kind, at));
      wanted = createWanted(ctx, world, (x, y, z) => {
        for (const heli of helis.list.values()) if (!heli.leaving && helis.sees(heli, x, y, z)) return true;
        return false;
      });
      applyQuality(ctx.env.quality);
      people.onKnock((ped, source) => {
        const by = source.by;
        ctx.net.emit('life.k', { i: ped.id, b: by || 'world' });
        ctx.fx.puff({ x: ped.x, y: ped.y + 0.7, z: ped.z }, '#ffffff', 1.6);
        onKnocked(ped, by);
      });
      police.onShot(fireFromPolice);
      traffic.onHorn((car) => {
        ctx.audio.play('horn', { position: { x: car.vehicle.x, y: 1, z: car.vehicle.z } });
      });
      traffic.onHitPed((car, ped) => {
        ctx.audio.play('bump', { position: { x: ped.x, y: ped.y + 0.6, z: ped.z } });
        people.hurt(ped, Math.round(Math.min(100, 30 + Math.abs(car.vehicle.speed) * 3)), {
          by: car.rider || 'traffic',
          byName: 'Traffic',
          weapon: 'car',
          from: { x: car.vehicle.x, y: 0.6, z: car.vehicle.z },
        });
      });
      unsubscribes.push(
        ctx.three.onQuality(applyQuality),
        ctx.world.addCollider({
          collide: (x, z, radius, options) => {
            if (options.skipVehicle?.startsWith('npc:')) return null;
            let hit = false;
            for (const ped of world.peds.values()) {
              if (!ped.alive || Math.abs(ped.x - x) > 1.5 || Math.abs(ped.z - z) > 1.5) continue;
              if (options.y !== undefined && Math.abs(options.y - ped.y) > 1.2) continue;
              const dx = x - ped.x;
              const dz = z - ped.z;
              const distance = Math.hypot(dx, dz);
              const reach = radius + 0.34;
              if (distance >= reach || distance < 1e-4) continue;
              x = ped.x + (dx / distance) * reach;
              z = ped.z + (dz / distance) * reach;
              hit = true;
            }
            return hit ? { x, z, hit } : null;
          },
          raycast: () => null,
        }),
        ctx.net.on('state', (packet) => {
          const now = performance.now();
          const stream = streams.get(packet.id) ?? { count: 0, last: now };
          if (now - stream.last > STREAM_STALE_MS) stream.count = 0;
          stream.count += 1;
          stream.last = now;
          streams.set(packet.id, stream);
        }),
        ctx.events.on('remote:leave', ({ id }) => {
          streams.delete(id);
          for (const car of world.cars.values()) {
            if (car.rider !== id) continue;
            car.role = 'parked';
            car.rider = '';
            car.vehicle.driver = null;
          }
        }),
        ctx.net.onEvent('life.p', isPedSnapshot, (snapshot, from) => {
          replica.applyPeds(snapshot, from);
        }),
        ctx.net.onEvent('life.c', isCarSnapshot, (snapshot, from) => {
          replica.applyCars(snapshot, from);
        }),
        ctx.net.onEvent('life.f', isFireEvent, (event, from) => {
          if (from !== authorityId || world.authority) return;
          onFire(event, false);
        }),
        ctx.net.onEvent('life.k', isKnockEvent, (event, from) => {
          if (from !== authorityId) return;
          const ped = world.peds.get(event.i);
          if (ped) onKnocked(ped, event.b);
        }),
        ctx.net.onEvent('life.j', isJackEvent, (event, from) => {
          rides.onJack(event, from);
        }),
        ctx.net.onEvent('life.r', isRideEvent, (event, from) => {
          rides.onRide(event, from);
        }),
        ctx.events.on('shot', (event) => {
          if (event.by === me()) commitCrime('gunfire', event.from);
          if (!world.authority) return;
          police.noteShot(event.by);
          people.panic(event.from.x, event.from.z, 34, 1);
          people.panic(event.to.x, event.to.z, 9, 1);
          panicTraffic(event.from.x, event.from.z, 28);
        }),
        ctx.events.on('explosion', (event) => {
          blasts.add(event.center);
          const radius = Math.max(6, event.radius);
          if (event.by === me()) commitCrime('explosion', event.center);
          if (!world.authority) return;
          people.panic(event.center.x, event.center.z, radius * 6, 1.4);
          panicTraffic(event.center.x, event.center.z, radius * 5);
        }),
        ctx.events.on('player:down', () => {
          wanted.clear('down');
        }),
        ctx.damage.onDamage((event) => {
          if (event.kind !== 'npc' || event.source.by !== me()) return;
          const id = pedIdOf(event.targetId);
          const ped = id === null ? undefined : world.peds.get(id);
          if (!ped) return;
          const now = world.now;
          if (now < (crimeAt.get(ped.id) ?? 0)) return;
          crimeAt.set(ped.id, now + 2000);
          const at = { x: ped.x, y: ped.y, z: ped.z };
          const weapon: CityHitBy = event.source.weapon;
          commitCrime(ped.police ? 'cop' : weapon === 'car' ? 'vehicle' : 'assault', at);
        }),
        ctx.interact.register('life-carjack', () => {
          const found = rides.jackable();
          if (!found) return null;
          return {
            id: `jack:${found.car.id}`,
            label: 'Steal car',
            touchLabel: 'Steal',
            distance: found.distance,
            run: () => rides.jack(found.car),
          };
        }),
      );
      if (import.meta.env.DEV)
        exposeLife(ctx, {
          world,
          people,
          traffic,
          wanted,
          crowd,
          authorityId: () => (world.authority ? me() : authorityId),
          jackable: () => rides.jackable()?.car ?? null,
          jack: (car) => rides.jack(car),
          stats: () => ({ ...stats }),
          cost: () => ({
            ...cost,
            average: cost.frames > 0 ? (cost.update + cost.late) / cost.frames : 0,
            phases: Object.fromEntries([...phases].map(([name, value]) => [name, Math.round(value * 10) / 10])),
          }),
        });
      startedAt = performance.now();
      return ctx.textures.load('../life/faces.webp', { repeat: false }).then((texture) => {
        crowd?.setFaces(texture);
      });
    },
    update: (dt) => {
      if (disabled) return;
      const began = performance.now();
      try {
        updateLife(dt);
      } finally {
        const spent = performance.now() - began;
        cost.update += spent;
        cost.frames += 1;
        if (cost.frames === 1) cost.first = spent;
        else cost.worst = Math.max(cost.worst, spent);
      }
    },
    lateUpdate: (dt) => {
      if (disabled) return;
      const began = performance.now();
      scene.render(dt);
      helis.render(dt);
      scene.placeRiders();
      cost.late += performance.now() - began;
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      if (disabled) return;
      ctx.audio.loop('life:panic', null);
      ctx.map.set('life', []);
      helis.dispose();
      for (const ped of world.peds.values()) ped.unregister();
      world.peds.clear();
      world.cars.clear();
      delete ctx.player.extras.wanted;
      delete ctx.player.extras.hide;
      delete ctx.player.extras.ride;
    },
  };
}

export const LIFE_SYSTEMS: readonly SystemFactory[] = [createLifeSystem];
