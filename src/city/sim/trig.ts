export const TURN = 65536;
export const QUARTER = 16384;
export const PITCH_LIMIT = 16016;

const HALF_PI = 1.5707963267948966;
const STEP = HALF_PI / QUARTER;
const S3 = -1 / 6;
const S5 = 1 / 120;
const S7 = -1 / 5040;
const S9 = 1 / 362880;
const S11 = -1 / 39916800;
const C2 = -1 / 2;
const C4 = 1 / 24;
const C6 = -1 / 720;
const C8 = 1 / 40320;
const C10 = -1 / 3628800;
const C12 = 1 / 479001600;

function sinPoly(x: number): number {
  const x2 = x * x;
  return x * (1 + x2 * (S3 + x2 * (S5 + x2 * (S7 + x2 * (S9 + x2 * S11)))));
}

function cosPoly(x: number): number {
  const x2 = x * x;
  return 1 + x2 * (C2 + x2 * (C4 + x2 * (C6 + x2 * (C8 + x2 * (C10 + x2 * C12)))));
}

export function sinTurn(angle: number): number {
  const unit = Math.round(angle) & (TURN - 1);
  const quadrant = unit >> 14;
  const x = (unit & (QUARTER - 1)) * STEP;
  if (quadrant === 0) return sinPoly(x);
  if (quadrant === 1) return cosPoly(x);
  if (quadrant === 2) return -sinPoly(x);
  return -cosPoly(x);
}

export function cosTurn(angle: number): number {
  return sinTurn(Math.round(angle) + QUARTER);
}

export function wrapTurn(angle: number): number {
  return Math.round(angle) & (TURN - 1);
}

export function clampPitch(angle: number): number {
  return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, Math.round(angle)));
}

export function toRadians(angle: number): number {
  return (angle / TURN) * Math.PI * 2;
}

export function fromRadians(radians: number): number {
  return (radians / (Math.PI * 2)) * TURN;
}

export interface Direction {
  x: number;
  y: number;
  z: number;
}

export function directionOf(yaw: number, pitch: number, out: Direction): Direction {
  const cp = cosTurn(pitch);
  out.x = -sinTurn(yaw) * cp;
  out.y = sinTurn(pitch);
  out.z = -cosTurn(yaw) * cp;
  return out;
}
