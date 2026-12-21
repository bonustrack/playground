import { translate } from '../language';
import { sha256 } from './sha256';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MIN_REACTION_MS = 100;
export const THROW_MS = 160;
export const HAND_MS = 720;
export const SOFT_HOLD_MS = 420;
export const SLIDE_MS = 380;
export const CLAIM_MS = 1100;
export const CLAIM_BUDGET_MS = CLAIM_MS - THROW_MS;
export const DEAL_MS = 1900;
export const TURN_MS = 10_000;
export const AWAY_MS = 30_000;
const LOG_SIZE = 12;

export type SlapRule = 'double' | 'sandwich' | 'bigmac' | 'ten' | 'topbottom';
export type Penalty = 0 | 1 | 2 | 3;
export type BotLevel = 1 | 2 | 3;

export interface Settings {
  deck: 52 | 32;
  sandwich: boolean;
  bigmac: boolean;
  ten: boolean;
  topbottom: boolean;
  penalty: Penalty;
  back: boolean;
}

export const DEFAULT_SETTINGS: Settings = { deck: 52, sandwich: true, bigmac: false, ten: false, topbottom: false, penalty: 1, back: true };

export const SLAP_NAMES: Record<SlapRule, string> = {
  get double() { return translate('Double'); },
  get sandwich() { return translate('Sandwich'); },
  bigmac: 'Big Mac',
  get ten() { return translate('Ten'); },
  get topbottom() { return translate('Top and bottom'); },
};

export interface Seat {
  n: string;
  c: string;
  a: string;
  p: string | null;
  sid: string | null;
  b: 0 | BotLevel;
}

export interface Stat {
  w: number;
  f: number;
  h: number;
  best: number;
  z: number;
}

export interface Challenge {
  o: number;
  t: number;
  m: number;
}

export type Claim = [seat: number, reaction: number];

export interface Collect {
  s: number;
  how: 'honour' | 'last';
}

export type GameEvent =
  | { e: number; k: 'f'; s: number; c: number; n: number; auto: boolean }
  | {
      e: number;
      k: 'w';
      s: number;
      how: 'slap' | 'honour' | 'last';
      why: SlapRule | null;
      c: number[];
      u: number;
      r: number;
      cl: Claim[];
      back: boolean;
    }
  | { e: number; k: 'p'; s: number; c: number[]; blocked: boolean }
  | { e: number; k: 'o'; s: number; why: 'left' | 'cards' | 'shuffle' }
  | { e: number; k: 'end'; s: number | null };

type NewEvent = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, 'e'> : never) : never;

export type Phase = 'commit' | 'reveal' | 'play' | 'over';

export interface Game {
  initial?: number[][];
  digest?: string;
  stateDigest?: string;
  hidden?: boolean;
  backup?: string;
  id: string;
  ref: string;
  phase: Phase;
  cfg: Settings;
  seats: Seat[];
  cm: (string | null)[];
  rv: (string | null)[];
  stacks: number[][];
  pile: number[];
  under: number[];
  k0: number;
  n: number;
  turn: number;
  ch: Challenge | null;
  cl: Collect | null;
  out: number[];
  blk: number[];
  aw: number[];
  seq: number;
  log: GameEvent[];
  st: Stat[];
  win: number | null;
  at: number;
  end: number;
  rig: boolean;
}

export const rankOf = (card: number): number => card % 13;

export function honourTries(card: number): number {
  const rank = rankOf(card);
  return rank === 12 ? 4 : rank === 11 ? 3 : rank === 10 ? 2 : rank === 9 ? 1 : 0;
}

export const HONOUR_NAMES: Record<number, string> = { get 1() { return translate('Jack'); }, get 2() { return translate('Queen'); }, get 3() { return translate('King'); }, get 4() { return translate('Ace'); } };

const pipValue = (card: number): number => {
  const rank = rankOf(card);
  return rank === 12 ? 1 : rank <= 8 ? rank + 2 : 0;
};

export function deckFor(size: 52 | 32): number[] {
  const cards: number[] = [];
  for (let suit = 0; suit < 4; suit++) {
    for (let rank = size === 32 ? 5 : 0; rank < 13; rank++) cards.push(suit * 13 + rank);
  }
  return cards;
}

