export interface BeanPacket {
  raceId: string;
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  finished: boolean;
  on?: number;
  dive?: boolean;
  stun?: boolean;
  face?: [number, number, number];
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SHORT_ID = /^[\w-]{1,64}$/;
const MAX_NAME_LENGTH = 28;
const MAX_COORDINATE = 10_000;

function isFaceBox(value: unknown): boolean {
  return Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'number' && part >= 0 && part <= 1);
}

function isCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE;
}

export function isBeanPacket(value: unknown): value is BeanPacket {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.raceId === 'string' &&
    SHORT_ID.test(p.raceId) &&
    typeof p.id === 'string' &&
    SHORT_ID.test(p.id) &&
    typeof p.name === 'string' &&
    p.name.length <= MAX_NAME_LENGTH &&
    typeof p.color === 'string' &&
    HEX_COLOR.test(p.color) &&
    [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.yaw].every(isCoordinate) &&
    typeof p.finished === 'boolean' &&
    (p.dive === undefined || typeof p.dive === 'boolean') &&
    (p.stun === undefined || typeof p.stun === 'boolean') &&
    (p.face === undefined || isFaceBox(p.face)) &&
    (p.on === undefined || (Number.isInteger(p.on) && (p.on as number) >= -1 && (p.on as number) < MAX_COORDINATE))
  );
}
