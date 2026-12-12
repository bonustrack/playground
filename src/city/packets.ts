import { isBotId, validBots, type Bot } from './bots/roster';

export const PROTOCOL = 2;
export const MAX_ROSTER = 8;
export const MAX_SHOTS_PER_STATE = 4;
export const MAX_PACKET_CHARS = 1600;

export type HitPartName = 'head' | 'body' | 'legs';
export const CHARACTER_IDS = ['breakwater', 'solstice'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export function isCharacterId(value: unknown): value is CharacterId {
  return value === 'breakwater' || value === 'solstice';
}

interface Envelope {
  v: typeof PROTOCOL;
  id: string;
  e: number;
  n: number;
}

interface Announcement extends Envelope {
  bots?: Bot[];
  compact?: boolean;
}

interface Actor extends Envelope {
  bot?: string;
}

export interface CityLobby extends Announcement {
  t: 'lobby';
  name: string;
  color: string;
  ready: boolean;
  m: string;
  loaded: string;
  ch?: CharacterId;
  ask?: 1;
}

export interface CityConfig extends Announcement {
  t: 'cfg';
  m: string;
  mode: 'free';
  map: 'saltworks';
  roster: string[];
  looks: CharacterId[];
  seed: number;
  length: number;
  kills: number;
}

export interface CityGo extends Envelope {
  t: 'go';
  m: string;
  at: number;
  now: number;
  roster: string[];
}

export interface CitySync extends Envelope {
  t: 'sync';
  to: string;
  q: number;
  a?: number;
}

export type ShotTrace = [number, number, number, number, number];

export interface CityState extends Actor {
  t: 'st';
  m: string;
  k: number;
  l: number;
  p: [number, number, number];
  u: [number, number, number];
  a: [number, number];
  f: number;
  w: number;
  d: number;
  r?: number;
  s?: ShotTrace[];
  c?: [number, number, number];
}

export interface CityHit extends Actor {
  t: 'hit';
  m: string;
  k: number;
  l: number;
  seq: number;
  w: number;
  to: string;
  tl: number;
  part: HitPartName;
  o: [number, number, number];
  d: [number, number, number];
}

export interface CityDeath extends Actor {
  t: 'die';
  m: string;
  k: number;
  l: number;
  by: string;
  bl: number;
  seq: number;
  w: number;
  part: HitPartName | '';
}

export interface CitySpawn extends Actor {
  t: 'spawn';
  m: string;
  k: number;
  l: number;
  at: number;
}

export interface CityBye extends Envelope {
  t: 'bye';
}

export type CityPacket = CityLobby | CityConfig | CityGo | CitySync | CityState | CityHit | CityDeath | CitySpawn | CityBye;
export type CityPacketType = CityPacket['t'];
export type Outgoing<T extends CityPacket = CityPacket> = T extends CityPacket ? Omit<T, 'v' | 'id' | 'e' | 'n'> : never;

export const STATE_FLAGS = { crouched: 1, grounded: 2, walking: 4, aiming: 8, reloading: 16, switching: 32, sprinting: 64, third: 128 } as const;

const SHORT_ID = /^[\w:.-]{1,64}$/;
const MATCH_ID = /^[a-z0-9]{8}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const PARTS: readonly string[] = ['head', 'body', 'legs'];
const MAX_NAME = 28;
const MAX_MM = 200_000;
const MAX_SPEED_MM = 60_000;
const MAX_TICK = 10_000_000;
const MAX_LIFE = 100_000;
const MAX_SEQ = 10_000_000;
const UINT32 = 4_294_967_295;

function int(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function finite(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function actorId(value: unknown): value is string {
  return isId(value) || isBotId(value);
}

function ids(value: unknown, max: number): value is string[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= max && value.every(actorId) && new Set(value).size === value.length;
}

function triple(value: unknown, min: number, max: number): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every((part) => int(part, min, max));
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && SHORT_ID.test(value);
}

export function isMatchId(value: unknown): value is string {
  return typeof value === 'string' && MATCH_ID.test(value);
}

function keys(p: Record<string, unknown>, allowed: number): boolean {
  return Object.keys(p).length <= allowed;
}

function announcement(p: Record<string, unknown>): boolean {
  return (p.compact === undefined || typeof p.compact === 'boolean') && (p.bots === undefined || validBots(p.bots, p.id as string, p.compact === true));
}

function isLobby(p: Record<string, unknown>): boolean {
  return (
    keys(p, 15) &&
    announcement(p) &&
    typeof p.name === 'string' &&
    p.name.length <= MAX_NAME &&
    typeof p.color === 'string' &&
    HEX_COLOR.test(p.color) &&
    typeof p.ready === 'boolean' &&
    (p.m === '' || isMatchId(p.m)) &&
    (p.loaded === '' || isMatchId(p.loaded)) &&
    (p.ch === undefined || isCharacterId(p.ch)) &&
    (p.ask === undefined || p.ask === 1)
  );
}

function aligned(roster: string[], looks: unknown[], bots: Bot[] = []): boolean {
  if (roster.filter(isBotId).length !== bots.length) return false;
  return bots.every((bot) => looks[roster.indexOf(bot.id)] === bot.look);
}

function isConfig(p: Record<string, unknown>): boolean {
  return (
    keys(p, 15) &&
    announcement(p) &&
    isMatchId(p.m) &&
    p.mode === 'free' &&
    p.map === 'saltworks' &&
    ids(p.roster, MAX_ROSTER) &&
    Array.isArray(p.looks) &&
    p.looks.length === p.roster.length &&
    p.looks.every(isCharacterId) &&
    p.roster[0] === p.id &&
    aligned(p.roster, p.looks, p.bots as Bot[] | undefined) &&
    int(p.seed, 0, UINT32) &&
    int(p.length, 60, 60 * 60 * 30) &&
    int(p.kills, 1, 200)
  );
}

function isGo(p: Record<string, unknown>): boolean {
  return keys(p, 10) && isMatchId(p.m) && finite(p.at, 0, 1e10) && finite(p.now, 0, 1e10) && ids(p.roster, MAX_ROSTER);
}

function isSync(p: Record<string, unknown>): boolean {
  return keys(p, 9) && isId(p.to) && finite(p.q, 0, 1e10) && (p.a === undefined || finite(p.a, 0, 1e10));
}

function isShotTrace(value: unknown): value is ShotTrace {
  return (
    Array.isArray(value) &&
    value.length === 5 &&
    int(value[0], 1, MAX_SEQ) &&
    int(value[1], -MAX_MM, MAX_MM) &&
    int(value[2], -MAX_MM, MAX_MM) &&
    int(value[3], -MAX_MM, MAX_MM) &&
    int(value[4], 0, 1)
  );
}

function isState(p: Record<string, unknown>): boolean {
  return (
    keys(p, 18) &&
    isMatchId(p.m) &&
    int(p.k, -MAX_TICK, MAX_TICK) &&
    int(p.l, 0, MAX_LIFE) &&
    triple(p.p, -MAX_MM, MAX_MM) &&
    triple(p.u, -MAX_SPEED_MM, MAX_SPEED_MM) &&
    Array.isArray(p.a) &&
    p.a.length === 2 &&
    int(p.a[0], 0, 65535) &&
    int(p.a[1], -16384, 16384) &&
    int(p.f, 0, 255) &&
    int(p.w, 1, 2) &&
    int(p.d, 0, 8) &&
    (p.r === undefined || (int(p.r, -156, 150) && p.r !== 0 && (p.f & STATE_FLAGS.reloading) !== 0)) &&
    (p.s === undefined || (Array.isArray(p.s) && p.s.length <= MAX_SHOTS_PER_STATE && p.s.every(isShotTrace))) &&
    (p.c === undefined || triple(p.c, 0, 1000))
  );
}

function isHit(p: Record<string, unknown>): boolean {
  return (
    keys(p, 16) &&
    isMatchId(p.m) &&
    int(p.k, 0, MAX_TICK) &&
    int(p.l, 1, MAX_LIFE) &&
    int(p.seq, 1, MAX_SEQ) &&
    int(p.w, 1, 2) &&
    actorId(p.to) &&
    int(p.tl, 1, MAX_LIFE) &&
    PARTS.includes(p.part as string) &&
    triple(p.o, -MAX_MM, MAX_MM) &&
    triple(p.d, -10000, 10000)
  );
}

function isDeath(p: Record<string, unknown>): boolean {
  return (
    keys(p, 14) &&
    isMatchId(p.m) &&
    int(p.k, 0, MAX_TICK) &&
    int(p.l, 1, MAX_LIFE) &&
    (p.by === '' || actorId(p.by)) &&
    int(p.bl, 0, MAX_LIFE) &&
    int(p.seq, 0, MAX_SEQ) &&
    int(p.w, 0, 2) &&
    (p.part === '' || PARTS.includes(p.part as string))
  );
}

function isSpawn(p: Record<string, unknown>): boolean {
  return keys(p, 10) && isMatchId(p.m) && int(p.k, -MAX_TICK, MAX_TICK) && int(p.l, 1, MAX_LIFE) && int(p.at, 0, 63);
}

const VALIDATORS: Record<CityPacketType, (packet: Record<string, unknown>) => boolean> = {
  lobby: isLobby,
  cfg: isConfig,
  go: isGo,
  sync: isSync,
  st: isState,
  hit: isHit,
  die: isDeath,
  spawn: isSpawn,
  bye: (p) => keys(p, 5),
};

export function isCityPacket(value: unknown): value is CityPacket {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  if (p.v !== PROTOCOL || !isId(p.id) || !int(p.e, 0, UINT32) || !int(p.n, 0, UINT32) || typeof p.t !== 'string') return false;
  if (!Object.hasOwn(VALIDATORS, p.t)) return false;
  if (p.bot !== undefined && (!isBotId(p.bot) || !['st', 'hit', 'die', 'spawn'].includes(p.t) || p.c !== undefined)) return false;
  return VALIDATORS[p.t as CityPacketType](p) === true;
}
