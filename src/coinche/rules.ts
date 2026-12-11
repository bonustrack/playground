export const SEATS = 4;
export const HAND_SIZE = 8;
export const TRICKS = 8;
export const MIN_BID = 80;
export const MAX_BID = 160;
export const BID_STEP = 10;
export const CAPOT = 250;
export const GENERALE = 500;
export const CARD_TOTAL = 152;
export const LAST_TRICK = 10;
export const TOTAL = CARD_TOTAL + LAST_TRICK;
export const BELOTE = 20;
export const FAILED_BASE = 160;
export const CAPOT_POINTS = 250;

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];
export type Trump = Suit | 'none' | 'all';
export const TRUMPS: readonly Trump[] = [...SUITS, 'none', 'all'];
export type Team = 0 | 1;
export type Coinche = 0 | 1 | 2;
export type Phase = 'bidding' | 'playing' | 'done' | 'over';
export type Say = 'belote' | 'rebelote' | null;
export type Problem =
  | 'phase'
  | 'turn'
  | 'action'
  | 'value'
  | 'trump'
  | 'low'
  | 'closed'
  | 'coinche'
  | 'surcoinche'
  | 'card'
  | 'held'
  | 'follow'
  | 'ruff'
  | 'overtrump';

export interface Settings {
  sansAtout: boolean;
  toutAtout: boolean;
  generale: boolean;
  partnerTrump: boolean;
  scoring: 'made' | 'bid';
  beloteCounts: boolean;
  goal: 'points' | 'hands';
  target: number;
  hands: number;
  deal: '332' | '323';
}

export const DEFAULT_SETTINGS: Settings = {
  sansAtout: false,
  toutAtout: false,
  generale: false,
  partnerTrump: false,
  scoring: 'made',
  beloteCounts: true,
  goal: 'points',
  target: 1000,
  hands: 8,
  deal: '332',
};

export const TARGET_CHOICES = [1000, 2000] as const;
export const HAND_CHOICES = [4, 8, 12, 16] as const;

export interface Contract {
  seat: number;
  points: number;
  trump: Trump;
  coinche: Coinche;
}

export type Call =
  | { kind: 'bid'; seat: number; points: number; trump: Trump }
  | { kind: 'pass'; seat: number }
  | { kind: 'coinche'; seat: number }
  | { kind: 'surcoinche'; seat: number };

export type Action = Call | { kind: 'play'; seat: number; card: number; belote?: boolean };

export interface Play {
  seat: number;
  card: number;
  say: Say;
}

export interface Trick {
  lead: number;
  plays: Play[];
  winner: number;
  points: number;
}

export interface HandResult {
  dealer: number;
  contract: Contract | null;
  points: [number, number];
  tricks: [number, number];
  belote: [number, number];
  made: boolean | null;
  capot: Team | null;
  score: [number, number];
}

export interface Game {
  cfg: Settings;
  phase: Phase;
  dealer: number;
  deals: number;
  played: number;
  turn: number;
  hands: (number[] | null)[];
  calls: Call[];
  contract: Contract | null;
  passes: number;
  trick: Play[];
  tricks: Trick[];
  belote: number[];
  result: HandResult | null;
  scores: [number, number];
  history: HandResult[];
  winner: Team | null;
}

export interface CallOptions {
  pass: boolean;
  bids: number[];
  trumps: Trump[];
  coinche: boolean;
  surcoinche: boolean;
}

export interface Knowledge {
  top: number[][];
}

const RANK_LABELS: Record<number, string> = { 5: '7', 6: '8', 7: '9', 8: '10', 9: 'J', 10: 'Q', 11: 'K', 12: 'A' };
const PLAIN_ORDER = [5, 6, 7, 9, 10, 11, 8, 12];
const TRUMP_ORDER = [5, 6, 10, 11, 8, 12, 7, 9];
const PLAIN_POINTS: Record<number, number> = { 12: 11, 8: 10, 11: 4, 10: 3, 9: 2 };
const TRUMP_POINTS: Record<number, number> = { 9: 20, 7: 14, 12: 11, 8: 10, 11: 4, 10: 3 };
const NO_TRUMP_POINTS: Record<number, number> = { 12: 19, 8: 10, 11: 4, 10: 3, 9: 2 };
const ALL_TRUMP_POINTS: Record<number, number> = { 9: 14, 7: 9, 12: 6, 8: 5, 11: 3, 10: 1 };
const QUEEN = 10;
const KING = 11;

