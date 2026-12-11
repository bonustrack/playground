import type { JsonValue } from '../activities/types';
import { sameWord } from '../misterwhite/rules';
import { DECK_SIZE } from './cards';
import { isLockKey, isLockValue } from './lock';
import { voteHash, type Box } from './secret';

export type Phase = 'deal' | 'pick' | 'secret' | 'play' | 'explain' | 'vote' | 'tally' | 'reveal' | 'guess' | 'answer' | 'points' | 'over';
export type VoidReason = '' | 'giver' | 'bluffer' | 'check';
type RoomState = Readonly<Record<string, JsonValue>>;
type JsonRecord = { [key: string]: JsonValue };

export const MIN_PLAYERS = 3;
export const BEST_PLAYERS = 4;
export const MAX_PLAYERS = 8;
export const HAND_SIZE = 6;
export const MAX_SLOTS = 3;
export const EXPLAIN_CHOICES = [0, 30, 45, 60, 90] as const;
export const PLAY_CHOICES = [0, 30, 60] as const;
export const MAX_GUESS_LENGTH = 40;
export const VOTE_STAGGER_MS = 450;
export const REVEAL_INTRO_MS = 1200;
export const DRUMROLL_MS = 2300;
export const VERDICT_MS = 2600;
export const ABSENT_MS = 30_000;
export const SECRET_MS = 20_000;
export const VOTE_MS = 60_000;
export const TALLY_MS = 8000;
export const GUESS_MS = 30_000;
export const ANSWER_MS = 3500;
export const POINTS_MS = 8000;
export const VOID_MS = 6000;
export const SKIP_AWAY_MS = 12_000;
const AUTO_PLAY_GRACE_MS = 8000;
const BLUFFER_WAIT_MS = 15_000;
const ANSWER_WAIT_MS = 15_000;
const MAX_ID = 64;
const MAX_NAME = 40;
const MAX_HEX = 128;
const PID = /^p[0-9a-f]{15}$/;
const MAX_STEP = Number.MAX_SAFE_INTEGER;

export const KEYS = { game: 'game', flow: 'flow', box: 'box', ans: 'ans' } as const;
export const SETTING_KEYS = { rounds: 'set.rounds', explain: 'set.explain', play: 'set.play' } as const;

export const memberKey = (sid: string): string => `p.${sid}`;
export const seatKey = (kind: 'a' | 'v' | 't' | 'q' | 'l', seat: number): string => `${kind}.${seat}`;
export const passKey = (slot: number, index: number): string => `x.${slot}.${index}`;
export const rekeyKey = (slot: number, index: number): string => `y.${slot}.${index}`;
export const releaseKey = (slot: number, index: number): string => `k.${slot}.${index}`;
export const rolePassKey = (index: number): string => `rx.${index}`;
export const roleRekeyKey = (index: number): string => `ry.${index}`;
export const roleReleaseKey = (index: number): string => `rk.${index}`;

export interface Seat {
  pid: string;
  n: string;
  c: string;
  a: string;
}

export interface Settings {
  rounds: 1 | 2;
  explain: number;
  play: number;
}

export interface Game {
  id: string;
  at: number;
  set: Settings;
}

export interface Epoch {
  slot: number;
  id: string;
  cards: number[];
  holders: number[];
  next: number;
  need: number;
}

export interface Flow {
  g: string;
  step: number;
  phase: Phase;
  at: number;
  ms: number;
  seats: Seat[];
  out: number[];
  queue: number[];
  round: number;
  rid: string;
  giver: number;
  part: number[];
  order: number[];
  turn: number;
  hands: number[][][];
  epochs: Epoch[];
  discards: number[];
  table: number[][];
  hs: string[];
  votes: number[];
  bluffer: number;
  caught: boolean | null;
  guess: string | null;
  word: string | null;
  ok: boolean | null;
  void: VoidReason;
  pts: number[];
  totals: number[];
  given: number[];
  fresh: boolean;
}

export interface Member {
  id: string;
  pid: string;
  name: string;
  color: string;
  avatar: string;
  at: number;
}

export interface Ballot {
  h: string;
  t: number | null;
  n: string | null;
}

export interface Pass {
  e: string;
  v: string[];
}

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

function oneOf<T extends string>(value: JsonValue | undefined, options: readonly T[]): T | null {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : null;
}

