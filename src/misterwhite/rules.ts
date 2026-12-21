import { translate } from '../language';
import { sameOwner } from '../identity';
import type { JsonValue } from '../activities/types';

export type Role = 'civ' | 'uc' | 'mw';
type Phase = 'cards' | 'clues' | 'discuss' | 'vote' | 'tally' | 'result' | 'guess' | 'over';
type Winner = 'civ' | 'imp' | 'mw';
export type Lang = 'en' | 'fr';
export type Level = 'all' | 'easy' | 'tricky';
type EndRule = 'even' | 'last';
type RoomState = Readonly<Record<string, JsonValue>>;

export const CATEGORIES = ['food', 'animals', 'places', 'objects', 'jobs', 'sports', 'culture', 'nature', 'transport', 'clothes'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  get food() { return translate('Food and drinks'); },
  get animals() { return translate('Animals'); },
  get places() { return translate('Places'); },
  get objects() { return translate('Objects'); },
  get jobs() { return translate('Jobs'); },
  get sports() { return translate('Sports and games'); },
  get culture() { return translate('Culture and fun'); },
  get nature() { return translate('Nature'); },
  get transport() { return translate('Transport'); },
  get clothes() { return translate('Clothes'); },
};

export const ROLE_NAMES: Record<Role, string> = { get civ() { return translate('Civilian'); }, get uc() { return translate('Undercover'); }, mw: 'Mister White' };

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 20;
export const CLUE_CHOICES = [15, 20, 30, 45, 60] as const;
export const TALK_CHOICES = [30, 60, 120, 180, 300] as const;
export const MAX_CLUE_LENGTH = 24;
export const MAX_GUESS_LENGTH = 40;
export const VOTE_STAGGER_MS = 420;
export const RESULT_INTRO_MS = 1200;
const DRUMROLL_MS = 2300;
export const SUSPENSE_MS = 2600;

const CARDS_MS = 30_000;
const VOTE_MS = 60_000;
const TALLY_MS = 8000;
const GUESS_MS = 45_000;
const ABSENT_GRACE_MS = 4000;
const VERDICT_MS = 4800;
const JUDGE_WAIT_MS = 15_000;
const ROLE_SHOW_MS = 4400;
const TIE_SHOW_MS = 3400;
const LUCK_MS = 1600;
const REVEAL_GIVE_UP_MS = 25_000;
const MAX_ID = 64;
const MAX_NAME = 40;
const MAX_HEX = 128;
const MAX_BOX = 9000;
const MAX_SCORE_ROWS = 60;
const MAX_SCORED_GAMES = 30;
const MAX_USED_PAIRS = 120;

export const KEYS = { game: 'game', flow: 'flow', dealer: 'dealer', scores: 'scores', used: 'used' } as const;
export const SETTING_KEYS = {
  lang: 'set.lang',
  uc: 'set.uc',
  mw: 'set.mw',
  clue: 'set.clue',
  talk: 'set.talk',
  level: 'set.level',
  cats: 'set.cats',
  end: 'set.end',
} as const;

type SeatKind = 'v' | 'a' | 'k' | 'x' | 'w' | 'j' | 'e' | 'c';

export function memberKey(id: string): string {
  return `p.${id}`;
}

export function seatKey(kind: SeatKind, seat: number): string {
  return `${kind}.${seat}`;
}

export type Counts = { civ: number; uc: number; mw: number };
export type Box = { iv: string; ct: string };
type Seat = { id: string; n: string; c: string; a: string; k: string };
type Claim = { g: string; i: number; at: number };
type MemberValue = { n: string; c: string; a: string; k: string; t: number; s: Claim | null };

export type Game = {
  id: string;
  at: number;
  dealer: number;
  lang: Lang;
  clue: number;
  talk: number;
  end: EndRule;
  counts: Counts;
  seats: Seat[];
  rc: string[];
  wc: string[];
  epk: string;
  envs: Box[];
  ledger: Box;
  order1: number[];
  seed: string;
};

export type Flow = {
  g: string;
  step: number;
  round: number;
  phase: Phase;
  at: number;
  ms: number;
  order: number[];
  turn: number;
  out: number[];
  cand: number[];
  revote: number;
  votes: number[];
  hs: string[];
  elim: number;
  tied: number[];
  luck: boolean;
  guess: string | null;
  ok: boolean | null;
  checked: boolean;
  win: Winner | null;
  stop: 'user' | 'left' | null;
};

export type Secret = { r: Role; w: string; nr: string; nw: string };
export type Ledger = { seats: Secret[]; civ: string; uc: string; pair: string };
type Opening = { r: Role; nr: string; w: string | null; nw: string | null };
export type Reissue = { g: string; k: string; epk: string; iv: string; ct: string };
type ScoreRow = { k: string; n: string; c: string; a: string; p: number; w: number; g: number };
export type Scores = { rows: ScoreRow[]; games: string[] };

