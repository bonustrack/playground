import {
  BAR,
  OFF,
  canDouble,
  legalPlays,
  other,
  pipCount,
  type Board,
  type Cube,
  type MatchInfo,
  type Play,
  type Side,
  type Step,
} from './rules';

export type BotLevel = 1 | 2 | 3;

export interface CubeQuery {
  board: Board;
  side: Side;
  cube: Cube;
  match: MatchInfo;
  level: BotLevel;
}

const ROLLS: readonly (readonly [number, number, number])[] = (() => {
  const list: [number, number, number][] = [];
  for (let first = 1; first <= 6; first++)
    for (let second = first; second <= 6; second++) list.push([first, second, first === second ? 1 : 2]);
  return list;
})();

const HOME_POINT = [0, 6, 8, 10, 12, 13, 11, 9, 4, 2, 1, 0.5, 0];
const ANCHOR = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 7, 8, 5, 3, 2];
const HARD_TIME_MS = 650;

export function normal(value: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(value));
  const d = 0.3989423 * Math.exp((-value * value) / 2);
  const tail = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return value >= 0 ? 1 - tail : tail;
}

function contact(board: Board, side: Side): boolean {
  const mine = board[side];
  const theirs = board[other(side)];
  let back = 0;
  for (let point = BAR; point >= 1; point--)
    if ((mine[point] ?? 0) > 0) {
      back = point;
      break;
    }
  let theirBack = 0;
  for (let point = BAR; point >= 1; point--)
    if ((theirs[point] ?? 0) > 0) {
      theirBack = point;
      break;
    }
  return back + theirBack > 25;
}

function raceShape(points: readonly number[]): number {
  let checkers = 0;
  let waste = 0;
  for (let point = 1; point <= BAR; point++) {
    const count = points[point] ?? 0;
    checkers += count;
    if (point <= 3 && count > 2) waste += (count - 2) * (4 - point) * 0.6;
    if (point > 6) waste += count * 0.5;
  }
  return checkers * 1.6 + waste;
}

function shotRisk(board: Board, side: Side): number {
  const mine = board[side];
  const theirs = board[other(side)];
  const blots: number[] = [];
  for (let point = 1; point <= 24; point++) if ((mine[point] ?? 0) === 1) blots.push(25 - point);
  if (blots.length === 0) return 0;
  const sources: number[] = [];
  if ((theirs[BAR] ?? 0) > 0) sources.push(25);
  else for (let point = 24; point >= 1; point--) if ((theirs[point] ?? 0) > 0) sources.push(point);
  const blocked = (point: number): boolean => point >= 1 && point <= 24 && (mine[25 - point] ?? 0) >= 2;
  let theirHome = 0;
  for (let point = 1; point <= 6; point++) if ((theirs[point] ?? 0) >= 2) theirHome++;
  let expected = 0;
  for (const [first, second, weight] of ROLLS) {
    let worst = 0;
    for (const blot of blots) {
      const loss = blot + 4 + theirHome * 2.5;
      if (loss <= worst) continue;
      let hit = false;
      for (const source of sources) {
        const distance = source - blot;
        if (distance <= 0 || distance > 24) continue;
        if (first === second) {
          for (let count = 1; count <= 4; count++) {
            const at = source - first * count;
            if (at < blot) break;
            if (at === blot) {
              hit = true;
              break;
            }
            if (blocked(at)) break;
          }
        } else if (distance === first || distance === second) hit = true;
        else if (distance === first + second && (!blocked(source - first) || !blocked(source - second))) hit = true;
        if (hit) break;
      }
      if (hit) worst = loss;
    }
    expected += worst * weight;
  }
  return expected / 36;
}

function structure(board: Board, side: Side): number {
  const mine = board[side];
  const theirs = board[other(side)];
  let score = 0;
  let run = 0;
  let prime = 0;
  for (let point = 1; point <= 24; point++) {
    const count = mine[point] ?? 0;
    if (count >= 2) {
      run++;
      prime = Math.max(prime, run);
      if (point <= 12) score += HOME_POINT[point] ?? 0;
      score += ANCHOR[point] ?? 0;
      if (count > 3) score -= (count - 3) * 1.2;
    } else run = 0;
  }
  let theirBack = 0;
  for (let point = BAR; point >= 1; point--)
    if ((theirs[point] ?? 0) > 0) {
      theirBack = 25 - point;
      break;
    }
  if (prime >= 3) score += (prime - 2) * (prime - 2) * (theirBack > 0 ? 2.2 : 1);
  let home = 0;
  for (let point = 1; point <= 6; point++) if ((mine[point] ?? 0) >= 2) home++;
  score += (theirs[BAR] ?? 0) * (3 + home * home * 1.1);
  let stuck = 0;
  for (let point = 19; point <= 24; point++) stuck += mine[point] ?? 0;
  const theirPips = pipCount(board, other(side));
  if (theirPips < 110) score -= stuck * (110 - theirPips) * 0.08;
  return score;
}

