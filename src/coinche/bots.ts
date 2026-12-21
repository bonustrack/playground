import { translate } from '../language';
import {
  BID_STEP,
  CAPOT,
  DECK,
  HAND_SIZE,
  MAX_BID,
  SEATS,
  SUITS,
  announcesBelote,
  beats,
  bestIndex,
  callOptions,
  cardPoints,
  infer,
  legalCards,
  partnerOf,
  power,
  suitIndex,
  teamOf,
  trumpSuit,
  type Action,
  type Call,
  type Game,
  type Settings,
  type Trump,
} from './rules';

export type BotLevel = 1 | 2 | 3;

export const BOT_LEVELS: readonly BotLevel[] = [1, 2, 3];

export const BOT_PROFILES: Record<BotLevel, { name: string; detail: string; think: [number, number] }> = {
  1: { get name() { return translate('Easy'); }, get detail() { return translate('Knows the rules, bids rarely, plays loosely'); }, think: [700, 1400] },
  2: { get name() { return translate('Normal'); }, get detail() { return translate('Bids its hand, wins tricks cheaply, feeds its partner'); }, think: [600, 1200] },
  3: { get name() { return translate('Hard'); }, get detail() { return translate('Counts every card, reads voids, coinches weak contracts'); }, think: [500, 1000] },
};

const JACK = 9;
const NINE = 7;
const TEN = 8;
const QUEEN = 10;
const KING = 11;
const ACE = 12;
const SUIT_COUNT = SUITS.length;

const floorBid = (value: number): number => Math.floor(value / BID_STEP) * BID_STEP;
const ofSuit = (cards: readonly number[], suit: number): number[] => cards.filter((card) => suitIndex(card) === suit);
const holds = (cards: readonly number[], suit: number, rank: number): boolean => cards.includes(suit * 13 + rank);

function pick<T>(items: readonly T[], score: (item: T) => number, best: 'max' | 'min'): T {
  let chosen = items[0] as T;
  let top = score(chosen);
  for (const item of items) {
    const value = score(item);
    if (best === 'max' ? value > top : value < top) [chosen, top] = [item, value];
  }
  return chosen;
}

function trumpTricks(hand: readonly number[], suit: number): number {
  const count = ofSuit(hand, suit).length;
  const jack = holds(hand, suit, JACK);
  const nine = holds(hand, suit, NINE);
  const ace = holds(hand, suit, ACE);
  const ten = holds(hand, suit, TEN);
  let tricks = jack ? 1 : 0;
  if (nine) tricks += jack ? 0.95 : count >= 3 ? 0.6 : count === 2 ? 0.35 : 0.1;
  if (ace) tricks += jack && nine ? 0.9 : count >= 3 ? 0.5 : 0.25;
  if (ten) tricks += jack && nine && ace ? 0.85 : count >= 4 ? 0.35 : 0.1;
  const honours = [jack, nine, ace, ten].filter(Boolean).length;
  return tricks + Math.max(0, count - Math.max(honours, 3)) * 0.6;
}

function sideTricks(hand: readonly number[], trump: number, trumps: number): number {
  let tricks = 0;
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    if (suit === trump) continue;
    const length = ofSuit(hand, suit).length;
    const ace = holds(hand, suit, ACE);
    const ten = holds(hand, suit, TEN);
    if (ace) tricks += length >= 5 ? 0.7 : 0.9;
    if (ten) tricks += ace ? (length <= 3 ? 0.65 : 0.45) : holds(hand, suit, KING) ? 0.25 : length >= 2 ? 0.1 : 0;
    if (trumps >= 3 && length === 0) tricks += 0.55;
    else if (trumps >= 3 && length === 1 && !ace) tricks += 0.25;
  }
  return tricks;
}

function noTrumpTricks(hand: readonly number[]): number {
  let tricks = 0;
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    const length = ofSuit(hand, suit).length;
    const ace = holds(hand, suit, ACE);
    const ten = holds(hand, suit, TEN);
    if (ace) tricks += 1;
    if (ace && ten) tricks += 0.9;
    if (ace && ten && holds(hand, suit, KING)) tricks += 0.6;
    if (ace && ten) tricks += Math.max(0, length - 3) * 0.5;
    if (!ace && ten && length >= 2) tricks += 0.2;
  }
  return tricks;
}

