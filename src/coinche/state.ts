import { translate } from '../language';
import type { JsonValue } from '../activities/types';
import { isDeckKey, isDeckValue, PLAIN_DECK } from '../poker/crypto';
import type { BotLevel } from './bots';
import { DECK, DEFAULT_SETTINGS, SEATS, readGame as readEngine, readSettings as readRules, type Game, type Settings } from './rules';

type Raw = Readonly<Record<string, JsonValue>>;
type Obj = Record<string, JsonValue>;

const ID = /^[\w-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_NAME = 28;

export const POSITIONS = DECK.length;
export const PLAIN: readonly string[] = DECK.map((card) => PLAIN_DECK[card] ?? '');

export type Level = 'easy' | 'normal' | 'hard';
export const LEVELS: readonly Level[] = ['easy', 'normal', 'hard'];
export const LEVEL_NAMES: Record<Level, string> = { get easy() { return translate('Easy'); }, get normal() { return translate('Normal'); }, get hard() { return translate('Hard'); } };
export const BOT_LEVEL: Record<Level, BotLevel> = { easy: 1, normal: 2, hard: 3 };
export const TIMER_CHOICES = [20, 30, 45, 60] as const;

export interface TableSettings extends Settings {
  timer: number;
}

export const DEFAULT_TABLE: TableSettings = { ...DEFAULT_SETTINGS, timer: 30 };

export const isObj = (value: JsonValue | undefined): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const int = (value: JsonValue | undefined, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
const text = (value: JsonValue | undefined, max: number): string | null => (typeof value === 'string' && value.length <= max ? value : null);
const id = (value: JsonValue | undefined): string | null => {
  const raw = text(value, 64);
  return raw && ID.test(raw) ? raw : null;
};
const color = (value: JsonValue | undefined): string => {
  const raw = text(value, 7);
  return raw && COLOR.test(raw) ? raw : '#5b5bd6';
};
const level = (value: JsonValue | undefined): Level | null => LEVELS.find((item) => item === value) ?? null;
const ints = (value: JsonValue | undefined, min: number, max: number, limit: number): number[] | null => {
  if (!Array.isArray(value) || value.length > limit) return null;
  const list: number[] = [];
  for (const item of value) {
    const number = int(item, min, max);
    if (number === null) return null;
    list.push(number);
  }
  return list;
};

export const KEY = {
  cfg: 'cfg',
  bots: 'nb',
  game: 'g',
  referee: 'rf',
  round: 'rd',
  flow: 'f',
  member: (pid: string): string => `m.${pid}`,
  live: (seat: number): string => `s.${seat}`,
  pass: (index: number): string => `x.${index}`,
  rekey: (index: number): string => `y.${index}`,
  keys: (seat: number): string => `k.${seat}`,
  intent: (seat: number): string => `a.${seat}`,
  grants: (seat: number): string => `w.${seat}`,
} as const;

export function readTable(value: JsonValue | undefined): TableSettings {
  const timer = isObj(value) ? TIMER_CHOICES.find((choice) => choice === value.timer) : undefined;
  return { ...readRules(value), timer: timer ?? DEFAULT_TABLE.timer };
}

export function rulesOf(cfg: TableSettings): Settings {
  return readRules(cfg);
}

export interface Member {
  pid: string;
  sid: string;
  nm: string;
  co: string;
  av: string;
  pub: string;
  at: number;
  seat: number;
}

export function readMembers(state: Raw): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('m.') || !isObj(value)) continue;
    const pid = id(key.slice(2));
    const sid = id(value.sid);
    const pub = text(value.pub, 200);
    const seat = int(value.seat, 0, SEATS - 1);
    if (!pid || !sid || !pub || seat === null) continue;
    members.push({
      pid,
      sid,
      nm: text(value.nm, MAX_NAME) ?? 'Player',
      co: color(value.co),
      av: text(value.av, 80) ?? '',
      pub,
      at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0,
      seat,
    });
  }
  return members.sort((a, b) => a.at - b.at || a.pid.localeCompare(b.pid));
}

