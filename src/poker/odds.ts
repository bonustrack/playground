import { addCard, MASKS, scoreWith } from './cards';

export interface OddsInput {
  hands: readonly (readonly [number, number])[];
  unknown: number;
  board: readonly number[];
}

export interface Odds {
  win: number[];
  tie: number[];
  exact: boolean;
}

export interface OddsJob {
  run: (deadline: number) => boolean;
  result: () => Odds;
}

export const SAMPLES = 20_000;
const EXACT_LIMIT = 5_000_000;
const CHUNK = 4096;

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let value = 1;
  for (let i = 0; i < k; i++) value = (value * (n - i)) / (i + 1);
  return Math.round(value);
}

export function exactWork(input: OddsInput): number {
  const left = 52 - 2 * input.hands.length - input.board.length;
  const need = 5 - input.board.length;
  if (input.unknown > 1) return Number.POSITIVE_INFINITY;
  return choose(left, need) * (input.hands.length + (input.unknown === 1 ? choose(left - need, 2) : 0));
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function oddsJob(input: OddsInput, seed: number): OddsJob {
  const known = input.hands.length;
  const taken = new Set([...input.hands.flat(), ...input.board]);
  const deck = Array.from({ length: 52 }, (_, card) => card).filter((card) => !taken.has(card));
  const need = 5 - input.board.length;
  const exact = exactWork(input) <= EXACT_LIMIT;
  const wins = new Float64Array(known);
  const ties = new Float64Array(known);
  const scores = new Float64Array(known);
  const levels = new Int32Array((need + 1) * MASKS);
  const level = (depth: number): Int32Array => levels.subarray(depth * MASKS, (depth + 1) * MASKS);
  for (const card of input.board) addCard(levels, card);
  const base = level(need);
  let total = 0;

  const scoreKnown = (): void => {
    for (let i = 0; i < known; i++) {
      const hand = input.hands[i];
      scores[i] = scoreWith(base, hand?.[0] ?? 0, hand?.[1] ?? 0);
    }
  };
  const fill = (from: number, card: (depth: number) => number): void => {
    for (let depth = from; depth < need; depth++) {
      const next = level(depth + 1);
      next.set(level(depth));
      addCard(next, card(depth));
    }
  };
  const tally = (rival: number): void => {
    let best = rival;
    for (let i = 0; i < known; i++) if ((scores[i] ?? 0) > best) best = scores[i] ?? 0;
    let holders = rival === best ? 1 : 0;
    for (let i = 0; i < known; i++) if (scores[i] === best) holders += 1;
    for (let i = 0; i < known; i++) {
      if (scores[i] !== best) continue;
      if (holders === 1) wins[i] = (wins[i] ?? 0) + 1;
      else ties[i] = (ties[i] ?? 0) + 1;
    }
    total += 1;
  };

  function* enumerate(): Generator<void, void, void> {
    const picks = Array.from({ length: need }, (_, index) => index);
    const rest: number[] = [];
    const pick = (depth: number): number => deck[picks[depth] ?? 0] ?? 0;
    let work = 0;
    fill(0, pick);
    for (;;) {
      scoreKnown();
      if (input.unknown === 1) {
        rest.length = 0;
        for (let index = 0, next = 0; index < deck.length; index++) {
          if (picks[next] === index) next += 1;
          else rest.push(deck[index] ?? 0);
        }
        for (let a = 0; a < rest.length; a++) {
          for (let b = a + 1; b < rest.length; b++) tally(scoreWith(base, rest[a] ?? 0, rest[b] ?? 0));
        }
        work += rest.length * rest.length * 0.5;
      } else tally(-1);
      work += known;
      if (work >= CHUNK) {
        work = 0;
        yield;
      }
      let j = need - 1;
      while (j >= 0 && picks[j] === deck.length - need + j) j -= 1;
      if (j < 0) return;
      picks[j] = (picks[j] ?? 0) + 1;
      for (let k = j + 1; k < need; k++) picks[k] = (picks[k - 1] ?? 0) + 1;
      fill(j, pick);
    }
  }

  function* sample(): Generator<void, void, void> {
    const next = random(seed);
    const draw = need + 2 * input.unknown;
    for (let round = 1; round <= SAMPLES; round++) {
      for (let j = 0; j < draw; j++) {
        const swap = j + Math.floor(next() * (deck.length - j));
        const card = deck[swap] ?? 0;
        deck[swap] = deck[j] ?? 0;
        deck[j] = card;
      }
      fill(0, (depth) => deck[depth] ?? 0);
      scoreKnown();
      let rival = -1;
      for (let player = 0; player < input.unknown; player++) rival = Math.max(rival, scoreWith(base, deck[need + 2 * player] ?? 0, deck[need + 2 * player + 1] ?? 0));
      tally(rival);
      if (round % 256 === 0) yield;
    }
  }

  const steps = exact ? enumerate() : sample();
  let finished = known === 0;
  return {
    run(deadline) {
      while (!finished && performance.now() < deadline) finished = steps.next().done === true;
      return finished;
    },
    result() {
      const count = Math.max(1, total);
      return { win: Array.from(wins, (value) => value / count), tie: Array.from(ties, (value) => value / count), exact };
    },
  };
}

export function solveOdds(input: OddsInput, seed = 1): Odds {
  const job = oddsJob(input, seed);
  while (!job.run(Number.POSITIVE_INFINITY));
  return job.result();
}