export function slapRule(pile: readonly number[], cfg: Settings): SlapRule | null {
  const count = pile.length;
  const top = pile[count - 1];
  const previous = pile[count - 2];
  if (top === undefined || previous === undefined) return null;
  if (rankOf(top) === rankOf(previous)) return 'double';
  const third = pile[count - 3];
  if (cfg.sandwich && third !== undefined && rankOf(top) === rankOf(third)) return 'sandwich';
  const fourth = pile[count - 4];
  if (cfg.bigmac && fourth !== undefined && rankOf(top) === rankOf(fourth)) return 'bigmac';
  if (cfg.ten && pipValue(top) > 0 && pipValue(previous) > 0 && pipValue(top) + pipValue(previous) === 10) return 'ten';
  const bottom = pile[0];
  if (cfg.topbottom && count >= 3 && bottom !== undefined && rankOf(top) === rankOf(bottom)) return 'topbottom';
  return null;
}

export function slapRuleAt(game: Game, k: number): SlapRule | null {
  if (k < game.k0 || k > game.n) return null;
  return slapRule(game.pile.slice(0, k - game.k0 + 1), game.cfg);
}

export const holdMs = (how: 'slap' | 'honour' | 'last'): number => (how === 'slap' ? HAND_MS : SOFT_HOLD_MS);
export const collectMs = (how: 'slap' | 'honour' | 'last'): number => holdMs(how) + SLIDE_MS;

export const cardsOf = (game: Game, seat: number): number => game.stacks[seat]?.length ?? 0;
export const isAway = (game: Game, seat: number): boolean => game.aw.includes(seat);
export const isOut = (game: Game, seat: number): boolean => game.out.includes(seat);

export function canPlay(game: Game, seat: number): boolean {
  return !isOut(game, seat) && !isAway(game, seat) && cardsOf(game, seat) > 0;
}

export function canSlap(game: Game, seat: number): boolean {
  if (game.phase !== 'play' || seat < 0 || seat >= game.seats.length || isOut(game, seat) || isAway(game, seat) || game.blk.includes(seat))
    return false;
  return cardsOf(game, seat) > 0 || game.cfg.back;
}

export function totalCards(game: Game): number {
  return game.stacks.reduce((sum, stack) => sum + stack.length, 0) + game.pile.length + game.under.length;
}

function nextPlayer(game: Game, from: number, exclude: number): number | null {
  const count = game.seats.length;
  for (let step = 1; step <= count; step++) {
    const seat = (from + step) % count;
    if (seat !== exclude && canPlay(game, seat)) return seat;
  }
  return null;
}

function copy(game: Game): Game {
  return {
    ...game,
    cl: game.cl ? { ...game.cl } : null,
    ch: game.ch ? { ...game.ch } : null,
    seats: game.seats.map((seat) => ({ ...seat })),
    stacks: game.stacks.map((stack) => [...stack]),
    pile: [...game.pile],
    under: [...game.under],
    out: [...game.out],
    blk: [...game.blk],
    aw: [...game.aw],
    log: [...game.log],
    st: game.st.map((stat) => ({ ...stat })),
  };
}

function record(game: Game, event: NewEvent): void {
  game.seq += 1;
  game.log = [...game.log, { ...event, e: game.seq } as GameEvent].slice(-LOG_SIZE);
}

function stat(game: Game, seat: number): Stat {
  const found = game.st[seat];
  if (found) return found;
  const fresh = { w: 0, f: 0, h: 0, best: 0, z: 0 };
  game.st[seat] = fresh;
  return fresh;
}

function noteEmpty(game: Game): void {
  game.stacks.forEach((stack, seat) => {
    const entry = stat(game, seat);
    if (stack.length === 0 && entry.z === 0) entry.z = game.seq;
    else if (stack.length > 0) entry.z = 0;
  });
}

function finish(game: Game, winner: number | null, now: number): void {
  game.phase = 'over';
  game.win = winner;
  game.ch = null;
  game.cl = null;
  game.end = now;
  record(game, { k: 'end', s: winner });
}

