import type { BotLevel } from './bots';
import { bestHand, handName, kickerNote, type HandValue } from './cards';

export type ActKind = 'f' | 'x' | 'c' | 'r';

export interface Act {
  t: number;
  k: ActKind;
  v: number;
  u: number;
}

export interface SeatSnap {
  s: number;
  pid: string;
  t: number;
  st: number;
  b: number;
  tb: number;
  nm: string;
  co: string;
  av: string;
  lv?: BotLevel;
}

export interface HandRecord {
  n: number;
  h: string;
  at: number;
  btn: number;
  sb: number;
  bb: number;
  ante: number;
  lvl: number;
  rn: string;
  rs: string;
  seats: SeatSnap[];
  order: number[];
}

export type Shown = readonly [number, number] | 'muck';

export interface EngineInput {
  hand: HandRecord;
  acts: Readonly<Record<number, readonly Act[]>>;
  timeouts: ReadonlySet<number>;
  gone?: ReadonlySet<number>;
  board: readonly (number | null)[];
  shown: ReadonlyMap<number, Shown>;
  aborted: boolean;
}

export type LastKind = ActKind | 'sb' | 'bb' | 'ante' | 'bet' | 'allin';

export interface PlayerState {
  seat: number;
  index: number;
  start: number;
  stack: number;
  bet: number;
  total: number;
  folded: boolean;
  allIn: boolean;
  acted: boolean;
  actedAt: number;
  last: { kind: LastKind; amount: number } | null;
  mucked: boolean;
  shown: readonly [number, number] | null;
  bankUsed: number;
  timedOut: boolean;
}

export interface Options {
  toCall: number;
  callAllIn: boolean;
  canCheck: boolean;
  canRaise: boolean;
  minTo: number;
  maxTo: number;
  potAfterCall: number;
}

export interface Pot {
  amount: number;
  eligible: number[];
  contributors: number;
}

export interface PotResult {
  amount: number;
  winners: number[];
  shares: Record<number, number>;
  hand: string;
  note: string;
  uncalled: boolean;
  cards: number[];
}

export interface HandResult {
  pots: PotResult[];
  final: Record<number, number>;
  net: Record<number, number>;
  values: Record<number, HandValue>;
  uncontested: boolean;
}

export interface LogEntry {
  street: number;
  seat: number;
  kind: LastKind;
  amount: number;
  t: number;
  timeout: boolean;
}

export type Phase = 'betting' | 'dealing' | 'showdown' | 'complete' | 'aborted';

export interface HandState {
  phase: Phase;
  street: number;
  players: PlayerState[];
  pot: number;
  currentBet: number;
  minRaise: number;
  turn: number;
  toAct: number | null;
  options: Options | null;
  boardNeeded: number;
  boardShown: number;
  runout: boolean;
  showOrder: number[];
  showNext: number | null;
  pots: Pot[];
  result: HandResult | null;
  log: LogEntry[];
  lastAggressor: number | null;
  owe: Record<number, number>;
}

export const BOARD_AFTER_STREET = [3, 4, 5] as const;

export function holePositions(index: number, count: number): [number, number] {
  return [index, count + index];
}

export function boardPositions(count: number): number[] {
  return [0, 1, 2, 3, 4].map((offset) => 2 * count + offset);
}

export function deckPositions(count: number): number {
  return 2 * count + 5;
}

