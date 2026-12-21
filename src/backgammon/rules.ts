import { translate } from '../language';
export type Side = 'a' | 'b';
export type Variant = 'short' | 'long';
export type Relax = 'head' | 'block';
export type Step = readonly [from: number, to: number];
export type Points = readonly number[];

export interface Board {
  a: Points;
  b: Points;
}

export interface Cube {
  value: number;
  owner: Side | null;
}

export interface MatchInfo {
  length: number;
  score: readonly [number, number];
  crawford: boolean;
}

export interface Play {
  steps: Step[];
  board: Board;
}

export interface TurnRules {
  variant: Variant;
  head: number;
  limit: number;
  block: boolean;
}

export interface Plays {
  max: number;
  plays: Play[];
  keys: ReadonlySet<string>;
  rules: TurnRules;
}

export const CHECKERS = 15;
export const BAR = 25;
export const OFF = 0;
export const HEAD = 24;
export const MAX_CUBE = 64;
export const VARIANTS: readonly Variant[] = ['short', 'long'];

export const other = (side: Side): Side => (side === 'a' ? 'b' : 'a');
export const sideName = (side: Side): string => (side === 'a' ? translate('Ivory') : translate('Ebony'));
export const variantName = (variant: Variant): string => (variant === 'long' ? translate('Long') : translate('Short'));
export const dieOf = (step: Step): number => step[0] - step[1];
export const opposite = (point: number): number => 25 - point;
export const across = (point: number, variant: Variant): number =>
  variant === 'long' ? (point > 12 ? point - 12 : point + 12) : opposite(point);

const START: Points = [0, 0, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0];
const LONG_START: Points = Array.from({ length: 26 }, (_, point) => (point === HEAD ? CHECKERS : 0));

export function startBoard(variant: Variant = 'short'): Board {
  const start = variant === 'long' ? LONG_START : START;
  return { a: [...start], b: [...start] };
}

export const offCount = (points: Points): number => CHECKERS - points.slice(1).reduce((sum, count) => sum + count, 0);

export function pipCount(board: Board, side: Side): number {
  const points = board[side];
  let total = 0;
  for (let point = 1; point <= BAR; point++) total += point * (points[point] ?? 0);
  return total;
}

export function allHome(points: Points): boolean {
  for (let point = 7; point <= BAR; point++) if ((points[point] ?? 0) > 0) return false;
  return true;
}

export function destination(board: Board, side: Side, from: number, die: number, variant: Variant = 'short'): number | null {
  const mine = board[side];
  const theirs = board[other(side)];
  if ((mine[from] ?? 0) <= 0) return null;
  if ((mine[BAR] ?? 0) > 0 && from !== BAR) return null;
  const to = from - die;
  if (to >= 1) return (theirs[across(to, variant)] ?? 0) >= (variant === 'long' ? 1 : 2) ? null : to;
  if (!allHome(mine)) return null;
  if (to === 0) return to;
  for (let point = from + 1; point <= 6; point++) if ((mine[point] ?? 0) > 0) return null;
  return to;
}

export function applyStep(board: Board, side: Side, step: Step, variant: Variant = 'short'): { board: Board; hit: boolean } {
  const mine = [...board[side]];
  const theirs = [...board[other(side)]];
  const [from, to] = step;
  mine[from] = (mine[from] ?? 0) - 1;
  let hit = false;
  if (to >= 1) {
    mine[to] = (mine[to] ?? 0) + 1;
    const target = opposite(to);
    if (variant === 'short' && (theirs[target] ?? 0) === 1) {
      theirs[target] = 0;
      theirs[BAR] = (theirs[BAR] ?? 0) + 1;
      hit = true;
    }
  } else {
    mine[OFF] = (mine[OFF] ?? 0) + 1;
  }
  return { board: side === 'a' ? { a: mine, b: theirs } : { a: theirs, b: mine }, hit };
}

export const boardKey = (board: Board): string => `${board.a.join(',')}|${board.b.join(',')}`;

