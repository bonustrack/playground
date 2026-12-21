import { translate } from '../language';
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
export const cardName = (card: number): string => translate('{0} of {1}', capitalize(single(rankOf(card))), translate(suitOf(card)));

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const single = (rank: number): string => translate(RANK_NAMES[rank] ?? '');
const plural = (rank: number): string => translate(RANK_PLURALS[rank] ?? '');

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

interface ScoreTables {
  count: Uint8Array;
  high: Int8Array;
  straight: Int8Array;
  top2: Int32Array;
  top3: Int32Array;
  top5: Int32Array;
}

let scoreTables: ScoreTables | null = null;

function buildScoreTables(): ScoreTables {
  const size = 1 << 13;
  const tables: ScoreTables = {
    count: new Uint8Array(size),
    high: new Int8Array(size),
    straight: new Int8Array(size),
    top2: new Int32Array(size),
    top3: new Int32Array(size),
    top5: new Int32Array(size),
  };
  for (let mask = 0; mask < size; mask++) {
    const ranks: number[] = [];
    for (let rank = ACE; rank >= 0; rank--) if (mask & (1 << rank)) ranks.push(rank);
    const digits = (take: number): number => {
      let value = 0;
      for (let i = 0; i < take; i++) value = value * 13 + (ranks[i] ?? 0);
      return value;
    };
    tables.count[mask] = ranks.length;
    tables.high[mask] = ranks[0] ?? -1;
    tables.straight[mask] = straightHigh(ranks);
    tables.top2[mask] = digits(2);
    tables.top3[mask] = digits(3);
    tables.top5[mask] = digits(5);
  }
  return tables;
}

const at = (table: Int8Array | Int32Array | Uint8Array, mask: number): number => table[mask] ?? -1;
const B1 = 13;
const B2 = 13 ** 2;
const B3 = 13 ** 3;
const B4 = 13 ** 4;
const B5 = 13 ** 5;

export const MASKS = 8;

export function addCard(masks: Int32Array, card: number): void {
  const bit = 1 << card % 13;
  const suit = (card / 13) | 0;
  masks[suit] = (masks[suit] ?? 0) | bit;
  const layer = !((masks[4] ?? 0) & bit) ? 4 : !((masks[5] ?? 0) & bit) ? 5 : !((masks[6] ?? 0) & bit) ? 6 : 7;
  masks[layer] = (masks[layer] ?? 0) | bit;
}

function classify(s0: number, s1: number, s2: number, s3: number, m1: number, m2: number, m3: number, m4: number): number {
  const { count, high, straight, top2, top3, top5 } = scoreTables ?? (scoreTables = buildScoreTables());
  const flush = at(count, s0) >= 5 ? s0 : at(count, s1) >= 5 ? s1 : at(count, s2) >= 5 ? s2 : at(count, s3) >= 5 ? s3 : 0;
  if (flush) {
    const top = at(straight, flush);
    if (top >= 0) return 8 * B5 + top * B4;
  }
  if (m4) {
    const quad = at(high, m4);
    return 7 * B5 + quad * B4 + at(high, m1 & ~(1 << quad)) * B3;
  }
  const trips = at(high, m3);
  if (trips >= 0) {
    const pair = at(high, m2 & ~(1 << trips));
    if (pair >= 0) return 6 * B5 + trips * B4 + pair * B3;
  }
  if (flush) return 5 * B5 + at(top5, flush);
  const run = at(straight, m1);
  if (run >= 0) return 4 * B5 + run * B4;
  if (trips >= 0) return 3 * B5 + trips * B4 + at(top2, m1 & ~(1 << trips)) * B2;
  const pair = at(high, m2);
  if (pair < 0) return at(top5, m1);
  const second = at(high, m2 & ~(1 << pair));
  if (second >= 0) return 2 * B5 + pair * B4 + second * B3 + at(high, m1 & ~(1 << pair) & ~(1 << second)) * B2;
  return B5 + pair * B4 + at(top3, m1 & ~(1 << pair)) * B1;
}

