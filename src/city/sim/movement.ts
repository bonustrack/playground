import { hullBlocked, sweep, type CollisionWorld, type Hull } from './collision';
import { isHeld, isPressed, MOVE_MAX, type InputFrame } from './input';
import type { PlayerSim } from './state';
import { quantize, TICK_SECONDS } from './tick';
import { clampPitch, cosTurn, sinTurn, wrapTurn } from './trig';

export const STAND_HEIGHT = 1.8;
export const CROUCH_HEIGHT = 1.22;
export const HULL_HALF = 0.32;
export const EYE_STAND = 1.66;
export const EYE_CROUCH = 1.08;
export const RUN_SPEED = 4.8;
export const SPRINT_SPEED = 6.2;
export const WALK_SPEED = 2.1;
export const CROUCH_SPEED = 1.8;
export const DUCK_TICKS = 8;
export const STEP_HEIGHT = 0.32;

const ACCELERATE = 7;
const FRICTION = 5.2;
const STOP_SPEED = 2;
const AIR_ACCELERATE = 12;
const AIR_WISH_CAP = 0.76;
const GRAVITY = 20;
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * 0.85);
const MAX_FALL = 40;
const GROUND_PROBE = 0.03;
const STRIDE = 2.6;

export interface MoveEvents {
  jumped: boolean;
  landed: number;
  step: boolean;
}

function heightOf(player: PlayerSim): number {
  return player.crouched ? CROUCH_HEIGHT : STAND_HEIGHT;
}

export function eyeHeight(duck: number): number {
  const amount = Math.max(0, Math.min(DUCK_TICKS, duck)) / DUCK_TICKS;
  return EYE_STAND + (EYE_CROUCH - EYE_STAND) * amount;
}

function hullOf(player: PlayerSim, height = heightOf(player)): Hull {
  return { x: player.x, y: player.y, z: player.z, half: HULL_HALF, height };
}

function onGround(world: CollisionWorld, player: PlayerSim): boolean {
  return sweep(world, hullOf(player), 1, -GROUND_PROBE) > -GROUND_PROBE + 1e-6;
}

function slide(world: CollisionWorld, player: PlayerSim, dx: number, dz: number): { x: number; z: number; blockedX: boolean; blockedZ: boolean } {
  const hull = hullOf(player);
  const movedX = sweep(world, hull, 0, dx);
  hull.x += movedX;
  const movedZ = sweep(world, hull, 2, dz);
  hull.z += movedZ;
  return { x: hull.x, z: hull.z, blockedX: Math.abs(movedX - dx) > 1e-6, blockedZ: Math.abs(movedZ - dz) > 1e-6 };
}

function moveHorizontal(world: CollisionWorld, player: PlayerSim, dx: number, dz: number, canStep: boolean): void {
  const plain = slide(world, player, dx, dz);
  if (!canStep || (!plain.blockedX && !plain.blockedZ)) {
    if (plain.blockedX) player.vx = 0;
    if (plain.blockedZ) player.vz = 0;
    player.x = plain.x;
    player.z = plain.z;
    return;
  }
  const up = sweep(world, hullOf(player), 1, STEP_HEIGHT);
  const raised = { ...player, y: player.y + up };
  const stepped = slide(world, raised, dx, dz);
  const landed = { ...raised, x: stepped.x, z: stepped.z };
  const down = sweep(world, hullOf(landed), 1, -(up + GROUND_PROBE));
  const supported = down > -(up + GROUND_PROBE) + 1e-6;
  const plainDistance = (plain.x - player.x) ** 2 + (plain.z - player.z) ** 2;
  const stepDistance = (stepped.x - player.x) ** 2 + (stepped.z - player.z) ** 2;
  if (supported && stepDistance > plainDistance + 1e-8) {
    player.x = stepped.x;
    player.z = stepped.z;
    player.y = landed.y + down;
    if (stepped.blockedX) player.vx = 0;
    if (stepped.blockedZ) player.vz = 0;
    return;
  }
  if (plain.blockedX) player.vx = 0;
  if (plain.blockedZ) player.vz = 0;
  player.x = plain.x;
  player.z = plain.z;
}

function friction(player: PlayerSim): void {
  const speed = Math.sqrt(player.vx * player.vx + player.vz * player.vz);
  if (speed < 0.01) {
    player.vx = 0;
    player.vz = 0;
    return;
  }
  const control = speed < STOP_SPEED ? STOP_SPEED : speed;
  const next = Math.max(0, speed - control * FRICTION * TICK_SECONDS);
  player.vx *= next / speed;
  player.vz *= next / speed;
}

function accelerate(player: PlayerSim, wishX: number, wishZ: number, wishSpeed: number, rate: number, cap: number): void {
  const capped = Math.min(wishSpeed, cap);
  const current = player.vx * wishX + player.vz * wishZ;
  const add = capped - current;
  if (add <= 0) return;
  const gain = Math.min(add, rate * TICK_SECONDS * wishSpeed);
  player.vx += gain * wishX;
  player.vz += gain * wishZ;
}

