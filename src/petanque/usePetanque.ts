import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { adoptPlayerId, freshId, playerId } from '../president/vault';
import { botMove, bodiesOf, type BotMove, type Level } from './bots';
import { durationMs, launchFor, rng, simulate, THROW_KINDS, type Aim, type Launch } from './physics';
import {
  activeSeats,
  applyBoule,
  applyJack,
  applyPlace,
  jackValid,
  newGame,
  nextMene,
  other,
  teamOf,
  turnOf,
  SEATS,
  type Ball,
  type Game,
  type Point,
  type Settings,
  type Team,
  type Turn,
} from './rules';
import {
  KEY,
  isObj,
  readBots,
  readFlow,
  readGameRecord,
  readIntent,
  readLive,
  readMembers,
  readReferee,
  readSettings,
  wireShot,
  type Flow,
  type GameRecord,
  type LiveSeat,
  type SeatInfo,
  type Shot,
} from './state';

const ACTIVITY = 'petanque';
const SCOPE = 'petanque';
const TICK_MS = 250;
const SETTLE_MS = 1200;
const GRACE_MS = 8000;
const BEAT_MS = 2000;
const BEAT_LOST_MS = 5000;
const REF_GRACE_MS = 4000;
const HIDDEN_HANDOFF_MS = 5000;
const RECLAIM_MS = 3000;
const EXIT_DELAY_MS = 1500;
const MENE_MS = 4200;
const BOT_NAMES = ['Marius', 'Fanny', 'Honorine', 'César', 'Panisse', 'Norine'];
const BOT_COLORS = ['#e5484d', '#f76b15', '#30a46c', '#3b82f6', '#8e4ec6', '#12a594'];
const pendingExits = new Map<string, ReturnType<typeof setTimeout>>();

export const pace = { factor: 1, autoplay: false };

export type LobbySeat =
  | { kind: 'empty'; seat: number }
  | { kind: 'bot'; seat: number; level: Level; name: string; color: string }
  | { kind: 'human'; seat: number; pid: string; sid: string; name: string; color: string; avatar: string; isMe: boolean };

export type SeatStatus = 'here' | 'bot' | 'auto' | 'away';

export interface PetanqueTable {
  ready: boolean;
  cfg: Settings;
  seats: LobbySeat[];
  lobbySeat: number;
  watchers: number;
  record: GameRecord | null;
  flow: Flow | null;
  game: Game | null;
  mySeat: number;
  myTeam: Team | null;
  refereeSeat: number;
  turn: Turn | null;
  myTurn: boolean;
  pending: Shot | null;
  remote: Shot | null;
  watchedAim: Aim | null;
  shareAim: (aim: Aim | null) => void;
  readyAt: number | null;
  now: number;
  present: (seat: number) => boolean;
  personFor: (seat: number) => Participant | null;
  personOf: (sid: string) => Participant | null;
  status: (seat: number) => SeatStatus;
  nameOf: (seat: number) => string;
  sit: (seat: number) => void;
  stand: () => void;
  setBot: (seat: number, level: Level | null) => void;
  fillBots: () => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  canStart: boolean;
  start: () => void;
  shoot: (aim: Aim) => Shot | null;
  place: (spot: Point) => boolean;
  leaveGame: () => void;
  backToSeat: () => void;
  endGame: () => void;
  rematch: () => void;
  benched: boolean;
}

const json = (value: unknown): string => JSON.stringify(value ?? null);
const shortId = (): string => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;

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

const asJson = (value: unknown): JsonValue => value as JsonValue;

