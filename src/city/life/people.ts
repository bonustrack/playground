import { angleDelta } from '../core/math';
import type { DamageSource, GameContext } from '../core/types';
import { lookFor } from './looks';
import { newPed, PED_RADIUS, type Actor, type LifeWorld, type Ped } from './model';
import { otherEnd, signalAt, type WalkEdge, type WalkGraph } from './roads';

const DESPAWN_RANGE = 64;
const DESPAWN_HARD = 115;
const SPAWN_NEAR = 18;
const SPAWN_FAR = 54;
const DOWN_FOR_MS = 26000;
const DOWN_ALONE_MS = 9000;
const GRAVITY = 22;

interface Door {
  x: number;
  z: number;
  edge: number;
}

export interface People {
  spawn: (police: boolean, x: number, z: number, yaw: number, id?: number) => Ped;
  remove: (ped: Ped) => void;
  populate: (initial: boolean) => void;
  step: (dt: number) => void;
  move: (ped: Ped, tx: number, tz: number, speed: number, dt: number) => boolean;
  panic: (x: number, z: number, radius: number, strength: number) => void;
  hurt: (ped: Ped, amount: number, source: DamageSource) => void;
  relocate: (ped: Ped) => void;
  onKnock: (listener: (ped: Ped, source: DamageSource) => void) => void;
}

function distanceToEdge(graph: WalkGraph, edge: WalkEdge, x: number, z: number): { distance: number; t: number } {
  const a = graph.nodes[edge.a];
  const b = graph.nodes[edge.b];
  if (!a || !b) return { distance: Infinity, t: 0 };
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = dx * dx + dz * dz;
  const t = length > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length)) : 0;
  return { distance: Math.hypot(a.x + dx * t - x, a.z + dz * t - z), t };
}

