import { translate } from '../language';
import type { JsonValue } from '../activities/types';
import { callCache } from '../history';
import { CELLS, isColumn, other, replay, sideAt, sideName, type Replay, type Side } from './rules';

type EndReason = 'four' | 'full' | 'resign' | 'timeout' | 'abandon' | 'abandon-draw' | 'abort';
export type ClaimKind = 'time' | 'gone' | 'gonedraw';
export type Score = readonly [number, number, number];

interface PersonInfo {
  name: string;
  color: string;
  avatar: string;
}

export interface SideRecord extends PersonInfo {
  v: number;
  gid: string;
  s: Side;
  sid: string;
  seat: string;
  bot: number;
  first: Side;
  tm: number;
  mt: string;
  n: number;
  sc: Score;
  from: string;
  vs: string;
  vsName: string;
  at: number;
  m: number[];
  rs: number | null;
  fl: number | null;
  ab: number | null;
  cl: { k: ClaimKind; at: number } | null;
  rm: string;
  rx: string;
}

interface GameResult {
  winner: Side | null;
  reason: EndReason;
  at: number;
  side: Side | null;
}

export interface Game {
  gid: string;
  a: SideRecord | null;
  b: SideRecord | null;
  creator: SideRecord;
  at: number;
  first: Side;
  tm: number;
  mt: string;
  n: number;
  prior: Score;
  bot: { side: Side; level: number } | null;
  status: 'pending' | 'live' | 'over';
  moves: number[];
  replay: Replay;
  result: GameResult | null;
  rematch: { by: Side; n: string } | null;
}

export const TIMERS: readonly number[] = [0, 15, 30, 60];

const ID = /^[a-z0-9]{4,12}$/;
const SESSION = /^[\w.:-]{1,64}$/;
const MAX_NAME = 40;
const MAX_SCORE = 9999;
const SIDE_KEY = /^g:([a-z0-9]{4,12}):([ab])$/;
export const sideKey = (gid: string, side: Side): string => `g:${gid}:${side}`;

type JsonObject = { [key: string]: JsonValue };

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: JsonValue | undefined, max = MAX_NAME): string => (typeof value === 'string' ? value.slice(0, max) : '');
const count = (value: JsonValue | undefined, max = CELLS): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null;
const nonce = (value: JsonValue | undefined): string => (typeof value === 'string' && ID.test(value) ? value : '');
const sideOf = (value: JsonValue | undefined): Side => (value === 'b' ? 'b' : 'a');

export function randomId(length = 8): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function score(value: JsonValue | undefined): Score {
  if (!Array.isArray(value) || value.length !== 3) return [0, 0, 0];
  const [a, b, d] = value.map((item) => count(item, MAX_SCORE) ?? 0);
  return [a ?? 0, b ?? 0, d ?? 0];
}

function parseSide(value: JsonValue | undefined, gid: string, side: Side): SideRecord | null {
  if (!isObject(value)) return null;
  if (value.gid !== gid || value.s !== side || typeof value.sid !== 'string' || !SESSION.test(value.sid)) return null;
  const moves = Array.isArray(value.m) ? value.m.slice(0, CELLS / 2) : [];
  if (!moves.every(isColumn)) return null;
  const claim = isObject(value.cl) ? value.cl : null;
  const claimKind = claim && (claim.k === 'time' || claim.k === 'gone' || claim.k === 'gonedraw') ? claim.k : null;
  const claimAt = claim ? count(claim.at) : null;
  const bot = typeof value.bot === 'number' && Number.isInteger(value.bot) && value.bot >= 0 && value.bot <= 3 ? value.bot : 0;
  const timer = typeof value.tm === 'number' && TIMERS.includes(value.tm) ? value.tm : 0;
  return {
    v: typeof value.v === 'number' && Number.isFinite(value.v) ? value.v : 0,
    gid,
    s: side,
    sid: value.sid,
    seat: text(value.seat, 24),
    name: text(value.name) || sideName(side),
    color: text(value.color, 16) || '#888888',
    avatar: text(value.avatar, 120),
    bot,
    first: sideOf(value.first),
    tm: timer,
    mt: nonce(value.mt),
    n: count(value.n, MAX_SCORE) ?? 1,
    sc: score(value.sc),
    from: text(value.from, 24),
    vs: text(value.vs, 64),
    vsName: text(value.vsName),
    at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0,
    m: moves,
    rs: count(value.rs),
    fl: count(value.fl),
    ab: count(value.ab),
    cl: claimKind !== null && claimAt !== null ? { k: claimKind, at: claimAt } : null,
    rm: nonce(value.rm),
    rx: nonce(value.rx),
  };
}

