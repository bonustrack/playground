import { translate } from '../language';
import type { JsonValue } from '../activities/types';
import { botName, isBotLevel } from './bot';
import { callCache } from '../history';
import { CHAIN, LINK_PATTERN, diceOf, link } from './hash';
import {
  BAR,
  OFF,
  applyStep,
  boardKey,
  canDouble,
  decodePlay,
  isLegalTurn,
  levelName,
  other,
  sideName,
  startBoard,
  variantName,
  winLevel,
  type Board,
  type Cube,
  type MatchInfo,
  type Side,
  type Step,
  type Variant,
} from './rules';

export type EndReason = 'race' | 'drop' | 'resign' | 'abort';
export type Phase = 'pending' | 'opening' | 'preroll' | 'doubled' | 'rolling' | 'moving' | 'over';
export type Score = readonly [number, number];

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
  ml: number;
  mt: string;
  n: number;
  sc: Score;
  cf: number;
  from: string;
  vs: string;
  vsName: string;
  at: number;
  ch: string;
  tk: { at: number; ch: string } | null;
  rv: string[];
  t: string[];
  d: number[];
  r: string;
  sn: number;
  rs: { at: number; lv: number } | null;
  ab: number | null;
  rm: string;
  rx: string;
  vr: Variant;
  ro: boolean;
}

export interface GameResult {
  winner: Side | null;
  reason: EndReason;
  level: number;
  points: number;
  side: Side | null;
  at: number;
}

export interface TurnLog {
  t: number;
  r: number;
  side: Side;
  dice: readonly [number, number] | null;
  steps: Step[];
  hits: boolean[];
  before: Board;
  after: Board;
  double: { value: number; took: boolean } | null;
}

export interface Game {
  gid: string;
  variant: Variant;
  reroll: boolean;
  a: SideRecord | null;
  b: SideRecord | null;
  creator: SideRecord;
  at: number;
  ml: number;
  mt: string;
  n: number;
  prior: Score;
  cf: number;
  match: MatchInfo;
  bot: { side: Side; level: number } | null;
  status: 'pending' | 'live' | 'over';
  phase: Phase;
  first: Side | null;
  openings: { a: number; b: number }[];
  turn: Side | null;
  t: number;
  r: number;
  dice: readonly [number, number] | null;
  board: Board;
  cube: Cube;
  offer: { by: Side; value: number } | null;
  taken: boolean;
  logs: TurnLog[];
  revealed: { a: number; b: number };
  result: GameResult | null;
  rematch: { by: Side; n: string } | null;
}

export const MATCHES: readonly number[] = [1, 3, 5, 7, 0];

const ID = /^[a-z0-9]{4,12}$/;
const SESSION = /^[\w.:-]{1,64}$/;
const MAX_NAME = 40;
const MAX_SCORE = 999;
const MAX_TURNS = 400;
const SIDE_KEY = /^([gl]):([a-z0-9]{4,12}):([ab])$/;
export const sideKey = (gid: string, side: Side, variant: Variant): string => `${variant === 'long' ? 'l' : 'g'}:${gid}:${side}`;

type JsonObject = { [key: string]: JsonValue };

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: JsonValue | undefined, max = MAX_NAME): string => (typeof value === 'string' ? value.slice(0, max) : '');
const count = (value: JsonValue | undefined, max = MAX_TURNS): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null;
const nonce = (value: JsonValue | undefined): string => (typeof value === 'string' && ID.test(value) ? value : '');
const chainLink = (value: JsonValue | undefined): string => (typeof value === 'string' && LINK_PATTERN.test(value) ? value : '');

export function randomId(length = 8): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function score(value: JsonValue | undefined): Score {
  if (!Array.isArray(value) || value.length !== 2) return [0, 0];
  return [count(value[0], MAX_SCORE) ?? 0, count(value[1], MAX_SCORE) ?? 0];
}

