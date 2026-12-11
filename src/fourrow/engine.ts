export type BotLevel = 1 | 2 | 3;

export interface SearchOptions {
  timeMs?: number;
  maxNodes?: number;
  maxDepth?: number;
  random?: () => number;
}

export interface Analysis {
  move: number;
  score: number;
  depth: number;
  nodes: number;
  exact: boolean;
}

const W = 7;
const H = 6;
const N = W * H;
const WIN = 100000;
const PROVEN = WIN - 100;
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const CENTER = [0, 1, 2, 3, 2, 1, 0];
const LINE_WEIGHT = new Int32Array([0, 2, 6, 14, 0]);
const GOOD_THREAT = 120;
const WEAK_THREAT = 5;
const HIGH_THREAT = 2;
const STACKED = 300;
const TT_BITS = 20;
const SOLVE_EMPTY = 30;
const HEURISTIC_SHARE = 0.4;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const SOLVE_BITS = 20;
const SOLVE_SIZE = 1 << SOLVE_BITS;
const SOLVE_MASK = SOLVE_SIZE - 1;
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

const lineList: number[][] = [];
for (let col = 0; col < W; col++) {
  for (let row = 0; row < H; row++) {
    for (const [dc, dr] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ] as const) {
      const endCol = col + 3 * dc;
      const endRow = row + 3 * dr;
      if (endCol < 0 || endCol >= W || endRow < 0 || endRow >= H) continue;
      lineList.push([0, 1, 2, 3].map((step) => (col + step * dc) * H + row + step * dr));
    }
  }
}
const L = lineList.length;
const LINE_CELLS = new Int8Array(L * 4);
lineList.forEach((cells, index) => {
  cells.forEach((cell, slot) => {
    LINE_CELLS[index * 4 + slot] = cell;
  });
});
const CELL_START = new Int16Array(N + 1);
const cellLines: number[][] = Array.from({ length: N }, () => []);
lineList.forEach((cells, index) => {
  for (const cell of cells) cellLines[cell]?.push(index);
});
const flat: number[] = [];
cellLines.forEach((lines, cell) => {
  CELL_START[cell] = flat.length;
  flat.push(...lines);
});
CELL_START[N] = flat.length;
const CELL_LINES = new Int16Array(flat);

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const zobristSource = seeded(0x4f52);
const Z1 = Int32Array.from({ length: 2 * N }, () => Math.floor(zobristSource() * 4294967296) | 0);
const Z2 = Int32Array.from({ length: 2 * N }, () => Math.floor(zobristSource() * 4294967296) | 0);

let ttKey: Int32Array | null = null;
let ttScore: Int32Array | null = null;
let ttDepth: Int8Array | null = null;
let ttFlag: Int8Array | null = null;
let ttMove: Int8Array | null = null;
let wdlKey: Int32Array | null = null;
let wdlBounds: Int8Array | null = null;

function table(): { key: Int32Array; score: Int32Array; depth: Int8Array; flag: Int8Array; move: Int8Array } {
  ttKey ??= new Int32Array(TT_SIZE);
  ttScore ??= new Int32Array(TT_SIZE);
  ttDepth ??= new Int8Array(TT_SIZE);
  ttFlag ??= new Int8Array(TT_SIZE);
  ttMove ??= new Int8Array(TT_SIZE);
  return { key: ttKey, score: ttScore, depth: ttDepth, flag: ttFlag, move: ttMove };
}

function solvedTable(): { key: Int32Array; bounds: Int8Array } {
  wdlKey ??= new Int32Array(SOLVE_SIZE);
  wdlBounds ??= new Int8Array(SOLVE_SIZE * 2);
  return { key: wdlKey, bounds: wdlBounds };
}


class Search {
  owner = new Int8Array(N);
  heights = new Int8Array(W);
  counts = new Int8Array(2 * L);
  scores = new Int32Array(N + 2);
  marks = new Int32Array(2 * N);
  buffer = new Int8Array((N + 2) * W);
  values = new Int32Array((N + 2) * W);
  plies = 0;
  score = 0;
  h1 = 0;
  h2 = 0;
  m1 = 0;
  m2 = 0;
  stamp = 0;
  nodes = 0;
  stopped = false;
  deadline = Infinity;
  maxNodes = Infinity;
  tt = table();
  solved = solvedTable();

  constructor(moves: readonly number[]) {
    for (const col of moves) this.play(col);
  }