export const DECK: readonly number[] = SUITS.flatMap((_, suit) => PLAIN_ORDER.map((rank) => suit * 13 + rank)).sort((a, b) => a - b);

export const rankOf = (card: number): number => card % 13;
export const suitIndex = (card: number): number => Math.floor(card / 13);
export const suitOf = (card: number): Suit => SUITS[suitIndex(card)] ?? 'spades';
export const rankLabel = (card: number): string => RANK_LABELS[rankOf(card)] ?? '?';
export const isCard = (value: unknown): value is number => typeof value === 'number' && DECK.includes(value);
export const nextSeat = (seat: number): number => (seat + 1) % SEATS;
export const partnerOf = (seat: number): number => (seat + 2) % SEATS;
export const teamOf = (seat: number): Team => (seat % 2) as Team;
export const trumpSuit = (trump: Trump): number => SUITS.indexOf(trump as Suit);

export function isTrump(card: number, trump: Trump): boolean {
  return trump === 'all' || suitIndex(card) === trumpSuit(trump);
}

export function power(card: number, trump: Trump): number {
  return (isTrump(card, trump) ? TRUMP_ORDER : PLAIN_ORDER).indexOf(rankOf(card));
}

export function cardPoints(card: number, trump: Trump): number {
  const table =
    trump === 'all' ? ALL_TRUMP_POINTS : trump === 'none' ? NO_TRUMP_POINTS : isTrump(card, trump) ? TRUMP_POINTS : PLAIN_POINTS;
  return table[rankOf(card)] ?? 0;
}

export function bidLabel(points: number): string {
  return points === GENERALE ? 'Générale' : points === CAPOT ? 'Capot' : String(points);
}

export function bidValues(cfg: Settings): number[] {
  const values: number[] = [];
  for (let points = MIN_BID; points <= MAX_BID; points += BID_STEP) values.push(points);
  values.push(CAPOT);
  if (cfg.generale) values.push(GENERALE);
  return values;
}

export function trumpChoices(cfg: Settings): Trump[] {
  return TRUMPS.filter((trump) => (trump === 'none' ? cfg.sansAtout : trump === 'all' ? cfg.toutAtout : true));
}

export function sortHand(cards: readonly number[], trump: Trump | null = null): number[] {
  const order = [0, 1, 3, 2];
  const lead = trump === null ? -1 : trumpSuit(trump);
  const rankSuit = (card: number): number => (suitIndex(card) === lead ? -1 : (order[suitIndex(card)] ?? 0));
  return [...cards].sort((a, b) => rankSuit(a) - rankSuit(b) || power(b, trump ?? 'none') - power(a, trump ?? 'none'));
}

export function beats(card: number, best: number, led: number, trump: Trump): boolean {
  const suit = trumpSuit(trump);
  if (suit >= 0) {
    const mine = suitIndex(card) === suit;
    const theirs = suitIndex(best) === suit;
    if (mine !== theirs) return mine;
    if (mine) return power(card, trump) > power(best, trump);
  }
  if (suitIndex(card) !== led) return false;
  if (suitIndex(best) !== led) return true;
  return power(card, trump) > power(best, trump);
}

export function bestIndex(cards: readonly number[], trump: Trump): number {
  const first = cards[0];
  if (first === undefined) return -1;
  const led = suitIndex(first);
  let best = 0;
  cards.forEach((card, index) => {
    if (index > 0 && beats(card, cards[best] ?? first, led, trump)) best = index;
  });
  return best;
}

export function trickWinner(plays: readonly Play[], trump: Trump): number {
  return (
    plays[
      bestIndex(
        plays.map((play) => play.card),
        trump,
      )
    ]?.seat ?? -1
  );
}

export function trickPoints(plays: readonly Play[], trump: Trump, last: boolean): number {
  return plays.reduce((sum, play) => sum + cardPoints(play.card, trump), last ? LAST_TRICK : 0);
}

function highestOf(plays: readonly Play[], suit: number, trump: Trump): number {
  return plays.reduce((top, play) => (suitIndex(play.card) === suit ? Math.max(top, power(play.card, trump)) : top), -1);
}