export function scoreWith(base: Int32Array, first: number, second: number): number {
  let s0 = base[0] ?? 0;
  let s1 = base[1] ?? 0;
  let s2 = base[2] ?? 0;
  let s3 = base[3] ?? 0;
  let m1 = base[4] ?? 0;
  let m2 = base[5] ?? 0;
  let m3 = base[6] ?? 0;
  let m4 = base[7] ?? 0;
  for (let i = 0; i < 2; i++) {
    const card = i === 0 ? first : second;
    const bit = 1 << card % 13;
    if (card < 13) s0 |= bit;
    else if (card < 26) s1 |= bit;
    else if (card < 39) s2 |= bit;
    else s3 |= bit;
    if (!(m1 & bit)) m1 |= bit;
    else if (!(m2 & bit)) m2 |= bit;
    else if (!(m3 & bit)) m3 |= bit;
    else m4 |= bit;
  }
  return classify(s0, s1, s2, s3, m1, m2, m3, m4);
}

export function handScore(cards: Int32Array, length = cards.length): number {
  const masks = new Int32Array(MASKS);
  for (let i = 0; i < length - 2; i++) addCard(masks, cards[i] ?? 0);
  return scoreWith(masks, cards[length - 2] ?? 0, cards[length - 1] ?? 0);
}

export function handName(value: HandValue): string {
  const [a = 0, b = 0] = value.ranks;
  switch (value.category) {
    case 'straightFlush':
      return a === ACE ? translate('Royal flush') : translate('Straight flush, {0} high', single(a));
    case 'quads':
      return translate('Four of a kind, {0}', plural(a));
    case 'fullHouse':
      return translate('Full house, {0} full of {1}', plural(a), plural(b));
    case 'flush':
      return translate('Flush, {0} high', single(a));
    case 'straight':
      return translate('Straight, {0} high', single(a));
    case 'trips':
      return translate('Three of a kind, {0}', plural(a));
    case 'twoPair':
      return translate('Two pair, {0} and {1}', plural(a), plural(b));
    case 'pair':
      return translate('Pair of {0}', plural(a));
    default:
      return translate('High card, {0}', single(a));
  }
}

export function handPhrase(name: string): string {
  const lower = `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  if (lower.startsWith('high card, ')) return translate('{0} high', lower.slice('high card, '.length));
  return /^(pair|straight|flush|full house|royal flush)/.test(lower) ? `a ${lower}` : lower;
}

export function shortHandName(value: HandValue): string {
  const [a = 0] = value.ranks;
  switch (value.category) {
    case 'straightFlush':
      return a === ACE ? translate('Royal flush') : translate('Straight flush');
    case 'quads':
      return translate('Four {0}', plural(a));
    case 'fullHouse':
      return translate('Full house');
    case 'flush':
      return translate('Flush');
    case 'straight':
      return translate('Straight');
    case 'trips':
      return translate('Three {0}', plural(a));
    case 'twoPair':
      return translate('Two pair');
    case 'pair':
      return translate('Pair of {0}', plural(a));
    default:
      return translate('{0} high', capitalize(single(a)));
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
    return i >= KICKERS_FROM[winner.category] ? translate('{0} kicker', capitalize(single(mine))) : '';
  }
  return '';
}

export function startingHandName(first: number, second: number): string {
  const [high, low] = rankOf(first) >= rankOf(second) ? [first, second] : [second, first];
  if (rankOf(high) === rankOf(low)) return translate('Pocket {0}', plural(rankOf(high)));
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
    if (flushDraw) notes.push(translate('Flush draw'));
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
    if (outs.size >= 2) notes.push(translate('Straight draw'));
    else if (outs.size === 1) notes.push(translate('Gutshot'));
  }
  return notes.join(', ');
}