export function buildPots(players: readonly PlayerState[], amountOf: (player: PlayerState) => number): Pot[] {
  const levels = [...new Set(players.map(amountOf).filter((amount) => amount > 0))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let previous = 0;
  for (const level of levels) {
    let amount = 0;
    let contributors = 0;
    for (const player of players) {
      const part = Math.max(0, Math.min(amountOf(player), level) - previous);
      amount += part;
      if (part > 0) contributors += 1;
    }
    const eligible = players.filter((player) => !player.folded && !player.mucked && amountOf(player) >= level).map((player) => player.seat);
    const last = pots.at(-1);
    if (last && (eligible.length === 0 || last.eligible.join() === eligible.join())) {
      last.amount += amount;
      last.contributors = Math.max(last.contributors, contributors);
    } else pots.push({ amount, eligible, contributors });
    previous = level;
  }
  return pots.filter((pot) => pot.amount > 0);
}

function settle(players: PlayerState[], board: readonly number[], uncontested: boolean): HandResult {
  const values: Record<number, HandValue> = {};
  for (const player of players) {
    if (player.shown && board.length === 5) {
      const value = bestHand([...player.shown, ...board]);
      if (value) values[player.seat] = value;
    }
  }
  const won: Record<number, number> = {};
  const pots: PotResult[] = [];
  const contenders = (seats: number[]): number[] => (uncontested ? seats : seats.filter((seat) => values[seat] !== undefined));
  for (const pot of buildPots(players, (player) => player.total)) {
    let eligible = contenders(pot.eligible);
    if (eligible.length === 0) {
      eligible = players.filter((player) => !player.folded && player.total > 0).map((player) => player.seat);
    }
    let winners = eligible;
    let hand = '';
    let note = '';
    let cards: number[] = [];
    if (eligible.length > 1 && !uncontested) {
      const best = Math.max(...eligible.map((seat) => values[seat]?.score ?? -1));
      winners = eligible.filter((seat) => values[seat]?.score === best);
      const top = values[winners[0] ?? -1];
      if (top) {
        hand = handName(top);
        cards = top.cards;
        const runnerUp = eligible
          .filter((seat) => !winners.includes(seat))
          .map((seat) => values[seat])
          .filter((value): value is HandValue => value !== undefined)
          .sort((a, b) => b.score - a.score)[0];
        if (runnerUp) note = kickerNote(top, runnerUp);
      }
    } else if (!uncontested) {
      const only = values[eligible[0] ?? -1];
      if (only) {
        hand = handName(only);
        cards = only.cards;
      }
    }
    const ordered = players.filter((player) => winners.includes(player.seat)).map((player) => player.seat);
    const share = Math.floor(pot.amount / Math.max(1, ordered.length));
    let odd = pot.amount - share * ordered.length;
    const shares: Record<number, number> = {};
    for (const seat of ordered) {
      shares[seat] = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd -= 1;
      won[seat] = (won[seat] ?? 0) + (shares[seat] ?? 0);
    }
    pots.push({ amount: pot.amount, winners: ordered, shares, hand, note, uncalled: pot.contributors === 1, cards });
  }
  const final: Record<number, number> = {};
  const net: Record<number, number> = {};
  for (const player of players) {
    final[player.seat] = player.stack + (won[player.seat] ?? 0);
    net[player.seat] = (final[player.seat] ?? 0) - player.start;
  }
  return { pots, final, net, values, uncontested };
}

export function playHand(input: EngineInput): HandState {
  const { hand } = input;
  const count = hand.order.length;
  const snaps = new Map(hand.seats.map((snap) => [snap.s, snap]));
  const players: PlayerState[] = hand.order.map((seat, index) => {
    const start = Math.max(0, Math.floor(snaps.get(seat)?.st ?? 0));
    return {
      seat,
      index,
      start,
      stack: start,
      bet: 0,
      total: 0,
      folded: false,
      allIn: false,
      acted: false,
      actedAt: -1,
      last: null,
      mucked: false,
      shown: null,
      bankUsed: 0,
      timedOut: false,
    };
  });
  const log: LogEntry[] = [];
  let pot = 0;
  let street = 0;
  let turn = 0;
  let currentBet = 0;
  let minRaise = hand.bb;
  let lastAggressor: number | null = null;
  const board = input.board.slice(0, 5).filter((card): card is number => card !== null);

  const commit = (player: PlayerState, amount: number): number => {
    const paid = Math.max(0, Math.min(amount, player.stack));
    player.stack -= paid;
    player.total += paid;
    if (player.stack === 0) player.allIn = true;
    return paid;
  };

  if (hand.ante > 0) {
    for (const player of players) {
      const paid = commit(player, hand.ante);
      pot += paid;
      log.push({ street: 0, seat: player.seat, kind: 'ante', amount: paid, t: -1, timeout: false });
    }
  }
  const sbIndex = count === 2 ? 1 : 0;
  const bbIndex = count === 2 ? 0 : 1;
  for (const [index, amount, kind] of [
    [sbIndex, hand.sb, 'sb'],
    [bbIndex, hand.bb, 'bb'],
  ] as const) {
    const player = players[index];
    if (!player) continue;
    const paid = commit(player, amount);
    player.bet += paid;
    player.last = { kind, amount: paid };
    log.push({ street: 0, seat: player.seat, kind, amount: paid, t: -1, timeout: false });
  }
  currentBet = hand.bb;

  const canAct = (player: PlayerState): boolean => !player.folded && !player.allIn;
  const othersCanAct = (player: PlayerState): boolean => players.some((other) => other !== player && canAct(other));
  const owed = (player: PlayerState): number => {
    if (othersCanAct(player)) return currentBet;
    const top = Math.max(0, ...players.filter((other) => other !== player && !other.folded).map((other) => other.bet));
    return Math.min(currentBet, top);
  };
  const needsAction = (player: PlayerState): boolean =>
    canAct(player) && (player.bet < owed(player) || (!player.acted && othersCanAct(player)));
  const mayRaise = (player: PlayerState): boolean =>
    othersCanAct(player) && player.bet + player.stack > currentBet && (!player.acted || currentBet - player.actedAt >= minRaise);
  const live = (): PlayerState[] => players.filter((player) => !player.folded);
  const nextFrom = (start: number): PlayerState | null => {
    for (let step = 0; step < count; step++) {
      const player = players[(start + step) % count];
      if (player && needsAction(player)) return player;
    }
    return null;
  };
  const decision = (player: PlayerState): { act: Act; timeout: boolean } | null => {
    if (input.timeouts.has(turn)) return { act: { t: turn, k: player.bet >= owed(player) ? 'x' : 'f', v: 0, u: 0 }, timeout: true };
    const acts = input.acts[player.seat] ?? [];
    for (let i = acts.length - 1; i >= 0; i--) {
      const act = acts[i];
      if (act?.t === turn) return { act, timeout: false };
    }
    if (input.gone?.has(player.seat)) return { act: { t: turn, k: 'f', v: 0, u: 0 }, timeout: false };
    return null;
  };
  const apply = (player: PlayerState, act: Act, timeout: boolean): boolean => {
    const before = currentBet;
    const target = owed(player);
    let kind: LastKind = act.k;
    let amount = 0;
    if (act.k === 'f') {
      player.folded = true;
    } else if (act.k === 'x') {
      if (player.bet < target) return false;
    } else if (act.k === 'c') {
      if (player.bet >= target) {
        kind = 'x';
      } else {
        const paid = commit(player, target - player.bet);
        player.bet += paid;
        amount = player.bet;
        if (player.allIn) kind = 'allin';
      }
    } else {
      const target = Math.floor(act.v);
      const maxTo = player.bet + player.stack;
      if (!Number.isFinite(target) || target <= currentBet || target > maxTo || !mayRaise(player)) return false;
      const allIn = target === maxTo;
      const increase = target - currentBet;
      if (increase < minRaise && !allIn) return false;
      commit(player, target - player.bet);
      player.bet = target;
      if (increase >= minRaise) minRaise = increase;
      currentBet = target;
      lastAggressor = player.index;
      amount = target;
      kind = allIn ? 'allin' : before === 0 ? 'bet' : 'r';
    }
    player.acted = true;
    player.actedAt = currentBet;
    player.bankUsed += timeout ? Number.POSITIVE_INFINITY : Math.max(0, act.u);
    if (timeout) player.timedOut = true;
    player.last = { kind, amount };
    log.push({ street, seat: player.seat, kind, amount, t: act.t, timeout });
    return true;
  };

  const state = (phase: Phase, extra: Partial<HandState> = {}): HandState => {
    const collected = (player: PlayerState): number => player.total - player.bet;
    const toAct = extra.toAct ?? null;
    const actor = players.find((player) => player.seat === toAct);
    let options: Options | null = null;
    if (actor && phase === 'betting') {
      const maxTo = actor.bet + actor.stack;
      const target = owed(actor);
      const toCall = Math.min(target - actor.bet, actor.stack);
      const bets = players.reduce((sum, player) => sum + player.bet, 0);
      options = {
        toCall: Math.max(0, toCall),
        callAllIn: toCall > 0 && toCall >= actor.stack,
        canCheck: actor.bet >= target,
        canRaise: mayRaise(actor),
        minTo: Math.min(currentBet + minRaise, maxTo),
        maxTo,
        potAfterCall: pot + bets + Math.max(0, toCall),
      };
    }
    return {
      phase,
      street,
      players,
      pot,
      currentBet,
      minRaise,
      turn,
      toAct,
      options,
      boardNeeded: 0,
      boardShown: board.length,
      runout: false,
      showOrder: [],
      showNext: null,
      pots: buildPots(players, collected),
      result: null,
      log,
      lastAggressor: lastAggressor === null ? null : (players[lastAggressor]?.seat ?? null),
      owe: Object.fromEntries(players.map((player) => [player.seat, Math.max(0, Math.min(owed(player) - player.bet, player.stack))])),
      ...extra,
    };
  };

  if (input.aborted || count < 2) {
    const final: Record<number, number> = {};
    const net: Record<number, number> = {};
    for (const player of players) {
      final[player.seat] = player.start;
      net[player.seat] = 0;
    }
    return state('aborted', { result: { pots: [], final, net, values: {}, uncontested: false } });
  }

  const collect = (): void => {
    for (const player of players) {
      pot += player.bet;
      player.bet = 0;
    }
  };

  const uncontested = (): HandState => {
    collect();
    const winner = live()[0];
    const voluntary = winner ? input.shown.get(winner.seat) : undefined;
    if (winner && voluntary && voluntary !== 'muck') winner.shown = voluntary;
    return state('complete', { result: settle(players, board, true) });
  };

  let from = (bbIndex + 1) % count;
  for (;;) {
    if (live().length <= 1) return uncontested();
    const next = nextFrom(from);
    if (next) {
      const chosen = decision(next);
      if (!chosen || !apply(next, chosen.act, chosen.timeout)) return state('betting', { toAct: next.seat });
      turn += 1;
      from = next.index + 1;
      continue;
    }
    collect();
    for (const player of players.filter((candidate) => canAct(candidate) && input.gone?.has(candidate.seat))) {
      player.folded = true;
      player.last = { kind: 'f', amount: 0 };
      log.push({ street, seat: player.seat, kind: 'f', amount: 0, t: -1, timeout: false });
    }
    if (live().length <= 1) return uncontested();
    if (street === 3 || players.filter(canAct).length <= 1) break;
    const needed = BOARD_AFTER_STREET[street] ?? 5;
    if (board.length < needed) return state('dealing', { boardNeeded: needed });
    street += 1;
    currentBet = 0;
    minRaise = hand.bb;
    lastAggressor = null;
    for (const player of players) {
      player.acted = false;
      player.actedAt = -1;
      player.last = null;
    }
    from = 0;
  }

  if (live().some((player) => player.allIn)) {
    const order = live().map((player) => player.seat);
    for (const player of live()) {
      const shown = input.shown.get(player.seat);
      if (shown === 'muck') player.mucked = true;
      else if (shown) player.shown = shown;
    }
    const waiting = live().find((player) => !player.shown && !player.mucked);
    if (board.length < 5 || waiting) {
      return state('showdown', { runout: true, boardNeeded: 5, showOrder: order, showNext: waiting?.seat ?? null });
    }
    return state('complete', { runout: true, boardNeeded: 5, showOrder: order, result: settle(players, board, false) });
  }

  const startIndex = lastAggressor ?? live()[0]?.index ?? 0;
  const order: number[] = [];
  for (let step = 0; step < count; step++) {
    const player = players[(startIndex + step) % count];
    if (player && !player.folded) order.push(player.seat);
  }
  let showNext: number | null = null;
  for (const seat of order) {
    const player = players.find((candidate) => candidate.seat === seat);
    const shown = input.shown.get(seat);
    if (!player || shown === undefined) {
      showNext = seat;
      break;
    }
    if (shown === 'muck') player.mucked = true;
    else player.shown = shown;
  }
  if (showNext !== null) return state('showdown', { boardNeeded: 5, showOrder: order, showNext });
  return state('complete', { boardNeeded: 5, showOrder: order, result: settle(players, board, false) });
}

export function mustShow(state: HandState, seat: number, hole: readonly [number, number], board: readonly number[]): boolean {
  if (state.runout) return true;
  const mine = bestHand([...hole, ...board]);
  if (!mine) return true;
  const shownBefore = state.showOrder.slice(0, state.showOrder.indexOf(seat));
  for (const pot of buildPots(state.players, (player) => player.total)) {
    if (!pot.eligible.includes(seat)) continue;
    const rivals = state.players.filter((player) => shownBefore.includes(player.seat) && pot.eligible.includes(player.seat) && player.shown);
    if (rivals.length === 0) return true;
    const best = Math.max(...rivals.map((player) => bestHand([...(player.shown ?? []), ...board])?.score ?? -1));
    if (mine.score >= best) return true;
  }
  return false;
}
