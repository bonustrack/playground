import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { botSpot, type BotLevel, type BotMove } from './bots';
import { isDeckKey, PLAIN_DECK } from './crypto';
import { createDeckClient, type DeckClient } from './deckClient';
import { adoptPlayerId, handSecrets, keepSecrets, playerId, savedSecrets, type HandSecrets } from './secrets';
import {
  actsKey,
  blindsFor,
  keysKey,
  MAX_HISTORY,
  passKey,
  readTable,
  rekeyKey,
  SEAT_COUNT,
  sealedDeck,
  seatKey,
  type SeatRecord,
  type Summary,
  type TableConfig,
  type TableView,
} from './state';
import {
  boardPositions,
  deckPositions,
  holePositions,
  mustShow,
  playHand,
  type ActKind,
  type HandRecord,
  type HandState,
  type SeatSnap,
  type Shown,
} from './rules';

const RESULT_MS = 5200;
const SHOWDOWN_RESULT_MS = 7800;
const START_MS = 2600;
const GRACE_MS = 2500;
const ABSENT_MS = 15_000;
const STUCK_MS = 60_000;
const SEAT_IDLE_MS = 180_000;
const RECLAIM_MS = 3000;
const BANK_REFILL = 3;
const TICK_MS = 400;
const PRE_ACTION_DELAY_MS = 380;
const RUNOUT_FIRST_MS = 1400;
const RUNOUT_STEP_MS = 1700;
const EXIT_DELAY_MS = 1500;
const FLUSH_MS = 150;
const BOT_MIN_MS = 600;
const BOT_SPREAD_MS = 1400;
const BOT_ALONE_MS = 400;
const COPY_RETRY_MS = 3000;
const TAKEOVER_MS = 2000;
const BOT_NAMES = ['Léa', 'Max', 'Zoé', 'Tom', 'Lou', 'Noé', 'Eva', 'Sam', 'Ana'];
const BOT_COLORS = ['#3b82f6', '#e5484d', '#30a46c', '#f76b15', '#8e4ec6', '#12a594', '#d6409f', '#ab6400', '#5b5bd6'];
const STREET_BOARD = [0, 3, 4, 5];
const NO_SLOTS: Readonly<Record<number, CardSlot>> = {};
const NO_SHOWN: ReadonlyMap<number, readonly [number, number]> = new Map();
const pendingExits = new Map<string, ReturnType<typeof setTimeout>>();

export type CardSlot = number | 'invalid';
export type Stage = 'idle' | 'shuffling' | 'dealing' | 'playing' | 'done';
export type PreAction = 'checkFold' | 'check' | 'call' | 'callAny' | null;

export interface Clock {
  start: number;
  timer: number;
  bank: number;
}

export interface Waiting {
  seat: number;
  away: boolean;
  outcome: 'fold' | 'cancel' | 'muck';
  at: number;
  since: number;
}

export interface PokerTable {
  view: TableView;
  mySeat: number | null;
  handSeat: number | null;
  game: HandState | null;
  board: (number | null)[];
  shown: ReadonlyMap<number, readonly [number, number]>;
  myHole: readonly [number, number] | null;
  stage: Stage;
  shuffleProgress: { done: number; total: number; waiting: number | null };
  clock: Clock | null;
  now: number;
  startsAt: number | null;
  doneAt: number | null;
  myTurn: boolean;
  waiting: Waiting | null;
  iLeftHand: boolean;
  canShowCards: boolean;
  present: (seat: number) => boolean;
  gone: (seat: number) => boolean;
  isFree: (seat: number) => boolean;
  isBot: (seat: number) => boolean;
  runsBots: boolean;
  personFor: (seat: number) => Participant | null;
  stackOf: (seat: number) => number;
  preAction: PreAction;
  preAmount: number;
  setPreAction: (action: PreAction, amount?: number) => void;
  sit: (seat: number, buy: number) => void;
  leave: () => void;
  setSittingOut: (out: boolean) => void;
  addChips: (amount: number) => void;
  act: (kind: ActKind, amount?: number) => void;
  showCards: () => void;
  saveConfig: (next: Omit<TableConfig, 'since' | 'by'>) => void;
  addBot: (level: BotLevel, seat?: number) => void;
  setBotLevel: (seat: number, level: BotLevel) => void;
  removeBot: (seat: number) => void;
}

interface Ticker {
  now: number;
  loadedAt: number;
  seen: Readonly<Record<string, number>>;
}

interface Live {
  view: TableView;
  game: HandState | null;
  truth: HandState | null;
  hand: HandRecord | null;
  mySeat: number | null;
  handSeat: number | null;
  myIndex: number;
  secrets: HandSecrets | null;
  stage: Stage;
  turnStart: number | null;
  myTurn: boolean;
  runs: boolean;
  backup: SeatRecord | null;
  pid: string;
  meId: string;
}

interface Controlled {
  seat: number;
  index: number;
  secrets: HandSecrets;
  bot: boolean;
}