export function shotFor(game: Game, st: number, seat: number, act: 'jack' | 'boule', launch: Launch, seed: number): { shot: Shot; next: Game | null } {
  const mene = game.mene;
  const bid = act === 'jack' ? 0 : mene.thrown + 1;
  const bodies = act === 'jack' ? [] : bodiesOf(mene);
  const result = simulate(bodies, launch, seed, bid);
  const shot: Shot = {
    tid: shortId(),
    seat,
    act,
    st,
    bid,
    kind: launch.k,
    launch,
    seed,
    spot: null,
    frames: result.frames,
    tracks: result.tracks,
    events: result.events,
  };
  if (act === 'jack') {
    const end = result.final.find((item) => item.id === 0);
    return { shot, next: applyJack(game, seat, end && !end.dead ? { x: end.x, y: end.y } : null) };
  }
  const seats = new Map(mene.balls.map((ball) => [ball.id, ball.seat]));
  seats.set(bid, seat);
  const jack = result.final.find((item) => item.id === 0);
  const balls: Ball[] = result.final.filter((item) => item.id !== 0 && !item.dead).map((item) => ({ id: item.id, seat: seats.get(item.id) ?? seat, x: item.x, y: item.y }));
  const jackOut = jack?.dead ?? false;
  const jackAt = jackOut && result.outAt ? result.outAt : jack ? { x: jack.x, y: jack.y } : (mene.jack ?? { x: 0, y: 0 });
  return { shot, next: applyBoule(game, seat, { balls, jack: jackAt, jackOut }) };
}

function plausible(launch: Launch, game: Game, act: 'jack' | 'boule'): boolean {
  const circle = game.mene.circle;
  const [x, y, z] = launch.p;
  const speed = Math.hypot(...launch.v);
  if (Math.hypot(x - circle.x, y - circle.y) > 0.6 || z > 1.4 || z < 0.01 || speed > 15) return false;
  return act === 'jack' ? launch.k === 'jack' : launch.k !== 'jack';
}

