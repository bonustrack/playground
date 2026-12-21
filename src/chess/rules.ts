import { translate } from '../language';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { callCache } from '../history';

export type Side = 'w' | 'b';
export type { PieceSymbol, Square };

export type PositionEnd = 'checkmate' | 'stalemate' | 'insufficient' | 'threefold' | 'fifty';

export interface Ply {
  uci: string;
  san: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  color: Side;
  captured: PieceSymbol | null;
  promotion: PieceSymbol | null;
  castle: 'k' | 'q' | null;
  enPassant: boolean;
  check: boolean;
  fen: string;
}

export interface Replay {
  plies: Ply[];
  fens: string[];
  end: { reason: PositionEnd; ply: number } | null;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const FILES = 'abcdefgh';
export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START_COUNT: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const CAPTURE_ORDER: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q'];
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const REPLAY_CACHE_LIMIT = 160;
const TIP_LIMIT = 24;

const replayCache = callCache(new Map<string, Replay>());
const tips = callCache(new Map<string, { chess: Chess; replay: Replay }>());

function remember<T>(cache: Map<string, T>, key: string, value: T, limit: number): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export const isUci = (value: string): boolean => UCI.test(value);
export const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');
export const sideName = (side: Side): string => (side === 'w' ? translate('White') : translate('Black'));

function positionEnd(chess: Chess): PositionEnd | null {
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isInsufficientMaterial()) return 'insufficient';
  if (chess.isThreefoldRepetition()) return 'threefold';
  if (chess.isDrawByFiftyMoves()) return 'fifty';
  return null;
}

function applyUci(chess: Chess, uci: string): Ply | null {
  if (!isUci(uci)) return null;
  try {
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });
    return {
      uci: move.lan,
      san: move.san,
      from: move.from,
      to: move.to,
      piece: move.piece,
      color: move.color,
      captured: move.captured ?? null,
      promotion: move.promotion ?? null,
      castle: move.isKingsideCastle() ? 'k' : move.isQueensideCastle() ? 'q' : null,
      enPassant: move.isEnPassant(),
      check: chess.inCheck(),
      fen: move.after,
    };
  } catch {
    return null;
  }
}

export function replay(moves: readonly string[]): Replay {
  const key = moves.join(' ');
  const cached = replayCache.get(key);
  if (cached) {
    remember(replayCache, key, cached, REPLAY_CACHE_LIMIT);
    return cached;
  }
  const prefix = moves.length > 0 ? moves.slice(0, -1).join(' ') : null;
  const tip = prefix === null ? undefined : tips.get(prefix);
  if (prefix !== null) tips.delete(prefix);
  const chess = tip?.chess ?? new Chess();
  const plies: Ply[] = tip ? [...tip.replay.plies] : [];
  const fens = tip ? [...tip.replay.fens] : [START_FEN];
  let complete = true;
  for (const uci of moves.slice(plies.length)) {
    const ply = applyUci(chess, uci);
    if (!ply) {
      complete = false;
      break;
    }
    plies.push(ply);
    fens.push(ply.fen);
  }
  const reason = positionEnd(chess);
  const result: Replay = { plies, fens, end: reason ? { reason, ply: plies.length } : null };
  remember(replayCache, key, result, REPLAY_CACHE_LIMIT);
  if (complete && !reason) remember(tips, key, { chess, replay: result }, TIP_LIMIT);
  return result;
}

export interface Placement {
  square: Square;
  type: PieceSymbol;
  color: Side;
}

export function placementOf(fen: string): Placement[] {
  const rows = fen.split(' ')[0]?.split('/') ?? [];
  const pieces: Placement[] = [];
  rows.forEach((row, rowIndex) => {
    let file = 0;
    for (const char of row) {
      const skip = Number(char);
      if (skip > 0) {
        file += skip;
        continue;
      }
      const lower = char.toLowerCase() as PieceSymbol;
      pieces.push({ square: `${FILES[file]}${8 - rowIndex}` as Square, type: lower, color: char === lower ? 'b' : 'w' });
      file += 1;
    }
  });
  return pieces;
}

export interface Material {
  captured: Record<Side, PieceSymbol[]>;
  advantage: Record<Side, number>;
}

