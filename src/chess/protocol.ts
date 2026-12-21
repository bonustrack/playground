import { translate } from '../language';
import type { JsonValue } from '../activities/types';
import { callCache } from '../history';
import { canMate, isUci, other, replay, sideName, type Replay, type Side } from './rules';

export type TimeControl = readonly [number, number];
export type SeekColor = Side | 'r';
export type EndReason =
  | 'checkmate'
  | 'resign'
  | 'timeout'
  | 'timeout-draw'
  | 'stalemate'
  | 'insufficient'
  | 'threefold'
  | 'fifty'
  | 'agreement'
  | 'abandon'
  | 'abandon-draw'
  | 'abort';
export type ClaimKind = 'time' | 'gone' | 'gonedraw';

export interface PersonInfo {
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
  hints: boolean;
  tc: TimeControl | null;
  from: string;
  vs: string;
  vsName: string;
  at: number;
  m: string[];
  t: number[];
  rs: number | null;
  fl: number | null;
  ab: number | null;
  ai: Side | '';
  cl: { k: ClaimKind; at: number } | null;
  dr: { n: string; om: number } | null;
  da: { n: string; at: number } | null;
  dx: string;
  tb: { n: string; at: number; to: number } | null;
  ta: string;
  tx: string;
  rm: string;
  rx: string;
}

export interface SeekRecord extends PersonInfo {
  id: string;
  sid: string;
  tc: TimeControl | null;
  side: SeekColor;
  to: string;
  at: number;
}

export interface GameResult {
  winner: Side | null;
  reason: EndReason;
  at: number;
  side: Side | null;
  idle: boolean;
}

export interface Game {
  gid: string;
  w: SideRecord | null;
  b: SideRecord | null;
  creator: SideRecord;
  at: number;
  tc: TimeControl | null;
  bot: { side: Side; level: number } | null;
  status: 'pending' | 'live' | 'over';
  moves: string[];
  spent: number[];
  replay: Replay;
  result: GameResult | null;
  drawOffer: { by: Side; n: string } | null;
  drawDeclined: { by: Side } | null;
  takeback: { by: Side; n: string; to: number } | null;
  takebackDeclined: { by: Side } | null;
  rematch: { by: Side; n: string } | null;
}

const ID = /^[a-z0-9]{4,12}$/;
const SESSION = /^[\w.:-]{1,64}$/;
const MAX_NAME = 40;
const MAX_MOVES = 600;
const MAX_TC_SECONDS = 3 * 3600;
const MAX_SPENT = 24 * 3600 * 1000;

const SIDE_KEY = /^g:([a-z0-9]{4,12}):([wb])$/;
const SEEK_KEY = /^q:(.+)$/;
export const sideKey = (gid: string, side: Side): string => `g:${gid}:${side}`;
export const seekKey = (sid: string): string => `q:${sid}`;

type JsonObject = { [key: string]: JsonValue };

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: JsonValue | undefined, max = MAX_NAME): string => (typeof value === 'string' ? value.slice(0, max) : '');
const count = (value: JsonValue | undefined): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_MOVES * 2 ? value : null;

function timeControl(value: JsonValue | undefined): TimeControl | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [base, inc] = value;
  if (typeof base !== 'number' || typeof inc !== 'number') return null;
  if (!Number.isFinite(base) || !Number.isFinite(inc) || base <= 0 || base > MAX_TC_SECONDS || inc < 0 || inc > 180) return null;
  return [base, inc];
}

function nonce(value: JsonValue | undefined): string {
  return typeof value === 'string' && ID.test(value) ? value : '';
}

