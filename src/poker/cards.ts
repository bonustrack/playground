export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];

const RANK_LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_NAMES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const RANK_PLURALS = ['twos', 'threes', 'fours', 'fives', 'sixes', 'sevens', 'eights', 'nines', 'tens', 'jacks', 'queens', 'kings', 'aces'];
const ACE = 12;
const WHEEL = [ACE, 3, 2, 1, 0];

export type HandCategory =
  | 'high'
  | 'pair'
  | 'twoPair'
  | 'trips'
  | 'straight'
  | 'flush'
  | 'fullHouse'
  | 'quads'
  | 'straightFlush';

const CATEGORIES: HandCategory[] = ['high', 'pair', 'twoPair', 'trips', 'straight', 'flush', 'fullHouse', 'quads', 'straightFlush'];

export interface HandValue {
  score: number;
  category: HandCategory;
  ranks: number[];
  cards: number[];
}

export const rankOf = (card: number): number => card % 13;
export const suitOf = (card: number): Suit => SUITS[Math.floor(card / 13)] ?? 'spades';
export const rankLabel = (card: number): string => RANK_LABELS[rankOf(card)] ?? '?';
export const cardName = (card: number): string => `${(RANK_NAMES[rankOf(card)] ?? '').replace(/^./, (first) => first.toUpperCase())} of ${suitOf(card)}`;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const single = (rank: number): string => RANK_NAMES[rank] ?? '';
const plural = (rank: number): string => RANK_PLURALS[rank] ?? '';

function straightHigh(ranks: readonly number[]): number {
  const present = new Set(ranks);
  for (let high = ACE; high >= 4; high--) {
    if ([0, 1, 2, 3, 4].every((step) => present.has(high - step))) return high;
  }
  return WHEEL.every((rank) => present.has(rank)) ? 3 : -1;
}

function evaluateFive(cards: readonly number[]): HandValue {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const flush = cards.every((card) => suitOf(card) === suitOf(cards[0] ?? 0));
  const high = new Set(ranks).size === 5 ? straightHigh(ranks) : -1;
  const counts = new Map<number, number>();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map(([, count]) => count).join('');
  const grouped = groups.map(([rank]) => rank);
  let category: HandCategory;
  let order: number[];
  if (high >= 0 && flush) [category, order] = ['straightFlush', [high]];
  else if (shape === '41') [category, order] = ['quads', grouped];
  else if (shape === '32') [category, order] = ['fullHouse', grouped];
  else if (flush) [category, order] = ['flush', ranks];
  else if (high >= 0) [category, order] = ['straight', [high]];
  else if (shape === '311') [category, order] = ['trips', grouped];
  else if (shape === '221') [category, order] = ['twoPair', grouped];
  else if (shape === '2111') [category, order] = ['pair', grouped];
  else [category, order] = ['high', ranks];
  let score = CATEGORIES.indexOf(category);
  for (let i = 0; i < 5; i++) score = score * 13 + (order[i] ?? 0);
  return { score, category, ranks: order, cards: [...cards] };
}

export function bestHand(cards: readonly number[]): HandValue | null {
  if (cards.length < 5) return null;
  let best: HandValue | null = null;
  const pick = (start: number, chosen: number[]): void => {
    if (chosen.length === 5) {
      const value = evaluateFive(chosen);
      if (!best || value.score > best.score) best = value;
      return;
    }
    for (let i = start; i <= cards.length - (5 - chosen.length); i++) pick(i + 1, [...chosen, cards[i] ?? 0]);
  };
  pick(0, []);
  return best;
}