  canPlay(col: number): boolean {
    return (this.heights[col] ?? H) < H;
  }

  play(col: number): void {
    const row = this.heights[col] ?? 0;
    const cell = col * H + row;
    const p = this.plies & 1;
    const mine = p * L;
    const theirs = (1 - p) * L;
    this.scores[this.plies] = this.score;
    let delta = 0;
    for (let index = CELL_START[cell] ?? 0; index < (CELL_START[cell + 1] ?? 0); index++) {
      const line = CELL_LINES[index] ?? 0;
      const a = this.counts[mine + line] ?? 0;
      const b = this.counts[theirs + line] ?? 0;
      const before = b > 0 ? (a > 0 ? 0 : -(LINE_WEIGHT[b] ?? 0)) : (LINE_WEIGHT[a] ?? 0);
      const after = b > 0 ? 0 : (LINE_WEIGHT[a + 1] ?? 0);
      delta += after - before;
      this.counts[mine + line] = a + 1;
    }
    this.score += p === 0 ? delta : -delta;
    this.owner[cell] = p + 1;
    this.heights[col] = row + 1;
    this.plies += 1;
    this.hash(p, col, row);
  }

  undo(col: number): void {
    this.plies -= 1;
    const row = (this.heights[col] ?? 1) - 1;
    const cell = col * H + row;
    const p = this.plies & 1;
    const mine = p * L;
    for (let index = CELL_START[cell] ?? 0; index < (CELL_START[cell + 1] ?? 0); index++) {
      const line = CELL_LINES[index] ?? 0;
      this.counts[mine + line] = (this.counts[mine + line] ?? 1) - 1;
    }
    this.score = this.scores[this.plies] ?? 0;
    this.owner[cell] = 0;
    this.heights[col] = row;
    this.hash(p, col, row);
  }

  hash(p: number, col: number, row: number): void {
    const cell = p * N + col * H + row;
    const mirror = p * N + (W - 1 - col) * H + row;
    this.h1 ^= Z1[cell] ?? 0;
    this.h2 ^= Z2[cell] ?? 0;
    this.m1 ^= Z1[mirror] ?? 0;
    this.m2 ^= Z2[mirror] ?? 0;
  }

  get flipped(): boolean {
    return this.m2 < this.h2 || (this.m2 === this.h2 && this.m1 < this.h1);
  }

  winsAt(cell: number, p: number): boolean {
    const base = p * L;
    for (let index = CELL_START[cell] ?? 0; index < (CELL_START[cell + 1] ?? 0); index++) {
      if (this.counts[base + (CELL_LINES[index] ?? 0)] === 3) return true;
    }
    return false;
  }

  winningMove(col: number): boolean {
    const row = this.heights[col] ?? H;
    return row < H && this.winsAt(col * H + row, this.plies & 1);
  }

  givesAway(col: number): boolean {
    const row = this.heights[col] ?? H;
    return row + 1 < H && this.winsAt(col * H + row + 1, 1 - (this.plies & 1));
  }

  moveValue(col: number): number {
    const cell = col * H + (this.heights[col] ?? 0);
    const p = this.plies & 1;
    const mine = p * L;
    const theirs = (1 - p) * L;
    let value = CENTER[col] ?? 0;
    for (let index = CELL_START[cell] ?? 0; index < (CELL_START[cell + 1] ?? 0); index++) {
      const line = CELL_LINES[index] ?? 0;
      const a = this.counts[mine + line] ?? 0;
      const b = this.counts[theirs + line] ?? 0;
      if (b === 0) value += a === 2 ? 16 : a === 1 ? 3 : 1;
      if (a === 0 && b === 2) value += 6;
    }
    return value;
  }

