import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { DECK_SIZE, PLAIN_DECK } from '../poker/crypto';
import { createDeckClient, type DeckClient } from '../poker/deckClient';
import { botMove, botReturn } from './bots';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  applyMove,
  bestCards,
  dealOwner,
  endRound,
  gameOver,
  giftPlan,
  illegalReason,
  isActive,
  pointsFor,
  ranking,
  sortHand,
  startRound,
  type RoundState,
  type Settings,
} from './rules';
import {
  KEY,
  MAX_BOTS,
  readBots,
  readFlow,
  readGame,
  readGrants,
  readIntent,
  readKeys,
  readLive,
  readMembers,
  readReferee,
  readResults,
  readRound,
  readSettings,
  readValues,
  isObj,
  sealedDeck,
  type Box,
  type Flow,
  type GameRecord,
  type Intent,
  type LiveSeat,
  type ResultRow,
  type RoundRecord,
  type SeatInfo,
  type Swap,
} from './state';
import { adoptPlayerId, freshId, hasIdentity, identitySupported, loadIdentity, openKeys, playerId, roundSecrets, sealKeys, type Identity, type RoundSecrets } from './vault';

export const ACTIVITY = 'president';
const TICK_MS = 400;
const SETTLE_MS = 1200;
const GRACE_MS = 6000;
const AWAY_MS = 15_000;
const STALL_MS = 6000;
const LEFT_PASS_MS = 1200;
const BEAT_MS = 2000;
const BEAT_LOST_MS = 5000;
const REF_GRACE_MS = 4000;
const END_MS = 9000;
const DEAL_STUCK_MS = 60_000;
const HIDDEN_HANDOFF_MS = 5000;
const GIFT_DELAY_MS = 1600;
const RECLAIM_MS = 3000;
const EXIT_DELAY_MS = 1500;
const BOT_NAMES = ['Camille', 'Hugo', 'Léa', 'Louis', 'Chloé', 'Jules', 'Inès'];
const BOT_COLORS = ['#3b82f6', '#e5484d', '#30a46c', '#f76b15', '#8e4ec6', '#12a594', '#d6409f'];
const pendingExits = new Map<string, ReturnType<typeof setTimeout>>();

type Slot = number | 'invalid';

export interface LobbyPlayer {
  key: string;
  sid: string;
  name: string;
  color: string;
  avatar: string;
  bot: boolean;
  isMe: boolean;
}

export interface PresidentTable {
  ready: boolean;
  supported: boolean;
  identityReady: boolean;
  cfg: Settings;
  lobby: LobbyPlayer[];
  bots: number;
  joined: boolean;
  watchers: number;
  game: GameRecord | null;
  round: RoundRecord | null;
  flow: Flow | null;
  results: ResultRow[];
  totals: number[];
  mySeat: number;
  refereeSeat: number;
  isReferee: boolean;
  hand: number[];
  handReady: boolean;
  received: number[];
  counts: number[];
  dealProgress: { done: number; total: number };
  turnStart: number | null;
  now: number;
  myTurn: boolean;
  myGift: Swap | null;
  tampered: boolean;
  present: (seat: number) => boolean;
  personFor: (seat: number) => Participant | null;
  personOf: (sid: string) => Participant | null;
  status: (seat: number) => SeatStatus;
  join: () => void;
  leaveLobby: () => void;
  setBots: (count: number) => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  start: () => void;
  play: (cards: number[]) => void;
  pass: () => void;
  give: (cards: number[]) => void;
  leaveGame: () => void;
  backToSeat: () => void;
  endGame: () => void;
  benched: boolean;
}

export type SeatStatus = 'here' | 'bot' | 'auto' | 'away' | 'stalled';

const json = (value: unknown): string => JSON.stringify(value ?? null);
const roundId = (): string => crypto.randomUUID().replaceAll('-', '').slice(0, 16);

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

function shuffleSeats<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