export interface Member {
  id: string;
  name: string;
  color: string;
  avatar: string;
  pub: string;
  at: number;
  claim: Claim | null;
}

export interface Settings {
  lang: Lang;
  uc: number | null;
  mw: number | null;
  clue: number;
  talk: number;
  level: Level;
  cats: Category[];
  end: EndRule;
}

type JsonRecord = { [key: string]: JsonValue };

function record(value: JsonValue | undefined): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}

function text(value: JsonValue | undefined, max: number): string | null {
  return typeof value === 'string' && value.length <= max ? value : null;
}

function whole(value: JsonValue | undefined, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function wholes(value: JsonValue | undefined, min: number, max: number, longest: number): number[] | null {
  if (!Array.isArray(value) || value.length > longest) return null;
  const result: number[] = [];
  for (const item of value) {
    const parsed = whole(item, min, max);
    if (parsed === null) return null;
    result.push(parsed);
  }
  return result;
}

function texts(value: JsonValue | undefined, max: number, longest: number): string[] | null {
  if (!Array.isArray(value) || value.length > longest) return null;
  const result: string[] = [];
  for (const item of value) {
    const parsed = text(item, max);
    if (parsed === null) return null;
    result.push(parsed);
  }
  return result;
}

function oneOf<T extends string>(value: JsonValue | undefined, options: readonly T[]): T | null {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : null;
}

const ROLES = ['civ', 'uc', 'mw'] as const;
const PHASES = ['cards', 'clues', 'discuss', 'vote', 'tally', 'result', 'guess', 'over'] as const;
const WINNERS = ['civ', 'imp', 'mw'] as const;

function readBox(value: JsonValue | undefined): Box | null {
  const box = record(value);
  if (!box) return null;
  const iv = text(box.iv, 64);
  const ct = text(box.ct, MAX_BOX);
  return iv === null || ct === null ? null : { iv, ct };
}

function readSeat(value: JsonValue): Seat | null {
  const seat = record(value);
  if (!seat) return null;
  const id = text(seat.id, MAX_ID);
  const n = text(seat.n, MAX_NAME);
  const c = text(seat.c, 16);
  const a = text(seat.a, 90);
  const k = text(seat.k, 200);
  return id === null || n === null || c === null || a === null || k === null ? null : { id, n, c, a, k };
}

export function readGame(value: JsonValue | undefined): Game | null {
  const game = record(value);
  if (!game || !Array.isArray(game.seats) || !Array.isArray(game.envs)) return null;
  const seats = game.seats.map(readSeat);
  const envs = game.envs.map(readBox);
  const n = seats.length;
  const counts = record(game.counts);
  const id = text(game.id, MAX_ID);
  const at = whole(game.at, 0, Number.MAX_SAFE_INTEGER);
  const dealer = whole(game.dealer, 0, n - 1);
  const lang = oneOf(game.lang, ['en', 'fr'] as const);
  const clue = whole(game.clue, 5, 600);
  const talk = whole(game.talk, 5, 3600);
  const end = oneOf(game.end, ['even', 'last'] as const);
  const rc = texts(game.rc, MAX_HEX, n);
  const wc = texts(game.wc, MAX_HEX, n);
  const epk = text(game.epk, 200);
  const ledger = readBox(game.ledger);
  const order1 = wholes(game.order1, 0, n - 1, n);
  const seed = text(game.seed, MAX_HEX);
  const civ = whole(counts?.civ, 1, MAX_PLAYERS);
  const uc = whole(counts?.uc, 0, MAX_PLAYERS);
  const mw = whole(counts?.mw, 0, MAX_PLAYERS);
  if (n < MIN_PLAYERS || n > MAX_PLAYERS || id === null || at === null || dealer === null || lang === null) return null;
  if (clue === null || talk === null || end === null || rc === null || wc === null || epk === null || ledger === null) return null;
  if (order1 === null || seed === null || civ === null || uc === null || mw === null || civ + uc + mw !== n) return null;
  if (rc.length !== n || wc.length !== n || envs.length !== n || order1.length !== n) return null;
  const validSeats = seats.filter((seat) => seat !== null);
  const validEnvs = envs.filter((env) => env !== null);
  if (validSeats.length !== n || validEnvs.length !== n) return null;
  return {
    id,
    at,
    dealer,
    lang,
    clue,
    talk,
    end,
    counts: { civ, uc, mw },
    seats: validSeats,
    rc,
    wc,
    epk,
    envs: validEnvs,
    ledger,
    order1,
    seed,
  };
}

export function readFlow(value: JsonValue | undefined, game: Game | null): Flow | null {
  const flow = record(value);
  if (!flow || !game || flow.g !== game.id) return null;
  const n = game.seats.length;
  const step = whole(flow.step, 1, Number.MAX_SAFE_INTEGER);
  const round = whole(flow.round, 1, 100);
  const phase = oneOf(flow.phase, PHASES);
  const at = whole(flow.at, 0, Number.MAX_SAFE_INTEGER);
  const ms = whole(flow.ms, 0, 3_600_000);
  const order = wholes(flow.order, 0, n - 1, n);
  const turn = whole(flow.turn, 0, n);
  const out = wholes(flow.out, 0, n - 1, n);
  const cand = wholes(flow.cand, 0, n - 1, n);
  const revote = whole(flow.revote, 0, 1);
  const votes = wholes(flow.votes, -1, n - 1, n);
  const hs = flow.hs === undefined ? [] : texts(flow.hs, MAX_HEX, n);
  const elim = whole(flow.elim, -1, n - 1);
  const tied = wholes(flow.tied, 0, n - 1, n);
  const guess = flow.guess === null ? null : text(flow.guess, MAX_GUESS_LENGTH);
  const win = flow.win === null ? null : oneOf(flow.win, WINNERS);
  const stop = flow.stop === undefined || flow.stop === null ? null : oneOf(flow.stop, ['user', 'left'] as const);
  if (step === null || round === null || phase === null || at === null || ms === null || order === null || turn === null) return null;
  if (out === null || cand === null || revote === null || votes === null || hs === null || elim === null || tied === null) return null;
  if ((flow.guess !== null && guess === null) || (flow.win !== null && win === null)) return null;
  if (typeof flow.luck !== 'boolean' || typeof flow.checked !== 'boolean' || (flow.ok !== null && typeof flow.ok !== 'boolean'))
    return null;
  return {
    g: game.id,
    step,
    round,
    phase,
    at,
    ms,
    order,
    turn,
    out,
    cand,
    revote,
    votes,
    hs,
    elim,
    tied,
    luck: flow.luck,
    guess,
    ok: flow.ok,
    checked: flow.checked,
    win,
    stop,
  };
}

export function readSecret(plain: string | null): Secret | null {
  if (plain === null) return null;
  try {
    const parsed = JSON.parse(plain) as JsonValue;
    const secret = record(parsed);
    const r = oneOf(secret?.r, ROLES);
    const w = text(secret?.w, MAX_NAME);
    const nr = text(secret?.nr, MAX_HEX);
    const nw = text(secret?.nw, MAX_HEX);
    return r === null || w === null || nr === null || nw === null ? null : { r, w, nr, nw };
  } catch {
    return null;
  }
}

export function readLedger(plain: string | null, game: Game): Ledger | null {
  if (plain === null) return null;
  try {
    const parsed = record(JSON.parse(plain) as JsonValue);
    if (!parsed || !Array.isArray(parsed.seats)) return null;
    const seats = parsed.seats.map((seat) => readSecret(JSON.stringify(seat)));
    const civ = text(parsed.civ, MAX_NAME);
    const uc = text(parsed.uc, MAX_NAME);
    const pair = text(parsed.pair, MAX_NAME * 2 + 1);
    const valid = seats.filter((seat) => seat !== null);
    if (civ === null || uc === null || pair === null || valid.length !== game.seats.length) return null;
    return { seats: valid, civ, uc, pair };
  } catch {
    return null;
  }
}

function readOpening(value: JsonValue | undefined): Opening | null {
  const opening = record(value);
  const r = oneOf(opening?.r, ROLES);
  const nr = text(opening?.nr, MAX_HEX);
  if (!opening || r === null || nr === null) return null;
  const w = opening.w === null || opening.w === undefined ? null : text(opening.w, MAX_NAME);
  const nw = opening.nw === null || opening.nw === undefined ? null : text(opening.nw, MAX_HEX);
  return { r, nr, w, nw };
}

export function readSelfReveal(state: RoomState, game: Game, seat: number): Opening | null {
  const value = record(state[seatKey('x', seat)]);
  return value?.g === game.id ? readOpening(value) : null;
}

export function readDealerReveals(state: RoomState, game: Game): (Opening | null)[] {
  const value = record(state[KEYS.dealer]);
  const roles = value?.g === game.id && Array.isArray(value.roles) ? value.roles : [];
  return game.seats.map((_, seat) => readOpening(roles[seat]));
}

export function readAck(state: RoomState, game: Game, seat: number): number | null {
  const value = record(state[seatKey('a', seat)]);
  return value?.g === game.id ? whole(value.s, 1, Number.MAX_SAFE_INTEGER) : null;
}

type Ballot = { h: string; t: number | null; n: string | null };

export function voteStep(flow: Flow): number {
  return flow.phase === 'tally' ? flow.step - 1 : flow.step;
}

export function voteHash(gameId: string, step: number, seat: number, target: number, nonce: string): string {
  return sha256(`v|${gameId}|${step}|${seat}|${target}|${nonce}`);
}

export function readBallot(state: RoomState, game: Game, seat: number, step: number): Ballot | null {
  const value = record(state[seatKey('v', seat)]);
  if (value?.g !== game.id || value.s !== step) return null;
  const h = text(value.h, MAX_HEX);
  if (h === null || h === '') return null;
  const t = whole(value.t, 0, game.seats.length - 1);
  const n = text(value.n, MAX_HEX);
  return t !== null && n !== null && voteHash(game.id, step, seat, t, n) === h ? { h, t, n } : { h, t: null, n: null };
}

export function ballotTarget(
  game: Game,
  step: number,
  seat: number,
  hash: string,
  nonce: string,
  candidates: readonly number[],
): number | null {
  return candidates.find((target) => voteHash(game.id, step, seat, target, nonce) === hash) ?? null;
}

type Confirm = { i: number; id: string };

export function readConfirm(state: RoomState, game: Game, seat: number): Confirm | null {
  const value = record(state[seatKey('c', seat)]);
  if (value?.g !== game.id) return null;
  const i = whole(value.i, 0, game.seats.length - 1);
  const id = text(value.id, MAX_ID);
  return i === null || id === null ? null : { i, id };
}

export function sameName(left: string, right: string): boolean {
  const clean = (value: string): string => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  return clean(left) !== '' && clean(left) === clean(right);
}

export interface PendingClaim {
  seat: number;
  id: string;
  name: string;
  confirmers: number[];
  eligible: number[];
  need: number;
}

interface SeatHolders {
  holders: string[];
  byName: boolean[];
  pending: PendingClaim[];
}

interface SeatInput {
  game: Game;
  members: readonly Member[];
  present: (id: string) => boolean;
  reissues: readonly (Reissue | null)[];
  confirms: readonly (Confirm | null)[];
  out: readonly number[];
}

function confirmationsNeeded(eligible: number): number {
  return Math.floor(eligible / 2) + 1;
}

export function resolveSeats({ game, members, present, reissues, confirms, out }: SeatInput): SeatHolders {
  const claimsFor = (seat: number): Member[] =>
    members
      .filter((member) => member.claim?.g === game.id && member.claim.i === seat && present(member.id))
      .sort((a, b) => (b.claim?.at ?? 0) - (a.claim?.at ?? 0));
  const keyHolders = game.seats.map((seat, index): string | null => {
    const keyed = claimsFor(index).find((member) => (sameOwner(member.id, seat.id) && member.pub === seat.k) || member.pub === reissues[index]?.k);
    if (keyed) return keyed.id;
    return present(seat.id) ? seat.id : null;
  });
  const taken = new Set(keyHolders.filter((id) => id !== null));
  const pending: PendingClaim[] = [];
  const byName = game.seats.map(() => false);
  const holders = game.seats.map((seat, index): string => {
    const keyed = keyHolders[index];
    if (keyed !== null && keyed !== undefined) return keyed;
    const eligible = game.seats
      .map((_, other) => other)
      .filter((other) => other !== index && !out.includes(other) && keyHolders[other] !== null);
    const need = confirmationsNeeded(eligible.length);
    for (const member of claimsFor(index)) {
      if (taken.has(member.id) || !sameName(member.name, seat.n)) continue;
      const confirmers = eligible.filter((other) => confirms[other]?.i === index && confirms[other]?.id === member.id);
      if (eligible.length > 0 && confirmers.length >= need) {
        taken.add(member.id);
        byName[index] = true;
        return member.id;
      }
      pending.push({ seat: index, id: member.id, name: seat.n, confirmers, eligible, need });
    }
    return seat.id;
  });
  return { holders, byName, pending };
}

export function readGuess(state: RoomState, game: Game, seat: number, step: number): string | null {
  const value = record(state[seatKey('w', seat)]);
  if (value?.g !== game.id || value.s !== step) return null;
  return text(value.t, MAX_GUESS_LENGTH);
}

export function readVerdict(state: RoomState, game: Game, seat: number, step: number): boolean | null {
  const value = record(state[seatKey('j', seat)]);
  if (value?.g !== game.id || value.s !== step || typeof value.ok !== 'boolean') return null;
  return value.ok;
}

export function readClues(state: RoomState, game: Game, seat: number): string[] {
  const value = record(state[seatKey('k', seat)]);
  if (value?.g !== game.id) return [];
  return texts(value.c, MAX_CLUE_LENGTH, 100) ?? [];
}

export function readReissue(state: RoomState, game: Game, seat: number): Reissue | null {
  const value = record(state[seatKey('e', seat)]);
  if (value?.g !== game.id) return null;
  const k = text(value.k, 200);
  const epk = text(value.epk, 200);
  const iv = text(value.iv, 64);
  const ct = text(value.ct, MAX_BOX);
  return k === null || epk === null || iv === null || ct === null ? null : { g: game.id, k, epk, iv, ct };
}

export function readMembers(state: RoomState): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('p.')) continue;
    const member = record(value);
    const name = text(member?.n, MAX_NAME);
    const color = text(member?.c, 16);
    const avatar = text(member?.a, 90);
    const pub = text(member?.k, 200);
    const at = whole(member?.t, 0, Number.MAX_SAFE_INTEGER);
    if (name === null || color === null || avatar === null || pub === null || at === null) continue;
    const claimRecord = record(member?.s);
    const g = text(claimRecord?.g, MAX_ID);
    const i = whole(claimRecord?.i, 0, MAX_PLAYERS - 1);
    const claimAt = whole(claimRecord?.at, 0, Number.MAX_SAFE_INTEGER);
    const claim = g === null || i === null || claimAt === null ? null : { g, i, at: claimAt };
    members.push({ id: key.slice(2), name, color, avatar, pub, at, claim });
  }
  return members.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