function nested(value: JsonValue | undefined, depth: number, min: number, max: number, longest: number): number[][] | null {
  if (!Array.isArray(value) || value.length > longest) return null;
  const result: number[][] = [];
  for (const item of value) {
    const parsed = wholes(item, min, max, depth);
    if (parsed === null || parsed.length !== depth) return null;
    result.push(parsed);
  }
  return result;
}

const PHASES = ['deal', 'pick', 'secret', 'play', 'explain', 'vote', 'tally', 'reveal', 'guess', 'answer', 'points', 'over'] as const;
const VOIDS = ['', 'giver', 'bluffer', 'check'] as const;

function readSeat(value: JsonValue): Seat | null {
  const seat = record(value);
  const pid = text(seat?.pid, 16);
  const n = text(seat?.n, MAX_NAME);
  const c = text(seat?.c, 16);
  const a = text(seat?.a, 90);
  if (pid === null || !PID.test(pid) || n === null || c === null || a === null) return null;
  return { pid, n, c, a };
}

export function readSettings(state: RoomState): Settings {
  const explain = whole(state[SETTING_KEYS.explain], 0, 600);
  const play = whole(state[SETTING_KEYS.play], 0, 600);
  return {
    rounds: state[SETTING_KEYS.rounds] === 2 ? 2 : 1,
    explain: explain !== null && (EXPLAIN_CHOICES as readonly number[]).includes(explain) ? explain : 45,
    play: play !== null && (PLAY_CHOICES as readonly number[]).includes(play) ? play : 0,
  };
}

export function readGame(value: JsonValue | undefined): Game | null {
  const game = record(value);
  const id = text(game?.id, MAX_ID);
  const at = whole(game?.at, 0, MAX_STEP);
  const set = record(game?.set);
  const rounds = whole(set?.rounds, 1, 2);
  const explain = whole(set?.explain, 0, 600);
  const play = whole(set?.play, 0, 600);
  if (id === null || id === '' || at === null || rounds === null || explain === null || play === null) return null;
  return { id, at, set: { rounds: rounds === 2 ? 2 : 1, explain, play } };
}

function readEpoch(value: JsonValue, seats: number): Epoch | null {
  const epoch = record(value);
  const slot = whole(epoch?.slot, 0, MAX_SLOTS - 1);
  const id = text(epoch?.id, MAX_ID);
  const cards = wholes(epoch?.cards, 0, DECK_SIZE - 1, DECK_SIZE);
  const holders = wholes(epoch?.holders, 0, seats - 1, MAX_PLAYERS);
  const size = cards?.length ?? 0;
  const next = whole(epoch?.next, 0, size);
  const need = whole(epoch?.need, 0, size);
  if (slot === null || id === null || cards === null || holders === null || holders.length === 0 || next === null || need === null) return null;
  return { slot, id, cards, holders, next, need };
}