export function totalsFor(rows: readonly ResultRow[], players: number): number[] {
  const totals = Array.from({ length: players }, () => 0);
  for (const row of rows) row.order.forEach((seat, position) => (totals[seat] = (totals[seat] ?? 0) + pointsFor(position, players)));
  return totals;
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

export function usePresident({ roomId, me, people, state, setState, send, subscribe }: ActivityProps): PresidentTable {
  const supported = identitySupported();
  const [pid, setPid] = useState(() => playerId(roomId));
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
    void loadIdentity(roomId, pid).then((value) => {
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

  const cfg = useMemo(() => readSettings(state[KEY.cfg]), [state]);
  const members = useMemo(() => readMembers(state), [state]);
  const botCount = readBots(state[KEY.bots]);
  const game = useMemo(() => readGame(state[KEY.game]), [state]);
  const players = game?.seats.length ?? 0;
  const lives = useMemo((): (LiveSeat | null)[] => game?.seats.map((_, seat) => readLive(state[KEY.live(seat)], game, seat)) ?? [], [game, state]);
  const referee = useMemo(() => readReferee(state[KEY.referee], game), [game, state]);
  const round = useMemo(() => readRound(state[KEY.round], game), [game, state]);
  const flow = useMemo(() => readFlow(state[KEY.flow], round, players), [players, round, state]);
  const results = useMemo(() => readResults(state[KEY.results], game), [game, state]);
  const totals = useMemo(() => totalsFor(results, players), [players, results]);
  const h = round?.h ?? '';
  const lockers = useMemo(() => round?.lockers ?? [], [round]);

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
      return absentFor(seat) < (live?.hid ? Math.max(GRACE_MS, cfgTimer(game) * 1000) : GRACE_MS);
    },
    [absentFor, game, here, lives],
  );

  const refereeSeat = referee?.seat ?? -1;
  const isReferee = mySeat >= 0 && refereeSeat === mySeat;
  const controllerOf = useCallback((seat: number): number => (humanControls(seat) ? seat : refereeSeat), [humanControls, refereeSeat]);

  const secrets = useMemo((): RoundSecrets | null => {
    if (!round || mySeat < 0 || !round.lockers.includes(mySeat)) return null;
    return roundSecrets(roomId, pid, round.h, DECK_SIZE);
  }, [mySeat, pid, roomId, round]);

  const secretOf = useCallback(
    (position: number): number => {
      if (!round) return -1;
      const owner = dealOwner(position, players, round.dealer);
      return round.lockers.includes(owner) ? owner : round.hold;
    },
    [players, round],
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
  const grants = useMemo(() => game?.seats.map((_, seat) => readGrants(state[KEY.grants(seat)], h, players)) ?? [], [game, h, players, state]);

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
      for (let position = 0; position < DECK_SIZE; position++) if (secretOf(position) !== seat && keys[position] === undefined) return false;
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
      const input = index === 0 ? [...PLAIN_DECK] : (passes[index - 1] ?? []);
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
    for (let position = 0; position < DECK_SIZE; position++) {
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
        void openKeys(me2, fromPub, round.h, from, mySeat, box).then((keys) => {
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
    for (let position = 0; position < DECK_SIZE; position++) {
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

  const cardAt = useCallback((position: number): number | null => {
    const slot = slotMap?.[position];
    return typeof slot === 'number' ? slot : null;
  }, [slotMap]);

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
      return { cards: sortHand([...positions.keys()]), positions, known };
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
        const sealedBox = await sealKeys(me2, pub, round.h, mySeat, to, keys);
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
        const box = await sealKeys(me2, pub, round.h, mySeat, target, all);
        writes.push([KEY.grants(mySeat), { h: round.h, b: [...mine, { to: target, ps: Object.keys(all).map(Number), ...box }] as unknown as JsonValue }]);
      }
      if (live) farewellRef.current = { key: tag, writes: [...writes, [liveKey, null]] };
    })();
    return () => {
      live = false;
    };
  }, [flow, game, grants, holds, humanControls, isReferee, me2, myGrants, mySeat, refereeSeat, round, secretOf, secrets, successor]);

  const sendFarewell = useCallback(
    (): boolean => {
      const plan = farewellRef.current;
      const g = readGame(stateRef.current[KEY.game]);
      const seat = g?.seats.findIndex((info) => !info.bot && info.pid === pid) ?? -1;
      if (!g || seat < 0) return false;
      const writes = plan?.writes ?? [];
      for (const [key, value] of writes) {
        if (key === KEY.live(seat)) continue;
        setState(key, value);
      }
      const live = readLive(stateRef.current[KEY.live(seat)], g, seat);
      setState(KEY.live(seat), { g: g.id, pid, sid: live?.sid ?? me.id, away: Date.now(), left: true });
      return true;
    },
    [me.id, pid, setState],
  );

  const exitRef = useRef(sendFarewell);
  useLayoutEffect(() => {
    exitRef.current = sendFarewell;
  });
  useEffect(() => {
    const pending = pendingExits.get(roomId);
    if (pending !== undefined) clearTimeout(pending);
    pendingExits.delete(roomId);
    const mountedAt = Date.now();
    return () => {
      if (Date.now() - mountedAt > EXIT_DELAY_MS) {
        exitRef.current();
        return;
      }
      const timer = setTimeout(() => {
        pendingExits.delete(roomId);
        exitRef.current();
      }, EXIT_DELAY_MS);
      pendingExits.set(roomId, timer);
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
    adoptPlayerId(roomId, fresh);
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
      (info, index) => !info.bot && info.av === me.avatar && info.nm === me.name && !here(index) && hasIdentity(roomId, info.pid),
    );
    return seat >= 0 ? (game.seats[seat]?.pid ?? null) : null;
  }, [game, here, loadedAt, me.avatar, me.name, mySeat, now, roomId]);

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

  const stepKey = flow ? `${flow.h}:${flow.st}:${flow.ph}` : '';
  const turnStart = useFirstSeen(stepKey);
  const myTurn = flow?.ph === 'play' && flow.r !== null && !flow.r.done && flow.r.turn === mySeat && mySeat >= 0;
  const myGift = useMemo(() => {
    if (!flow || flow.ph !== 'swap' || mySeat < 0) return null;
    return flow.sw.find((gift) => gift.from === mySeat && gift.p === null && giftOpen(flow, gift)) ?? null;
  }, [flow, mySeat]);

  const myIntent = mySeat >= 0 ? (intents[mySeat] ?? null) : null;
  const staleIntent = myIntent !== null && myIntent.m === 'p' && flow !== null && myIntent.st < flow.st;
  useEffect(() => {
    if (staleIntent) put(KEY.intent(mySeat), null);
  }, [mySeat, put, staleIntent]);

  const writeIntent = useCallback(
    (intent: Intent): void => {
      if (!round || mySeat < 0) return;
      put(KEY.intent(mySeat), { h: round.h, st: intent.st, m: intent.m, p: intent.p, kv: intent.kv } as unknown as JsonValue);
    },
    [mySeat, put, round],
  );

  const play = useCallback(
    (cards: number[]): void => {
      if (!flow?.r || !myTurn || illegalReason(flow.r, mySeat, cards) !== null) return;
      const positions = cards.map((card) => myHand.positions.get(card));
      if (positions.some((position) => position === undefined)) return;
      const kv: Record<number, string> = {};
      for (const position of positions as number[]) {
        const key = mySecretKey(position);
        if (!key) return;
        kv[position] = key;
      }
      writeIntent({ st: flow.st, m: 'p', p: positions as number[], kv });
    },
    [flow, myHand.positions, mySecretKey, mySeat, myTurn, writeIntent],
  );

  const pass = useCallback((): void => {
    if (!flow?.r || !myTurn || flow.r.trick.top === null) return;
    writeIntent({ st: flow.st, m: 'x', p: [], kv: {} });
  }, [flow, myTurn, writeIntent]);

  const give = useCallback(
    (cards: number[]): void => {
      if (!flow || !myGift || cards.length !== myGift.n) return;
      const positions = cards.map((card) => myHand.positions.get(card));
      if (positions.some((position) => position === undefined)) return;
      writeIntent({ st: flow.st, m: 'g', p: positions as number[], kv: {} });
    },
    [flow, myGift, myHand.positions, writeIntent],
  );

  useEffect(() => {
    if (!flow || !myGift || !myHand.known || turnStart === null) return;
    const tag = `${flow.h}:${flow.st}:gift`;
    if (autoActed.current === tag) return;
    const due = myGift.best ? turnStart + GIFT_DELAY_MS : turnStart + cfgTimer(game) * 1000;
    if (now < due) return;
    autoActed.current = tag;
    give(myGift.best ? bestCards(myHand.cards, myGift.n) : botReturn(myHand.cards, myGift.n));
  }, [flow, game, give, myGift, myHand.cards, myHand.known, now, turnStart]);

  useEffect(() => {
    if (!flow?.r || !myTurn || turnStart === null || !myHand.known) return;
    if (now < turnStart + cfgTimer(game) * 1000) return;
    const tag = `${flow.h}:${flow.st}:auto`;
    if (autoActed.current === tag) return;
    autoActed.current = tag;
    if (flow.r.trick.top === null) {
      const lowest = myHand.cards[0];
      if (lowest !== undefined) play([lowest]);
    } else pass();
  }, [flow, game, myHand.cards, myHand.known, myTurn, now, pass, play, turnStart]);

  const refInput = useRef<RefereeInput | null>(null);
  const refereeReady = isReferee && settled && game !== null && round !== null;
  useLayoutEffect(() => {
    refInput.current =
      game && round
        ? {
            game,
            round,
            flow,
            results,
            intents,
            handOf,
            status,
            here,
            humanControls,
            absentFor,
            fullyPublished,
            cardAt,
            turnStart,
            secretOf,
            keyFor: mySecretKey,
            mySeat,
            lockersHere: round.lockers.every((seat) => humanControls(seat)),
          }
        : null;
  });

  const writeFlow = useCallback((next: Flow): void => put(KEY.flow, flowValue(next)), [put]);

  const startRoundNow = useCallback(
    (g: GameRecord, previous: RoundRecord | null, rows: readonly ResultRow[], restart: boolean): void => {
      const lockerSeats = g.seats.flatMap((seat, index) => (!seat.bot && humanControls(index) && here(index) ? [index] : []));
      if (!lockerSeats.includes(mySeat)) return;
      const last = rows.filter((row) => !restart || row.n < (previous?.n ?? 0)).at(-1);
      const order = last?.order ?? null;
      const dealer = order ? (order[order.length - 1] ?? 0) : previous ? (previous.dealer + (restart ? 0 : 1)) % g.seats.length : Math.floor(Math.random() * g.seats.length);
      const start = order ? (order[order.length - 1] ?? 0) : (dealer + 1) % g.seats.length;
      const next: RoundRecord = {
        n: (previous?.n ?? 0) + (restart ? 0 : 1),
        h: roundId(),
        dealer,
        lockers: lockerSeats,
        hold: mySeat,
        start,
        plan: order && order.length === g.seats.length ? giftPlan(order) : [],
        at: Date.now(),
      };
      put(KEY.round, { g: g.id, ...next } as unknown as JsonValue);
      clearRoundRecords(put);
      const own = Array.from({ length: DECK_SIZE }, (_, position) => dealOwner(position, g.seats.length, dealer));
      writeFlow({ h: next.h, st: 0, at: Date.now(), ph: 'deal', own, kv: {}, pc: {}, r: null, sw: next.plan.map((gift) => ({ ...gift, p: null })), prev: null, over: false });
    },
    [here, humanControls, mySeat, put, writeFlow],
  );

  useEffect(() => {
    if (!refereeReady) return;
    const input = refInput.current;
    if (!input) return;
    const at = Date.now();
    const { game: g, round: rd, flow: f } = input;
    if (!f) {
      if (at - rd.at > 3000) startRoundNow(g, rd, input.results, true);
      return;
    }
    if (f.ph === 'deal') {
      if (rd.lockers.every((seat) => input.fullyPublished(seat))) {
        const counts = g.seats.map((_, seat) => f.own.filter((owner) => owner === seat).length);
        const swapping = f.sw.length > 0;
        writeFlow({ ...f, st: f.st + 1, at, ph: swapping ? 'swap' : 'play', r: swapping ? null : startRound(counts, rd.start) });
        const count = rd.lockers.length;
        if (count > 1) for (let index = 0; index < count; index++) put(KEY.pass(index), null);
        for (let index = 0; index < count - 2; index++) put(KEY.rekey(index), null);
        return;
      }
      if (!input.lockersHere && input.turnStart !== null && at - input.turnStart > 4000) {
        startRoundNow(g, rd, input.results, true);
        return;
      }
      if (input.turnStart !== null && at - input.turnStart > DEAL_STUCK_MS) startRoundNow(g, rd, input.results, true);
      return;
    }
    if (f.ph === 'end') {
      if (f.over || input.turnStart === null || at - input.turnStart < END_MS) return;
      startRoundNow(g, rd, input.results, false);
      return;
    }
    const step = refereeStep(input, at, botTimer);
    if (step) {
      writeFlow(step.flow);
      if (step.result) {
        const rows = [...input.results.filter((row) => row.n !== step.result?.n), step.result];
        put(KEY.results, { g: g.id, rows: rows as unknown as JsonValue });
      }
    }
  }, [now, put, refereeReady, startRoundNow, state, writeFlow, slots]);

  const orphanSince = useFirstSeen(isReferee && settled && game && !round ? game.id : '');
  useEffect(() => {
    if (!isReferee || !game || round || orphanSince === null || now - orphanSince < 2500) return;
    startRoundNow(game, null, results, false);
  }, [game, isReferee, now, orphanSince, results, round, startRoundNow]);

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

  const join = useCallback((): void => {
    if (!me2) return;
    put(KEY.member(pid), { sid: me.id, nm: me.name, co: me.color, av: me.avatar, pub: me2.pub, at: Date.now() });
  }, [me.avatar, me.color, me.id, me.name, me2, pid, put]);

  const myMember = members.find((member) => member.pid === pid) ?? null;
  useEffect(() => {
    if (!myMember || !me2) return;
    if (myMember.sid === me.id && myMember.nm === me.name && myMember.co === me.color && myMember.av === me.avatar && myMember.pub === me2.pub) return;
    put(KEY.member(pid), { sid: me.id, nm: me.name, co: me.color, av: me.avatar, pub: me2.pub, at: myMember.at });
  }, [me.avatar, me.color, me.id, me.name, me2, myMember, pid, put]);

  const leaveLobby = useCallback((): void => {
    put(KEY.member(pid), null);
  }, [pid, put]);

  const lobbyMembers = useMemo(() => members.filter((member) => member.pid === pid || presentIds.has(member.sid)), [members, pid, presentIds]);
  const humansInLobby = lobbyMembers.slice(0, MAX_PLAYERS);
  const bots = Math.min(botCount, Math.max(0, MAX_PLAYERS - humansInLobby.length));
  const lobby = useMemo((): LobbyPlayer[] => {
    const list: LobbyPlayer[] = humansInLobby.map((member) => ({ key: member.pid, sid: member.sid, name: member.nm, color: member.co, avatar: member.av, bot: false, isMe: member.pid === pid }));
    for (let index = 0; index < bots; index++) list.push({ key: `bot${index}`, sid: '', name: BOT_NAMES[index] ?? 'Bot', color: BOT_COLORS[index] ?? '#5b5bd6', avatar: '', bot: true, isMe: false });
    return list;
  }, [bots, humansInLobby, pid]);

  const setBots = useCallback(
    (count: number): void => {
      put(KEY.bots, Math.max(0, Math.min(MAX_BOTS, MAX_PLAYERS - humansInLobby.length, count)));
    },
    [humansInLobby.length, put],
  );

  const setSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]): void => {
      put(KEY.cfg, { ...readSettings(stateRef.current[KEY.cfg]), [key]: value } as unknown as JsonValue);
    },
    [put],
  );

  const start = useCallback((): void => {
    if (!me2 || !myMember) return;
    const total = humansInLobby.length + bots;
    if (total < MIN_PLAYERS || total > MAX_PLAYERS) return;
    const seats: SeatInfo[] = shuffleSeats([
      ...humansInLobby.map((member) => ({ bot: false, pid: member.pid, nm: member.nm, co: member.co, av: member.av, pub: member.pub })),
      ...Array.from({ length: bots }, (_, index) => ({ bot: true, pid: `bot${index}x${roundId().slice(0, 6)}`, nm: BOT_NAMES[index] ?? 'Bot', co: BOT_COLORS[index] ?? '#5b5bd6', av: '', pub: '' })),
    ]);
    const gid = roundId();
    const record = { id: gid, at: Date.now(), seats: seats as unknown as JsonValue, cfg: cfg as unknown as JsonValue };
    const parsed = readGame(record);
    if (!parsed) return;
    const seat = parsed.seats.findIndex((info) => info.pid === pid);
    put(KEY.game, record);
    put(KEY.results, null);
    put(KEY.referee, { g: gid, seat, at: Date.now() });
    put(KEY.live(seat), { g: gid, pid, sid: me.id, away: 0, left: false });
    const dealer = Math.floor(Math.random() * seats.length);
    const lockerSeats = parsed.seats.flatMap((info, index) => (!info.bot ? [index] : []));
    const rd: RoundRecord = { n: 1, h: roundId(), dealer, lockers: lockerSeats, hold: seat, start: (dealer + 1) % seats.length, plan: [], at: Date.now() };
    put(KEY.round, { g: gid, ...rd } as unknown as JsonValue);
    clearRoundRecords(put);
    const own = Array.from({ length: DECK_SIZE }, (_, position) => dealOwner(position, seats.length, dealer));
    put(KEY.flow, flowValue({ h: rd.h, st: 0, at: Date.now(), ph: 'deal', own, kv: {}, pc: {}, r: null, sw: [], prev: null, over: false }));
  }, [bots, cfg, humansInLobby, me.id, me2, myMember, pid, put]);

  const leaveGame = useCallback((): void => {
    if (game && sendFarewell()) setBenched(game.id);
  }, [game, sendFarewell]);

  const backToSeat = useCallback((): void => {
    setBenched(null);
  }, []);

  const endGame = useCallback((): void => {
    put(KEY.game, null);
  }, [put]);

  const received = useMemo(() => {
    if (!flow || mySeat < 0) return [];
    return flow.sw.filter((gift) => gift.to === mySeat && gift.p).flatMap((gift) => (gift.p ?? []).map((position) => cardAt(position)).filter((card): card is number => card !== null));
  }, [cardAt, flow, mySeat]);

  const dealProgress = useMemo(() => {
    const count = lockers.length;
    const total = count + Math.max(0, count - 1) + count;
    const done = passes.filter(Boolean).length + rekeys.filter(Boolean).length + lockers.filter((seat) => fullyPublished(seat)).length;
    return { done, total };
  }, [fullyPublished, lockers, passes, rekeys]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __president?: Record<string, unknown> };
    hook.__president = {
      pid,
      seat: mySeat,
      referee: refereeSeat,
      isReferee,
      game: game?.id ?? null,
      round: round?.n ?? 0,
      h,
      phase: flow?.ph ?? null,
      step: flow?.st ?? 0,
      turn: flow?.r?.turn ?? -1,
      myTurn,
      hand: myHand.cards,
      handKnown: myHand.known,
      counts,
      out: flow?.r?.out ?? [],
      over: flow?.over ?? false,
      results: results.map((row) => row.order),
      totals,
      tampered,
      gift: myGift,
      lockers,
      status: game?.seats.map((_, seat) => status(seat)) ?? [],
      known: Object.entries(slotMap ?? {})
        .filter(([, slot]) => typeof slot === 'number')
        .map(([position]) => Number(position)),
      own: flow?.own ?? [],
      played: Object.keys(flow?.pc ?? {}).map(Number),
      playedCards: Object.values(flow?.pc ?? {}),
      sw: flow?.sw ?? [],
      farewell: farewellRef.current ? farewellRef.current.writes.map(([key, value]) => (key.startsWith('w.') ? `${key}:${JSON.stringify(((value as { b?: Box[] } | null)?.b ?? []).map((box) => [box.to, box.ps.length]))}` : key)) : null,
      hidden,
      lives: lives.map((live) => (live ? { sid: live.sid.slice(0, 6), away: live.away > 0, left: live.left, hid: live.hid } : null)),
      successor,
      backup: backupSeat,
      bots: game?.seats.map((seat) => seat.bot) ?? [],
      cfg: game?.cfg ?? cfg,
      rev: flow?.r?.rev ?? false,
      closed: flow?.r?.closed ?? null,
      grantedTo: Object.fromEntries([...grantedTo].map(([seat, set]) => [seat, [...set]])),
      grantLog: grants.flatMap((boxes, from) => boxes.map((box) => ({ from, to: box.to, ps: box.ps }))),
      hold: round?.hold ?? -1,
      staleKeys: flow ? intents.filter((intent) => intent?.m === 'p' && intent.st < flow.st && Object.keys(intent.kv).length > 0).length : 0,
      trick: flow?.r?.trick ?? null,
      suggest: () => (flow?.r && myTurn ? botMove({ round: flow.r, seat: mySeat, hand: myHand.cards, seen: Object.values(flow.pc), settings: game?.cfg ?? cfg, level: 'normal' }) : []),
      play,
      pass,
      give,
    };
  });

  return {
    ready: settled && (!supported || me2 !== null),
    supported,
    identityReady: me2 !== null,
    cfg,
    lobby,
    bots,
    joined: myMember !== null,
    watchers: people.filter((person) => !person.isMe && person.activity === ACTIVITY && !lobbyMembers.some((member) => member.sid === person.id)).length,
    game,
    round,
    flow,
    results,
    totals,
    mySeat,
    refereeSeat,
    isReferee,
    hand: myHand.cards,
    handReady: myHand.known,
    received,
    counts,
    dealProgress,
    turnStart,
    now,
    myTurn,
    myGift,
    tampered,
    present: here,
    personFor,
    personOf,
    status,
    join,
    leaveLobby,
    setBots,
    setSetting,
    start,
    play,
    pass,
    give,
    leaveGame,
    backToSeat,
    endGame,
    benched: game !== null && benched === game.id && seatOf >= 0,
  };
}