export function memberValue(member: Omit<Member, 'id'>): MemberValue {
  return { n: member.name, c: member.color, a: member.avatar, k: member.pub, t: member.at, s: member.claim };
}

export function readSettings(state: RoomState): Settings {
  const choice = (key: string, max: number): number | null => whole(state[key], 0, max);
  const clue = whole(state[SETTING_KEYS.clue], 5, 600);
  const talk = whole(state[SETTING_KEYS.talk], 5, 3600);
  const cats = texts(state[SETTING_KEYS.cats], 20, CATEGORIES.length) ?? [];
  return {
    lang: oneOf(state[SETTING_KEYS.lang], ['en', 'fr'] as const) ?? 'en',
    uc: choice(SETTING_KEYS.uc, MAX_PLAYERS),
    mw: choice(SETTING_KEYS.mw, MAX_PLAYERS),
    clue: clue !== null && (CLUE_CHOICES as readonly number[]).includes(clue) ? clue : 30,
    talk: talk !== null && (TALK_CHOICES as readonly number[]).includes(talk) ? talk : 60,
    level: oneOf(state[SETTING_KEYS.level], ['all', 'easy', 'tricky'] as const) ?? 'all',
    cats: CATEGORIES.filter((category) => cats.includes(category)),
    end: oneOf(state[SETTING_KEYS.end], ['even', 'last'] as const) ?? 'last',
  };
}

