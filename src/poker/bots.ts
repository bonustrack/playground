import { addCard, bestHand, MASKS, rankOf, scoreWith, suitOf, type HandCategory } from './cards';
import type { ActKind, HandState } from './rules';

export type BotLevel = 'easy' | 'normal' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];

export interface BotMove {
  k: ActKind;
  v: number;
}

export interface BotSpot {
  level: BotLevel;
  hole: readonly [number, number];
  board: readonly number[];
  street: number;
  bb: number;
  pot: number;
  toCall: number;
  canCheck: boolean;
  canRaise: boolean;
  minTo: number;
  maxTo: number;
  bet: number;
  stack: number;
  currentBet: number;
  opponents: number;
  behind: number;
  raises: number;
  limpers: number;
  aggressor: boolean;
  ranges: number[];
}

const SAMPLES = { normal: 700, hard: 1000 } as const;
const CHEN_BASE = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10];
const CATEGORIES: HandCategory[] = ['high', 'pair', 'twoPair', 'trips', 'straight', 'flush', 'fullHouse', 'quads', 'straightFlush'];
const RAISES = new Set(['bet', 'r', 'allin']);

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function chen(first: number, second: number): number {
  const a = rankOf(first);
  const b = rankOf(second);
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  let score = CHEN_BASE[high] ?? 0;
  if (a === b) return Math.max(5, score * 2);
  if (suitOf(first) === suitOf(second)) score += 2;
  const gap = high - low - 1;
  score -= gap <= 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && high < 10) score += 1;
  return Math.ceil(score);
}

export function equity(hole: readonly [number, number], board: readonly number[], ranges: readonly number[], samples: number, rand: () => number): number {
  const taken = new Set([...hole, ...board]);
  const deck = Array.from({ length: 52 }, (_, card) => card).filter((card) => !taken.has(card));
  const need = Math.max(0, 5 - board.length);
  const base = new Int32Array(MASKS);
  for (const card of board) addCard(base, card);
  const full = new Int32Array(MASKS);
  let top = 0;
  const draw = (): number => {
    const pick = top + Math.floor(rand() * (deck.length - top));
    const card = deck[pick] ?? 0;
    deck[pick] = deck[top] ?? 0;
    deck[top] = card;
    top += 1;
    return card;
  };
  let won = 0;
  for (let round = 0; round < samples; round++) {
    top = 0;
    full.set(base);
    for (let i = 0; i < need; i++) addCard(full, draw());
    const mine = scoreWith(full, hole[0], hole[1]);
    let ties = 0;
    let lost = false;
    for (const range of ranges) {
      let a = draw();
      let b = draw();
      for (let tries = 0; range > 0 && chen(a, b) < range && tries < 10; tries++) {
        top -= 2;
        a = draw();
        b = draw();
      }
      const score = scoreWith(full, a, b);
      if (score > mine) {
        lost = true;
        break;
      }
      if (score === mine) ties += 1;
    }
    if (!lost) won += 1 / (ties + 1);
  }
  return samples > 0 ? won / samples : 0;
}

function boardLevel(board: readonly number[]): number {
  if (board.length >= 5) {
    const value = bestHand(board);
    return value ? CATEGORIES.indexOf(value.category) : 0;
  }
  const counts = [...new Set(board.map(rankOf))].map((rank) => board.filter((card) => rankOf(card) === rank).length).sort((a, b) => b - a);
  if ((counts[0] ?? 0) >= 4) return 7;
  if ((counts[0] ?? 0) === 3) return 3;
  if ((counts[0] ?? 0) === 2) return (counts[1] ?? 0) === 2 ? 2 : 1;
  return 0;
}

export function madeLevel(hole: readonly [number, number], board: readonly number[]): number {
  const value = bestHand([...hole, ...board]);
  if (!value) return 0;
  const mine = CATEGORIES.indexOf(value.category);
  return mine > boardLevel(board) ? mine : 0;
}