  evaluate(): number {
    this.stamp += 1;
    const stamp = this.stamp;
    const marks = this.marks;
    for (let line = 0; line < L; line++) {
      const a = this.counts[line] ?? 0;
      const b = this.counts[L + line] ?? 0;
      if (a === 3 && b === 0) {
        for (let slot = 0; slot < 4; slot++) {
          const cell = LINE_CELLS[line * 4 + slot] ?? 0;
          if (this.owner[cell] === 0) marks[cell] = stamp;
        }
      } else if (b === 3 && a === 0) {
        for (let slot = 0; slot < 4; slot++) {
          const cell = LINE_CELLS[line * 4 + slot] ?? 0;
          if (this.owner[cell] === 0) marks[N + cell] = stamp;
        }
      }
    }
    let total = this.score;
    for (let col = 0; col < W; col++) {
      let seenFirst = false;
      let seenSecond = false;
      let lastFirst = -2;
      let lastSecond = -2;
      for (let row = this.heights[col] ?? H; row < H; row++) {
        const cell = col * H + row;
        const first = marks[cell] === stamp;
        const second = marks[N + cell] === stamp;
        if (first) {
          total += seenSecond ? HIGH_THREAT : (row & 1) === 0 ? GOOD_THREAT : WEAK_THREAT;
          if (lastFirst === row - 1 && !seenSecond) total += STACKED;
          lastFirst = row;
        }
        if (second) {
          total -= seenFirst ? HIGH_THREAT : (row & 1) === 1 ? GOOD_THREAT : WEAK_THREAT;
          if (lastSecond === row - 1 && !seenFirst) total -= STACKED;
          lastSecond = row;
        }
        if (first) seenFirst = true;
        if (second) seenSecond = true;
      }
    }
    return (this.plies & 1) === 0 ? total : -total;
  }

  checkBudget(): void {
    if (this.nodes >= this.maxNodes || performance.now() >= this.deadline) this.stopped = true;
  }

  orderMoves(ply: number, first: number, forced: number): number {
    const moves = this.buffer;
    const values = this.values;
    const base = ply * W;
    if (forced >= 0) {
      moves[base] = forced;
      return 1;
    }
    let count = 0;
    for (const col of ORDER) {
      if (!this.canPlay(col) || this.givesAway(col)) continue;
      const value = col === first ? 1 << 20 : this.moveValue(col);
      let slot = count;
      while (slot > 0 && (values[base + slot - 1] ?? 0) < value) {
        moves[base + slot] = moves[base + slot - 1] ?? 0;
        values[base + slot] = values[base + slot - 1] ?? 0;
        slot -= 1;
      }
      moves[base + slot] = col;
      values[base + slot] = value;
      count += 1;
    }
    return count;
  }

  negamax(depth: number, alphaIn: number, betaIn: number): number {
    let alpha = alphaIn;
    let beta = betaIn;
    this.nodes += 1;
    if ((this.nodes & 2047) === 0) this.checkBudget();
    if (this.stopped) return 0;
    const p = this.plies & 1;
    for (let col = 0; col < W; col++) if (this.winningMove(col)) return WIN - this.plies - 1;
    if (this.plies >= N - 1) return 0;
    let forced = -1;
    let threats = 0;
    for (let col = 0; col < W; col++) {
      const row = this.heights[col] ?? H;
      if (row < H && this.winsAt(col * H + row, 1 - p)) {
        threats += 1;
        forced = col;
      }
    }
    if (threats > 1) return -(WIN - this.plies - 2);
    if (depth <= 0 && forced < 0) return this.evaluate();
    const ceiling = WIN - this.plies - 3;
    if (beta > ceiling) {
      beta = ceiling;
      if (alpha >= beta) return beta;
    }
    const flipped = this.flipped;
    const key = flipped ? this.m2 : this.h2;
    const slot = (flipped ? this.m1 : this.h1) & TT_MASK;
    const tt = this.tt;
    let hinted = -1;
    if (tt.flag[slot] !== 0 && tt.key[slot] === key) {
      const move = tt.move[slot] ?? -1;
      hinted = move < 0 ? -1 : flipped ? W - 1 - move : move;
      if ((tt.depth[slot] ?? 0) >= depth) {
        const stored = tt.score[slot] ?? 0;
        const flag = tt.flag[slot];
        if (flag === EXACT) return stored;
        if (flag === LOWER && stored > alpha) alpha = stored;
        else if (flag === UPPER && stored < beta) beta = stored;
        if (alpha >= beta) return stored;
      }
    }
    const count = this.orderMoves(this.plies, hinted, forced);
    if (count === 0) return -(WIN - this.plies - 2);
    const start = alpha;
    let best = -WIN * 2;
    let bestMove = -1;
    const base = this.plies * W;
    const next = forced >= 0 ? depth : depth - 1;
    for (let index = 0; index < count; index++) {
      const col = this.buffer[base + index] ?? 0;
      this.play(col);
      const value = -this.negamax(next, -beta, -alpha);
      this.undo(col);
      if (this.stopped) return 0;
      if (value > best) {
        best = value;
        bestMove = col;
      }
      if (value > alpha) alpha = value;
      if (alpha >= beta) break;
    }
    tt.key[slot] = key;
    tt.score[slot] = best;
    tt.depth[slot] = Math.max(0, Math.min(127, depth));
    tt.flag[slot] = best <= start ? UPPER : best >= beta ? LOWER : EXACT;
    tt.move[slot] = flipped && bestMove >= 0 ? W - 1 - bestMove : bestMove;
    return best;
  }