function allTrumpTricks(hand: readonly number[]): number {
  let tricks = 0;
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    const length = ofSuit(hand, suit).length;
    const jack = holds(hand, suit, JACK);
    const nine = holds(hand, suit, NINE);
    if (jack) tricks += 1;
    if (nine) tricks += jack ? 0.95 : length >= 2 ? 0.4 : 0.1;
    if (jack && nine && holds(hand, suit, ACE)) tricks += 0.6;
    if (jack) tricks += Math.max(0, length - 3) * 0.4;
  }
  return tricks;
}

function beloteCount(hand: readonly number[], trump: Trump): number {
  if (trump === 'none') return 0;
  const suits = trump === 'all' ? [0, 1, 2, 3] : [trumpSuit(trump)];
  return suits.filter((suit) => holds(hand, suit, KING) && holds(hand, suit, QUEEN)).length;
}

function estimate(hand: readonly number[], trump: Trump, cfg: Settings): number {
  const belote = cfg.beloteCounts ? beloteCount(hand, trump) * 20 : 0;
  if (trump === 'none') return Math.round(noTrumpTricks(hand) * 24 + 12);
  if (trump === 'all') return Math.round(allTrumpTricks(hand) * 21 + 14 + belote);
  const suit = trumpSuit(trump);
  const tricks = trumpTricks(hand, suit) + sideTricks(hand, suit, ofSuit(hand, suit).length);
  return Math.round(tricks * 22 + 16 + belote);
}

function support(hand: readonly number[], trump: Trump, cfg: Settings): number {
  const belote = cfg.beloteCounts ? beloteCount(hand, trump) * 20 : 0;
  if (trump === 'none') return Math.min(50, noTrumpTricks(hand) * 14);
  if (trump === 'all') return Math.min(50, allTrumpTricks(hand) * 14 + belote);
  const suit = trumpSuit(trump);
  const trumps = ofSuit(hand, suit).length;
  let value = belote;
  if (holds(hand, suit, JACK)) value += 20;
  if (holds(hand, suit, NINE)) value += 10;
  if (trumps >= 3) value += 10;
  for (let other = 0; other < SUIT_COUNT; other++) {
    if (other === suit) continue;
    if (holds(hand, other, ACE)) value += 10;
    if (trumps >= 2 && ofSuit(hand, other).length === 0) value += 5;
  }
  return Math.min(50, value);
}

function coincheScore(hand: readonly number[], trump: Trump, points: number): number {
  const level = (points - 100) / 40;
  let score = 0;
  for (let suit = 0; suit < SUIT_COUNT; suit++) {
    const length = ofSuit(hand, suit).length;
    if (trump === 'none') score += (holds(hand, suit, ACE) ? 1.3 : 0) + (holds(hand, suit, ACE) && holds(hand, suit, TEN) ? 0.7 : 0);
    else if (trump === 'all') score += (holds(hand, suit, JACK) ? 1.3 : 0) + (holds(hand, suit, JACK) && holds(hand, suit, NINE) ? 0.7 : 0);
    else if (suit === trumpSuit(trump)) score += length * 1.2 + (holds(hand, suit, JACK) ? 1 : 0) + (holds(hand, suit, NINE) ? 0.7 : 0);
    else if (holds(hand, suit, ACE)) score += 0.2;
  }
  return score + level;
}

function bestBidFor(game: Game, seat: number, trump: Trump, hand: readonly number[], level: BotLevel): number {
  const own = estimate(hand, trump, game.cfg);
  if (level === 1) return own;
  const shown = (who: number): number =>
    game.calls.reduce(
      (top, call) => (call.kind === 'bid' && call.seat === who && call.trump === trump ? Math.max(top, call.points) : top),
      0,
    );
  const mine = shown(seat);
  const partner = shown(partnerOf(seat));
  if (partner > 0 && mine === 0) return Math.max(own, partner + support(hand, trump, game.cfg));
  if (partner > mine && mine > 0) return Math.max(own, partner + Math.max(0, own - mine));
  return own;
}

