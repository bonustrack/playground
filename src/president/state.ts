import type { JsonValue } from '../activities/types';
import { DECK_SIZE, isDeckKey, isDeckValue } from '../poker/crypto';
import {
  DEFAULT_SETTINGS,
  MAX_PLAYERS,
  ROUND_CHOICES,
  SCORE_CHOICES,
  TIMER_CHOICES,
  type BotLevel,
  type Gift,
  type RoundState,
  type Settings,
  type TrickPlay,
} from './rules';

type Raw = Readonly<Record<string, JsonValue>>;
type Obj = Record<string, JsonValue>;

const ID = /^[\w-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_NAME = 28;
export const MAX_BOTS = MAX_PLAYERS - 1;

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
  results: 'res',
  member: (pid: string): string => `m.${pid}`,
  live: (seat: number): string => `s.${seat}`,
  pass: (index: number): string => `x.${index}`,
  rekey: (index: number): string => `y.${index}`,
  keys: (seat: number): string => `k.${seat}`,
  intent: (seat: number): string => `a.${seat}`,
  grants: (seat: number): string => `w.${seat}`,
} as const;

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];

export function readSettings(value: JsonValue | undefined): Settings {
  if (!isObj(value)) return DEFAULT_SETTINGS;
  const pick = <T extends number>(raw: JsonValue | undefined, choices: readonly T[], fallback: T): T =>
    choices.find((choice) => choice === raw) ?? fallback;
  return {
    ouRien: typeof value.ouRien === 'boolean' ? value.ouRien : DEFAULT_SETTINGS.ouRien,
    revolution: typeof value.revolution === 'boolean' ? value.revolution : DEFAULT_SETTINGS.revolution,
    noTwoFinish: typeof value.noTwoFinish === 'boolean' ? value.noTwoFinish : DEFAULT_SETTINGS.noTwoFinish,
    names: value.names === 'classic' ? 'classic' : 'family',
    goal: value.goal === 'score' ? 'score' : 'rounds',
    rounds: pick(value.rounds, ROUND_CHOICES, 5),
    score: pick(value.score, SCORE_CHOICES, 15),
    bot: LEVELS.find((level) => level === value.bot) ?? DEFAULT_SETTINGS.bot,
    timer: pick(value.timer, TIMER_CHOICES, 30),
  };
}

export interface Member {
  pid: string;
  sid: string;
  nm: string;
  co: string;
  av: string;
  pub: string;
  at: number;
}

export function readMembers(state: Raw): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('m.') || !isObj(value)) continue;
    const pid = id(key.slice(2));
    const sid = id(value.sid);
    const pub = text(value.pub, 200);
    if (!pid || !sid || !pub) continue;
    members.push({ pid, sid, nm: text(value.nm, MAX_NAME) ?? 'Player', co: color(value.co), av: text(value.av, 80) ?? '', pub, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0 });
  }
  return members.sort((a, b) => a.at - b.at || a.pid.localeCompare(b.pid));
}

export function readBots(value: JsonValue | undefined): number {
  return int(value, 0, MAX_BOTS) ?? 0;
}

export interface SeatInfo {
  bot: boolean;
  pid: string;
  nm: string;
  co: string;
  av: string;
  pub: string;
}

export interface GameRecord {
  id: string;
  at: number;
  seats: SeatInfo[];
  cfg: Settings;
}

export function readGame(value: JsonValue | undefined): GameRecord | null {
  if (!isObj(value) || !Array.isArray(value.seats)) return null;
  const gid = id(value.id);
  if (!gid || value.seats.length < 3 || value.seats.length > MAX_PLAYERS) return null;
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
    });
  }
  if (!seats.some((seat) => !seat.bot)) return null;
  return { id: gid, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0, seats, cfg: readSettings(value.cfg) };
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
  const seat = int(value.seat, 0, game.seats.length - 1);
  if (seat === null || game.seats[seat]?.bot !== false) return null;
  return { seat, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0 };
}

export interface RoundRecord {
  n: number;
  h: string;
  dealer: number;
  lockers: number[];
  hold: number;
  start: number;
  plan: Gift[];
  at: number;
}

