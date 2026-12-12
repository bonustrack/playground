import { confirmedDeck, retainDeck, waitingForDeck } from './decks';
import { callCache } from '../history';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { botLook, botName } from './bots';
import { QUIET_MS, Referee } from './referee';
import {
  commitOf,
  MAX_PLAYERS,
  MIN_PLAYERS,
  MIN_REACTION_MS,
  newGame,
  matchingDeck,
  publicGame,
  pidHash,
  readGame,
  readSettings,
  slapRuleAt,
  verifyDeal,
  vouches,
  type BotLevel,
  type Deal,
  type Game,
  type Seat,
  type Settings,
  type Verdict,
} from './rules';

export const ACTIVITY = 'bataille';
const decks = callCache(new Map<string, Game[]>());
const PID_PREFIX = 'bataille.pid.';
const SEED_PREFIX = 'bataille.seed.';
const SETTLE_MS = 1200;
const TAKEOVER_SEATED_MS = 1500;
const TAKEOVER_WATCHER_MS = 2600;
const CLAIM_RETRY_MS = 1500;
const SEED_RETRY_MS = 1000;
const FLIP_RETRY_MS = 1800;
const QUIET_CHECK_MS = 500;

export interface Member {
  ph: string;
  sid: string;
  n: string;
  c: string;
  a: string;
  at: number;
}

export interface BotEntry {
  n: string;
  lv: BotLevel;
  at: number;
}

export interface LobbyPlayer {
  key: string;
  name: string;
  color: string;
  avatar: string;
  bot: 0 | BotLevel;
  isMe: boolean;
  person: Participant | null;
}

export interface RemoteSlap {
  seat: number;
  k: number;
  r: number;
}

export interface LateSlap {
  k: number;
  why: 'cover' | 'claim';
}

export interface Signals {
  onSlap: (listener: (slap: RemoteSlap) => void) => () => void;
  onLate: (listener: (late: LateSlap) => void) => () => void;
}

export interface ViewProbe {
  top: () => { k: number; at: number } | null;
}

interface DevWindow {
  __bataille?: Record<string, unknown>;
}