export function randomId(length = 8): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function parseSide(value: JsonValue | undefined, gid: string, side: Side): SideRecord | null {
  if (!isObject(value)) return null;
  if (value.gid !== gid || value.s !== side || typeof value.sid !== 'string' || !SESSION.test(value.sid)) return null;
  const moves = Array.isArray(value.m) ? value.m.slice(0, MAX_MOVES) : [];
  if (!moves.every((move): move is string => typeof move === 'string' && isUci(move))) return null;
  const spentRaw = Array.isArray(value.t) ? value.t : [];
  const spent = moves.map((_, index) => {
    const item = spentRaw[index];
    return typeof item === 'number' && Number.isFinite(item) ? Math.min(MAX_SPENT, Math.max(0, Math.round(item))) : 0;
  });
  const claim = isObject(value.cl) ? value.cl : null;
  const claimKind = claim && (claim.k === 'time' || claim.k === 'gone' || claim.k === 'gonedraw') ? claim.k : null;
  const claimAt = claim ? count(claim.at) : null;
  const offer = isObject(value.dr) ? value.dr : null;
  const offerAt = offer ? count(offer.om) : null;
  const accept = isObject(value.da) ? value.da : null;
  const acceptAt = accept ? count(accept.at) : null;
  const takeback = isObject(value.tb) ? value.tb : null;
  const takebackAt = takeback ? count(takeback.at) : null;
  const takebackTo = takeback ? count(takeback.to) : null;
  const bot = typeof value.bot === 'number' && Number.isInteger(value.bot) && value.bot >= 0 && value.bot <= 8 ? value.bot : 0;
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
    hints: value.hints === true,
    tc: timeControl(value.tc),
    from: text(value.from, 24),
    vs: text(value.vs, 64),
    vsName: text(value.vsName),
    at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0,
    m: moves,
    t: spent,
    rs: count(value.rs),
    fl: count(value.fl),
    ab: count(value.ab),
    ai: value.ai === 'w' || value.ai === 'b' ? value.ai : '',
    cl: claimKind !== null && claimAt !== null ? { k: claimKind, at: claimAt } : null,
    dr: offer && nonce(offer.n) && offerAt !== null ? { n: nonce(offer.n), om: offerAt } : null,
    da: accept && nonce(accept.n) && acceptAt !== null ? { n: nonce(accept.n), at: acceptAt } : null,
    dx: nonce(value.dx),
    tb:
      takeback && nonce(takeback.n) && takebackAt !== null && takebackTo !== null && takebackTo < takebackAt
        ? { n: nonce(takeback.n), at: takebackAt, to: takebackTo }
        : null,
    ta: nonce(value.ta),
    tx: nonce(value.tx),
    rm: nonce(value.rm),
    rx: nonce(value.rx),
  };
}

export function sideToJson(record: SideRecord): JsonValue {
  const json: JsonObject = {
    v: record.v,
    gid: record.gid,
    s: record.s,
    sid: record.sid,
    seat: record.seat,
    name: record.name,
    color: record.color,
    avatar: record.avatar,
    bot: record.bot,
    hints: record.hints,
    tc: record.tc ? [record.tc[0], record.tc[1]] : null,
    from: record.from,
    vs: record.vs,
    vsName: record.vsName,
    at: record.at,
    m: [...record.m],
    t: [...record.t],
    rs: record.rs,
    fl: record.fl,
    ab: record.ab,
    ai: record.ai,
    cl: record.cl ? { k: record.cl.k, at: record.cl.at } : null,
    dr: record.dr ? { n: record.dr.n, om: record.dr.om } : null,
    da: record.da ? { n: record.da.n, at: record.da.at } : null,
    dx: record.dx,
    tb: record.tb ? { n: record.tb.n, at: record.tb.at, to: record.tb.to } : null,
    ta: record.ta,
    tx: record.tx,
    rm: record.rm,
    rx: record.rx,
  };
  return json;
}

function parseSeek(value: JsonValue | undefined, sid: string): SeekRecord | null {
  if (!isObject(value) || typeof value.id !== 'string' || !ID.test(value.id)) return null;
  const side = value.side === 'w' || value.side === 'b' ? value.side : 'r';
  return {
    id: value.id,
    sid,
    tc: timeControl(value.tc),
    side,
    to: text(value.to, 64),
    name: text(value.name) || translate('Someone'),
    color: text(value.color, 16) || '#888888',
    avatar: text(value.avatar, 120),
    at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0,
  };
}

