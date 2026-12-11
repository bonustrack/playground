import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { createDeckClient, type DeckClient } from '../poker/deckClient';
import { adoptPlayerId, freshId, hasIdentity, identitySupported, loadIdentity, openKeys, playerId, roundSecrets, sealKeys, type Identity, type RoundSecrets } from '../president/vault';
import { botAction } from './bots';
import {
  GENERALE,
  SEATS,
  TRUMPS,
  announcesBelote,
  apply,
  callOptions,
  check,
  dealOrder,
  legalCards,
  newGame,
  nextHand,
  withHand,
  type Action,
  type CallOptions,
  type Game,
  type Problem,
  type Trump,
} from './rules';
import {
  BOT_LEVEL,
  KEY,
  PLAIN,
  POSITIONS,
  isObj,
  readBots,
  readFlow,
  readGame,
  readGrants,
  readIntent,
  readKeys,
  readLive,
  readMembers,
  readReferee,
  readRound,
  readTable,
  readValues,
  rulesOf,
  sealedDeck,
  type Box,
  type CallKind,
  type Flow,
  type GameRecord,
  type Intent,
  type Level,
  type LiveSeat,
  type RoundRecord,
  type SeatInfo,
  type TableSettings,
} from './state';

export const ACTIVITY = 'coinche';
const SCOPE = 'coinche';
const TICK_MS = 400;
const SETTLE_MS = 1200;
const GRACE_MS = 6000;
const AWAY_MS = 15_000;
const BEAT_MS = 2000;
const BEAT_LOST_MS = 5000;
const REF_GRACE_MS = 4000;
export const END_MS = 9000;
export const PASSED_MS = 4500;
const DEAL_STUCK_MS = 60_000;
const HIDDEN_HANDOFF_MS = 5000;
const RECLAIM_MS = 3000;
const EXIT_DELAY_MS = 1500;
const REDEAL_MS = 12_000;
const TRICK_PAUSE_MS = 1500;
export const DEAL_STEP_MS = 55;
export const PACKET_PAUSE_MS = 260;
export const DEAL_MS = POSITIONS * DEAL_STEP_MS + 2 * PACKET_PAUSE_MS + 500;

export function dealTime(position: number, pattern: '332' | '323'): number {
  const packet = position < 12 ? 0 : position < (pattern === '332' ? 24 : 20) ? 1 : 2;
  return position * DEAL_STEP_MS + packet * PACKET_PAUSE_MS;
}
const BOT_NAMES = ['Camille', 'Hugo', 'Léa', 'Louis'];
const BOT_COLORS = ['#3b82f6', '#e5484d', '#30a46c', '#f76b15'];
const pendingExits = new Map<string, ReturnType<typeof setTimeout>>();

type Slot = number | 'invalid';

export type LobbySeat =
  | { kind: 'empty'; seat: number }
  | { kind: 'bot'; seat: number; level: Level; name: string; color: string }
  | { kind: 'human'; seat: number; pid: string; sid: string; name: string; color: string; avatar: string; isMe: boolean };

export type SeatStatus = 'here' | 'bot' | 'auto' | 'away' | 'stalled';

export interface CoincheTable {
  ready: boolean;
  supported: boolean;
  identityReady: boolean;
  cfg: TableSettings;
  seats: LobbySeat[];
  lobbySeat: number;
  watchers: number;
  game: GameRecord | null;
  round: RoundRecord | null;
  flow: Flow | null;
  g: Game | null;
  mySeat: number;
  refereeSeat: number;
  isReferee: boolean;
  hand: number[];
  handAt: Map<number, number>;
  handReady: boolean;
  legal: number[];
  options: CallOptions | null;
  counts: number[];
  dealProgress: { done: number; total: number };
  turnStart: number | null;
  now: number;
  myTurn: boolean;
  tampered: boolean;
  revoke: { seat: number; trick: number } | null;
  present: (seat: number) => boolean;
  personFor: (seat: number) => Participant | null;
  personOf: (sid: string) => Participant | null;
  status: (seat: number) => SeatStatus;
  problem: (card: number) => Problem | null;
  sit: (seat: number) => void;
  stand: () => void;
  setBot: (seat: number, level: Level | null) => void;
  setSetting: <K extends keyof TableSettings>(key: K, value: TableSettings[K]) => void;
  canStart: boolean;
  start: () => void;
  call: (kind: CallKind, points?: number, trump?: Trump) => void;
  play: (card: number) => void;
  leaveGame: () => void;
  backToSeat: () => void;
  endGame: () => void;
  benched: boolean;
}

const json = (value: unknown): string => JSON.stringify(value ?? null);
const roundId = (): string => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const NO_HANDS: null[] = [null, null, null, null];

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

function flowValue(flow: Flow): JsonValue {
  return flow as unknown as JsonValue;
}

function unplayedOf(flow: Flow, seat: number): number[] {
  const positions: number[] = [];
  flow.own.forEach((owner, position) => {
    if (owner === seat && flow.pc[position] === undefined) positions.push(position);
  });
  return positions;
}

export function dealPause(g: Game | null): number {
  return g && g.phase === 'bidding' && g.calls.length === 0 ? DEAL_MS : 0;
}

function restartOf(g: Game): Game {
  return { ...newGame(g.cfg, g.dealer, NO_HANDS), scores: [g.scores[0], g.scores[1]], history: [...g.history], deals: g.deals, played: g.played };
}

export function findRevoke(flow: Flow): { seat: number; trick: number } | null {
  const g = flow.g;
  if (!g.contract || g.tricks.length === 0) return null;
  const dealt: number[][] = Array.from({ length: SEATS }, () => []);
  for (const [position, card] of Object.entries(flow.pc)) dealt[flow.own[Number(position)] ?? 0]?.push(card);
  if (dealt.some((cards) => cards.length < g.tricks.length)) return null;
  let replay: Game = { ...g, phase: 'playing', hands: dealt.map((cards) => [...cards]), trick: [], tricks: [], belote: [], turn: g.contract.points === GENERALE ? g.contract.seat : (g.dealer + 1) % SEATS };
  for (const [index, trick] of g.tricks.entries()) {
    for (const play of trick.plays) {
      const next = apply(replay, { kind: 'play', seat: play.seat, card: play.card });
      if (!next) return { seat: play.seat, trick: index };
      replay = next.phase === 'playing' ? next : { ...next, phase: 'playing' };
    }
  }
  return null;
}