export function blockAllowed(board: Board, side: Side): boolean {
  const mine = board[side];
  const theirs = board[other(side)];
  const passed: number[] = [];
  let total = theirs[OFF] ?? 0;
  let run = 0;
  for (let point = 1; point <= 24; point++) {
    passed[point] = total;
    total += theirs[point] ?? 0;
    run = (mine[across(point, 'long')] ?? 0) > 0 ? run + 1 : 0;
    if (run >= 6 && (passed[point - 5] ?? 0) === 0) return false;
  }
  return true;
}

function turnRules(
  board: Board,
  side: Side,
  dice: readonly [number, number],
  variant: Variant = 'short',
  relax: Relax | null = null,
): TurnRules {
  const head = board[side][HEAD] ?? 0;
  if (variant === 'short') return { variant, head, limit: Infinity, block: false };
  const twice = head === CHECKERS && dice[0] === dice[1] && [3, 4, 6].includes(dice[0]);
  return { variant, head, limit: relax === 'head' ? Infinity : twice ? 2 : 1, block: relax !== 'block' };
}

function reach(rules: TurnRules, board: Board, side: Side, from: number, die: number): number | null {
  if (from === HEAD && rules.head - (board[side][HEAD] ?? 0) >= rules.limit) return null;
  return destination(board, side, from, die, rules.variant);
}

export function sources(board: Board, side: Side): number[] {
  const mine = board[side];
  if ((mine[BAR] ?? 0) > 0) return [BAR];
  const list: number[] = [];
  for (let point = 24; point >= 1; point--) if ((mine[point] ?? 0) > 0) list.push(point);
  return list;
}

export const diceList = (dice: readonly [number, number]): number[] =>
  dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [...dice];

const without = (list: readonly number[], index: number): number[] => [...list.slice(0, index), ...list.slice(index + 1)];

