export type Side = 'a' | 'b';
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

export interface Plays {
  max: number;
  plays: Play[];
  keys: ReadonlySet<string>;
}

export const CHECKERS = 15;
export const BAR = 25;
export const OFF = 0;
export const MAX_CUBE = 64;

export const other = (side: Side): Side => (side === 'a' ? 'b' : 'a');
export const sideName = (side: Side): string => (side === 'a' ? 'Ivory' : 'Ebony');
export const dieOf = (step: Step): number => step[0] - step[1];
export const opposite = (point: number): number => 25 - point;

const START: Points = [0, 0, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0];

export function startBoard(): Board {
  return { a: [...START], b: [...START] };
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

export function destination(board: Board, side: Side, from: number, die: number): number | null {
  const mine = board[side];
  const theirs = board[other(side)];
  if ((mine[from] ?? 0) <= 0) return null;
  if ((mine[BAR] ?? 0) > 0 && from !== BAR) return null;
  const to = from - die;
  if (to >= 1) return (theirs[opposite(to)] ?? 0) >= 2 ? null : to;
  if (!allHome(mine)) return null;
  if (to === 0) return to;
  for (let point = from + 1; point <= 6; point++) if ((mine[point] ?? 0) > 0) return null;
  return to;
}

export function applyStep(board: Board, side: Side, step: Step): { board: Board; hit: boolean } {
  const mine = [...board[side]];
  const theirs = [...board[other(side)]];
  const [from, to] = step;
  mine[from] = (mine[from] ?? 0) - 1;
  let hit = false;
  if (to >= 1) {
    mine[to] = (mine[to] ?? 0) + 1;
    const target = opposite(to);
    if ((theirs[target] ?? 0) === 1) {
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

export function legalPlays(board: Board, side: Side, dice: readonly [number, number]): Plays {
  const finals = new Map<string, Play>();
  const seen = new Set<string>();
  let max = 0;
  const walk = (current: Board, rest: readonly number[], steps: Step[]): void => {
    let moved = false;
    const tried = new Set<number>();
    for (let index = 0; index < rest.length; index++) {
      const die = rest[index] ?? 0;
      if (tried.has(die)) continue;
      tried.add(die);
      const remaining = without(rest, index);
      for (const from of sources(current, side)) {
        const to = destination(current, side, from, die);
        if (to === null) continue;
        moved = true;
        const step: Step = [from, from - die];
        const next = applyStep(current, side, step).board;
        const key = `${boardKey(next)}#${[...remaining].sort((x, y) => x - y).join('')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        walk(next, remaining, [...steps, step]);
      }
    }
    if (moved) return;
    max = Math.max(max, steps.length);
    const key = boardKey(current);
    const known = finals.get(key);
    if (!known || known.steps.length < steps.length) finals.set(key, { steps, board: current });
  };
  walk(board, diceList(dice), []);
  let plays = [...finals.values()].filter((play) => play.steps.length === max);
  if (max === 1 && dice[0] !== dice[1]) {
    const high = Math.max(dice[0], dice[1]);
    const withHigh = plays.filter((play) => play.steps[0] !== undefined && dieOf(play.steps[0]) === high);
    if (withHigh.length > 0) plays = withHigh;
  }
  if (plays.length === 0) plays = [{ steps: [], board }];
  return { max, plays, keys: new Set(plays.map((play) => boardKey(play.board))) };
}

export function remainingDice(dice: readonly [number, number], steps: readonly Step[]): number[] {
  let rest = diceList(dice);
  for (const step of steps) {
    const index = rest.indexOf(dieOf(step));
    if (index >= 0) rest = without(rest, index);
  }
  return rest;
}

export function applySteps(board: Board, side: Side, steps: readonly Step[]): Board {
  let current = board;
  for (const step of steps) current = applyStep(current, side, step).board;
  return current;
}

export interface TurnState {
  board: Board;
  side: Side;
  dice: readonly [number, number];
  legal: Plays;
  steps: readonly Step[];
}

function reaches(
  board: Board,
  side: Side,
  rest: readonly number[],
  left: number,
  keys: ReadonlySet<string>,
  memo: Map<string, boolean>,
): boolean {
  if (left === 0) return keys.has(boardKey(board));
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
      const to = destination(board, side, from, die);
      if (to === null) continue;
      if (reaches(applyStep(board, side, [from, from - die]).board, side, without(rest, index), left - 1, keys, memo)) {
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
  const board = applySteps(turn.board, turn.side, turn.steps);
  const rest = remainingDice(turn.dice, turn.steps);
  const memo = new Map<string, boolean>();
  const steps: Step[] = [];
  const seen = new Set<string>();
  rest.forEach((die, index) => {
    for (const from of sources(board, turn.side)) {
      const to = destination(board, turn.side, from, die);
      if (to === null) continue;
      const key = `${from}/${from - die}`;
      if (seen.has(key)) continue;
      if (
        reaches(applyStep(board, turn.side, [from, from - die]).board, turn.side, without(rest, index), left - 1, turn.legal.keys, memo)
      ) {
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
        if (destination(board, turn.side, from, die) === null) continue;
        walk(applyStep(board, turn.side, [from, from - die]).board, without(rest, index), left - 1);
      }
    });
  };
  walk(applySteps(turn.board, turn.side, turn.steps), remainingDice(turn.dice, turn.steps), turn.legal.max - turn.steps.length);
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
  legal = legalPlays(board, side, dice),
): boolean {
  if (steps.length !== legal.max) return false;
  let current = board;
  let rest = diceList(dice);
  for (const step of steps) {
    const [from, to] = step;
    const die = from - to;
    const index = rest.indexOf(die);
    if (index < 0 || destination(current, side, from, die) === null) return false;
    rest = without(rest, index);
    current = applyStep(current, side, step).board;
  }
  return legal.keys.has(boardKey(current));
}

export function winLevel(board: Board, winner: Side): 1 | 2 | 3 {
  const loser = board[other(winner)];
  if ((loser[OFF] ?? 0) > 0) return 1;
  for (let point = 19; point <= BAR; point++) if ((loser[point] ?? 0) > 0) return 3;
  return 2;
}

export function levelName(level: number): string {
  return level === 3 ? 'backgammon' : level === 2 ? 'gammon' : 'single game';
}

export function canDouble(cube: Cube, side: Side, match: MatchInfo): boolean {
  if (match.crawford || cube.value >= MAX_CUBE) return false;
  if (cube.owner !== null && cube.owner !== side) return false;
  if (match.length > 0 && match.length - match.score[side === 'a' ? 0 : 1] <= cube.value) return false;
  return true;
}

export function stepText(step: Step): string {
  const [from, to] = step;
  return `${from === BAR ? 'bar' : from}/${to <= 0 ? 'off' : to}`;
}

export function playText(steps: readonly Step[], hits: readonly boolean[] = []): string {
  if (steps.length === 0) return 'No move';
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