export function createPeople(
  ctx: GameContext,
  world: LifeWorld,
  graph: WalkGraph,
  register: (ped: Ped) => () => void,
  random: () => number,
): People {
  const knockListeners: ((ped: Ped, source: DamageSource) => void)[] = [];
  const doors: Door[] = [];
  const doorsOn = new Map<number, Door[]>();
  const edgeCenters = graph.edges.map((edge) => {
    const a = graph.nodes[edge.a];
    const b = graph.nodes[edge.b];
    return { x: ((a?.x ?? 0) + (b?.x ?? 0)) / 2, z: ((a?.z ?? 0) + (b?.z ?? 0)) / 2 };
  });

  for (const building of ctx.world.layout.buildings) {
    for (const entrance of building.entrances) {
      let best = -1;
      let bestDistance = 2.6;
      for (const edge of graph.edges) {
        if (edge.cross || edge.sand) continue;
        const { distance, t } = distanceToEdge(graph, edge, entrance.x, entrance.z);
        if (t <= 0.02 || t >= 0.98 || distance >= bestDistance) continue;
        best = edge.id;
        bestDistance = distance;
      }
      if (best < 0) continue;
      const door = { x: entrance.x, z: entrance.z, edge: best };
      doors.push(door);
      const list = doorsOn.get(best) ?? [];
      list.push(door);
      doorsOn.set(best, list);
    }
  }

  const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)];

  const spawn = (police: boolean, x: number, z: number, yaw: number, id?: number): Ped => {
    const pedId = id ?? world.nextId++;
    if (id !== undefined) world.nextId = Math.max(world.nextId, id + 1);
    const ped = newPed(pedId, police, lookFor(world.seed, pedId, police, world.tops), x, z, yaw);
    ped.pace = ped.look.pace;
    ped.y = ctx.world.floorAt(x, z, 1);
    ped.unregister = register(ped);
    world.peds.set(pedId, ped);
    return ped;
  };

  const remove = (ped: Ped): void => {
    ped.unregister();
    world.peds.delete(ped.id);
  };

  const nearestActor = (x: number, z: number): { actor: Actor | null; distance: number } => {
    let best: Actor | null = null;
    let distance = Infinity;
    for (const actor of world.actors) {
      const away = Math.hypot(actor.x - x, actor.z - z);
      if (away < distance) {
        distance = away;
        best = actor;
      }
    }
    return { actor: best, distance };
  };

  const startEdge = (ped: Ped, edge: WalkEdge, toward: number): void => {
    ped.edge = edge.id;
    ped.toNode = toward;
    ped.lat = edge.latMin + random() * (edge.latMax - edge.latMin);
    ped.next = -1;
    if (ped.job === 'stroll' && !ped.police && random() < 0.07) {
      const door = pick(doorsOn.get(edge.id) ?? []);
      if (door) {
        ped.job = 'door';
        ped.fromX = door.x;
        ped.fromZ = door.z;
        ped.aux = random() < 0.55 ? 1 : 0;
      }
    }
  };

  const relocate = (ped: Ped): void => {
    let best: WalkEdge | null = null;
    let bestDistance = Infinity;
    for (const edge of graph.edges) {
      const center = edgeCenters[edge.id];
      if (!center || Math.abs(center.x - ped.x) > 40 || Math.abs(center.z - ped.z) > 40) continue;
      const { distance } = distanceToEdge(graph, edge, ped.x, ped.z);
      const score = distance + (edge.cross ? 6 : 0);
      if (score < bestDistance) {
        bestDistance = score;
        best = edge;
      }
    }
    if (!best) {
      ped.edge = -1;
      return;
    }
    const a = graph.nodes[best.a];
    const b = graph.nodes[best.b];
    if (!a || !b) return;
    const fx = -Math.sin(ped.yaw);
    const fz = -Math.cos(ped.yaw);
    const towardB = (b.x - a.x) * fx + (b.z - a.z) * fz >= 0;
    startEdge(ped, best, towardB ? best.b : best.a);
  };

  const spotOnEdge = (edge: WalkEdge, t: number, lat: number): { x: number; z: number; yaw: number } => {
    const a = graph.nodes[edge.a];
    const b = graph.nodes[edge.b];
    const ax = a?.x ?? 0;
    const az = a?.z ?? 0;
    const bx = b?.x ?? 0;
    const bz = b?.z ?? 0;
    return { x: ax + (bx - ax) * t + edge.ox * lat, z: az + (bz - az) * t + edge.oz * lat, yaw: Math.atan2(-(bx - ax), -(bz - az)) };
  };

  const visibleTo = (actor: Actor, x: number, z: number, range = 80, occlusion = false): boolean => {
    const dx = x - actor.x;
    const dz = z - actor.z;
    const distance = Math.hypot(dx, dz);
    if (distance > range) return false;
    let eyeX = actor.x;
    let eyeZ = actor.z;
    let eyeY = actor.y + 1.6;
    if (actor.me) {
      const camera = ctx.three.camera;
      const look = ctx.camera.look;
      const cx = x - camera.position.x;
      const cz = z - camera.position.z;
      const length = Math.hypot(cx, cz) || 1;
      if ((cx * look.x + cz * look.z) / (length * Math.hypot(look.x, look.z) || 1) <= 0.42) return false;
      eyeX = camera.position.x;
      eyeZ = camera.position.z;
      eyeY = camera.position.y;
    } else {
      const fx = -Math.sin(actor.yaw);
      const fz = -Math.cos(actor.yaw);
      if ((dx * fx + dz * fz) / (distance || 1) <= 0.2) return false;
    }
    if (!occlusion) return true;
    sight.origin.x = eyeX;
    sight.origin.y = eyeY;
    sight.origin.z = eyeZ;
    const span = Math.hypot(x - eyeX, 1.2 - eyeY, z - eyeZ);
    sight.direction.x = (x - eyeX) / span;
    sight.direction.y = (1.2 - eyeY) / span;
    sight.direction.z = (z - eyeZ) / span;
    const hit = ctx.world.raycast(sight.origin, sight.direction, span, { vehicles: false });
    return !hit || hit.distance > span - 1.5;
  };

  const sight = { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 } };

  const fromDoor = (actor: Actor): boolean => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const door = pick(doors);
      if (!door) return false;
      const away = Math.hypot(door.x - actor.x, door.z - actor.z);
      if (away < 16 || away > 56 || nearestActor(door.x, door.z).distance < 12) continue;
      const edge = graph.edges[door.edge];
      if (!edge) continue;
      let crowded = false;
      for (const other of world.peds.values()) if (Math.abs(other.x - door.x) < 2.5 && Math.abs(other.z - door.z) < 2.5) crowded = true;
      if (crowded) continue;
      const ped = spawn(false, door.x, door.z, Math.atan2(edge.ox, edge.oz));
      ped.job = 'stroll';
      const forward = random() < 0.5;
      startEdge(ped, edge, forward ? edge.b : edge.a);
      ped.mode = 'walk';
      return true;
    }
    return false;
  };

  const candidates: number[] = [];

  const trySpawn = (initial: boolean, sparse: boolean): boolean => {
    const actor = pick(world.actors);
    if (!actor) return false;
    candidates.length = 0;
    const near = initial ? 6 : SPAWN_NEAR - 12;
    const far = SPAWN_FAR + 12;
    for (const edge of graph.edges) {
      if (edge.cross) continue;
      const center = edgeCenters[edge.id];
      if (!center || Math.abs(center.x - actor.x) > far || Math.abs(center.z - actor.z) > far) continue;
      const away = Math.hypot(center.x - actor.x, center.z - actor.z);
      if (away <= far && away >= near) candidates.push(edge.id);
    }
    const moving = Math.hypot(actor.vx, actor.vz);
    for (let attempt = 0; attempt < 10 && candidates.length > 0; attempt++) {
      const edge = graph.edges[candidates[Math.floor(random() * candidates.length)] ?? -1];
      const center = edge ? edgeCenters[edge.id] : undefined;
      if (!edge || !center) continue;
      if (edge.sand && random() < 0.5) continue;
      if (!initial && moving > 4 && (center.x - actor.x) * actor.vx + (center.z - actor.z) * actor.vz < 0 && random() < 0.7) continue;
      const lat = edge.latMin + random() * (edge.latMax - edge.latMin);
      const spot = spotOnEdge(edge, 0.08 + random() * 0.84, lat);
      const nearest = nearestActor(spot.x, spot.z);
      if (nearest.distance < (initial ? 7 : SPAWN_NEAR) || nearest.distance > SPAWN_FAR) continue;
      const hidden =
        initial || (sparse && nearest.distance > 40) || !world.actors.some((other) => visibleTo(other, spot.x, spot.z, 80, true));
      if (!hidden) continue;
      let crowded = false;
      for (const other of world.peds.values()) {
        if (Math.abs(other.x - spot.x) < 2 && Math.abs(other.z - spot.z) < 2) crowded = true;
      }
      if (crowded) continue;
      const forward = random() < 0.5;
      const ped = spawn(false, spot.x, spot.z, forward ? spot.yaw : spot.yaw + Math.PI);
      ped.job = 'stroll';
      startEdge(ped, edge, forward ? edge.b : edge.a);
      ped.lat = lat;
      ped.mode = 'walk';
      if (initial && random() < 0.14) {
        ped.mode = ped.look.item === 'phone' || random() < 0.4 ? 'phone' : 'idle';
        ped.until = world.now + 2000 + random() * 9000;
      }
      return true;
    }
    return false;
  };

  const civilians = (): number => {
    let count = 0;
    for (const ped of world.peds.values()) if (!ped.police) count += 1;
    return count;
  };

  const populate = (initial: boolean): void => {
    if (world.actors.length === 0) return;
    for (const ped of world.peds.values()) {
      if (ped.police && ped.job !== 'stroll' && ped.job !== 'down') continue;
      const { distance } = nearestActor(ped.x, ped.z);
      const downFor = ped.job === 'down' ? world.now - ped.downAt : 0;
      const gone =
        distance > DESPAWN_HARD ||
        (distance > DESPAWN_RANGE && !world.actors.some((actor) => visibleTo(actor, ped.x, ped.z, DESPAWN_HARD)));
      if (gone || downFor > DOWN_FOR_MS || (downFor > DOWN_ALONE_MS && distance > 30)) remove(ped);
    }
    let count = civilians();
    const sparse = count < world.pedTarget * 0.6;
    let budget = initial ? world.pedTarget * 3 : sparse ? 5 : 3;
    while (count < world.pedTarget && budget > 0) {
      budget -= 1;
      const actor = pick(world.actors);
      if (!initial && actor && random() < 0.3 && fromDoor(actor)) count += 1;
      else if (trySpawn(initial, sparse)) count += 1;
    }
    sunbathe(initial);
  };

  const loungers = ctx.world.layout.props.filter((prop) => prop.kind === 'lounger');

  const sunbathe = (initial: boolean): void => {
    const hour = ctx.env.hour;
    const daytime = hour > 8.5 && hour < 18.5;
    let resting = 0;
    for (const ped of world.peds.values()) {
      if (ped.job !== 'rest') continue;
      resting += 1;
      if (!daytime && random() < 0.02) {
        ped.job = 'stroll';
        ped.mode = 'walk';
        relocate(ped);
      }
    }
    if (!daytime || resting >= Math.ceil(world.pedTarget / 7)) return;
    for (let attempt = 0; attempt < (initial ? 12 : 2); attempt++) {
      const lounger = pick(loungers);
      if (!lounger) return;
      const nearest = nearestActor(lounger.x, lounger.z).distance;
      if (nearest > SPAWN_FAR || nearest < (initial ? 4 : 22)) continue;
      if (!initial && world.actors.some((actor) => visibleTo(actor, lounger.x, lounger.z))) continue;
      let taken = false;
      for (const other of world.peds.values()) if (Math.abs(other.x - lounger.x) < 0.8 && Math.abs(other.z - lounger.z) < 0.8) taken = true;
      if (taken) continue;
      const ped = spawn(false, lounger.x, lounger.z, lounger.yaw + Math.PI);
      ped.job = 'rest';
      ped.mode = 'rest';
      ped.y = 0.46;
      ped.fall = 1;
      return;
    }
  };

  const crossTime = (edge: WalkEdge, ped: Ped): number => edge.length / Math.max(1.2, ped.pace * 1.15) + 1.5;

  const canCross = (edge: WalkEdge, ped: Ped): boolean => {
    if (!edge.cross) return true;
    const signal = signalAt(edge.cross, Date.now() / 1000);
    return signal.color === 'red' && signal.left > crossTime(edge, ped);
  };

  const arrive = (ped: Ped): void => {
    const node = graph.nodes[ped.toNode];
    if (!node) {
      relocate(ped);
      return;
    }
    const current = graph.edges[ped.edge];
    const options = node.edges.filter((id) => id !== ped.edge);
    const choices = options.length > 0 ? options : node.edges;
    let total = 0;
    const weights = choices.map((id) => {
      const edge = graph.edges[id];
      if (!edge) return 0;
      const far = graph.nodes[otherEnd(edge, node.id)];
      let weight = edge.cross ? 0.75 : 1;
      if (current && far) {
        const from = graph.nodes[otherEnd(current, node.id)];
        if (from) {
          const inX = node.x - from.x;
          const inZ = node.z - from.z;
          const outX = far.x - node.x;
          const outZ = far.z - node.z;
          if ((inX * outX + inZ * outZ) / ((Math.hypot(inX, inZ) || 1) * (Math.hypot(outX, outZ) || 1)) > 0.7) weight *= 1.5;
        }
      }
      if (far && nearestActor(far.x, far.z).distance > DESPAWN_RANGE - 25) weight *= 0.15;
      total += weight;
      return weight;
    });
    let roll = random() * total;
    let chosen = choices[0] ?? -1;
    for (const [index, id] of choices.entries()) {
      roll -= weights[index] ?? 0;
      if (roll <= 0) {
        chosen = id;
        break;
      }
    }
    const edge = graph.edges[chosen];
    if (!edge) return;
    if (random() < 0.08 && !ped.police) {
      ped.mode = ped.look.item === 'phone' || random() < 0.35 ? 'phone' : 'idle';
      ped.until = world.now + 2500 + random() * 7000;
    }
    if (edge.cross) {
      ped.next = edge.id;
      ped.toNode = node.id;
      return;
    }
    startEdge(ped, edge, otherEnd(edge, node.id));
  };

  const move = (ped: Ped, tx: number, tz: number, speed: number, dt: number): boolean => {
    let dx = tx - ped.x;
    let dz = tz - ped.z;
    const distance = Math.hypot(dx, dz);
    let wantX = distance > 0.05 ? (dx / distance) * speed : 0;
    let wantZ = distance > 0.05 ? (dz / distance) * speed : 0;
    if (distance < speed * dt) {
      wantX = dx / Math.max(dt, 1e-3);
      wantZ = dz / Math.max(dt, 1e-3);
    }
    let pushX = 0;
    let pushZ = 0;
    for (const other of world.peds.values()) {
      if (other === ped || other.job === 'down' || other.car >= 0) continue;
      dx = ped.x - other.x;
      dz = ped.z - other.z;
      if (Math.abs(dx) > 1.3 || Math.abs(dz) > 1.3) continue;
      const away = Math.hypot(dx, dz);
      if (away < 1.1 && away > 1e-3) {
        const strength = (1.1 - away) * 2.4;
        pushX += (dx / away) * strength;
        pushZ += (dz / away) * strength;
        if (speed > 0.2) {
          const side = (ped.id - other.id) % 2 === 0 ? 1 : -1;
          pushX += (-wantZ / speed) * strength * 0.5 * side;
          pushZ += (wantX / speed) * strength * 0.5 * side;
        }
      }
    }
    for (const actor of world.actors) {
      if (actor.car || Math.abs(actor.y - ped.y) > 2) continue;
      dx = ped.x - actor.x;
      dz = ped.z - actor.z;
      if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6) continue;
      const away = Math.hypot(dx, dz);
      if (away < 1.4 && away > 1e-3) {
        pushX += (dx / away) * (1.4 - away) * 4;
        pushZ += (dz / away) * (1.4 - away) * 4;
        if (away < 0.95 && world.now - ped.bumpedAt > 4000 && !ped.police) {
          ped.bumpedAt = world.now;
          ped.flinch = 1;
        }
      }
    }
    wantX += pushX;
    wantZ += pushZ;
    const blend = Math.min(1, dt * (speed > 3 ? 8 : 5));
    ped.vx += (wantX - ped.vx) * blend;
    ped.vz += (wantZ - ped.vz) * blend;
    let x = ped.x + ped.vx * dt;
    let z = ped.z + ped.vz * dt;
    let blocked = false;
    if (speed > 2.5 || world.frame - ped.collideAt >= 3 || pushX !== 0 || pushZ !== 0) {
      ped.collideAt = world.frame;
      const placed = ctx.world.collide(x, z, PED_RADIUS * 0.85, { y: ped.y, skipVehicle: `npc:${ped.id}` });
      blocked = placed.hit && Math.hypot(placed.x - x, placed.z - z) > 0.02;
      x = placed.x;
      z = placed.z;
    }
    ped.speed = Math.hypot(x - ped.x, z - ped.z) / Math.max(dt, 1e-3);
    ped.x = x;
    ped.z = z;
    const floor = ctx.world.floorAt(x, z, ped.y + 0.3);
    ped.y += (floor - ped.y) * Math.min(1, dt * 14);
    if (Math.hypot(ped.vx, ped.vz) > 0.25) {
      const heading = Math.atan2(-ped.vx, -ped.vz);
      ped.yaw += angleDelta(ped.yaw, heading) * Math.min(1, dt * (speed > 3 ? 10 : 6));
    }
    return blocked;
  };

  const stroll = (ped: Ped, dt: number): void => {
    if (ped.mode === 'idle' || ped.mode === 'phone') {
      ped.vx *= 0.8;
      ped.vz *= 0.8;
      ped.speed = 0;
      if (world.now < ped.until) return;
      ped.mode = 'walk';
    }
    if (ped.next >= 0) {
      const crossing = graph.edges[ped.next];
      if (!crossing) {
        ped.next = -1;
        return;
      }
      const node = graph.nodes[ped.toNode];
      if (node && Math.hypot(node.x - ped.x, node.z - ped.z) > 1.2) {
        move(ped, node.x + crossing.ox * ped.lat * 0.3, node.z + crossing.oz * ped.lat * 0.3, ped.pace, dt);
        ped.mode = 'walk';
        return;
      }
      if (!canCross(crossing, ped)) {
        ped.mode = 'wait';
        move(ped, ped.x, ped.z, 0, dt);
        ped.speed = 0;
        const far = graph.nodes[otherEnd(crossing, ped.toNode)];
        if (far) ped.yaw += angleDelta(ped.yaw, Math.atan2(-(far.x - ped.x), -(far.z - ped.z))) * Math.min(1, dt * 3);
        return;
      }
      startEdge(ped, crossing, otherEnd(crossing, ped.toNode));
      ped.mode = 'walk';
    }
    const edge = graph.edges[ped.edge];
    const node = graph.nodes[ped.toNode];
    if (!edge || !node) {
      relocate(ped);
      return;
    }
    ped.mode = 'walk';
    if (ped.job === 'door') {
      const away = Math.hypot(ped.fromX - ped.x, ped.fromZ - ped.z);
      if (away < (ped.aux > 0 ? 1.4 : 0.55)) {
        if (ped.aux > 0) {
          ped.job = 'stroll';
          ped.aux = 0;
          ped.mode = random() < 0.4 ? 'phone' : 'idle';
          ped.until = world.now + 3500 + random() * 5000;
          ped.yaw = Math.atan2(-(ped.fromX - ped.x), -(ped.fromZ - ped.z));
          return;
        }
        remove(ped);
        return;
      }
      move(ped, ped.fromX, ped.fromZ, ped.pace, dt);
      return;
    }
    const tx = node.x + edge.ox * ped.lat;
    const tz = node.z + edge.oz * ped.lat;
    if (Math.hypot(tx - ped.x, tz - ped.z) < 0.7) {
      arrive(ped);
      return;
    }
    const pace = ped.pace * (edge.sand ? 0.8 : 1) * (edge.cross ? 1.15 : 1) * (ped.scared > world.now ? 1.5 : 1);
    move(ped, tx, tz, pace, dt);
  };

  const flee = (ped: Ped, dt: number): void => {
    if (world.now > ped.until) {
      ped.job = 'stroll';
      ped.mode = 'walk';
      ped.scared = world.now + 12000;
      relocate(ped);
      return;
    }
    let dx = ped.x - ped.fromX;
    let dz = ped.z - ped.fromZ;
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const turn = ped.aux;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const fx = dx * cos - dz * sin;
    const fz = dx * sin + dz * cos;
    ped.mode = 'run';
    const blocked = move(ped, ped.x + fx * 6, ped.z + fz * 6, ped.pace * 3.6, dt);
    if (blocked) ped.aux += (ped.id % 2 === 0 ? 1 : -1) * dt * 2.4;
    else ped.aux *= 1 - Math.min(1, dt * 0.6);
    if (ped.x > 166) ped.aux += dt * 3;
  };

  const fly = (ped: Ped, dt: number): void => {
    ped.vy -= GRAVITY * dt;
    ped.x += ped.vx * dt;
    ped.z += ped.vz * dt;
    ped.y += ped.vy * dt;
    ped.fallSpin += dt * 7.5;
    const placed = ctx.world.collide(ped.x, ped.z, PED_RADIUS * 0.8, { y: ped.y, vehicles: false });
    if (placed.hit) {
      ped.vx *= -0.3;
      ped.vz *= -0.3;
    }
    ped.x = placed.x;
    ped.z = placed.z;
    const floor = ctx.world.floorAt(ped.x, ped.z, ped.y + 0.4);
    if (ped.y <= floor && ped.vy < 0) {
      ped.y = floor;
      ped.vy = 0;
      ped.vx *= 0.3;
      ped.vz *= 0.3;
      ped.mode = 'down';
      ped.fallSpin = 0;
      ped.fall = 1;
      ctx.audio.play('bump', { position: { x: ped.x, y: ped.y + 0.3, z: ped.z }, volume: 0.7 });
    }
    ped.speed = Math.hypot(ped.vx, ped.vz);
  };

  const lie = (ped: Ped, dt: number): void => {
    ped.vx *= Math.max(0, 1 - dt * 4);
    ped.vz *= Math.max(0, 1 - dt * 4);
    ped.x += ped.vx * dt;
    ped.z += ped.vz * dt;
    ped.speed = 0;
    ped.y += (ctx.world.floorAt(ped.x, ped.z, ped.y + 0.3) - ped.y) * Math.min(1, dt * 8);
  };

  const knock = (ped: Ped, source: DamageSource): void => {
    ped.alive = false;
    ped.hp = 0;
    ped.job = 'down';
    ped.downAt = world.now;
    ped.next = -1;
    const fromX = source.from?.x ?? ped.x - Math.sin(ped.yaw);
    const fromZ = source.from?.z ?? ped.z - Math.cos(ped.yaw);
    const dx = ped.x - fromX;
    const dz = ped.z - fromZ;
    const length = Math.hypot(dx, dz) || 1;
    ped.yaw = Math.atan2(dx / length, dz / length);
    if (source.weapon === 'car' || source.weapon === 'explosion' || source.weapon === 'grenade' || source.weapon === 'rocket') {
      const power = source.weapon === 'car' ? 7.5 : 9;
      ped.mode = 'fly';
      ped.vx = (dx / length) * power;
      ped.vz = (dz / length) * power;
      ped.vy = source.weapon === 'car' ? 5.5 : 7;
      ped.y += 0.05;
    } else {
      ped.mode = 'down';
      ped.vx = (dx / length) * 1.6;
      ped.vz = (dz / length) * 1.6;
    }
    for (const listener of knockListeners) listener(ped, source);
    panic(ped.x, ped.z, 26, 1);
  };

  const hurt = (ped: Ped, amount: number, source: DamageSource): void => {
    if (!ped.alive) return;
    ped.hp -= amount;
    ped.flinch = 1;
    if (ped.hp <= 0) {
      knock(ped, source);
      return;
    }
    const fromX = source.from?.x ?? ped.x;
    const fromZ = source.from?.z ?? ped.z;
    if (ped.police) {
      if (source.by && world.actors.some((actor) => actor.id === source.by)) {
        ped.target = source.by;
        if (ped.job !== 'chase') ped.job = 'chase';
      }
      return;
    }
    ped.mode = 'hurt';
    ped.job = 'flee';
    ped.fromX = fromX;
    ped.fromZ = fromZ;
    ped.aux = (random() - 0.5) * 1.2;
    ped.until = world.now + 9000 + random() * 5000;
    panic(ped.x, ped.z, 18, 0.8);
  };

  const panic = (x: number, z: number, radius: number, strength: number): void => {
    let screamed = false;
    for (const ped of world.peds.values()) {
      if (ped.police || !ped.alive || ped.car >= 0) continue;
      const away = Math.hypot(ped.x - x, ped.z - z);
      if (away > radius) continue;
      if (ped.job === 'flee' && world.now < ped.until - 4000) continue;
      if (ped.job === 'down') continue;
      if (away < 7 && random() < 0.35 * strength && ped.job !== 'cower') {
        ped.job = 'cower';
        ped.mode = 'cower';
        ped.until = world.now + 2500 + random() * 3500;
        ped.fromX = x;
        ped.fromZ = z;
      } else {
        ped.job = 'flee';
        ped.fromX = x;
        ped.fromZ = z;
        ped.aux = (random() - 0.5) * 1.4;
        ped.until = world.now + 6500 + random() * 6500;
      }
      ped.next = -1;
      if (!screamed && away < radius * 0.8) {
        screamed = true;
      }
    }
  };

  const threatened = (ped: Ped): boolean => {
    if (world.now < ped.scared) return false;
    for (const actor of world.actors) {
      if (!actor.aiming || actor.car || !actor.alive) continue;
      const dx = ped.x - actor.x;
      const dz = ped.z - actor.z;
      if (Math.abs(dx) > 16 || Math.abs(dz) > 16 || Math.abs(ped.y - actor.y) > 2) continue;
      const fx = -Math.sin(actor.yaw);
      const fz = -Math.cos(actor.yaw);
      const along = dx * fx + dz * fz;
      const side = Math.abs(dx * -fz + dz * fx);
      if (along < 1 || along > 15 || side > 1.1 + along * 0.06) continue;
      ped.scared = world.now + 9000;
      ped.next = -1;
      ped.fromX = actor.x;
      ped.fromZ = actor.z;
      if (random() < 0.55) {
        ped.job = 'cower';
        ped.mode = 'cower';
        ped.until = world.now + 3000 + random() * 2500;
      } else {
        ped.job = 'flee';
        ped.mode = 'run';
        ped.aux = (random() - 0.5) * 1.2;
        ped.until = world.now + 6000 + random() * 4000;
      }
      return true;
    }
    return false;
  };

  const dodge = (ped: Ped): void => {
    if ((ped.job === 'stroll' || ped.job === 'rest') && threatened(ped)) return;
    for (const actor of world.actors) {
      if (!actor.car) continue;
      const speed = Math.hypot(actor.vx, actor.vz);
      if (speed < 7) continue;
      const dx = ped.x - actor.x;
      const dz = ped.z - actor.z;
      if (Math.abs(dx) > 18 || Math.abs(dz) > 18) continue;
      const fx = actor.vx / speed;
      const fz = actor.vz / speed;
      const ahead = dx * fx + dz * fz;
      const side = dx * -fz + dz * fx;
      if (ahead < 0 || ahead > 6 + speed * 0.9 || Math.abs(side) > 2.6) continue;
      ped.job = 'flee';
      ped.mode = 'run';
      ped.next = -1;
      const away = side >= 0 ? 1 : -1;
      ped.fromX = ped.x - -fz * away * 4 - fx * 2;
      ped.fromZ = ped.z - fx * away * 4 - fz * 2;
      ped.aux = 0;
      ped.until = world.now + 3500 + random() * 3000;
      return;
    }
  };

  const step = (frameDt: number): void => {
    for (const ped of world.peds.values()) {
      let nearest = Infinity;
      for (const actor of world.actors) nearest = Math.min(nearest, Math.abs(actor.x - ped.x) + Math.abs(actor.z - ped.z));
      ped.lag += frameDt;
      if (nearest > 60 && ped.job === 'stroll' && (world.frame + ped.id) % 3 !== 0) continue;
      const dt = Math.min(0.25, ped.lag);
      ped.lag = 0;
      ped.flinch = Math.max(0, ped.flinch - dt * 3);
      if (ped.car >= 0) continue;
      if (!ped.police && ped.alive && ped.job !== 'down' && ped.job !== 'cower' && (world.frame + ped.id) % 4 === 0) dodge(ped);
      if (ped.job === 'down') {
        if (ped.mode === 'fly') fly(ped, dt);
        else lie(ped, dt);
        ped.fall = Math.min(1, ped.fall + dt * 3.2);
        continue;
      }
      if (ped.police && ped.job !== 'stroll') continue;
      if (ped.job === 'cower') {
        ped.mode = 'cower';
        ped.speed = 0;
        const toward = Math.atan2(-(ped.fromX - ped.x), -(ped.fromZ - ped.z));
        ped.yaw += angleDelta(ped.yaw, toward + Math.PI) * Math.min(1, dt * 4);
        if (world.now > ped.until) {
          ped.job = 'flee';
          ped.until = world.now + 5000 + random() * 4000;
        }
        continue;
      }
      if (ped.job === 'flee') {
        if (ped.mode === 'hurt' && ped.flinch > 0.4) {
          move(ped, ped.x, ped.z, 0, dt);
          continue;
        }
        flee(ped, dt);
        continue;
      }
      if (ped.job === 'rest') {
        ped.speed = 0;
        continue;
      }
      stroll(ped, dt);
    }
  };

  return {
    spawn,
    remove,
    populate,
    step,
    move,
    panic,
    hurt,
    relocate,
    onKnock: (listener) => {
      knockListeners.push(listener);
    },
  };
}