function parseSide(value: JsonValue | undefined, gid: string, side: Side, variant: Variant): SideRecord | null {
  if (!isObject(value)) return null;
  if (value.gid !== gid || value.s !== side || typeof value.sid !== 'string' || !SESSION.test(value.sid)) return null;
  if ((value.vr === 'long' ? 'long' : 'short') !== variant) return null;
  const ch = chainLink(value.ch);
  if (!ch) return null;
  const reveals = Array.isArray(value.rv) ? value.rv.slice(0, CHAIN) : [];
  const turns = Array.isArray(value.t) ? value.t.slice(0, MAX_TURNS) : [];
  const doubles = Array.isArray(value.d) ? value.d.slice(0, 64) : [];
  const takeover = isObject(value.tk) ? value.tk : null;
  const takeoverAt = takeover ? count(takeover.at, CHAIN) : null;
  const takeoverLink = takeover ? chainLink(takeover.ch) : '';
  const resign = isObject(value.rs) ? value.rs : null;
  const resignAt = resign ? count(resign.at) : null;
  const resignLevel = resign ? count(resign.lv, 3) : null;
  const bot = typeof value.bot === 'number' && Number.isInteger(value.bot) && value.bot >= 0 && value.bot <= 3 ? value.bot : 0;
  const ml = typeof value.ml === 'number' && MATCHES.includes(value.ml) ? value.ml : 1;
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
    ml,
    mt: nonce(value.mt),
    n: count(value.n, MAX_SCORE) ?? 1,
    sc: score(value.sc),
    cf: count(value.cf, 2) ?? 0,
    from: text(value.from, 24),
    vs: text(value.vs, 64),
    vsName: text(value.vsName),
    at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0,
    ch,
    tk: takeoverAt !== null && takeoverLink ? { at: takeoverAt, ch: takeoverLink } : null,
    rv: reveals.filter((item): item is string => typeof item === 'string'),
    t: turns.filter((item): item is string => typeof item === 'string').map((item) => item.slice(0, 40)),
    d: doubles.filter((item): item is number => count(item) !== null),
    r: text(value.r, 64).replace(/[^td]/g, ''),
    sn: typeof value.sn === 'number' && Number.isInteger(value.sn) && value.sn >= -1 && value.sn <= MAX_TURNS ? value.sn : -1,
    rs: resignAt !== null && resignLevel !== null && resignLevel >= 1 ? { at: resignAt, lv: resignLevel } : null,
    ab: count(value.ab),
    rm: nonce(value.rm),
    rx: nonce(value.rx),
    vr: variant,
    ro: value.ro === true,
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
    ml: record.ml,
    mt: record.mt,
    n: record.n,
    sc: [...record.sc],
    cf: record.cf,
    from: record.from,
    vs: record.vs,
    vsName: record.vsName,
    at: record.at,
    ch: record.ch,
    tk: record.tk ? { at: record.tk.at, ch: record.tk.ch } : null,
    rv: [...record.rv],
    t: [...record.t],
    d: [...record.d],
    r: record.r,
    sn: record.sn,
    rs: record.rs ? { at: record.rs.at, lv: record.rs.lv } : null,
    ab: record.ab,
    rm: record.rm,
    rx: record.rx,
    vr: record.vr,
    ...(record.vr === 'long' ? { ro: record.ro } : {}),
  };
}

export function validTakeover(key: string, prior: JsonValue, otherSide: JsonValue, proposed: JsonValue, id: string): boolean {
  if (!isObject(proposed) || !isBotLevel(proposed.bot) || !isObject(proposed.tk) || !chainLink(proposed.tk.ch)) return false;
  const side = key.endsWith(':a') ? 'a' : 'b';
  const otherKey = key.slice(0, -1) + other(side);
  const game = readGames({ [key]: prior, [otherKey]: otherSide })[0];
  if (!game || game.status !== 'live' || game.bot) return false;
  const opponent = game[side];
  const mine = game[other(side)];
  if (!opponent || !mine || !mine.seat || mine.sid !== id || opponent.sid === id || opponent.tk) return false;
  if (typeof proposed.v !== 'number' || !Number.isSafeInteger(proposed.v) || proposed.v <= opponent.v) return false;
  const valid = validReveals(opponent);
  const expected = sideToJson({
    ...opponent,
    v: proposed.v,
    sid: id,
    seat: mine.seat,
    bot: proposed.bot,
    name: botName(proposed.bot),
    color: '#5b6b7b',
    avatar: '',
    rv: opponent.rv.slice(0, valid),
    tk: { at: valid, ch: chainLink(proposed.tk.ch) },
    rm: '',
    rx: '',
  });
  return JSON.stringify(expected) === JSON.stringify(proposed);
}

export type SideBase = Omit<SideRecord, 'v' | 'tk' | 'rv' | 't' | 'd' | 'r' | 'sn' | 'rs' | 'ab' | 'rm' | 'rx' | 'ro'>;