function useFirstSeen(key: string): number | null {
  const [seen, setSeen] = useState<{ key: string; at: number } | null>(null);
  useEffect(() => {
    if (!key || seen?.key === key) return;
    const timer = setTimeout(() => {
      setSeen({ key, at: Date.now() });
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [key, seen?.key]);
  return seen?.key === key ? seen.at : null;
}

const json = (value: unknown): string => JSON.stringify(value);

function settle(ms: number): number {
  const until = performance.now() + ms;
  let spins = 0;
  while (performance.now() < until) spins += 1;
  return spins;
}
const randomId = (): string => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const isDone = (game: HandState | null): boolean => game?.phase === 'complete' || game?.phase === 'aborted';
const isCard = (card: number | null): card is number => card !== null;

export function stackFor(view: TableView, game: HandState | null, seat: number): number {
  const record = view.seats[seat];
  if (!record) return isDone(game) ? 0 : (game?.players.find((candidate) => candidate.seat === seat)?.stack ?? 0);
  const hand = view.hand;
  const snap = hand?.seats.find((candidate) => candidate.s === seat && candidate.pid === record.pid && candidate.t === record.at);
  if (!hand || !snap) return record.buy;
  const player = game?.players.find((candidate) => candidate.seat === seat);
  if (player && !isDone(game)) return player.stack;
  const base = player ? (game?.result?.final[seat] ?? player.stack) : snap.st;
  return base + Math.max(0, record.buy - snap.b);
}

function bankLeft(hand: HandRecord, game: HandState, seat: number): number {
  const snap = hand.seats.find((candidate) => candidate.s === seat);
  const used = game.players.find((player) => player.seat === seat)?.bankUsed ?? 0;
  return Math.max(0, (snap?.tb ?? 0) - used);
}

function summarize(
  hand: HandRecord,
  game: HandState,
  board: readonly (number | null)[],
  shown: ReadonlyMap<number, readonly [number, number]>,
  abort: string | null,
  at: number,
): Summary {
  const streets: Summary['streets'] = [[], [], [], []];
  for (const entry of game.log) streets[entry.street]?.push({ s: entry.seat, k: entry.kind, v: entry.amount });
  return {
    n: hand.n,
    at,
    sb: hand.sb,
    bb: hand.bb,
    board: board.filter(isCard),
    players: game.players.map((player) => {
      const snap = hand.seats.find((candidate) => candidate.s === player.seat);
      const cards = player.shown ?? shown.get(player.seat) ?? null;
      return {
        s: player.seat,
        nm: snap?.nm ?? 'Player',
        co: snap?.co ?? '#5b5bd6',
        av: snap?.av ?? '',
        st: player.start,
        net: game.result?.net[player.seat] ?? 0,
        cards: cards ? [...cards] : [],
        folded: player.folded,
      };
    }),
    streets,
    pots: (game.result?.pots ?? []).map((pot) => ({ amount: pot.amount, winners: pot.winners, hand: pot.hand, uncalled: pot.uncalled })),
    aborted: abort ?? '',
  };
}

function earlyReleaseSafe(view: TableView, hand: HandRecord, game: HandState, index: number): boolean {
  const count = hand.order.length;
  const botHolders = [view.run?.pid ?? hand.rn, ...(view.backup ? [view.backup.pid] : [])];
  const holders = (seat: number): string[] => {
    const snap = hand.seats.find((candidate) => candidate.s === seat);
    return snap?.lv ? botHolders : [snap?.pid ?? String(seat)];
  };
  const parties = new Set(hand.order.flatMap(holders));
  const due = Math.max(game.boardNeeded, game.boardShown, STREET_BOARD[game.street] ?? 0);
  const others = hand.order.filter((_, other) => other !== index);
  return boardPositions(count)
    .slice(due)
    .every((position) => {
      const hidden = others.filter((seat) => view.keys.get(seat)?.keys[position] === undefined).map(holders);
      return [...parties].every((party) => hidden.some((owners) => !owners.includes(party)));
    });
}

function spreadSeat(free: readonly number[], taken: readonly number[]): number | undefined {
  const gap = (seat: number): number =>
    taken.length === 0 ? 0 : Math.min(...taken.map((other) => Math.min(Math.abs(seat - other), SEAT_COUNT - Math.abs(seat - other))));
  return [...free].sort((a, b) => gap(b) - gap(a) || a - b)[0];
}

function blockingSeats(view: TableView, game: HandState, count: number): number[] {
  const hand = view.hand;
  if (!hand || isDone(game)) return [];
  const pass = view.passes.findIndex((value) => !value);
  if (pass >= 0) return hand.order.slice(pass, pass + 1);
  const rekey = view.rekeys.findIndex((value) => !value);
  if (rekey >= 0) return hand.order.slice(rekey, rekey + 1);
  const boardDue = game.runout ? 5 : game.phase === 'dealing' ? game.boardNeeded : 0;
  const due = boardPositions(count).slice(0, boardDue);
  return hand.order.filter((seat, index) => {
    const keys = view.keys.get(seat)?.keys ?? {};
    for (let other = 0; other < count; other++) {
      if (other !== index && holePositions(other, count).some((position) => keys[position] === undefined)) return true;
    }
    return due.some((position) => keys[position] === undefined);
  });
}

function nextHand(view: TableView, game: HandState | null, eligible: readonly number[], now: number, runner: { pid: string; sid: string }): HandRecord | null {
  const previous = view.hand;
  const snaps: SeatSnap[] = [];
  for (const [seat, record] of view.seats.entries()) {
    if (!record) continue;
    const before = previous?.seats.find((snap) => snap.s === seat && snap.pid === record.pid && snap.t === record.at);
    const used = game?.players.find((candidate) => candidate.seat === seat)?.bankUsed ?? 0;
    const stack = before ? (game?.result?.final[seat] ?? before.st) + Math.max(0, record.buy - before.b) : record.buy;
    const bank = before ? Math.min(view.cfg.bank, Math.max(0, before.tb - used) + BANK_REFILL) : view.cfg.bank;
    snaps.push({
      s: seat,
      pid: record.pid,
      t: record.at,
      st: Math.max(0, Math.round(stack)),
      b: record.buy,
      tb: Math.round(bank),
      nm: record.nm,
      co: record.co,
      av: record.av,
      ...(record.lv ? { lv: record.lv } : {}),
    });
  }
  const benched = view.abortedBy;
  const dealt = eligible
    .filter((seat) => (snaps.find((snap) => snap.s === seat)?.st ?? 0) > 0 && view.seats[seat]?.pid !== benched)
    .sort((a, b) => a - b);
  if (dealt.length < 2 || dealt.every((seat) => view.seats[seat]?.lv)) return null;
  const button = previous
    ? (dealt.find((seat) => seat > previous.btn) ?? dealt[0] ?? 0)
    : (dealt[Math.floor(Math.random() * dealt.length)] ?? 0);
  const blinds = blindsFor(view.cfg, now);
  return {
    n: (previous?.n ?? 0) + 1,
    h: randomId(),
    at: now,
    btn: button,
    sb: blinds.sb,
    bb: blinds.bb,
    ante: view.cfg.ante > 0 ? Math.max(1, Math.round((view.cfg.ante * blinds.bb) / view.cfg.bb)) : 0,
    lvl: blinds.level,
    rn: runner.pid,
    rs: runner.sid,
    seats: snaps,
    order: [...dealt.filter((seat) => seat > button), ...dealt.filter((seat) => seat <= button)],
  };
}

export function usePokerTable({ roomId, me, people, state, setState, send, subscribe }: ActivityProps): PokerTable {
  const view = useMemo(() => readTable(state), [state]);
  const [pid, setPid] = useState(() => playerId(roomId));
  const [cards, setCards] = useState<{ h: string; slots: Record<number, CardSlot> }>({ h: '', slots: {} });
  const [ticker, setTicker] = useState<Ticker>(() => ({ now: Date.now(), loadedAt: Date.now(), seen: {} }));
  const [voluntaryShow, setVoluntaryShow] = useState<string | null>(null);
  const [pre, setPre] = useState<{ action: PreAction; amount: number; h: string }>({ action: null, amount: 0, h: '' });
  const [sitting, setSitting] = useState<{ seat: number; buy: number; tries: number } | null>(null);
  const [reveal, setReveal] = useState<{ h: string; count: number; at: number }>({ h: '', count: 0, at: 0 });
  const [received, setReceived] = useState<{ h: string; map: ReadonlyMap<number, HandSecrets> }>({ h: '', map: new Map() });
  const [handedOff, setHandedOff] = useState('');
  const deckRef = useRef<DeckClient | null>(null);
  const inFlight = useRef(new Set<string>());
  const written = useRef(new Map<string, { text: string; at: number }>());
  const startedHand = useRef<{ n: number; at: number } | null>(null);
  const historyWritten = useRef(0);
  const presentPids = useRef<string[]>([]);
  const botTimers = useRef(new Map<string, ReturnType<typeof setTimeout> | null>());
  const copySent = useRef(new Map<string, number>());
  const now = ticker.now;

  const presentIds = useMemo(
    () => new Set(people.filter((person) => person.isMe || person.activity === 'poker').map((person) => person.id)),
    [people],
  );
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const mySeat = useMemo(() => {
    const index = view.seats.findIndex((seat) => seat?.pid === pid);
    return index >= 0 ? index : null;
  }, [pid, view.seats]);
  const gone = useCallback((seat: number): boolean => view.keys.get(seat)?.gone === true, [view.keys]);

  const hand = view.hand;
  const count = hand?.order.length ?? 0;
  const positions = deckPositions(count);
  const myRecord = mySeat === null ? null : view.seats[mySeat];
  const dealtIn = hand !== null && myRecord !== null && myRecord !== undefined && hand.seats.some((snap) => snap.s === mySeat && snap.pid === pid && snap.t === myRecord.at);
  const myIndex = hand && dealtIn && mySeat !== null ? hand.order.indexOf(mySeat) : -1;
  const handSeat = myIndex >= 0 ? mySeat : null;
  const handId = hand?.h ?? '';
  const secrets = useMemo(
    () => (handId && myIndex >= 0 ? handSecrets(roomId, pid, handId, positions) : null),
    [handId, myIndex, pid, positions, roomId],
  );
  const sealed = sealedDeck(view);
  const slots = hand && cards.h === hand.h ? cards.slots : NO_SLOTS;

  const publicKnown = useCallback(
    (position: number): boolean => hand?.order.every((seat) => view.keys.get(seat)?.keys[position] !== undefined) ?? false,
    [hand, view.keys],
  );

  const knownBoard = useMemo(() => {
    const result: (number | null)[] = [null, null, null, null, null];
    boardPositions(count).forEach((position, index) => {
      const slot = slots[position];
      if (typeof slot === 'number' && publicKnown(position) && (index === 0 || result[index - 1] !== null)) result[index] = slot;
    });
    return result;
  }, [count, publicKnown, slots]);
  const knownCount = knownBoard.filter(isCard).length;

  const rawShown = useMemo(() => {
    const result = new Map<number, readonly [number, number]>();
    hand?.order.forEach((seat, index) => {
      const [first, second] = holePositions(index, count);
      const a = slots[first];
      const b = slots[second];
      if (typeof a === 'number' && typeof b === 'number' && publicKnown(first) && publicKnown(second)) result.set(seat, [a, b]);
    });
    return result;
  }, [count, hand, publicKnown, slots]);

  const myHole = useMemo((): readonly [number, number] | null => {
    if (myIndex < 0) return null;
    const [first, second] = holePositions(myIndex, count);
    const a = slots[first];
    const b = slots[second];
    return typeof a === 'number' && typeof b === 'number' ? [a, b] : null;
  }, [count, myIndex, slots]);

  const goneSeats = useMemo(() => new Set(hand?.order.filter((seat) => view.keys.get(seat)?.gone) ?? []), [hand, view.keys]);
  const engineShown = useMemo(() => {
    const input = new Map<number, Shown>();
    for (const seat of hand?.order ?? []) {
      const record = view.keys.get(seat);
      const cardsShown = rawShown.get(seat);
      if (record?.muck || view.forcedMucks.has(seat) || (record?.gone && !record.show)) input.set(seat, 'muck');
      else if (cardsShown) input.set(seat, cardsShown);
    }
    return input;
  }, [hand, rawShown, view.forcedMucks, view.keys]);

  const truth = useMemo((): HandState | null => {
    if (!hand) return null;
    return playHand({ hand, acts: view.acts, timeouts: view.timeouts, gone: goneSeats, board: knownBoard, shown: engineShown, aborted: view.abort !== null });
  }, [engineShown, goneSeats, hand, knownBoard, view.abort, view.acts, view.timeouts]);

  const handBot = useCallback((seat: number): boolean => hand?.seats.find((snap) => snap.s === seat)?.lv !== undefined, [hand]);
  const runner = useMemo(() => (hand ? (view.run ?? (hand.rn ? { h: hand.h, pid: hand.rn, sid: hand.rs } : null)) : null), [hand, view.run]);
  const runs = runner !== null && runner.pid === pid && handedOff !== runner.h;
  const runnerSid = runner ? (view.seats.find((record) => record?.pid === runner.pid)?.sid ?? runner.sid) : '';
  const runnerHere = runner !== null && (runs || presentIds.has(runner.sid) || presentIds.has(runnerSid));
  const humanHere = view.seats.some((record) => record !== null && record.lv === undefined && (record.pid === pid || presentIds.has(record.sid)));
  const backup = useMemo(() => {
    if (!runner) return null;
    return (
      view.seats
        .filter((record): record is SeatRecord => record !== null && record.lv === undefined && record.pid !== runner.pid && (record.pid === pid || presentIds.has(record.sid)))
        .sort((a, b) => (a.pid < b.pid ? -1 : 1))[0] ?? null
    );
  }, [pid, presentIds, runner, view.seats]);
  const handRunning = hand !== null && !isDone(truth);
  const present = useCallback(
    (seat: number): boolean => {
      const record = view.seats[seat];
      if (!record) return false;
      if (record.lv === undefined) return record.pid === pid || presentIds.has(record.sid);
      return handRunning && hand.order.includes(seat) && handBot(seat) ? runnerHere : humanHere;
    },
    [hand, handBot, handRunning, humanHere, pid, presentIds, runnerHere, view.seats],
  );
  const absentFor = useCallback(
    (seat: number): number => {
      const record = view.seats[seat];
      const id = record?.pid ?? view.hand?.seats.find((snap) => snap.s === seat)?.pid ?? '';
      if (record && present(seat)) return 0;
      return now - (ticker.seen[id] ?? ticker.loadedAt);
    },
    [now, present, ticker.loadedAt, ticker.seen, view.hand, view.seats],
  );

  const botSecrets = useMemo(() => {
    const map = new Map<number, HandSecrets>();
    if (!hand || !runs) return map;
    for (const seat of hand.order) {
      const snap = hand.seats.find((candidate) => candidate.s === seat);
      if (!snap?.lv) continue;
      const own =
        hand.rn === pid
          ? handSecrets(roomId, snap.pid, hand.h, positions)
          : received.h === hand.h
            ? (received.map.get(seat) ?? null)
            : savedSecrets(roomId, snap.pid, hand.h, positions);
      if (own) map.set(seat, own);
    }
    return map;
  }, [hand, pid, positions, received, roomId, runs]);

  const controlled = useMemo((): Controlled[] => {
    const list: Controlled[] = [];
    if (!hand) return list;
    if (secrets && myIndex >= 0 && handSeat !== null) list.push({ seat: handSeat, index: myIndex, secrets, bot: false });
    for (const [seat, own] of botSecrets) list.push({ seat, index: hand.order.indexOf(seat), secrets: own, bot: true });
    return list;
  }, [botSecrets, hand, handSeat, myIndex, secrets]);

  const holeAt = useCallback(
    (index: number): readonly [number, number] | null => {
      const [first, second] = holePositions(index, count);
      const a = slots[first];
      const b = slots[second];
      return typeof a === 'number' && typeof b === 'number' ? [a, b] : null;
    },
    [count, slots],
  );

  const runout = truth?.runout === true && truth.phase !== 'aborted';
  const runoutBase = truth ? (STREET_BOARD[truth.street] ?? 5) : 0;
  const revealed = !hand || !runout ? knownCount : Math.min(knownCount, Math.max(runoutBase, reveal.h === hand.h ? reveal.count : 0));
  const board = useMemo(() => knownBoard.map((card, index) => (index < revealed ? card : null)), [knownBoard, revealed]);

  useEffect(() => {
    if (!hand || !runout) return;
    const current = reveal.h === hand.h ? reveal : { h: hand.h, count: Math.min(knownCount, runoutBase), at: now };
    let next = current;
    const wait = current.count <= runoutBase ? RUNOUT_FIRST_MS : RUNOUT_STEP_MS;
    if (knownCount > current.count && now - current.at >= wait) {
      next = { h: hand.h, count: Math.min(knownCount, current.count < 3 ? 3 : current.count + 1), at: now };
    }
    if (next === reveal) return;
    const timer = setTimeout(() => {
      setReveal(next);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [hand, knownCount, now, reveal, runout, runoutBase]);

  const game = useMemo((): HandState | null => {
    if (!hand || !truth) return null;
    if (revealed >= knownCount) return truth;
    return playHand({ hand, acts: view.acts, timeouts: view.timeouts, gone: goneSeats, board, shown: engineShown, aborted: view.abort !== null });
  }, [board, engineShown, goneSeats, hand, knownCount, revealed, truth, view.abort, view.acts, view.timeouts]);

  const shown = useMemo((): ReadonlyMap<number, readonly [number, number]> => {
    if (!game || game.phase === 'aborted') return NO_SHOWN;
    if (game.phase === 'complete') return rawShown;
    if (game.phase !== 'showdown') return NO_SHOWN;
    const result = new Map<number, readonly [number, number]>();
    for (const player of game.players) if (player.shown) result.set(player.seat, player.shown);
    return result;
  }, [game, rawShown]);

  const dealt = hand
    ? hand.order.every((seat, index) =>
        hand.order.every((_, other) => other === index || view.keys.get(seat)?.keys[holePositions(other, count)[0]] !== undefined),
      )
    : false;
  const stage: Stage = !hand ? 'idle' : isDone(game) ? 'done' : !sealed ? 'shuffling' : !dealt ? 'dealing' : 'playing';
  const bettingOpen = stage === 'playing' && game?.phase === 'betting';
  const myTurn = bettingOpen && handSeat !== null && game?.toAct === handSeat;

  const shuffleProgress = useMemo(() => {
    const total = Math.max(1, count * 2 - 1);
    const done = view.passes.filter(Boolean).length + view.rekeys.filter(Boolean).length;
    const pass = view.passes.findIndex((value) => !value);
    const rekey = view.rekeys.findIndex((value) => !value);
    const waitingIndex = pass >= 0 ? pass : rekey;
    return { done, total, waiting: hand && waitingIndex >= 0 ? (hand.order[waitingIndex] ?? null) : null };
  }, [count, hand, view.passes, view.rekeys]);

  const turnKey = hand && truth ? `${hand.h}:${truth.street}:${truth.turn}:${truth.phase}:${stage}:${truth.showNext ?? ''}:${shuffleProgress.done}` : '';
  const turnStart = useFirstSeen(turnKey);
  const doneAt = useFirstSeen(hand && isDone(game) ? hand.h : '');

  const eligibleSeats = useMemo(() => {
    const done = !hand || isDone(game);
    const seats = view.seats
      .map((record, seat) => ({ record, seat }))
      .filter(({ record, seat }) => record && !record.out && present(seat) && (!done || stackFor(view, game, seat) > 0))
      .map(({ seat }) => seat);
    return seats.some((seat) => view.seats[seat]?.lv === undefined) ? seats : [];
  }, [game, hand, present, view]);
  const startableAt = useFirstSeen(!hand && eligibleSeats.length >= 2 ? `start:${eligibleSeats.join(',')}` : '');

  const startsAt = useMemo(() => {
    if (eligibleSeats.length < 2) return null;
    if (!hand) return startableAt === null ? null : startableAt + START_MS;
    if (!isDone(game) || doneAt === null) return null;
    return doneAt + (game?.phase === 'complete' && game.result && !game.result.uncontested ? SHOWDOWN_RESULT_MS : RESULT_MS);
  }, [doneAt, eligibleSeats.length, game, hand, startableAt]);

  const clock = useMemo((): Clock | null => {
    if (!hand || !game || !bettingOpen || game.toAct === null || turnStart === null) return null;
    return { start: turnStart, timer: view.cfg.timer, bank: present(game.toAct) ? bankLeft(hand, game, game.toAct) : 0 };
  }, [bettingOpen, game, hand, present, turnStart, view.cfg.timer]);

  const left = useCallback((seat: number): boolean => gone(seat) || !view.seats[seat], [gone, view.seats]);

  const waiting = useMemo((): Waiting | null => {
    if (!hand || !truth || view.abort || isDone(truth) || turnStart === null) return null;
    const blocked = blockingSeats(view, truth, count);
    const pick = blocked.find(left) ?? blocked.find((seat) => !present(seat)) ?? blocked[0];
    if (pick !== undefined) {
      const away = left(pick) || !present(pick);
      const at = left(pick) ? now : away ? now + Math.max(0, ABSENT_MS - absentFor(pick)) : turnStart + STUCK_MS;
      return { seat: pick, away, outcome: 'cancel', at, since: turnStart };
    }
    if (bettingOpen && clock && truth.toAct !== null && !present(truth.toAct)) {
      return { seat: truth.toAct, away: true, outcome: 'fold', at: clock.start + clock.timer * 1000 + GRACE_MS, since: clock.start };
    }
    if (truth.phase === 'showdown' && truth.showNext !== null && !present(truth.showNext)) {
      return { seat: truth.showNext, away: true, outcome: 'muck', at: now + Math.max(0, ABSENT_MS - absentFor(truth.showNext)), since: turnStart };
    }
    return null;
  }, [absentFor, bettingOpen, clock, count, hand, left, now, present, truth, turnStart, view]);

  const authorityRank = useMemo(() => {
    if (mySeat === null) return -1;
    const ranked = view.seats
      .map((record, seat) => (record && record.lv === undefined && present(seat) ? record.pid : ''))
      .filter(Boolean)
      .sort();
    return ranked.indexOf(pid);
  }, [mySeat, pid, present, view.seats]);

  const live = useRef<Live>({
    view,
    game,
    truth,
    hand,
    mySeat,
    handSeat,
    myIndex,
    secrets,
    stage,
    turnStart,
    myTurn,
    runs,
    backup,
    pid,
    meId: me.id,
  });
  useLayoutEffect(() => {
    live.current = { view, game, truth, hand, mySeat, handSeat, myIndex, secrets, stage, turnStart, myTurn, runs, backup, pid, meId: me.id };
    presentPids.current = view.seats.flatMap((record, seat) => (record && present(seat) ? [record.pid] : []));
  });

  useEffect(() => {
    const deck = createDeckClient();
    deckRef.current = deck;
    const tick = setInterval(() => {
      const at = Date.now();
      setTicker((previous) => {
        const seen = { ...previous.seen };
        for (const id of presentPids.current) seen[id] = at;
        return { now: at, loadedAt: previous.loadedAt, seen };
      });
    }, TICK_MS);
    return () => {
      clearInterval(tick);
      deck.stop();
      deckRef.current = null;
    };
  }, []);

  const write = useCallback(
    (key: string, value: JsonValue): void => {
      const text = json(value);
      const previous = written.current.get(key);
      if (json(state[key] ?? null) === text) return;
      if (previous && previous.text === text && Date.now() - previous.at < 2000) return;
      written.current.set(key, { text, at: Date.now() });
      setState(key, value);
    },
    [setState, state],
  );

  useEffect(() => {
    const deck = deckRef.current;
    if (!deck || !hand || controlled.length === 0 || view.abort) return;
    const run = (flight: string, target: string, compute: () => Promise<string[]>): void => {
      if (inFlight.current.has(flight)) return;
      inFlight.current.add(flight);
      compute()
        .then((values) => {
          if (live.current.hand?.h === hand.h) write(target, { h: hand.h, v: values });
        })
        .catch(() => {
          inFlight.current.delete(flight);
        });
    };
    for (const { index: i, secrets: own } of controlled) {
      if (!view.passes[i] && (i === 0 || view.passes[i - 1])) {
        const input = i === 0 ? [...PLAIN_DECK] : (view.passes[i - 1] ?? []);
        run(`x${i}:${hand.h}`, passKey(i), () =>
          i < count - 1
            ? deck.run<string[]>({ op: 'shuffle', values: input, key: own.shuffle })
            : deck.run<string[]>({ op: 'pick', values: input, keys: own.positions }),
        );
      }
      const input = i === 0 ? view.passes[count - 1] : view.rekeys[i - 1];
      if (i < count - 1 && !view.rekeys[i] && input) {
        run(`y${i}:${hand.h}`, rekeyKey(i), () => deck.run<string[]>({ op: 'rekey', values: input, key: own.shuffle, keys: own.positions }));
      }
    }
  }, [controlled, count, hand, view.abort, view.passes, view.rekeys, write]);

  useEffect(() => {
    if (!hand || !sealed || !truth || view.abort) return;
    const boards = boardPositions(count);
    const needed = Math.max(truth.boardNeeded, truth.boardShown, STREET_BOARD[truth.street] ?? 0);
    const boardCards = knownBoard.filter(isCard);
    for (const entry of controlled) {
      const current = view.keys.get(entry.seat);
      if (current?.gone) continue;
      const wanted = new Set<number>();
      hand.order.forEach((_, other) => {
        if (other !== entry.index) for (const position of holePositions(other, count)) wanted.add(position);
      });
      const player = truth.players[entry.index];
      const early = !entry.bot && player?.folded === true && !isDone(truth) && earlyReleaseSafe(view, hand, truth, entry.index);
      if (truth.runout || early) for (const position of boards) wanted.add(position);
      for (const position of boards.slice(0, needed)) wanted.add(position);
      let muck = current?.muck ?? false;
      let show = current?.show ?? false;
      const mine = holePositions(entry.index, count);
      const hole = entry.bot ? holeAt(entry.index) : myHole;
      if (truth.phase === 'showdown' && player && !player.folded) {
        if (truth.runout) for (const position of mine) wanted.add(position);
        else if (truth.showNext === entry.seat && hole && boardCards.length === 5 && !muck) {
          if (mustShow(truth, entry.seat, hole, boardCards)) for (const position of mine) wanted.add(position);
          else muck = true;
        }
      }
      if (!entry.bot && voluntaryShow === hand.h && truth.phase === 'complete') {
        show = true;
        for (const position of mine) wanted.add(position);
      }
      const keys: Record<number, string> = { ...current?.keys };
      let changed = muck !== (current?.muck ?? false) || show !== (current?.show ?? false);
      for (const position of wanted) {
        const key = entry.secrets.positions[position];
        if (keys[position] !== undefined || !key) continue;
        keys[position] = key;
        changed = true;
      }
      if (changed) write(keysKey(entry.seat), { h: hand.h, k: keys, ...(muck ? { m: 1 } : {}), ...(show ? { w: 1 } : {}) });
    }
  }, [controlled, count, hand, holeAt, knownBoard, myHole, sealed, truth, view, voluntaryShow, write]);

  useEffect(() => {
    const deck = deckRef.current;
    if (!deck || !hand || !sealed) return;
    const owned = new Map(controlled.map((entry) => [entry.seat, entry.secrets]));
    const items: { position: number; value: string; keys: string[] }[] = [];
    for (let position = 0; position < positions; position++) {
      const value = sealed[position];
      if (slots[position] !== undefined || !value) continue;
      const keys = hand.order.map((seat) => view.keys.get(seat)?.keys[position] ?? owned.get(seat)?.positions[position]);
      if (keys.every((key): key is string => key !== undefined)) items.push({ position, value, keys });
    }
    if (items.length === 0) return;
    const flight = `open:${hand.h}:${items.map((item) => item.position).join(',')}`;
    if (inFlight.current.has(flight)) return;
    inFlight.current.add(flight);
    deck
      .run<(number | null)[]>({ op: 'open', items: items.map(({ value, keys }) => ({ value, keys })) })
      .then((opened) => {
        setCards((previous) => {
          const next: Record<number, CardSlot> = { ...(previous.h === hand.h ? previous.slots : {}) };
          items.forEach((item, index) => {
            next[item.position] = opened[index] ?? 'invalid';
          });
          return { h: hand.h, slots: next };
        });
      })
      .catch(() => {
        inFlight.current.delete(flight);
      });
  }, [controlled, hand, positions, sealed, slots, view.keys]);

  useEffect(() => {
    if (!hand || view.abort) return;
    const values = Object.values(slots);
    const numbers = values.filter((value): value is number => typeof value === 'number');
    if (values.includes('invalid') || new Set(numbers).size !== numbers.length) write('ab', { h: hand.h, w: 'card' });
  }, [hand, slots, view.abort, write]);

  useEffect(() => {
    if (mySeat === null || !view.abortedBy || view.abortedBy !== pid) return;
    const record = view.seats[mySeat];
    if (record && !record.out) write(seatKey(mySeat), { ...record, out: true } as unknown as JsonValue);
  }, [mySeat, pid, view.abortedBy, view.seats, write]);

  const duplicate = mySeat !== null && view.seats[mySeat]?.sid !== me.id && presentIds.has(view.seats[mySeat]?.sid ?? '');

  useEffect(() => {
    if (mySeat === null || duplicate) return;
    const record = view.seats[mySeat];
    if (!record) return;
    if (record.sid !== me.id && now - ticker.loadedAt < RECLAIM_MS) return;
    if (record.sid !== me.id || record.nm !== me.name || record.co !== me.color || record.av !== me.avatar) {
      write(seatKey(mySeat), { ...record, sid: me.id, nm: me.name, co: me.color, av: me.avatar });
    }
  }, [duplicate, me.avatar, me.color, me.id, me.name, mySeat, now, ticker.loadedAt, view.seats, write]);

  useEffect(() => {
    if (!duplicate) return;
    const timer = setTimeout(() => {
      const fresh = `p${crypto.randomUUID().replaceAll('-', '').slice(0, 15)}`;
      adoptPlayerId(roomId, fresh);
      setPid(fresh);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [duplicate, roomId]);

  const reclaim = useMemo(() => {
    if (mySeat !== null || !me.avatar) return null;
    const playable = (seat: number, owner: string): boolean =>
      !hand?.order.includes(seat) ||
      !hand.seats.some((snap) => snap.s === seat && snap.pid === owner) ||
      savedSecrets(roomId, owner, hand.h, positions) !== null;
    const seat = view.seats.findIndex(
      (record, index) =>
        record !== null &&
        record.av === me.avatar &&
        !presentIds.has(record.sid) &&
        absentFor(index) > RECLAIM_MS &&
        playable(index, record.pid),
    );
    return seat >= 0 ? (view.seats[seat]?.pid ?? null) : null;
  }, [absentFor, hand, me.avatar, mySeat, positions, presentIds, roomId, view.seats]);

  useEffect(() => {
    if (!reclaim || reclaim === pid) return;
    adoptPlayerId(roomId, reclaim);
    const timer = setTimeout(() => {
      setPid(reclaim);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [pid, reclaim, roomId]);

  const act = useCallback(
    (kind: ActKind, amount = 0): void => {
      const current = live.current;
      const g = current.game;
      const h = current.hand;
      const seat = current.handSeat;
      if (!g || !h || seat === null || g.toAct !== seat || g.phase !== 'betting' || current.stage !== 'playing') return;
      const elapsed = current.turnStart === null ? 0 : (Date.now() - current.turnStart) / 1000;
      const used = Math.max(0, Math.ceil(elapsed - current.view.cfg.timer));
      const list = (current.view.acts[seat] ?? []).map((entry) => ({ t: entry.t, k: entry.k, v: entry.v, u: entry.u }));
      write(actsKey(seat), { h: h.h, l: [...list, { t: g.turn, k: kind, v: Math.round(amount), u: used }] });
      setPre({ action: null, amount: 0, h: '' });
    },
    [write],
  );

  const release = useCallback(
    (leaving: boolean): boolean => {
      const { view: v, truth: g, hand: h, handSeat: seat, myIndex: index, secrets: keys } = live.current;
      if (!h || !g || seat === null || index < 0 || !keys || isDone(g) || v.abort) return false;
      const current = v.keys.get(seat);
      if (current?.gone) return false;
      const player = g.players[index];
      const total = h.order.length;
      const released: Record<number, string> = { ...current?.keys };
      const add = (position: number): void => {
        const key = keys.positions[position];
        if (key) released[position] = key;
      };
      h.order.forEach((_, other) => {
        if (other !== index) holePositions(other, total).forEach(add);
      });
      if (g.runout || earlyReleaseSafe(v, h, g, index)) boardPositions(total).forEach(add);
      const reveal = leaving && player !== undefined && !player.folded && (player.allIn || g.phase === 'showdown');
      if (reveal) holePositions(index, total).forEach(add);
      if (!leaving && Object.keys(released).length === Object.keys(current?.keys ?? {}).length) return false;
      write(keysKey(seat), {
        h: h.h,
        k: released,
        ...(leaving ? { g: 1 } : {}),
        ...(current?.muck ? { m: 1 } : {}),
        ...(reveal || current?.show ? { w: 1 } : {}),
      });
      return true;
    },
    [write],
  );
  const sendRef = useRef(send);
  const writeRef = useRef(write);
  useLayoutEffect(() => {
    sendRef.current = send;
    writeRef.current = write;
  });

  const handOver = useCallback((): boolean => {
    const { view: v, truth: g, hand: h, runs: running, backup: next } = live.current;
    if (!h || !g || !running || isDone(g) || v.abort || !next || v.backup?.pid !== next.pid) return false;
    writeRef.current('rn', { h: h.h, pid: next.pid, sid: next.sid });
    for (const timer of botTimers.current.values()) if (timer) clearTimeout(timer);
    botTimers.current.clear();
    setHandedOff(h.h);
    return true;
  }, []);

  useEffect(() => {
    if (!runs || !hand || botSecrets.size === 0 || !backup || isDone(truth) || view.abort) return;
    if (view.backup?.pid === backup.pid) return;
    const key = `${hand.h}:${backup.pid}`;
    if (now - (copySent.current.get(key) ?? 0) < COPY_RETRY_MS) return;
    copySent.current.set(key, now);
    const copy: Record<string, JsonValue> = {};
    for (const [seat, value] of botSecrets) copy[String(seat)] = { shuffle: value.shuffle, positions: value.positions };
    send({ pk: 'bots', h: hand.h, to: backup.pid, s: copy }, backup.sid);
  }, [backup, botSecrets, hand, now, runs, send, truth, view.abort, view.backup]);

  useEffect(
    () =>
      subscribe((body, from) => {
        if (typeof body !== 'object' || body === null || Array.isArray(body) || body.pk !== 'bots') return;
        const current = live.current;
        const h = current.hand;
        const given = body.s;
        if (!h || body.h !== h.h || body.to !== current.pid || isDone(current.truth) || typeof given !== 'object' || given === null || Array.isArray(given)) return;
        const sender = current.view.run?.pid ?? h.rn;
        const senders = [current.view.run?.sid ?? h.rs, current.view.seats.find((record) => record?.pid === sender)?.sid];
        if (!senders.includes(from)) return;
        const total = deckPositions(h.order.length);
        const map = new Map<number, HandSecrets>();
        for (const [key, raw] of Object.entries(given)) {
          const seat = Number(key);
          const snap = h.seats.find((candidate) => candidate.s === seat);
          if (!snap?.lv || !h.order.includes(seat) || typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
          const { shuffle, positions: keys } = raw;
          if (!isDeckKey(shuffle) || !Array.isArray(keys) || keys.length !== total || !keys.every(isDeckKey)) continue;
          const own: HandSecrets = { h: h.h, shuffle, positions: keys };
          keepSecrets(roomId, snap.pid, own);
          map.set(seat, own);
        }
        if (map.size === 0) return;
        setReceived({ h: h.h, map });
        writeRef.current('bk', { h: h.h, pid: current.pid });
      }),
    [roomId, subscribe],
  );

  const copyHeld = hand !== null && (received.h === hand.h || (view.backup?.h === hand.h && view.backup.pid === pid));
  const runnerGoneSince = useFirstSeen(handRunning && runner !== null && !runs && !runnerHere && copyHeld ? `${hand.h}:${runner.pid}` : '');
  useEffect(() => {
    if (!hand || runnerGoneSince === null || now - runnerGoneSince < TAKEOVER_MS || view.abort) return;
    write('rn', { h: hand.h, pid, sid: me.id });
  }, [hand, me.id, now, pid, runnerGoneSince, view.abort, write]);

  const farewell = useCallback((): void => {
    release(true);
    handOver();
  }, [handOver, release]);

  useEffect(() => {
    const early = (): void => {
      const released = release(false);
      if (handOver() || released) settle(FLUSH_MS);
    };
    window.addEventListener('pagehide', early);
    window.addEventListener('beforeunload', early);
    return () => {
      window.removeEventListener('pagehide', early);
      window.removeEventListener('beforeunload', early);
    };
  }, [handOver, release]);

  const farewellRef = useRef(farewell);
  useLayoutEffect(() => {
    farewellRef.current = farewell;
  });
  const exitLater = useCallback((): void => {
    const timer = setTimeout(() => {
      pendingExits.delete(roomId);
      farewellRef.current();
    }, EXIT_DELAY_MS);
    pendingExits.set(roomId, timer);
  }, [roomId]);
  useEffect(() => {
    const pending = pendingExits.get(roomId);
    if (pending !== undefined) clearTimeout(pending);
    pendingExits.delete(roomId);
    return exitLater;
  }, [exitLater, roomId]);

  const preValid = (() => {
    if (!pre.action || pre.h !== hand?.h || !game || isDone(game) || handSeat === null || gone(handSeat)) return false;
    const player = game.players.find((candidate) => candidate.seat === handSeat);
    if (!player || player.folded || player.allIn) return false;
    const toCall = game.owe[handSeat] ?? 0;
    if (pre.action === 'check') return toCall === 0;
    if (pre.action === 'call') return toCall === pre.amount;
    return true;
  })();

  useEffect(() => {
    if (!myTurn || !game?.options || !preValid || !pre.action) return;
    const options = game.options;
    const kind: ActKind = pre.action === 'checkFold' ? (options.canCheck ? 'x' : 'f') : options.canCheck ? 'x' : 'c';
    const timer = setTimeout(() => {
      act(kind);
    }, PRE_ACTION_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [act, game?.options, myTurn, pre.action, preValid]);

  useEffect(() => {
    if (!myTurn || !clock || !game?.options || handSeat === null) return;
    if (now < clock.start + (clock.timer + clock.bank) * 1000) return;
    act(game.options.canCheck ? 'x' : 'f');
    const record = view.seats[handSeat];
    if (record) write(seatKey(handSeat), { ...record, out: true } as unknown as JsonValue);
  }, [act, clock, game?.options, handSeat, myTurn, now, view.seats, write]);

  useEffect(() => {
    const timers = botTimers.current;
    return () => {
      for (const timer of timers.values()) if (timer) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const deck = deckRef.current;
    const timers = botTimers.current;
    if (!deck || !hand || !truth || !bettingOpen || truth.toAct === null || view.abort || turnStart === null) return;
    const seat = truth.toAct;
    if (!botSecrets.has(seat)) return;
    const hole = holeAt(hand.order.indexOf(seat));
    const key = `${hand.h}:${truth.turn}`;
    if (!hole || timers.has(key)) return;
    for (const old of timers.keys()) if (!old.startsWith(`${hand.h}:`)) timers.delete(old);
    const level = view.seats[seat]?.lv ?? hand.seats.find((snap) => snap.s === seat)?.lv ?? 'normal';
    const spot = botSpot(truth, hand.bb, seat, hole, knownBoard.filter(isCard), level);
    if (!spot) return;
    const humansIn = truth.players.some((player) => !player.folded && !handBot(player.seat));
    const due = turnStart + BOT_MIN_MS + Math.random() * (humansIn ? BOT_SPREAD_MS : BOT_ALONE_MS);
    const { h } = hand;
    const turn = truth.turn;
    timers.set(key, null);
    deck
      .run<BotMove>({ op: 'bot', spot, seed: Math.floor(Math.random() * 2 ** 32) })
      .then((move) => {
        if (!timers.has(key)) return;
        const timer = setTimeout(
          () => {
            const current = live.current;
            const g = current.truth;
            if (!current.runs || current.hand?.h !== h || !g || g.phase !== 'betting' || g.toAct !== seat || g.turn !== turn || current.stage !== 'playing') return;
            const list = (current.view.acts[seat] ?? []).map((entry) => ({ t: entry.t, k: entry.k, v: entry.v, u: entry.u }));
            writeRef.current(actsKey(seat), { h, l: [...list, { t: turn, k: move.k, v: Math.round(move.v), u: 0 }] });
          },
          Math.max(0, due - Date.now()),
        );
        timers.set(key, timer);
      })
      .catch(() => {
        timers.delete(key);
      });
  }, [bettingOpen, botSecrets, hand, handBot, holeAt, knownBoard, truth, turnStart, view.abort, view.seats]);

  useEffect(() => {
    if (authorityRank < 0) return;
    const stagger = authorityRank * 1500;
    const done = isDone(game);
    if (
      hand &&
      game &&
      done &&
      authorityRank === 0 &&
      view.history[0]?.n !== hand.n &&
      historyWritten.current !== hand.n &&
      doneAt !== null &&
      now - doneAt > 800
    ) {
      historyWritten.current = hand.n;
      write('hist', [summarize(hand, game, board, rawShown, view.abort, now), ...view.history].slice(0, MAX_HISTORY) as unknown as JsonValue);
    }
    if (startsAt !== null && now >= startsAt + stagger) {
      const upcoming = (hand?.n ?? 0) + 1;
      const recent = startedHand.current;
      if (!recent || recent.n !== upcoming || now - recent.at > 12_000) {
        const next = nextHand(view, game, eligibleSeats, now, { pid, sid: me.id });
        if (next) {
          startedHand.current = { n: next.n, at: now };
          write('hand', next as unknown as JsonValue);
          for (let index = next.order.length; index < SEAT_COUNT; index++) write(passKey(index), null);
          for (let index = Math.max(0, next.order.length - 1); index < SEAT_COUNT - 1; index++) write(rekeyKey(index), null);
          for (let seat = 0; seat < SEAT_COUNT; seat++) {
            if (next.order.includes(seat)) continue;
            write(keysKey(seat), null);
            write(actsKey(seat), null);
          }
          write('to', null);
          write('ab', null);
          write('rn', null);
          write('bk', null);
          return;
        }
      }
    }
    if (!hand || !truth || view.abort || isDone(truth) || turnStart === null) return;
    const timeouts = { h: hand.h, t: [...view.timeouts], m: [...view.forcedMucks] };
    if (bettingOpen && truth.phase === 'betting' && truth.toAct !== null && truth.toAct !== handSeat && clock) {
      const away = !present(truth.toAct);
      const deadline = clock.start + (clock.timer + (away ? 0 : clock.bank)) * 1000 + GRACE_MS + stagger;
      if (now > deadline && !view.timeouts.has(truth.turn)) {
        write('to', { ...timeouts, t: [...timeouts.t, truth.turn] });
        return;
      }
    }
    const blocked = blockingSeats(view, truth, count);
    const pick = blocked.find(left) ?? blocked.find((seat) => !present(seat)) ?? blocked[0];
    if (pick !== undefined) {
      const away = left(pick) || !present(pick);
      if (left(pick) || (away && absentFor(pick) > ABSENT_MS + stagger) || now - turnStart > STUCK_MS + stagger) {
        const blamed = hand.seats.find((snap) => snap.s === pick)?.pid ?? '';
        write('ab', { h: hand.h, w: away ? 'left' : 'stuck', s: pick, ...(away && !handBot(pick) ? { p: blamed } : {}) });
      }
      return;
    }
    if (truth.phase === 'showdown' && truth.showNext !== null && truth.showNext !== handSeat && !view.forcedMucks.has(truth.showNext)) {
      const seat = truth.showNext;
      if (left(seat) || absentFor(seat) > ABSENT_MS + stagger || now - turnStart > (view.cfg.timer + 10) * 1000 + stagger) {
        write('to', { ...timeouts, m: [...timeouts.m, seat] });
      }
    }
  }, [
    absentFor,
    authorityRank,
    bettingOpen,
    board,
    clock,
    count,
    doneAt,
    eligibleSeats,
    game,
    hand,
    handBot,
    handSeat,
    left,
    me.id,
    now,
    pid,
    present,
    rawShown,
    startsAt,
    truth,
    turnStart,
    view,
    write,
  ]);

  useEffect(() => {
    if (authorityRank !== 0) return;
    const running = hand !== null && !isDone(game);
    view.seats.forEach((record, seat) => {
      if (!record || (running && hand.order.includes(seat))) return;
      if (record.lv !== undefined) {
        if (record.out) write(seatKey(seat), null);
        else if (!running && stackFor(view, game, seat) <= 0) {
          write(seatKey(seat), { ...record, buy: record.buy + view.cfg.buyIn * blindsFor(view.cfg, Date.now()).bb } as unknown as JsonValue);
        }
        return;
      }
      if (!present(seat) && absentFor(seat) > SEAT_IDLE_MS) write(seatKey(seat), null);
    });
  }, [absentFor, authorityRank, game, hand, present, view, write]);

  const setPreAction = useCallback(
    (action: PreAction, amount = 0): void => {
      setPre({ action, amount, h: action ? (hand?.h ?? '') : '' });
    },
    [hand?.h],
  );

  const isFree = useCallback(
    (seat: number): boolean => !view.seats[seat] && !(hand !== null && !isDone(game) && hand.order.includes(seat)),
    [game, hand, view.seats],
  );
  const freeSeats = useCallback((): number[] => Array.from({ length: SEAT_COUNT }, (_, seat) => seat).filter(isFree), [isFree]);
  const freeRef = useRef(freeSeats);
  useLayoutEffect(() => {
    freeRef.current = freeSeats;
  });

  const claim = useCallback(
    (seat: number, buy: number): void => {
      const record: SeatRecord = {
        pid,
        sid: me.id,
        nm: me.name,
        co: me.color,
        av: me.avatar,
        buy: Math.max(1, Math.round(buy)),
        out: false,
        at: Date.now(),
      };
      write(seatKey(seat), record as unknown as JsonValue);
    },
    [me.avatar, me.color, me.id, me.name, pid, write],
  );

  const sit = useCallback(
    (seat: number, buy: number): void => {
      if (mySeat !== null) return;
      const free = freeSeats();
      const target = free.includes(seat) ? seat : free[Math.floor(Math.random() * free.length)];
      if (target === undefined) return;
      setSitting({ seat: target, buy, tries: 0 });
      claim(target, buy);
    },
    [claim, freeSeats, mySeat],
  );

  const claimRef = useRef(claim);
  useLayoutEffect(() => {
    claimRef.current = claim;
  });
  const takenBy = sitting ? (view.seats[sitting.seat]?.pid ?? null) : null;

  useEffect(() => {
    if (!sitting) return;
    if (takenBy === pid || (mySeat !== null && mySeat !== sitting.seat)) {
      const timer = setTimeout(() => {
        setSitting(null);
      }, 2500);
      return () => {
        clearTimeout(timer);
      };
    }
    if (takenBy === null) return;
    const timer = setTimeout(
      () => {
        const free = freeRef.current();
        const next = free[Math.floor(Math.random() * free.length)];
        if (next === undefined || sitting.tries >= 6) setSitting(null);
        else {
          setSitting({ seat: next, buy: sitting.buy, tries: sitting.tries + 1 });
          claimRef.current(next, sitting.buy);
        }
      },
      120 + Math.random() * 380,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [mySeat, pid, sitting, takenBy]);

  const leave = useCallback((): void => {
    const current = live.current;
    const seat = current.mySeat;
    if (seat === null) return;
    if (current.myTurn) act('f');
    farewell();
    write(seatKey(seat), null);
  }, [act, farewell, write]);

  const setSittingOut = useCallback(
    (out: boolean): void => {
      const record = mySeat === null ? null : view.seats[mySeat];
      if (record && mySeat !== null) write(seatKey(mySeat), { ...record, out } as unknown as JsonValue);
    },
    [mySeat, view.seats, write],
  );

  const addChips = useCallback(
    (amount: number): void => {
      const record = mySeat === null ? null : view.seats[mySeat];
      if (record && mySeat !== null && amount > 0) {
        write(seatKey(mySeat), { ...record, buy: record.buy + Math.round(amount), out: false } as unknown as JsonValue);
      }
    },
    [mySeat, view.seats, write],
  );

  const showCards = useCallback((): void => {
    if (hand) setVoluntaryShow(hand.h);
  }, [hand]);

  const saveConfig = useCallback(
    (next: Omit<TableConfig, 'since' | 'by'>): void => {
      const changed = next.rise !== view.cfg.rise || next.bb !== view.cfg.bb || next.sb !== view.cfg.sb;
      const since = next.rise > 0 ? (changed || view.cfg.since === 0 ? Date.now() : view.cfg.since) : 0;
      write('cfg', { ...next, since, by: me.name });
    },
    [me.name, view.cfg, write],
  );

  const addBot = useCallback(
    (level: BotLevel, seat?: number): void => {
      const free = freeSeats();
      const taken = view.seats.flatMap((record, index) => (record ? [index] : []));
      const target = seat !== undefined && free.includes(seat) ? seat : spreadSeat(free, mySeat === null ? taken : [...taken, mySeat]);
      if (target === undefined) return;
      const names = new Set(view.seats.map((record) => record?.nm));
      const pick = Math.max(0, BOT_NAMES.findIndex((name) => !names.has(name)));
      const record: SeatRecord = {
        pid: `b${randomId().slice(0, 15)}`,
        sid: 'bot',
        nm: BOT_NAMES[pick] ?? 'Bot',
        co: BOT_COLORS[pick] ?? '#5b5bd6',
        av: '',
        buy: view.cfg.buyIn * blindsFor(view.cfg, Date.now()).bb,
        out: false,
        at: Date.now(),
        lv: level,
      };
      write(seatKey(target), record as unknown as JsonValue);
    },
    [freeSeats, mySeat, view.cfg, view.seats, write],
  );

  const setBotLevel = useCallback(
    (seat: number, level: BotLevel): void => {
      const record = view.seats[seat];
      if (record?.lv !== undefined) write(seatKey(seat), { ...record, lv: level } as unknown as JsonValue);
    },
    [view.seats, write],
  );

  const removeBot = useCallback(
    (seat: number): void => {
      const record = view.seats[seat];
      if (record?.lv === undefined) return;
      const playing = hand !== null && !isDone(game) && hand.order.includes(seat);
      write(seatKey(seat), playing ? ({ ...record, out: true } as unknown as JsonValue) : null);
    },
    [game, hand, view.seats, write],
  );

  const isBot = useCallback((seat: number): boolean => (view.seats[seat] ? view.seats[seat]?.lv !== undefined : handBot(seat)), [handBot, view.seats]);

  const personFor = useCallback(
    (seat: number): Participant | null => {
      const record = view.seats[seat];
      if (!record || record.lv !== undefined) return null;
      if (record.pid === pid) return people.find((person) => person.isMe) ?? null;
      return peopleById.get(record.sid) ?? null;
    },
    [people, peopleById, pid, view.seats],
  );

  const stackOf = useCallback((seat: number): number => stackFor(view, game, seat), [game, view]);
  const iLeftHand = handSeat !== null && gone(handSeat) && !isDone(game);
  const canShowCards =
    game?.phase === 'complete' && handSeat !== null && myHole !== null && !rawShown.has(handSeat) && !gone(handSeat) && voluntaryShow !== hand?.h;

  return {
    view,
    mySeat,
    handSeat,
    game,
    board,
    shown,
    myHole,
    stage,
    shuffleProgress,
    clock,
    now,
    startsAt,
    doneAt,
    myTurn,
    waiting,
    iLeftHand,
    canShowCards,
    present,
    gone,
    isFree,
    isBot,
    runsBots: runs && botSecrets.size > 0,
    personFor,
    stackOf,
    preAction: preValid ? pre.action : null,
    preAmount: pre.amount,
    setPreAction,
    sit,
    leave,
    setSittingOut,
    addChips,
    act,
    showCards,
    saveConfig,
    addBot,
    setBotLevel,
    removeBot,
  };
}