export function legalFrom(hand: readonly number[], trick: readonly Play[], seat: number, trump: Trump, cfg: Settings): number[] {
  const first = trick[0];
  if (!first) return [...hand];
  const led = suitIndex(first.card);
  const follow = hand.filter((card) => suitIndex(card) === led);
  const suit = trumpSuit(trump);
  const climbing = trump === 'all' || led === suit;
  if (follow.length > 0) {
    if (!climbing) return follow;
    const top = highestOf(trick, led, trump);
    const higher = follow.filter((card) => power(card, trump) > top);
    return higher.length > 0 ? higher : follow;
  }
  if (suit < 0) return [...hand];
  const trumps = hand.filter((card) => suitIndex(card) === suit);
  if (trumps.length === 0) return [...hand];
  if (!cfg.partnerTrump && trickWinner(trick, trump) === partnerOf(seat)) return [...hand];
  const top = highestOf(trick, suit, trump);
  const over = trumps.filter((card) => power(card, trump) > top);
  return over.length > 0 ? over : trumps;
}

function playReason(hand: readonly number[], trick: readonly Play[], card: number, trump: Trump): Problem {
  const first = trick[0];
  const led = first ? suitIndex(first.card) : -1;
  if (hand.some((held) => suitIndex(held) === led)) return suitIndex(card) === led ? 'overtrump' : 'follow';
  return isTrump(card, trump) ? 'overtrump' : 'ruff';
}

export const playedCards = (game: Game): number[] => [
  ...game.tricks.flatMap((trick) => trick.plays.map((play) => play.card)),
  ...game.trick.map((play) => play.card),
];

export function cardsLeft(game: Game, seat: number): number {
  const known = game.hands[seat];
  if (known) return known.length;
  if (game.phase === 'bidding') return HAND_SIZE;
  const played = game.tricks.reduce((sum, trick) => sum + trick.plays.filter((play) => play.seat === seat).length, 0);
  return HAND_SIZE - played - game.trick.filter((play) => play.seat === seat).length;
}

export function currentWinner(game: Game): number | null {
  if (game.trick.length === 0 || !game.contract) return null;
  return trickWinner(game.trick, game.contract.trump);
}

export function legalCards(game: Game, seat: number): number[] {
  const hand = game.hands[seat];
  if (game.phase !== 'playing' || game.turn !== seat || !hand || !game.contract) return [];
  return legalFrom(hand, game.trick, seat, game.contract.trump, game.cfg);
}

function beloteMate(card: number, trump: Trump): number | null {
  const rank = rankOf(card);
  if ((rank !== QUEEN && rank !== KING) || trump === 'none' || !isTrump(card, trump)) return null;
  return suitIndex(card) * 13 + (rank === QUEEN ? KING : QUEEN);
}

function playedBy(game: Game, card: number): number | null {
  for (const trick of game.tricks) for (const play of trick.plays) if (play.card === card) return play.seat;
  return game.trick.find((play) => play.card === card)?.seat ?? null;
}

export function announcesBelote(game: Game, seat: number, card: number): boolean {
  const hand = game.hands[seat];
  const mate = game.contract ? beloteMate(card, game.contract.trump) : null;
  return mate !== null && !!hand && hand.includes(mate) && playedBy(game, mate) === null;
}

export function callOptions(game: Game, seat: number): CallOptions {
  const closed: CallOptions = { pass: false, bids: [], trumps: [], coinche: false, surcoinche: false };
  if (game.phase !== 'bidding' || game.turn !== seat) return closed;
  const contract = game.contract;
  const coinched = (contract?.coinche ?? 0) > 0;
  const bids = coinched ? [] : bidValues(game.cfg).filter((points) => points > (contract?.points ?? 0));
  return {
    pass: true,
    bids,
    trumps: bids.length > 0 ? trumpChoices(game.cfg) : [],
    coinche: !!contract && contract.coinche === 0 && teamOf(seat) !== teamOf(contract.seat),
    surcoinche: !!contract && contract.coinche === 1 && teamOf(seat) === teamOf(contract.seat),
  };
}