export function usePetanque({ roomId, me, people, state, setState, send, subscribe }: ActivityProps): PetanqueTable {
  const [pid, setPid] = useState(() => playerId(roomId, SCOPE));
  const [now, setNow] = useState(() => Date.now());
  const [loadedAt] = useState(() => Date.now());
  const [seen, setSeen] = useState<Readonly<Record<string, number>>>({});
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const [stale, setStale] = useState<readonly string[]>([]);
  const [benched, setBenched] = useState<string | null>(null);
  const [pending, setPending] = useState<Shot | null>(null);
  const [liveAim, setLiveAim] = useState<{ st: number; seat: number; aim: Aim | null; at: number } | null>(null);
  const stateRef = useRef(state);
  const beatsRef = useRef(new Map<string, number>());
  const sidsRef = useRef<string[]>([]);
  const presentRef = useRef<string[]>([]);
  const handled = useRef('');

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
    const startedAt = Date.now();
    const tick = setInterval(() => {
      const at = Date.now();
      setNow(at);
      setSeen((previous) => {
        if (presentRef.current.length === 0) return previous;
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
    };
  }, []);

  const cfg = useMemo(() => readSettings(state[KEY.cfg]), [state]);
  const members = useMemo(() => readMembers(state), [state]);
  const botLevels = useMemo(() => readBots(state[KEY.bots]), [state]);
  const rawRecord = state[KEY.game];
  const rawFlow = state[KEY.flow];
  const record = useMemo(() => readGameRecord(rawRecord), [rawRecord]);
  const lives = useMemo((): (LiveSeat | null)[] => Array.from({ length: SEATS }, (_, seat) => readLive(state[KEY.live(seat)], record, seat)), [record, state]);
  const referee = useMemo(() => readReferee(state[KEY.referee], record), [record, state]);
  const flow = useMemo(() => readFlow(rawFlow, record), [record, rawFlow]);
  const intents = useMemo(() => Array.from({ length: SEATS }, (_, seat) => readIntent(state[KEY.intent(seat)], record)), [record, state]);
  const game = flow?.game ?? null;

  const presentIds = useMemo(() => new Set(people.filter((person) => person.isMe || person.activity === ACTIVITY).map((person) => person.id)), [people]);
  const settled = Object.keys(state).length > 0 || now - loadedAt > SETTLE_MS;

  useEffect(
    () =>
      subscribe((body, from) => {
        if (!isObj(body)) return;
        if (typeof body.beat === 'string') beatsRef.current.set(from, Date.now());
        const live = isObj(body.aim) ? body.aim : null;
        if (!live) return;
        const st = typeof live.st === 'number' ? live.st : -1;
        const seat = typeof live.seat === 'number' ? live.seat : -1;
        const kind = [...THROW_KINDS, 'jack' as const].find((item) => item === live.k);
        const yaw = typeof live.yaw === 'number' && Number.isFinite(live.yaw) ? live.yaw : null;
        const dist = typeof live.dist === 'number' && Number.isFinite(live.dist) ? Math.max(0.6, Math.min(18, live.dist)) : null;
        setLiveAim(kind && yaw !== null && dist !== null ? { st, seat, aim: { kind, yaw, dist }, at: Date.now() } : { st, seat, aim: null, at: Date.now() });
      }),
    [subscribe],
  );

  const mySeat = useMemo(() => (record && benched !== record.id ? record.seats.findIndex((seat) => seat !== null && !seat.bot && seat.pid === pid) : -1), [benched, pid, record]);
  const seatOf = useMemo(() => record?.seats.findIndex((seat) => seat !== null && !seat.bot && seat.pid === pid) ?? -1, [pid, record]);

  const here = useCallback(
    (seat: number): boolean => {
      if (seat === mySeat) return true;
      const live = lives[seat];
      return live !== null && live !== undefined && !live.left && live.away === 0 && presentIds.has(live.sid) && !stale.includes(live.sid);
    },
    [lives, mySeat, presentIds, stale],
  );

  useLayoutEffect(() => {
    presentRef.current = record ? record.seats.flatMap((seat, index) => (seat && !seat.bot && here(index) ? [seat.pid] : [])) : [];
    sidsRef.current = lives.flatMap((live, seat) => (live && seat !== mySeat && live.sid !== me.id ? [live.sid] : []));
  });

  const beatGame = record && mySeat >= 0 ? record.id : '';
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

  const gameSeenAt = useFirstSeen(record?.id ?? '');
  const absentFor = useCallback(
    (seat: number): number => {
      const info = record?.seats[seat];
      if (!info || info.bot) return Number.POSITIVE_INFINITY;
      if (here(seat)) return 0;
      if (lives[seat]?.left) return Number.POSITIVE_INFINITY;
      return now - (seen[info.pid] ?? Math.max(loadedAt, gameSeenAt ?? now));
    },
    [gameSeenAt, here, lives, loadedAt, now, record, seen],
  );

  const humanControls = useCallback(
    (seat: number): boolean => {
      const info = record?.seats[seat];
      if (!info || info.bot) return false;
      if (here(seat)) return true;
      if (lives[seat]?.left) return false;
      return absentFor(seat) < GRACE_MS;
    },
    [absentFor, here, lives, record],
  );

  const refereeSeat = referee?.seat ?? -1;
  const isReferee = mySeat >= 0 && refereeSeat === mySeat;

  const status = useCallback(
    (seat: number): SeatStatus => {
      const info = record?.seats[seat];
      if (!info) return 'away';
      if (info.bot) return 'bot';
      if (humanControls(seat)) return here(seat) ? 'here' : 'away';
      return 'auto';
    },
    [here, humanControls, record],
  );

  const successor = useMemo(() => (record ? record.seats.findIndex((seat, index) => seat !== null && !seat.bot && index !== mySeat && here(index)) : -1), [here, mySeat, record]);

  const sendFarewell = useCallback((): boolean => {
    const current = readGameRecord(stateRef.current[KEY.game]);
    const seat = current?.seats.findIndex((info) => info !== null && !info.bot && info.pid === pid) ?? -1;
    if (!current || seat < 0) return false;
    const ref = readReferee(stateRef.current[KEY.referee], current);
    if (ref?.seat === seat && successor >= 0) setState(KEY.referee, { g: current.id, seat: successor, at: Date.now() });
    const live = readLive(stateRef.current[KEY.live(seat)], current, seat);
    setState(KEY.live(seat), { g: current.id, pid, sid: live?.sid ?? me.id, away: Date.now(), left: true });
    return true;
  }, [me.id, pid, setState, successor]);

  const exitRef = useRef(sendFarewell);
  useLayoutEffect(() => {
    exitRef.current = sendFarewell;
  });
  useEffect(() => {
    const key = `petanque:${roomId}`;
    const waiting = pendingExits.get(key);
    if (waiting !== undefined) clearTimeout(waiting);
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
    if (!record || mySeat < 0) return;
    const live = lives[mySeat];
    if (live && live.sid === me.id && live.away === 0 && !live.left && live.hid === hidden) return;
    if (!live || live.sid === me.id || !presentIds.has(live.sid) || stale.includes(live.sid) || live.away !== 0) {
      put(KEY.live(mySeat), { g: record.id, pid, sid: me.id, away: 0, left: false, hid: hidden });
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
  }, [hidden, lives, me.id, mySeat, pid, presentIds, put, record, roomId, stale]);

  const reclaim = useMemo(() => {
    if (!record || mySeat >= 0 || !me.avatar || now - loadedAt < RECLAIM_MS) return null;
    const seat = record.seats.findIndex((info, index) => info !== null && !info.bot && info.av === me.avatar && info.nm === me.name && !here(index));
    return seat >= 0 ? (record.seats[seat]?.pid ?? null) : null;
  }, [here, loadedAt, me.avatar, me.name, mySeat, now, record]);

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

  const stepKey = flow && record ? `${record.id}:${flow.st}` : '';
  const stepSeen = useFirstSeen(stepKey);
  const lastMs = flow?.last && flow.last.act !== 'place' ? durationMs(flow.last) / pace.factor : 0;
  const readyAt = stepSeen === null ? null : stepSeen + lastMs + SETTLE_MS / pace.factor;
  const turn = useMemo(() => (flow && flow.ph === 'play' && game ? turnOf(game) : null), [flow, game]);
  const myIntent = mySeat >= 0 ? (intents[mySeat] ?? null) : null;
  const waitingIntent = myIntent !== null && flow !== null && myIntent.st === flow.st;
  const myTurn = turn !== null && turn.seat === mySeat && mySeat >= 0 && humanControls(mySeat) && !waitingIntent && !(import.meta.env.DEV && pace.autoplay);

  const staleIntent = myIntent !== null && flow !== null && myIntent.st < flow.st;
  useEffect(() => {
    if (staleIntent) put(KEY.intent(mySeat), null);
  }, [mySeat, put, staleIntent]);

  const pendingShot = pending && flow && pending.st === flow.st ? pending : null;

  const shoot = useCallback(
    (aim: Aim): Shot | null => {
      if (!record || !flow || !game || !turn || !myTurn || (turn.act !== 'jack' && turn.act !== 'boule')) return null;
      const kind = turn.act === 'jack' ? 'jack' : aim.kind === 'jack' ? 'roll' : aim.kind;
      const launch = launchFor({ ...aim, kind }, game.mene.circle);
      const { shot, next } = shotFor(game, flow.st, mySeat, turn.act, launch, randomSeed());
      if (!next) return null;
      setPending(shot);
      put(KEY.intent(mySeat), { g: record.id, shot: wireShot(shot) });
      return shot;
    },
    [flow, game, myTurn, mySeat, put, record, turn],
  );

  const place = useCallback(
    (spot: Point): boolean => {
      if (!record || !flow || !game || !turn || !myTurn || turn.act !== 'place' || !jackValid(spot, game.mene.circle)) return false;
      const shot: Shot = { tid: shortId(), seat: mySeat, act: 'place', st: flow.st, bid: 0, kind: 'jack', launch: null, seed: 0, spot, frames: 0, tracks: [], events: [] };
      setPending(shot);
      put(KEY.intent(mySeat), { g: record.id, shot: wireShot(shot) });
      return true;
    },
    [flow, game, myTurn, mySeat, put, record, turn],
  );

  const writeFlow = useCallback(
    (gid: string, next: Flow): void => {
      put(KEY.flow, { g: gid, ...next, last: next.last ? wireShot(next.last) : null } as unknown as JsonValue);
    },
    [put],
  );

  const refInput = useRef<{ record: GameRecord; flow: Flow; intents: (Shot | null)[]; readyAt: number | null } | null>(null);
  useLayoutEffect(() => {
    refInput.current = record && flow ? { record, flow, intents, readyAt } : null;
  });

  const refereeReady = isReferee && settled && record !== null;
  useEffect(() => {
    if (!refereeReady) return;
    const input = refInput.current;
    if (!input) return;
    const { record: rec, flow: current, readyAt: ready } = input;
    if (current.ph !== 'play') return;
    const at = Date.now();
    const g = current.game;
    if (g.mene.phase === 'done') {
      if (ready === null || at < ready + MENE_MS / pace.factor) return;
      const next = g.winner === null ? nextMene(g) : null;
      writeFlow(rec.id, next ? { st: current.st + 1, at, ph: 'play', game: next, last: null } : { st: current.st + 1, at, ph: 'end', game: g, last: null });
      return;
    }
    const t = turnOf(g);
    if (!t) return;
    const intent = input.intents[t.seat];
    if (intent && intent.st === current.st && intent.seat === t.seat && handled.current !== intent.tid) {
      if (intent.act === 'place' && t.act === 'place' && intent.spot) {
        const next = applyPlace(g, t.seat, intent.spot);
        if (next) {
          handled.current = intent.tid;
          writeFlow(rec.id, { st: current.st + 1, at, ph: 'play', game: next, last: intent });
          return;
        }
      }
      if ((intent.act === 'jack' || intent.act === 'boule') && intent.act === t.act && intent.launch && plausible(intent.launch, g, t.act)) {
        const { shot, next } = shotFor(g, current.st, t.seat, t.act, intent.launch, intent.seed);
        if (next) {
          handled.current = intent.tid;
          writeFlow(rec.id, { st: current.st + 1, at, ph: 'play', game: next, last: { ...shot, tid: intent.tid } });
          return;
        }
      }
    }
  }, [now, refereeReady, state, writeFlow]);

  const control = turn ? status(turn.seat) : null;
  const automatic = control === 'bot' || control === 'auto' || (import.meta.env.DEV && pace.autoplay && turn?.seat === mySeat);
  const botKey = refereeReady && automatic && turn && flow ? `${stepKey}:${flow.at}` : '';
  const botRef = useRef('');
  useLayoutEffect(() => {
    botRef.current = botKey;
  });
  useEffect(() => {
    if (!botKey || readyAt === null) return;
    let worker: Worker | undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      const input = refInput.current;
      if (!input) return;
      const { record: rec, flow: current } = input;
      const g = current.game;
      const t = turnOf(g);
      if (!t || botRef.current !== botKey) return;
      const info = rec.seats[t.seat];
      const level = info?.bot ? info.lvl : 'normal';
      const seed = randomSeed();
      const apply = (move: BotMove | null): void => {
        worker?.terminate();
        const latest = refInput.current;
        if (cancelled || !move || !latest || botRef.current !== botKey || latest.flow.ph !== 'play') return;
        const intent = latest.intents[t.seat];
        if (intent?.st === current.st && intent.seat === t.seat && (handled.current === intent.tid || (intent.act === 'place' ? t.act === 'place' && intent.spot !== null && jackValid(intent.spot, g.mene.circle) : intent.act === t.act && intent.launch !== null && plausible(intent.launch, g, t.act)))) return;
        const at = Date.now();
        if (move.act === 'place') {
          const next = applyPlace(g, t.seat, move.spot);
          const shot: Shot = { tid: shortId(), seat: t.seat, act: 'place', st: current.st, bid: 0, kind: 'jack', launch: null, seed: 0, spot: move.spot, frames: 0, tracks: [], events: [] };
          if (next) writeFlow(rec.id, { st: current.st + 1, at, ph: 'play', game: next, last: shot });
          return;
        }
        const { shot, next } = shotFor(g, current.st, t.seat, move.act, launchFor(move.aim, g.mene.circle), randomSeed());
        if (next) writeFlow(rec.id, { st: current.st + 1, at, ph: 'play', game: next, last: shot });
      };
      const fallback = (): void => {
        if (!cancelled) apply(botMove(g, level, rng(seed)));
      };
      try {
        worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<BotMove | null>) => apply(data);
        worker.onerror = fallback;
        worker.postMessage({ game: g, level, seed });
      } catch {
        fallback();
      }
    }, Math.max(0, readyAt - Date.now()) + (1000 + Math.random() * 800) / pace.factor);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [botKey, readyAt, writeFlow]);

  const orphanSince = useFirstSeen(isReferee && settled && record && !flow ? record.id : '');
  useEffect(() => {
    if (!isReferee || !record || flow || orphanSince === null || now - orphanSince < 2500) return;
    writeFlow(record.id, { st: 0, at: Date.now(), ph: 'play', game: newGame(record.cfg, Math.random() < 0.5 ? 0 : 1), last: null });
  }, [flow, isReferee, now, orphanSince, record, writeFlow]);

  const refHiddenKey = refereeSeat >= 0 && refereeSeat !== mySeat && lives[refereeSeat]?.hid ? `${refereeSeat}:${lives[refereeSeat]?.sid ?? ''}` : '';
  const refHiddenSince = useFirstSeen(refHiddenKey);

  useEffect(() => {
    if (!record || mySeat < 0 || !settled) return;
    const current = referee?.seat ?? -1;
    const visible = (seat: number): boolean => here(seat) && (seat === mySeat ? !hidden : lives[seat]?.hid !== true);
    const alive = current >= 0 && (here(current) || absentFor(current) < REF_GRACE_MS);
    const sleepy = alive && refHiddenSince !== null && now - refHiddenSince > HIDDEN_HANDOFF_MS;
    if (alive && !sleepy) return;
    const humans = record.seats.flatMap((seat, index) => (seat && !seat.bot ? [index] : []));
    const candidate = sleepy ? humans.find((seat) => seat !== current && visible(seat)) : (humans.find(visible) ?? humans.find((seat) => here(seat)));
    if (candidate === mySeat) put(KEY.referee, { g: record.id, seat: mySeat, at: Date.now() });
  }, [absentFor, here, hidden, lives, mySeat, now, put, record, refHiddenSince, referee, settled]);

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
  const nameOf = useCallback((seat: number): string => (seat === mySeat ? 'You' : (record?.seats[seat]?.nm ?? 'Player')), [mySeat, record]);

  const active = useMemo(() => activeSeats(cfg.format), [cfg.format]);
  const lobbyMembers = useMemo(() => members.filter((member) => member.pid === pid || presentIds.has(member.sid)), [members, pid, presentIds]);
  const seats = useMemo(
    (): LobbySeat[] =>
      active.map((seat): LobbySeat => {
        const member = lobbyMembers.find((item) => item.seat === seat);
        if (member) return { kind: 'human', seat, pid: member.pid, sid: member.sid, name: member.nm, color: member.co, avatar: member.av, isMe: member.pid === pid };
        const level = botLevels[seat];
        if (level) return { kind: 'bot', seat, level, name: BOT_NAMES[seat] ?? 'Bot', color: BOT_COLORS[seat] ?? '#5b5bd6' };
        return { kind: 'empty', seat };
      }),
    [active, botLevels, lobbyMembers, pid],
  );
  const myMember = members.find((member) => member.pid === pid) ?? null;
  const lobbySeat = seats.find((seat) => seat.kind === 'human' && seat.isMe)?.seat ?? -1;

  useEffect(() => {
    if (!myMember) return;
    if (myMember.sid === me.id && myMember.nm === me.name && myMember.co === me.color && myMember.av === me.avatar) return;
    put(KEY.member(pid), { sid: me.id, nm: me.name, co: me.color, av: me.avatar, at: myMember.at, seat: myMember.seat });
  }, [me.avatar, me.color, me.id, me.name, myMember, pid, put]);

  useEffect(() => {
    if (!myMember || lobbySeat >= 0 || !settled) return;
    put(KEY.member(pid), null);
  }, [lobbySeat, myMember, pid, put, settled]);

  const sit = useCallback(
    (seat: number): void => {
      if (seats.find((item) => item.seat === seat)?.kind === 'human') return;
      put(KEY.member(pid), { sid: me.id, nm: me.name, co: me.color, av: me.avatar, at: Date.now(), seat });
      if (botLevels[seat]) put(KEY.bots, botLevels.map((level, index) => (index === seat ? null : level)));
    },
    [botLevels, me.avatar, me.color, me.id, me.name, pid, put, seats],
  );

  const stand = useCallback((): void => {
    put(KEY.member(pid), null);
  }, [pid, put]);

  const setBot = useCallback(
    (seat: number, level: Level | null): void => {
      if (seats.find((item) => item.seat === seat)?.kind === 'human') return;
      put(KEY.bots, botLevels.map((current, index) => (index === seat ? level : current)));
    },
    [botLevels, put, seats],
  );

  const fillBots = useCallback((): void => {
    const empty = new Set(seats.filter((seat) => seat.kind === 'empty').map((seat) => seat.seat));
    if (empty.size === 0) return;
    put(KEY.bots, botLevels.map((current, index) => (empty.has(index) ? 'normal' : current)));
  }, [botLevels, put, seats]);

  const setSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]): void => {
      put(KEY.cfg, { ...readSettings(stateRef.current[KEY.cfg]), [key]: value } as unknown as JsonValue);
    },
    [put],
  );

  const canStart = lobbySeat >= 0 && seats.every((seat) => seat.kind !== 'empty');

  const begin = useCallback(
    (list: (SeatInfo | null)[], settings: Settings, toss: Team): void => {
      const gid = shortId();
      const raw = { id: gid, at: Date.now(), seats: list as unknown as JsonValue, cfg: settings as unknown as JsonValue };
      const parsed = readGameRecord(raw);
      if (!parsed) return;
      const seat = parsed.seats.findIndex((info) => info?.pid === pid);
      if (seat < 0) return;
      setBenched(null);
      setPending(null);
      put(KEY.game, raw);
      put(KEY.referee, { g: gid, seat, at: Date.now() });
      put(KEY.live(seat), { g: gid, pid, sid: me.id, away: 0, left: false, hid: false });
      for (let index = 0; index < SEATS; index++) put(KEY.intent(index), null);
      put(KEY.flow, { g: gid, st: 0, at: Date.now(), ph: 'play', game: asJson(newGame(settings, toss)), last: null });
    },
    [me.id, pid, put],
  );

  const start = useCallback((): void => {
    if (!canStart) return;
    const rid = shortId().slice(0, 6);
    const list: (SeatInfo | null)[] = Array.from({ length: SEATS }, (_, index) => {
      const seat = seats.find((item) => item.seat === index);
      if (!seat) return null;
      return seat.kind === 'human'
        ? { bot: false, pid: seat.pid, nm: seat.name, co: seat.color, av: seat.avatar, lvl: 'normal' }
        : { bot: true, pid: `bot${index}x${rid}`, nm: seat.name, co: seat.color, av: '', lvl: seat.level };
    });
    begin(list, cfg, Math.random() < 0.5 ? 0 : 1);
  }, [begin, canStart, cfg, seats]);

  const rematch = useCallback((): void => {
    if (!record || !game || seatOf < 0) return;
    const rid = shortId().slice(0, 6);
    const list = record.seats.map((seat, index) => (seat?.bot ? { ...seat, pid: `bot${index}x${rid}` } : seat));
    begin(list, record.cfg, game.winner === null ? 0 : other(game.winner));
  }, [begin, game, record, seatOf]);

  const leaveGame = useCallback((): void => {
    if (record && sendFarewell()) setBenched(record.id);
  }, [record, sendFarewell]);

  const backToSeat = useCallback((): void => {
    setBenched(null);
  }, []);

  const endGame = useCallback((): void => {
    put(KEY.game, null);
    put(KEY.flow, null);
  }, [put]);

  const watchedAim = liveAim && liveAim.aim && flow && turn && liveAim.st === flow.st && liveAim.seat === turn.seat && turn.seat !== mySeat && now - liveAim.at < 1500 ? liveAim.aim : null;
  const aimShared = useRef(0);
  const shareAim = useCallback(
    (aim: Aim | null): void => {
      if (!flow || mySeat < 0) return;
      const at = Date.now();
      if (aim && at - aimShared.current < 90) return;
      aimShared.current = at;
      send({ aim: aim ? { st: flow.st, seat: mySeat, k: aim.kind, yaw: Math.round(aim.yaw * 10_000) / 10_000, dist: Math.round(aim.dist * 1000) / 1000 } : { st: flow.st, seat: mySeat } });
    },
    [flow, mySeat, send],
  );

  const remote = useMemo(() => {
    if (!flow || !turn) return null;
    const shot = intents[turn.seat];
    return shot && shot.st === flow.st && shot.seat === turn.seat && turn.seat !== mySeat ? shot : null;
  }, [flow, intents, mySeat, turn]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __petanque?: Record<string, unknown> };
    hook.__petanque = {
      pid,
      seat: mySeat,
      lobbySeat,
      referee: refereeSeat,
      isReferee,
      game: record?.id ?? null,
      step: flow?.st ?? -1,
      ph: flow?.ph ?? null,
      mene: game?.mene.n ?? 0,
      phase: game?.mene.phase ?? null,
      scores: game?.scores ?? [0, 0],
      history: game?.history ?? [],
      winner: game?.winner ?? null,
      turn,
      myTurn,
      jack: game?.mene.jack ?? null,
      circle: game?.mene.circle ?? null,
      balls: game?.mene.balls ?? [],
      left: game?.mene.left ?? [],
      last: flow?.last ? { tid: flow.last.tid, seat: flow.last.seat, act: flow.last.act, frames: flow.last.frames } : null,
      status: record?.seats.map((_, seat) => status(seat)) ?? [],
      shoot,
      place,
      pace: (factor: number, autoplay: boolean) => {
        pace.factor = Math.max(1, factor);
        pace.autoplay = autoplay;
      },
    };
  });

  return {
    ready: settled,
    cfg,
    seats,
    lobbySeat,
    watchers: people.filter((person) => !person.isMe && person.activity === ACTIVITY && !lobbyMembers.some((member) => member.sid === person.id)).length,
    record,
    flow,
    game,
    mySeat,
    myTeam: mySeat >= 0 ? teamOf(mySeat) : null,
    refereeSeat,
    turn,
    myTurn,
    pending: pendingShot,
    remote,
    watchedAim,
    shareAim,
    readyAt,
    now,
    present: here,
    personFor,
    personOf,
    status,
    nameOf,
    sit,
    stand,
    setBot,
    fillBots,
    setSetting,
    canStart,
    start,
    shoot,
    place,
    leaveGame,
    backToSeat,
    endGame,
    rematch,
    benched: record !== null && benched === record.id && seatOf >= 0,
  };
}