function randomHex(bytes: number): string {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return [...values].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function storage(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

function usePid(roomId: string): string {
  return useMemo(() => {
    const store = storage();
    const saved = store?.getItem(PID_PREFIX + roomId) ?? null;
    if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
    const fresh = randomHex(16);
    store?.setItem(PID_PREFIX + roomId, fresh);
    return fresh;
  }, [roomId]);
}

function seedFor(gid: string, create: boolean): string | null {
  const store = storage();
  const saved = store?.getItem(SEED_PREFIX + gid) ?? null;
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return saved;
  if (!create) return null;
  const fresh = randomHex(32);
  store?.setItem(SEED_PREFIX + gid, fresh);
  return fresh;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

function readMembers(state: Readonly<Record<string, JsonValue>>): Member[] {
  const members: Member[] = [];
  for (const [key, value] of Object.entries(state)) {
    if (!key.startsWith('j:') || !isObject(value)) continue;
    if (!text(value.sid, 64) || !text(value.n, 40) || !text(value.c, 32) || !text(value.a, 80) || typeof value.at !== 'number') continue;
    members.push({ ph: key.slice(2), sid: value.sid, n: value.n, c: value.c, a: value.a, at: value.at });
  }
  return members.sort((a, b) => a.at - b.at);
}

function readBots(value: JsonValue | undefined): BotEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is { n: string; lv: BotLevel; at: number } => {
      if (!isObject(entry)) return false;
      return text(entry.n, 40) && (entry.lv === 1 || entry.lv === 2 || entry.lv === 3) && typeof entry.at === 'number';
    })
    .slice(0, MAX_PLAYERS);
}

function judgeDeal(game: Game, mySeat: number, seen: string | null): Verdict {
  const verdict = verifyDeal(game, game.initial ?? game.stacks);
  if (verdict !== 'ok' || mySeat < 0 || game.seats[mySeat]?.b !== 0) return verdict;
  const seed = seedFor(game.id, false);
  return seed && vouches(game, mySeat, seed, seen) ? 'ok' : 'bad';
}

function listeners<T>(): { set: Set<(value: T) => void>; add: (listener: (value: T) => void) => () => void } {
  const set = new Set<(value: T) => void>();
  return {
    set,
    add: (listener) => {
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  };
}

function useSettled(state: Readonly<Record<string, JsonValue>>, crowd: number): boolean {
  const empty = Object.keys(state).length === 0;
  const [settled, setSettled] = useState(!empty);
  if (!empty && !settled) setSettled(true);
  useEffect(() => {
    if (settled) return;
    const timer = window.setTimeout(() => {
      setSettled(true);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [crowd, settled]);
  return settled || !empty;
}

export function useBataille({ roomId, me, people, state, setState, send, subscribe }: ActivityProps) {
  const pid = usePid(roomId);
  const ph = useMemo(() => pidHash(pid), [pid]);
  const lagRef = useRef(0);
  const speedRef = useRef(1);
  const rigRef = useRef<Deal | null>(null);
  const probeRef = useRef<ViewProbe | null>(null);
  const [slapListeners] = useState(() => listeners<RemoteSlap>());
  const [lateListeners] = useState(() => listeners<LateSlap>());
  const [seenCm] = useState(() => new Map<string, string>());
  const heardRef = useRef<{ from: string; at: number; q: number[] }>({ from: '', at: 0, q: [] });

  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);

  const sendOut = useCallback(
    (body: JsonValue, to?: string): void => {
      const lag = import.meta.env.DEV ? lagRef.current : 0;
      if (lag > 0)
        window.setTimeout(() => {
          send(body, to);
        }, lag);
      else send(body, to);
    },
    [send],
  );

  const put = useCallback(
    (key: string, value: JsonValue): void => {
      if (JSON.stringify(stateRef.current[key] ?? null) === JSON.stringify(value)) return;
      stateRef.current = { ...stateRef.current, [key]: value };
      setState(key, value);
    },
    [setState],
  );

  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const byIdRef = useRef(byId);
  useLayoutEffect(() => {
    byIdRef.current = byId;
  }, [byId]);
  const inActivity = useCallback(
    (id: string | null): boolean => id !== null && (id === me.id || byId.get(id)?.activity === ACTIVITY),
    [byId, me.id],
  );
  const presentRef = useRef(inActivity);
  useLayoutEffect(() => {
    presentRef.current = inActivity;
  }, [inActivity]);
  const settled = useSettled(state, people.length);

  const gameValue = state.g;
  const publicState = useMemo(() => readGame(gameValue), [gameValue]);
  const [copies, setCopies] = useState<Game[]>(() => decks.get(me.id) ?? []);
  const setCopy = useCallback((deck: Game) => setCopies((current) => retainDeck(current, deck)), []);
  useLayoutEffect(() => {
    decks.set(me.id, copies);
  }, [copies, me.id]);
  const confirmed = useMemo(() => confirmedDeck(publicState, copies, me.id), [publicState, copies, me.id]);
  const [previous, setPrevious] = useState<Game | null>(null);
  if (confirmed && confirmed !== previous) setPrevious(confirmed);
  const pending = !confirmed && waitingForDeck(publicState, previous, me.id) && publicState && inActivity(publicState.ref) ? previous : null;
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPrevious(null), 350);
    return () => window.clearTimeout(timer);
  }, [pending]);
  const game = confirmed ?? pending ?? publicState;
  const cfgValue = state.cfg;
  const settings = useMemo(() => readSettings(cfgValue), [cfgValue]);
  const members = useMemo(() => readMembers(state), [state]);
  const botsValue = state.bots;
  const bots = useMemo(() => readBots(botsValue), [botsValue]);

  const mySeat = game ? game.seats.findIndex((seat) => seat.p === ph) : -1;
  const bound = game !== null && mySeat >= 0 && game.seats[mySeat]?.sid === me.id;
  const live = game !== null && game.phase !== 'over';

  const refPresent = game !== null && inActivity(game.ref);
  const absence = game !== null && live && settled && !refPresent ? `${game.id}:${game.ref}` : null;
  const grace = mySeat >= 0 ? TAKEOVER_SEATED_MS : TAKEOVER_WATCHER_MS;
  const [takeover, setTakeover] = useState<string | null>(null);
  useEffect(() => {
    if (!absence) return;
    const timer = window.setTimeout(() => {
      setTakeover(absence);
    }, grace);
    return () => {
      window.clearTimeout(timer);
    };
  }, [absence, grace]);
  let refId: string | null = null;
  if (game && live && settled) {
    if (refPresent) refId = game.ref;
    else {
      const seated = game.seats
        .filter((seat) => seat.b === 0 && seat.sid !== null && inActivity(seat.sid))
        .map((seat) => seat.sid as string)
        .sort();
      const candidate =
        seated[0] ?? [me.id, ...people.filter((person) => person.activity === ACTIVITY).map((person) => person.id)].sort()[0] ?? null;
      refId = candidate !== me.id || takeover === absence ? candidate : null;
    }
  }
  const amRef = refId === me.id && !pending && !game?.hidden;

  const refereeRef = useRef<Referee | null>(null);
  const gameRef = useRef(game);
  const refIdRef = useRef(refId);
  useLayoutEffect(() => {
    gameRef.current = game;
    refIdRef.current = refId;
  }, [game, refId]);

  const receive = useCallback(
    (body: JsonValue, from: string): void => {
      if (!isObject(body)) return;
      const current = gameRef.current;
      if (body.t === 'deck') {
        if (!current) return;
        const deck = readGame(body.deck);
        if (
          deck &&
          (from === current.ref || from === refIdRef.current || (current.hidden && current.ref === me.id && matchingDeck(current, deck))) &&
          deck.phase === 'play' &&
          deck.id === current.id &&
          !deck.hidden &&
          deck.seq >= current.seq &&
          deck.initial &&
          verifyDeal(deck, deck.initial) !== 'bad'
        )
          setCopy(deck);
        return;
      }
      if (body.t === 'ping' && typeof body.a === 'number') {
        sendOut({ t: 'pong', a: body.a }, from);
        const quiet = Array.isArray(body.q) ? body.q.filter((seat): seat is number => typeof seat === 'number') : [];
        heardRef.current = { from, at: performance.now(), q: quiet };
        return;
      }
      if (current && body.g === current.id && body.t === 'late' && typeof body.k === 'number' && from === refIdRef.current) {
        const late: LateSlap = { k: body.k, why: body.why === 'claim' ? 'claim' : 'cover' };
        for (const listener of lateListeners.set) listener(late);
        return;
      }
      if (current && body.g === current.id && body.t === 'slap' && typeof body.s === 'number' && typeof body.k === 'number') {
        const seat = current.seats[body.s];
        const r = typeof body.r === 'number' ? body.r : 0;
        if (seat && (seat.b === 0 ? seat.sid === from : from === refIdRef.current))
          for (const listener of slapListeners.set) listener({ seat: body.s, k: body.k, r });
      }
      refereeRef.current?.message(body, from);
    },
    [lateListeners, me.id, sendOut, setCopy, slapListeners],
  );

  useEffect(() => {
    if (!amRef || !game || game.phase !== 'play' || game.hidden) return;
    const next = game.seats
      .flatMap((seat) => (seat.b === 0 && seat.sid && seat.sid !== me.id && inActivity(seat.sid) ? [seat.sid] : []))
      .sort()[0];
    if (next && publicState?.backup !== next && game.ref === me.id) {
      send({ t: 'deck', deck: game as unknown as JsonValue }, next);
      put('g', publicGame(game, next) as JsonValue);
    }
  }, [amRef, game, inActivity, me.id, publicState, put, send]);

  const [refereeTick, setRefereeTick] = useState(0);
  useEffect(() => {
    const start = gameRef.current;
    if (!amRef || !start) return;
    const referee = new Referee(
      {
        me: me.id,
        now: () => performance.now(),
        schedule: (ms, run) => {
          const timer = window.setTimeout(run, ms);
          return () => {
            window.clearTimeout(timer);
          };
        },
        publish: (next) => {
          const backup =
            next.ref !== me.id
              ? next.ref
              : (next.seats
                  .flatMap((seat) => (seat.b === 0 && seat.sid && seat.sid !== me.id && presentRef.current(seat.sid) ? [seat.sid] : []))
                  .sort()[0] ?? '');
          if (next.phase === 'play') {
            setCopy(next);
            if (backup) send({ t: 'deck', deck: next as unknown as JsonValue }, backup);
          }
          put('g', publicGame(next, backup) as JsonValue);
        },
        send: (body, to) => {
          if (to === me.id) receive(body, me.id);
          else sendOut(body, to);
        },
        broadcast: (body) => {
          sendOut(body);
          if (isObject(body) && typeof body.s === 'number' && typeof body.k === 'number' && typeof body.r === 'number') {
            const slap = { seat: body.s, k: body.k, r: body.r };
            for (const listener of slapListeners.set) listener(slap);
          }
        },
        present: (sid) => presentRef.current(sid),
        random: Math.random,
        speed: () => (import.meta.env.DEV ? speedRef.current : 1),
        rig: () => (import.meta.env.DEV ? rigRef.current : null),
      },
      start,
    );
    refereeRef.current = referee;
    setRefereeTick((value) => value + 1);
    return () => {
      referee.dispose();
      if (refereeRef.current === referee) refereeRef.current = null;
    };
  }, [amRef, me.id, put, receive, send, sendOut, setCopy, slapListeners]);

  useEffect(() => {
    if (game && !game.hidden) refereeRef.current?.sync(game);
  }, [game, refereeTick]);

  useEffect(() => subscribe(receive), [receive, subscribe]);

  const toReferee = useCallback(
    (body: JsonValue): void => {
      const to = refIdRef.current;
      if (!to) return;
      if (to === me.id) refereeRef.current?.message(body, me.id);
      else sendOut(body, to);
    },
    [me.id, sendOut],
  );

  const seedStep =
    game && bound && mySeat >= 0 && refId && (game.phase === 'commit' || game.phase === 'reveal')
      ? `${game.id}|${game.phase}|${game.cm[mySeat] ?? ''}|${refId}|${refereeTick}`
      : null;
  useEffect(() => {
    const current = gameRef.current;
    if (!seedStep || !current || mySeat < 0) return;
    const seed = seedFor(current.id, current.phase === 'commit');
    if (!seed) return;
    const commit = commitOf(current.id, mySeat, seed);
    let body: JsonValue | null = null;
    if (current.phase === 'commit') body = { t: 'commit', g: current.id, c: commit };
    else if (current.cm[mySeat] === commit) {
      seenCm.set(current.id, JSON.stringify(current.cm));
      body = { t: 'reveal', g: current.id, r: seed };
    }
    if (!body) return;
    const message = body;
    toReferee(message);
    const timer = window.setInterval(() => {
      toReferee(message);
    }, SEED_RETRY_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [mySeat, seenCm, seedStep, toReferee]);

  useEffect(() => {
    if (!game || !live || mySeat < 0 || bound || !refId) return;
    const gid = game.id;
    const ask = (): void => {
      if (refId === me.id) refereeRef.current?.message({ t: 'claim', g: gid, pid }, me.id);
      else sendOut({ t: 'claim', g: gid, pid }, refId);
    };
    ask();
    const timer = window.setInterval(ask, CLAIM_RETRY_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [bound, game, live, me.id, mySeat, pid, refId, sendOut]);

  const verdict = useMemo(
    () =>
      game && !game.hidden && (game.phase === 'play' || game.phase === 'over') && game.initial
        ? judgeDeal(game, mySeat, seenCm.get(game.id) ?? null)
        : null,
    [game, mySeat, seenCm],
  );

  const pendingFlip = useRef<{ gid: string; n: number; k: number; d: number; at: number } | null>(null);
  const myClaim = useRef<{ gid: string; k: number; r: number } | null>(null);
  const flip = useCallback(
    (k: number, d: number): boolean => {
      const current = gameRef.current;
      if (!current || current.phase !== 'play' || mySeat < 0 || !bound || current.turn !== mySeat || current.cl) return false;
      const n = current.n + 1;
      const pending = pendingFlip.current;
      if (pending && pending.gid === current.id && pending.n === n && performance.now() - pending.at < FLIP_RETRY_MS) return false;
      pendingFlip.current = { gid: current.id, n, k, d: Math.round(d), at: performance.now() };
      if (amRef) refereeRef.current?.flip(mySeat, n, k, d);
      else if (refId) sendOut({ t: 'flip', g: current.id, n, k, d: Math.round(d) }, refId);
      return true;
    },
    [amRef, bound, mySeat, refId, sendOut],
  );

  const seen = useCallback(
    (k: number): void => {
      const current = gameRef.current;
      const to = refIdRef.current;
      if (!current || current.phase !== 'play' || k < current.n || !to) return;
      if (to === me.id) refereeRef.current?.shown(k);
      else if (mySeat >= 0 && bound) sendOut({ t: 'seen', g: current.id, k }, to);
    },
    [bound, me.id, mySeat, sendOut],
  );

  const slap = useCallback(
    (k: number, r: number): void => {
      const current = gameRef.current;
      if (!current || current.phase !== 'play' || mySeat < 0 || !bound) return;
      const body = { t: 'slap', g: current.id, s: mySeat, k, r: Math.round(r * 10) / 10 };
      myClaim.current = { gid: current.id, k, r: body.r };
      sendOut(body);
      if (amRef) refereeRef.current?.slap(mySeat, k, body.r);
    },
    [amRef, bound, mySeat, sendOut],
  );

  const settledRef = refId !== null && game?.ref === refId ? refId : null;
  useEffect(() => {
    const current = gameRef.current;
    const refId = settledRef;
    if (!refId || !current || current.phase !== 'play' || mySeat < 0 || !bound) return;
    const claim = myClaim.current;
    if (
      claim &&
      claim.gid === current.id &&
      claim.k === current.n &&
      claim.k >= current.k0 &&
      claim.r >= MIN_REACTION_MS &&
      slapRuleAt(current, claim.k) !== null
    ) {
      if (refId === me.id) refereeRef.current?.slap(mySeat, claim.k, claim.r);
      else sendOut({ t: 'slap', g: current.id, s: mySeat, k: claim.k, r: claim.r }, refId);
    }
    const pending = pendingFlip.current;
    if (pending && pending.gid === current.id && pending.n === current.n + 1 && current.turn === mySeat && !current.cl) {
      if (refId === me.id) refereeRef.current?.flip(mySeat, pending.n, pending.k, pending.d);
      else sendOut({ t: 'flip', g: current.id, n: pending.n, k: pending.k, d: pending.d }, refId);
    }
  }, [bound, me.id, mySeat, refereeTick, sendOut, settledRef]);

  useEffect(() => {
    const hide = (): void => {
      const referee = refereeRef.current;
      const current = gameRef.current;
      if (document.visibilityState !== 'hidden' || !referee || !current || current.phase === 'over') return;
      const next = current.seats
        .filter(
          (seat, index) =>
            seat.b === 0 && seat.sid !== null && seat.sid !== me.id && !current.out.includes(index) && presentRef.current(seat.sid),
        )
        .map((seat) => seat.sid as string)
        .sort()[0];
      if (next) referee.handOff(next);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
    };
  }, [me.id]);

  const [waiting, setWaiting] = useState<string | null>(null);
  const watched = live && refId ? refId : null;
  useEffect(() => {
    if (!watched) return;
    const since = performance.now();
    const check = (): void => {
      const current = gameRef.current;
      const heard = heardRef.current;
      let name: string | null = null;
      if (current && current.phase === 'play') {
        const last = heard.from === watched ? Math.max(heard.at, since) : since;
        const silent = watched !== me.id && performance.now() - last > QUIET_MS;
        const quiet = watched === me.id ? (refereeRef.current?.quiet() ?? []) : heard.from === watched ? heard.q : [];
        const turn = current.seats[current.turn];
        if (silent)
          name = current.seats.find((seat) => seat.b === 0 && seat.sid === watched)?.n ?? byIdRef.current.get(watched)?.name ?? null;
        else if (!current.cl && turn && current.turn !== mySeat && quiet.includes(current.turn)) name = turn.n;
      }
      setWaiting(name);
    };
    const timer = window.setInterval(check, QUIET_CHECK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [me.id, mySeat, watched]);

  const quit = useCallback((): void => {
    const current = gameRef.current;
    if (!current || mySeat < 0) return;
    if (amRef) refereeRef.current?.message({ t: 'quit', g: current.id }, me.id);
    else if (refId) sendOut({ t: 'quit', g: current.id }, refId);
  }, [amRef, me.id, mySeat, refId, sendOut]);

  const myMember = members.find((member) => member.ph === ph) ?? null;
  useEffect(() => {
    if (!myMember) return;
    if (myMember.sid === me.id && myMember.n === me.name && myMember.c === me.color && myMember.a === me.avatar) return;
    put(`j:${ph}`, { sid: me.id, n: me.name, c: me.color, a: me.avatar, at: myMember.at });
  }, [me.avatar, me.color, me.id, me.name, myMember, ph, put]);

  const lobby = useMemo((): LobbyPlayer[] => {
    const humans = members
      .filter((member) => member.ph === ph || inActivity(member.sid))
      .map((member) => ({
        at: member.at,
        player: {
          key: member.ph,
          name: member.n,
          color: member.c,
          avatar: member.a,
          bot: 0 as const,
          isMe: member.ph === ph,
          person: byId.get(member.sid) ?? null,
        },
      }));
    const robots = bots.map((bot) => {
      const look = botLook(bot.n);
      return {
        at: bot.at,
        player: { key: `bot:${bot.n}`, name: bot.n, color: look.color, avatar: look.avatar, bot: bot.lv, isMe: false, person: null },
      };
    });
    return [...humans, ...robots]
      .sort((a, b) => a.at - b.at)
      .slice(0, MAX_PLAYERS)
      .map((entry) => entry.player);
  }, [bots, byId, inActivity, members, ph]);
  const lobbyMembers = useMemo(
    () => members.filter((member) => (member.ph === ph || inActivity(member.sid)) && lobby.some((player) => player.key === member.ph)),
    [inActivity, lobby, members, ph],
  );
  const watchers = people.filter(
    (person) => person.activity === ACTIVITY && !lobbyMembers.some((member) => member.sid === person.id) && !person.isMe,
  );
  const joined = myMember !== null;
  const humansIn = lobbyMembers.length;
  const canStart = joined && lobby.length >= MIN_PLAYERS && humansIn >= 1;

  const join = useCallback((): void => {
    if (lobby.length >= MAX_PLAYERS) return;
    put(`j:${ph}`, { sid: me.id, n: me.name, c: me.color, a: me.avatar, at: Date.now() });
  }, [lobby.length, me.avatar, me.color, me.id, me.name, ph, put]);
  const leave = useCallback((): void => {
    put(`j:${ph}`, null);
  }, [ph, put]);
  const addBot = useCallback(
    (level: BotLevel): void => {
      if (lobby.length >= MAX_PLAYERS) return;
      const current = readBots(stateRef.current.bots);
      const name = botName([...current.map((bot) => bot.n), ...lobby.map((player) => player.name)]);
      put('bots', [...current, { n: name, lv: level, at: Date.now() }] as unknown as JsonValue);
    },
    [lobby, put],
  );
  const removeBot = useCallback(
    (name: string): void => {
      put('bots', readBots(stateRef.current.bots).filter((bot) => bot.n !== name) as unknown as JsonValue);
    },
    [put],
  );
  const setSettings = useCallback(
    (next: Settings): void => {
      put('cfg', next as unknown as JsonValue);
    },
    [put],
  );

  const start = useCallback((): void => {
    if (!canStart) return;
    const seats: Seat[] = lobby.map((player) => {
      if (player.bot !== 0) return { n: player.name, c: player.color, a: player.avatar, p: null, sid: null, b: player.bot };
      const member = lobbyMembers.find((entry) => entry.ph === player.key);
      return {
        n: player.name,
        c: player.color,
        a: player.avatar,
        p: player.key,
        sid: member?.ph === ph ? me.id : (member?.sid ?? null),
        b: 0,
      };
    });
    const ref = seats
      .filter((seat) => seat.b === 0 && seat.sid !== null)
      .map((seat) => seat.sid as string)
      .sort()[0];
    if (!ref) return;
    put('g', newGame({ id: `g${randomHex(8)}`, ref, seats, cfg: settings, now: Date.now() }) as unknown as JsonValue);
  }, [canStart, lobby, lobbyMembers, me.id, ph, put, settings]);

  const actions = useMemo(
    () => ({
      flip,
      slap,
      seen,
      quit,
      onSlap: slapListeners.add,
      onLate: lateListeners.add,
      join,
      leave,
      addBot,
      removeBot,
      setSettings,
      start,
    }),
    [addBot, flip, join, lateListeners, leave, quit, removeBot, seen, setSettings, slap, slapListeners, start],
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as DevWindow;
    const top = probeRef.current?.top() ?? null;
    hook.__bataille = {
      me: me.id,
      pid,
      seat: mySeat,
      bound,
      ref: refId,
      isRef: amRef,
      phase: game?.phase ?? null,
      gid: game?.id ?? null,
      n: game?.n ?? 0,
      k0: game?.k0 ?? 0,
      pile: game?.pile ?? [],
      under: game?.under ?? [],
      counts: game?.stacks.map((stack) => stack.length) ?? [],
      turn: game?.turn ?? -1,
      ch: game?.ch ?? null,
      cl: game?.cl ?? null,
      out: game?.out ?? [],
      blk: game?.blk ?? [],
      aw: game?.aw ?? [],
      win: game?.win ?? null,
      seq: game?.seq ?? 0,
      log: game?.log ?? [],
      sids: game?.seats.map((seat) => seat.sid) ?? [],
      verdict,
      lobby: lobby.map((player) => player.name),
      top,
      windowMs: refereeRef.current?.windowMs() ?? null,
      rtt: game?.seats.map((seat) => (seat.sid ? (refereeRef.current?.rttOf(seat.sid) ?? null) : null)) ?? [],
      game,
      lag: (ms: number) => {
        lagRef.current = ms;
      },
      speed: (value: number) => {
        speedRef.current = value;
      },
      rig: (deal: Deal | null) => {
        rigRef.current = deal;
      },
      probe: () => probeRef.current?.top() ?? null,
    };
  });

  return {
    game,
    settled,
    settings,
    mySeat,
    bound,
    amRef,
    refId,
    verdict,
    waiting: live && watched ? waiting : null,
    lobby,
    watchers,
    joined,
    canStart,
    probeRef,
    actions,
  };
}

export type BatailleModel = ReturnType<typeof useBataille>;