export function legalPlays(
  board: Board,
  side: Side,
  dice: readonly [number, number],
  variant: Variant = 'short',
  relax: Relax | null = null,
): Plays {
  const rules = turnRules(board, side, dice, variant, relax);
  const finals = new Map<string, Play>();
  const seen = new Set<string>();
  let max = 0;
  const walk = (current: Board, rest: readonly number[], steps: Step[]): void => {
    if (steps.length >= max && (!rules.block || blockAllowed(current, side))) {
      if (steps.length > max) {
        max = steps.length;
        finals.clear();
      }
      const key = boardKey(current);
      if (!finals.has(key)) finals.set(key, { steps, board: current });
    }
    const tried = new Set<number>();
    for (let index = 0; index < rest.length; index++) {
      const die = rest[index] ?? 0;
      if (tried.has(die)) continue;
      tried.add(die);
      const remaining = without(rest, index);
      for (const from of sources(current, side)) {
        if (reach(rules, current, side, from, die) === null) continue;
        const step: Step = [from, from - die];
        const next = applyStep(current, side, step, variant).board;
        const key = `${boardKey(next)}#${[...remaining].sort((x, y) => x - y).join('')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        walk(next, remaining, [...steps, step]);
      }
    }
  };
  walk(board, diceList(dice), []);
  let plays = [...finals.values()];
  if (max === 1 && dice[0] !== dice[1]) {
    const high = Math.max(dice[0], dice[1]);
    const withHigh = plays.filter((play) => play.steps[0] !== undefined && dieOf(play.steps[0]) === high);
    if (withHigh.length > 0) plays = withHigh;
  }
  if (plays.length === 0) plays = [{ steps: [], board }];
  return { max, plays, keys: new Set(plays.map((play) => boardKey(play.board))), rules };
}

export function remainingDice(dice: readonly [number, number], steps: readonly Step[]): number[] {
  let rest = diceList(dice);
  for (const step of steps) {
    const index = rest.indexOf(dieOf(step));
    if (index >= 0) rest = without(rest, index);
  }
  return rest;
}

export function applySteps(board: Board, side: Side, steps: readonly Step[], variant: Variant = 'short'): Board {
  let current = board;
  for (const step of steps) current = applyStep(current, side, step, variant).board;
  return current;
}

export interface TurnState {
  board: Board;
  side: Side;
  dice: readonly [number, number];
  legal: Plays;
  steps: readonly Step[];
}

function reaches(board: Board, side: Side, rest: readonly number[], left: number, legal: Plays, memo: Map<string, boolean>): boolean {
  if (left === 0) return legal.keys.has(boardKey(board));
  const memoKey = `${boardKey(board)}#${[...rest].sort((x, y) => x - y).join('')}`;
  const known = memo.get(memoKey);
  if (known !== undefined) return known;
  let found = false;
  const tried = new Set<number>();
  for (let index = 0; index < rest.length && !found; index++) {
    const die = rest[index] ?? 0;
    if (tried.has(die)) continue;
    tried.add(die);
    for (const from of sources(board, side)) {
      if (reach(legal.rules, board, side, from, die) === null) continue;
      if (
        reaches(applyStep(board, side, [from, from - die], legal.rules.variant).board, side, without(rest, index), left - 1, legal, memo)
      ) {
        found = true;
        break;
      }
    }
  }
  memo.set(memoKey, found);
  return found;
}

export function nextSteps(turn: TurnState): Step[] {
  const left = turn.legal.max - turn.steps.length;
  if (left <= 0) return [];
  const { rules } = turn.legal;
  const board = applySteps(turn.board, turn.side, turn.steps, rules.variant);
  const rest = remainingDice(turn.dice, turn.steps);
  const memo = new Map<string, boolean>();
  const steps: Step[] = [];
  const seen = new Set<string>();
  rest.forEach((die, index) => {
    for (const from of sources(board, turn.side)) {
      if (reach(rules, board, turn.side, from, die) === null) continue;
      const key = `${from}/${from - die}`;
      if (seen.has(key)) continue;
      const next = applyStep(board, turn.side, [from, from - die], rules.variant).board;
      if (reaches(next, turn.side, without(rest, index), left - 1, turn.legal, memo)) {
        seen.add(key);
        steps.push([from, from - die]);
      }
    }
  });
  return steps;
}

export interface Target {
  to: number;
  path: Step[];
}

export function targetsFrom(turn: TurnState, from: number): Target[] {
  const found = new Map<number, Target>();
  const cost = (path: readonly Step[]): number => path.length * 100 + (path.at(-1)?.[1] ?? 1) * -1;
  const walk = (steps: readonly Step[], at: number, path: Step[]): void => {
    const options = nextSteps({ ...turn, steps }).filter((step) => step[0] === at);
    options.sort((left, right) => dieOf(right) - dieOf(left));
    for (const step of options) {
      const to = Math.max(0, step[1]);
      const nextPath = [...path, step];
      const known = found.get(to);
      if (!known || cost(known.path) > cost(nextPath)) found.set(to, { to, path: nextPath });
      if (to > 0) walk([...steps, step], to, nextPath);
    }
  };
  walk(turn.steps, from, []);
  return [...found.values()];
}

export function reachableFinals(turn: TurnState): Set<string> {
  const { rules } = turn.legal;
  const found = new Set<string>();
  const seen = new Set<string>();
  const walk = (board: Board, rest: readonly number[], left: number): void => {
    if (left === 0) {
      const key = boardKey(board);
      if (turn.legal.keys.has(key)) found.add(key);
      return;
    }
    const memoKey = `${boardKey(board)}#${[...rest].sort((x, y) => x - y).join('')}`;
    if (seen.has(memoKey)) return;
    seen.add(memoKey);
    const tried = new Set<number>();
    rest.forEach((die, index) => {
      if (tried.has(die)) return;
      tried.add(die);
      for (const from of sources(board, turn.side)) {
        if (reach(rules, board, turn.side, from, die) === null) continue;
        walk(applyStep(board, turn.side, [from, from - die], rules.variant).board, without(rest, index), left - 1);
      }
    });
  };
  walk(
    applySteps(turn.board, turn.side, turn.steps, rules.variant),
    remainingDice(turn.dice, turn.steps),
    turn.legal.max - turn.steps.length,
  );
  return found;
}

export function forcedRest(turn: TurnState): Step[] | null {
  const left = turn.legal.max - turn.steps.length;
  if (left <= 0) return null;
  if (reachableFinals(turn).size !== 1) return null;
  const path: Step[] = [];
  let steps = [...turn.steps];
  for (let index = 0; index < left; index++) {
    const next = nextSteps({ ...turn, steps });
    const step = next[0];
    if (!step) return null;
    path.push(step);
    steps = [...steps, step];
  }
  return path;
}

export function isLegalTurn(
  board: Board,
  side: Side,
  dice: readonly [number, number],
  steps: readonly Step[],
  variant: Variant = 'short',
  legal = legalPlays(board, side, dice, variant),
): boolean {
  if (steps.length !== legal.max) return false;
  let current = board;
  let rest = diceList(dice);
  for (const step of steps) {
    const [from, to] = step;
    const die = from - to;
    const index = rest.indexOf(die);
    if (index < 0 || reach(legal.rules, current, side, from, die) === null) return false;
    rest = without(rest, index);
    current = applyStep(current, side, step, legal.rules.variant).board;
  }
  return legal.keys.has(boardKey(current));
}

export function refusal(turn: TurnState, from: number, to: number | null): Relax | null {
  if (turn.legal.rules.variant !== 'long') return null;
  const allows = (state: TurnState): boolean =>
    to === null
      ? nextSteps(state).some((step) => step[0] === from)
      : targetsFrom(state, from).some((target) => target.to === Math.max(0, to));
  if (allows(turn)) return null;
  for (const relax of from === HEAD ? (['head', 'block'] as const) : (['block'] as const))
    if (allows({ ...turn, legal: legalPlays(turn.board, turn.side, turn.dice, 'long', relax) })) return relax;
  return null;
}

export function winLevel(board: Board, winner: Side, variant: Variant = 'short'): 1 | 2 | 3 {
  const loser = board[other(winner)];
  if ((loser[OFF] ?? 0) > 0) return 1;
  if (variant === 'long') return 2;
  for (let point = 19; point <= BAR; point++) if ((loser[point] ?? 0) > 0) return 3;
  return 2;
}

export function levelName(level: number, variant: Variant = 'short'): string {
  return level === 3 ? 'backgammon' : level === 2 ? (variant === 'long' ? 'mars' : 'gammon') : translate('single game');
}

export function canDouble(cube: Cube, side: Side, match: MatchInfo, variant: Variant = 'short'): boolean {
  if (variant === 'long' || match.crawford || cube.value >= MAX_CUBE) return false;
  if (cube.owner !== null && cube.owner !== side) return false;
  if (match.length > 0 && match.length - match.score[side === 'a' ? 0 : 1] <= cube.value) return false;
  return true;
}

export function stepText(step: Step): string {
  const [from, to] = step;
  return `${from === BAR ? 'bar' : from}/${to <= 0 ? 'off' : to}`;
}

export function playText(steps: readonly Step[], hits: readonly boolean[] = []): string {
  if (steps.length === 0) return translate('No move');
  return steps.map((step, index) => `${stepText(step)}${hits[index] ? '*' : ''}`).join(' ');
}

export const encodePlay = (steps: readonly Step[]): string => steps.map(([from, to]) => `${from}/${to}`).join(' ');

export function decodePlay(text: string): Step[] | null {
  if (text === '') return [];
  const steps: Step[] = [];
  for (const part of text.split(' ')) {
    const match = /^(\d{1,2})\/(-?\d{1,2})$/.exec(part);
    if (!match) return null;
    const from = Number(match[1]);
    const to = Number(match[2]);
    const die = from - to;
    if (from < 1 || from > BAR || die < 1 || die > 6 || to < -5) return null;
    steps.push([from, to]);
  }
  return steps.length <= 4 ? steps : null;
}