export function readRound(value: JsonValue | undefined, game: GameRecord | null): RoundRecord | null {
  if (!game || !isObj(value) || value.g !== game.id) return null;
  const players = game.seats.length;
  const n = int(value.n, 1, 10_000);
  const h = id(value.h);
  const dealer = int(value.dealer, 0, players - 1);
  const hold = int(value.hold, 0, players - 1);
  const start = int(value.start, 0, players - 1);
  const lockers = ints(value.lockers, 0, players - 1, players);
  if (n === null || !h || dealer === null || hold === null || start === null || !lockers || lockers.length === 0) return null;
  if (new Set(lockers).size !== lockers.length || !lockers.includes(hold) || lockers.some((seat) => game.seats[seat]?.bot !== false)) return null;
  const plan: Gift[] = [];
  if (Array.isArray(value.plan)) {
    for (const raw of value.plan.slice(0, 4)) {
      if (!isObj(raw)) return null;
      const from = int(raw.from, 0, players - 1);
      const to = int(raw.to, 0, players - 1);
      const count = int(raw.n, 1, 2);
      if (from === null || to === null || count === null || from === to) return null;
      plan.push({ from, to, n: count, best: raw.best === true });
    }
  }
  return { n, h, dealer, lockers, hold, start, plan, at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0 };
}

export function readValues(value: JsonValue | undefined, h: string): string[] | null {
  if (!isObj(value) || value.h !== h || !Array.isArray(value.v) || value.v.length !== DECK_SIZE) return null;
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
    if (Number.isInteger(index) && index >= 0 && index < DECK_SIZE && isDeckKey(key)) keys[index] = key;
  }
  return keys;
}

export function readKeys(value: JsonValue | undefined, h: string): Record<number, string> | null {
  if (!isObj(value) || value.h !== h) return null;
  return readKeyMap(value.k);
}

export interface Intent {
  st: number;
  m: 'p' | 'x' | 'g';
  p: number[];
  kv: Record<number, string>;
}

export function readIntent(value: JsonValue | undefined, h: string): Intent | null {
  if (!isObj(value) || value.h !== h) return null;
  const st = int(value.st, 0, 100_000);
  const m = value.m === 'p' || value.m === 'x' || value.m === 'g' ? value.m : null;
  const p = ints(value.p ?? [], 0, DECK_SIZE - 1, 4);
  if (st === null || !m || !p || new Set(p).size !== p.length) return null;
  return { st, m, p, kv: readKeyMap(value.kv) };
}

export interface Box {
  to: number;
  ps: number[];
  iv: string;
  ct: string;
}

export function readGrants(value: JsonValue | undefined, h: string, players: number): Box[] {
  if (!isObj(value) || value.h !== h || !Array.isArray(value.b)) return [];
  const boxes: Box[] = [];
  for (const raw of value.b.slice(0, MAX_PLAYERS)) {
    if (!isObj(raw)) continue;
    const to = int(raw.to, 0, players - 1);
    const ps = ints(raw.ps, 0, DECK_SIZE - 1, DECK_SIZE);
    const iv = text(raw.iv, 64);
    const ct = text(raw.ct, 12_000);
    if (to === null || !ps || !iv || !ct) continue;
    boxes.push({ to, ps, iv, ct });
  }
  return boxes;
}

export type Phase = 'deal' | 'swap' | 'play' | 'end';

export interface Swap extends Gift {
  p: number[] | null;
}

export interface Flow {
  h: string;
  st: number;
  at: number;
  ph: Phase;
  own: number[];
  kv: Record<number, string>;
  pc: Record<number, number>;
  r: RoundState | null;
  sw: Swap[];
  prev: TrickPlay[] | null;
  over: boolean;
}

function readPlays(value: JsonValue | undefined, players: number): TrickPlay[] | null {
  if (!Array.isArray(value) || value.length > 200) return null;
  const plays: TrickPlay[] = [];
  for (const raw of value) {
    if (!isObj(raw)) return null;
    const s = int(raw.s, 0, players - 1);
    const c = ints(raw.c, 0, DECK_SIZE - 1, 4);
    if (s === null || !c) return null;
    plays.push({ s, c });
  }
  return plays;
}

