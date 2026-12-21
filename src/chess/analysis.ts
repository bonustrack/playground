import { translate } from '../language';
import { Chess } from 'chess.js';
import type { Engine, EngineLine } from './engine';
import { PIECE_VALUE, uciToSan, type Replay, type Side } from './rules';

export type MoveClass = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const MOVE_CLASSES: readonly MoveClass[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

export const CLASS_INFO: Record<MoveClass, { label: string; symbol: string; color: string }> = {
  brilliant: { get label() { return translate('Brilliant'); }, symbol: '!!', color: '#1baaa6' },
  great: { get label() { return translate('Great'); }, symbol: '!', color: '#5b8bb0' },
  best: { get label() { return translate('Best'); }, symbol: '★', color: '#7fa650' },
  excellent: { get label() { return translate('Excellent'); }, symbol: '✓', color: '#96bc4b' },
  good: { get label() { return translate('Good'); }, symbol: '✓', color: '#8aa88a' },
  inaccuracy: { get label() { return translate('Inaccuracy'); }, symbol: '?!', color: '#e6b628' },
  mistake: { get label() { return translate('Mistake'); }, symbol: '?', color: '#e5892a' },
  blunder: { get label() { return translate('Blunder'); }, symbol: '??', color: '#d63b2f' },
};

export interface Score {
  cp: number | null;
  mate: number | null;
}

export interface PositionEval extends Score {
  best: string;
  pv: string[];
  second: Score | null;
}

export interface MoveReview {
  ply: number;
  cls: MoveClass;
  bestUci: string;
  bestSan: string;
  loss: number;
}

export interface GameReview {
  evals: PositionEval[];
  moves: MoveReview[];
  accuracy: Record<Side, number>;
  counts: Record<Side, Record<MoveClass, number>>;
}

const ANALYSIS_DEPTH = 13;
const DELIVERED_MATE = 0.5;
const ANALYSIS_MOVETIME = 1500;

export function winChance(score: Score): number {
  if (score.mate !== null) return score.mate > 0 ? 100 : score.mate < 0 ? 0 : 50;
  const cp = Math.max(-1000, Math.min(1000, score.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function scoreText(score: Score): string {
  if (score.mate !== null) return Math.abs(score.mate) < 1 ? '#' : `M${Math.abs(score.mate)}`;
  const pawns = (score.cp ?? 0) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(Math.abs(pawns) >= 10 ? 0 : 1)}`;
}

function toWhite(line: EngineLine | undefined, turn: Side): Score | null {
  if (!line) return null;
  const sign = turn === 'w' ? 1 : -1;
  return { cp: line.cp === null ? null : line.cp * sign, mate: line.mate === null ? null : line.mate * sign };
}

function forMover(score: Score, mover: Side): Score {
  const sign = mover === 'w' ? 1 : -1;
  return { cp: score.cp === null ? null : score.cp * sign, mate: score.mate === null ? null : score.mate * sign };
}

function terminalEval(fen: string): PositionEval | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    return { cp: null, mate: loser === 'w' ? -DELIVERED_MATE : DELIVERED_MATE, best: '', pv: [], second: null };
  }
  if (chess.isGameOver()) return { cp: 0, mate: null, best: '', pv: [], second: null };
  return null;
}

function isSacrifice(fenAfter: string, uci: string, mover: Side, captured: number): boolean {
  const chess = new Chess(fenAfter);
  const to = uci.slice(2, 4) as Parameters<Chess['get']>[0];
  const piece = chess.get(to);
  if (!piece || piece.type === 'p' || piece.type === 'k') return false;
  const value = PIECE_VALUE[piece.type];
  if (captured >= value) return false;
  const opponent = mover === 'w' ? 'b' : 'w';
  const attackers = chess.attackers(to, opponent);
  if (attackers.length === 0) return false;
  const defenders = chess.attackers(to, mover);
  const cheapest = Math.min(...attackers.map((square) => PIECE_VALUE[chess.get(square)?.type ?? 'q'] || 100));
  return defenders.length === 0 || cheapest < value;
}

function classify(game: Replay, evals: PositionEval[], ply: number): MoveReview {
  const before = evals[ply];
  const after = evals[ply + 1];
  const move = game.plies[ply];
  const fenBefore = game.fens[ply] ?? '';
  const mover: Side = ply % 2 === 0 ? 'w' : 'b';
  if (!before || !after || !move) return { ply, cls: 'good', bestUci: '', bestSan: '', loss: 0 };
  const bestChance = winChance(forMover(before, mover)) / 100;
  const afterChance = winChance(forMover(after, mover)) / 100;
  const loss = Math.max(0, bestChance - afterChance);
  const playedBest = (before.best !== '' && before.best === move.uci) || loss <= 0.002;
  let cls: MoveClass = playedBest ? 'best' : loss < 0.02 ? 'excellent' : loss < 0.05 ? 'good' : loss < 0.1 ? 'inaccuracy' : loss < 0.2 ? 'mistake' : 'blunder';
  if (cls === 'best' || cls === 'excellent') {
    const legal = new Chess(fenBefore).moves().length;
    const captured = move.captured ? PIECE_VALUE[move.captured] : 0;
    const previous = game.plies[ply - 1];
    const recapture = previous?.captured !== null && previous?.captured !== undefined && previous.to === move.to;
    const forcedMate = forMover(after, mover).mate !== null && (forMover(after, mover).mate ?? 0) > 0;
    if (legal > 1 && isSacrifice(move.fen, move.uci, mover, captured) && afterChance >= 0.45 && (bestChance < 0.95 || forcedMate)) cls = 'brilliant';
    else if (playedBest && legal > 1 && !recapture && before.second) {
      const secondChance = winChance(forMover(before.second, mover)) / 100;
      if (bestChance - secondChance >= 0.12 && afterChance >= 0.35 && bestChance < 0.95) cls = 'great';
    }
  }
  return { ply, cls, bestUci: before.best, bestSan: before.best ? (uciToSan(fenBefore, before.best) ?? before.best) : '', loss };
}

function accuracyOf(game: Replay, evals: PositionEval[], side: Side): number {
  const values: number[] = [];
  for (let ply = side === 'w' ? 0 : 1; ply < game.plies.length; ply += 2) {
    const before = evals[ply];
    const after = evals[ply + 1];
    if (!before || !after) continue;
    const drop = Math.max(0, winChance(forMover(before, side)) - winChance(forMover(after, side)));
    values.push(Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669)));
  }
  if (values.length === 0) return 100;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const harmonic = values.length / values.reduce((sum, value) => sum + 1 / Math.max(1, value), 0);
  return Math.round(((mean + harmonic) / 2) * 10) / 10;
}

export function summarize(game: Replay, evals: PositionEval[]): GameReview {
  const moves = game.plies.map((_, ply) => classify(game, evals, ply));
  const empty = (): Record<MoveClass, number> => ({ brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 });
  const counts: Record<Side, Record<MoveClass, number>> = { w: empty(), b: empty() };
  for (const move of moves) counts[move.ply % 2 === 0 ? 'w' : 'b'][move.cls] += 1;
  return { evals, moves, accuracy: { w: accuracyOf(game, evals, 'w'), b: accuracyOf(game, evals, 'b') }, counts };
}

export async function analyzeGame(
  engine: Engine,
  game: Replay,
  onProgress: (done: number, total: number, evals: PositionEval[]) => void,
  cancelled: () => boolean,
): Promise<GameReview | null> {
  const evals: PositionEval[] = [];
  const total = game.fens.length;
  engine.newGame();
  for (let index = 0; index < total; index++) {
    if (cancelled()) return null;
    const fen = game.fens[index] ?? '';
    const terminal = terminalEval(fen);
    if (terminal) {
      evals.push(terminal);
    } else {
      const result = await engine.search(fen, { depth: ANALYSIS_DEPTH, movetime: ANALYSIS_MOVETIME, multipv: 2 });
      if (!result) return null;
      const turn: Side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const main = toWhite(result.lines[0], turn) ?? { cp: 0, mate: null };
      evals.push({ ...main, best: result.bestmove === '(none)' ? '' : result.bestmove, pv: result.lines[0]?.pv ?? [], second: toWhite(result.lines[1], turn) });
    }
    onProgress(index + 1, total, evals);
  }
  return summarize(game, evals);
}
