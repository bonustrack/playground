import { translate } from '../language';
export const COLS = 7;
export const ROWS = 6;
export const CELLS = COLS * ROWS;

export type Side = 'a' | 'b';

export const other = (side: Side): Side => (side === 'a' ? 'b' : 'a');
export const sideName = (side: Side): string => (side === 'a' ? translate('Ivory') : translate('Teal'));
export const cellOf = (col: number, row: number): number => col * ROWS + row;
export const colOf = (cell: number): number => Math.floor(cell / ROWS);
export const rowOf = (cell: number): number => cell % ROWS;
export const sideAt = (first: Side, ply: number): Side => (ply % 2 === 0 ? first : other(first));

export interface Ply {
  col: number;
  row: number;
  side: Side;
}

export interface Ending {
  winner: Side | null;
  ply: number;
  lines: number[][];
}

export interface Replay {
  grid: (Side | null)[];
  heights: number[];
  plies: Ply[];
  end: Ending | null;
}

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

export const isColumn = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < COLS;

export function winningLines(grid: readonly (Side | null)[], col: number, row: number): number[][] {
  const side = grid[cellOf(col, row)];
  if (!side) return [];
  const lines: number[][] = [];
  for (const [dc, dr] of DIRECTIONS) {
    const run = [cellOf(col, row)];
    for (const sign of [-1, 1]) {
      let c = col + dc * sign;
      let r = row + dr * sign;
      while (c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[cellOf(c, r)] === side) {
        if (sign < 0) run.unshift(cellOf(c, r));
        else run.push(cellOf(c, r));
        c += dc * sign;
        r += dr * sign;
      }
    }
    if (run.length >= 4) lines.push(run);
  }
  return lines;
}

function emptyReplay(): Replay {
  return { grid: Array.from({ length: CELLS }, () => null), heights: Array.from({ length: COLS }, () => 0), plies: [], end: null };
}

export function replay(moves: readonly number[], first: Side): Replay {
  const state = emptyReplay();
  for (const col of moves) {
    if (state.end || !isColumn(col)) break;
    const row = state.heights[col] ?? ROWS;
    if (row >= ROWS) break;
    const side = sideAt(first, state.plies.length);
    state.grid[cellOf(col, row)] = side;
    state.heights[col] = row + 1;
    state.plies.push({ col, row, side });
    const lines = winningLines(state.grid, col, row);
    if (lines.length > 0) state.end = { winner: side, ply: state.plies.length, lines };
    else if (state.plies.length === CELLS) state.end = { winner: null, ply: CELLS, lines: [] };
  }
  return state;
}

export function canDrop(state: Replay, col: number): boolean {
  return !state.end && isColumn(col) && (state.heights[col] ?? ROWS) < ROWS;
}