function botCall(game: Game, seat: number, level: BotLevel, random: () => number): Call {
  const pass: Call = { kind: 'pass', seat };
  const options = callOptions(game, seat);
  const hand = game.hands[seat] ?? [];
  const contract = game.contract;
  if (options.surcoinche) {
    return level >= 2 && contract && bestBidFor(game, seat, contract.trump, hand, level) >= contract.points + 30
      ? { kind: 'surcoinche', seat }
      : pass;
  }
  if (options.bids.length === 0 && !options.coinche) return pass;
  const noise = level === 1 ? (random() - 0.5) * 20 : 0;
  const values = options.trumps.map((trump) => ({ trump, value: bestBidFor(game, seat, trump, hand, level) + noise }));
  const best = values.length > 0 ? pick(values, (entry) => entry.value, 'max') : null;
  const ours = contract !== null && teamOf(contract.seat) === teamOf(seat);
  if (options.coinche && contract && level >= 2) {
    const outbid = best && best.value >= contract.points + 20;
    if (!outbid && coincheScore(hand, contract.trump, contract.points) >= (level === 3 ? 4.4 : 4.7)) return { kind: 'coinche', seat };
  }
  if (!best) return pass;
  if (level === 1 && (contract !== null || best.value < 95)) return pass;
  const floor = contract ? contract.points + BID_STEP : 0;
  if (ours && contract) {
    const same = values.find((entry) => entry.trump === contract.trump);
    const raise = same ? floorBid(same.value) : 0;
    if (raise >= floor && raise <= MAX_BID) return { kind: 'bid', seat, points: raise, trump: contract.trump };
    if (best.trump !== contract.trump && best.value >= contract.points + 30 && floorBid(best.value) <= MAX_BID)
      return { kind: 'bid', seat, points: floorBid(best.value), trump: best.trump };
    return pass;
  }
  if (level >= 2 && best.value >= 200 && options.bids.includes(CAPOT)) return { kind: 'bid', seat, points: CAPOT, trump: best.trump };
  const points = Math.min(MAX_BID, floorBid(best.value));
  return options.bids.includes(points) && points >= floor ? { kind: 'bid', seat, points, trump: best.trump } : pass;
}

interface Sight {
  game: Game;
  seat: number;
  level: BotLevel;
  hand: number[];
  trump: Trump;
  suit: number;
  unseen: number[];
  top: number[][] | null;
  left: number[];
}

function sight(game: Game, seat: number, level: BotLevel): Sight {
  const hand = game.hands[seat] ?? [];
  const trump = game.contract?.trump ?? 'none';
  const gone = new Set<number>(game.trick.map((play) => play.card));
  const left = Array.from({ length: SEATS }, () => HAND_SIZE);
  for (const play of [...game.tricks.flatMap((trick) => trick.plays), ...game.trick]) left[play.seat] = (left[play.seat] ?? 0) - 1;
  for (const trick of game.tricks) for (const play of trick.plays) if (level >= 3) gone.add(play.card);
  const unseen = DECK.filter((card) => !gone.has(card) && !hand.includes(card));
  return { game, seat, level, hand, trump, suit: trumpSuit(trump), unseen, top: level >= 3 ? infer(game).top : null, left };
}

const sideTrump = (view: Sight, card: number): boolean => view.suit >= 0 && suitIndex(card) === view.suit;

function couldHold(view: Sight, seat: number, card: number): boolean {
  return !view.top || power(card, view.trump) <= (view.top[seat]?.[suitIndex(card)] ?? 7);
}

function isMaster(view: Sight, card: number): boolean {
  return view.unseen.every((other) => suitIndex(other) !== suitIndex(card) || power(other, view.trump) < power(card, view.trump));
}