export function seekToJson(seek: SeekRecord): JsonValue {
  return {
    id: seek.id,
    tc: seek.tc ? [seek.tc[0], seek.tc[1]] : null,
    side: seek.side,
    to: seek.to,
    name: seek.name,
    color: seek.color,
    avatar: seek.avatar,
    at: seek.at,
  };
}

export function emptySide(base: Omit<SideRecord, 'v' | 'm' | 't' | 'rs' | 'fl' | 'ab' | 'ai' | 'cl' | 'dr' | 'da' | 'dx' | 'tb' | 'ta' | 'tx' | 'rm' | 'rx'>): SideRecord {
  return { ...base, v: 1, m: [], t: [], rs: null, fl: null, ab: null, ai: '', cl: null, dr: null, da: null, dx: '', tb: null, ta: '', tx: '', rm: '', rx: '' };
}

const movesOf = (side: Side, plies: number): number => (side === 'w' ? Math.ceil(plies / 2) : Math.floor(plies / 2));

function mergeMoves(w: SideRecord | null, b: SideRecord | null): { moves: string[]; spent: number[] } {
  const moves: string[] = [];
  const spent: number[] = [];
  for (let ply = 0; ply < MAX_MOVES * 2; ply++) {
    const record = ply % 2 === 0 ? w : b;
    const index = Math.floor(ply / 2);
    const move = record?.m[index];
    if (!record || move === undefined) break;
    moves.push(move);
    spent.push(record.t[index] ?? 0);
  }
  return { moves, spent };
}

const PRIORITY = { position: 0, flag: 1, time: 2, resign: 3, agreement: 4, gone: 5, abort: 6 } as const;

interface Ending extends GameResult {
  priority: number;
}

function endings(w: SideRecord, b: SideRecord, length: number, game: Replay): Ending[] {
  const list: Ending[] = [];
  const finalFen = game.fens[game.fens.length - 1] ?? '';
  const add = (winner: Side | null, reason: EndReason, at: number, side: Side | null, priority: number, idle = false): void => {
    list.push({ winner, reason, at, side, idle, priority });
  };
  if (game.end) {
    const reason = game.end.reason;
    const loser = game.end.ply % 2 === 0 ? 'w' : 'b';
    add(reason === 'checkmate' ? other(loser) : null, reason, game.end.ply, reason === 'checkmate' ? loser : null, PRIORITY.position);
  }
  const lostOnTime = (loser: Side, at: number, priority: number): void => {
    const winner = other(loser);
    const draw = !canMate(finalFen, winner);
    add(draw ? null : winner, draw ? 'timeout-draw' : 'timeout', at, loser, priority);
  };
  for (const record of [w, b]) {
    const side = record.s;
    const opponent = side === 'w' ? b : w;
    if (record.rs !== null) add(other(side), 'resign', Math.min(record.rs, length), side, PRIORITY.resign);
    if (record.fl !== null && record.fl === length && length % 2 === (side === 'w' ? 0 : 1)) lostOnTime(side, record.fl, PRIORITY.flag);
    if (record.ab !== null && record.ab < 2) add(null, 'abort', Math.min(record.ab, length), record.ai || side, PRIORITY.abort, record.ai !== '');
    if (record.cl && record.cl.at === length) {
      if (record.cl.k === 'time' && length % 2 === (side === 'w' ? 1 : 0)) lostOnTime(other(side), length, PRIORITY.time);
      if (record.cl.k === 'gone') add(side, 'abandon', length, other(side), PRIORITY.gone);
      if (record.cl.k === 'gonedraw') add(null, 'abandon-draw', length, other(side), PRIORITY.gone);
    }
    if (opponent.dr && record.da && record.da.n === opponent.dr.n && movesOf(side, Math.min(record.da.at, length)) === opponent.dr.om) {
      add(null, 'agreement', Math.min(record.da.at, length), null, PRIORITY.agreement);
    }
  }
  return list.sort((left, right) => left.at - right.at || left.priority - right.priority);
}