function settle(game: Game, now: number): Game {
  noteEmpty(game);
  if (game.phase !== 'play') return game;
  const holders = game.seats.map((_, seat) => seat).filter((seat) => cardsOf(game, seat) > 0);
  const humans = game.seats.map((seat, index) => ({ seat, index })).filter(({ seat, index }) => seat.b === 0 && !isOut(game, index));
  if (humans.length === 0) {
    finish(game, null, now);
    return game;
  }
  if (game.cl === null && game.pile.length + game.under.length === 0 && holders.length === 1) {
    finish(game, holders[0] ?? null, now);
    return game;
  }
  if (game.cl !== null) return game;
  const lone = holders.length === 1 ? (holders[0] ?? null) : null;
  if (!game.ch && holders.length <= 1 && game.pile.length + game.under.length > 0) {
    const rivals = game.seats.some((_, seat) => seat !== lone && canSlap(game, seat));
    if (!rivals) {
      game.cl = { s: lone ?? game.turn, how: 'last' };
      return game;
    }
  }
  if (game.ch) {
    if (!canPlay(game, game.turn) || game.turn === game.ch.o) {
      const answer = nextPlayer(game, game.turn, game.ch.o);
      if (answer === null) {
        game.cl = { s: game.ch.o, how: 'honour' };
        game.ch = null;
      } else game.turn = answer;
    }
  } else if (!canPlay(game, game.turn)) {
    const after = nextPlayer(game, game.turn, -1);
    if (after !== null) game.turn = after;
    else if (holders.length === 0 && game.pile.length > 0) game.cl = { s: game.turn, how: 'last' };
  }
  return game;
}

export function flip(game: Game, seat: number, now: number, auto = false): Game | null {
  if (game.phase !== 'play' || game.cl !== null || game.turn !== seat || !canPlay(game, seat)) return null;
  const next = copy(game);
  const stack = next.stacks[seat] ?? [];
  const card = stack.shift();
  if (card === undefined) return null;
  next.pile.push(card);
  next.n += 1;
  if (next.pile.length === 1) next.k0 = next.n;
  record(next, { k: 'f', s: seat, c: card, n: next.n, auto });
  const tries = honourTries(card);
  if (tries > 0) {
    const answer = nextPlayer(next, seat, seat);
    if (answer === null) {
      next.ch = null;
      next.cl = { s: seat, how: 'honour' };
    } else {
      next.ch = { o: seat, t: tries, m: tries };
      next.turn = answer;
    }
  } else if (next.ch) {
    const left = next.ch.t - 1;
    if (left <= 0) {
      next.cl = { s: next.ch.o, how: 'honour' };
      next.ch = null;
    } else {
      next.ch = { ...next.ch, t: left };
      if (stack.length === 0) {
        const answer = nextPlayer(next, seat, next.ch.o);
        if (answer === null) {
          next.cl = { s: next.ch.o, how: 'honour' };
          next.ch = null;
        } else next.turn = answer;
      }
    }
  } else {
    const after = nextPlayer(next, seat, -1);
    if (after === null) next.cl = { s: seat, how: 'last' };
    else next.turn = after;
  }
  return settle(next, now);
}

export interface AwardInfo {
  how: 'slap' | 'honour' | 'last';
  why: SlapRule | null;
  r: number;
  claims: Claim[];
}

export function award(game: Game, seat: number, info: AwardInfo, now: number): Game {
  const next = copy(game);
  const stack = next.stacks[seat] ?? [];
  const back = stack.length === 0 && info.how === 'slap';
  record(next, {
    k: 'w',
    s: seat,
    how: info.how,
    why: info.why,
    c: [...next.pile],
    u: next.under.length,
    r: info.r,
    cl: info.claims,
    back,
  });
  next.stacks[seat] = [...stack, ...next.under, ...next.pile];
  next.pile = [];
  next.under = [];
  next.k0 = next.n + 1;
  next.ch = null;
  next.cl = null;
  next.blk = [];
  next.turn = seat;
  const entry = stat(next, seat);
  if (info.how === 'slap') {
    entry.w += 1;
    if (info.r > 0 && (entry.best === 0 || info.r < entry.best)) entry.best = Math.round(info.r);
  } else if (info.how === 'honour') entry.h += 1;
  return settle(next, now);
}

export function penalize(game: Game, seat: number, now: number): Game {
  const next = copy(game);
  const stack = next.stacks[seat] ?? [];
  stat(next, seat).f += 1;
  if (next.cfg.penalty === 0) {
    record(next, { k: 'p', s: seat, c: [], blocked: false });
    return settle(next, now);
  }
  if (stack.length === 0) {
    if (!next.blk.includes(seat)) next.blk.push(seat);
    record(next, { k: 'p', s: seat, c: [], blocked: true });
    return settle(next, now);
  }
  const given = stack.splice(0, Math.min(next.cfg.penalty, stack.length));
  next.under.push(...given);
  record(next, { k: 'p', s: seat, c: given, blocked: false });
  return settle(next, now);
}