export function readFlow(value: JsonValue | undefined, game: Game | null): Flow | null {
  const flow = record(value);
  if (!flow || !game || flow.g !== game.id || !Array.isArray(flow.seats) || !Array.isArray(flow.epochs) || !Array.isArray(flow.hands))
    return null;
  const seats = flow.seats.map(readSeat);
  const n = seats.length;
  if (n === 0 || n > MAX_PLAYERS || seats.some((seat) => seat === null)) return null;
  const step = whole(flow.step, 1, MAX_STEP);
  const phase = oneOf(flow.phase, PHASES);
  const at = whole(flow.at, 0, MAX_STEP);
  const ms = whole(flow.ms, 0, 3_600_000);
  const out = wholes(flow.out, 0, n - 1, n);
  const queue = wholes(flow.queue, 0, n - 1, n * 2);
  const round = whole(flow.round, 0, 100);
  const rid = text(flow.rid, MAX_ID);
  const giver = whole(flow.giver, -1, n - 1);
  const part = wholes(flow.part, 0, n - 1, n);
  const order = wholes(flow.order, 0, n - 1, n);
  const turn = whole(flow.turn, 0, n * 2);
  const epochs = flow.epochs.map((epoch) => readEpoch(epoch, n));
  const hands = flow.hands.map((hand) => nested(hand, 2, 0, DECK_SIZE, HAND_SIZE * 2));
  const discards = wholes(flow.discards, 0, DECK_SIZE - 1, DECK_SIZE);
  const table = nested(flow.table, 4, -1, DECK_SIZE, n * 2);
  const hs = Array.isArray(flow.hs) && flow.hs.length <= n ? flow.hs.map((hash) => text(hash, MAX_HEX)) : null;
  const votes = wholes(flow.votes, -1, n - 1, n);
  const bluffer = whole(flow.bluffer, -1, n - 1);
  const guess = flow.guess === null ? null : text(flow.guess, MAX_GUESS_LENGTH);
  const word = flow.word === null ? null : text(flow.word, MAX_NAME);
  const reason = oneOf(flow.void, VOIDS);
  const pts = wholes(flow.pts, 0, 100, n);
  const totals = wholes(flow.totals, 0, 100_000, n);
  const given = flow.given === undefined ? seats.map(() => 0) : wholes(flow.given, 0, 100, n);
  if (step === null || phase === null || at === null || ms === null || out === null || queue === null || round === null) return null;
  if (rid === null || giver === null || part === null || order === null || turn === null || discards === null || table === null)
    return null;
  if (hs === null || hs.some((hash) => hash === null) || votes === null || bluffer === null || reason === null) return null;
  if (pts === null || totals === null || totals.length !== n || hands.length !== n || hands.some((hand) => hand === null)) return null;
  if (given === null || given.length !== n) return null;
  if (epochs.length > MAX_SLOTS || epochs.some((epoch) => epoch === null)) return null;
  if ((flow.guess !== null && guess === null) || (flow.word !== null && word === null)) return null;
  if ((flow.caught !== null && typeof flow.caught !== 'boolean') || (flow.ok !== null && typeof flow.ok !== 'boolean')) return null;
  return {
    g: game.id,
    step,
    phase,
    at,
    ms,
    seats: seats.filter((seat) => seat !== null),
    out,
    queue,
    round,
    rid,
    giver,
    part,
    order,
    turn,
    hands: hands.filter((hand) => hand !== null),
    epochs: epochs.filter((epoch) => epoch !== null),
    discards,
    table,
    hs: hs.filter((hash) => hash !== null),
    votes,
    bluffer,
    caught: flow.caught,
    guess,
    word,
    ok: flow.ok,
    void: reason,
    pts,
    totals,
    given,
    fresh: flow.fresh === true,
  };
}

export function readMembers(state: RoomState): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('p.')) continue;
    const member = record(value);
    const pid = text(member?.pid, 16);
    const name = text(member?.n, MAX_NAME);
    const color = text(member?.c, 16);
    const avatar = text(member?.a, 90);
    const at = whole(member?.t, 0, MAX_STEP);
    if (pid === null || !PID.test(pid) || name === null || color === null || avatar === null || at === null) continue;
    members.push({ id: key.slice(2), pid, name, color, avatar, at });
  }
  return members.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

export function memberValue(member: Omit<Member, 'id'>): JsonValue {
  return { pid: member.pid, n: member.name, c: member.color, a: member.avatar, t: member.at };
}

export function readPass(value: JsonValue | undefined, id: string, longest: number): string[] | null {
  const pass = record(value);
  if (pass?.e !== id || !Array.isArray(pass.v) || pass.v.length > longest) return null;
  const values: string[] = [];
  for (const item of pass.v) {
    if (!isLockValue(item)) return null;
    values.push(item);
  }
  return values;
}

export function readRelease(value: JsonValue | undefined, id: string, size: number): Map<number, string> {
  const release = record(value);
  const keys = new Map<number, string>();
  const map = release?.e === id ? record(release.k) : null;
  if (!map) return keys;
  for (const [position, key] of Object.entries(map)) {
    const index = Number(position);
    if (Number.isInteger(index) && index >= 0 && index < size && isLockKey(key)) keys.set(index, key);
  }
  return keys;
}

export function releaseValue(id: string, keys: ReadonlyMap<number, string>): JsonValue {
  const map: JsonRecord = {};
  for (const [position, key] of [...keys.entries()].sort((a, b) => a[0] - b[0])) map[String(position)] = key;
  return { e: id, k: map };
}