function deriveGame(gid: string, w: SideRecord | null, b: SideRecord | null, creators: ReadonlySet<string>): Game | null {
  const creator = w && b ? (w.at <= b.at ? w : b) : (w ?? b);
  if (!creator) return null;
  const tc = creator.tc;
  const merged = mergeMoves(w, b);
  const cut = (requester: SideRecord | null, accepter: SideRecord | null): number =>
    requester?.tb && accepter?.ta === requester.tb.n ? requester.tb.to : Infinity;
  const limit = Math.min(cut(w, b), cut(b, w), merged.moves.length);
  const moves = merged.moves.slice(0, limit);
  const game = replay(moves);
  const length = game.plies.length;
  const legalMoves = moves.slice(0, length);
  const spent = merged.spent.slice(0, length);
  const botSide: Side | null = w && w.bot > 0 ? 'w' : b && b.bot > 0 ? 'b' : null;
  const bot = botSide ? { side: botSide, level: (botSide === 'w' ? w : b)?.bot ?? 1 } : null;
  const base = { gid, w, b, creator, at: creator.at, tc, bot, moves: legalMoves, spent, replay: game };
  const quiet = { drawOffer: null, drawDeclined: null, takeback: null, takebackDeclined: null };
  if (!w || !b) {
    const aborted = creator.ab !== null;
    return {
      ...base,
      ...quiet,
      status: aborted ? 'over' : 'pending',
      result: aborted ? { winner: null, reason: 'abort', at: 0, side: creator.s, idle: false } : null,
      rematch: null,
    };
  }
  const ending = endings(w, b, length, game)[0] ?? null;
  const result: GameResult | null = ending ? { winner: ending.winner, reason: ending.reason, at: ending.at, side: ending.side, idle: ending.idle } : null;
  const status = result ? 'over' : 'live';
  if (result && result.at < length) {
    const trimmed = legalMoves.slice(0, result.at);
    Object.assign(base, { moves: trimmed, spent: spent.slice(0, result.at), replay: replay(trimmed) });
  }
  const offered = (offerer: SideRecord, responder: SideRecord): boolean => offerer.dr !== null && movesOf(responder.s, length) === offerer.dr.om;
  const pendingDraw = (offerer: SideRecord, responder: SideRecord): { by: Side; n: string } | null =>
    offerer.dr && offered(offerer, responder) && responder.da?.n !== offerer.dr.n && responder.dx !== offerer.dr.n ? { by: offerer.s, n: offerer.dr.n } : null;
  const declinedDraw = (offerer: SideRecord, responder: SideRecord): { by: Side } | null =>
    offerer.dr && offered(offerer, responder) && responder.dx === offerer.dr.n ? { by: responder.s } : null;
  const pendingTakeback = (requester: SideRecord, responder: SideRecord): { by: Side; n: string; to: number } | null =>
    requester.tb && requester.tb.at === length && responder.ta !== requester.tb.n && responder.tx !== requester.tb.n
      ? { by: requester.s, n: requester.tb.n, to: requester.tb.to }
      : null;
  const declinedTakeback = (requester: SideRecord, responder: SideRecord): { by: Side } | null =>
    requester.tb && requester.tb.at === length && responder.tx === requester.tb.n ? { by: responder.s } : null;
  const pendingRematch = (requester: SideRecord, responder: SideRecord): { by: Side; n: string } | null =>
    requester.rm && responder.rx !== requester.rm && !creators.has(requester.rm) ? { by: requester.s, n: requester.rm } : null;
  const live = status === 'live';
  return {
    ...base,
    status,
    result,
    drawOffer: live ? (pendingDraw(w, b) ?? pendingDraw(b, w)) : null,
    drawDeclined: live ? (declinedDraw(w, b) ?? declinedDraw(b, w)) : null,
    takeback: live ? (pendingTakeback(w, b) ?? pendingTakeback(b, w)) : null,
    takebackDeclined: live ? (declinedTakeback(w, b) ?? declinedTakeback(b, w)) : null,
    rematch: status === 'over' && w.bot === 0 && b.bot === 0 ? (pendingRematch(w, b) ?? pendingRematch(b, w)) : null,
  };
}