export function forfeit(game: Game, seat: number, now: number): Game {
  if (game.phase !== 'play' || isOut(game, seat)) return game;
  const next = copy(game);
  next.under.push(...(next.stacks[seat] ?? []));
  next.stacks[seat] = [];
  next.out.push(seat);
  next.blk = next.blk.filter((value) => value !== seat);
  if (next.cl?.s === seat) next.cl = null;
  record(next, { k: 'o', s: seat, why: 'left' });
  if (next.ch?.o === seat) {
    next.cl = null;
    next.ch = null;
  }
  return settle(next, now);
}

export function setAway(game: Game, away: readonly number[], now: number): Game {
  const sorted = [...new Set(away)].sort((a, b) => a - b);
  if (sorted.join() === game.aw.join()) return game;
  const next = copy(game);
  next.aw = sorted;
  return settle(next, now);
}

export function bindSeat(game: Game, seat: number, sid: string): Game {
  const next = copy(game);
  const target = next.seats[seat];
  if (!target) return game;
  target.sid = sid;
  return next;
}

export function pidHash(pid: string): string {
  return sha256(`bc:pid:${pid}`).slice(0, 16);
}

export function commitOf(gid: string, seat: number, seed: string): string {
  return sha256(`bc:commit:${gid}:${seat}:${seed}`);
}

export function mixSeeds(gid: string, reveals: readonly (string | null)[]): string {
  return sha256(`bc:mix:${gid}:${reveals.map((reveal) => reveal ?? '-').join(':')}`);
}

export function randomStream(seed: string): () => number {
  let block = 0;
  let words: number[] = [];
  return () => {
    if (words.length === 0) {
      const hex = sha256(`bc:stream:${seed}:${block}`);
      block += 1;
      words = Array.from({ length: 8 }, (_, index) => parseInt(hex.slice(index * 8, index * 8 + 8), 16));
    }
    return words.shift() ?? 0;
  };
}

export function randomBelow(next: () => number, bound: number): number {
  const limit = Math.floor(0x100000000 / bound) * bound;
  for (;;) {
    const value = next();
    if (value < limit) return value % bound;
  }
}

export interface Deal {
  stacks: number[][];
  first: number;
}

export function dealFromSeed(seed: string, cfg: Settings, seats: number, skip: readonly number[] = []): Deal {
  const next = randomStream(seed);
  const cards = deckFor(cfg.deck);
  for (let index = cards.length - 1; index > 0; index--) {
    const other = randomBelow(next, index + 1);
    const held = cards[index] ?? 0;
    cards[index] = cards[other] ?? 0;
    cards[other] = held;
  }
  const players = Array.from({ length: seats }, (_, seat) => seat).filter((seat) => !skip.includes(seat));
  const stacks: number[][] = Array.from({ length: seats }, () => []);
  if (players.length === 0) return { stacks, first: 0 };
  const start = randomBelow(next, players.length);
  cards.forEach((card, index) => {
    stacks[players[(start + index) % players.length] ?? 0]?.push(card);
  });
  return { stacks, first: players[start] ?? 0 };
}

export function withheld(game: Game, reveals: readonly (string | null)[]): number[] {
  return game.seats.map((_, seat) => seat).filter((seat) => (game.cm[seat] ?? null) !== null && (reveals[seat] ?? null) === null);
}

export function newGame(input: { id: string; ref: string; seats: Seat[]; cfg: Settings; now: number }): Game {
  const count = input.seats.length;
  return {
    id: input.id,
    ref: input.ref,
    phase: 'commit',
    cfg: input.cfg,
    seats: input.seats,
    cm: Array.from({ length: count }, () => null),
    rv: Array.from({ length: count }, () => null),
    stacks: Array.from({ length: count }, () => []),
    pile: [],
    under: [],
    k0: 1,
    n: 0,
    turn: 0,
    ch: null,
    cl: null,
    out: [],
    blk: [],
    aw: [],
    seq: 0,
    log: [],
    st: Array.from({ length: count }, () => ({ w: 0, f: 0, h: 0, best: 0, z: 0 })),
    win: null,
    at: input.now,
    end: 0,
    rig: false,
  };
}