export function emptySide(base: SideBase): SideRecord {
  return { ...base, v: 1, tk: null, rv: [], t: [], d: [], r: '', sn: -1, rs: null, ab: null, rm: '', rx: '', ro: true };
}

const links = callCache(new Map<string, string>());

function linkOf(value: string): string {
  const known = links.get(value);
  if (known !== undefined) return known;
  const next = link(value);
  links.set(value, next);
  if (links.size > 4000) {
    const oldest = links.keys().next().value;
    if (oldest !== undefined) links.delete(oldest);
  }
  return next;
}

export function validReveals(record: SideRecord): number {
  let valid = 0;
  for (let index = 0; index < record.rv.length; index++) {
    const value = record.rv[index] ?? '';
    const expected = record.tk && index === record.tk.at ? record.tk.ch : index === 0 ? record.ch : (record.rv[index - 1] ?? '');
    if (!LINK_PATTERN.test(value) || linkOf(value) !== expected) break;
    valid++;
  }
  return valid;
}

const checked = callCache(new Map<string, boolean>());

function validTurn(
  board: Board,
  side: Side,
  dice: readonly [number, number],
  steps: readonly Step[],
  play: string,
  variant: Variant,
): boolean {
  const key = `${variant}|${boardKey(board)}|${side}|${dice.join('')}|${play}`;
  const known = checked.get(key);
  if (known !== undefined) return known;
  const valid = isLegalTurn(board, side, dice, steps, variant);
  checked.set(key, valid);
  if (checked.size > 3000) {
    const oldest = checked.keys().next().value;
    if (oldest !== undefined) checked.delete(oldest);
  }
  return valid;
}

export const matchOf = (ml: number, prior: Score, cf: number): MatchInfo => ({ length: ml, score: prior, crawford: cf === 1 && ml > 1 });

export function scoreAfter(game: Game): Score {
  const result = game.result;
  if (!result || result.reason === 'abort' || !result.winner) return game.prior;
  return result.winner === 'a' ? [game.prior[0] + result.points, game.prior[1]] : [game.prior[0], game.prior[1] + result.points];
}

export function matchOver(game: Game): boolean {
  if (game.status !== 'over' || game.ml === 0) return false;
  const [a, b] = scoreAfter(game);
  return a >= game.ml || b >= game.ml;
}

export function nextCrawford(game: Game): number {
  if (game.ml <= 1) return 0;
  if (game.cf === 1) return 2;
  if (game.cf === 2) return 2;
  const [a, b] = scoreAfter(game);
  return a === game.ml - 1 || b === game.ml - 1 ? 1 : 0;
}