export interface RoomState {
  games: Game[];
  seeks: SeekRecord[];
}

const parsedSides = new WeakMap<object, { gid: string; side: Side; record: SideRecord | null }>();
const derivedGames = callCache(new Map<string, { w: SideRecord | null; b: SideRecord | null; rematchKey: string; game: Game | null }>());
const DERIVED_LIMIT = 400;

function readSide(value: JsonValue, gid: string, side: Side): SideRecord | null {
  if (!isObject(value)) return null;
  const known = parsedSides.get(value);
  if (known && known.gid === gid && known.side === side) return known.record;
  const record = parseSide(value, gid, side);
  parsedSides.set(value, { gid, side, record });
  return record;
}

export function readRoom(state: Readonly<Record<string, JsonValue>>): RoomState {
  const sides = new Map<string, { w: SideRecord | null; b: SideRecord | null }>();
  const seeks: SeekRecord[] = [];
  for (const [key, value] of Object.entries(state)) {
    const sideMatch = SIDE_KEY.exec(key);
    if (sideMatch) {
      const gid = sideMatch[1] ?? '';
      const side = sideMatch[2] === 'b' ? 'b' : 'w';
      const record = readSide(value, gid, side);
      if (!record) continue;
      const entry = sides.get(gid) ?? { w: null, b: null };
      entry[side] = record;
      sides.set(gid, entry);
      continue;
    }
    const seekMatch = SEEK_KEY.exec(key);
    if (seekMatch) {
      const seek = parseSeek(value, seekMatch[1] ?? '');
      if (seek) seeks.push(seek);
    }
  }
  const origins = new Set<string>();
  for (const entry of sides.values()) {
    for (const record of [entry.w, entry.b]) if (record?.from) origins.add(record.from);
  }
  const games: Game[] = [];
  for (const [gid, entry] of sides) {
    const rematchKey = `${entry.w?.rm && origins.has(entry.w.rm) ? 1 : 0}${entry.b?.rm && origins.has(entry.b.rm) ? 1 : 0}`;
    const known = derivedGames.get(gid);
    let game: Game | null;
    if (known && known.w === entry.w && known.b === entry.b && known.rematchKey === rematchKey) {
      game = known.game;
    } else {
      game = deriveGame(gid, entry.w, entry.b, origins);
      derivedGames.delete(gid);
      derivedGames.set(gid, { w: entry.w, b: entry.b, rematchKey, game });
      while (derivedGames.size > DERIVED_LIMIT) {
        const oldest = derivedGames.keys().next().value;
        if (oldest === undefined) break;
        derivedGames.delete(oldest);
      }
    }
    if (game) games.push(game);
  }
  games.sort((left, right) => right.at - left.at);
  seeks.sort((left, right) => right.at - left.at);
  return { games, seeks };
}

export function bankedMs(tc: TimeControl, spent: readonly number[], side: Side, plies: number): number {
  let ms = tc[0] * 1000;
  let made = 0;
  for (let ply = side === 'w' ? 0 : 1; ply < plies; ply += 2) {
    if (made > 0) ms += tc[1] * 1000 - (spent[ply] ?? 0);
    made += 1;
  }
  return ms;
}

export function clockRuns(game: Game): boolean {
  if (!game.tc || game.status !== 'live') return false;
  const length = game.moves.length;
  return movesOf(length % 2 === 0 ? 'w' : 'b', length) >= 1;
}

export function turnOfGame(game: Game): Side {
  return game.moves.length % 2 === 0 ? 'w' : 'b';
}