export function toReveal(game: Game, commits: readonly (string | null)[]): Game {
  return { ...game, phase: 'reveal', cm: game.seats.map((_, seat) => commits[seat] ?? null), seq: game.seq + 1 };
}

function checkedReveals(game: Game, reveals: readonly (string | null)[]): (string | null)[] {
  return game.seats.map((_, seat) => {
    const reveal = reveals[seat] ?? null;
    const commit = game.cm[seat] ?? null;
    return reveal !== null && commit !== null && commitOf(game.id, seat, reveal) === commit ? reveal : null;
  });
}

export function startPlay(game: Game, reveals: readonly (string | null)[], now: number, rigged: Deal | null = null): Game {
  const rv = checkedReveals(game, reveals);
  const skip = rigged ? [] : withheld(game, rv);
  const deal = rigged ?? dealFromSeed(mixSeeds(game.id, rv), game.cfg, game.seats.length, skip);
  const next: Game = {
    ...game,
    phase: 'play',
    initial: deal.stacks.map((stack) => [...stack]),
    digest: dealDigest(game.id, rv, deal.stacks),
    rv,
    stacks: deal.stacks.map((stack) => [...stack]),
    turn: deal.first,
    out: [...skip],
    seq: game.seq + 1,
    at: now,
    rig: rigged !== null,
  };
  for (const seat of skip) record(next, { k: 'o', s: seat, why: 'shuffle' });
  if (game.seats.length - skip.length < MIN_PLAYERS) {
    finish(next, null, now);
    return next;
  }
  return settle(next, now);
}

function dealDigest(id: string, rv: readonly (string | null)[], stacks: readonly (readonly number[])[]): string {
  return sha256(JSON.stringify(['bataille', id, rv, stacks]));
}

export function publicGame(game: Game, backup: string): unknown {
  if (game.phase !== 'play') return game;
  const { rv: _rv, initial: _initial, stacks, under, ...visible } = game;
  return {
    ...visible,
    backup,
    hidden: true,
    stateDigest: sha256(JSON.stringify([game.id, game.seq, game.rv, stacks, under])),
    counts: stacks.map((stack) => stack.length),
    beneath: under.length,
    log: game.log.map((event) => (event.k === 'p' ? { ...event, c: [], count: event.c.length } : event)),
  };
}

export function matchingDeck(game: Game, privateGame: Game): boolean {
  if (
    !game.hidden ||
    privateGame.hidden ||
    !privateGame.initial ||
    game.id !== privateGame.id ||
    game.seq !== privateGame.seq ||
    game.digest !== privateGame.digest
  )
    return false;
  if (dealDigest(game.id, privateGame.rv, privateGame.initial) !== game.digest || verifyDeal(privateGame, privateGame.initial) === 'bad')
    return false;
  const cards = [...privateGame.stacks.flat(), ...privateGame.pile, ...privateGame.under];
  if (!game.rig && (cards.length !== game.cfg.deck || new Set(cards).size !== cards.length)) return false;
  return JSON.stringify(readGame(publicGame(privateGame, game.backup ?? ''))) === JSON.stringify(game);
}

export type Verdict = 'ok' | 'bad' | 'rigged';

export function verifyDeal(game: Game, initial: readonly (readonly number[])[]): Verdict {
  if (game.rig) return 'rigged';
  if (game.digest && game.digest !== dealDigest(game.id, game.rv, initial)) return 'bad';
  const reveals = checkedReveals(game, game.rv);
  if (reveals.some((reveal, seat) => reveal !== (game.rv[seat] ?? null))) return 'bad';
  if (reveals.every((reveal) => reveal === null)) return 'bad';
  const deal = dealFromSeed(mixSeeds(game.id, reveals), game.cfg, game.seats.length, withheld(game, reveals));
  return deal.stacks.every((stack, seat) => stack.join() === (initial[seat] ?? []).join()) ? 'ok' : 'bad';
}

export function vouches(game: Game, seat: number, seed: string, seen: string | null): boolean {
  if (game.cm[seat] !== commitOf(game.id, seat, seed) || game.rv[seat] !== seed) return false;
  return seen === null || seen === JSON.stringify(game.cm);
}

