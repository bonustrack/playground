const LIMIT = 10_000;

export interface ThrowEvent {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  f: number;
}

export interface RocketEvent {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface VolleyEvent {
  w: 'shotgun';
  f: [number, number, number];
  e: number[];
  t?: string;
}

function finite(value: unknown, limit = LIMIT): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function isThrowEvent(value: unknown): value is ThrowEvent {
  const d = record(value);
  return (
    d !== null &&
    [d.x, d.y, d.z].every((part) => finite(part)) &&
    [d.vx, d.vy, d.vz].every((part) => finite(part, 80)) &&
    finite(d.f, 10_000) &&
    (d.f as number) >= 0
  );
}

export function isRocketEvent(value: unknown): value is RocketEvent {
  const d = record(value);
  if (d === null || ![d.x, d.y, d.z].every((part) => finite(part)) || ![d.dx, d.dy, d.dz].every((part) => finite(part, 1.01))) return false;
  const length = Math.hypot(d.dx as number, d.dy as number, d.dz as number);
  return length > 0.9 && length < 1.1;
}

export function isVolleyEvent(value: unknown): value is VolleyEvent {
  const d = record(value);
  return (
    d !== null &&
    d.w === 'shotgun' &&
    Array.isArray(d.f) &&
    d.f.length === 3 &&
    d.f.every((part) => finite(part)) &&
    Array.isArray(d.e) &&
    d.e.length >= 3 &&
    d.e.length <= 48 &&
    d.e.length % 3 === 0 &&
    d.e.every((part) => finite(part)) &&
    (d.t === undefined || (typeof d.t === 'string' && /^[\w:.-]{1,64}$/.test(d.t)))
  );
}

export function cm(value: number): number {
  return Math.round(value * 100) / 100;
}
