import type { HitPart } from '../weapons/specs';
import { CROUCH_HEIGHT, DUCK_TICKS, STAND_HEIGHT } from './movement';

export interface Pose {
  x: number;
  y: number;
  z: number;
  duck: number;
}

export interface PartHit {
  part: HitPart;
  t: number;
}

const HEAD_RADIUS = 0.14;
const BODY_RADIUS = 0.23;
const LEG_RADIUS = 0.2;

export function poseHeight(duck: number): number {
  const amount = Math.max(0, Math.min(DUCK_TICKS, duck)) / DUCK_TICKS;
  return STAND_HEIGHT + (CROUCH_HEIGHT - STAND_HEIGHT) * amount;
}

function sphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cy: number, cz: number, r: number): number | null {
  const lx = ox - cx;
  const ly = oy - cy;
  const lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const t = -b - root;
  if (t >= 0) return t;
  const exit = -b + root;
  return exit >= 0 ? 0 : null;
}

function cylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  r: number,
): number | null {
  const lx = ox - cx;
  const lz = oz - cz;
  const a = dx * dx + dz * dz;
  let best: number | null = null;
  if (a > 1e-9) {
    const b = lx * dx + lz * dz;
    const c = lx * lx + lz * lz - r * r;
    const disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t >= 0) {
        const y = oy + dy * t;
        if (y >= y0 && y <= y1) best = t;
      }
    }
  }
  if (Math.abs(dy) > 1e-9) {
    for (const plane of [y0, y1]) {
      const t = (plane - oy) / dy;
      if (t < 0 || (best !== null && t >= best)) continue;
      const px = lx + dx * t;
      const pz = lz + dz * t;
      if (px * px + pz * pz <= r * r) best = t;
    }
  }
  return best;
}

export function traceBody(
  pose: Pose,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number,
  inflate = 0,
): PartHit | null {
  const height = poseHeight(pose.duck);
  const hip = pose.y + height * 0.5;
  const neck = pose.y + height - 0.27;
  const head = sphere(ox, oy, oz, dx, dy, dz, pose.x, pose.y + height - 0.14, pose.z, HEAD_RADIUS + inflate);
  const body = cylinder(ox, oy, oz, dx, dy, dz, pose.x, pose.z, hip, neck, BODY_RADIUS + inflate);
  const legs = cylinder(ox, oy, oz, dx, dy, dz, pose.x, pose.z, pose.y, hip, LEG_RADIUS + inflate);
  let best: PartHit | null = null;
  for (const [part, t] of [
    ['head', head],
    ['body', body],
    ['legs', legs],
  ] as const) {
    if (t === null || t > maxT) continue;
    if (!best || t < best.t) best = { part, t };
  }
  return best;
}

export function traceBodyPart(
  pose: Pose,
  part: HitPart,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number,
  inflate: number,
): number | null {
  const height = poseHeight(pose.duck);
  const hip = pose.y + height * 0.5;
  const neck = pose.y + height - 0.27;
  const t =
    part === 'head'
      ? sphere(ox, oy, oz, dx, dy, dz, pose.x, pose.y + height - 0.14, pose.z, HEAD_RADIUS + inflate)
      : part === 'body'
        ? cylinder(ox, oy, oz, dx, dy, dz, pose.x, pose.z, hip, neck, BODY_RADIUS + inflate)
        : cylinder(ox, oy, oz, dx, dy, dz, pose.x, pose.z, pose.y, hip, LEG_RADIUS + inflate);
  return t !== null && t <= maxT ? t : null;
}