export function movesMadeBy(side: Side, plies: number): number {
  return movesOf(side, plies);
}

export function resultText(game: Game): string {
  const result = game.result;
  if (!result) return '';
  const winner = result.winner ? translate('{0} won', playerName(game, result.winner)) : '';
  switch (result.reason) {
    case 'checkmate':
      return translate('{0} by checkmate', winner);
    case 'resign':
      return translate('{0} by resignation', winner);
    case 'timeout':
      return translate('{0} on time', winner);
    case 'timeout-draw':
      return translate('Draw, time ran out but no mate was possible');
    case 'stalemate':
      return translate('Draw by stalemate');
    case 'insufficient':
      return translate('Draw by insufficient material');
    case 'threefold':
      return translate('Draw by repetition');
    case 'fifty':
      return translate('Draw by the 50-move rule');
    case 'agreement':
      return translate('Draw by agreement');
    case 'abandon':
      return translate('{0}, the other player left', winner);
    case 'abandon-draw':
      return translate('Draw, the other player left');
    case 'abort':
      return translate('Game aborted');
  }
}

export function resultTitle(game: Game, mySide: Side | null): string {
  const result = game.result;
  if (!result) return '';
  if (result.reason === 'abort') return translate('Game aborted');
  if (!result.winner) return translate('Draw');
  if (mySide) return result.winner === mySide ? translate('You won') : translate('You lost');
  return translate('{0} won', playerName(game, result.winner));
}

export function resultReason(game: Game, mySide: Side | null): string {
  const result = game.result;
  if (!result) return '';
  const who = (side: Side | null): string => (side === null ? translate('Someone') : side === mySide ? translate('You') : playerName(game, side));
  switch (result.reason) {
    case 'checkmate':
      return translate('by checkmate');
    case 'resign':
      return result.side === mySide ? translate('You resigned') : translate('by resignation');
    case 'timeout':
      return result.side === mySide ? translate('You ran out of time') : translate('on time');
    case 'timeout-draw':
      return translate('{0} ran out of time, but no mate was possible', who(result.side));
    case 'stalemate':
      return translate('by stalemate');
    case 'insufficient':
      return translate('by insufficient material');
    case 'threefold':
      return translate('by repetition');
    case 'fifty':
      return translate('by the 50-move rule');
    case 'agreement':
      return translate('by agreement');
    case 'abandon':
    case 'abandon-draw':
      return translate('{0} left the game', who(result.side));
    case 'abort':
      if (!game.w || !game.b) return translate('The game never started');
      return result.idle ? translate('{0} did not make a first move in time', who(result.side)) : translate('{0} aborted the game', who(result.side));
  }
}

export function pgnResult(game: Game): '1-0' | '0-1' | '1/2-1/2' | '*' {
  const result = game.result;
  if (!result || result.reason === 'abort') return '*';
  if (!result.winner) return '1/2-1/2';
  return result.winner === 'w' ? '1-0' : '0-1';
}

export function playerName(game: Game, side: Side): string {
  const record = side === 'w' ? game.w : game.b;
  if (record) return record.name;
  return game.creator.vsName || sideName(side);
}

export function tcLabel(tc: TimeControl | null): string {
  if (!tc) return translate('No clock');
  const minutes = tc[0] / 60;
  if (minutes < 1) return tc[1] > 0 ? `${tc[0]}s | ${tc[1]}` : translate('{0} sec', tc[0]);
  return tc[1] > 0 ? `${minutes} | ${tc[1]}` : translate('{0} min', minutes);
}

export function tcCategory(tc: TimeControl | null): 'Bullet' | 'Blitz' | 'Rapid' | 'Unlimited' {
  if (!tc) return 'Unlimited';
  const estimate = tc[0] + tc[1] * 40;
  if (estimate < 180) return 'Bullet';
  if (estimate < 600) return 'Blitz';
  return 'Rapid';
}