export function sideToJson(record: SideRecord): JsonValue {
  return {
    v: record.v,
    gid: record.gid,
    s: record.s,
    sid: record.sid,
    seat: record.seat,
    name: record.name,
    color: record.color,
    avatar: record.avatar,
    bot: record.bot,
    first: record.first,
    tm: record.tm,
    mt: record.mt,
    n: record.n,
    sc: [...record.sc],
    from: record.from,
    vs: record.vs,
    vsName: record.vsName,
    at: record.at,
    m: [...record.m],
    rs: record.rs,
    fl: record.fl,
    ab: record.ab,
    cl: record.cl ? { k: record.cl.k, at: record.cl.at } : null,
    rm: record.rm,
    rx: record.rx,
  };
}

export type SideBase = Omit<SideRecord, 'v' | 'm' | 'rs' | 'fl' | 'ab' | 'cl' | 'rm' | 'rx'>;

export function emptySide(base: SideBase): SideRecord {
  return { ...base, v: 1, m: [], rs: null, fl: null, ab: null, cl: null, rm: '', rx: '' };
}

export const turnOfGame = (game: Game): Side => sideAt(game.first, game.moves.length);
export const movesMadeBy = (first: Side, side: Side, plies: number): number =>
  side === first ? Math.ceil(plies / 2) : Math.floor(plies / 2);

function mergeMoves(first: Side, a: SideRecord | null, b: SideRecord | null): number[] {
  const moves: number[] = [];
  for (let ply = 0; ply < CELLS; ply++) {
    const side = sideAt(first, ply);
    const record = side === 'a' ? a : b;
    const move = record?.m[Math.floor(ply / 2)];
    if (!record || move === undefined) break;
    moves.push(move);
  }
  return moves;
}

const PRIORITY = { board: 0, flag: 1, time: 2, resign: 3, gone: 4, abort: 5 } as const;

interface Ending extends GameResult {
  priority: number;
}

function endings(first: Side, a: SideRecord, b: SideRecord, length: number, board: Replay): Ending[] {
  const list: Ending[] = [];
  const add = (winner: Side | null, reason: EndReason, at: number, side: Side | null, priority: number): void => {
    list.push({ winner, reason, at, side, priority });
  };
  if (board.end)
    add(
      board.end.winner,
      board.end.winner ? 'four' : 'full',
      board.end.ply,
      board.end.winner ? other(board.end.winner) : null,
      PRIORITY.board,
    );
  for (const record of [a, b]) {
    const side = record.s;
    if (record.rs !== null) add(other(side), 'resign', Math.min(record.rs, length), side, PRIORITY.resign);
    if (record.fl !== null && record.fl === length && sideAt(first, length) === side)
      add(other(side), 'timeout', length, side, PRIORITY.flag);
    if (record.ab !== null && record.ab < 2) add(null, 'abort', Math.min(record.ab, length), side, PRIORITY.abort);
    if (record.cl && record.cl.at === length) {
      if (record.cl.k === 'time' && sideAt(first, length) === other(side)) add(side, 'timeout', length, other(side), PRIORITY.time);
      if (record.cl.k === 'gone') add(side, 'abandon', length, other(side), PRIORITY.gone);
      if (record.cl.k === 'gonedraw') add(null, 'abandon-draw', length, other(side), PRIORITY.gone);
    }
  }
  return list.sort((left, right) => left.at - right.at || left.priority - right.priority);
}

export function scoreAfter(game: Game): Score {
  const [a, b, d] = game.prior;
  const result = game.result;
  if (!result || result.reason === 'abort') return game.prior;
  if (result.winner === 'a') return [a + 1, b, d];
  if (result.winner === 'b') return [a, b + 1, d];
  return [a, b, d + 1];
}

function deriveGame(gid: string, a: SideRecord | null, b: SideRecord | null, origins: ReadonlySet<string>): Game | null {
  const creator = a && b ? (a.at <= b.at ? a : b) : (a ?? b);
  if (!creator) return null;
  const first = creator.first;
  const merged = mergeMoves(first, a, b);
  let board = replay(merged, first);
  let moves = merged.slice(0, board.plies.length);
  const botSide: Side | null = a && a.bot > 0 ? 'a' : b && b.bot > 0 ? 'b' : null;
  const bot = botSide ? { side: botSide, level: (botSide === 'a' ? a : b)?.bot ?? 1 } : null;
  const base = {
    gid,
    a,
    b,
    creator,
    at: creator.at,
    first,
    tm: bot ? 0 : creator.tm,
    mt: creator.mt,
    n: creator.n,
    prior: creator.sc,
    bot,
  };
  if (!a || !b) {
    const aborted = creator.ab !== null;
    return {
      ...base,
      moves,
      replay: board,
      status: aborted ? 'over' : 'pending',
      result: aborted ? { winner: null, reason: 'abort', at: 0, side: creator.s } : null,
      rematch: null,
    };
  }
  const ending = endings(first, a, b, moves.length, board)[0] ?? null;
  const result: GameResult | null = ending ? { winner: ending.winner, reason: ending.reason, at: ending.at, side: ending.side } : null;
  if (result && result.at < moves.length) {
    moves = moves.slice(0, result.at);
    board = replay(moves, first);
  }
  const status = result ? 'over' : 'live';
  const pendingRematch = (requester: SideRecord, responder: SideRecord): { by: Side; n: string } | null =>
    requester.rm && responder.rx !== requester.rm && !origins.has(requester.rm) ? { by: requester.s, n: requester.rm } : null;
  return {
    ...base,
    moves,
    replay: board,
    status,
    result,
    rematch: status === 'over' && a.bot === 0 && b.bot === 0 ? (pendingRematch(a, b) ?? pendingRematch(b, a)) : null,
  };
}