function deriveGame(gid: string, ivory: SideRecord | null, ebony: SideRecord | null, origins: ReadonlySet<string>): Game | null {
  const creator = ivory && ebony ? (ivory.at <= ebony.at ? ivory : ebony) : (ivory ?? ebony);
  if (!creator) return null;
  const variant = creator.vr;
  const a = ivory?.vr === variant ? ivory : null;
  const b = ebony?.vr === variant ? ebony : null;
  const botSide: Side | null = a && a.bot > 0 ? 'a' : b && b.bot > 0 ? 'b' : null;
  const match = matchOf(creator.ml, creator.sc, creator.cf);
  const reroll = variant === 'long' && Boolean(a?.ro) && Boolean(b?.ro);
  const base = {
    gid,
    variant,
    reroll,
    a,
    b,
    creator,
    at: creator.at,
    ml: creator.ml,
    mt: creator.mt,
    n: creator.n,
    prior: creator.sc,
    cf: creator.cf,
    match,
    bot: botSide ? { side: botSide, level: (botSide === 'a' ? a : b)?.bot ?? 1 } : null,
  };
  const blank = {
    first: null,
    openings: [],
    turn: null,
    t: 0,
    r: 0,
    dice: null,
    board: startBoard(variant),
    cube: { value: 1, owner: null },
    offer: null,
    taken: false,
    logs: [],
    revealed: { a: 0, b: 0 },
    rematch: null,
  };
  if (!a || !b) {
    const aborted = creator.ab !== null;
    return {
      ...base,
      ...blank,
      status: aborted ? 'over' : 'pending',
      phase: aborted ? 'over' : 'pending',
      result: aborted ? { winner: null, reason: 'abort', level: 0, points: 0, side: creator.s, at: 0 } : null,
    };
  }
  const records = { a, b };
  const revealed = { a: validReveals(a), b: validReveals(b) };
  const value = (side: Side, index: number): string | null => (index < revealed[side] ? (records[side].rv[index] ?? null) : null);
  let cube: Cube = { value: 1, owner: null };
  const resigned = (at: number): GameResult | null => {
    const list = [a, b]
      .filter((record) => record.rs !== null && record.rs.at <= at)
      .sort((left, right) => (left.rs?.at ?? 0) - (right.rs?.at ?? 0));
    const loser = list[0];
    if (!loser?.rs) return null;
    const level = Math.min(loser.rs.lv, variant === 'long' ? 2 : 3);
    return { winner: other(loser.s), reason: 'resign', level, points: cube.value * level, side: loser.s, at };
  };
  const openings: { a: number; b: number }[] = [];
  let r = 0;
  let first: Side | null = null;
  let dice: readonly [number, number] | null = null;
  while (r < CHAIN) {
    const x = value('a', r);
    const y = value('b', r);
    if (!x || !y) break;
    const [da, db] = diceOf(x, y);
    openings.push({ a: da, b: db });
    if (da !== db) {
      first = da > db ? 'a' : 'b';
      dice = first === 'a' ? [da, db] : [db, da];
      if (reroll) r++;
      break;
    }
    r++;
  }
  let board = startBoard(variant);
  const logs: TurnLog[] = [];
  let phase: Phase = 'opening';
  let result: GameResult | null = null;
  let offer: Game['offer'] = null;
  let t = 0;
  let turn: Side | null = null;
  let taken = false;
  if (!first) result = resigned(0);
  else {
    const played = { a: 0, b: 0 };
    const faced = { a: 0, b: 0 };
    for (;;) {
      const mover: Side = t % 2 === 0 ? first : other(first);
      const waiting = other(mover);
      turn = mover;
      result = resigned(t);
      if (result) break;
      let double: TurnLog['double'] = null;
      if (t > 0 || reroll) {
        dice = null;
        if (t > 0 && records[mover].d.includes(t) && records[waiting].sn < t && canDouble(cube, mover, match, variant)) {
          const answer = records[waiting].r[faced[waiting]];
          if (!answer) {
            phase = 'doubled';
            offer = { by: mover, value: cube.value * 2 };
            break;
          }
          faced[waiting]++;
          double = { value: cube.value * 2, took: answer === 't' };
          if (answer !== 't') {
            logs.push({ t, r, side: mover, dice: null, steps: [], hits: [], before: board, after: board, double });
            result = { winner: mover, reason: 'drop', level: 1, points: cube.value, side: waiting, at: t };
            break;
          }
          cube = { value: cube.value * 2, owner: waiting };
          taken = true;
        }
        const x = value('a', r);
        const y = value('b', r);
        if (!x || !y || r >= CHAIN) {
          phase = value(mover, r) || double ? 'rolling' : 'preroll';
          break;
        }
        dice = diceOf(x, y);
      }
      const rolled = dice ?? [1, 1];
      const play = records[mover].t[played[mover]];
      if (play === undefined) {
        phase = 'moving';
        break;
      }
      const steps = decodePlay(play);
      if (!steps || !validTurn(board, mover, rolled, steps, play, variant)) {
        phase = 'moving';
        break;
      }
      const before = board;
      const hits: boolean[] = [];
      for (const step of steps) {
        const moved = applyStep(board, mover, step, variant);
        board = moved.board;
        hits.push(moved.hit);
      }
      logs.push({ t, r, side: mover, dice: rolled, steps, hits, before, after: board, double });
      if ((board[mover][OFF] ?? 0) === 15) {
        const level = winLevel(board, mover, variant);
        result = { winner: mover, reason: 'race', level, points: cube.value * level, side: waiting, at: t + 1 };
        break;
      }
      played[mover]++;
      t++;
      r++;
      taken = false;
    }
  }
  const status = result ? 'over' : 'live';
  const pendingRematch = (requester: SideRecord, responder: SideRecord): { by: Side; n: string } | null =>
    requester.rm && responder.rx !== requester.rm && !origins.has(requester.rm) ? { by: requester.s, n: requester.rm } : null;
  return {
    ...base,
    status,
    phase: result ? 'over' : phase,
    first,
    openings,
    turn: result ? null : turn,
    t,
    r,
    dice: result ? null : dice,
    board,
    cube,
    offer: result ? null : offer,
    taken,
    logs,
    revealed,
    result,
    rematch: status === 'over' && a.bot === 0 && b.bot === 0 ? (pendingRematch(a, b) ?? pendingRematch(b, a)) : null,
  };
}