export function check(game: Game, action: Action): Problem | null {
  if (game.phase !== 'bidding' && game.phase !== 'playing') return 'phase';
  if (action.seat !== game.turn) return 'turn';
  if (game.phase === 'bidding') {
    if (action.kind === 'play') return 'phase';
    const options = callOptions(game, action.seat);
    if (action.kind === 'pass') return null;
    if (action.kind === 'coinche') return options.coinche ? null : 'coinche';
    if (action.kind === 'surcoinche') return options.surcoinche ? null : 'surcoinche';
    if ((game.contract?.coinche ?? 0) > 0) return 'closed';
    if (!bidValues(game.cfg).includes(action.points)) return 'value';
    if (!trumpChoices(game.cfg).includes(action.trump)) return 'trump';
    return options.bids.includes(action.points) ? null : 'low';
  }
  if (action.kind !== 'play' || !game.contract) return 'phase';
  if (!isCard(action.card)) return 'card';
  const hand = game.hands[action.seat];
  if (hand) {
    if (!hand.includes(action.card)) return 'held';
    const legal = legalFrom(hand, game.trick, action.seat, game.contract.trump, game.cfg);
    return legal.includes(action.card) ? null : playReason(hand, game.trick, action.card, game.contract.trump);
  }
  if (cardsLeft(game, action.seat) <= 0 || playedCards(game).includes(action.card)) return 'held';
  return game.hands.some((other) => other?.includes(action.card)) ? 'held' : null;
}

function copy(game: Game): Game {
  return {
    ...game,
    hands: game.hands.map((hand) => (hand ? [...hand] : null)),
    calls: [...game.calls],
    contract: game.contract ? { ...game.contract } : null,
    trick: [...game.trick],
    tricks: [...game.tricks],
    belote: [...game.belote],
    scores: [game.scores[0], game.scores[1]],
    history: [...game.history],
  };
}

const pair = (make: (team: Team) => number): [number, number] => [make(0), make(1)];

export function scoreHand(input: {
  contract: Contract;
  points: [number, number];
  tricks: [number, number];
  belote: [number, number];
  generale: boolean;
  cfg: Settings;
}): { made: boolean; capot: Team | null; score: [number, number] } {
  const { contract, points, tricks, belote, cfg } = input;
  const bidders = teamOf(contract.seat);
  const defenders: Team = bidders === 0 ? 1 : 0;
  const capot: Team | null = tricks[bidders] === TRICKS ? bidders : tricks[defenders] === TRICKS ? defenders : null;
  const counted = points[bidders] + (cfg.beloteCounts ? belote[bidders] : 0);
  const made = contract.points === GENERALE ? input.generale : contract.points === CAPOT ? capot === bidders : counted >= contract.points;
  const value = contract.points * 2 ** contract.coinche;
  const score: [number, number] = [belote[0], belote[1]];
  if (!made) score[defenders] += value + (capot === defenders ? CAPOT_POINTS : FAILED_BASE);
  else if (cfg.scoring === 'bid') score[bidders] += value;
  else if (contract.coinche > 0) score[bidders] += value + (capot === bidders ? CAPOT_POINTS : FAILED_BASE);
  else {
    score[bidders] += value + (capot === bidders ? CAPOT_POINTS : points[bidders]);
    score[defenders] += points[defenders];
  }
  return { made, capot, score };
}

function decide(game: Game): Team | null {
  const [a, b] = game.scores;
  if (a === b) return null;
  const reached = game.cfg.goal === 'hands' ? game.played >= game.cfg.hands : Math.max(a, b) >= game.cfg.target;
  return reached ? (a > b ? 0 : 1) : null;
}

function finishHand(game: Game): void {
  const contract = game.contract;
  game.trick = [];
  if (!contract) {
    game.result = {
      dealer: game.dealer,
      contract: null,
      points: [0, 0],
      tricks: [0, 0],
      belote: [0, 0],
      made: null,
      capot: null,
      score: [0, 0],
    };
    game.history = [...game.history, game.result];
    game.phase = 'done';
    return;
  }
  const points = pair((team) => game.tricks.filter((trick) => teamOf(trick.winner) === team).reduce((sum, trick) => sum + trick.points, 0));
  const tricks = pair((team) => game.tricks.filter((trick) => teamOf(trick.winner) === team).length);
  const belote = pair((team) => game.belote.filter((seat) => teamOf(seat) === team).length * BELOTE);
  const generale = game.tricks.every((trick) => trick.winner === contract.seat);
  const outcome = scoreHand({ contract, points, tricks, belote, generale, cfg: game.cfg });
  game.result = { dealer: game.dealer, contract: { ...contract }, points, tricks, belote, ...outcome };
  game.history = [...game.history, game.result];
  game.scores = [game.scores[0] + outcome.score[0], game.scores[1] + outcome.score[1]];
  game.played += 1;
  game.winner = decide(game);
  game.phase = game.winner === null ? 'done' : 'over';
}