export const tuning = { spread: 5.2 };

export function evaluate(board: Board, side: Side, simple = false): number {
  const mine = board[side];
  const theirs = board[other(side)];
  if ((mine[OFF] ?? 0) === 15) return 1;
  if ((theirs[OFF] ?? 0) === 15) return 0;
  const ownPips = pipCount(board, side);
  const theirPips = pipCount(board, other(side));
  if (!contact(board, side)) {
    const own = ownPips + raceShape(mine);
    const their = theirPips + raceShape(theirs);
    return 1 - normal((own - their + 4) / Math.sqrt(Math.max(8, own + their)));
  }
  const pipEdge = theirPips - ownPips;
  const shape = simple ? 0 : structure(board, side) - structure(board, other(side));
  const risk = shotRisk(board, side) - (simple ? 0 : shotRisk(board, other(side)) * 0.15);
  const edge = pipEdge + shape - risk * (simple ? 0.7 : 1) - 8;
  return normal(edge / (tuning.spread * Math.sqrt(Math.max(30, ownPips + theirPips))));
}

function ranked(board: Board, side: Side, dice: readonly [number, number], simple = false): { play: Play; score: number }[] {
  return legalPlays(board, side, dice)
    .plays.map((play) => ({ play, score: evaluate(play.board, side, simple) }))
    .sort((left, right) => right.score - left.score);
}

function bestReply(board: Board, side: Side, dice: readonly [number, number]): number {
  let best = -1;
  for (const play of legalPlays(board, side, dice).plays) best = Math.max(best, evaluate(play.board, side));
  return best;
}

function lookAhead(board: Board, side: Side): number {
  const opponent = other(side);
  let total = 0;
  for (const [first, second, weight] of ROLLS) total += (1 - bestReply(board, opponent, [first, second])) * weight;
  return total / 36;
}

export function chooseSteps(
  board: Board,
  side: Side,
  dice: readonly [number, number],
  level: BotLevel,
  random: () => number = Math.random,
): Step[] {
  if (level === 1) {
    const list = ranked(board, side, dice, true);
    if (list.length === 0) return [];
    const pick = random() < 0.15 ? Math.floor(random() * list.length) : Math.floor(random() * Math.min(3, list.length));
    return list[pick]?.play.steps ?? list[0]?.play.steps ?? [];
  }
  const list = ranked(board, side, dice);
  const top = list[0];
  if (!top) return [];
  if (level === 2 || list.length === 1) return top.play.steps;
  const started = performance.now();
  let best = top;
  let bestScore = -1;
  for (const entry of list.slice(0, 8)) {
    if (performance.now() - started > HARD_TIME_MS) break;
    const score = (entry.play.board[side][OFF] ?? 0) === 15 ? 2 : lookAhead(entry.play.board, side);
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return best.play.steps;
}

export function winChance(board: Board, side: Side): number {
  let total = 0;
  for (const [first, second, weight] of ROLLS) {
    const best = ranked(board, side, [first, second])[0];
    total += (best ? best.score : evaluate(board, side)) * weight;
  }
  return total / 36;
}

export function shouldDouble(query: CubeQuery): boolean {
  if (query.level === 1 || !canDouble(query.cube, query.side, query.match)) return false;
  const chance = winChance(query.board, query.side);
  const theirs = query.board[other(query.side)];
  const gammonish = (theirs[OFF] ?? 0) === 0 && contact(query.board, query.side);
  if (chance > 0.9 && gammonish && query.match.length === 0) return false;
  return chance >= (query.level === 3 ? 0.68 : 0.7);
}

export function shouldTake(query: CubeQuery): boolean {
  if (query.level === 1) return true;
  const doubler = other(query.side);
  const chance = 1 - winChance(query.board, doubler);
  if (query.match.length > 0 && query.match.length - query.match.score[doubler === 'a' ? 0 : 1] <= query.cube.value) return true;
  return chance >= (query.level === 3 ? 0.24 : 0.22);
}