function clearRoundRecords(put: (key: string, value: JsonValue) => void): void {
  for (let index = 0; index < MAX_PLAYERS; index++) {
    put(KEY.pass(index), null);
    put(KEY.rekey(index), null);
    put(KEY.keys(index), null);
    put(KEY.intent(index), null);
    put(KEY.grants(index), null);
  }
}

function cfgTimer(game: GameRecord | null): number {
  return game?.cfg.timer ?? 30;
}

export function giftOpen(flow: Flow, gift: Swap): boolean {
  if (gift.best) return true;
  const partner = flow.sw.find((other) => other.best && other.from === gift.to && other.to === gift.from);
  return !partner || partner.p !== null;
}

interface RefereeInput {
  game: GameRecord;
  round: RoundRecord;
  flow: Flow | null;
  results: ResultRow[];
  intents: (Intent | null)[];
  handOf: (seat: number) => { cards: number[]; positions: Map<number, number>; known: boolean };
  status: (seat: number) => SeatStatus;
  here: (seat: number) => boolean;
  humanControls: (seat: number) => boolean;
  absentFor: (seat: number) => number;
  fullyPublished: (seat: number) => boolean;
  cardAt: (position: number) => number | null;
  turnStart: number | null;
  secretOf: (position: number) => number;
  keyFor: (position: number) => string | undefined;
  mySeat: number;
  lockersHere: boolean;
}

