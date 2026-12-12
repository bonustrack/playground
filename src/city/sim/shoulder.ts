import { raycast, type CollisionWorld } from './collision';
import { traceShot, type Shot, type ShotResult, type ShotTarget } from './combat';
import { eyeHeight } from './movement';
import type { PlayerSim, WeaponSlot } from './state';
import { quantize } from './tick';
import { cosTurn, directionOf, sinTurn, type Direction } from './trig';

export const BLEND_TICKS = 9;
const RADIUS = 0.12;
const zero = (): Direction => ({ x: 0, y: 0, z: 0 });

function offset(yaw: number, pitch: number, side: number, height: number, depth: number): Direction {
  const d = directionOf(yaw, pitch, zero());
  d.x = cosTurn(yaw) * side + d.x * depth;
  d.y = height + d.y * depth;
  d.z = -sinTurn(yaw) * side + d.z * depth;
  return d;
}

function point(eye: Direction, delta: Direction, t: number): Direction {
  return { x: quantize(eye.x + t * delta.x), y: quantize(eye.y + t * delta.y), z: quantize(eye.z + t * delta.z) };
}

export function shoulder(world: CollisionWorld, eye: Direction, yaw: number, pitch: number, zoom: number, reach: number) {
  const delta = offset(yaw, pitch, 0.58 - 0.14 * zoom, -0.14 + 0.06 * zoom, -2.8 + 1.35 * zoom);
  const obstacle = raycast(world, eye.x, eye.y, eye.z, delta.x, delta.y, delta.z, reach, RADIUS);
  const fraction = obstacle ? Math.max(0, Math.floor(obstacle.t * 1000 - 2) / 1000) : reach;
  return { position: point(eye, delta, fraction), fraction };
}

export function stepCamera(world: CollisionWorld, sim: PlayerSim, third: boolean, aiming: boolean): void {
  sim.viewTicks = Math.max(0, Math.min(BLEND_TICKS, sim.viewTicks + (third ? 1 : -1)));
  sim.zoomTicks = Math.max(0, Math.min(BLEND_TICKS, sim.zoomTicks + (aiming ? 1 : -1)));
  const eye = { x: sim.x, y: sim.y + eyeHeight(sim.duck), z: sim.z };
  const reach = Math.min(sim.viewTicks / BLEND_TICKS, sim.reach + 1 / BLEND_TICKS);
  sim.reach = reach > 0 ? shoulder(world, eye, sim.yaw, sim.pitch, sim.zoomTicks / BLEND_TICKS, reach).fraction : 0;
}

export function muzzle(world: CollisionWorld, eye: Direction, yaw: number, pitch: number, slot: WeaponSlot): Direction {
  const delta = slot === 1 ? offset(yaw, pitch, 0.16, -0.2, 0.86) : offset(yaw, pitch, 0.06, -0.24, 0.55);
  const block = raycast(world, eye.x, eye.y, eye.z, delta.x, delta.y, delta.z, 1, 0.012);
  return point(eye, delta, block ? Math.max(0, block.t - 0.004) : 1);
}

export function fireFromShoulder(world: CollisionWorld, sim: PlayerSim, shot: Shot, targets: readonly ShotTarget[]): ShotResult {
  const eye = { x: shot.ox, y: shot.oy, z: shot.oz };
  const camera = shoulder(world, eye, sim.yaw, sim.pitch, sim.zoomTicks / BLEND_TICKS, sim.reach).position;
  const from = muzzle(world, eye, sim.yaw, sim.pitch, shot.slot);
  const aim = traceShot(world, { ...shot, ox: camera.x, oy: camera.y, oz: camera.z }, targets);
  const dx = aim.x - from.x;
  const dy = aim.y - from.y;
  const dz = aim.z - from.z;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dx * shot.dir.x + dy * shot.dir.y + dz * shot.dir.z > 0.001) {
    shot.dir = { x: dx / length, y: dy / length, z: dz / length };
  }
  shot.ox = from.x;
  shot.oy = from.y;
  shot.oz = from.z;
  return traceShot(world, shot, targets);
}
