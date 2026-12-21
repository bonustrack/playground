import { translate } from '../language';
import { Chess } from 'chess.js';
import type { Engine, EngineLine } from './engine';

export interface BotLevel {
  level: number;
  name: string;
  elo: number;
  detail: string;
}

export const BOT_LEVELS: readonly BotLevel[] = [
  { level: 1, get name() { return translate('Rookie'); }, elo: 400, get detail() { return translate('Just learned how the pieces move'); } },
  { level: 2, get name() { return translate('Beginner'); }, elo: 700, get detail() { return translate('Knows the basics, misses a lot'); } },
  { level: 3, get name() { return translate('Casual'); }, elo: 1000, get detail() { return translate('Plays for fun on weekends'); } },
  { level: 4, get name() { return translate('Club'); }, elo: 1350, detail: 'A solid club player' },
  { level: 5, get name() { return translate('Strong club'); }, elo: 1650, get detail() { return translate('Sees most tactics'); } },
  { level: 6, get name() { return translate('Expert'); }, elo: 1950, get detail() { return translate('Punishes every mistake'); } },
  { level: 7, get name() { return translate('Master'); }, elo: 2300, get detail() { return translate('Master strength'); } },
  { level: 8, get name() { return translate('Stockfish'); }, elo: 3000, get detail() { return translate('Full strength, good luck'); } },
];

export function botLevel(level: number): BotLevel {
  return BOT_LEVELS.find((item) => item.level === level) ?? (BOT_LEVELS[0] as BotLevel);
}

interface Recipe {
  depth?: number;
  movetime?: number;
  multipv: number;
  skill: number;
  elo: number | null;
  random: number;
  weights: readonly number[];
}

const RECIPES: Record<number, Recipe> = {
  1: { depth: 1, multipv: 6, skill: 0, elo: null, random: 0.35, weights: [1, 1, 1, 1, 1, 1] },
  2: { depth: 2, multipv: 5, skill: 0, elo: null, random: 0.18, weights: [3, 2, 2, 1, 1] },
  3: { depth: 4, multipv: 3, skill: 2, elo: null, random: 0.06, weights: [5, 3, 2] },
  4: { movetime: 300, multipv: 1, skill: 20, elo: 1350, random: 0, weights: [1] },
  5: { movetime: 400, multipv: 1, skill: 20, elo: 1650, random: 0, weights: [1] },
  6: { movetime: 500, multipv: 1, skill: 20, elo: 1950, random: 0, weights: [1] },
  7: { movetime: 700, multipv: 1, skill: 20, elo: 2300, random: 0, weights: [1] },
  8: { movetime: 1200, multipv: 1, skill: 20, elo: null, random: 0, weights: [1] },
};

function pick(lines: readonly EngineLine[], weights: readonly number[]): string | null {
  const options = lines.filter((line) => line.pv[0]).slice(0, weights.length);
  if (options.length === 0) return null;
  const total = options.reduce((sum, _, index) => sum + (weights[index] ?? 1), 0);
  let roll = Math.random() * total;
  for (const [index, line] of options.entries()) {
    roll -= weights[index] ?? 1;
    if (roll <= 0) return line.pv[0] ?? null;
  }
  return options[0]?.pv[0] ?? null;
}

export async function botMove(engine: Engine, fen: string, level: number): Promise<string | null> {
  const recipe = RECIPES[level] ?? (RECIPES[1] as Recipe);
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;
  if (recipe.random > 0 && Math.random() < recipe.random) {
    const move = legal[Math.floor(Math.random() * legal.length)];
    if (move) return move.lan;
  }
  const result = await engine.search(fen, {
    depth: recipe.depth,
    movetime: recipe.movetime,
    multipv: recipe.multipv,
    skill: recipe.skill,
    elo: recipe.elo,
  });
  if (!result) return null;
  const mateNow = result.lines.find((line) => line.mate === 1);
  if (mateNow?.pv[0] && level >= 3) return mateNow.pv[0];
  const chosen = recipe.multipv > 1 ? pick(result.lines, recipe.weights) : result.bestmove;
  return chosen && chosen !== '(none)' ? chosen : (legal[0]?.lan ?? null);
}
