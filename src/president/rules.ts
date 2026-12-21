import { translate } from '../language';
export const DECK = 52;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const TOP = 12;

export type BotLevel = 'easy' | 'normal' | 'hard';
export type Naming = 'family' | 'classic';
export type Goal = 'rounds' | 'score';
export type Role = 'president' | 'vice' | 'neutral' | 'viceLast' | 'last';

export interface Settings {
  ouRien: boolean;
  revolution: boolean;
  noTwoFinish: boolean;
  names: Naming;
  goal: Goal;
  rounds: number;
  score: number;
  bot: BotLevel;
  timer: number;
}

export const DEFAULT_SETTINGS: Settings = {
  ouRien: true,
  revolution: false,
  noTwoFinish: false,
  names: 'family',
  goal: 'rounds',
  rounds: 5,
  score: 15,
  bot: 'normal',
  timer: 30,
};

export const ROUND_CHOICES = [1, 3, 5, 7, 10] as const;
export const SCORE_CHOICES = [10, 15, 21, 30] as const;
export const TIMER_CHOICES = [20, 30, 45, 60] as const;

const LABELS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const NAMES = ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace', 'two'];
const PLURALS = ['threes', 'fours', 'fives', 'sixes', 'sevens', 'eights', 'nines', 'tens', 'jacks', 'queens', 'kings', 'aces', 'twos'];

export const valueOf = (card: number): number => ((card % 13) + 12) % 13;
export const strength = (value: number, rev: boolean): number => (rev ? TOP - value : value);
export const valueLabel = (value: number): string => LABELS[value] ?? '?';
export const valueName = (value: number): string => translate(NAMES[value] ?? '');
export const valuePlural = (value: number): string => translate(PLURALS[value] ?? '');

export function comboName(value: number, count: number): string {
  if (count === 1) return translate(/^[aeiou]/.test(NAMES[value] ?? '') ? 'an {0}' : 'a {0}', valueName(value));
  if (count === 2) return translate('two {0}', valuePlural(value));
  if (count === 3) return translate('three {0}', valuePlural(value));
  return translate('four {0}', valuePlural(value));
}

export function sortHand(cards: readonly number[]): number[] {
  return [...cards].sort((a, b) => valueOf(a) - valueOf(b) || a - b);
}

export interface TrickPlay {
  s: number;
  c: number[];
}

export interface Trick {
  lead: number;
  top: { s: number; v: number; n: number } | null;
  lock: number | null;
  streak: number;
  passes: number;
  plays: TrickPlay[];
}

export interface RoundState {
  left: number[];
  turn: number;
  trick: Trick;
  out: number[];
  bottom: number[];
  rev: boolean;
  done: boolean;
  closed: { s: number; why: 'two' | 'four' | 'pass' | 'out' } | null;
  tricks: number;
}

export type Move = { kind: 'play'; seat: number; cards: number[] } | { kind: 'pass'; seat: number };

export function dealCounts(players: number): number[] {
  return Array.from({ length: players }, (_, index) => Math.floor(DECK / players) + (index < DECK % players ? 1 : 0));
}

export function dealOwner(position: number, players: number, dealer: number): number {
  return (dealer + 1 + position) % players;
}

export function startRound(left: readonly number[], starter: number): RoundState {
  return {
    left: [...left],
    turn: starter,
    trick: { lead: starter, top: null, lock: null, streak: 0, passes: 0, plays: [] },
    out: [],
    bottom: [],
    rev: false,
    done: false,
    closed: null,
    tricks: 0,
  };
}

export const isActive = (round: RoundState, seat: number): boolean => (round.left[seat] ?? 0) > 0;

export function activeSeats(round: RoundState): number[] {
  return round.left.flatMap((count, seat) => (count > 0 ? [seat] : []));
}

export function nextActive(round: RoundState, from: number): number {
  const players = round.left.length;
  for (let step = 1; step <= players; step++) {
    const seat = (from + step) % players;
    if (isActive(round, seat)) return seat;
  }
  return from;
}

export function sameValue(cards: readonly number[]): number | null {
  const first = cards[0];
  if (first === undefined) return null;
  const value = valueOf(first);
  return cards.every((card) => valueOf(card) === value) ? value : null;
}

export function illegalReason(round: RoundState, seat: number, cards: readonly number[]): string | null {
  if (round.done) return translate('The round is over');
  if (round.turn !== seat) return translate('Not your turn');
  if (cards.length < 1 || cards.length > 4) return translate('Play one to four cards');
  if (new Set(cards).size !== cards.length) return translate('Each card once');
  if (cards.length > (round.left[seat] ?? 0)) return translate('Not enough cards');
  const value = sameValue(cards);
  if (value === null) return translate('Cards must have the same rank');
  const top = round.trick.top;
  if (!top) return null;
  if (cards.length !== top.n) return translate('Play {0}', top.n === 1 ? translate('one card') : translate('{0} cards', top.n));
  if (round.trick.lock !== null && value !== round.trick.lock) return translate('{0} or nothing', valueLabel(round.trick.lock));
  if (strength(value, round.rev) < strength(top.v, round.rev)) return translate('Play equal or higher');
  return null;
}

function finishTrick(round: RoundState, winner: number, why: 'two' | 'four' | 'pass' | 'out'): RoundState {
  const lead = isActive(round, winner) ? winner : nextActive(round, winner);
  return {
    ...round,
    turn: lead,
    trick: { lead, top: null, lock: null, streak: 0, passes: 0, plays: [] },
    closed: { s: winner, why },
    tricks: round.tricks + 1,
  };
}

function settle(round: RoundState): RoundState {
  if (activeSeats(round).length > 1) return round;
  return { ...round, done: true, turn: -1 };
}