  wdl(alphaIn: number, betaIn: number): number {
    let alpha = alphaIn;
    let beta = betaIn;
    this.nodes += 1;
    if ((this.nodes & 2047) === 0) this.checkBudget();
    if (this.stopped) return 0;
    const p = this.plies & 1;
    for (let col = 0; col < W; col++) if (this.winningMove(col)) return 1;
    if (this.plies >= N - 1) return 0;
    let forced = -1;
    let threats = 0;
    for (let col = 0; col < W; col++) {
      const row = this.heights[col] ?? H;
      if (row < H && this.winsAt(col * H + row, 1 - p)) {
        threats += 1;
        forced = col;
      }
    }
    if (threats > 1) return -1;
    const flipped = this.flipped;
    const key = flipped ? this.m2 : this.h2;
    const slot = (flipped ? this.m1 : this.h1) & SOLVE_MASK;
    const known = this.solved;
    const stored = known.key[slot] === key && known.bounds[slot * 2] !== 0;
    if (stored) {
      const lo = (known.bounds[slot * 2] ?? 1) - 2;
      const hi = (known.bounds[slot * 2 + 1] ?? 3) - 2;
      if (lo >= beta) return lo;
      if (hi <= alpha) return hi;
      if (lo > alpha) alpha = lo;
      if (hi < beta) beta = hi;
    }
    const count = this.orderMoves(this.plies, -1, forced);
    if (count === 0) return -1;
    const start = alpha;
    let best = -1;
    const base = this.plies * W;
    for (let index = 0; index < count; index++) {
      const col = this.buffer[base + index] ?? 0;
      this.play(col);
      const value = -this.wdl(-beta, -alpha);
      this.undo(col);
      if (this.stopped) return 0;
      if (value > best) best = value;
      if (value > alpha) alpha = value;
      if (alpha >= beta) break;
    }
    let lo = best <= start ? -1 : best;
    let hi = best >= beta ? 1 : best;
    if (stored) {
      lo = Math.max(lo, (known.bounds[slot * 2] ?? 1) - 2);
      hi = Math.min(hi, (known.bounds[slot * 2 + 1] ?? 3) - 2);
    }
    known.key[slot] = key;
    known.bounds[slot * 2] = lo + 2;
    known.bounds[slot * 2 + 1] = hi + 2;
    return best;
  }

  solveRoot(order: readonly number[]): { move: number; value: number } | null {
    let alpha = -1;
    let best = { move: order[0] ?? -1, value: -2 };
    for (const col of order) {
      if (this.winningMove(col)) return { move: col, value: 1 };
      this.play(col);
      const value = -this.wdl(-1, -alpha);
      this.undo(col);
      if (this.stopped) return null;
      if (value > best.value) best = { move: col, value };
      if (value > alpha) alpha = value;
      if (alpha >= 1) break;
    }
    return best;
  }

  rootScores(depth: number, candidates: readonly number[]): number[] {
    return candidates.map((col) => {
      this.play(col);
      const value = -this.negamax(depth - 1, -WIN * 2, WIN * 2);
      this.undo(col);
      return value;
    });
  }

  root(depth: number, preferred: number): { move: number; score: number } {
    const p = this.plies & 1;
    let forced = -1;
    for (let col = 0; col < W; col++) {
      const row = this.heights[col] ?? H;
      if (row < H && this.winsAt(col * H + row, 1 - p)) forced = col;
    }
    const moves: number[] = [];
    if (forced >= 0) moves.push(forced);
    else {
      const count = this.orderMoves(this.plies, preferred, -1);
      for (let index = 0; index < count; index++) moves.push(this.buffer[this.plies * W + index] ?? 0);
      if (moves.length === 0) for (const col of ORDER) if (this.canPlay(col)) moves.push(col);
    }
    let alpha = -WIN * 2;
    let best = { move: moves[0] ?? -1, score: -WIN * 2 };
    for (const col of moves) {
      this.play(col);
      const value = -this.negamax(depth - 1, -WIN * 2, -alpha);
      this.undo(col);
      if (this.stopped) break;
      if (value > best.score) best = { move: col, score: value };
      if (value > alpha) alpha = value;
    }
    return best;
  }
}