export function useCoinche({ roomId, me, people, state, setState, send, subscribe }: ActivityProps): CoincheTable {
  const supported = identitySupported();
  const [pid, setPid] = useState(() => playerId(roomId, SCOPE));
  const [identity, setIdentity] = useState<{ pid: string; value: Identity } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [loadedAt] = useState(() => Date.now());
  const [seen, setSeen] = useState<Readonly<Record<string, number>>>({});
  const [slots, setSlots] = useState<{ h: string; map: Record<number, Slot> }>({ h: '', map: {} });
  const [granted, setGranted] = useState<{ h: string; map: Record<number, string>; done: Record<string, true> }>({ h: '', map: {}, done: {} });
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const [stale, setStale] = useState<readonly string[]>([]);
  const stateRef = useRef(state);
  const beatsRef = useRef(new Map<string, number>());
  const sidsRef = useRef<string[]>([]);
  const deckRef = useRef<DeckClient | null>(null);
  const inFlight = useRef(new Set<string>());
  const presentRef = useRef<string[]>([]);
  const farewellRef = useRef<{ key: string; writes: [string, JsonValue][] } | null>(null);
  const botTimer = useRef<Map<string, number>>(new Map());
  const autoActed = useRef('');

  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);

  const put = useCallback(
    (key: string, value: JsonValue): void => {
      if (json(stateRef.current[key]) === json(value)) return;
      stateRef.current = { ...stateRef.current, [key]: value };
      setState(key, value);
    },
    [setState],
  );

  useEffect(() => {
    if (!supported) return;
    let live = true;
    void loadIdentity(roomId, pid, SCOPE).then((value) => {
      if (live) setIdentity({ pid, value });
    });
    return () => {
      live = false;
    };
  }, [pid, roomId, supported]);
  const me2 = identity?.pid === pid ? identity.value : null;

  useEffect(() => {
    const deck = createDeckClient();
    deckRef.current = deck;
    const startedAt = Date.now();
    const tick = setInterval(() => {
      const at = Date.now();
      setNow(at);
      setSeen((previous) => {
        const next = { ...previous };
        for (const key of presentRef.current) next[key] = at;
        return next;
      });
      setStale((previous) => {
        const next = sidsRef.current.filter((sid) => at - (beatsRef.current.get(sid) ?? startedAt) > BEAT_LOST_MS);
        return next.length === previous.length && next.every((sid, index) => previous[index] === sid) ? previous : next;
      });
    }, TICK_MS);
    const visibility = (): void => {
      setHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', visibility);
      deck.stop();
      deckRef.current = null;
    };
  }, []);

  const cfg = useMemo(() => readTable(state[KEY.cfg]), [state]);
  const members = useMemo(() => readMembers(state), [state]);
  const botLevels = useMemo(() => readBots(state[KEY.bots]), [state]);
  const game = useMemo(() => readGame(state[KEY.game]), [state]);
  const lives = useMemo((): (LiveSeat | null)[] => game?.seats.map((_, seat) => readLive(state[KEY.live(seat)], game, seat)) ?? [], [game, state]);
  const referee = useMemo(() => readReferee(state[KEY.referee], game), [game, state]);
  const round = useMemo(() => readRound(state[KEY.round], game), [game, state]);
  const flow = useMemo(() => readFlow(state[KEY.flow], round), [round, state]);
  const g = flow?.g ?? null;
  const h = round?.h ?? '';
  const lockers = useMemo(() => round?.lockers ?? [], [round]);
  const dealSeats = useMemo(() => (round && game ? dealOrder(round.dealer, game.cfg.deal) : []), [game, round]);

  const presentIds = useMemo(
    () => new Set(people.filter((person) => person.isMe || person.activity === ACTIVITY).map((person) => person.id)),
    [people],
  );
  const settled = Object.keys(state).length > 0 || now - loadedAt > SETTLE_MS;

  useEffect(
    () =>
      subscribe((body, from) => {
        if (isObj(body) && typeof body.beat === 'string') beatsRef.current.set(from, Date.now());
      }),
    [subscribe],
  );

  const [benched, setBenched] = useState<string | null>(null);
  const mySeat = useMemo(
    () => (game && benched !== game.id ? game.seats.findIndex((seat) => !seat.bot && seat.pid === pid) : -1),
    [benched, game, pid],
  );
  const seatOf = useMemo(() => game?.seats.findIndex((seat) => !seat.bot && seat.pid === pid) ?? -1, [game, pid]);

  const here = useCallback(
    (seat: number): boolean => {
      if (seat === mySeat) return true;
      const live = lives[seat];
      return live !== null && live !== undefined && !live.left && live.away === 0 && presentIds.has(live.sid) && !stale.includes(live.sid);
    },
    [lives, mySeat, presentIds, stale],
  );

  useLayoutEffect(() => {
    presentRef.current = game ? game.seats.flatMap((seat, index) => (!seat.bot && here(index) ? [seat.pid] : [])) : [];
    sidsRef.current = lives.flatMap((live, seat) => (live && seat !== mySeat && live.sid !== me.id ? [live.sid] : []));
  });

  const beatGame = game && mySeat >= 0 ? game.id : '';
  useEffect(() => {
    if (!beatGame) return;
    const beat = (): void => {
      send({ beat: beatGame });
    };
    beat();
    const timer = setInterval(beat, BEAT_MS);
    return () => {
      clearInterval(timer);
    };
  }, [beatGame, send]);

  const gameSeenAt = useFirstSeen(game?.id ?? '');
  const absentFor = useCallback(
    (seat: number): number => {
      const info = game?.seats[seat];
      if (!info || info.bot) return Number.POSITIVE_INFINITY;
      if (here(seat)) return 0;
      const live = lives[seat];
      if (live?.left) return Number.POSITIVE_INFINITY;
      return now - (seen[info.pid] ?? Math.max(loadedAt, gameSeenAt ?? now));
    },
    [game, gameSeenAt, here, lives, loadedAt, now, seen],
  );

  const humanControls = useCallback(
    (seat: number): boolean => {
      const info = game?.seats[seat];
      if (!info || info.bot) return false;
      if (here(seat)) return true;
      const live = lives[seat];
      if (live?.left) return false;
      return absentFor(seat) < (live?.hid ? Math.max(GRACE_MS, (game?.cfg.timer ?? 30) * 1000) : GRACE_MS);
    },
    [absentFor, game, here, lives],
  );

  const refereeSeat = referee?.seat ?? -1;
  const isReferee = mySeat >= 0 && refereeSeat === mySeat;
  const controllerOf = useCallback((seat: number): number => (humanControls(seat) ? seat : refereeSeat), [humanControls, refereeSeat]);

  const secrets = useMemo((): RoundSecrets | null => {
    if (!round || mySeat < 0 || !round.lockers.includes(mySeat)) return null;
    return roundSecrets(roomId, pid, round.h, POSITIONS, SCOPE);
  }, [mySeat, pid, roomId, round]);

  const secretOf = useCallback(
    (position: number): number => {
      if (!round) return -1;
      const owner = dealSeats[position] ?? -1;
      return round.lockers.includes(owner) ? owner : round.hold;
    },
    [dealSeats, round],
  );

  const passes = useMemo(() => lockers.map((_, index) => readValues(state[KEY.pass(index)], h)), [h, lockers, state]);
  const rekeys = useMemo(() => lockers.slice(1).map((_, index) => readValues(state[KEY.rekey(index)], h)), [h, lockers, state]);
  const sealed = round ? sealedDeck(passes, rekeys, lockers.length) : null;
  const published = useMemo(() => {
    const map = new Map<number, Record<number, string>>();
    for (const seat of lockers) {
      const keys = readKeys(state[KEY.keys(seat)], h);
      if (keys) map.set(seat, keys);
    }
    return map;
  }, [h, lockers, state]);
  const intents = useMemo(() => game?.seats.map((_, seat) => readIntent(state[KEY.intent(seat)], h)) ?? [], [game, h, state]);
  const grants = useMemo(() => game?.seats.map((_, seat) => readGrants(state[KEY.grants(seat)], h)) ?? [], [game, h, state]);

  const grantedTo = useMemo(() => {
    const map = new Map<number, Set<number>>();
    grants.forEach((boxes) => {
      for (const box of boxes) {
        const set = map.get(box.to) ?? new Set<number>();
        for (const position of box.ps) set.add(position);
        map.set(box.to, set);
      }
    });
    return map;
  }, [grants]);

  const kvAll = useMemo(() => {
    const all: Record<number, string> = { ...flow?.kv };
    if (isReferee && flow) for (const intent of intents) if (intent?.m === 'p' && intent.st === flow.st) Object.assign(all, intent.kv);
    return all;
  }, [flow, intents, isReferee]);

  const myGrants = granted.h === h ? granted.map : null;

  const mySecretKey = useCallback(
    (position: number): string | undefined => {
      if (secrets && secretOf(position) === mySeat) return secrets.positions[position];
      return myGrants?.[position] ?? kvAll[position];
    },
    [kvAll, myGrants, mySeat, secretOf, secrets],
  );

  const fullyPublished = useCallback(
    (seat: number): boolean => {
      if (!sealed) return false;
      const keys = published.get(seat) ?? {};
      for (let position = 0; position < POSITIONS; position++) if (secretOf(position) !== seat && keys[position] === undefined) return false;
      return true;
    },
    [published, sealed, secretOf],
  );

  const holds = useCallback(
    (seat: number, position: number): boolean => secretOf(position) === seat || (grantedTo.get(seat)?.has(position) ?? false) || kvAll[position] !== undefined,
    [grantedTo, kvAll, secretOf],
  );

  useEffect(() => {
    const deck = deckRef.current;
    if (!deck || !round || !secrets || !flow || flow.ph !== 'deal') return;
    const index = round.lockers.indexOf(mySeat);
    const count = round.lockers.length;
    if (index < 0) return;
    const run = (flight: string, target: string, compute: () => Promise<string[]>): void => {
      if (inFlight.current.has(flight)) return;
      inFlight.current.add(flight);
      compute()
        .then((values) => {
          if (readRound(stateRef.current[KEY.round], readGame(stateRef.current[KEY.game]))?.h === round.h) put(target, { h: round.h, v: values });
        })
        .catch(() => {
          inFlight.current.delete(flight);
        });
    };
    if (!passes[index] && (index === 0 || passes[index - 1])) {
      const input = index === 0 ? [...PLAIN] : (passes[index - 1] ?? []);
      run(`x${index}:${round.h}`, KEY.pass(index), () =>
        index < count - 1
          ? deck.run<string[]>({ op: 'shuffle', values: input, key: secrets.shuffle })
          : deck.run<string[]>({ op: 'pick', values: input, keys: secrets.positions }),
      );
    }
    const input = index === 0 ? passes[count - 1] : rekeys[index - 1];
    if (index < count - 1 && !rekeys[index] && input) {
      run(`y${index}:${round.h}`, KEY.rekey(index), () => deck.run<string[]>({ op: 'rekey', values: input, key: secrets.shuffle, keys: secrets.positions }));
    }
  }, [flow, mySeat, passes, put, rekeys, round, secrets]);

  useEffect(() => {
    if (!round || !secrets || !sealed || mySeat < 0) return;
    const current = published.get(mySeat) ?? {};
    const keys: Record<number, string> = {};
    let changed = false;
    for (let position = 0; position < POSITIONS; position++) {
      if (secretOf(position) === mySeat) continue;
      const key = secrets.positions[position];
      if (!key) continue;
      keys[position] = key;
      if (current[position] !== key) changed = true;
    }
    if (changed) put(KEY.keys(mySeat), { h: round.h, k: keys });
  }, [mySeat, published, put, round, sealed, secretOf, secrets]);

  useEffect(() => {
    if (!me2 || !game || !round || mySeat < 0) return;
    const done = granted.h === round.h ? granted.done : {};
    grants.forEach((boxes, from) => {
      const fromPub = game.seats[from]?.pub;
      if (!fromPub) return;
      for (const box of boxes) {
        if (box.to !== mySeat) continue;
        const tag = `${from}:${box.ct.slice(0, 48)}`;
        if (done[tag] || inFlight.current.has(`g:${round.h}:${tag}`)) continue;
        inFlight.current.add(`g:${round.h}:${tag}`);
        void openKeys(me2, fromPub, round.h, from, mySeat, box, SCOPE).then((keys) => {
          setGranted((previous) => {
            const base = previous.h === round.h ? previous : { h: round.h, map: {}, done: {} };
            return { h: round.h, map: { ...base.map, ...keys }, done: { ...base.done, [tag]: true } };
          });
        });
      }
    });
  }, [game, granted, grants, me2, mySeat, round]);

  const slotMap = slots.h === h ? slots.map : null;

  useEffect(() => {
    const deck = deckRef.current;
    if (!deck || !round || !sealed) return;
    const items: { position: number; value: string; keys: string[] }[] = [];
    for (let position = 0; position < POSITIONS; position++) {
      if (slotMap?.[position] !== undefined) continue;
      const value = sealed[position];
      if (!value) continue;
      const secret = secretOf(position);
      const keys = round.lockers.map((locker) => {
        if (locker === secret) return mySecretKey(position);
        if (locker === mySeat && secrets) return secrets.positions[position];
        return published.get(locker)?.[position];
      });
      if (keys.every((key): key is string => key !== undefined)) items.push({ position, value, keys });
    }
    if (items.length === 0) return;
    const flight = `open:${round.h}:${items.map((item) => item.position).join(',')}`;
    if (inFlight.current.has(flight)) return;
    inFlight.current.add(flight);
    deck
      .run<(number | null)[]>({ op: 'open', items: items.map(({ value, keys }) => ({ value, keys })) })
      .then((opened) => {
        setSlots((previous) => {
          const map: Record<number, Slot> = { ...(previous.h === round.h ? previous.map : {}) };
          items.forEach((item, index) => {
            map[item.position] = opened[index] ?? 'invalid';
          });
          return { h: round.h, map };
        });
      })
      .catch(() => {
        inFlight.current.delete(flight);
      });
  }, [mySecretKey, mySeat, published, round, sealed, secretOf, secrets, slotMap]);

  const cardAt = useCallback(
    (position: number): number | null => {
      const slot = slotMap?.[position];
      return typeof slot === 'number' ? slot : null;
    },
    [slotMap],
  );

  const handOf = useCallback(
    (seat: number): { cards: number[]; positions: Map<number, number>; known: boolean } => {
      const positions = new Map<number, number>();
      let known = true;
      if (!flow) return { cards: [], positions, known: false };
      for (const position of unplayedOf(flow, seat)) {
        const card = cardAt(position);
        if (card === null) known = false;
        else positions.set(card, position);
      }
      return { cards: [...positions.keys()], positions, known };
    },
    [cardAt, flow],
  );

  const myHand = useMemo(() => (mySeat >= 0 ? handOf(mySeat) : { cards: [], positions: new Map<number, number>(), known: false }), [handOf, mySeat]);

  const counts = useMemo(() => {
    if (!flow || !game) return [];
    return game.seats.map((_, seat) => unplayedOf(flow, seat).length);
  }, [flow, game]);

  const tampered = useMemo(() => {
    if (!flow) return false;
    return Object.entries(flow.pc).some(([position, card]) => {
      const slot = slotMap?.[Number(position)];
      return slot === 'invalid' || (typeof slot === 'number' && slot !== card);
    });
  }, [flow, slotMap]);

  const revoke = useMemo(() => (flow && flow.ph === 'end' ? findRevoke(flow) : null), [flow]);

  const refHolds = useCallback(
    (seat: number): boolean => {
      if (!flow || refereeSeat < 0) return false;
      return unplayedOf(flow, seat).every((position) => holds(refereeSeat, position));
    },
    [flow, holds, refereeSeat],
  );

  const status = useCallback(
    (seat: number): SeatStatus => {
      const info = game?.seats[seat];
      if (!info) return 'away';
      if (!info.bot && humanControls(seat)) return here(seat) ? 'here' : 'away';
      const ok = refereeSeat >= 0 && here(refereeSeat) && refHolds(seat);
      if (info.bot) return ok ? 'bot' : 'stalled';
      return ok ? 'auto' : 'stalled';
    },
    [game, here, humanControls, refHolds, refereeSeat],
  );

  const backupSeat = useMemo(() => {
    if (!game || refereeSeat < 0) return -1;
    return game.seats.findIndex((seat, index) => !seat.bot && index !== refereeSeat && here(index));
  }, [game, here, refereeSeat]);

  useEffect(() => {
    if (!me2 || !game || !round || !flow || mySeat < 0 || flow.ph === 'deal') return;
    const wanted = new Map<number, Record<number, string>>();
    flow.own.forEach((owner, position) => {
      if (flow.pc[position] !== undefined) return;
      const key = secretOf(position) === mySeat && secrets ? secrets.positions[position] : myGrants?.[position];
      if (!key) return;
      const primary = controllerOf(owner);
      const targets = primary === refereeSeat && !humanControls(owner) ? [primary, backupSeat] : [primary];
      for (const target of targets) {
        if (target < 0 || target === mySeat || game.seats[target]?.bot !== false || holds(target, position)) continue;
        wanted.set(target, { ...wanted.get(target), [position]: key });
      }
    });
    if (wanted.size === 0) return;
    const mine = grants[mySeat] ?? [];
    const flight = `route:${round.h}:${[...wanted].map(([to, keys]) => `${to}=${Object.keys(keys).join('.')}`).join('|')}`;
    if (inFlight.current.has(flight)) return;
    inFlight.current.add(flight);
    void (async () => {
      const boxes: Box[] = mine.filter((box) => !wanted.has(box.to));
      for (const box of mine) {
        if (!wanted.has(box.to)) continue;
        const previous = box.ps.reduce<Record<number, string>>((all, position) => {
          const key = secretOf(position) === mySeat && secrets ? secrets.positions[position] : myGrants?.[position];
          if (key) all[position] = key;
          return all;
        }, {});
        wanted.set(box.to, { ...previous, ...wanted.get(box.to) });
      }
      for (const [to, keys] of wanted) {
        const pub = game.seats[to]?.pub;
        if (!pub) continue;
        const sealedBox = await sealKeys(me2, pub, round.h, mySeat, to, keys, SCOPE);
        boxes.push({ to, ps: Object.keys(keys).map(Number), ...sealedBox });
      }
      put(KEY.grants(mySeat), { h: round.h, b: boxes as unknown as JsonValue });
    })();
  }, [backupSeat, controllerOf, flow, game, grants, holds, humanControls, me2, myGrants, mySeat, put, refereeSeat, round, secretOf, secrets]);

  const successor = useMemo(() => {
    if (!game) return -1;
    return game.seats.findIndex((seat, index) => !seat.bot && index !== mySeat && here(index));
  }, [game, here, mySeat]);

  useEffect(() => {
    if (!me2 || !game || !round || !flow || mySeat < 0 || flow.ph === 'end' || flow.ph === 'deal') {
      farewellRef.current = null;
      return;
    }
    const target = isReferee ? successor : refereeSeat;
    const base: [string, JsonValue][] = [];
    const liveKey = KEY.live(mySeat);
    if (isReferee && successor >= 0) base.push([KEY.referee, { g: game.id, seat: successor, at: Date.now() }]);
    if (target < 0 || game.seats[target]?.bot !== false) {
      farewellRef.current = { key: 'none', writes: base };
      return;
    }
    const keys: Record<number, string> = {};
    flow.own.forEach((owner, position) => {
      if (flow.pc[position] !== undefined) return;
      const mineToGive = owner === mySeat || (isReferee && !humanControls(owner));
      if (!mineToGive) return;
      const key = secretOf(position) === mySeat && secrets ? secrets.positions[position] : myGrants?.[position];
      if (key && !holds(target, position)) keys[position] = key;
    });
    const tag = `${round.h}:${target}:${Object.keys(keys).join('.')}:${base.length}`;
    if (farewellRef.current?.key === tag) return;
    let live = true;
    void (async () => {
      const writes = [...base];
      if (Object.keys(keys).length > 0) {
        const pub = game.seats[target]?.pub ?? '';
        const mine = (grants[mySeat] ?? []).filter((box) => box.to !== target);
        const previous = (grants[mySeat] ?? []).find((box) => box.to === target);
        const all: Record<number, string> = { ...keys };
        for (const position of previous?.ps ?? []) {
          const key = secretOf(position) === mySeat && secrets ? secrets.positions[position] : myGrants?.[position];
          if (key) all[position] = key;
        }
        const box = await sealKeys(me2, pub, round.h, mySeat, target, all, SCOPE);
        writes.push([KEY.grants(mySeat), { h: round.h, b: [...mine, { to: target, ps: Object.keys(all).map(Number), ...box }] as unknown as JsonValue }]);
      }
      if (live) farewellRef.current = { key: tag, writes: [...writes, [liveKey, null]] };
    })();
    return () => {
      live = false;
    };
  }, [flow, game, grants, holds, humanControls, isReferee, me2, myGrants, mySeat, refereeSeat, round, secretOf, secrets, successor]);

  const sendFarewell = useCallback((): boolean => {
    const plan = farewellRef.current;
    const current = readGame(stateRef.current[KEY.game]);
    const seat = current?.seats.findIndex((info) => !info.bot && info.pid === pid) ?? -1;
    if (!current || seat < 0) return false;
    for (const [key, value] of plan?.writes ?? []) {
      if (key === KEY.live(seat)) continue;
      setState(key, value);
    }
    const live = readLive(stateRef.current[KEY.live(seat)], current, seat);
    setState(KEY.live(seat), { g: current.id, pid, sid: live?.sid ?? me.id, away: Date.now(), left: true });
    return true;
  }, [me.id, pid, setState]);

  const exitRef = useRef(sendFarewell);
  useLayoutEffect(() => {
    exitRef.current = sendFarewell;
  });
  useEffect(() => {
    const key = `coinche:${roomId}`;
    const pending = pendingExits.get(key);
    if (pending !== undefined) clearTimeout(pending);
    pendingExits.delete(key);
    const mountedAt = Date.now();
    return () => {
      if (Date.now() - mountedAt > EXIT_DELAY_MS) {
        exitRef.current();
        return;
      }
      const timer = setTimeout(() => {
        pendingExits.delete(key);
        exitRef.current();
      }, EXIT_DELAY_MS);
      pendingExits.set(key, timer);
    };
  }, [roomId]);

  useEffect(() => {
    if (!game || mySeat < 0) return;
    const live = lives[mySeat];
    if (live && live.sid === me.id && live.away === 0 && !live.left && live.hid === hidden) return;
    if (!live || live.sid === me.id || !presentIds.has(live.sid) || stale.includes(live.sid) || live.away !== 0) {
      put(KEY.live(mySeat), { g: game.id, pid, sid: me.id, away: 0, left: false, hid: hidden });
      return;
    }
    const fresh = freshId();
    adoptPlayerId(roomId, fresh, SCOPE);
    const timer = setTimeout(() => {
      setPid(fresh);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [game, hidden, lives, me.id, mySeat, pid, presentIds, put, roomId, stale]);

  const reclaim = useMemo(() => {
    if (!game || mySeat >= 0 || !me.avatar || now - loadedAt < RECLAIM_MS) return null;
    const seat = game.seats.findIndex(
      (info, index) => !info.bot && info.av === me.avatar && info.nm === me.name && !here(index) && hasIdentity(roomId, info.pid, SCOPE),
    );
    return seat >= 0 ? (game.seats[seat]?.pid ?? null) : null;
  }, [game, here, loadedAt, me.avatar, me.name, mySeat, now, roomId]);

  useEffect(() => {
    if (!reclaim || reclaim === pid) return;
    adoptPlayerId(roomId, reclaim, SCOPE);
    const timer = setTimeout(() => {
      setPid(reclaim);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [pid, reclaim, roomId]);

  const stepKey = flow ? `${flow.h}:${flow.st}:${flow.ph}` : '';
  const seenStep = useFirstSeen(stepKey);
  const turnStart = seenStep === null ? null : seenStep + (flow?.ph === 'play' ? dealPause(g) : 0);
  const myTurn = flow?.ph === 'play' && g !== null && (g.phase === 'bidding' || g.phase === 'playing') && g.turn === mySeat && mySeat >= 0;
  const myView = useMemo(() => (g && mySeat >= 0 && myHand.known ? withHand(g, mySeat, myHand.cards) : null), [g, myHand.cards, myHand.known, mySeat]);
  const legal = useMemo(() => (myView && myTurn && myView.phase === 'playing' ? legalCards(myView, mySeat) : []), [myTurn, mySeat, myView]);
  const options = useMemo(() => (g && myTurn && g.phase === 'bidding' ? callOptions(g, mySeat) : null), [g, myTurn, mySeat]);

  const problem = useCallback(
    (card: number): Problem | null => {
      if (!myView || !myTurn || myView.phase !== 'playing') return 'turn';
      return check(myView, { kind: 'play', seat: mySeat, card });
    },
    [mySeat, myTurn, myView],
  );

  const myIntent = mySeat >= 0 ? (intents[mySeat] ?? null) : null;
  const staleIntent = myIntent !== null && myIntent.m === 'p' && flow !== null && myIntent.st < flow.st;
  useEffect(() => {
    if (staleIntent) put(KEY.intent(mySeat), null);
  }, [mySeat, put, staleIntent]);

  const call = useCallback(
    (kind: CallKind, points = 0, trump: Trump = 'none'): void => {
      if (!flow || !g || !myTurn || !round || g.phase !== 'bidding') return;
      const action: Action = kind === 'bid' ? { kind, seat: mySeat, points, trump } : { kind, seat: mySeat };
      if (check(g, action) !== null) return;
      put(KEY.intent(mySeat), { h: round.h, st: flow.st, m: 'c', k: kind, pts: points, tr: trump });
    },
    [flow, g, myTurn, mySeat, put, round],
  );

  const play = useCallback(
    (card: number): void => {
      if (!flow || !myView || !myTurn || !round || problem(card) !== null) return;
      const position = myHand.positions.get(card);
      if (position === undefined) return;
      const key = mySecretKey(position);
      if (!key) return;
      put(KEY.intent(mySeat), { h: round.h, st: flow.st, m: 'p', p: position, b: announcesBelote(myView, mySeat, card), kv: { [position]: key } });
    },
    [flow, myHand.positions, mySecretKey, mySeat, myTurn, myView, problem, put, round],
  );

  useEffect(() => {
    if (!flow || !g || !myTurn || turnStart === null || !myHand.known || !myView) return;
    if (now < turnStart + (game?.cfg.timer ?? 30) * 1000) return;
    const tag = `${flow.h}:${flow.st}:auto`;
    if (autoActed.current === tag) return;
    autoActed.current = tag;
    if (g.phase === 'bidding') {
      call('pass');
      return;
    }
    const action = botAction(myView, mySeat, 2, Math.random);
    if (action?.kind === 'play') play(action.card);
  }, [call, flow, g, game, myHand.known, myTurn, myView, mySeat, now, play, turnStart]);

  const refInput = useRef<RefereeInput | null>(null);
  const refereeReady = isReferee && settled && game !== null && round !== null;
  useLayoutEffect(() => {
    refInput.current =
      game && round
        ? {
            game,
            round,
            flow,
            intents,
            handOf,
            status,
            humanControls,
            fullyPublished,
            cardAt,
            turnStart,
            keyFor: mySecretKey,
            lockersHere: round.lockers.every((seat) => humanControls(seat)),
          }
        : null;
  });

  const writeFlow = useCallback((next: Flow): void => put(KEY.flow, flowValue(next)), [put]);

  const startRoundNow = useCallback(
    (record: GameRecord, previous: RoundRecord | null, base: Game | null, restart: boolean, why: number): void => {
      const lockerSeats = record.seats.flatMap((seat, index) => (!seat.bot && humanControls(index) && here(index) ? [index] : []));
      if (!lockerSeats.includes(mySeat)) return;
      const next = !base
        ? newGame(rulesOf(record.cfg), Math.floor(Math.random() * SEATS), NO_HANDS)
        : restart || base.phase !== 'done'
          ? restartOf(base)
          : (nextHand(base, NO_HANDS) ?? restartOf(base));
      const rd: RoundRecord = { n: (previous?.n ?? 0) + (restart ? 0 : 1), h: roundId(), dealer: next.dealer, lockers: lockerSeats, hold: mySeat, at: Date.now(), why };
      put(KEY.round, { g: record.id, ...rd } as unknown as JsonValue);
      clearRoundRecords(put);
      const own = dealOrder(next.dealer, record.cfg.deal);
      writeFlow({ h: rd.h, st: 0, at: Date.now(), ph: 'deal', own, kv: {}, pc: {}, g: next, over: false });
    },
    [here, humanControls, mySeat, put, writeFlow],
  );

  useEffect(() => {
    if (!refereeReady) return;
    const input = refInput.current;
    if (!input) return;
    const at = Date.now();
    const { game: record, round: rd, flow: f } = input;
    if (!f) {
      if (at - rd.at > 3000) startRoundNow(record, rd, null, true, -1);
      return;
    }
    if (f.ph === 'deal') {
      if (rd.lockers.every((seat) => input.fullyPublished(seat))) {
        writeFlow({ ...f, st: f.st + 1, at, ph: 'play' });
        const count = rd.lockers.length;
        if (count > 1) for (let index = 0; index < count; index++) put(KEY.pass(index), null);
        for (let index = 0; index < count - 2; index++) put(KEY.rekey(index), null);
        return;
      }
      if (!input.lockersHere && input.turnStart !== null && at - input.turnStart > 4000) {
        startRoundNow(record, rd, f.g, true, -1);
        return;
      }
      if (input.turnStart !== null && at - input.turnStart > DEAL_STUCK_MS) startRoundNow(record, rd, f.g, true, -1);
      return;
    }
    if (f.ph === 'end') {
      if (f.over || input.turnStart === null || at - input.turnStart < (f.g.contract ? END_MS : PASSED_MS)) return;
      startRoundNow(record, rd, f.g, false, -1);
      return;
    }
    const step = refereeStep(input, at, botTimer);
    if (step === null) return;
    if ('redeal' in step) startRoundNow(record, rd, f.g, true, step.redeal);
    else writeFlow(step.flow);
  }, [now, put, refereeReady, startRoundNow, state, writeFlow, slots]);

  const orphanSince = useFirstSeen(isReferee && settled && game && !round ? game.id : '');
  useEffect(() => {
    if (!isReferee || !game || round || orphanSince === null || now - orphanSince < 2500) return;
    startRoundNow(game, null, null, false, -1);
  }, [game, isReferee, now, orphanSince, round, startRoundNow]);

  const refHiddenKey = refereeSeat >= 0 && refereeSeat !== mySeat && lives[refereeSeat]?.hid ? `${refereeSeat}:${lives[refereeSeat]?.sid ?? ''}` : '';
  const refHiddenSince = useFirstSeen(refHiddenKey);

  useEffect(() => {
    if (!game || mySeat < 0 || !settled) return;
    const current = referee?.seat ?? -1;
    const visible = (seat: number): boolean => here(seat) && (seat === mySeat ? !hidden : lives[seat]?.hid !== true);
    const alive = current >= 0 && (here(current) || absentFor(current) < REF_GRACE_MS);
    const sleepy = alive && refHiddenSince !== null && now - refHiddenSince > HIDDEN_HANDOFF_MS;
    if (alive && !sleepy) return;
    const humans = game.seats.flatMap((seat, index) => (!seat.bot ? [index] : []));
    const candidate = sleepy ? humans.find((seat) => seat !== current && visible(seat)) : (humans.find(visible) ?? humans.find((seat) => here(seat)));
    if (candidate === mySeat) put(KEY.referee, { g: game.id, seat: mySeat, at: Date.now() });
  }, [absentFor, game, here, hidden, lives, mySeat, now, put, refHiddenSince, referee, settled]);

  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const personOf = useCallback((sid: string): Participant | null => byId.get(sid) ?? null, [byId]);
  const personFor = useCallback(
    (seat: number): Participant | null => {
      if (seat === mySeat) return people.find((person) => person.isMe) ?? null;
      const live = lives[seat];
      return live && !live.left ? (byId.get(live.sid) ?? null) : null;
    },
    [byId, lives, mySeat, people],
  );

  const lobbyMembers = useMemo(() => members.filter((member) => member.pid === pid || presentIds.has(member.sid)), [members, pid, presentIds]);
  const seats = useMemo((): LobbySeat[] => {
    return Array.from({ length: SEATS }, (_, seat): LobbySeat => {
      const member = lobbyMembers.find((item) => item.seat === seat);
      if (member) return { kind: 'human', seat, pid: member.pid, sid: member.sid, name: member.nm, color: member.co, avatar: member.av, isMe: member.pid === pid };
      const level = botLevels[seat];
      if (level) return { kind: 'bot', seat, level, name: BOT_NAMES[seat] ?? 'Bot', color: BOT_COLORS[seat] ?? '#5b5bd6' };
      return { kind: 'empty', seat };
    });
  }, [botLevels, lobbyMembers, pid]);
  const myMember = members.find((member) => member.pid === pid) ?? null;
  const lobbySeat = seats.find((seat) => seat.kind === 'human' && seat.isMe)?.seat ?? -1;

  useEffect(() => {
    if (!myMember || !me2) return;
    if (myMember.sid === me.id && myMember.nm === me.name && myMember.co === me.color && myMember.av === me.avatar && myMember.pub === me2.pub) return;
    put(KEY.member(pid), { sid: me.id, nm: me.name, co: me.color, av: me.avatar, pub: me2.pub, at: myMember.at, seat: myMember.seat });
  }, [me.avatar, me.color, me.id, me.name, me2, myMember, pid, put]);

  useEffect(() => {
    if (!myMember || lobbySeat >= 0) return;
    put(KEY.member(pid), null);
  }, [lobbySeat, myMember, pid, put]);

  const sit = useCallback(
    (seat: number): void => {
      if (!me2 || seats[seat]?.kind === 'human') return;
      put(KEY.member(pid), { sid: me.id, nm: me.name, co: me.color, av: me.avatar, pub: me2.pub, at: Date.now(), seat });
      if (botLevels[seat]) put(KEY.bots, botLevels.map((level, index) => (index === seat ? null : level)));
    },
    [botLevels, me.avatar, me.color, me.id, me.name, me2, pid, put, seats],
  );

  const stand = useCallback((): void => {
    put(KEY.member(pid), null);
  }, [pid, put]);

  const setBot = useCallback(
    (seat: number, level: Level | null): void => {
      if (seats[seat]?.kind === 'human') return;
      put(KEY.bots, botLevels.map((current, index) => (index === seat ? level : current)));
    },
    [botLevels, put, seats],
  );

  const setSetting = useCallback(
    <K extends keyof TableSettings>(key: K, value: TableSettings[K]): void => {
      put(KEY.cfg, { ...readTable(stateRef.current[KEY.cfg]), [key]: value } as unknown as JsonValue);
    },
    [put],
  );

  const canStart = me2 !== null && lobbySeat >= 0 && seats.every((seat) => seat.kind !== 'empty');

  const start = useCallback((): void => {
    if (!me2 || !canStart) return;
    const rid = roundId().slice(0, 6);
    const list: SeatInfo[] = seats.map((seat) =>
      seat.kind === 'human'
        ? { bot: false, pid: seat.pid, nm: seat.name, co: seat.color, av: seat.avatar, pub: lobbyMembers.find((member) => member.pid === seat.pid)?.pub ?? '', lvl: 'normal' }
        : { bot: true, pid: `bot${seat.seat}x${rid}`, nm: seat.kind === 'bot' ? seat.name : 'Bot', co: seat.kind === 'bot' ? seat.color : '#5b5bd6', av: '', pub: '', lvl: seat.kind === 'bot' ? seat.level : 'normal' },
    );
    const gid = roundId();
    const record = { id: gid, at: Date.now(), seats: list as unknown as JsonValue, cfg: cfg as unknown as JsonValue };
    const parsed = readGame(record);
    if (!parsed) return;
    const seat = parsed.seats.findIndex((info) => info.pid === pid);
    if (seat < 0) return;
    put(KEY.game, record);
    put(KEY.referee, { g: gid, seat, at: Date.now() });
    put(KEY.live(seat), { g: gid, pid, sid: me.id, away: 0, left: false });
    const first = newGame(rulesOf(cfg), Math.floor(Math.random() * SEATS), NO_HANDS);
    const lockerSeats = parsed.seats.flatMap((info, index) => (!info.bot ? [index] : []));
    const rd: RoundRecord = { n: 1, h: roundId(), dealer: first.dealer, lockers: lockerSeats, hold: seat, at: Date.now(), why: -1 };
    put(KEY.round, { g: gid, ...rd } as unknown as JsonValue);
    clearRoundRecords(put);
    put(KEY.flow, flowValue({ h: rd.h, st: 0, at: Date.now(), ph: 'deal', own: dealOrder(first.dealer, cfg.deal), kv: {}, pc: {}, g: first, over: false }));
  }, [canStart, cfg, lobbyMembers, me.id, me2, pid, put, seats]);

  const leaveGame = useCallback((): void => {
    if (game && sendFarewell()) setBenched(game.id);
  }, [game, sendFarewell]);

  const backToSeat = useCallback((): void => {
    setBenched(null);
  }, []);

  const endGame = useCallback((): void => {
    put(KEY.game, null);
  }, [put]);

  const dealProgress = useMemo(() => {
    const count = lockers.length;
    const total = count + Math.max(0, count - 1) + count;
    const done = passes.filter(Boolean).length + rekeys.filter(Boolean).length + lockers.filter((seat) => fullyPublished(seat)).length;
    return { done, total };
  }, [fullyPublished, lockers, passes, rekeys]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __coinche?: Record<string, unknown> };
    hook.__coinche = {
      pid,
      seat: mySeat,
      lobbySeat,
      referee: refereeSeat,
      isReferee,
      game: game?.id ?? null,
      round: round?.n ?? 0,
      why: round?.why ?? -1,
      h,
      phase: flow?.ph ?? null,
      gphase: g?.phase ?? null,
      step: flow?.st ?? 0,
      turn: g?.turn ?? -1,
      myTurn,
      hand: myHand.cards,
      handKnown: myHand.known,
      legal,
      options,
      counts,
      contract: g?.contract ?? null,
      calls: g?.calls ?? [],
      trick: g?.trick ?? [],
      tricks: g?.tricks.length ?? 0,
      belote: g?.belote ?? [],
      scores: g?.scores ?? [0, 0],
      history: g?.history ?? [],
      result: g?.result ?? null,
      over: flow?.over ?? false,
      tampered,
      revoke,
      lockers,
      status: game?.seats.map((_, seat) => status(seat)) ?? [],
      known: Object.entries(slotMap ?? {})
        .filter(([, slot]) => typeof slot === 'number')
        .map(([position]) => Number(position)),
      own: flow?.own ?? [],
      played: Object.keys(flow?.pc ?? {}).map(Number),
      hidden,
      lives: lives.map((live) => (live ? { sid: live.sid.slice(0, 6), away: live.away > 0, left: live.left, hid: live.hid } : null)),
      successor,
      backup: backupSeat,
      bots: game?.seats.map((seat) => seat.bot) ?? [],
      cfg: game?.cfg ?? cfg,
      grantedTo: Object.fromEntries([...grantedTo].map(([seat, set]) => [seat, [...set]])),
      grantLog: grants.flatMap((boxes, from) => boxes.map((box) => ({ from, to: box.to, ps: box.ps }))),
      hold: round?.hold ?? -1,
      staleKeys: flow ? intents.filter((intent) => intent?.m === 'p' && intent.st < flow.st && Object.keys(intent.kv).length > 0).length : 0,
      suggest: () => (myView && myTurn ? botAction(myView, mySeat, 2, Math.random) : null),
      call,
      play,
    };
  });

  return {
    ready: settled && (!supported || me2 !== null),
    supported,
    identityReady: me2 !== null,
    cfg,
    seats,
    lobbySeat,
    watchers: people.filter((person) => !person.isMe && person.activity === ACTIVITY && !lobbyMembers.some((member) => member.sid === person.id)).length,
    game,
    round,
    flow,
    g,
    mySeat,
    refereeSeat,
    isReferee,
    hand: myHand.cards,
    handAt: myHand.positions,
    handReady: myHand.known,
    legal,
    options,
    counts,
    dealProgress,
    turnStart,
    now,
    myTurn,
    tampered,
    revoke,
    present: here,
    personFor,
    personOf,
    status,
    problem,
    sit,
    stand,
    setBot,
    setSetting,
    canStart,
    start,
    call,
    play,
    leaveGame,
    backToSeat,
    endGame,
    benched: game !== null && benched === game.id && seatOf >= 0,
  };
}

function clearRoundRecords(put: (key: string, value: JsonValue) => void): void {
  for (let index = 0; index < SEATS; index++) {
    put(KEY.pass(index), null);
    put(KEY.rekey(index), null);
    put(KEY.keys(index), null);
    put(KEY.intent(index), null);
    put(KEY.grants(index), null);
  }
}

interface RefereeInput {
  game: GameRecord;
  round: RoundRecord;
  flow: Flow | null;
  intents: (Intent | null)[];
  handOf: (seat: number) => { cards: number[]; positions: Map<number, number>; known: boolean };
  status: (seat: number) => SeatStatus;
  humanControls: (seat: number) => boolean;
  fullyPublished: (seat: number) => boolean;
  cardAt: (position: number) => number | null;
  turnStart: number | null;
  keyFor: (position: number) => string | undefined;
  lockersHere: boolean;
}

function thinkMs(key: string, bidding: boolean): number {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return (bidding ? 900 : 700) + (Math.abs(hash) % (bidding ? 900 : 800));
}

function intentAction(intent: Intent, seat: number): Action | null {
  if (intent.k === 'bid') {
    const trump = TRUMPS.find((name) => name === intent.tr);
    return trump ? { kind: 'bid', seat, points: intent.pts, trump } : null;
  }
  return { kind: intent.k, seat };
}

function refereeStep(input: RefereeInput, at: number, botTimer: { current: Map<string, number> }): { flow: Flow } | { redeal: number } | null {
  const { game, flow, turnStart } = input;
  if (!flow || turnStart === null || flow.ph !== 'play') return null;
  const g = flow.g;
  const write = (next: Game, pc = flow.pc, kv = flow.kv): { flow: Flow } => {
    const ended = next.phase === 'done' || next.phase === 'over';
    return { flow: { ...flow, st: flow.st + 1, at, g: next, pc, kv, ph: ended ? 'end' : 'play', over: next.phase === 'over' } };
  };
  if (g.phase !== 'bidding' && g.phase !== 'playing') return write(g);
  const seat = g.turn;
  const controlled = (s: number): boolean => {
    const value = input.status(s);
    return value === 'bot' || value === 'auto';
  };
  const waitedFor = (s: number): number => {
    const key = `${flow.h}:${flow.st}:${s}`;
    const timers = botTimer.current;
    if (!timers.has(key)) {
      for (const old of timers.keys()) if (!old.startsWith(`${flow.h}:${flow.st}:`)) timers.delete(old);
      timers.set(key, at);
    }
    return at - (timers.get(key) ?? at);
  };
  const playCard = (card: number, position: number, key: string, belote: boolean): { flow: Flow } | null => {
    if (flow.own[position] !== seat || flow.pc[position] !== undefined) return null;
    const next = apply(g, { kind: 'play', seat, card, belote });
    return next ? write(next, { ...flow.pc, [position]: card }, { ...flow.kv, [position]: key }) : null;
  };

  const intent = input.intents[seat];
  if (intent && intent.st === flow.st) {
    if (intent.m === 'c' && g.phase === 'bidding') {
      const action = intentAction(intent, seat);
      const next = action ? apply(g, action) : null;
      if (next) return write(next);
    }
    if (intent.m === 'p' && g.phase === 'playing' && intent.p >= 0) {
      const card = input.cardAt(intent.p);
      const key = intent.kv[intent.p];
      if (card !== null && key) {
        const step = playCard(card, intent.p, key, intent.b);
        if (step) return step;
      }
    }
  }

  const pause = (dealPause(g) > 0 ? Math.max(0, dealPause(g) - (at - flow.at)) : 0) + (g.phase === 'playing' && g.trick.length === 0 && g.tricks.length > 0 ? TRICK_PAUSE_MS : 0);
  if (controlled(seat)) {
    const hand = input.handOf(seat);
    if (!hand.known) return null;
    if (waitedFor(seat) < thinkMs(`${flow.h}:${flow.st}`, g.phase === 'bidding') + pause) return null;
    const info = game.seats[seat];
    const level = info?.bot ? BOT_LEVEL[info.lvl] : 2;
    const action = botAction(withHand(g, seat, hand.cards), seat, level, Math.random);
    if (!action) return null;
    if (action.kind !== 'play') {
      const next = apply(g, action);
      return next ? write(next) : null;
    }
    const position = hand.positions.get(action.card);
    const key = position === undefined ? undefined : input.keyFor(position);
    if (position === undefined || !key) return null;
    return playCard(action.card, position, key, action.belote === true);
  }

  const value = input.status(seat);
  const pass = (): { flow: Flow } | null => {
    const next = apply(g, { kind: 'pass', seat });
    return next ? write(next) : null;
  };
  if (value === 'here') {
    if (g.phase === 'bidding' && at - turnStart > (game.cfg.timer + 8) * 1000) return pass();
    return null;
  }
  if (value === 'away') {
    if (g.phase === 'bidding' && at - turnStart > AWAY_MS) return pass();
    return null;
  }
  return waitedFor(seat) > REDEAL_MS ? { redeal: seat } : null;
}