export function materialOf(fen: string): Material {
  const counts: Record<Side, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  let score = 0;
  for (const piece of placementOf(fen)) {
    counts[piece.color][piece.type] += 1;
    score += (piece.color === 'w' ? 1 : -1) * PIECE_VALUE[piece.type];
  }
  const capturedBy = (side: Side): PieceSymbol[] => {
    const victim = other(side);
    const promoted = CAPTURE_ORDER.reduce((sum, type) => sum + Math.max(0, counts[victim][type] - START_COUNT[type]), 0);
    const list: PieceSymbol[] = [];
    let pawnsBack = promoted;
    for (const type of CAPTURE_ORDER) {
      let missing = Math.max(0, START_COUNT[type] - counts[victim][type]);
      if (type === 'p') {
        const reduce = Math.min(missing, pawnsBack);
        missing -= reduce;
        pawnsBack -= reduce;
      }
      for (let index = 0; index < missing; index++) list.push(type);
    }
    return list;
  };
  return {
    captured: { w: capturedBy('w'), b: capturedBy('b') },
    advantage: { w: Math.max(0, score), b: Math.max(0, -score) },
  };
}

export function canMate(fen: string, side: Side): boolean {
  const mine = placementOf(fen).filter((piece) => piece.color === side && piece.type !== 'k');
  if (mine.some((piece) => piece.type === 'p' || piece.type === 'r' || piece.type === 'q')) return true;
  return mine.length >= 2;
}

export function kingSquare(fen: string, side: Side): Square | null {
  return placementOf(fen).find((piece) => piece.type === 'k' && piece.color === side)?.square ?? null;
}

export function legalMovesFrom(fen: string, square: Square): { to: Square; promotion: boolean; capture: boolean }[] {
  try {
    const chess = new Chess(fen);
    const seen = new Map<Square, { to: Square; promotion: boolean; capture: boolean }>();
    for (const move of chess.moves({ square, verbose: true })) {
      if (!seen.has(move.to)) seen.set(move.to, { to: move.to, promotion: move.isPromotion(), capture: move.isCapture() });
    }
    return [...seen.values()];
  } catch {
    return [];
  }
}

export function uciToSan(fen: string, uci: string): string | null {
  try {
    const chess = new Chess(fen);
    return applyUci(chess, uci)?.san ?? null;
  } catch {
    return null;
  }
}

export function isLegalUci(fen: string, uci: string): boolean {
  try {
    return applyUci(new Chess(fen), uci) !== null;
  } catch {
    return false;
  }
}

export interface PgnInput {
  white: string;
  black: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  termination: string;
  timeControl: string;
  date: Date;
  moves: readonly string[];
  clocks: readonly (number | null)[];
}

function clockText(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function buildPgn(input: PgnInput): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const quote = (value: string): string => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const headers: [string, string][] = [
    ['Event', 'Casual game'],
    ['Site', 'Playground'],
    ['Date', `${input.date.getFullYear()}.${pad(input.date.getMonth() + 1)}.${pad(input.date.getDate())}`],
    ['Round', '-'],
    ['White', input.white],
    ['Black', input.black],
    ['Result', input.result],
    ['TimeControl', input.timeControl],
    ['Termination', input.termination],
  ];
  const chess = new Chess();
  const tokens: string[] = [];
  input.moves.forEach((uci, index) => {
    const ply = applyUci(chess, uci);
    if (!ply) return;
    if (index % 2 === 0) tokens.push(`${index / 2 + 1}.`);
    tokens.push(ply.san);
    const clock = input.clocks[index];
    if (clock !== null && clock !== undefined) tokens.push(`{[%clk ${clockText(clock)}]}`);
  });
  tokens.push(input.result);
  const lines: string[] = [];
  let line = '';
  for (const token of tokens) {
    if (line && line.length + 1 + token.length > 80) {
      lines.push(line);
      line = token;
    } else {
      line = line ? `${line} ${token}` : token;
    }
  }
  if (line) lines.push(line);
  return `${headers.map(([key, value]) => `[${key} "${quote(value)}"]`).join('\n')}\n\n${lines.join('\n')}\n`;
}
