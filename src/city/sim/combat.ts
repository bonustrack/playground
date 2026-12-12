import { weaponIn, type HitPart, type WeaponSpec } from '../weapons/specs';
import { raycast, type CollisionWorld } from './collision';
import { traceBody, type Pose } from './hitboxes';
import { isHeld, isPressed, type InputFrame } from './input';
import { eyeHeight, RUN_SPEED, WALK_SPEED } from './movement';
import { hash32, sequence } from './random';
import type { PlayerSim, WeaponSlot } from './state';
import { cosTurn, directionOf, sinTurn, TURN, type Direction } from './trig';

export interface Shot {
  seq: number;
  slot: WeaponSlot;
  ox: number;
  oy: number;
  oz: number;
  dir: Direction;
  yaw: number;
  pitch: number;
}

export interface WeaponEvents {
  shots: Shot[];
  reloadStarted: boolean;
  reloaded: boolean;
  switched: boolean;
  dry: boolean;
}

export interface ShotTarget {
  id: string;
  pose: Pose;
}

export interface ShotResult {
  t: number;
  x: number;
  y: number;
  z: number;
  target: string | null;
  part: HitPart | null;
  normalAxis: 0 | 1 | 2;
  normalSign: number;
  surface: string;
}

const SPRAY_RESET_TICKS = 30;
const RADIANS_TO_TURN = TURN / (Math.PI * 2);

export function refill(player: PlayerSim): void {
  for (const slot of [1, 2] as const) {
    const spec = weaponIn(slot);
    player.ammo[slot] = { mag: spec.capacity, reserve: spec.reserve };
  }
}

export function inaccuracy(player: PlayerSim, spec: WeaponSpec, aiming: boolean, walking: boolean): number {
  const profile = spec.accuracy;
  const speed = Math.sqrt(player.vx * player.vx + player.vz * player.vz);
  let scale = 1;
  if (!player.grounded) scale = profile.airMultiplier;
  else if (player.sprinting) scale = profile.runMultiplier * 1.55;
  else if (speed > WALK_SPEED * 1.1) {
    const run = Math.min(1, (speed - WALK_SPEED * 1.1) / (RUN_SPEED - WALK_SPEED * 1.1));
    scale = profile.walkMultiplier + (profile.runMultiplier - profile.walkMultiplier) * run;
  } else if (speed > 0.4 && !walking) scale = profile.walkMultiplier;
  else if (speed > 0.4) scale = 1 + (profile.walkMultiplier - 1) * 0.5;
  if (player.crouched && player.grounded) scale *= profile.crouchMultiplier;
  if (aiming) scale *= profile.aimMultiplier;
  const bloom = Math.min(profile.bloomLimit, Math.max(0, player.spray - 1) * profile.bloomPerShot);
  return profile.stationary * scale + bloom;
}

export function recoilAt(spec: WeaponSpec, spray: number): readonly [number, number] {
  const index = Math.max(0, Math.min(spec.recoil.length - 1, spray));
  return spec.recoil[index] ?? [0, 0];
}

export function stepWeapon(
  player: PlayerSim,
  frame: InputFrame,
  tick: number,
  seed: number,
  rosterSlot: number,
  frozen: boolean,
): WeaponEvents {
  const events: WeaponEvents = { shots: [], reloadStarted: false, reloaded: false, switched: false, dry: false };
  if (!player.alive) return events;
  if (tick - player.lastShotTick > SPRAY_RESET_TICKS) player.spray = 0;
  const wanted = frame.slot === 1 || frame.slot === 2 ? frame.slot : player.slot;
  if (wanted !== player.slot) {
    player.slot = wanted;
    player.switchUntil = tick + weaponIn(wanted).equipTicks;
    player.reloadUntil = 0;
    player.spray = 0;
    events.switched = true;
  }
  const spec = weaponIn(player.slot);
  const ammo = player.ammo[player.slot];
  if (player.reloadUntil > 0 && tick >= player.reloadUntil) {
    const moved = Math.min(spec.capacity - ammo.mag, ammo.reserve);
    ammo.mag += moved;
    ammo.reserve -= moved;
    player.reloadUntil = 0;
    events.reloaded = true;
  }
  const busy = tick < player.switchUntil || player.reloadUntil > 0;
  if (!busy && !frozen && isPressed(frame, 'reload') && ammo.mag < spec.capacity && ammo.reserve > 0) {
    player.queuedFire = false;
    player.reloadUntil = tick + spec.reloadTicks;
    player.spray = 0;
    events.reloadStarted = true;
    return events;
  }
  const trigger = player.queuedFire || isPressed(frame, 'fire') || (spec.automatic && isHeld(frame, 'fire'));
  player.queuedFire = !busy && !frozen && trigger && tick < player.sprintOutUntil;
  if (player.queuedFire) return events;
  if (frozen || busy || !trigger || tick < player.nextFireTick) return events;
  if (ammo.mag <= 0) {
    if (isPressed(frame, 'fire')) events.dry = true;
    if (ammo.reserve > 0) {
      player.reloadUntil = tick + spec.reloadTicks;
      events.reloadStarted = true;
    }
    player.nextFireTick = tick + spec.fireIntervalTicks;
    return events;
  }
  ammo.mag -= 1;
  player.shotSeq += 1;
  player.nextFireTick = tick + spec.fireIntervalTicks;
  const aiming = isHeld(frame, 'alt');
  const spread = inaccuracy(player, spec, aiming, isHeld(frame, 'walk'));
  const random = sequence(hash32(seed, rosterSlot, player.life, player.slot, player.shotSeq));
  const angle = Math.floor(random() * TURN);
  const radius = random() * spread * RADIANS_TO_TURN;
  const [kickPitch, kickYaw] = recoilAt(spec, player.spray);
  const yaw = Math.round(player.yaw - kickYaw + cosTurn(angle) * radius);
  const pitch = Math.round(player.pitch + kickPitch + sinTurn(angle) * radius);
  const dir = directionOf(yaw, pitch, { x: 0, y: 0, z: 0 });
  player.spray += 1;
  player.lastShotTick = tick;
  events.shots.push({ seq: player.shotSeq, slot: player.slot, ox: player.x, oy: player.y + eyeHeight(player.duck), oz: player.z, dir, yaw, pitch });
  if (ammo.mag === 0 && ammo.reserve > 0) {
    player.reloadUntil = tick + spec.reloadTicks + spec.fireIntervalTicks;
    events.reloadStarted = true;
  }
  return events;
}

export function traceShot(world: CollisionWorld, shot: Shot, targets: readonly ShotTarget[]): ShotResult {
  const spec = weaponIn(shot.slot);
  const { dir } = shot;
  const wall = raycast(world, shot.ox, shot.oy, shot.oz, dir.x, dir.y, dir.z, spec.range);
  let limit = wall ? wall.t : spec.range;
  let target: string | null = null;
  let part: HitPart | null = null;
  for (const candidate of targets) {
    const hit = traceBody(candidate.pose, shot.ox, shot.oy, shot.oz, dir.x, dir.y, dir.z, limit);
    if (hit && hit.t < limit) {
      limit = hit.t;
      target = candidate.id;
      part = hit.part;
    }
  }
  return {
    t: limit,
    x: shot.ox + dir.x * limit,
    y: shot.oy + dir.y * limit,
    z: shot.oz + dir.z * limit,
    target,
    part,
    normalAxis: wall && !target ? wall.axis : 1,
    normalSign: wall && !target ? wall.sign : 0,
    surface: target ? 'flesh' : (wall?.box.surface ?? 'none'),
  };
}