const parsedSides = new WeakMap<object, { gid: string; side: Side; record: SideRecord | null }>();
const derivedGames = callCache(new Map<string, { a: SideRecord | null; b: SideRecord | null; rematchKey: string; game: Game | null }>());
const DERIVED_LIMIT = 200;

function readSide(value: JsonValue, gid: string, side: Side): SideRecord | null {
  if (!isObject(value)) return null;
  const known = parsedSides.get(value);
  if (known && known.gid === gid && known.side === side) return known.record;
  const record = parseSide(value, gid, side);
  parsedSides.set(value, { gid, side, record });
  return record;
}

export function readGames(state: Readonly<Record<string, JsonValue>>): Game[] {
  const sides = new Map<string, { a: SideRecord | null; b: SideRecord | null }>();
  for (const [key, value] of Object.entries(state)) {
    const match = SIDE_KEY.exec(key);
    if (!match) continue;
    const gid = match[1] ?? '';
    const side = sideOf(match[2]);
    const record = readSide(value, gid, side);
    if (!record) continue;
    const entry = sides.get(gid) ?? { a: null, b: null };
    entry[side] = record;
    sides.set(gid, entry);
  }
  const origins = new Set<string>();
  for (const entry of sides.values()) {
    for (const record of [entry.a, entry.b]) if (record?.from) origins.add(record.from);
  }
  const games: Game[] = [];
  for (const [gid, entry] of sides) {
    const rematchKey = `${entry.a?.rm && origins.has(entry.a.rm) ? 1 : 0}${entry.b?.rm && origins.has(entry.b.rm) ? 1 : 0}`;
    const known = derivedGames.get(gid);
    let game: Game | null;
    if (known && known.a === entry.a && known.b === entry.b && known.rematchKey === rematchKey) {
      game = known.game;
    } else {
      game = deriveGame(gid, entry.a, entry.b, origins);
      derivedGames.delete(gid);
      derivedGames.set(gid, { a: entry.a, b: entry.b, rematchKey, game });
      while (derivedGames.size > DERIVED_LIMIT) {
        const oldest = derivedGames.keys().next().value;
        if (oldest === undefined) break;
        derivedGames.delete(oldest);
      }
    }
    if (game) games.push(game);
  }
  return games.sort((left, right) => right.at - left.at || (left.gid < right.gid ? -1 : 1));
}

export function playerName(game: Game, side: Side): string {
  const record = game[side];
  if (record) return record.name;
  return sideName(side);
}

export function resultTitle(game: Game, mySide: Side | null): string {
  const result = game.result;
  if (!result) return '';
  if (result.reason === 'abort') return translate('Game cancelled');
  if (!result.winner) return translate('Draw');
  if (mySide) return result.winner === mySide ? translate('You won') : translate('You lost');
  return translate('{0} won', playerName(game, result.winner));
}

export function resultReason(game: Game, mySide: Side | null): string {
  const result = game.result;
  if (!result) return '';
  const who = (side: Side | null): string => (side === null ? translate('Someone') : side === mySide ? translate('You') : playerName(game, side));
  switch (result.reason) {
    case 'four':
      return translate('Four in a row');
    case 'full':
      return translate('The board is full');
    case 'resign':
      return result.side === mySide ? translate('You gave up') : translate('{0} gave up', who(result.side));
    case 'timeout':
      return result.side === mySide ? translate('You ran out of time') : translate('{0} ran out of time', who(result.side));
    case 'abandon':
    case 'abandon-draw':
      return translate('{0} left the game', who(result.side));
    case 'abort':
      return game.a && game.b ? translate('{0} cancelled the game', who(result.side)) : translate('The game never started');
  }
}

export function timerLabel(seconds: number): string {
  return seconds === 0 ? translate('No timer') : translate('{0} s per move', seconds);
}