export function readScores(value: JsonValue | undefined): Scores {
  const scores = record(value);
  const rows: ScoreRow[] = [];
  for (const raw of Array.isArray(scores?.rows) ? scores.rows : []) {
    const row = record(raw);
    const k = text(row?.k, 120);
    const n = text(row?.n, MAX_NAME);
    const c = text(row?.c, 16);
    const a = text(row?.a, 90);
    const p = whole(row?.p, 0, 1_000_000);
    const w = whole(row?.w, 0, 100_000);
    const g = whole(row?.g, 0, 100_000);
    if (k !== null && n !== null && c !== null && a !== null && p !== null && w !== null && g !== null) rows.push({ k, n, c, a, p, w, g });
  }
  return { rows, games: texts(scores?.games, MAX_ID, MAX_SCORED_GAMES * 2) ?? [] };
}

export function readUsed(value: JsonValue | undefined): string[] {
  return texts(value, MAX_NAME * 2 + 1, MAX_USED_PAIRS * 2) ?? [];
}

export function withUsedPair(used: readonly string[], pair: string): string[] {
  return used.includes(pair) ? [...used] : [...used, pair].slice(-MAX_USED_PAIRS);
}

function defaultCounts(players: number): Counts {
  const uc = players >= 10 ? 3 : players >= 7 ? 2 : players >= 5 ? 1 : 0;
  const mw = players >= 13 ? 2 : 1;
  return { civ: players - uc - mw, uc, mw };
}