function threat(view: Sight, seat: number, best: number, led: number): number {
  const pool = view.unseen.filter((card) => couldHold(view, seat, card));
  if (pool.length === 0 || (view.left[seat] ?? 0) <= 0) return 0;
  const share = Math.min(1, (view.left[seat] ?? 0) / Math.max(1, view.unseen.length));
  const any = (count: number): number => 1 - (1 - share) ** count;
  const ledCards = pool.filter((card) => suitIndex(card) === led);
  const known = view.top !== null && (view.top[seat]?.[led] ?? 7) < 0;
  const empty = known || ledCards.length === 0 ? 1 : (1 - share) ** ledCards.length;
  let risk = known ? 0 : any(ledCards.filter((card) => beats(card, best, led, view.trump)).length);
  if (view.suit >= 0 && led !== view.suit) {
    const ruffs = pool.filter((card) => suitIndex(card) === view.suit && beats(card, best, led, view.trump)).length;
    risk = 1 - (1 - risk) * (1 - empty * any(ruffs));
  }
  return risk;
}

function after(view: Sight): number[] {
  const played = view.game.trick.length;
  return Array.from({ length: SEATS - 1 - played }, (_, step) => (view.seat + step + 1) % SEATS);
}

function danger(view: Sight, card: number, led: number, seats: readonly number[]): number {
  const safe = seats
    .filter((seat) => teamOf(seat) !== teamOf(view.seat))
    .reduce((keep, seat) => keep * (1 - threat(view, seat, card, led)), 1);
  return 1 - safe;
}

function guardsTen(view: Sight, card: number): boolean {
  const suit = suitIndex(card);
  const ten = suit * 13 + TEN;
  return card !== ten && view.hand.includes(ten) && !view.hand.includes(suit * 13 + ACE) && view.unseen.includes(suit * 13 + ACE)
    ? ofSuit(view.hand, suit).length <= 2
    : false;
}

function dumpCost(view: Sight, card: number): number {
  let cost = cardPoints(card, view.trump);
  if (sideTrump(view, card)) cost += 15 + power(card, view.trump) * 4;
  if (isMaster(view, card)) cost += 12;
  if (guardsTen(view, card)) cost += 6;
  const trumps = view.suit >= 0 ? ofSuit(view.hand, view.suit).length : 0;
  if (!sideTrump(view, card) && trumps > 0 && ofSuit(view.hand, suitIndex(card)).length === 1) cost -= 2;
  return cost;
}

function chargeValue(view: Sight, card: number, led: number): number {
  let value = cardPoints(card, view.trump);
  if (sideTrump(view, card)) value -= led === view.suit ? power(card, view.trump) * 2.5 : 40 + power(card, view.trump) * 5;
  else if (isMaster(view, card) && suitIndex(card) !== led) value -= 12;
  return value;
}

const winCost = (view: Sight, card: number): number =>
  (sideTrump(view, card) ? 20 : 0) + power(card, view.trump) + cardPoints(card, view.trump) * 0.1;

function follow(view: Sight, legal: readonly number[]): number {
  const trick = view.game.trick;
  const cards = trick.map((play) => play.card);
  const led = suitIndex(cards[0] ?? 0);
  const index = bestIndex(cards, view.trump);
  const best = cards[index] ?? 0;
  const winner = trick[index]?.seat ?? 0;
  const seats = after(view);
  const points = cards.reduce((sum, card) => sum + cardPoints(card, view.trump), 0);
  const winners = legal.filter((card) => beats(card, best, led, view.trump));
  if (teamOf(winner) === teamOf(view.seat)) {
    const keep = legal.filter((card) => !winners.includes(card));
    if (keep.length === 0) return pick(legal, (card) => power(card, view.trump), 'min');
    if (danger(view, best, led, seats) < 0.35) return pick(keep, (card) => chargeValue(view, card, led), 'max');
    const rescue = winners.filter((card) => danger(view, card, led, seats) < 0.2 && !sideTrump(view, card));
    if (points >= 10 && rescue.length > 0) return pick(rescue, (card) => winCost(view, card), 'min');
    return pick(keep, (card) => dumpCost(view, card), 'min');
  }
  if (winners.length > 0) {
    if (seats.length === 0) return pick(winners, (card) => winCost(view, card), 'min');
    const safe = winners.filter((card) => danger(view, card, led, seats) < 0.3);
    if (safe.length > 0) return pick(safe, (card) => winCost(view, card), 'min');
    const strongest = pick(winners, (card) => (sideTrump(view, card) ? 10 : 0) + power(card, view.trump), 'max');
    const risk = danger(view, strongest, led, seats);
    const partnerLater = seats.includes(partnerOf(view.seat));
    if (!partnerLater && points + cardPoints(strongest, view.trump) >= 10 && risk < 0.65) return strongest;
    if (partnerLater && points >= 15 && risk < 0.5) return strongest;
  }
  return pick(legal, (card) => dumpCost(view, card), 'min');
}