const parsedSides = new WeakMap<object, { gid: string; side: Side; variant: Variant; record: SideRecord | null }>();
const derivedGames = callCache(new Map<string, { a: SideRecord | null; b: SideRecord | null; rematchKey: string; game: Game | null }>());
const DERIVED_LIMIT = 200;

function readSide(value: JsonValue, gid: string, side: Side, variant: Variant): SideRecord | null {
  if (!isObject(value)) return null;
  const known = parsedSides.get(value);
  if (known && known.gid === gid && known.side === side && known.variant === variant) return known.record;
  const record = parseSide(value, gid, side, variant);
  parsedSides.set(value, { gid, side, variant, record });
  return record;
}

export function readGames(state: Readonly<Record<string, JsonValue>>): Game[] {
  const sides = new Map<string, { a: SideRecord | null; b: SideRecord | null }>();
  for (const [key, value] of Object.entries(state)) {
    const match = SIDE_KEY.exec(key);
    if (!match) continue;
    const gid = match[2] ?? '';
    const side: Side = match[3] === 'b' ? 'b' : 'a';
    const record = readSide(value, gid, side, match[1] === 'l' ? 'long' : 'short');
    if (!record) continue;
    const entry = sides.get(gid) ?? { a: null, b: null };
    const known = entry[side];
    if (!known || record.at < known.at || (record.at === known.at && record.vr === 'short')) entry[side] = record;
    sides.set(gid, entry);
  }
  const origins = new Set<string>();
  for (const entry of sides.values()) for (const record of [entry.a, entry.b]) if (record?.from) origins.add(record.from);
  const games: Game[] = [];
  for (const [gid, entry] of sides) {
    const rematchKey = `${entry.a?.rm && origins.has(entry.a.rm) ? 1 : 0}${entry.b?.rm && origins.has(entry.b.rm) ? 1 : 0}`;
    const known = derivedGames.get(gid);
    let game: Game | null;
    if (known && known.a === entry.a && known.b === entry.b && known.rematchKey === rematchKey) game = known.game;
    else {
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
  return game[side]?.name ?? sideName(side);
}

export function resignLevel(board: Board, side: Side, variant: Variant): 1 | 2 | 3 {
  return winLevel(board, other(side), variant);
}

export const pointsText = (points: number): string => `${points} ${points === 1 ? 'point' : 'points'}`;

export function resultTitle(game: Game, mySide: Side | null): string {
  const result = game.result;
  if (!result) return '';
  if (result.reason === 'abort') return translate('Game cancelled');
  if (!result.winner) return translate('Game over');
  const done = game.ml > 1 && matchOver(game);
  if (mySide) return result.winner === mySide ? (done ? translate('You won the match') : translate('You won')) : done ? translate('You lost the match') : translate('You lost');
  return translate('{0} won{1}', playerName(game, result.winner), done ? translate(' the match') : '');
}

export function resultReason(game: Game, mySide: Side | null): string {
  const result = game.result;
  if (!result) return '';
  const who = (side: Side | null): string => (side === null ? translate('Someone') : side === mySide ? translate('You') : playerName(game, side));
  const worth = pointsText(result.points);
  switch (result.reason) {
    case 'race': {
      const name = levelName(result.level, game.variant);
      return result.level > 1 ? `${name[0]?.toUpperCase()}${name.slice(1)}, ${worth}` : translate('Single game, {0}', worth);
    }
    case 'drop':
      return translate('{0} passed the double, {1}', who(result.side), worth);
    case 'resign':
      return translate('{0} gave up, {1}', who(result.side), worth);
    case 'abort':
      return translate('The game never started');
  }
}

export function matchLabel(ml: number): string {
  return ml === 0 ? translate('Money game') : ml === 1 ? translate('One game') : translate('Match to {0}', ml);
}

export const gameLabel = (variant: Variant, ml: number): string => `${variantName(variant)} · ${matchLabel(ml)}`;

export const barCount = (board: Board, side: Side): number => board[side][BAR] ?? 0;