export function readBox(value: JsonValue | undefined, rid: string, count: number): { c: string; b: Box[] } | null {
  const box = record(value);
  if (box?.r !== rid || !Array.isArray(box.b) || box.b.length !== count) return null;
  const c = text(box.c, MAX_HEX);
  const boxes: Box[] = [];
  for (const item of box.b) {
    const entry = record(item);
    const iv = text(entry?.iv, 64);
    const ct = text(entry?.ct, 2000);
    if (iv === null || ct === null) return null;
    boxes.push({ iv, ct });
  }
  return c === null ? null : { c, b: boxes };
}

export function readAnswer(value: JsonValue | undefined, rid: string): { w: string; n: string } | null {
  const answer = record(value);
  if (answer?.r !== rid) return null;
  const w = text(answer.w, MAX_NAME);
  const n = text(answer.n, MAX_HEX);
  return w === null || n === null ? null : { w, n };
}

export function readAck(state: RoomState, game: Game, seat: number): number | null {
  const value = record(state[seatKey('a', seat)]);
  return value?.g === game.id ? whole(value.s, 1, MAX_STEP) : null;
}

export function readBallot(state: RoomState, game: Game, rid: string, seat: number, seats: number): Ballot | null {
  const value = record(state[seatKey('v', seat)]);
  if (value?.g !== game.id || value.r !== rid) return null;
  const h = text(value.h, MAX_HEX);
  if (h === null || h === '') return null;
  const t = whole(value.t, 0, seats - 1);
  const n = text(value.n, MAX_HEX);
  return t !== null && n !== null && voteHash(game.id, rid, seat, t, n) === h ? { h, t, n } : { h, t: null, n: null };
}

export function readPlays(state: RoomState, game: Game, rid: string, seat: number): { s: number; p: number; k: string }[] {
  const value = record(state[seatKey('t', seat)]);
  if (value?.g !== game.id || value.r !== rid || !Array.isArray(value.l)) return [];
  const plays: { s: number; p: number; k: string }[] = [];
  for (const item of value.l.slice(0, 2)) {
    const entry = record(item);
    const s = whole(entry?.s, 0, MAX_SLOTS - 1);
    const p = whole(entry?.p, 0, DECK_SIZE - 1);
    const k = entry?.k;
    if (s === null || p === null || !isLockKey(k)) break;
    plays.push({ s, p, k });
  }
  return plays;
}

export function readGuess(state: RoomState, game: Game, rid: string, seat: number): string | null {
  const value = record(state[seatKey('q', seat)]);
  if (value?.g !== game.id || value.r !== rid) return null;
  return text(value.t, MAX_GUESS_LENGTH);
}

export function readLeft(state: RoomState, game: Game, rid: string, seat: number): string | null {
  const value = record(state[seatKey('l', seat)]);
  if (value?.g !== game.id || value.r !== rid) return null;
  return text(value.h, MAX_HEX);
}

export function playOrder(part: readonly number[], giver: number): number[] {
  const start = part.indexOf(giver);
  return start < 0 ? [...part] : [...part.slice(start), ...part.slice(0, start)];
}

export function explainOrder(flow: Pick<Flow, 'order'>): number[] {
  return [...flow.order.slice(1), ...flow.order.slice(0, 1)];
}

export function voters(flow: Pick<Flow, 'part' | 'giver' | 'out'>): number[] {
  return flow.part.filter((seat) => seat !== flow.giver && !flow.out.includes(seat));
}

export function candidatesFor(flow: Pick<Flow, 'part' | 'giver'>, seat: number): number[] {
  return flow.part.filter((other) => other !== flow.giver && other !== seat);
}

export function revealMs(votes: number): number {
  return REVEAL_INTRO_MS + votes * VOTE_STAGGER_MS + DRUMROLL_MS + VERDICT_MS;
}

export function activeSeats(flow: Pick<Flow, 'seats' | 'out'>): number[] {
  return flow.seats.map((_, seat) => seat).filter((seat) => !flow.out.includes(seat));
}

export function tallyVotes(flow: Pick<Flow, 'part' | 'giver' | 'votes'>, bluffer: number): { counts: Map<number, number>; caught: boolean } {
  const counts = new Map<number, number>();
  for (const seat of flow.part) if (seat !== flow.giver) counts.set(seat, 0);
  for (const target of flow.votes) if (target >= 0 && counts.has(target)) counts.set(target, (counts.get(target) ?? 0) + 1);
  const mine = counts.get(bluffer) ?? 0;
  const most = Math.max(0, ...[...counts.entries()].filter(([seat]) => seat !== bluffer).map(([, count]) => count));
  return { counts, caught: mine > 0 && mine >= most };
}

