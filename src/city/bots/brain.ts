import { raycast, type CollisionWorld } from '../sim/collision';
import { recoilAt, type ShotTarget } from '../sim/combat';
import type { InputFrame } from '../sim/input';
import { eyeHeight } from '../sim/movement';
import { hash32, sequence } from '../sim/random';
import type { PlayerSim } from '../sim/state';
import { clampPitch, cosTurn, fromRadians, sinTurn, wrapTurn } from '../sim/trig';
import { weaponIn } from '../weapons/specs';
import type { MapData } from '../world/saltworks';
import type { Navigation, Point } from './navigation';
import type { Difficulty } from './roster';
import { distance, inputFrame, relative, steering } from './steering';

const SKILL = {
  Easy: { delay: 36, burst: 4, error: 640, lag: 0.12, control: 0.58, head: 0.04 },
  Normal: { delay: 21, burst: 6, error: 335, lag: 0.22, control: 0.74, head: 0.09 },
  Hard: { delay: 12, burst: 7, error: 165, lag: 0.37, control: 0.92, head: 0.16 },
};

type State = 'roam' | 'investigate' | 'engage' | 'retreat' | 'reload' | 'recover';
const PERIOD = 5;

function clear(world: CollisionWorld, from: Point, to: Point): boolean {
  return !raycast(world, from.x, from.y, from.z, to.x - from.x, to.y - from.y, to.z - from.z, 1);
}

function turn(delta: number, gain: number): number {
  return Math.max(-750, Math.min(750, delta * gain));
}