function legalColumns(search: Search): number[] {
  return ORDER.filter((col) => search.canPlay(col));
}

function budget(search: Search, options: SearchOptions, share = 1): void {
  search.stopped = false;
  search.deadline = options.timeMs === undefined ? Infinity : performance.now() + options.timeMs * share;
  search.maxNodes = options.maxNodes === undefined ? Infinity : search.nodes + options.maxNodes * share;
}

function deepen(search: Search, legal: readonly number[], limit: number): Analysis {
  let result: Analysis = { move: legal[0] ?? -1, score: 0, depth: 0, nodes: 0, exact: false };
  for (let depth = 1; depth <= limit; depth++) {
    const found = search.root(depth, result.move);
    if (search.stopped) break;
    result = { move: found.move, score: found.score, depth, nodes: search.nodes, exact: Math.abs(found.score) >= PROVEN };
    if (Math.abs(found.score) >= PROVEN) break;
    if (depth >= 2) search.checkBudget();
    if (search.stopped) break;
  }
  return result;
}

export function analyze(moves: readonly number[], options: SearchOptions = {}): Analysis {
  const search = new Search(moves);
  const legal = legalColumns(search);
  if (legal.length === 0) return { move: -1, score: 0, depth: 0, nodes: 0, exact: true };
  const win = legal.find((col) => search.winningMove(col));
  if (win !== undefined) return { move: win, score: WIN - search.plies - 1, depth: 1, nodes: 1, exact: true };
  if (search.plies <= 1) return { move: 3, score: 0, depth: 0, nodes: 0, exact: false };
  const limit = Math.min(options.maxDepth ?? N, N - search.plies);
  const exact = options.maxDepth === undefined && N - search.plies <= SOLVE_EMPTY;
  budget(search, options, exact ? HEURISTIC_SHARE : 1);
  const result = deepen(search, legal, limit);
  if (exact && Math.abs(result.score) < PROVEN) {
    budget(search, options, 1 - HEURISTIC_SHARE);
    const rest = legal
      .filter((col) => col !== result.move)
      .sort(
        (left, right) =>
          Number(search.givesAway(left)) - Number(search.givesAway(right)) || search.moveValue(right) - search.moveValue(left),
      );
    const solved = search.solveRoot([result.move, ...rest]);
    if (solved) result.exact = true;
    if (solved && solved.value >= 0) {
      result.move = solved.move;
      result.score = solved.value > 0 ? PROVEN : 0;
    }
  }
  result.nodes = search.nodes;
  return result;
}

function easyMove(search: Search, random: () => number): number {
  const legal = legalColumns(search);
  const win = legal.find((col) => search.winningMove(col));
  if (win !== undefined && random() < 0.5) return win;
  const p = search.plies & 1;
  const block = legal.find((col) => search.winsAt(col * H + (search.heights[col] ?? 0), 1 - p));
  if (block !== undefined && random() < 0.2) return block;
  const weights = legal.map((col) => 2 + (CENTER[col] ?? 0));
  let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [index, col] of legal.entries()) {
    roll -= weights[index] ?? 1;
    if (roll <= 0) return col;
  }
  return legal[0] ?? -1;
}

function normalMove(search: Search, random: () => number, options: SearchOptions): number {
  const legal = legalColumns(search);
  const win = legal.find((col) => search.winningMove(col));
  if (win !== undefined) return win;
  budget(search, options);
  const scores = search.rootScores(options.maxDepth ?? 4, legal);
  const ranked = legal
    .map((col, index) => ({ col, score: (scores[index] ?? 0) + Math.floor(random() * 24) }))
    .sort((left, right) => right.score - left.score);
  const best = ranked[0];
  if (!best) return -1;
  const safe = ranked.filter((item) => item.score > -PROVEN && item.score >= best.score - 60);
  if (safe.length > 1 && random() < 0.25) return safe[1 + Math.floor(random() * (safe.length - 1))]?.col ?? best.col;
  return best.col;
}

export function chooseMove(moves: readonly number[], level: BotLevel, options: SearchOptions = {}): number {
  const random = options.random ?? Math.random;
  const search = new Search(moves);
  if (legalColumns(search).length === 0) return -1;
  if (level === 1) return easyMove(search, random);
  if (level === 2) return normalMove(search, random, options);
  return analyze(moves, options).move;
}

export const HARD_TIME_MS = 1100;