export function roundPoints(flow: Pick<Flow, 'seats' | 'giver' | 'bluffer' | 'caught' | 'ok' | 'votes' | 'void'>): number[] {
  const points = flow.seats.map(() => 0);
  if (flow.void !== '' || flow.bluffer < 0 || flow.caught === null) return points;
  const add = (seat: number, amount: number): void => {
    if (seat >= 0 && seat < points.length) points[seat] = (points[seat] ?? 0) + amount;
  };
  const hits = flow.votes.map((target, voter) => (target === flow.bluffer && voter !== flow.bluffer ? voter : -1)).filter((voter) => voter >= 0);
  if (!flow.caught) {
    add(flow.bluffer, 3);
    for (const voter of hits) add(voter, 1);
  } else if (flow.ok === true) {
    add(flow.bluffer, 2);
    add(flow.giver, 1);
    for (const voter of hits) add(voter, 2);
  } else {
    add(flow.giver, 4);
    for (const voter of hits) add(voter, 2);
  }
  return points;
}

interface Draws {
  epochs: Epoch[];
  hands: number[][][];
  discards: number[];
  fresh: boolean;
}

function freeSlot(epochs: readonly Epoch[]): number {
  for (let slot = 0; slot < MAX_SLOTS; slot++) if (!epochs.some((epoch) => epoch.slot === slot)) return slot;
  return -1;
}

function sameSet(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((seat) => right.includes(seat));
}

function withNeed(epoch: Epoch, usable: boolean): Epoch {
  const ahead = usable ? epoch.holders.length * 2 : 0;
  return { ...epoch, need: Math.min(epoch.cards.length, Math.max(epoch.need, epoch.next + ahead)) };
}

export function planDraws(
  flow: Pick<Flow, 'seats' | 'out' | 'hands' | 'epochs' | 'discards' | 'table' | 'step'>,
  active: readonly number[],
  forceFresh: boolean,
): Draws {
  const seats = flow.seats.length;
  const tableCards = flow.table.map((entry) => entry[3] ?? -1).filter((card) => card >= 0);
  const discards = [...new Set([...flow.discards, ...tableCards])];
  const hands = flow.seats.map((_, seat) => (active.includes(seat) ? (flow.hands[seat] ?? []).map((pos) => [...pos]) : []));
  const holders = [...active].sort((a, b) => a - b);
  const fresh = (): Draws => {
    const size = DECK_SIZE;
    const epoch: Epoch = { slot: 0, id: `e${flow.step}s0`, cards: Array.from({ length: size }, (_, card) => card), holders, next: 0, need: 0 };
    const dealt = flow.seats.map((): number[][] => []);
    for (const seat of holders) {
      for (let card = 0; card < HAND_SIZE && epoch.next < size; card++) {
        dealt[seat]?.push([0, epoch.next]);
        epoch.next += 1;
      }
    }
    return { epochs: [withNeed(epoch, true)], hands: dealt, discards: [], fresh: true };
  };
  if (forceFresh || holders.length === 0) return fresh();
  const referenced = (epoch: Epoch): boolean => hands.some((hand) => hand.some((pos) => pos[0] === epoch.slot));
  const usable = (epoch: Epoch): boolean => sameSet(epoch.holders, holders) && epoch.next < epoch.cards.length;
  let epochs = flow.epochs.filter((epoch) => referenced(epoch) || usable(epoch)).map((epoch) => ({ ...epoch }));
  const deficit = (seat: number): number => HAND_SIZE - (hands[seat]?.length ?? 0);
  const drawFrom = (epoch: Epoch): void => {
    for (const seat of holders) {
      while (deficit(seat) > 0 && epoch.next < epoch.cards.length) {
        hands[seat]?.push([epoch.slot, epoch.next]);
        epoch.next += 1;
      }
    }
  };
  for (const epoch of epochs) if (usable(epoch)) drawFrom(epoch);
  const short = holders.reduce((sum, seat) => sum + Math.max(0, deficit(seat)), 0);
  let pile = discards;
  if (short > 0) {
    const slot = freeSlot(epochs);
    if (slot < 0 || discards.length < short) return fresh();
    const epoch: Epoch = { slot, id: `e${flow.step}s${slot}`, cards: [...discards], holders, next: 0, need: 0 };
    drawFrom(epoch);
    epochs = [...epochs, epoch];
    pile = [];
  }
  epochs = epochs.filter((epoch) => referenced(epoch) || usable(epoch)).map((epoch) => withNeed(epoch, usable(epoch)));
  return { epochs, hands: hands.map((hand, seat) => (seat < seats ? hand : [])), discards: pile, fresh: false };
}