export function standings(game: Game): number[] {
  const seats = game.seats.map((_, seat) => seat);
  const score = (seat: number): number => {
    if (seat === game.win) return Number.MAX_SAFE_INTEGER;
    if (isOut(game, seat)) return -1 - seat;
    const cards = cardsOf(game, seat);
    return cards > 0 ? 1_000_000 + cards : (game.st[seat]?.z ?? 0);
  };
  return seats.sort((a, b) => score(b) - score(a));
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const isCard = (value: unknown): value is number => isInt(value) && value >= 0 && value < 52;
const short = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

function cards(value: unknown): number[] | null {
  return Array.isArray(value) && value.length <= 52 && value.every(isCard) ? (value as number[]) : null;
}

function seatList(value: unknown, count: number): number[] | null {
  return Array.isArray(value) && value.length <= count && value.every((seat) => isInt(seat) && seat >= 0 && seat < count)
    ? (value as number[])
    : null;
}

export function readSettings(value: unknown): Settings {
  const raw = isObject(value) ? value : {};
  const flag = (key: keyof Settings, fallback: boolean): boolean => (typeof raw[key] === 'boolean' ? (raw[key] as boolean) : fallback);
  const penalty = raw.penalty;
  return {
    deck: raw.deck === 32 ? 32 : 52,
    sandwich: flag('sandwich', DEFAULT_SETTINGS.sandwich),
    bigmac: flag('bigmac', DEFAULT_SETTINGS.bigmac),
    ten: flag('ten', DEFAULT_SETTINGS.ten),
    topbottom: flag('topbottom', DEFAULT_SETTINGS.topbottom),
    penalty: penalty === 0 || penalty === 1 || penalty === 2 || penalty === 3 ? penalty : DEFAULT_SETTINGS.penalty,
    back: flag('back', DEFAULT_SETTINGS.back),
  };
}

function readSeat(value: unknown): Seat | null {
  if (!isObject(value) || !short(value.n, 40) || !short(value.c, 32) || !short(value.a, 80)) return null;
  const p = value.p === null || short(value.p, 64) ? (value.p as string | null) : undefined;
  const sid = value.sid === null || short(value.sid, 64) ? (value.sid as string | null) : undefined;
  const b = value.b === 0 || value.b === 1 || value.b === 2 || value.b === 3 ? value.b : undefined;
  if (p === undefined || sid === undefined || b === undefined) return null;
  return { n: value.n, c: value.c, a: value.a, p, sid, b };
}

function readEvent(value: unknown, count: number): GameEvent | null {
  if (!isObject(value) || !isInt(value.e) || !(isInt(value.s) || value.s === null)) return null;
  const seat = value.s;
  if (seat !== null && (seat < 0 || seat >= count)) return null;
  switch (value.k) {
    case 'f':
      return isCard(value.c) && isInt(value.n) && seat !== null
        ? { e: value.e, k: 'f', s: seat, c: value.c, n: value.n, auto: value.auto === true }
        : null;
    case 'w': {
      const pile = cards(value.c);
      const claims = Array.isArray(value.cl)
        ? value.cl.filter(
            (claim): claim is Claim => Array.isArray(claim) && claim.length === 2 && isInt(claim[0]) && typeof claim[1] === 'number',
          )
        : [];
      const how = value.how === 'slap' || value.how === 'honour' || value.how === 'last' ? value.how : null;
      const why = typeof value.why === 'string' && value.why in SLAP_NAMES ? (value.why as SlapRule) : null;
      if (!pile || !how || seat === null || !isInt(value.u) || typeof value.r !== 'number') return null;
      return { e: value.e, k: 'w', s: seat, how, why, c: pile, u: value.u, r: value.r, cl: claims.slice(0, 8), back: value.back === true };
    }
    case 'p': {
      const given = isInt(value.count) && value.count >= 0 && value.count <= 3 ? Array<number>(value.count).fill(-1) : cards(value.c);
      return given && seat !== null ? { e: value.e, k: 'p', s: seat, c: given, blocked: value.blocked === true } : null;
    }
    case 'o':
      return seat !== null
        ? { e: value.e, k: 'o', s: seat, why: value.why === 'left' || value.why === 'shuffle' ? value.why : 'cards' }
        : null;
    case 'end':
      return { e: value.e, k: 'end', s: seat };
    default:
      return null;
  }
}

function readStat(value: unknown): Stat {
  const raw = isObject(value) ? value : {};
  const num = (key: string): number => (typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? (raw[key] as number) : 0);
  return { w: num('w'), f: num('f'), h: num('h'), best: num('best'), z: num('z') };
}

export function readGame(value: unknown): Game | null {
  if (!isObject(value) || !short(value.id, 64) || !short(value.ref, 64)) return null;
  const phase =
    value.phase === 'commit' || value.phase === 'reveal' || value.phase === 'play' || value.phase === 'over' ? value.phase : null;
  if (!phase || !Array.isArray(value.seats) || value.seats.length < MIN_PLAYERS || value.seats.length > MAX_PLAYERS) return null;
  const seats = value.seats.map(readSeat);
  if (seats.some((seat) => seat === null)) return null;
  const count = seats.length;
  const hidden = phase === 'play' && value.hidden === true;
  const backs = (n: unknown): number[] | null => (isInt(n) && n >= 0 && n <= 52 ? Array<number>(n).fill(-1) : null);
  const initial = Array.isArray(value.initial) && value.initial.length === count ? value.initial.map(cards) : null;
  const digest = short(value.digest, 64) && /^[a-f0-9]{64}$/.test(value.digest) ? value.digest : undefined;
  if (hidden && (!short(value.stateDigest, 64) || !digest || !Array.isArray(value.counts) || value.counts.length !== count)) return null;
  const stacks =
    hidden && Array.isArray(value.counts)
      ? value.counts.map(backs)
      : Array.isArray(value.stacks) && value.stacks.length === count
        ? value.stacks.map(cards)
        : null;
  const pile = cards(value.pile);
  const under = hidden ? backs(value.beneath) : cards(value.under);
  if (!stacks || stacks.some((stack) => stack === null) || !pile || !under) return null;
  if (
    hidden &&
    value.rig !== true &&
    stacks.reduce((n, stack) => n + (stack?.length ?? 0), 0) + under.length + pile.length !== readSettings(value.cfg).deck
  )
    return null;
  const hex = (entry: unknown): string | null => (short(entry, 64) ? entry : null);
  const ch =
    isObject(value.ch) && isInt(value.ch.o) && isInt(value.ch.t) && isInt(value.ch.m) && value.ch.o >= 0 && value.ch.o < count
      ? { o: value.ch.o, t: value.ch.t, m: value.ch.m }
      : null;
  const intOr = (entry: unknown, fallback: number): number => (isInt(entry) ? entry : fallback);
  const seatOr = (entry: unknown): number | null => (isInt(entry) && entry >= 0 && entry < count ? entry : null);
  return {
    id: value.id,
    ref: value.ref,
    ...(hidden ? { hidden: true, stateDigest: value.stateDigest as string, backup: short(value.backup, 64) ? value.backup : '' } : {}),
    ...(digest ? { digest } : {}),
    ...(!hidden && initial && !initial.includes(null) ? { initial: initial as number[][] } : {}),
    phase,
    cfg: readSettings(value.cfg),
    seats: seats as Seat[],
    cm: Array.from({ length: count }, (_, seat) => (Array.isArray(value.cm) ? hex(value.cm[seat]) : null)),
    rv: Array.from({ length: count }, (_, seat) => (!hidden && Array.isArray(value.rv) ? hex(value.rv[seat]) : null)),
    stacks: stacks as number[][],
    pile,
    under,
    k0: intOr(value.k0, 1),
    n: intOr(value.n, 0),
    turn: seatOr(value.turn) ?? 0,
    ch,
    cl:
      isObject(value.cl) && seatOr(value.cl.s) !== null
        ? { s: value.cl.s as number, how: value.cl.how === 'last' ? 'last' : 'honour' }
        : null,
    out: seatList(value.out, count) ?? [],
    blk: seatList(value.blk, count) ?? [],
    aw: seatList(value.aw, count) ?? [],
    seq: intOr(value.seq, 0),
    log: Array.isArray(value.log)
      ? value.log.map((entry) => readEvent(entry, count)).filter((entry): entry is GameEvent => entry !== null)
      : [],
    st: Array.from({ length: count }, (_, seat) => readStat(Array.isArray(value.st) ? value.st[seat] : null)),
    win: seatOr(value.win),
    at: typeof value.at === 'number' ? value.at : 0,
    end: typeof value.end === 'number' ? value.end : 0,
    rig: value.rig === true,
  };
}