export function drawOuts(hole: readonly [number, number], board: readonly number[]): number {
  if (board.length < 3 || board.length > 4) return 0;
  const all = [...hole, ...board];
  const made = madeLevel(hole, board);
  let outs = 0;
  if (made < 5) {
    for (const suit of new Set(hole.map(suitOf))) if (all.filter((card) => suitOf(card) === suit).length === 4) outs = 9;
  }
  if (made < 4) {
    const ranks = new Set(all.map(rankOf));
    const mine = new Set(hole.map(rankOf));
    const straightOuts = new Set<number>();
    for (let rank = 0; rank < 13; rank++) {
      if (ranks.has(rank)) continue;
      for (let high = 3; high <= 12; high++) {
        const window = high === 3 ? [12, 0, 1, 2, 3] : [high, high - 1, high - 2, high - 3, high - 4];
        if (!window.includes(rank) || !window.every((step) => step === rank || ranks.has(step))) continue;
        if (window.some((step) => mine.has(step))) straightOuts.add(rank);
      }
    }
    const straight = straightOuts.size >= 2 ? 8 : straightOuts.size === 1 ? 4 : 0;
    outs = outs > 0 && straight > 0 ? Math.min(15, outs + straight - 2) : Math.max(outs, straight);
  }
  return outs;
}

export function botSpot(
  state: HandState,
  bb: number,
  seat: number,
  hole: readonly [number, number],
  board: readonly number[],
  level: BotLevel,
): BotSpot | null {
  const options = state.options;
  const me = state.players.find((player) => player.seat === seat);
  if (!options || !me || state.toAct !== seat || state.phase !== 'betting') return null;
  const count = state.players.length;
  const first = state.street === 0 ? ((count === 2 ? 0 : 1) + 1) % count : 0;
  const turnOf = (index: number): number => (index - first + count) % count;
  const live = state.players.filter((player) => !player.folded);
  const behind = state.players.filter((player) => player !== me && !player.folded && !player.allIn && turnOf(player.index) > turnOf(me.index)).length;
  let level0 = state.street === 0 ? bb : 0;
  let raises = 0;
  let limpers = 0;
  for (const entry of state.log) {
    if (entry.street !== state.street || entry.t < 0) continue;
    if (RAISES.has(entry.kind) && entry.amount > level0) {
      raises += 1;
      level0 = entry.amount;
    } else if (state.street === 0 && entry.kind === 'c' && raises === 0) limpers += 1;
  }
  let lastRaiser: number | null = null;
  const pressure = new Map<number, number>();
  let preLevel = bb;
  for (const entry of state.log) {
    if (entry.t < 0) continue;
    const raised = RAISES.has(entry.kind) && entry.amount > (entry.street === 0 ? preLevel : 0);
    if (entry.street === 0) {
      if (raised) {
        pressure.set(entry.seat, Math.max(pressure.get(entry.seat) ?? 0, preLevel > bb ? 9 : 7));
        preLevel = entry.amount;
      } else if (entry.kind === 'c' && preLevel > bb) pressure.set(entry.seat, Math.max(pressure.get(entry.seat) ?? 0, 5));
    } else if (raised) pressure.set(entry.seat, Math.min(11, Math.max(pressure.get(entry.seat) ?? 0, 4) + 1));
    if (entry.street === state.street - 1 && raised) lastRaiser = entry.seat;
  }
  return {
    level,
    hole,
    board,
    street: state.street,
    bb,
    pot: Math.max(0, options.potAfterCall - options.toCall),
    toCall: options.toCall,
    canCheck: options.canCheck,
    canRaise: options.canRaise,
    minTo: options.minTo,
    maxTo: options.maxTo,
    bet: me.bet,
    stack: me.stack,
    currentBet: state.currentBet,
    opponents: live.length - 1,
    behind,
    raises,
    limpers,
    aggressor: lastRaiser === seat,
    ranges: live.filter((player) => player !== me).map((player) => pressure.get(player.seat) ?? 0),
  };
}

const CHECK: BotMove = { k: 'x', v: 0 };
const FOLD: BotMove = { k: 'f', v: 0 };
const CALL: BotMove = { k: 'c', v: 0 };

function passive(spot: BotSpot): BotMove {
  return spot.canCheck ? CHECK : CALL;
}

function giveUp(spot: BotSpot): BotMove {
  return spot.canCheck ? CHECK : FOLD;
}

function raiseTo(spot: BotSpot, to: number): BotMove {
  if (!spot.canRaise) return passive(spot);
  let target = Math.max(spot.minTo, Math.min(spot.maxTo, Math.round(to)));
  if (target >= spot.maxTo * 0.85 || spot.maxTo - target < spot.bb) target = spot.maxTo;
  return { k: 'r', v: target };
}

function potRaise(spot: BotSpot, fraction: number): BotMove {
  return raiseTo(spot, spot.currentBet + fraction * (spot.pot + spot.toCall));
}