export function createBrain(map: MapData, world: CollisionWorld, nav: Navigation, seed: number, slot: number, difficulty: Difficulty) {
  const skill = SKILL[difficulty];
  const random = sequence(hash32(seed, slot, 8723));
  const places = [...map.regions.map(({ x, z }) => ({ x, y: 0, z })), ...map.markers];
  const path = steering();
  let state: State = 'roam';
  let life = 0;
  let target: string | null = null;
  let aim: Point | null = null;
  let interest: Point | null = null;
  let heardUntil = 0;
  let hidingUntil = 0;
  let acquired = 0;
  let strafe = 1;
  let changeSide = 0;
  let errorX = 0;
  let errorY = 0;
  let high = false;
  let anchor: Point = { x: 0, y: 0, z: 0 };
  let movedAt = 0;
  let escapeUntil = 0;
  let escapeYaw = 0;
  let retry = 0;

  function hear(pos: Point, tick: number): void {
    if (target || tick < heardUntil - 135) return;
    interest = { x: pos.x, y: pos.y, z: pos.z };
    heardUntil = tick + 180;
  }

  function cover(sim: PlayerSim, threat: Point): Point {
    const away = fromRadians(Math.atan2(sim.x - threat.x, sim.z - threat.z));
    let fallback: Point = sim;
    for (let i = 0; i < 18; i++) {
      const angle = away + (random() - 0.5) * 38000;
      const radius = 3 + i * 0.55;
      const point = nav.snap({ x: sim.x + sinTurn(angle) * radius, y: sim.y, z: sim.z + cosTurn(angle) * radius });
      if (!point || Math.abs(point.y - sim.y) > 0.6) continue;
      if (fallback === sim) fallback = point;
      if (!clear(world, threat, { ...point, y: point.y + 1.5 })) return point;
    }
    return fallback;
  }

  function decide(sim: PlayerSim, tick: number, candidates: ShotTarget[]): void {
    const eye = { x: sim.x, y: sim.y + eyeHeight(sim.duck), z: sim.z };
    let best = 52;
    let seen: ShotTarget | null = null;
    let exposedHead = false;
    for (const candidate of candidates) {
      const p = candidate.pose;
      const d = distance(p, sim);
      const score = d * (target === candidate.id ? 0.68 : 1);
      if (score >= best || (d > 5 && target !== candidate.id && (sim.x - p.x) * sinTurn(sim.yaw) + (sim.z - p.z) * cosTurn(sim.yaw) < d * 0.26)) continue;
      const head = { x: p.x, y: p.y + eyeHeight(p.duck), z: p.z };
      const body = clear(world, eye, { ...head, y: head.y - 0.37 });
      if (!body && !clear(world, eye, head)) continue;
      best = score;
      seen = candidate;
      exposedHead = !body;
    }

    if (seen) {
      if (seen.id !== target) {
        acquired = tick;
        changeSide = tick;
        high = random() < skill.head;
      }
      target = seen.id;
      const p = seen.pose;
      aim = { x: p.x, y: p.y + eyeHeight(p.duck) - (high || exposedHead ? 0 : 0.53), z: p.z };
      interest = { x: p.x, y: p.y, z: p.z };
      heardUntil = tick + 150;
      const error = skill.error * (0.44 + Math.max(0, 1 - (tick - acquired) / 72));
      errorX = (2 * random() - 1) * error;
      errorY = (2 * random() - 1) * error * 0.56;
      if (changeSide <= tick) {
        changeSide = tick + 32 + Math.floor(random() * 50);
        strafe *= -1;
      }
    } else {
      target = null;
      aim = null;
      if (tick > heardUntil) interest = null;
    }

    if (distance(sim, anchor) > 0.85) {
      anchor = { x: sim.x, y: sim.y, z: sim.z };
      movedAt = tick;
    }
    if (sim.reloadUntil) movedAt = tick;
    if (tick - movedAt > 95) {
      state = 'recover';
      escapeUntil = tick + 28;
      escapeYaw = wrapTurn(sim.yaw + 20000 + random() * 25536);
      path.set([]);
      interest = null;
      movedAt = tick;
    }
    if (tick < escapeUntil) return;
    const ammo = sim.ammo[sim.slot];
    const low = ammo.reserve > 0 && ammo.mag <= (sim.slot === 1 ? 7 : 3);
    if (seen && tick >= hidingUntil && (low || sim.reloadUntil || sim.health <= 30)) {
      hidingUntil = tick + 100;
      const p = seen.pose;
      path.set(nav.route(sim, cover(sim, { x: p.x, y: p.y + eyeHeight(p.duck), z: p.z })));
    }
    if (tick < hidingUntil || sim.reloadUntil) {
      state = sim.reloadUntil ? 'reload' : 'retreat';
      return;
    }
    if (aim) {
      state = 'engage';
      path.set([]);
      return;
    }
    if (interest && (state !== 'investigate' || tick >= retry)) {
      path.set(nav.route(sim, interest));
      retry = tick + 60;
      state = 'investigate';
    }
    if (path.done()) {
      interest = null;
      state = 'roam';
      path.set(nav.route(sim, places[Math.floor(random() * places.length)]!));
    }
  }

  function frame(sim: PlayerSim, tick: number, targets: () => ShotTarget[]): InputFrame {
    if (life !== sim.life) {
      life = sim.life;
      target = aim = interest = null;
      state = 'roam';
      hidingUntil = escapeUntil = movedAt = Math.max(0, tick);
      anchor = { x: sim.x, y: sim.y, z: sim.z };
      path.set([]);
    }
    if (sim.alive && tick >= 0 && (tick + slot) % PERIOD === 0) decide(sim, tick, targets());
    const move = path.follow(sim);
    const ammo = sim.ammo[sim.slot];
    const slotWanted = sim.ammo[1].mag + sim.ammo[1].reserve > 0 ? 1 : 2;
    const needsReload = ammo.reserve > 0 && ammo.mag <= (sim.slot === 1 ? 7 : 3) && !sim.reloadUntil;
    const reload = needsReload && (!aim || (state === 'retreat' && (path.done() || tick >= hidingUntil - 15)));
    let yaw = sim.yaw;
    let pitch = sim.pitch;
    let fire = false;
    if (state === 'recover') {
      move.dx = -sinTurn(escapeYaw);
      move.dz = -cosTurn(escapeYaw);
      move.jump = sim.grounded && tick >= escapeUntil - 17;
    }
    if (aim) {
      const dx = aim.x - sim.x;
      const dz = aim.z - sim.z;
      const range = Math.hypot(dx, dz);
      const [up, side] = recoilAt(weaponIn(sim.slot), sim.spray);
      const desiredYaw = fromRadians(Math.atan2(-dx, -dz)) + side * skill.control + errorX;
      const desiredPitch = fromRadians(Math.atan2(aim.y - sim.y - eyeHeight(sim.duck), range)) - up * skill.control + errorY;
      const delta = wrapTurn(desiredYaw - yaw + 32768) - 32768;
      yaw = wrapTurn(yaw + turn(delta, skill.lag));
      pitch = clampPitch(pitch + turn(desiredPitch - pitch, skill.lag));
      fire = tick >= acquired + skill.delay && Math.abs(delta) < 1200 && Math.abs(desiredPitch - pitch) < 900 && !needsReload && sim.spray < skill.burst;
      if (state === 'engage') {
        const advance = range > 18 ? 0.7 : range < 5 ? -0.7 : 0;
        move.dx = strafe * dz + advance * dx;
        move.dz = -strafe * dx + advance * dz;
      }
    } else if (move.dx || move.dz) {
      const heading = fromRadians(Math.atan2(-move.dx, -move.dz));
      yaw = wrapTurn(yaw + turn(wrapTurn(heading - yaw + 32768) - 32768, 0.16));
      pitch = clampPitch(pitch * 0.85);
    }
    const walk = state === 'engage' || (state === 'investigate' && !!interest && distance(sim, interest) < 7);
    return inputFrame(tick, slotWanted, yaw, pitch, {
      ...relative(move.dx, move.dz, yaw),
      jump: move.jump,
      crouch: move.crouch || (state === 'reload' && path.done()),
      walk,
      sprint: !walk && !aim && !move.crouch && !move.jump && !sim.reloadUntil,
      aim: !!aim,
      fire,
      reload,
    });
  }

  return { frame, hear, status: () => ({ state, target }) };
}