function leadCost(view: Sight, card: number, bidders: boolean): number {
  const suit = suitIndex(card);
  let cost = cardPoints(card, view.trump) * 1.5;
  if (sideTrump(view, card)) cost += (bidders ? 8 : 30) + power(card, view.trump) * 3;
  if (card % 13 === TEN && !view.hand.includes(suit * 13 + ACE) && view.unseen.includes(suit * 13 + ACE)) cost += 20;
  if (isMaster(view, card)) cost += 15;
  const trumps = view.suit >= 0 ? ofSuit(view.hand, view.suit).length : 0;
  if (!bidders && !sideTrump(view, card) && trumps > 0 && ofSuit(view.hand, suit).length === 1) cost -= 4;
  if (view.trump === 'none') cost -= ofSuit(view.hand, suit).length;
  if (view.top && view.suit >= 0 && suit !== view.suit) {
    const voidIn = (seat: number): boolean => (view.top?.[seat]?.[suit] ?? 7) < 0 && (view.top?.[seat]?.[view.suit] ?? 7) >= 0;
    const partner = partnerOf(view.seat);
    if (voidIn((view.seat + 1) % SEATS) || voidIn((view.seat + 3) % SEATS)) cost += 10;
    if (voidIn(partner) && view.unseen.some((other) => suitIndex(other) === view.suit && couldHold(view, partner, other))) cost -= 8;
  }
  return cost;
}

function lead(view: Sight, legal: readonly number[]): number {
  const contract = view.game.contract;
  const bidders = contract !== null && teamOf(contract.seat) === teamOf(view.seat);
  const opponents = [(view.seat + 1) % SEATS, (view.seat + 3) % SEATS];
  if (view.suit >= 0 && bidders) {
    const trumps = ofSuit(view.hand, view.suit);
    const theirs = opponents.some((seat) =>
      view.unseen.some((card) => suitIndex(card) === view.suit && couldHold(view, seat, card) && (view.left[seat] ?? 0) > 0),
    );
    if (theirs && trumps.length > 0) {
      const masters = trumps.filter((card) => isMaster(view, card));
      if (masters.length > 0) return pick(masters, (card) => power(card, view.trump), 'max');
      if (contract?.seat === view.seat && trumps.length >= 3) return pick(trumps, (card) => power(card, view.trump), 'min');
    }
  }
  const masters = legal.filter((card) => !sideTrump(view, card) && isMaster(view, card));
  const cashable = masters.filter((card) => danger(view, card, suitIndex(card), opponents) < 0.35);
  if (cashable.length > 0) return pick(cashable, (card) => power(card, view.trump) * 2 + cardPoints(card, view.trump) * 0.1, 'max');
  return pick(legal, (card) => leadCost(view, card, bidders), 'min');
}

function botPlay(game: Game, seat: number, level: BotLevel, random: () => number): number | null {
  const legal = legalCards(game, seat);
  if (legal.length <= 1) return legal[0] ?? null;
  if (level === 1 && random() < 0.7) return legal[Math.floor(random() * legal.length)] ?? null;
  const view = sight(game, seat, level);
  return game.trick.length === 0 ? lead(view, legal) : follow(view, legal);
}

export function botAction(game: Game, seat: number, level: BotLevel, random: () => number): Action | null {
  if (game.turn !== seat) return null;
  if (game.phase === 'bidding') return botCall(game, seat, level, random);
  if (game.phase !== 'playing') return null;
  const card = botPlay(game, seat, level, random);
  if (card === null) return null;
  return announcesBelote(game, seat, card) ? { kind: 'play', seat, card, belote: true } : { kind: 'play', seat, card };
}