export function initialFlow(game: Game, seats: readonly Seat[], queue: readonly number[], now: number): Flow {
  const base: Flow = {
    g: game.id,
    step: 1,
    phase: 'deal',
    at: now,
    ms: 0,
    seats: [...seats],
    out: [],
    queue: [...queue],
    round: 0,
    rid: '',
    giver: -1,
    part: [],
    order: [],
    turn: 0,
    hands: seats.map(() => []),
    epochs: [],
    discards: [],
    table: [],
    hs: [],
    votes: [],
    bluffer: -1,
    caught: null,
    guess: null,
    word: null,
    ok: null,
    void: '',
    pts: [],
    totals: seats.map(() => 0),
    given: seats.map(() => 0),
    fresh: true,
  };
  const draws = planDraws(base, activeSeats(base), true);
  return { ...base, ...draws };
}

export interface RefereeInput {
  game: Game;
  flow: Flow;
  now: number;
  present: readonly boolean[];
  away: readonly number[];
  quits: readonly number[];
  joiners: readonly Seat[];
  returning: readonly number[];
  dealt: boolean;
  roleReady: boolean;
  acks: readonly (number | null)[];
  plays: readonly (readonly (readonly number[])[])[];
  cards: ReadonlyMap<string, number>;
  ballots: readonly (Ballot | null)[];
  bluffer: number;
  guess: string | null;
  word: string | null;
}

const BEFORE_REVEAL: readonly Phase[] = ['pick', 'secret', 'play', 'explain', 'vote', 'tally'];

function roundReset(): Partial<Flow> {
  return { table: [], hs: [], votes: [], bluffer: -1, caught: null, guess: null, word: null, ok: null, void: '', pts: [] };
}

export function cardKey(epochId: string, position: number): string {
  return `${epochId}:${position}`;
}