export function handName(value: HandValue): string {
  const [a = 0, b = 0] = value.ranks;
  switch (value.category) {
    case 'straightFlush':
      return a === ACE ? 'Royal flush' : `Straight flush, ${single(a)} high`;
    case 'quads':
      return `Four of a kind, ${plural(a)}`;
    case 'fullHouse':
      return `Full house, ${plural(a)} full of ${plural(b)}`;
    case 'flush':
      return `Flush, ${single(a)} high`;
    case 'straight':
      return `Straight, ${single(a)} high`;
    case 'trips':
      return `Three of a kind, ${plural(a)}`;
    case 'twoPair':
      return `Two pair, ${plural(a)} and ${plural(b)}`;
    case 'pair':
      return `Pair of ${plural(a)}`;
    default:
      return `High card, ${single(a)}`;
  }
}

export function handPhrase(name: string): string {
  const lower = `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  if (lower.startsWith('high card, ')) return `${lower.slice('high card, '.length)} high`;
  return /^(pair|straight|flush|full house|royal flush)/.test(lower) ? `a ${lower}` : lower;
}

export function shortHandName(value: HandValue): string {
  const [a = 0] = value.ranks;
  switch (value.category) {
    case 'straightFlush':
      return a === ACE ? 'Royal flush' : 'Straight flush';
    case 'quads':
      return `Four ${plural(a)}`;
    case 'fullHouse':
      return 'Full house';
    case 'flush':
      return 'Flush';
    case 'straight':
      return 'Straight';
    case 'trips':
      return `Three ${plural(a)}`;
    case 'twoPair':
      return 'Two pair';
    case 'pair':
      return `Pair of ${plural(a)}`;
    default:
      return `${capitalize(single(a))} high`;
  }
}

const KICKERS_FROM: Record<HandCategory, number> = {
  high: 1,
  flush: 1,
  pair: 1,
  twoPair: 2,
  trips: 1,
  quads: 1,
  straight: 9,
  fullHouse: 9,
  straightFlush: 9,
};

export function kickerNote(winner: HandValue, loser: HandValue): string {
  if (winner.category !== loser.category) return '';
  for (let i = 0; i < 5; i++) {
    const mine = winner.ranks[i];
    const theirs = loser.ranks[i];
    if (mine === undefined || theirs === undefined || mine === theirs) continue;
    return i >= KICKERS_FROM[winner.category] ? `${capitalize(single(mine))} kicker` : '';
  }
  return '';
}

export function startingHandName(first: number, second: number): string {
  const [high, low] = rankOf(first) >= rankOf(second) ? [first, second] : [second, first];
  if (rankOf(high) === rankOf(low)) return `Pocket ${plural(rankOf(high))}`;
  const suited = suitOf(high) === suitOf(low) ? 'suited' : 'offsuit';
  return `${capitalize(single(rankOf(high)))}-${single(rankOf(low))} ${suited}`;
}

export function drawNote(hole: readonly number[], board: readonly number[]): string {
  if (board.length < 3 || board.length > 4) return '';
  const all = [...hole, ...board];
  const made = bestHand(all);
  const notes: string[] = [];
  if (made && CATEGORIES.indexOf(made.category) < CATEGORIES.indexOf('flush')) {
    const flushDraw = SUITS.some(
      (suit) => all.filter((card) => suitOf(card) === suit).length === 4 && hole.some((card) => suitOf(card) === suit),
    );
    if (flushDraw) notes.push('Flush draw');
  }
  if (made && CATEGORIES.indexOf(made.category) < CATEGORIES.indexOf('straight')) {
    const ranks = all.map(rankOf);
    const outs = new Set<number>();
    for (let rank = 0; rank < 13; rank++) {
      if (ranks.includes(rank)) continue;
      const high = straightHigh([...ranks, rank]);
      if (high < 0) continue;
      const window = high === 3 ? WHEEL : [0, 1, 2, 3, 4].map((step) => high - step);
      if (hole.some((card) => window.includes(rankOf(card)))) outs.add(rank);
    }
    if (outs.size >= 2) notes.push('Straight draw');
    else if (outs.size === 1) notes.push('Gutshot');
  }
  return notes.join(', ');
}