function startPlay(game: Game): void {
  const contract = game.contract;
  game.phase = 'playing';
  game.passes = 0;
  game.turn = contract && contract.points === GENERALE ? contract.seat : nextSeat(game.dealer);
}

function applyCall(game: Game, call: Call): void {
  game.calls = [...game.calls, call];
  const contract = game.contract;
  if (call.kind === 'bid') {
    game.contract = { seat: call.seat, points: call.points, trump: call.trump, coinche: 0 };
    game.passes = 0;
    game.turn = nextSeat(call.seat);
  } else if (call.kind === 'coinche' && contract) {
    contract.coinche = 1;
    game.passes = 0;
    game.turn = nextSeat(call.seat);
  } else if (call.kind === 'surcoinche' && contract) {
    contract.coinche = 2;
    startPlay(game);
  } else if (!contract) {
    game.passes += 1;
    if (game.passes >= SEATS) finishHand(game);
    else game.turn = nextSeat(call.seat);
  } else if (contract.coinche === 0) {
    game.passes += 1;
    if (game.passes >= SEATS - 1) startPlay(game);
    else game.turn = nextSeat(call.seat);
  } else {
    game.passes += 1;
    if (game.passes >= 2) startPlay(game);
    else game.turn = partnerOf(call.seat);
  }
}

function applyPlay(game: Game, seat: number, card: number, announce: boolean): void {
  const contract = game.contract;
  if (!contract) return;
  const hand = game.hands[seat];
  const mate = beloteMate(card, contract.trump);
  const mateBy = mate === null ? null : playedBy(game, mate);
  let say: Say = null;
  if (mate !== null && mateBy === seat) {
    say = 'rebelote';
    game.belote = [...game.belote, seat];
  } else if (mate !== null && mateBy === null && (hand ? hand.includes(mate) : announce)) say = 'belote';
  if (hand) game.hands[seat] = hand.filter((held) => held !== card);
  game.trick = [...game.trick, { seat, card, say }];
  if (game.trick.length < SEATS) {
    game.turn = nextSeat(seat);
    return;
  }
  const winner = trickWinner(game.trick, contract.trump);
  const last = game.tricks.length === TRICKS - 1;
  const lead = game.trick[0]?.seat ?? seat;
  game.tricks = [...game.tricks, { lead, plays: game.trick, winner, points: trickPoints(game.trick, contract.trump, last) }];
  game.trick = [];
  game.turn = winner;
  if (last) finishHand(game);
}

export function apply(game: Game, action: Action): Game | null {
  if (check(game, action) !== null) return null;
  const next = copy(game);
  if (action.kind === 'play') applyPlay(next, action.seat, action.card, action.belote === true);
  else
    applyCall(
      next,
      action.kind === 'bid'
        ? { kind: 'bid', seat: action.seat, points: action.points, trump: action.trump }
        : { kind: action.kind, seat: action.seat },
    );
  return next;
}

function freshHand(
  cfg: Settings,
  dealer: number,
  hands: readonly (readonly number[] | null)[],
): Omit<Game, 'scores' | 'history' | 'deals' | 'played'> {
  return {
    cfg,
    phase: 'bidding',
    dealer,
    turn: nextSeat(dealer),
    hands: Array.from({ length: SEATS }, (_, seat) => {
      const hand = hands[seat];
      return hand ? [...hand] : null;
    }),
    calls: [],
    contract: null,
    passes: 0,
    trick: [],
    tricks: [],
    belote: [],
    result: null,
    winner: null,
  };
}

export function newGame(cfg: Settings, dealer: number, hands: readonly (readonly number[] | null)[]): Game {
  return { ...freshHand(cfg, dealer % SEATS, hands), scores: [0, 0], history: [], deals: 1, played: 0 };
}

export function nextHand(game: Game, hands: readonly (readonly number[] | null)[]): Game | null {
  if (game.phase !== 'done') return null;
  return {
    ...freshHand(game.cfg, nextSeat(game.dealer), hands),
    scores: [game.scores[0], game.scores[1]],
    history: [...game.history],
    deals: game.deals + 1,
    played: game.played,
  };
}

export function viewFor(game: Game, seat: number | null): Game {
  return { ...copy(game), hands: game.hands.map((hand, index) => (index === seat && hand ? [...hand] : null)) };
}