function allIn(spot: BotSpot): BotMove {
  return spot.canRaise ? { k: 'r', v: spot.maxTo } : passive(spot);
}

export function legalMove(spot: BotSpot, move: BotMove): BotMove {
  if (move.k === 'r') {
    if (!spot.canRaise) return passive(spot);
    const target = Math.round(move.v);
    return { k: 'r', v: Number.isFinite(target) ? Math.max(spot.minTo, Math.min(spot.maxTo, target)) : spot.minTo };
  }
  if (move.k === 'c') return passive(spot);
  return giveUp(spot);
}

function easy(spot: BotSpot, rand: () => number): BotMove {
  if (spot.street === 0) {
    const strength = chen(spot.hole[0], spot.hole[1]);
    if (strength >= 12 && spot.raises < 2 && rand() < 0.7) return raiseTo(spot, spot.minTo);
    if (spot.canCheck) return CHECK;
    if (strength >= 10) return CALL;
    if (spot.toCall <= spot.bb * 3 && strength >= 3) return CALL;
    if (spot.toCall <= spot.stack * 0.15 && strength >= 6) return CALL;
    return FOLD;
  }
  const made = madeLevel(spot.hole, spot.board);
  if (spot.canCheck) return made >= 2 && rand() < 0.5 ? potRaise(spot, 0.33) : CHECK;
  if (made >= 4 && spot.raises < 3 && rand() < 0.4) return raiseTo(spot, spot.minTo);
  if (made >= 2) return CALL;
  if (made === 1) return spot.toCall > spot.stack * 0.5 && rand() < 0.6 ? FOLD : CALL;
  if (drawOuts(spot.hole, spot.board) >= 8 && spot.toCall <= spot.pot * 0.6) return CALL;
  if (spot.toCall <= spot.pot * 0.25 && rand() < 0.4) return CALL;
  return FOLD;
}

function normal(spot: BotSpot, rand: () => number): BotMove {
  const opponents = Math.max(1, spot.opponents);
  const win = equity(spot.hole, spot.board, new Array<number>(opponents).fill(0), SAMPLES.normal, rand);
  const need = spot.toCall / Math.max(1, spot.pot + spot.toCall);
  if (spot.street === 0) {
    const strength = chen(spot.hole[0], spot.hole[1]);
    if (spot.raises === 0) {
      if (spot.canCheck) return strength >= 10 ? raiseTo(spot, spot.currentBet + 3 * spot.bb) : CHECK;
      if (strength >= 9) return raiseTo(spot, (3 + spot.limpers) * spot.bb);
      return strength >= 5 && spot.toCall <= spot.bb ? CALL : FOLD;
    }
    if (strength >= (spot.raises >= 2 ? 14 : 12)) return raiseTo(spot, spot.currentBet * 3);
    const pricey = spot.toCall > spot.stack * 0.35;
    return strength >= (pricey ? 10 : 5) && win >= need + 0.08 ? CALL : FOLD;
  }
  const fair = 1 / (opponents + 1);
  const edge = (win - fair) / (1 - fair);
  if (spot.canCheck) {
    if (edge >= 0.45) return potRaise(spot, 0.6);
    return edge >= 0.25 && rand() < 0.5 ? potRaise(spot, 0.5) : CHECK;
  }
  if (edge >= (spot.raises >= 2 ? 0.85 : 0.65)) return potRaise(spot, 0.75);
  return win >= need + 0.04 ? CALL : FOLD;
}

