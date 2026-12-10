export const CITY_WEAPONS = ['pistol', 'rifle', 'fists', 'bat', 'smg', 'shotgun', 'sniper', 'grenade', 'rocket'] as const;
export type CityWeapon = (typeof CITY_WEAPONS)[number];
export const CITY_HAZARDS = ['car', 'explosion', 'fall', 'npc', 'melee'] as const;
export type CityHazard = (typeof CITY_HAZARDS)[number];
export type CityHitBy = CityWeapon | CityHazard;
export type CityAnim = 'idle' | 'run' | 'jump' | 'down' | 'drive';
export type CityHitPart = 'head' | 'body' | 'legs';

export interface CityStateExtras {
  armor?: number;
  aim?: 1;
  room?: string;
  wa?: number;
  wanted?: number;
  hide?: 1;
  ride?: number;
  beard?: number;
}

export interface CityState extends CityStateExtras {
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
  damage?: number;
}

export interface CityHit {
  t: 'hit';
  id: string;
  target: string;
  damage: number;
  weapon: CityHitBy;
  part?: CityHitPart;
  fx?: number;
  fz?: number;
}

export interface CityBoom {
  t: 'boom';
  id: string;
  weapon: CityHitBy;
  x: number;
  y: number;
  z: number;
  radius: number;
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

export type CityJson = null | string | number | boolean | CityJson[] | { [key: string]: CityJson };

export interface CityEvent {
  t: 'ev';
  id: string;
  ch: string;
  d: CityJson;
  to?: string;
}

export type CityPacket = CityState | CityShot | CityHit | CityBoom | CityKnockout | CityEvent;

export const MAX_PACKET_CHARS = 4000;
const SHORT_ID = /^[\w:.-]{1,64}$/;
const CHANNEL = /^[a-z][\w.-]{0,31}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const MAX_COORDINATE = 10_000;
const MAX_NAME_LENGTH = 28;
const MAX_DAMAGE = 1000;
const ANIMS: readonly string[] = ['idle', 'run', 'jump', 'down', 'drive'];
const PARTS: readonly string[] = ['head', 'body', 'legs'];

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE;
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_NAME_LENGTH;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && SHORT_ID.test(value);
}

export function isCityWeapon(value: unknown): value is CityWeapon {
  return (CITY_WEAPONS as readonly unknown[]).includes(value);
}

export function isCityHitBy(value: unknown): value is CityHitBy {
  return isCityWeapon(value) || (CITY_HAZARDS as readonly unknown[]).includes(value);
}

function isDamage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_DAMAGE;
}

function isFaceBox(value: unknown): boolean {
  return Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'number' && part >= 0 && part <= 1);
}

function isExtras(p: Record<string, unknown>): boolean {
  return (
    (p.armor === undefined || (isNumber(p.armor) && p.armor >= 0 && p.armor <= 100)) &&
    (p.aim === undefined || p.aim === 1) &&
    (p.room === undefined || isId(p.room)) &&
    (p.wa === undefined || (typeof p.wa === 'number' && Number.isInteger(p.wa) && p.wa >= 0 && p.wa <= 7)) &&
    (p.wanted === undefined || (typeof p.wanted === 'number' && Number.isInteger(p.wanted) && p.wanted >= 1 && p.wanted <= 5)) &&
    (p.hide === undefined || p.hide === 1) &&
    (p.ride === undefined || (typeof p.ride === 'number' && Number.isInteger(p.ride) && p.ride >= 0 && p.ride < 1_000_000)) &&
    (p.beard === undefined || (typeof p.beard === 'number' && Number.isInteger(p.beard) && p.beard > 0 && p.beard < 256))
  );
}

function isState(p: Record<string, unknown>): boolean {
  return (
    isName(p.name) &&
    typeof p.color === 'string' &&
    HEX_COLOR.test(p.color) &&
    [p.x, p.y, p.z, p.yaw, p.pitch, p.vx, p.vz, p.hp].every(isNumber) &&
    isCityWeapon(p.weapon) &&
    ANIMS.includes(p.anim as string) &&
    (p.car === undefined || isId(p.car)) &&
    [p.carX, p.carZ, p.carYaw, p.carSpeed].every((part) => part === undefined || isNumber(part)) &&
    (p.face === undefined || isFaceBox(p.face)) &&
    (p.kos === undefined || isNumber(p.kos)) &&
    isExtras(p)
  );
}

function isShot(p: Record<string, unknown>): boolean {
  return (
    isCityHitBy(p.weapon) &&
    [p.fx, p.fy, p.fz, p.tx, p.ty, p.tz].every(isNumber) &&
    (p.target === undefined || isId(p.target)) &&
    (p.damage === undefined || isDamage(p.damage))
  );
}

function isHit(p: Record<string, unknown>): boolean {
  return (
    isId(p.target) &&
    isDamage(p.damage) &&
    isCityHitBy(p.weapon) &&
    (p.part === undefined || PARTS.includes(p.part as string)) &&
    [p.fx, p.fz].every((part) => part === undefined || isNumber(part))
  );
}

function isBoom(p: Record<string, unknown>): boolean {
  return (
    isCityHitBy(p.weapon) && [p.x, p.y, p.z].every(isNumber) && isNumber(p.radius) && p.radius > 0 && p.radius <= 30 && isDamage(p.damage)
  );
}

function isKnockout(p: Record<string, unknown>): boolean {
  return isName(p.name) && isName(p.byName) && isId(p.by) && (p.weapon === undefined || isCityHitBy(p.weapon));
}

function isEvent(p: Record<string, unknown>): boolean {
  if (typeof p.ch !== 'string' || !CHANNEL.test(p.ch) || (p.to !== undefined && !isId(p.to))) return false;
  try {
    return JSON.stringify(p.d ?? null).length <= MAX_PACKET_CHARS;
  } catch {
    return false;
  }
}

const VALIDATORS = new Map<string, (packet: Record<string, unknown>) => boolean>([
  ['state', isState],
  ['shot', isShot],
  ['hit', isHit],
  ['boom', isBoom],
  ['ko', isKnockout],
  ['ev', isEvent],
]);

export function isCityPacket(value: unknown): value is CityPacket {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  if (!isId(p.id) || typeof p.t !== 'string') return false;
  const validate = VALIDATORS.get(p.t);
  return validate ? validate(p) : false;
}