export function withHand(game: Game, seat: number, dealt: readonly number[]): Game {
  const gone = new Set(playedCards(game));
  return { ...game, hands: game.hands.map((hand, index) => (index === seat ? dealt.filter((card) => !gone.has(card)) : hand)) };
}

export function infer(game: Game): Knowledge {
  const top = Array.from({ length: SEATS }, () => [7, 7, 7, 7]);
  const trump = game.contract?.trump;
  if (!trump) return { top };
  const suit = trumpSuit(trump);
  const cap = (seat: number, at: number, value: number): void => {
    const row = top[seat];
    if (row) row[at] = Math.min(row[at] ?? 7, value);
  };
  const tricks = [...game.tricks.map((trick) => trick.plays), game.trick];
  for (const plays of tricks) {
    const first = plays[0];
    if (!first) continue;
    const led = suitIndex(first.card);
    plays.forEach((play, index) => {
      if (index === 0) return;
      const before = plays.slice(0, index);
      const own = suitIndex(play.card);
      if (own !== led) cap(play.seat, led, -1);
      const climbing = trump === 'all' || led === suit;
      if (own === led && climbing) {
        const high = highestOf(before, led, trump);
        if (power(play.card, trump) < high) cap(play.seat, led, high - 1);
        return;
      }
      if (own === led || suit < 0 || led === suit) return;
      const free = !game.cfg.partnerTrump && trickWinner(before, trump) === partnerOf(play.seat);
      if (free) return;
      if (own !== suit) cap(play.seat, suit, -1);
      else {
        const high = highestOf(before, suit, trump);
        if (power(play.card, trump) < high) cap(play.seat, suit, high - 1);
      }
    });
  }
  return { top };
}

export function contradicts(game: Game, seat: number, card: number): boolean {
  if (!game.contract) return false;
  return power(card, game.contract.trump) > (infer(game).top[seat]?.[suitIndex(card)] ?? 7);
}

export function dealOrder(dealer: number, pattern: Settings['deal']): number[] {
  const packets = pattern === '332' ? [3, 3, 2] : [3, 2, 3];
  const seats: number[] = [];
  for (const size of packets) {
    for (let step = 1; step <= SEATS; step++) for (let i = 0; i < size; i++) seats.push((dealer + step) % SEATS);
  }
  return seats;
}

export function dealHands(deck: readonly number[], dealer: number, pattern: Settings['deal']): number[][] {
  const hands: number[][] = Array.from({ length: SEATS }, () => []);
  dealOrder(dealer, pattern).forEach((seat, position) => {
    const card = deck[position];
    if (card !== undefined) hands[seat]?.push(card);
  });
  return hands;
}