export function applyMove(round: RoundState, move: Move, settings: Pick<Settings, 'ouRien' | 'revolution' | 'noTwoFinish'>): RoundState {
  if (move.kind === 'pass') return applyPass(round, move.seat);
  const cards = [...move.cards];
  const value = sameValue(cards) ?? 0;
  const top = round.trick.top;
  const same = top !== null && top.v === value;
  const left = round.left.map((count, seat) => (seat === move.seat ? count - cards.length : count));
  const finished = (left[move.seat] ?? 0) === 0;
  const onTwo = finished && settings.noTwoFinish && strength(value, round.rev) === TOP;
  const rev = settings.revolution && cards.length === 4 ? !round.rev : round.rev;
  const streak = same ? round.trick.streak + cards.length : cards.length;
  let next: RoundState = {
    ...round,
    left,
    rev,
    out: finished && !onTwo ? [...round.out, move.seat] : round.out,
    bottom: onTwo ? [...round.bottom, move.seat] : round.bottom,
    closed: null,
    trick: {
      ...round.trick,
      top: { s: move.seat, v: value, n: cards.length },
      lock: settings.ouRien && same ? value : round.trick.lock,
      streak,
      passes: 0,
      plays: [...round.trick.plays, { s: move.seat, c: cards }],
    },
  };
  if (activeSeats(next).length <= 1) return settle(next);
  if (strength(value, round.rev) === TOP) return finishTrick(next, move.seat, 'two');
  if (streak >= 4) return finishTrick(next, move.seat, 'four');
  next = { ...next, turn: nextActive(next, move.seat) };
  return next;
}

function applyPass(round: RoundState, seat: number): RoundState {
  const top = round.trick.top;
  const plays = [...round.trick.plays, { s: seat, c: [] }];
  if (!top) {
    const lead = nextActive(round, seat);
    return { ...round, turn: lead, closed: null, trick: { ...round.trick, lead, plays } };
  }
  const passes = round.trick.passes + 1;
  const contenders = activeSeats(round).filter((candidate) => candidate !== top.s).length;
  const next: RoundState = { ...round, closed: null, trick: { ...round.trick, passes, plays } };
  if (passes >= contenders) return finishTrick(next, top.s, isActive(round, top.s) ? 'pass' : 'out');
  return { ...next, turn: nextActive(round, seat) };
}

export function endRound(round: RoundState): RoundState {
  return { ...round, done: true, turn: -1 };
}

export function ranking(round: RoundState): number[] {
  const remaining = activeSeats(round)
    .map((seat) => ({ seat, left: round.left[seat] ?? 0 }))
    .sort((a, b) => a.left - b.left || a.seat - b.seat)
    .map((entry) => entry.seat);
  return [...round.out, ...remaining, ...[...round.bottom].reverse()];
}

export function roleAt(position: number, players: number): Role {
  if (position === 0) return 'president';
  if (position === players - 1) return 'last';
  if (players >= 4 && position === 1) return 'vice';
  if (players >= 4 && position === players - 2) return 'viceLast';
  return 'neutral';
}

const ROLE_LABELS: Record<Naming, Record<Role, string>> = {
  family: { president: 'Président', vice: 'Vice-président', neutral: 'Neutre', viceLast: 'Vice-pauvre', last: 'Pauvre' },
  classic: { president: 'Président', vice: 'Vice-président', neutral: 'Neutre', viceLast: 'Vice-trou du cul', last: 'Trou du cul' },
};

export function roleName(role: Role, names: Naming): string {
  return ROLE_LABELS[names][role];
}

export function pointsFor(position: number, players: number): number {
  return Math.max(0, players - 1 - position);
}

export interface Gift {
  from: number;
  to: number;
  n: number;
  best: boolean;
}

export function giftPlan(order: readonly number[]): Gift[] {
  const players = order.length;
  const president = order[0];
  const last = order[players - 1];
  if (players < 3 || president === undefined || last === undefined) return [];
  const gifts: Gift[] = [
    { from: last, to: president, n: 2, best: true },
    { from: president, to: last, n: 2, best: false },
  ];
  const vice = order[1];
  const viceLast = order[players - 2];
  if (players >= 4 && vice !== undefined && viceLast !== undefined) {
    gifts.push({ from: viceLast, to: vice, n: 1, best: true }, { from: vice, to: viceLast, n: 1, best: false });
  }
  return gifts;
}

export function bestCards(hand: readonly number[], count: number): number[] {
  return [...hand].sort((a, b) => valueOf(b) - valueOf(a) || a - b).slice(0, count);
}

export function lowestCards(hand: readonly number[], count: number): number[] {
  const groups = new Map<number, number>();
  for (const card of hand) groups.set(valueOf(card), (groups.get(valueOf(card)) ?? 0) + 1);
  return [...hand]
    .sort((a, b) => (groups.get(valueOf(a)) ?? 0) - (groups.get(valueOf(b)) ?? 0) || valueOf(a) - valueOf(b) || a - b)
    .slice(0, count);
}

export function gameOver(totals: readonly number[], rounds: number, settings: Pick<Settings, 'goal' | 'rounds' | 'score'>): boolean {
  if (settings.goal === 'rounds') return rounds >= settings.rounds;
  return totals.some((total) => total >= settings.score);
}

export function legalOptions(round: RoundState, seat: number, hand: readonly number[]): number[][] {
  const groups = new Map<number, number[]>();
  for (const card of sortHand(hand)) groups.set(valueOf(card), [...(groups.get(valueOf(card)) ?? []), card]);
  const options: number[][] = [];
  for (const cards of groups.values()) {
    for (let count = 1; count <= cards.length; count++) {
      const pick = cards.slice(0, count);
      if (illegalReason(round, seat, pick) === null) options.push(pick);
    }
  }
  return options;
}