export function readBots(value: JsonValue | undefined): (Level | null)[] {
  return Array.from({ length: SEATS }, (_, seat) => (Array.isArray(value) ? level(value[seat]) : null));
}

export interface SeatInfo {
  bot: boolean;
  pid: string;
  nm: string;
  co: string;
  av: string;
  pub: string;
  lvl: Level;
}

export interface GameRecord {
  id: string;
  at: number;
  seats: SeatInfo[];
  cfg: TableSettings;
}

export function readGame(value: JsonValue | undefined): GameRecord | null {
  if (!isObj(value) || !Array.isArray(value.seats) || value.seats.length !== SEATS) return null;
  const gid = id(value.id);
  if (!gid) return null;
  const seats: SeatInfo[] = [];
  for (const raw of value.seats) {
    if (!isObj(raw)) return null;
    const pid = id(raw.pid);
    if (!pid || seats.some((seat) => seat.pid === pid)) return null;
    seats.push({
      bot: raw.bot === true,
      pid,
      nm: text(raw.nm, MAX_NAME) ?? 'Player',
      co: color(raw.co),
      av: text(raw.av, 80) ?? '',
      pub: text(raw.pub, 200) ?? '',
      lvl: level(raw.lvl) ?? 'normal',
    });
  }
  if (!seats.some((seat) => !seat.bot)) return null;
  return { id: gid, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0, seats, cfg: readTable(value.cfg) };
}

export interface LiveSeat {
  sid: string;
  away: number;
  left: boolean;
  hid: boolean;
}

export function readLive(value: JsonValue | undefined, game: GameRecord | null, seat: number): LiveSeat | null {
  if (!game || !isObj(value) || value.g !== game.id || value.pid !== game.seats[seat]?.pid) return null;
  const sid = id(value.sid);
  if (!sid) return null;
  return { sid, away: int(value.away, 0, Number.MAX_SAFE_INTEGER) ?? 0, left: value.left === true, hid: value.hid === true };
}

export interface Referee {
  seat: number;
  at: number;
}

export function readReferee(value: JsonValue | undefined, game: GameRecord | null): Referee | null {
  if (!game || !isObj(value) || value.g !== game.id) return null;
  const seat = int(value.seat, 0, SEATS - 1);
  if (seat === null || game.seats[seat]?.bot !== false) return null;
  return { seat, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0 };
}

export interface RoundRecord {
  n: number;
  h: string;
  dealer: number;
  lockers: number[];
  hold: number;
  at: number;
  why: number;
}

export function readRound(value: JsonValue | undefined, game: GameRecord | null): RoundRecord | null {
  if (!game || !isObj(value) || value.g !== game.id) return null;
  const n = int(value.n, 1, 10_000);
  const h = id(value.h);
  const dealer = int(value.dealer, 0, SEATS - 1);
  const hold = int(value.hold, 0, SEATS - 1);
  const lockers = ints(value.lockers, 0, SEATS - 1, SEATS);
  if (n === null || !h || dealer === null || hold === null || !lockers || lockers.length === 0) return null;
  if (new Set(lockers).size !== lockers.length || !lockers.includes(hold) || lockers.some((seat) => game.seats[seat]?.bot !== false)) return null;
  return { n, h, dealer, lockers, hold, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0, why: int(value.why, 0, SEATS - 1) ?? -1 };
}

export function readValues(value: JsonValue | undefined, h: string): string[] | null {
  if (!isObj(value) || value.h !== h || !Array.isArray(value.v) || value.v.length !== POSITIONS) return null;
  const values: string[] = [];
  for (const item of value.v) {
    if (!isDeckValue(item)) return null;
    values.push(item);
  }
  return values;
}

