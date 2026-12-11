import type { JsonValue } from '../activities/types';
import type { Level } from './bots';
import { THROW_KINDS, type Kind, type Launch, type SimEvent, type Track } from './physics';
import {
  DEFAULT_SETTINGS,
  FORMAT_IDS,
  SEATS,
  TARGETS,
  type Ball,
  type Circle,
  type Game,
  type Mene,
  type MeneResult,
  type Played,
  type Point,
  type Settings,
  type Team,
  type Why,
} from './rules';

type Raw = Readonly<Record<string, JsonValue>>;
type Obj = Record<string, JsonValue>;

const ID = /^[\w-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_NAME = 28;

export const LEVELS: readonly Level[] = ['easy', 'normal', 'hard'];
export const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export const KEY = {
  cfg: 'cfg',
  bots: 'nb',
  game: 'g',
  referee: 'rf',
  flow: 'f',
  member: (pid: string): string => `m.${pid}`,
  live: (seat: number): string => `s.${seat}`,
  intent: (seat: number): string => `a.${seat}`,
} as const;

export const isObj = (value: JsonValue | undefined): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const int = (value: JsonValue | undefined, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
const num = (value: JsonValue | undefined, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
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
const team = (value: JsonValue | undefined): Team | null => (value === 0 || value === 1 ? value : null);
const stamp = (value: JsonValue | undefined): number => int(value, 0, Number.MAX_SAFE_INTEGER) ?? 0;

function ints(value: JsonValue | undefined, min: number, max: number, limit: number): number[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  const list: number[] = [];
  for (const item of value) {
    const number = int(item, min, max);
    if (number === null) return null;
    list.push(number);
  }
  return list;
}

export function readSettings(value: JsonValue | undefined): Settings {
  const raw = isObj(value) ? value : {};
  return {
    format: FORMAT_IDS.find((item) => item === raw.format) ?? DEFAULT_SETTINGS.format,
    target: TARGETS.find((item) => item === raw.target) ?? DEFAULT_SETTINGS.target,
  };
}

export interface Member {
  pid: string;
  sid: string;
  nm: string;
  co: string;
  av: string;
  at: number;
  seat: number;
}

export function readMembers(state: Raw): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('m.') || !isObj(value)) continue;
    const pid = id(key.slice(2));
    const sid = id(value.sid);
    const seat = int(value.seat, 0, SEATS - 1);
    if (!pid || !sid || seat === null) continue;
    members.push({ pid, sid, nm: text(value.nm, MAX_NAME) ?? 'Player', co: color(value.co), av: text(value.av, 80) ?? '', at: stamp(value.at), seat });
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
  lvl: Level;
}

export interface GameRecord {
  id: string;
  at: number;
  seats: (SeatInfo | null)[];
  cfg: Settings;
}

export function readGameRecord(value: JsonValue | undefined): GameRecord | null {
  if (!isObj(value) || !Array.isArray(value.seats) || value.seats.length !== SEATS) return null;
  const gid = id(value.id);
  if (!gid) return null;
  const seats: (SeatInfo | null)[] = [];
  for (const raw of value.seats) {
    if (raw === null) {
      seats.push(null);
      continue;
    }
    if (!isObj(raw)) return null;
    const pid = id(raw.pid);
    if (!pid || seats.some((seat) => seat?.pid === pid)) return null;
    seats.push({ bot: raw.bot === true, pid, nm: text(raw.nm, MAX_NAME) ?? 'Player', co: color(raw.co), av: text(raw.av, 80) ?? '', lvl: level(raw.lvl) ?? 'normal' });
  }
  if (!seats.some((seat) => seat && !seat.bot)) return null;
  return { id: gid, at: stamp(value.at), seats, cfg: readSettings(value.cfg) };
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
  return { sid, away: stamp(value.away), left: value.left === true, hid: value.hid === true };
}

export interface Referee {
  seat: number;
  at: number;
}

export function readReferee(value: JsonValue | undefined, game: GameRecord | null): Referee | null {
  if (!game || !isObj(value) || value.g !== game.id) return null;
  const seat = int(value.seat, 0, SEATS - 1);
  if (seat === null || game.seats[seat]?.bot !== false) return null;
  return { seat, at: stamp(value.at) };
}

function readPoint(value: JsonValue | undefined, limit = 12): Point | null {
  if (!isObj(value)) return null;
  const x = num(value.x, -limit, limit);
  const y = num(value.y, -limit, limit);
  return x === null || y === null ? null : { x, y };
}

function readBalls(value: JsonValue | undefined): Ball[] | null {
  if (!Array.isArray(value) || value.length > 18) return null;
  const balls: Ball[] = [];
  for (const raw of value) {
    const point = readPoint(raw);
    if (!point || !isObj(raw)) return null;
    const bid = int(raw.id, 1, 64);
    const seat = int(raw.seat, 0, SEATS - 1);
    if (bid === null || seat === null || balls.some((ball) => ball.id === bid)) return null;
    balls.push({ id: bid, seat, x: point.x, y: point.y });
  }
  return balls;
}

const WHYS: readonly Why[] = ['point', 'jack', 'tie', 'empty'];

function readResult(value: JsonValue | undefined): MeneResult | null {
  if (!isObj(value)) return null;
  const why = WHYS.find((item) => item === value.why);
  const points = int(value.points, 0, 18);
  if (!why || points === null) return null;
  return { team: team(value.team), points, why };
}

function readMene(value: JsonValue | undefined): Mene | null {
  if (!isObj(value)) return null;
  const n = int(value.n, 1, 500);
  const circle = readPoint(value.circle);
  const dir = isObj(value.circle) && (value.circle.dir === 1 || value.circle.dir === -1) ? value.circle.dir : null;
  const jackTeam = team(value.jackTeam);
  const jackSeat = int(value.jackSeat, 0, SEATS - 1);
  const phase = value.phase === 'jack' || value.phase === 'place' || value.phase === 'play' || value.phase === 'done' ? value.phase : null;
  const balls = readBalls(value.balls);
  const left = ints(value.left, 0, 3, SEATS);
  const thrown = int(value.thrown, 0, 64);
  if (n === null || !circle || dir === null || jackTeam === null || jackSeat === null || !phase || !balls || !left || left.length !== SEATS || thrown === null) return null;
  const jack = value.jack === null ? null : readPoint(value.jack);
  if (phase === 'play' && !jack) return null;
  return {
    n,
    circle: { x: circle.x, y: circle.y, dir } satisfies Circle,
    jackTeam,
    jackSeat,
    jack,
    jackOut: value.jackOut === true,
    phase,
    balls,
    left,
    thrown,
    last: team(value.last),
    next: team(value.next),
    alt: value.alt === true,
    result: readResult(value.result),
  };
}

export function readRulesGame(value: JsonValue | undefined): Game | null {
  if (!isObj(value) || !Array.isArray(value.scores) || !Array.isArray(value.history)) return null;
  const a = int(value.scores[0], 0, 99);
  const b = int(value.scores[1], 0, 99);
  const mene = readMene(value.mene);
  if (a === null || b === null || !mene) return null;
  const history: Played[] = [];
  for (const raw of value.history.slice(0, 400)) {
    const result = readResult(raw);
    const n = isObj(raw) ? int(raw.n, 1, 500) : null;
    if (!result || n === null) return null;
    history.push({ n, ...result });
  }
  return { cfg: readSettings(value.cfg), scores: [a, b], history, mene, winner: team(value.winner) };
}

export type ShotAct = 'jack' | 'boule' | 'place';

export interface Shot {
  tid: string;
  seat: number;
  act: ShotAct;
  st: number;
  bid: number;
  kind: Kind;
  launch: Launch | null;
  seed: number;
  spot: Point | null;
  frames: number;
  tracks: Track[];
  events: SimEvent[];
}

function readLaunch(value: JsonValue | undefined): Launch | null {
  if (!isObj(value) || !Array.isArray(value.p) || !Array.isArray(value.v) || value.p.length !== 3 || value.v.length !== 3) return null;
  const kind = [...THROW_KINDS, 'jack' as const].find((item) => item === value.k);
  const p = value.p.map((item) => num(item, -12, 12));
  const v = value.v.map((item) => num(item, -16, 16));
  if (!kind || p.some((item) => item === null) || v.some((item) => item === null)) return null;
  return { k: kind, p: p as [number, number, number], v: v as [number, number, number] };
}

const EVENT_KINDS: readonly SimEvent['k'][] = ['land', 'hit', 'wood', 'wall', 'out'];

function readTracks(value: JsonValue | undefined): Track[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const tracks: Track[] = [];
  for (const raw of value) {
    if (!isObj(raw)) return null;
    const tid = int(raw.id, 0, 64);
    const from = int(raw.from, 0, 2000);
    const pts = ints(raw.pts, -20_000, 20_000, 6000);
    if (tid === null || from === null || !pts || pts.length % 3 !== 0) return null;
    tracks.push({ id: tid, from, pts });
  }
  return tracks;
}

function readEvents(value: JsonValue | undefined): SimEvent[] | null {
  if (!Array.isArray(value) || value.length > 400) return null;
  const events: SimEvent[] = [];
  for (const raw of value) {
    if (!isObj(raw)) return null;
    const k = EVENT_KINDS.find((item) => item === raw.k);
    const f = int(raw.f, 0, 2000);
    const eid = int(raw.id, 0, 64);
    const s = int(raw.s, 0, 5000);
    const x = int(raw.x, -20_000, 20_000);
    const y = int(raw.y, -20_000, 20_000);
    if (!k || f === null || eid === null || s === null || x === null || y === null) return null;
    events.push({ k, f, id: eid, s, x, y });
  }
  return events;
}

export function readShot(value: JsonValue | undefined): Shot | null {
  if (!isObj(value)) return null;
  const tid = id(value.tid);
  const seat = int(value.seat, 0, SEATS - 1);
  const act = value.act === 'jack' || value.act === 'boule' || value.act === 'place' ? value.act : null;
  const st = int(value.st, 0, 1_000_000);
  const bid = int(value.bid, 0, 64);
  const seed = int(value.seed, 0, 2 ** 32);
  const frames = int(value.frames, 0, 2000);
  if (!tid || seat === null || !act || st === null || bid === null || seed === null || frames === null) return null;
  const launch = value.launch === null || value.launch === undefined ? null : readLaunch(value.launch);
  const spot = value.spot === null || value.spot === undefined ? null : readPoint(value.spot);
  const tracks = readTracks(value.tracks ?? []);
  const events = readEvents(value.events ?? []);
  if (!tracks || !events) return null;
  if (act === 'place' ? !spot : !launch) return null;
  const kind = launch?.k ?? 'jack';
  return { tid, seat, act, st, bid, kind, launch, seed, spot, frames, tracks, events };
}

export interface Flow {
  st: number;
  at: number;
  ph: 'play' | 'end';
  game: Game;
  last: Shot | null;
}

export function readFlow(value: JsonValue | undefined, record: GameRecord | null): Flow | null {
  if (!record || !isObj(value) || value.g !== record.id) return null;
  const st = int(value.st, 0, 1_000_000);
  const ph = value.ph === 'play' || value.ph === 'end' ? value.ph : null;
  const game = readRulesGame(value.game);
  if (st === null || !ph || !game) return null;
  return { st, at: stamp(value.at), ph, game, last: value.last ? readShot(value.last) : null };
}

export function readIntent(value: JsonValue | undefined, record: GameRecord | null): Shot | null {
  if (!record || !isObj(value) || value.g !== record.id) return null;
  return readShot(value.shot);
}