function readRoundState(value: JsonValue | undefined, players: number): RoundState | null {
  if (!isObj(value) || !isObj(value.trick)) return null;
  const left = ints(value.left, 0, DECK_SIZE, players);
  const out = ints(value.out, 0, players - 1, players);
  const bottom = ints(value.bottom, 0, players - 1, players);
  const turn = int(value.turn, -1, players - 1);
  const trick = value.trick;
  const lead = int(trick.lead, 0, players - 1);
  const plays = readPlays(trick.plays, players);
  if (!left || left.length !== players || !out || !bottom || turn === null || lead === null || !plays) return null;
  let top: RoundState['trick']['top'] = null;
  if (isObj(trick.top)) {
    const s = int(trick.top.s, 0, players - 1);
    const v = int(trick.top.v, 0, 12);
    const n = int(trick.top.n, 1, 4);
    if (s === null || v === null || n === null) return null;
    top = { s, v, n };
  }
  let closed: RoundState['closed'] = null;
  if (isObj(value.closed)) {
    const s = int(value.closed.s, 0, players - 1);
    const why = value.closed.why;
    if (s !== null && (why === 'two' || why === 'four' || why === 'pass' || why === 'out')) closed = { s, why };
  }
  return {
    left,
    turn,
    trick: {
      lead,
      top,
      lock: int(trick.lock, 0, 12),
      streak: int(trick.streak, 0, 16) ?? 0,
      passes: int(trick.passes, 0, 100) ?? 0,
      plays,
    },
    out,
    bottom,
    rev: value.rev === true,
    done: value.done === true,
    closed,
    tricks: int(value.tricks, 0, 1000) ?? 0,
  };
}

export function readFlow(value: JsonValue | undefined, round: RoundRecord | null, players: number): Flow | null {
  if (!round || !isObj(value) || value.h !== round.h) return null;
  const st = int(value.st, 0, 100_000);
  const ph = value.ph === 'deal' || value.ph === 'swap' || value.ph === 'play' || value.ph === 'end' ? value.ph : null;
  const own = ints(value.own, 0, players - 1, DECK_SIZE);
  if (st === null || !ph || !own || own.length !== DECK_SIZE) return null;
  const pc: Record<number, number> = {};
  if (isObj(value.pc)) {
    for (const [position, card] of Object.entries(value.pc)) {
      const index = Number(position);
      const parsed = int(card, 0, DECK_SIZE - 1);
      if (Number.isInteger(index) && index >= 0 && index < DECK_SIZE && parsed !== null) pc[index] = parsed;
    }
  }
  const sw: Swap[] = [];
  if (Array.isArray(value.sw)) {
    for (const raw of value.sw.slice(0, 4)) {
      if (!isObj(raw)) continue;
      const from = int(raw.from, 0, players - 1);
      const to = int(raw.to, 0, players - 1);
      const n = int(raw.n, 1, 2);
      if (from === null || to === null || n === null) continue;
      sw.push({ from, to, n, best: raw.best === true, p: raw.p === null ? null : ints(raw.p, 0, DECK_SIZE - 1, 2) });
    }
  }
  return {
    h: round.h,
    st,
    at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    ph,
    own,
    kv: readKeyMap(value.kv),
    pc,
    r: readRoundState(value.r, players),
    sw,
    prev: value.prev === null ? null : readPlays(value.prev, players),
    over: value.over === true,
  };
}

export interface ResultRow {
  n: number;
  order: number[];
}

export function readResults(value: JsonValue | undefined, game: GameRecord | null): ResultRow[] {
  if (!game || !isObj(value) || value.g !== game.id || !Array.isArray(value.rows)) return [];
  const players = game.seats.length;
  const rows: ResultRow[] = [];
  for (const raw of value.rows.slice(0, 200)) {
    if (!isObj(raw)) continue;
    const n = int(raw.n, 1, 10_000);
    const order = ints(raw.order, 0, players - 1, players);
    if (n === null || !order || order.length !== players || new Set(order).size !== players) continue;
    if (!rows.some((row) => row.n === n)) rows.push({ n, order });
  }
  return rows.sort((a, b) => a.n - b.n);
}

export function sealedDeck(passes: readonly (string[] | null)[], rekeys: readonly (string[] | null)[], lockers: number): string[] | null {
  if (lockers === 1) return passes[0] ?? null;
  return rekeys[lockers - 2] ?? null;
}