function hardPreflop(spot: BotSpot, rand: () => number): BotMove {
  const strength = chen(spot.hole[0], spot.hole[1]);
  const depth = (spot.stack + spot.bet) / spot.bb;
  const pricey = spot.toCall > spot.stack * 0.35;
  if (depth <= 12) {
    if (spot.raises === 0) {
      if (spot.canCheck) return strength >= 9 ? allIn(spot) : CHECK;
      const shove = spot.behind >= 5 ? 9 : spot.behind >= 3 ? 7 : 5;
      return strength >= shove ? allIn(spot) : FOLD;
    }
    return strength >= (spot.toCall >= spot.stack * 0.5 ? 10 : 9) ? allIn(spot) : giveUp(spot);
  }
  if (spot.raises === 0) {
    if (spot.canCheck) return strength >= 9 ? raiseTo(spot, spot.currentBet + (3 + spot.limpers) * spot.bb) : CHECK;
    const open = (spot.behind >= 6 ? 10 : spot.behind === 5 ? 9 : spot.behind === 4 ? 8 : spot.behind === 3 ? 7 : spot.behind === 2 ? 6 : 5) + (spot.limpers > 0 ? 1 : 0);
    if (strength >= open) return raiseTo(spot, (2.5 + spot.limpers) * spot.bb);
    if (spot.limpers > 0 && spot.toCall <= spot.bb && strength >= 6 && spot.behind <= 2) return CALL;
    return FOLD;
  }
  const inPosition = spot.behind === 0 || spot.bet < spot.bb;
  if (spot.raises >= 2) {
    if (strength >= 14 || (strength >= 12 && rand() < 0.5)) return pricey ? allIn(spot) : raiseTo(spot, spot.currentBet * 2.3);
    return strength >= 11 && !pricey ? CALL : FOLD;
  }
  if (strength >= 12) return raiseTo(spot, spot.currentBet * (inPosition ? 3 : 3.5));
  if (strength >= 10 && !pricey && rand() < 0.4) return raiseTo(spot, spot.currentBet * 3);
  const suitedAce = suitOf(spot.hole[0]) === suitOf(spot.hole[1]) && (rankOf(spot.hole[0]) === 12 || rankOf(spot.hole[1]) === 12);
  if (suitedAce && spot.behind <= 2 && !pricey && rand() < 0.1) return raiseTo(spot, spot.currentBet * 3);
  const defend = spot.bet >= spot.bb && spot.behind === 0 ? 6 : 8;
  const need = spot.toCall / Math.max(1, spot.pot + spot.toCall);
  if (strength >= defend && !pricey && need < 0.4) return CALL;
  return pricey && strength >= 11 ? CALL : FOLD;
}

function hard(spot: BotSpot, rand: () => number): BotMove {
  if (spot.street === 0) return hardPreflop(spot, rand);
  const opponents = Math.max(1, spot.opponents);
  const ranges = spot.ranges.length > 0 ? spot.ranges : [0];
  const win = equity(spot.hole, spot.board, ranges, SAMPLES.hard, rand);
  const pressure = spot.toCall > 0 ? Math.min(0.25, 0.06 * spot.raises + 0.1 * (spot.toCall / Math.max(1, spot.pot))) : 0;
  const strength = win * (1 - pressure);
  const fair = 1 / (opponents + 1);
  const edge = (strength - fair) / (1 - fair);
  const outs = drawOuts(spot.hole, spot.board);
  const headsUp = opponents === 1;
  if (spot.canCheck) {
    if (edge >= 0.6) {
      if (headsUp && spot.street === 1 && rand() < 0.15) return CHECK;
      return potRaise(spot, rand() < 0.5 ? 0.66 : 0.75);
    }
    if (edge >= 0.35) return rand() < 0.75 ? potRaise(spot, 0.5) : CHECK;
    if (outs >= 8 && spot.street < 3 && rand() < 0.55) return potRaise(spot, 0.55);
    if (spot.aggressor && headsUp && spot.street === 1 && rand() < 0.55) return potRaise(spot, 0.4);
    if (headsUp && spot.behind === 0 && spot.street === 3 && edge < 0.05 && rand() < 0.12) return potRaise(spot, 0.6);
    return CHECK;
  }
  const need = spot.toCall / Math.max(1, spot.pot + spot.toCall);
  const commit = spot.toCall >= spot.stack * 0.45;
  if (edge >= 0.72 && spot.raises < 4) return potRaise(spot, 0.8);
  if (strength >= need + (commit ? 0.12 : 0.05)) {
    if (edge >= 0.5 && headsUp && spot.raises < 3 && rand() < 0.3) return potRaise(spot, 0.7);
    return CALL;
  }
  if (outs >= 8 && spot.street < 3 && !commit) {
    if (headsUp && spot.raises < 2 && spot.stack > spot.pot * 2 && rand() < 0.18) return potRaise(spot, 0.65);
    if (outs * (spot.street === 1 ? 0.04 : 0.02) + 0.06 >= need) return CALL;
  }
  if (outs >= 4 && spot.street === 1 && need < 0.2 && !commit) return CALL;
  return FOLD;
}

export function decide(spot: BotSpot, rand: () => number): BotMove {
  const move = spot.level === 'easy' ? easy(spot, rand) : spot.level === 'normal' ? normal(spot, rand) : hard(spot, rand);
  return legalMove(spot, move);
}