function thinkMs(key: string): number {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return 850 + (Math.abs(hash) % 900);
}

function finishRound(flow: Flow, r: RoundState, at: number, input: RefereeInput): { flow: Flow; result: ResultRow } {
  const order = ranking(r);
  const result = { n: input.round.n, order };
  const rows = [...input.results.filter((row) => row.n !== input.round.n), result];
  const totals = totalsFor(rows, input.game.seats.length);
  const over = gameOver(totals, rows.length, input.game.cfg);
  return { flow: { ...flow, st: flow.st + 1, at, ph: 'end', r, over }, result };
}

function refereeStep(input: RefereeInput, at: number, botTimer: { current: Map<string, number> }): { flow: Flow; result?: ResultRow } | null {
  const { game, flow, turnStart } = input;
  if (!flow || turnStart === null) return null;
  const timer = game.cfg.timer * 1000;
  const controlled = (seat: number): boolean => {
    const state = input.status(seat);
    return state === 'bot' || state === 'auto';
  };
  const waitedFor = (seat: number): number => {
    const key = `${flow.h}:${flow.st}:${seat}`;
    const timers = botTimer.current;
    if (!timers.has(key)) {
      for (const old of timers.keys()) if (!old.startsWith(`${flow.h}:${flow.st}:`)) timers.delete(old);
      timers.set(key, at);
    }
    return at - (timers.get(key) ?? at);
  };

  if (flow.ph === 'swap') {
    const index = flow.sw.findIndex((gift) => gift.p === null && giftOpen(flow, gift));
    if (index < 0) {
      const counts = game.seats.map((_, seat) => flow.own.filter((owner) => owner === seat).length);
      return { flow: { ...flow, st: flow.st + 1, at, ph: 'play', r: startRound(counts, input.round.start) } };
    }
    for (const [position, gift] of flow.sw.entries()) {
      if (gift.p !== null || !giftOpen(flow, gift)) continue;
      const apply = (positions: number[]): { flow: Flow } => {
        const own = [...flow.own];
        for (const p of positions) own[p] = gift.to;
        const skipsReturn = (item: Swap): boolean => positions.length === 0 && gift.best && !item.best && item.from === gift.to && item.to === gift.from && item.p === null;
        const sw = flow.sw.map((item, i) => (i === position ? { ...item, p: positions } : skipsReturn(item) ? { ...item, p: [] } : item));
        return { flow: { ...flow, st: flow.st + 1, at, own, sw } };
      };
      const intent = input.intents[gift.from];
      if (intent && intent.m === 'g' && intent.p.length === gift.n && intent.p.every((p) => flow.own[p] === gift.from && flow.pc[p] === undefined)) {
        return apply(intent.p);
      }
      if (controlled(gift.from)) {
        const hand = input.handOf(gift.from);
        if (hand.known && waitedFor(gift.from) > GIFT_DELAY_MS) {
          const cards = gift.best ? bestCards(hand.cards, gift.n) : botReturn(hand.cards, gift.n);
          return apply(cards.map((card) => hand.positions.get(card) ?? -1).filter((p) => p >= 0));
        }
        continue;
      }
      const giver = input.status(gift.from);
      const limit = giver === 'stalled' ? STALL_MS : giver === 'away' ? AWAY_MS : timer * 3 + 5000;
      if (at - turnStart > limit) return apply([]);
    }
    return null;
  }

  if (flow.ph !== 'play' || !flow.r) return null;
  const r = flow.r;
  if (r.done) return finishRound(flow, r, at, input);
  const seat = r.turn;
  const playable = game.seats.some((_, s) => isActive(r, s) && (input.humanControls(s) || controlled(s)));
  if (!playable) return at - turnStart > STALL_MS ? finishRound(flow, endRound(r), at, input) : null;

  const applyPlay = (positions: number[], cards: number[], kv: Record<number, string>): { flow: Flow; result?: ResultRow } | null => {
    if (illegalReason(r, seat, cards) !== null) return null;
    const next = applyMove(r, { kind: 'play', seat, cards }, game.cfg);
    const pc = { ...flow.pc };
    positions.forEach((position, index) => (pc[position] = cards[index] ?? 0));
    const closedTrick = next.closed ? [...r.trick.plays, { s: seat, c: cards }] : null;
    const base: Flow = { ...flow, st: flow.st + 1, at, pc, kv: { ...flow.kv, ...kv }, r: next, prev: closedTrick ?? flow.prev };
    if (next.done) return finishRound(base, next, at, input);
    return { flow: base };
  };
  const applyPass = (): { flow: Flow } => {
    const next = applyMove(r, { kind: 'pass', seat }, game.cfg);
    const closedTrick = next.closed ? [...r.trick.plays, { s: seat, c: [] }] : null;
    return { flow: { ...flow, st: flow.st + 1, at, r: next, prev: closedTrick ?? flow.prev } };
  };

  const intent = input.intents[seat];
  if (intent && intent.st === flow.st) {
    if (intent.m === 'x' && r.trick.top !== null) return applyPass();
    if (intent.m === 'p') {
      const ok = intent.p.every((p) => flow.own[p] === seat && flow.pc[p] === undefined);
      const cards = intent.p.map((p) => input.cardAt(p));
      if (ok && cards.every((card): card is number => card !== null)) {
        const kv: Record<number, string> = {};
        for (const p of intent.p) {
          const key = intent.kv[p];
          if (key) kv[p] = key;
        }
        const step = applyPlay(intent.p, cards, kv);
        if (step) return step;
      }
    }
  }

  if (controlled(seat)) {
    const hand = input.handOf(seat);
    if (!hand.known) return null;
    if (waitedFor(seat) < thinkMs(`${flow.h}:${flow.st}`) + (r.closed ? 1100 : 0)) return null;
    const level = game.seats[seat]?.bot ? game.cfg.bot : 'normal';
    const cards = botMove({ round: r, seat, hand: hand.cards, seen: Object.values(flow.pc), settings: game.cfg, level });
    if (cards.length === 0) return r.trick.top === null ? null : applyPass();
    const positions = cards.map((card) => hand.positions.get(card) ?? -1);
    if (positions.some((p) => p < 0)) return null;
    const kv: Record<number, string> = {};
    for (const p of positions) {
      const key = input.keyFor(p);
      if (!key) return null;
      kv[p] = key;
    }
    return applyPlay(positions, cards, kv);
  }

  const state = input.status(seat);
  if (state === 'stalled' && !game.seats[seat]?.bot) return waitedFor(seat) > LEFT_PASS_MS ? applyPass() : null;
  const limit = state === 'stalled' ? STALL_MS : state === 'away' ? AWAY_MS : timer * 3 + 5000;
  if (at - turnStart > limit) return applyPass();
  return null;
}