function updateCrouch(world: CollisionWorld, player: PlayerSim, wants: boolean): void {
  if (wants && !player.crouched) {
    if (!player.grounded) player.y += STAND_HEIGHT - CROUCH_HEIGHT;
    player.crouched = true;
  } else if (!wants && player.crouched) {
    if (!player.grounded) {
      const lowered = { ...player, y: player.y - (STAND_HEIGHT - CROUCH_HEIGHT) };
      if (!hullBlocked(world, hullOf(lowered, STAND_HEIGHT))) {
        player.y = lowered.y;
        player.crouched = false;
      } else if (!hullBlocked(world, hullOf(player, STAND_HEIGHT))) player.crouched = false;
    } else if (!hullBlocked(world, hullOf(player, STAND_HEIGHT))) player.crouched = false;
  }
  player.duck = player.crouched ? Math.min(DUCK_TICKS, player.duck + 1) : Math.max(0, player.duck - 1);
}

function maxSpeed(player: PlayerSim, frame: InputFrame, weaponSpeed: number): number {
  const base = player.crouched ? CROUCH_SPEED : isHeld(frame, 'walk') ? WALK_SPEED : player.sprinting ? SPRINT_SPEED : RUN_SPEED;
  return base * weaponSpeed;
}

export function stepMovement(world: CollisionWorld, player: PlayerSim, frame: InputFrame, weaponSpeed: number, frozen: boolean): MoveEvents {
  const events: MoveEvents = { jumped: false, landed: 0, step: false };
  player.yaw = wrapTurn(frame.yaw);
  player.pitch = clampPitch(frame.pitch);
  if (!player.alive) return events;
  const wasGrounded = player.grounded;
  updateCrouch(world, player, isHeld(frame, 'crouch'));
  const moveX = frozen ? 0 : Math.max(-MOVE_MAX, Math.min(MOVE_MAX, Math.round(frame.moveX))) / MOVE_MAX;
  const moveY = frozen ? 0 : Math.max(-MOVE_MAX, Math.min(MOVE_MAX, Math.round(frame.moveY))) / MOVE_MAX;
  const sin = sinTurn(player.yaw);
  const cos = cosTurn(player.yaw);
  let wishX = -sin * moveY + cos * moveX;
  let wishZ = -cos * moveY - sin * moveX;
  const wishLength = Math.sqrt(wishX * wishX + wishZ * wishZ);
  if (wishLength > 1e-6) {
    wishX /= wishLength;
    wishZ /= wishLength;
  }
  const sprint = isHeld(frame, 'sprint') && moveY > 0 && 3 * moveY * moveY >= moveX * moveX;
  const interrupted = isHeld(frame, 'walk') || isHeld(frame, 'alt') || isHeld(frame, 'fire') || isPressed(frame, 'fire');
  const wasSprinting = player.sprinting;
  player.sprinting = sprint && !player.crouched && player.grounded && !interrupted && !player.queuedFire && frame.tick - player.lastShotTick > 9;
  if (wasSprinting && !player.sprinting) player.sprintOutUntil = frame.tick + 9;
  const wishSpeed = maxSpeed(player, frame, weaponSpeed) * (player.sprinting ? 1 : Math.min(1, wishLength));
  let jumping = false;
  if (!frozen && player.grounded && isPressed(frame, 'jump') && !hullBlocked(world, { ...hullOf(player), y: player.y + 0.05 })) {
    player.vy = JUMP_SPEED;
    player.grounded = false;
    jumping = true;
    events.jumped = true;
  }
  if (player.grounded) {
    friction(player);
    accelerate(player, wishX, wishZ, wishSpeed, ACCELERATE, Infinity);
  } else {
    accelerate(player, wishX, wishZ, wishSpeed, AIR_ACCELERATE, AIR_WISH_CAP);
  }
  if (!player.grounded || jumping) player.vy = Math.max(-MAX_FALL, player.vy - GRAVITY * TICK_SECONDS);
  const before = { x: player.x, z: player.z };
  moveHorizontal(world, player, player.vx * TICK_SECONDS, player.vz * TICK_SECONDS, player.grounded && !jumping);
  const dy = player.vy * TICK_SECONDS;
  if (dy !== 0) {
    const moved = sweep(world, hullOf(player), 1, dy);
    player.y += moved;
    if (Math.abs(moved - dy) > 1e-6) {
      if (dy < 0) player.fallSpeed = -player.vy;
      player.vy = 0;
    }
  }
  const grounded = player.vy <= 0 && onGround(world, player);
  if (!grounded && wasGrounded && !jumping && player.vy <= 0) {
    const drop = sweep(world, hullOf(player), 1, -STEP_HEIGHT);
    if (drop > -STEP_HEIGHT + 1e-6) {
      player.y += drop;
      player.grounded = true;
      player.vy = 0;
    } else player.grounded = false;
  } else {
    if (grounded && !player.grounded && player.airTicks > 6) events.landed = Math.max(player.fallSpeed, 0.1);
    player.grounded = grounded;
  }
  if (player.grounded) {
    player.vy = 0;
    player.airTicks = 0;
    player.fallSpeed = 0;
  } else player.airTicks += 1;
  const travelled = Math.sqrt((player.x - before.x) ** 2 + (player.z - before.z) ** 2);
  if (player.grounded) {
    player.stride += travelled;
    if (player.stride >= STRIDE) {
      player.stride -= STRIDE;
      events.step = true;
    }
  }
  player.x = quantize(player.x);
  player.y = quantize(player.y);
  player.z = quantize(player.z);
  player.vx = quantize(player.vx);
  player.vy = quantize(player.vy);
  player.vz = quantize(player.vz);
  return events;
}
