import type { JsonValue } from '../activities/types';
import { BOT_LEVELS, type BotLevel } from './bots';
import { isDeckKey, isDeckValue, DECK_SIZE } from './crypto';
import { deckPositions, type Act, type ActKind, type HandRecord, type SeatSnap } from './rules';

export const SEAT_COUNT = 9;
export const MAX_HISTORY = 12;
const MAX_NAME = 28;
const ID = /^[\w-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_CHIPS = 1_000_000_000;

export interface TableConfig {
  sb: number;
  bb: number;
  ante: number;
  buyIn: number;
  timer: number;
  bank: number;
  rise: number;
  since: number;
  by: string;
}

export const DEFAULT_CONFIG: TableConfig = { sb: 1, bb: 2, ante: 0, buyIn: 100, timer: 20, bank: 30, rise: 0, since: 0, by: '' };
export const BLIND_STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200];

export interface SeatRecord {
  pid: string;
  sid: string;
  nm: string;
  co: string;
  av: string;
  buy: number;
  out: boolean;
  at: number;
  lv?: BotLevel;
}

export interface Runner {
  h: string;
  pid: string;
  sid: string;
}

export interface KeyRecord {
  keys: Record<number, string>;
  muck: boolean;
  show: boolean;
  gone: boolean;
}

export interface Summary {
  n: number;
  at: number;
  sb: number;
  bb: number;
  board: number[];
  players: { s: number; nm: string; co: string; av: string; st: number; net: number; cards: number[]; folded: boolean }[];
  streets: { s: number; k: string; v: number }[][];
  pots: { amount: number; winners: number[]; hand: string; uncalled: boolean }[];
  aborted: string;
}

export interface TableView {
  cfg: TableConfig;
  seats: (SeatRecord | null)[];
  hand: HandRecord | null;
  passes: (string[] | null)[];
  rekeys: (string[] | null)[];
  keys: Map<number, KeyRecord>;
  acts: Record<number, Act[]>;
  timeouts: Set<number>;
  forcedMucks: Set<number>;
  abort: string | null;
  abortedBy: string | null;
  abortSeat: number | null;
  run: Runner | null;
  backup: { h: string; pid: string } | null;
  history: Summary[];
}

type Raw = Readonly<Record<string, JsonValue>>;
type Obj = Record<string, JsonValue>;