export function seeded(seed: string): () => number {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const code = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  let a = h1 >>> 0;
  let b = h2 >>> 0;
  let c = h3 >>> 0;
  let d = h4 >>> 0;
  return () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

export function shuffled(random: () => number): number[] {
  const cards = [...DECK];
  for (let index = cards.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    const held = cards[index] ?? 0;
    cards[index] = cards[other] ?? 0;
    cards[other] = held;
  }
  return cards;
}

export function dealFromSeed(seed: string, dealer: number, cfg: Settings): number[][] {
  return dealHands(shuffled(seeded(seed)), dealer, cfg.deal);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const isSeat = (value: unknown): value is number => isInt(value) && value >= 0 && value < SEATS;
const isTrumpName = (value: unknown): value is Trump => typeof value === 'string' && (TRUMPS as readonly string[]).includes(value);
const readTeam = (value: unknown): Team | null => (value === 0 || value === 1 ? value : null);

export function readSettings(value: unknown): Settings {
  const raw = isObject(value) ? value : {};
  const flag = (key: keyof Settings): boolean =>
    typeof raw[key] === 'boolean' ? (raw[key] as boolean) : (DEFAULT_SETTINGS[key] as boolean);
  const target = TARGET_CHOICES.find((choice) => choice === raw.target);
  const hands = HAND_CHOICES.find((choice) => choice === raw.hands);
  return {
    sansAtout: flag('sansAtout'),
    toutAtout: flag('toutAtout'),
    generale: flag('generale'),
    partnerTrump: flag('partnerTrump'),
    scoring: raw.scoring === 'bid' ? 'bid' : 'made',
    beloteCounts: flag('beloteCounts'),
    goal: raw.goal === 'hands' ? 'hands' : 'points',
    target: target ?? DEFAULT_SETTINGS.target,
    hands: hands ?? DEFAULT_SETTINGS.hands,
    deal: raw.deal === '323' ? '323' : '332',
  };
}

export function readAction(value: unknown): Action | null {
  if (!isObject(value) || !isSeat(value.seat)) return null;
  const seat = value.seat;
  switch (value.kind) {
    case 'pass':
    case 'coinche':
    case 'surcoinche':
      return { kind: value.kind, seat };
    case 'bid':
      return isInt(value.points) && isTrumpName(value.trump) ? { kind: 'bid', seat, points: value.points, trump: value.trump } : null;
    case 'play':
      return isCard(value.card) ? { kind: 'play', seat, card: value.card, ...(value.belote === true ? { belote: true } : {}) } : null;
    default:
      return null;
  }
}

function readCall(value: unknown): Call | null {
  const action = readAction(value);
  return action && action.kind !== 'play' ? action : null;
}

function readContract(value: unknown): Contract | null {
  if (!isObject(value) || !isSeat(value.seat) || !isInt(value.points) || !isTrumpName(value.trump)) return null;
  const coinche = value.coinche === 1 || value.coinche === 2 ? value.coinche : 0;
  return { seat: value.seat, points: value.points, trump: value.trump, coinche };
}

function readPlay(value: unknown): Play | null {
  if (!isObject(value) || !isSeat(value.seat) || !isCard(value.card)) return null;
  const say = value.say === 'belote' || value.say === 'rebelote' ? value.say : null;
  return { seat: value.seat, card: value.card, say };
}

function readList<T>(value: unknown, read: (entry: unknown) => T | null, max: number): T[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const items = value.map(read);
  return items.every((item) => item !== null) ? (items as T[]) : null;
}

function readTrick(value: unknown): Trick | null {
  if (!isObject(value) || !isSeat(value.lead) || !isSeat(value.winner) || !isInt(value.points)) return null;
  const plays = readList(value.plays, readPlay, SEATS);
  return plays && plays.length === SEATS ? { lead: value.lead, plays, winner: value.winner, points: value.points } : null;
}

const readPair = (value: unknown): [number, number] | null =>
  Array.isArray(value) && value.length === 2 && value.every(isInt) ? [value[0] as number, value[1] as number] : null;

function readResult(value: unknown): HandResult | null {
  if (!isObject(value) || !isSeat(value.dealer)) return null;
  const points = readPair(value.points);
  const tricks = readPair(value.tricks);
  const belote = readPair(value.belote);
  const score = readPair(value.score);
  if (!points || !tricks || !belote || !score) return null;
  const made = typeof value.made === 'boolean' ? value.made : null;
  return {
    dealer: value.dealer,
    contract: readContract(value.contract),
    points,
    tricks,
    belote,
    made,
    capot: readTeam(value.capot),
    score,
  };
}

export function readGame(value: unknown): Game | null {
  if (!isObject(value) || !isSeat(value.dealer) || !isSeat(value.turn)) return null;
  const phase =
    value.phase === 'bidding' || value.phase === 'playing' || value.phase === 'done' || value.phase === 'over' ? value.phase : null;
  const hands = readList(
    value.hands,
    (hand) => (hand === null ? [] : readList(hand, (card) => (isCard(card) ? card : null), HAND_SIZE)),
    SEATS,
  );
  const calls = readList(value.calls, readCall, 64);
  const trick = readList(value.trick, readPlay, SEATS - 1);
  const tricks = readList(value.tricks, readTrick, TRICKS);
  const belote = readList(value.belote, (seat) => (isSeat(seat) ? seat : null), SUITS.length);
  const history = readList(value.history, readResult, 10_000);
  const scores = readPair(value.scores);
  if (!phase || !hands || hands.length !== SEATS || !calls || !trick || !tricks || !belote || !history || !scores) return null;
  if (!isInt(value.deals) || !isInt(value.played) || !isInt(value.passes)) return null;
  const rawHands = value.hands as unknown[];
  return {
    cfg: readSettings(value.cfg),
    phase,
    dealer: value.dealer,
    deals: value.deals,
    played: value.played,
    turn: value.turn,
    hands: hands.map((hand, seat) => (rawHands[seat] === null ? null : hand)),
    calls,
    contract: readContract(value.contract),
    passes: value.passes,
    trick,
    tricks,
    belote,
    result: readResult(value.result),
    scores,
    history,
    winner: readTeam(value.winner),
  };
}