export function referee(input: RefereeInput): Flow | null {
  const { game, now } = input;
  let flow = input.flow;
  if (flow.phase === 'over') return null;
  const elapsed = now - flow.at;
  const timeUp = flow.ms > 0 && elapsed >= flow.ms;
  const next = (patch: Partial<Flow>): Flow => ({ ...flow, ...patch, step: flow.step + 1, at: now });
  const leaving = flow.seats
    .map((_, seat) => seat)
    .filter((seat) => !flow.out.includes(seat) && (input.quits.includes(seat) || (input.away[seat] ?? 0) >= ABSENT_MS));
  if (leaving.length > 0) {
    const out = [...flow.out, ...leaving].sort((a, b) => a - b);
    const queue = flow.queue.filter((seat) => !out.includes(seat));
    const remaining = flow.seats.length - out.length;
    if (remaining < MIN_PLAYERS) return next({ out, queue, phase: 'over', ms: 0 });
    flow = { ...flow, out, queue };
    if (flow.phase === 'deal') return next({ ...planDraws(flow, activeSeats(flow), true) });
  }
  const changed = flow !== input.flow;
  const voided = (reason: VoidReason): Flow => next({ phase: 'points', void: reason, pts: flow.seats.map(() => 0), ms: VOID_MS });
  if (BEFORE_REVEAL.includes(flow.phase)) {
    if (flow.out.includes(flow.giver)) return voided('giver');
    if (input.bluffer >= 0 && flow.out.includes(input.bluffer)) return next({ ...voided('bluffer'), bluffer: input.bluffer });
  }
  const startRound = (base: Flow): Flow => {
    const queue = base.queue.filter((seat) => !base.out.includes(seat));
    const giver = queue[0];
    if (giver === undefined) return { ...base, ...roundReset(), phase: 'over', ms: 0, queue: [], step: base.step + 1, at: now };
    const part = activeSeats(base);
    return {
      ...base,
      ...roundReset(),
      phase: 'pick',
      ms: 0,
      queue: queue.slice(1),
      round: base.round + 1,
      rid: `r${base.step + 1}`,
      giver,
      given: base.given.map((count, seat) => (seat === giver ? count + 1 : count)),
      part,
      order: playOrder(part, giver),
      turn: 0,
      step: base.step + 1,
      at: now,
    };
  };
  switch (flow.phase) {
    case 'deal':
      if (!input.dealt) return changed ? next({}) : null;
      return startRound(flow);
    case 'pick': {
      const dropped = flow.part.filter((seat) => flow.out.includes(seat));
      if (dropped.length > 0) {
        const part = flow.part.filter((seat) => !flow.out.includes(seat));
        return next({ part, order: playOrder(part, flow.giver), rid: `r${flow.step + 1}` });
      }
      if (!input.roleReady) return changed ? next({}) : null;
      return next({ phase: 'secret', ms: SECRET_MS });
    }
    case 'secret': {
      const here = flow.part.filter((seat) => !flow.out.includes(seat) && input.present[seat] === true);
      const done = here.length > 0 && here.every((seat) => input.acks[seat] === flow.step);
      if (!done && !timeUp) return changed ? next({}) : null;
      return next({ phase: 'play', turn: 0, ms: game.set.play * 1000 });
    }
    case 'play': {
      const size = flow.order.length;
      let turn = flow.turn;
      const table = flow.table.map((entry) => [...entry]);
      const hands = flow.hands.map((hand) => hand.map((pos) => [...pos]));
      let moved = false;
      while (turn < size * 2) {
        const seat = flow.order[turn % size] ?? -1;
        if (flow.out.includes(seat)) {
          turn += 1;
          moved = true;
          continue;
        }
        const play = input.plays[seat]?.[table.filter((entry) => entry[0] === seat).length];
        if (play) {
          const [slot = -1, position = -1] = play;
          const epoch = flow.epochs.find((candidate) => candidate.slot === slot);
          const card = epoch ? (input.cards.get(cardKey(epoch.id, position)) ?? -1) : -1;
          table.push([seat, slot, position, card]);
          hands[seat] = (hands[seat] ?? []).filter((pos) => pos[0] !== slot || pos[1] !== position);
          turn += 1;
          moved = true;
          continue;
        }
        const limit = flow.ms > 0 ? flow.ms + AUTO_PLAY_GRACE_MS : 0;
        if ((input.away[seat] ?? 0) >= SKIP_AWAY_MS || (!moved && limit > 0 && elapsed >= limit)) {
          turn += 1;
          moved = true;
          continue;
        }
        break;
      }
      if (turn >= size * 2) {
        return next({ table, hands, turn: 0, phase: 'explain', ms: game.set.explain * 1000 });
      }
      if (!moved) return changed ? next({}) : null;
      return next({ table, hands, turn });
    }
    case 'explain': {
      const speakers = explainOrder(flow);
      let turn = flow.turn;
      const speaker = speakers[turn];
      const skip = (input.away[speaker ?? -1] ?? 0) >= SKIP_AWAY_MS;
      if (speaker !== undefined && !flow.out.includes(speaker) && input.acks[speaker] !== flow.step && !timeUp && !skip) {
        return changed ? next({}) : null;
      }
      turn += 1;
      while (turn < speakers.length && flow.out.includes(speakers[turn] ?? -1)) turn += 1;
      const table = flow.table.map((entry) => {
        const epoch = flow.epochs.find((candidate) => candidate.slot === entry[1]);
        const known = epoch ? input.cards.get(cardKey(epoch.id, entry[2] ?? -1)) : undefined;
        return (entry[3] ?? -1) < 0 && known !== undefined ? [entry[0] ?? -1, entry[1] ?? -1, entry[2] ?? -1, known] : entry;
      });
      if (turn >= speakers.length) return next({ table, phase: 'vote', turn: 0, ms: VOTE_MS });
      return next({ table, turn, ms: game.set.explain * 1000 });
    }
    case 'vote': {
      const sealed = voters(flow).filter((seat) => input.present[seat] === true);
      const done = sealed.length > 0 && sealed.every((seat) => input.ballots[seat] !== null && input.ballots[seat] !== undefined);
      if (!done && !timeUp) return changed ? next({}) : null;
      const hs = flow.seats.map((_, seat) => (voters(flow).includes(seat) ? (input.ballots[seat]?.h ?? '') : ''));
      return next({ phase: 'tally', hs, ms: TALLY_MS });
    }
    case 'tally': {
      const opened = (seat: number): Ballot | null => {
        const ballot = input.ballots[seat] ?? null;
        return ballot !== null && ballot.t !== null && ballot.h === flow.hs[seat] ? ballot : null;
      };
      const waiting = voters(flow).filter((seat) => (flow.hs[seat] ?? '') !== '' && opened(seat) === null && input.present[seat] === true);
      if (input.bluffer < 0) {
        if (elapsed >= TALLY_MS + BLUFFER_WAIT_MS) return voided('bluffer');
        return changed ? next({}) : null;
      }
      if (waiting.length > 0 && !timeUp) return changed ? next({}) : null;
      const votes = flow.seats.map((_, seat) => {
        const target = voters(flow).includes(seat) ? (opened(seat)?.t ?? -1) : -1;
        return target >= 0 && candidatesFor(flow, seat).includes(target) ? target : -1;
      });
      const caught = tallyVotes({ ...flow, votes }, input.bluffer).caught;
      const cast = votes.filter((target) => target >= 0).length;
      return next({ phase: 'reveal', votes, bluffer: input.bluffer, caught, hs: [], ms: revealMs(cast) });
    }
    case 'reveal':
      if (!timeUp) return changed ? next({}) : null;
      if (flow.caught && !flow.out.includes(flow.bluffer)) return next({ phase: 'guess', ms: GUESS_MS });
      return next({ phase: 'answer', guess: flow.caught ? '' : null, ms: 0 });
    case 'guess': {
      if (input.guess !== null) return next({ phase: 'answer', guess: input.guess, ms: 0 });
      const gone = flow.out.includes(flow.bluffer);
      if (!timeUp && !gone) return changed ? next({}) : null;
      return next({ phase: 'answer', guess: '', ms: 0 });
    }
    case 'answer': {
      if (flow.word === null) {
        if (input.word !== null) {
          const ok = flow.caught ? sameWord(flow.guess ?? '', input.word) : null;
          return next({ word: input.word, ok, ms: ANSWER_MS });
        }
        if (elapsed < ANSWER_WAIT_MS) return changed ? next({}) : null;
        if (flow.caught) return voided('check');
        const pts = roundPoints(flow);
        return next({ phase: 'points', pts, totals: flow.totals.map((total, seat) => total + (pts[seat] ?? 0)), ms: POINTS_MS });
      }
      if (!timeUp) return changed ? next({}) : null;
      const pts = roundPoints(flow);
      return next({ phase: 'points', pts, totals: flow.totals.map((total, seat) => total + (pts[seat] ?? 0)), ms: POINTS_MS });
    }
    case 'points': {
      const here = activeSeats(flow).filter((seat) => input.present[seat] === true);
      const done = here.length > 0 && here.every((seat) => input.acks[seat] === flow.step);
      if (!done && !timeUp) return changed ? next({}) : null;
      const room = MAX_PLAYERS - flow.seats.length;
      const joiners = input.joiners.slice(0, Math.max(0, room));
      const returning = input.returning.filter((seat) => flow.out.includes(seat));
      const seats = [...flow.seats, ...joiners];
      const added = joiners.map((_, index) => flow.seats.length + index);
      const out = flow.out.filter((seat) => !returning.includes(seat));
      const extra = [...returning, ...added];
      const owed = (seat: number): number => Math.max(0, game.set.rounds - (flow.given[seat] ?? 0) - flow.queue.filter((queued) => queued === seat).length);
      const queue = [...flow.queue, ...Array.from({ length: game.set.rounds }, (_, lap) => extra.filter((seat) => lap < owed(seat))).flat()];
      const grown: Flow = {
        ...flow,
        seats,
        out,
        queue,
        hands: [...flow.hands, ...added.map(() => [])],
        totals: [...flow.totals, ...added.map(() => 0)],
        given: [...flow.given, ...added.map(() => 0)],
      };
      if (queue.filter((seat) => !out.includes(seat)).length === 0) return next({ ...grown, phase: 'over', ms: 0 });
      const active = activeSeats(grown);
      if (active.length < MIN_PLAYERS) return next({ ...grown, phase: 'over', ms: 0 });
      const draws = planDraws(grown, active, extra.length > 0);
      return next({ ...grown, ...roundReset(), ...draws, phase: 'deal', ms: 0, table: [] });
    }
  }
  return null;
}
