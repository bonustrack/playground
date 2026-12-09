export type CityWeapon = 'pistol' | 'rifle';
export type CityHitBy = CityWeapon | 'car';
export type CityAnim = 'idle' | 'run' | 'jump' | 'down' | 'drive';

export interface CityState {
  t: 'state';
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  hp: number;
  weapon: CityWeapon;
  anim: CityAnim;
  car?: string;
  carX?: number;
  carZ?: number;
  carYaw?: number;
  carSpeed?: number;
  face?: [number, number, number];
  kos?: number;
}

export interface CityShot {
  t: 'shot';
  id: string;
  weapon: CityHitBy;
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  target?: string;
  damage: number;
}

export interface CityKnockout {
  t: 'ko';
  id: string;
  name: string;
  by: string;
  byName: string;
  weapon?: CityHitBy;
}

export type CityPacket = CityState | CityShot | CityKnockout;

const SHORT_ID = /^[\w-]{1,64}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const MAX_COORDINATE = 10_000;
const MAX_NAME_LENGTH = 28;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE;
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_NAME_LENGTH;
}

function isWeapon(value: unknown): value is CityWeapon {
  return value === 'pistol' || value === 'rifle';
}

function isHitBy(value: unknown): value is CityHitBy {
  return isWeapon(value) || value === 'car';
}

function isFaceBox(value: unknown): boolean {
  return Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'number' && part >= 0 && part <= 1);
}

export function isCityPacket(value: unknown): value is CityPacket {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  if (typeof p.id !== 'string' || !SHORT_ID.test(p.id)) return false;
  if (p.t === 'state') {
    return (
      isName(p.name) &&
      typeof p.color === 'string' &&
      HEX_COLOR.test(p.color) &&
      [p.x, p.y, p.z, p.yaw, p.pitch, p.vx, p.vz, p.hp].every(isNumber) &&
      isWeapon(p.weapon) &&
      (p.anim === 'idle' || p.anim === 'run' || p.anim === 'jump' || p.anim === 'down' || p.anim === 'drive') &&
      (p.car === undefined || (typeof p.car === 'string' && SHORT_ID.test(p.car))) &&
      [p.carX, p.carZ, p.carYaw, p.carSpeed].every((part) => part === undefined || isNumber(part)) &&
      (p.face === undefined || isFaceBox(p.face)) &&
      (p.kos === undefined || isNumber(p.kos))
    );
  }
  if (p.t === 'shot') {
    return (
      isHitBy(p.weapon) &&
      [p.fx, p.fy, p.fz, p.tx, p.ty, p.tz, p.damage].every(isNumber) &&
      (p.target === undefined || (typeof p.target === 'string' && SHORT_ID.test(p.target)))
    );
  }
  if (p.t === 'ko') {
    return (
      isName(p.name) && isName(p.byName) && typeof p.by === 'string' && SHORT_ID.test(p.by) && (p.weapon === undefined || isHitBy(p.weapon))
    );
  }
  return false;
}
