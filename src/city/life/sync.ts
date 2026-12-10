import { CAR_MODELS, PED_MODES, type CarRole, type LifeCar, type Ped, type Sample } from './model';

export const PED_FIELDS = 6;
export const CAR_FIELDS = 6;
const MAX_PEDS = 120;
const MAX_CARS = 48;
const COORD = 30000;
const ROLES: readonly CarRole[] = ['traffic', 'police', 'parked', 'ride'];

export interface PedSnapshot {
  t: number;
  p: number[];
}

export interface CarSnapshot {
  t: number;
  c: number[];
  r?: (number | string)[];
  h?: number[];
}

export const HELI_FIELDS = 8;

export interface FireEvent {
  o: number;
  x: number;
  y: number;
  z: number;
  h?: string;
  d?: number;
  a?: 1;
}

interface KnockEvent {
  i: number;
  b: string;
}

export interface JackEvent {
  c: number;
}

export interface RideEvent {
  c: number;
  x: number;
  z: number;
  w: number;
  s: number;
  e?: 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isIntArray(value: unknown, fields: number, rows: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length % fields === 0 &&
    value.length <= fields * rows &&
    value.every((item) => typeof item === 'number' && Number.isInteger(item) && Math.abs(item) <= COORD * 10)
  );
}

function isPlayerId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w:.-]{1,64}$/.test(value);
}

export function isPedSnapshot(value: unknown): value is PedSnapshot {
  return isRecord(value) && isInt(value.t, 0, Number.MAX_SAFE_INTEGER) && isIntArray(value.p, PED_FIELDS, MAX_PEDS);
}

export function isCarSnapshot(value: unknown): value is CarSnapshot {
  if (!isRecord(value) || !isInt(value.t, 0, Number.MAX_SAFE_INTEGER) || !isIntArray(value.c, CAR_FIELDS, MAX_CARS)) return false;
  if (value.h !== undefined && !isIntArray(value.h, HELI_FIELDS, 4)) return false;
  const riders = value.r;
  if (riders === undefined) return true;
  return (
    Array.isArray(riders) &&
    riders.length % 2 === 0 &&
    riders.length <= MAX_CARS * 2 &&
    riders.every((item, index) => (index % 2 === 0 ? isInt(item, 0, 1_000_000) : isPlayerId(item)))
  );
}

export function isFireEvent(value: unknown): value is FireEvent {
  return (
    isRecord(value) &&
    isInt(value.o, 0, 1_000_000) &&
    isInt(value.x, -COORD * 10, COORD * 10) &&
    isInt(value.y, -COORD * 10, COORD * 10) &&
    isInt(value.z, -COORD * 10, COORD * 10) &&
    (value.h === undefined || isPlayerId(value.h)) &&
    (value.d === undefined || isInt(value.d, 0, 40)) &&
    (value.a === undefined || value.a === 1)
  );
}

export function isKnockEvent(value: unknown): value is KnockEvent {
  return isRecord(value) && isInt(value.i, 0, 1_000_000) && isPlayerId(value.b);
}

export function isJackEvent(value: unknown): value is JackEvent {
  return isRecord(value) && isInt(value.c, 0, 1_000_000);
}

export function isRideEvent(value: unknown): value is RideEvent {
  return (
    isRecord(value) &&
    isInt(value.c, 0, 1_000_000) &&
    isInt(value.x, -COORD * 10, COORD * 10) &&
    isInt(value.z, -COORD * 10, COORD * 10) &&
    isInt(value.w, -7000, 7000) &&
    isInt(value.s, -10000, 10000) &&
    (value.e === undefined || value.e === 1)
  );
}

export function pedCode(ped: Ped, armed: boolean): number {
  return Math.max(0, PED_MODES.indexOf(ped.mode)) | (ped.police ? 16 : 0) | (ped.alive ? 0 : 32) | (armed ? 64 : 0);
}

export function pedAux(ped: Ped): number {
  if (ped.mode === 'fly' || ped.mode === 'rest') return Math.round(ped.y * 10);
  if (ped.mode === 'aim') return Math.round(ped.aux);
  return 0;
}

export function decodePed(code: number): { mode: Ped['mode']; police: boolean; alive: boolean; armed: boolean } {
  return { mode: PED_MODES[code & 15] ?? 'walk', police: (code & 16) !== 0, alive: (code & 32) === 0, armed: (code & 64) !== 0 };
}

export function carFlags(car: LifeCar, now: number): number {
  const model = Math.max(0, CAR_MODELS.indexOf(car.model));
  const role = Math.max(0, ROLES.indexOf(car.role));
  return (
    (car.siren ? 1 : 0) |
    (now - car.horn < 450 ? 2 : 0) |
    (car.driver ? 4 : 0) |
    (car.passenger ? 8 : 0) |
    (car.brake ? 16 : 0) |
    (model << 5) |
    ((car.color & 15) << 8) |
    (role << 12)
  );
}

export function decodeCar(flags: number): {
  siren: boolean;
  horn: boolean;
  driver: boolean;
  passenger: boolean;
  brake: boolean;
  model: LifeCar['model'];
  color: number;
  role: CarRole;
} {
  return {
    siren: (flags & 1) !== 0,
    horn: (flags & 2) !== 0,
    driver: (flags & 4) !== 0,
    passenger: (flags & 8) !== 0,
    brake: (flags & 16) !== 0,
    model: CAR_MODELS[(flags >> 5) & 7] ?? 'sedan',
    color: (flags >> 8) & 15,
    role: ROLES[(flags >> 12) & 3] ?? 'traffic',
  };
}

export function pushSample(samples: Sample[], sample: Sample): void {
  const last = samples[samples.length - 1];
  if (last && sample.t <= last.t) return;
  samples.push(sample);
  while (samples.length > 5) samples.shift();
}

export function sampleAt(samples: readonly Sample[], time: number, out: { x: number; z: number; yaw: number }): boolean {
  const count = samples.length;
  if (count === 0) return false;
  const first = samples[0];
  const last = samples[count - 1];
  if (!first || !last) return false;
  if (time <= first.t || count === 1) {
    out.x = first.x;
    out.z = first.z;
    out.yaw = first.yaw;
    return true;
  }
  if (time >= last.t) {
    const before = samples[count - 2];
    const ahead = Math.min(0.18, (time - last.t) / 1000);
    if (before && last.t > before.t) {
      const span = (last.t - before.t) / 1000;
      out.x = last.x + ((last.x - before.x) / span) * ahead;
      out.z = last.z + ((last.z - before.z) / span) * ahead;
    } else {
      out.x = last.x;
      out.z = last.z;
    }
    out.yaw = last.yaw;
    return true;
  }
  for (let index = 0; index < count - 1; index++) {
    const a = samples[index];
    const b = samples[index + 1];
    if (!a || !b || time > b.t) continue;
    const t = (time - a.t) / Math.max(1, b.t - a.t);
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.z + (b.z - a.z) * t;
    out.yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * t;
    return true;
  }
  return false;
}

interface Clocks {
  offset: (sender: string, sent: number, now: number) => number;
}

export function createClocks(): Clocks {
  const offsets = new Map<string, number>();
  return {
    offset: (sender, sent, now) => {
      const estimate = now - sent;
      const known = offsets.get(sender);
      const next =
        known === undefined || estimate < known || Math.abs(estimate - known) > 1500 ? estimate : known + (estimate - known) * 0.02;
      offsets.set(sender, next);
      return next;
    },
  };
}