function readKeyMap(value: JsonValue | undefined): Record<number, string> {
  const keys: Record<number, string> = {};
  if (!isObj(value)) return keys;
  for (const [position, key] of Object.entries(value)) {
    const index = Number(position);
    if (Number.isInteger(index) && index >= 0 && index < POSITIONS && isDeckKey(key)) keys[index] = key;
  }
  return keys;
}

export function readKeys(value: JsonValue | undefined, h: string): Record<number, string> | null {
  if (!isObj(value) || value.h !== h) return null;
  return readKeyMap(value.k);
}

export type CallKind = 'bid' | 'pass' | 'coinche' | 'surcoinche';

export interface Intent {
  st: number;
  m: 'c' | 'p';
  k: CallKind;
  pts: number;
  tr: string;
  p: number;
  b: boolean;
  kv: Record<number, string>;
}

export function readIntent(value: JsonValue | undefined, h: string): Intent | null {
  if (!isObj(value) || value.h !== h) return null;
  const st = int(value.st, 0, 100_000);
  const m = value.m === 'c' || value.m === 'p' ? value.m : null;
  const k = value.k === 'bid' || value.k === 'pass' || value.k === 'coinche' || value.k === 'surcoinche' ? value.k : 'pass';
  if (st === null || !m) return null;
  return {
    st,
    m,
    k,
    pts: int(value.pts, 0, 1000) ?? 0,
    tr: text(value.tr, 10) ?? '',
    p: int(value.p, 0, POSITIONS - 1) ?? -1,
    b: value.b === true,
    kv: readKeyMap(value.kv),
  };
}

export interface Box {
  to: number;
  ps: number[];
  iv: string;
  ct: string;
}

export function readGrants(value: JsonValue | undefined, h: string): Box[] {
  if (!isObj(value) || value.h !== h || !Array.isArray(value.b)) return [];
  const boxes: Box[] = [];
  for (const raw of value.b.slice(0, SEATS)) {
    if (!isObj(raw)) continue;
    const to = int(raw.to, 0, SEATS - 1);
    const ps = ints(raw.ps, 0, POSITIONS - 1, POSITIONS);
    const iv = text(raw.iv, 64);
    const ct = text(raw.ct, 12_000);
    if (to === null || !ps || !iv || !ct) continue;
    boxes.push({ to, ps, iv, ct });
  }
  return boxes;
}

export type Phase = 'deal' | 'play' | 'end';

export interface Flow {
  h: string;
  st: number;
  at: number;
  ph: Phase;
  own: number[];
  kv: Record<number, string>;
  pc: Record<number, number>;
  g: Game;
  over: boolean;
}

export function readFlow(value: JsonValue | undefined, round: RoundRecord | null): Flow | null {
  if (!round || !isObj(value) || value.h !== round.h) return null;
  const st = int(value.st, 0, 100_000);
  const ph = value.ph === 'deal' || value.ph === 'play' || value.ph === 'end' ? value.ph : null;
  const own = ints(value.own, 0, SEATS - 1, POSITIONS);
  const g = readEngine(value.g);
  if (st === null || !ph || !own || own.length !== POSITIONS || !g || g.hands.some((hand) => hand !== null)) return null;
  const pc: Record<number, number> = {};
  if (isObj(value.pc)) {
    for (const [position, card] of Object.entries(value.pc)) {
      const index = Number(position);
      if (Number.isInteger(index) && index >= 0 && index < POSITIONS && typeof card === 'number' && DECK.includes(card)) pc[index] = card;
    }
  }
  return { h: round.h, st, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0, ph, own, kv: readKeyMap(value.kv), pc, g, over: value.over === true };
}

export function sealedDeck(passes: readonly (string[] | null)[], rekeys: readonly (string[] | null)[], lockers: number): string[] | null {
  if (lockers === 1) return passes[0] ?? null;
  return rekeys[lockers - 2] ?? null;
}