const isObj = (value: JsonValue | undefined): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const int = (value: JsonValue | undefined, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
const text = (value: JsonValue | undefined, max: number): string | null =>
  typeof value === 'string' && value.length <= max ? value : null;
const botLevel = (value: JsonValue | undefined): BotLevel | undefined => BOT_LEVELS.find((level) => level === value);
const id = (value: JsonValue | undefined): string => {
  const raw = text(value, 64);
  return raw && ID.test(raw) ? raw : '';
};

export const seatKey = (seat: number): string => `s${seat}`;
export const passKey = (index: number): string => `x${index}`;
export const rekeyKey = (index: number): string => `y${index}`;
export const keysKey = (seat: number): string => `k${seat}`;
export const actsKey = (seat: number): string => `a${seat}`;

export function blindsFor(cfg: TableConfig, now: number): { sb: number; bb: number; level: number; nextAt: number | null } {
  if (cfg.rise <= 0 || cfg.since <= 0) return { sb: cfg.sb, bb: cfg.bb, level: 0, nextAt: null };
  const span = cfg.rise * 60_000;
  const level = Math.min(BLIND_STEPS.length - 1, Math.max(0, Math.floor((now - cfg.since) / span)));
  const factor = BLIND_STEPS[level] ?? 1;
  const bb = Math.max(2, Math.round(cfg.bb * factor));
  const sb = Math.max(1, Math.round((cfg.sb * bb) / cfg.bb));
  return { sb, bb, level, nextAt: level < BLIND_STEPS.length - 1 ? cfg.since + (level + 1) * span : null };
}

function parseConfig(value: JsonValue | undefined): TableConfig {
  if (!isObj(value)) return DEFAULT_CONFIG;
  const bb = int(value.bb, 2, MAX_CHIPS) ?? DEFAULT_CONFIG.bb;
  return {
    bb,
    sb: Math.min(bb, int(value.sb, 1, MAX_CHIPS) ?? Math.max(1, Math.floor(bb / 2))),
    ante: Math.min(bb, int(value.ante, 0, MAX_CHIPS) ?? 0),
    buyIn: int(value.buyIn, 20, 1000) ?? DEFAULT_CONFIG.buyIn,
    timer: int(value.timer, 5, 120) ?? DEFAULT_CONFIG.timer,
    bank: int(value.bank, 0, 300) ?? DEFAULT_CONFIG.bank,
    rise: int(value.rise, 0, 120) ?? 0,
    since: int(value.since, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    by: text(value.by, MAX_NAME) ?? '',
  };
}

function parseSeat(value: JsonValue | undefined): SeatRecord | null {
  if (!isObj(value)) return null;
  const pid = text(value.pid, 64);
  const sid = text(value.sid, 64);
  const buy = int(value.buy, 1, MAX_CHIPS);
  if (!pid || !ID.test(pid) || !sid || !ID.test(sid) || buy === null) return null;
  const co = text(value.co, 7);
  const lv = botLevel(value.lv);
  return {
    pid,
    sid,
    nm: text(value.nm, MAX_NAME) ?? 'Player',
    co: co && COLOR.test(co) ? co : '#5b5bd6',
    av: text(value.av, 80) ?? '',
    buy,
    out: value.out === true,
    at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    ...(lv ? { lv } : {}),
  };
}

function parseHand(value: JsonValue | undefined): HandRecord | null {
  if (!isObj(value)) return null;
  const n = int(value.n, 1, Number.MAX_SAFE_INTEGER);
  const h = text(value.h, 64);
  const btn = int(value.btn, 0, SEAT_COUNT - 1);
  const sb = int(value.sb, 1, MAX_CHIPS);
  const bb = int(value.bb, 1, MAX_CHIPS);
  if (n === null || !h || !ID.test(h) || btn === null || sb === null || bb === null) return null;
  if (!Array.isArray(value.seats) || !Array.isArray(value.order)) return null;
  const seats: SeatSnap[] = [];
  for (const raw of value.seats) {
    if (!isObj(raw)) return null;
    const s = int(raw.s, 0, SEAT_COUNT - 1);
    const pid = text(raw.pid, 64);
    const st = int(raw.st, 0, MAX_CHIPS);
    const b = int(raw.b, 0, MAX_CHIPS);
    if (s === null || !pid || st === null || b === null || seats.some((seat) => seat.s === s)) return null;
    const co = text(raw.co, 7);
    const lv = botLevel(raw.lv);
    seats.push({
      s,
      pid,
      t: int(raw.t, 0, Number.MAX_SAFE_INTEGER) ?? 0,
      st,
      b,
      tb: int(raw.tb, 0, 600) ?? 0,
      nm: text(raw.nm, MAX_NAME) ?? 'Player',
      co: co && COLOR.test(co) ? co : '#5b5bd6',
      av: text(raw.av, 80) ?? '',
      ...(lv ? { lv } : {}),
    });
  }
  const order: number[] = [];
  for (const raw of value.order) {
    const seat = int(raw, 0, SEAT_COUNT - 1);
    if (seat === null || order.includes(seat) || !seats.some((snap) => snap.s === seat)) return null;
    order.push(seat);
  }
  if (order.length < 2 || deckPositions(order.length) > DECK_SIZE) return null;
  return {
    n,
    h,
    at: int(value.at, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    btn,
    sb,
    bb,
    ante: int(value.ante, 0, MAX_CHIPS) ?? 0,
    lvl: int(value.lvl, 0, 100) ?? 0,
    rn: id(value.rn),
    rs: id(value.rs),
    seats,
    order,
  };
}

function parseValues(value: JsonValue | undefined, h: string, length: number): string[] | null {
  if (!isObj(value) || value.h !== h || !Array.isArray(value.v) || value.v.length !== length) return null;
  const values: string[] = [];
  for (const item of value.v) {
    if (!isDeckValue(item)) return null;
    values.push(item);
  }
  return values;
}

function parseKeys(value: JsonValue | undefined, h: string, positions: number): KeyRecord | null {
  if (!isObj(value) || value.h !== h || !isObj(value.k)) return null;
  const keys: Record<number, string> = {};
  for (const [position, key] of Object.entries(value.k)) {
    const index = Number(position);
    if (Number.isInteger(index) && index >= 0 && index < positions && isDeckKey(key)) keys[index] = key;
  }
  return { keys, muck: value.m === 1, show: value.w === 1, gone: value.g === 1 };
}

const ACT_KINDS: ActKind[] = ['f', 'x', 'c', 'r'];

function parseActs(value: JsonValue | undefined, h: string): Act[] {
  if (!isObj(value) || value.h !== h || !Array.isArray(value.l)) return [];
  const acts: Act[] = [];
  for (const raw of value.l.slice(0, 400)) {
    if (!isObj(raw)) continue;
    const t = int(raw.t, 0, 10_000);
    const k = ACT_KINDS.find((kind) => kind === raw.k);
    if (t === null || !k) continue;
    acts.push({ t, k, v: int(raw.v, 0, MAX_CHIPS) ?? 0, u: int(raw.u, 0, 600) ?? 0 });
  }
  return acts;
}

function parseNumbers(value: JsonValue | undefined, max: number): Set<number> {
  const set = new Set<number>();
  if (!Array.isArray(value)) return set;
  for (const item of value.slice(0, 500)) {
    const number = int(item, 0, max);
    if (number !== null) set.add(number);
  }
  return set;
}

const historyKinds = new Set([...ACT_KINDS, 'sb', 'bb', 'ante', 'bet', 'allin']);
const chips = (value: JsonValue | undefined): boolean => int(value, 0, MAX_CHIPS * SEAT_COUNT) !== null;

export function parseSummary(value: JsonValue): Summary | null {
  if (
    !isObj(value) ||
    int(value.n, 1, Number.MAX_SAFE_INTEGER) === null ||
    int(value.at, 0, Number.MAX_SAFE_INTEGER) === null ||
    int(value.sb, 1, MAX_CHIPS) === null ||
    int(value.bb, 1, MAX_CHIPS) === null ||
    text(value.aborted, 120) === null
  )
    return null;
  const cards = new Set<number>();
  const validCards = (list: JsonValue | undefined, max: number): boolean => {
    if (!Array.isArray(list) || list.length > max) return false;
    for (const card of list) {
      const n = int(card, 0, 51);
      if (n === null || cards.has(n)) return false;
      cards.add(n);
    }
    return true;
  };
  if (!validCards(value.board, 5) || !Array.isArray(value.players) || value.players.length < 2 || value.players.length > SEAT_COUNT)
    return null;
  const seats = new Set<number>();
  for (const player of value.players) {
    if (!isObj(player)) return null;
    const seat = int(player.s, 0, SEAT_COUNT - 1);
    if (
      seat === null ||
      seats.has(seat) ||
      text(player.nm, MAX_NAME) === null ||
      text(player.av, 80) === null ||
      typeof player.co !== 'string' ||
      !COLOR.test(player.co) ||
      typeof player.folded !== 'boolean' ||
      !chips(player.st) ||
      int(player.net, -MAX_CHIPS * SEAT_COUNT, MAX_CHIPS * SEAT_COUNT) === null ||
      !validCards(player.cards, 2) ||
      !Array.isArray(player.cards) ||
      player.cards.length === 1
    )
      return null;
    seats.add(seat);
  }
  const playing = (seat: JsonValue | undefined): boolean => typeof seat === 'number' && seats.has(seat);
  if (!Array.isArray(value.streets) || value.streets.length !== 4) return null;
  for (const street of value.streets) {
    if (!Array.isArray(street) || street.length > 400) return null;
    for (const action of street)
      if (!isObj(action) || !playing(action.s) || typeof action.k !== 'string' || !historyKinds.has(action.k) || !chips(action.v))
        return null;
  }
  if (!Array.isArray(value.pots) || value.pots.length > SEAT_COUNT) return null;
  for (const pot of value.pots) {
    if (
      !isObj(pot) ||
      !chips(pot.amount) ||
      text(pot.hand, 120) === null ||
      typeof pot.uncalled !== 'boolean' ||
      !Array.isArray(pot.winners) ||
      !pot.winners.length ||
      pot.winners.length > seats.size ||
      !pot.winners.every(playing) ||
      new Set(pot.winners).size !== pot.winners.length
    )
      return null;
  }
  return value as unknown as Summary;
}

function parseHistory(value: JsonValue | undefined): Summary[] {
  if (!Array.isArray(value)) return [];
  const entries: Summary[] = [];
  for (const item of value) {
    const summary = parseSummary(item);
    if (summary) entries.push(summary);
    if (entries.length === MAX_HISTORY) break;
  }
  return entries;
}

export function readTable(state: Raw): TableView {
  const hand = parseHand(state.hand);
  const count = hand?.order.length ?? 0;
  const positions = deckPositions(count);
  const passes: (string[] | null)[] = [];
  const rekeys: (string[] | null)[] = [];
  const keys = new Map<number, KeyRecord>();
  const acts: Record<number, Act[]> = {};
  let timeouts = new Set<number>();
  let forcedMucks = new Set<number>();
  let abort: string | null = null;
  let abortedBy: string | null = null;
  let abortSeat: number | null = null;
  let run: Runner | null = null;
  let backup: { h: string; pid: string } | null = null;
  if (hand) {
    for (let i = 0; i < count; i++) passes.push(parseValues(state[passKey(i)], hand.h, i < count - 1 ? DECK_SIZE : positions));
    for (let i = 0; i < count - 1; i++) rekeys.push(parseValues(state[rekeyKey(i)], hand.h, positions));
    for (const seat of hand.order) {
      const record = parseKeys(state[keysKey(seat)], hand.h, positions);
      if (record) keys.set(seat, record);
      acts[seat] = parseActs(state[actsKey(seat)], hand.h);
    }
    const timeout = state.to;
    if (isObj(timeout) && timeout.h === hand.h) {
      timeouts = parseNumbers(timeout.t, 10_000);
      forcedMucks = parseNumbers(timeout.m, SEAT_COUNT - 1);
    }
    const aborted = state.ab;
    if (isObj(aborted) && aborted.h === hand.h) {
      abort = text(aborted.w, 40) ?? 'error';
      abortedBy = text(aborted.p, 64);
      abortSeat = int(aborted.s, 0, SEAT_COUNT - 1);
    }
    const runner = state.rn;
    if (isObj(runner) && runner.h === hand.h && id(runner.pid) && id(runner.sid))
      run = { h: hand.h, pid: id(runner.pid), sid: id(runner.sid) };
    const copy = state.bk;
    if (isObj(copy) && copy.h === hand.h && id(copy.pid)) backup = { h: hand.h, pid: id(copy.pid) };
  }
  return {
    cfg: parseConfig(state.cfg),
    seats: Array.from({ length: SEAT_COUNT }, (_, seat) => parseSeat(state[seatKey(seat)])),
    hand,
    passes,
    rekeys,
    keys,
    acts,
    timeouts,
    forcedMucks,
    abort,
    abortedBy,
    abortSeat,
    run,
    backup,
    history: parseHistory(state.hist),
  };
}

export function sealedDeck(view: TableView): string[] | null {
  const count = view.hand?.order.length ?? 0;
  if (count < 2) return null;
  return view.rekeys[count - 2] ?? null;
}

export function formatChips(amount: number): string {
  return Math.round(amount).toLocaleString('en-US');
}