export function maxImpostors(players: number): number {
  return Math.max(1, Math.floor((players - 1) / 2));
}

export function resolveCounts(players: number, settings: Pick<Settings, 'uc' | 'mw'>): Counts {
  const base = defaultCounts(players);
  const limit = maxImpostors(players);
  let uc = Math.min(settings.uc ?? base.uc, limit);
  let mw = Math.min(settings.mw ?? base.mw, limit);
  while (uc + mw > limit) {
    if (settings.uc === null && uc > 0) uc -= 1;
    else if (settings.mw === null && mw > 0) mw -= 1;
    else if (uc > 0) uc -= 1;
    else mw -= 1;
  }
  if (uc + mw === 0) mw = 1;
  return { civ: players - uc - mw, uc, mw };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: string): () => number {
  let state = hashString(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function cryptoRandom(): number {
  return (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 4294967296;
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last--) {
    const pick = Math.floor(random() * (last + 1));
    const held = result[last];
    const picked = result[pick];
    if (held === undefined || picked === undefined) continue;
    result[last] = picked;
    result[pick] = held;
  }
  return result;
}

export function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
  0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
  0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
  0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotate(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const blocks = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  blocks.set(bytes);
  blocks[bytes.length] = 0x80;
  const view = new DataView(blocks.buffer);
  view.setUint32(blocks.length - 8, Math.floor((bytes.length * 8) / 4294967296));
  view.setUint32(blocks.length - 4, (bytes.length * 8) >>> 0);
  const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const words = new Array<number>(64).fill(0);
  for (let offset = 0; offset < blocks.length; offset += 64) {
    for (let index = 0; index < 16; index++) words[index] = view.getUint32(offset + index * 4);
    for (let index = 16; index < 64; index++) {
      const early = words[index - 15] ?? 0;
      const late = words[index - 2] ?? 0;
      const sigma0 = rotate(early, 7) ^ rotate(early, 18) ^ (early >>> 3);
      const sigma1 = rotate(late, 17) ^ rotate(late, 19) ^ (late >>> 10);
      words[index] = ((words[index - 16] ?? 0) + sigma0 + (words[index - 7] ?? 0) + sigma1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash as [number, number, number, number, number, number, number, number];
    for (let index = 0; index < 64; index++) {
      const sum1 = rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25);
      const choose = (e & f) ^ (~e & g);
      const first = (h + sum1 + choose + (SHA_K[index] ?? 0) + (words[index] ?? 0)) >>> 0;
      const sum0 = rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const second = (sum0 + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + first) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (first + second) >>> 0;
    }
    [a, b, c, d, e, f, g, h].forEach((value, index) => {
      hash[index] = ((hash[index] ?? 0) + value) >>> 0;
    });
  }
  return hash.map((value) => value.toString(16).padStart(8, '0')).join('');
}

export function roleCommit(gameId: string, seat: number, role: Role, nonce: string): string {
  return sha256(`r|${gameId}|${seat}|${role}|${nonce}`);
}

export function wordCommit(gameId: string, seat: number, word: string, nonce: string): string {
  return sha256(`w|${gameId}|${seat}|${word}|${nonce}`);
}

export function verifiedRole(game: Game, seat: number, opening: Opening | null): Role | null {
  if (!opening) return null;
  return roleCommit(game.id, seat, opening.r, opening.nr) === game.rc[seat] ? opening.r : null;
}

export function verifiedWord(game: Game, seat: number, opening: Opening | null): string | null {
  if (!opening || opening.w === null || opening.nw === null) return null;
  return wordCommit(game.id, seat, opening.w, opening.nw) === game.wc[seat] ? opening.w : null;
}

export function secretMatches(game: Game, seat: number, secret: Secret): boolean {
  return (
    roleCommit(game.id, seat, secret.r, secret.nr) === game.rc[seat] && wordCommit(game.id, seat, secret.w, secret.nw) === game.wc[seat]
  );
}

const LIGATURES: Record<string, string> = { œ: 'oe', æ: 'ae', ß: 'ss' };
const ARTICLES = /^(?:(?:the|an|a|les|le|la|une|un|des|du|de la|de)\s+|(?:de l|l|d)')/u;

export function normalizeWord(value: string): string {
  const plain = value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[œæß]/g, (letter) => LIGATURES[letter] ?? letter)
    .replace(/[’`´]/g, "'")
    .trim();
  return plain.replace(ARTICLES, '').replace(/[^a-z0-9]+/g, '');
}

function singular(word: string): string {
  return word.length > 3 && /[sx]$/.test(word) ? word.slice(0, -1) : word;
}

function editDistance(left: string, right: string): number {
  const width = right.length + 1;
  const cells = new Array<number>((left.length + 1) * width).fill(0);
  const at = (row: number, column: number): number => cells[row * width + column] ?? 0;
  for (let row = 0; row <= left.length; row++) cells[row * width] = row;
  for (let column = 0; column <= right.length; column++) cells[column] = column;
  for (let row = 1; row <= left.length; row++) {
    for (let column = 1; column <= right.length; column++) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      let best = Math.min(at(row - 1, column) + 1, at(row, column - 1) + 1, at(row - 1, column - 1) + cost);
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) {
        best = Math.min(best, at(row - 2, column - 2) + 1);
      }
      cells[row * width + column] = best;
    }
  }
  return at(left.length, right.length);
}

export function sameWord(guess: string, word: string): boolean {
  const left = singular(normalizeWord(guess));
  const right = singular(normalizeWord(word));
  if (left.length === 0 || right.length === 0) return false;
  if (left === right) return true;
  const allowed = right.length <= 4 ? 0 : right.length <= 8 ? 1 : 2;
  return allowed > 0 && left[0] === right[0] && Math.abs(left.length - right.length) <= allowed && editDistance(left, right) <= allowed;
}

export function clueGivesAway(clue: string, word: string): boolean {
  const right = singular(normalizeWord(word));
  if (right.length === 0 || normalizeWord(clue).length === 0) return false;
  if (sameWord(clue, word)) return true;
  const tokens = clue
    .split(/[\s'’-]+/u)
    .map((token) => singular(normalizeWord(token)))
    .filter((token) => token !== '');
  return (
    tokens.includes(right) || (right.length >= 4 && (normalizeWord(clue).includes(right) || tokens.some((token) => token.includes(right))))
  );
}

function aliveSeats(game: Game, flow: Flow): number[] {
  return game.seats.map((_, seat) => seat).filter((seat) => !flow.out.includes(seat));
}

export function remainingCounts(game: Game, out: readonly number[], roles: readonly (Role | null)[]): Counts {
  const left = { ...game.counts };
  for (const seat of out) {
    const role = roles[seat];
    if (role) left[role] -= 1;
  }
  return left;
}

export function resultTimeline(votes: number): { votesDone: number; flipAt: number } {
  const votesDone = RESULT_INTRO_MS + votes * VOTE_STAGGER_MS + 700;
  return { votesDone, flipAt: votesDone + DRUMROLL_MS };
}

function resultDuration(votes: number, tie: boolean, luck: boolean): number {
  const timeline = resultTimeline(votes);
  return tie ? timeline.votesDone + TIE_SHOW_MS : timeline.flipAt + ROLE_SHOW_MS + (luck ? LUCK_MS : 0);
}

export function initialFlow(game: Game, now: number): Flow {
  return {
    g: game.id,
    step: 1,
    round: 1,
    phase: 'cards',
    at: now,
    ms: CARDS_MS,
    order: game.order1,
    turn: 0,
    out: [],
    cand: [],
    revote: 0,
    votes: [],
    hs: [],
    elim: -1,
    tied: [],
    luck: false,
    guess: null,
    ok: null,
    checked: false,
    win: null,
    stop: null,
  };
}

interface RefereeInput {
  game: Game;
  flow: Flow;
  now: number;
  present: readonly boolean[];
  acks: readonly (number | null)[];
  ballots: readonly (Ballot | null)[];
  guess: string | null;
  verdict: boolean | null;
  roles: readonly (Role | null)[];
}

function roundReset(): Partial<Flow> {
  return { cand: [], revote: 0, votes: [], hs: [], elim: -1, tied: [], luck: false, guess: null, ok: null, checked: false };
}

export function referee(input: RefereeInput): Flow | null {
  const { game, flow, now } = input;
  const elapsed = now - flow.at;
  const timeUp = flow.ms > 0 && elapsed >= flow.ms;
  const alive = aliveSeats(game, flow);
  const next = (patch: Partial<Flow>): Flow => ({ ...flow, ...patch, step: flow.step + 1, at: now });
  const allDone = (done: (seat: number) => boolean): boolean => {
    const here = alive.filter((seat) => input.present[seat] === true);
    return here.length > 0 && here.every(done);
  };
  const acked = (seat: number): boolean => input.acks[seat] === flow.step;

  const afterElimination = (out: number[]): Flow => {
    const left = remainingCounts(game, out, input.roles);
    const impostors = left.uc + left.mw;
    if (impostors <= 0) return next({ out, phase: 'over', win: 'civ', ms: 0 });
    if (game.end === 'even' ? left.civ <= impostors : left.civ <= 1) return next({ out, phase: 'over', win: 'imp', ms: 0 });
    const round = flow.round + 1;
    const survivors = game.seats.map((_, seat) => seat).filter((seat) => !out.includes(seat));
    const order = shuffled(survivors, seededRandom(`${game.seed}:round:${round}`));
    return next({ ...roundReset(), out, phase: 'clues', round, order, turn: 0, ms: game.clue * 1000 });
  };

  switch (flow.phase) {
    case 'cards':
      if (!timeUp && !allDone(acked)) return null;
      return next({
        ...roundReset(),
        phase: 'clues',
        order: game.order1.filter((seat) => alive.includes(seat)),
        turn: 0,
        ms: game.clue * 1000,
      });
    case 'clues': {
      const speaker = flow.order[flow.turn];
      if (speaker !== undefined) {
        const absent = input.present[speaker] !== true && elapsed >= ABSENT_GRACE_MS;
        if (!timeUp && !acked(speaker) && !absent && alive.includes(speaker)) return null;
        if (flow.turn + 1 < flow.order.length) return next({ turn: flow.turn + 1, ms: game.clue * 1000 });
      }
      return next({ phase: 'discuss', ms: game.talk * 1000 });
    }
    case 'discuss':
      if (!timeUp && !allDone(acked)) return null;
      return next({ ...roundReset(), phase: 'vote', cand: alive, ms: VOTE_MS });
    case 'vote': {
      const sealed = (seat: number): boolean => (input.ballots[seat] ?? null) !== null;
      if (!timeUp && !allDone(sealed)) return null;
      return next({
        phase: 'tally',
        hs: game.seats.map((_, seat) => (alive.includes(seat) ? (input.ballots[seat]?.h ?? '') : '')),
        ms: TALLY_MS,
      });
    }
    case 'tally': {
      const opened = (seat: number): Ballot | null => {
        const ballot = input.ballots[seat] ?? null;
        return ballot !== null && ballot.t !== null && ballot.n !== null && ballot.h === flow.hs[seat] ? ballot : null;
      };
      const waiting = alive.filter((seat) => (flow.hs[seat] ?? '') !== '' && opened(seat) === null && input.present[seat] === true);
      if (!timeUp && waiting.length > 0) return null;
      const votes = game.seats.map((_, seat) => {
        const target = alive.includes(seat) ? (opened(seat)?.t ?? null) : null;
        return target !== null && target !== seat && flow.cand.includes(target) ? target : -1;
      });
      const cast = votes.filter((target) => target >= 0).length;
      const tallies = flow.cand.map((seat) => votes.filter((target) => target === seat).length);
      const best = Math.max(0, ...tallies);
      const top = flow.cand.filter((_, index) => tallies[index] === best);
      const only = top.length === 1 ? top[0] : undefined;
      const done = { phase: 'result' as const, votes, hs: [] };
      if (only !== undefined) return next({ ...done, elim: only, tied: [], luck: false, ms: resultDuration(cast, false, false) });
      if (flow.revote === 0) return next({ ...done, elim: -1, tied: top, luck: false, ms: resultDuration(cast, true, false) });
      const salt = alive.map((seat) => opened(seat)?.n ?? '').join(',');
      const pick = top[Math.floor(seededRandom(`${game.seed}:luck:${flow.step}:${salt}`)() * top.length)] ?? top[0] ?? -1;
      return next({ ...done, elim: pick, tied: top, luck: true, ms: resultDuration(cast, false, true) });
    }
    case 'result': {
      if (!timeUp) return null;
      if (flow.elim < 0) return next({ ...roundReset(), phase: 'vote', cand: flow.tied, revote: 1, ms: VOTE_MS });
      const role = input.roles[flow.elim];
      if (!role) return elapsed >= flow.ms + REVEAL_GIVE_UP_MS ? next({ phase: 'over', win: null, stop: 'left', ms: 0 }) : null;
      const out = [...flow.out, flow.elim];
      if (role === 'mw') return next({ out, phase: 'guess', guess: null, ok: null, checked: false, ms: GUESS_MS });
      return afterElimination(out);
    }
    case 'guess': {
      if (flow.guess === null) {
        if (input.guess !== null) return next({ guess: input.guess, ms: JUDGE_WAIT_MS });
        const absent = input.present[flow.elim] !== true && elapsed >= ABSENT_GRACE_MS;
        return timeUp || absent ? next({ guess: '', ok: false, checked: true, ms: VERDICT_MS }) : null;
      }
      if (flow.ok === null) {
        if (input.verdict !== null && elapsed >= SUSPENSE_MS) return next({ ok: input.verdict, checked: true, ms: VERDICT_MS });
        return timeUp ? next({ ok: false, checked: false, ms: VERDICT_MS }) : null;
      }
      if (!timeUp) return null;
      return flow.ok ? next({ phase: 'over', win: 'mw', ms: 0 }) : afterElimination(flow.out);
    }
    case 'over':
      return null;
  }
}

export function pointsFor(flow: Flow, seat: number, role: Role | null): number {
  if (flow.win === 'civ') return role === 'civ' ? 2 : 0;
  if (flow.win === 'imp') return role === 'uc' ? 10 : role === 'mw' ? 6 : 0;
  if (flow.win === 'mw') return seat === flow.elim ? 6 : 0;
  return 0;
}

export function scoreKey(seat: Seat): string {
  return seat.a === '' ? `name:${seat.n.toLowerCase()}` : seat.a;
}

export function withScores(scores: Scores, game: Game, flow: Flow, roles: readonly (Role | null)[]): Scores {
  if (scores.games.includes(game.id)) return scores;
  const rows = new Map(scores.rows.map((row) => [row.k, row]));
  game.seats.forEach((seat, index) => {
    const key = scoreKey(seat);
    const before = rows.get(key) ?? { k: key, n: seat.n, c: seat.c, a: seat.a, p: 0, w: 0, g: 0 };
    const points = pointsFor(flow, index, roles[index] ?? null);
    rows.set(key, { k: key, n: seat.n, c: seat.c, a: seat.a, p: before.p + points, w: before.w + (points > 0 ? 1 : 0), g: before.g + 1 });
  });
  const sorted = [...rows.values()].sort((a, b) => b.p - a.p || b.w - a.w || a.n.localeCompare(b.n)).slice(0, MAX_SCORE_ROWS);
  return { rows: sorted, games: [...scores.games, game.id].slice(-MAX_SCORED_GAMES) };
}
