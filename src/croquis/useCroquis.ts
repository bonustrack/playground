import { cancelExit, scheduleExit } from '../callScope';
import { sameOwner } from '../identity';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import { callCache } from '../history';
import { saveDrawing } from './archive';
import { InkStore, readWire, type WireOp } from './ink';
import {
  KEYS,
  MAX_GUESS_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PICK_MS,
  SETTING_KEYS,
  browserLang,
  canGuess,
  commitment,
  drawerFor,
  drawerPoints,
  endedByUser,
  gameValue,
  guessPoints,
  hintCount,
  hintsDue,
  judge,
  letterSlots,
  mentions,
  memberKey,
  memberValue,
  newGame,
  newSalt,
  nextTurn,
  pattern,
  puzzleLetters,
  readGame,
  readMembers,
  readScore,
  readSettings,
  readSheet,
  readTurn,
  referee,
  scoreValue,
  sheetKey,
  sheetValue,
  shuffled,
  splitSecret,
  joinSecret,
  isShare,
  canonical,
  teamOf,
  turnValue,
  vocabulary,
  wordOptions,
  type Member,
  type Game,
  type Turn,
  type Score,
  type Settings,
  type Sheet,
  type Team,
} from './rules';
import { playOnce, playSound } from './sounds';
import { allWords, LEVELS, wordsFor, type Category, type Lang, type Level } from './words';

export const ACTIVITY = 'croquis';
const REFEREE_TICK_MS = 300;
const ALIVE_MS = 6000;
const UNMOUNT_REVEAL_MS = 1500;
const AROUND_MS = 20_000;
const HEARTBEAT_MS = 1500;
const WARMUP_MS = 2200;
const SETTLE_MS = 1200;
const INK_FLUSH_MS = 40;
const GUESS_GAP_MS = 500;
const JUDGE_GAP_MS = 250;
const NEED_RETRY_MS = 1500;
const SHARE_RETRY_MS = 900;
const REWRITE_MS = 2000;
const PUBLISH_GM_MS = 250;
const ESCROW_RESEND_MS = 2000;
const ESCROW_TRIES = 5;
const ESCROW_OPEN_MS = 1500;
const PUBLISH_BACKUP_MS = 900;
const MAX_RX_LOG = 400;
const MAX_CHAT = 120;
const MAX_INK_CHARS = 48_000;
const SECRET_PREFIX = 'pg-croquis-secret:';
const SESSION_PREFIX = 'pg-croquis-session:';

export type ChatKind = 'guess' | 'mine' | 'close' | 'hit' | 'found' | 'say' | 'note';

export interface ChatLine {
  key: string;
  turn: string;
  kind: ChatKind;
  who: string | null;
  text: string;
  pending: boolean;
}

export interface Choice {
  w: string;
  c: Category;
  l: Level;
}

interface Secret {
  by: string;
  g: string;
  n: number;
  w: string;
  s: string;
  h: string;
  c: Category;
  l: Level;
}

export interface GalleryItem {
  key: string;
  n: number;
  drawer: string;
  thumb: string;
  word: string | null;
}

export interface Reveal {
  word: string;
  verified: boolean | null;
}

type Body = Record<string, JsonValue>;

const STORES = callCache(new Map<string, InkStore>());
const MOUNTED = callCache(new Map<string, number>());

function storeFor(roomId: string, g: string, n: number, drawer: string, mine: boolean): InkStore {
  const key = `${roomId}:${g}:${n}:${drawer}`;
  let store = STORES.get(key);
  if (!store) {
    const prefix = `${roomId}:${g}:${n}:`;
    for (const old of [...STORES.keys()]) if (old.startsWith(`${roomId}:`) && !old.startsWith(prefix)) STORES.delete(old);
    store = new InkStore(mine);
    STORES.set(key, store);
  }
  return store;
}

const VOCAB = new Map<Lang, ReadonlySet<string>>();

function vocabOf(lang: Lang): ReadonlySet<string> {
  let known = VOCAB.get(lang);
  if (!known) {
    known = vocabulary(allWords(lang));
    VOCAB.set(lang, known);
  }
  return known;
}

const isBody = (value: JsonValue): value is Body => typeof value === 'object' && value !== null && !Array.isArray(value);
const randomId = (): string => crypto.randomUUID().replaceAll('-', '').slice(0, 12);

function storage(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

function readSecret(roomId: string): Secret | null {
  try {
    const raw = storage()?.getItem(`${SECRET_PREFIX}${roomId}`);
    if (!raw) return null;
    const value = JSON.parse(raw) as Secret;
    return typeof value.w === 'string' && typeof value.s === 'string' && typeof value.g === 'string' ? value : null;
  } catch {
    return null;
  }
}

function writeSecret(roomId: string, secret: Secret): void {
  try {
    storage()?.setItem(`${SECRET_PREFIX}${roomId}`, JSON.stringify(secret));
  } catch {
    return;
  }
}

function usePreviousSession(roomId: string, myId: string): string | null {
  const [previous] = useState(() => {
    try {
      return storage()?.getItem(`${SESSION_PREFIX}${roomId}`) ?? null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      storage()?.setItem(`${SESSION_PREFIX}${roomId}`, myId);
    } catch {
      return;
    }
  }, [myId, roomId]);
  return previous === myId ? null : previous;
}

function useSettled(empty: boolean, crowd: number): boolean {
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

function useWaited(ms: number): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, ms);
    return () => {
      window.clearTimeout(timer);
    };
  }, [ms]);
  return waited;
}

function levelForTeams(random: number): Level {
  return random < 0.35 ? 0 : random < 0.7 ? 1 : random < 0.92 ? 2 : 3;
}

export function shownPattern(sheet: Sheet | null): string {
  if (!sheet) return '';
  return Array.from(sheet.p)
    .map((char, index) => (char === '_' ? (sheet.k[String(index)] ?? '_') : char))
    .join('');
}

export function useCroquis({ roomId, me, people, state, setState, send, subscribe }: ActivityProps) {
  const settled = useSettled(Object.keys(state).length === 0, people.length);
  const previousSession = usePreviousSession(roomId, me.id);
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);

  const put = useCallback(
    (key: string, value: JsonValue): void => {
      if (JSON.stringify(stateRef.current[key] ?? null) === JSON.stringify(value)) return;
      stateRef.current = { ...stateRef.current, [key]: value };
      setState(key, value);
    },
    [setState],
  );

  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const peopleRef = useRef(people);
  useLayoutEffect(() => {
    peopleRef.current = people;
  }, [people]);
  const warm = useWaited(WARMUP_MS);
  const heardRef = useRef(new Map<string, number>());
  const present = useCallback((id: string): boolean => id === me.id || Date.now() - (heardRef.current.get(id) ?? 0) < ALIVE_MS, [me.id]);
  const around = useCallback((id: string): boolean => id === me.id || Date.now() - (heardRef.current.get(id) ?? 0) < AROUND_MS, [me.id]);
  const [here, setHere] = useState<ReadonlySet<string>>(() => new Set([me.id]));
  useEffect(() => {
    const beat = (): void => {
      send({ t: 'hb' });
      const now = Date.now();
      const alive = new Set([me.id, ...[...heardRef.current].filter(([, at]) => now - at < ALIVE_MS).map(([id]) => id)]);
      setHere((current) => (current.size === alive.size && [...alive].every((id) => current.has(id)) ? current : alive));
    };
    beat();
    const timer = window.setInterval(beat, HEARTBEAT_MS);
    return () => {
      window.clearInterval(timer);
      send({ t: 'bye' });
    };
  }, [me.id, send]);
  const isHere = useCallback((id: string): boolean => here.has(id), [here]);
  const liveOf = useCallback((id: string) => (here.has(id) ? (byId.get(id) ?? null) : null), [byId, here]);

  const members = useMemo(() => readMembers(state), [state]);
  const settings = useMemo(() => readSettings(state), [state]);
  const gameRaw = state[KEYS.game];
  const turnRaw = state[KEYS.turn];
  const scoreRaw = state[KEYS.score];
  const game = useMemo(() => readGame(gameRaw), [gameRaw]);
  const turn = useMemo(() => readTurn(turnRaw, game), [turnRaw, game]);
  const score = useMemo(() => readScore(scoreRaw, game), [scoreRaw, game]);
  const sheetRaws = useMemo(() => (turn ? turn.d.map((id) => state[sheetKey(id)] ?? null) : []), [state, turn]);
  const sheets = useMemo(() => {
    const map = new Map<string, Sheet>();
    if (!turn) return map;
    turn.d.forEach((id, index) => {
      const sheet = readSheet(sheetRaws[index], turn);
      if (sheet) map.set(id, sheet);
    });
    return map;
  }, [sheetRaws, turn]);

  const myMember = members.find((member) => member.id === me.id) ?? null;
  const lobbyPlayers = useMemo(
    () => members.filter((member) => member.id === me.id || byId.get(member.id)?.activity === ACTIVITY).slice(0, MAX_PLAYERS),
    [byId, me.id, members],
  );
  const isPlayer = game !== null && game.players.some((player) => player.id === me.id);
  const myTeam: Team | -1 = game ? teamOf(game, me.id) : -1;
  const amDrawer = turn !== null && turn.d.includes(me.id) && (turn.phase === 'pick' || turn.phase === 'draw' || turn.phase === 'show');
  const myDrawer = game && turn ? drawerFor(game, turn, me.id) : null;
  const iCanGuess = game !== null && turn !== null && turn.phase === 'draw' && canGuess(game, turn, me.id) && myDrawer !== null;

  const isGm = warm && settled && [...here].sort()[0] === me.id;
  const amGm = useCallback((): boolean => {
    const now = Date.now();
    const alive = [me.id, ...[...heardRef.current].filter(([, at]) => now - at < ALIVE_MS).map(([id]) => id)];
    return alive.sort()[0] === me.id;
  }, [me.id]);

  const inputRef = useRef({ game, turn, score, sheets, members });
  useLayoutEffect(() => {
    inputRef.current = { game, turn, score, sheets, members };
  }, [game, members, score, sheets, turn]);
  const lastWriteRef = useRef({ key: '', at: 0 });
  const runReferee = useCallback((): void => {
    const input = inputRef.current;
    if (!input.game) return;
    const now = Date.now();
    const between = input.turn?.phase === 'show' && now >= input.turn.at + input.turn.ms;
    const active = between ? { ...input.game, ...settings, mode: input.game.mode, lang: settings.lang ?? input.game.lang } : input.game;
    const next = referee({ ...input, game: active, present, around, now });
    if (!next) return;
    const key = JSON.stringify([
      next.turn ? [next.turn.n, next.turn.phase] : null,
      next.game ? next.game.players.map((player) => player.id) : null,
    ]);
    const last = lastWriteRef.current;
    if (last.key === key && now - last.at < REWRITE_MS) return;
    lastWriteRef.current = { key, at: now };
    if (next.game) put(KEYS.game, gameValue(next.game));
    else if (
      between &&
      next.turn?.phase === 'pick' &&
      Object.keys(SETTING_KEYS).some((key) => active[key as keyof Settings] !== input.game?.[key as keyof Settings])
    )
      put(KEYS.game, gameValue(active));
    if (next.score) put(KEYS.score, scoreValue(next.score));
    if (next.turn) put(KEYS.turn, turnValue(next.turn));
  }, [around, present, put, settings]);
  useEffect(() => {
    if (!warm || !settled) return;
    const tick = (): void => {
      if (amGm()) runReferee();
    };
    const timer = window.setInterval(tick, REFEREE_TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [amGm, runReferee, settled, warm]);
  useEffect(() => {
    if (warm && settled && amGm()) runReferee();
  }, [amGm, runReferee, settled, warm, game, turn, sheets, members]);

  useEffect(() => {
    if (!settled || !myMember) return;
    if (myMember.n === me.name && myMember.c === me.color && myMember.a === me.avatar) return;
    put(memberKey(me.id), memberValue({ ...myMember, n: me.name, c: me.color, a: me.avatar }));
  }, [me.avatar, me.color, me.id, me.name, myMember, put, settled]);

  const rejoinedRef = useRef('');
  useEffect(() => {
    if (!settled || !game || !previousSession || isPlayer) return;
    if (!game.players.some((player) => player.id === previousSession) || present(previousSession)) return;
    if (turn?.phase === 'over' || rejoinedRef.current === game.id) return;
    rejoinedRef.current = game.id;
    put(
      memberKey(me.id),
      memberValue({
        n: me.name,
        c: me.color,
        a: me.avatar,
        at: myMember?.at ?? Date.now(),
        t: myMember?.t ?? null,
        j: null,
        was: previousSession,
      }),
    );
  }, [byId, game, isPlayer, me.avatar, me.color, me.id, me.name, myMember, present, previousSession, put, settled, turn?.phase]);

  const writeMember = useCallback(
    (patch: Partial<Omit<Member, 'id'>>): void => {
      const base = myMember ?? { n: me.name, c: me.color, a: me.avatar, at: Date.now(), t: null, j: null, was: null };
      put(memberKey(me.id), memberValue({ ...base, n: me.name, c: me.color, a: me.avatar, ...patch }));
    },
    [me.avatar, me.color, me.id, me.name, myMember, put],
  );

  const join = useCallback((): void => {
    if (settings.lang === null) put(SETTING_KEYS.lang, browserLang());
    writeMember({ at: myMember?.at ?? Date.now() });
  }, [myMember, put, settings.lang, writeMember]);
  const leave = useCallback((): void => {
    put(memberKey(me.id), null);
  }, [me.id, put]);
  const pickTeam = useCallback(
    (team: Team | null): void => {
      writeMember({ t: team });
    },
    [writeMember],
  );
  const joinGame = useCallback((): void => {
    if (!game) return;
    if (settings.lang === null) put(SETTING_KEYS.lang, browserLang());
    writeMember({ j: game.id });
  }, [game, put, settings.lang, writeMember]);

  const [starting, setStarting] = useState(false);
  const start = useCallback((): void => {
    if (starting || !myMember) return;
    const roster = lobbyPlayers;
    const mode = settings.mode;
    if (roster.length < MIN_PLAYERS[mode] || !roster.some((member) => member.id === me.id)) return;
    setStarting(true);
    const now = Date.now();
    const next = newGame({ id: randomId(), now, settings, lang: settings.lang ?? browserLang(), members: roster });
    const first = nextTurn({ game: next, present: () => true }, null, now);
    put(KEYS.game, gameValue(next));
    put(KEYS.score, scoreValue({ g: next.id, n: 0, p: {}, t: [0, 0], f: {}, w: {} }));
    if (first) put(KEYS.turn, turnValue(first));
    window.setTimeout(() => {
      setStarting(false);
    }, 600);
  }, [lobbyPlayers, me.id, myMember, put, settings, starting]);

  const endGame = useCallback((): void => {
    if (!turn || turn.phase === 'over' || !isPlayer) return;
    put(KEYS.turn, turnValue(endedByUser(turn, Date.now())));
  }, [isPlayer, put, turn]);

  const setSetting = useCallback(
    (key: keyof Settings, value: JsonValue): void => {
      put(SETTING_KEYS[key], value);
    },
    [put],
  );

  const [chatAll, setChat] = useState<ChatLine[]>([]);
  const addLine = useCallback((input: Omit<ChatLine, 'turn'>): void => {
    const current = inputRef.current.turn;
    const line: ChatLine = { ...input, turn: current ? `${current.g}:${current.n}` : '' };
    setChat((lines) => {
      const index = lines.findIndex((item) => item.key === line.key);
      if (index >= 0) {
        const next = [...lines];
        next[index] = { ...line, kind: lines[index]?.kind === 'mine' && line.kind === 'guess' ? 'mine' : line.kind };
        return next;
      }
      return [...lines, line].slice(-MAX_CHAT);
    });
  }, []);

  const turnKey = turn ? `${turn.g}:${turn.n}` : '';
  const chat = useMemo(() => chatAll.filter((line) => line.turn === turnKey), [chatAll, turnKey]);
  const [found, setFound] = useState<{ key: string; word: string | null; at: number } | null>(null);
  const mySolve = myDrawer ? sheets.get(myDrawer)?.ok[me.id] : undefined;
  const foundWord = found?.key === turnKey ? found.word : null;
  const iFound = foundWord !== null || mySolve !== undefined;

  const inkPhase = turn !== null && (turn.phase === 'draw' || turn.phase === 'show');
  const stores = useMemo(() => {
    const map = new Map<string, InkStore>();
    if (!turn || !inkPhase) return map;
    for (const drawer of turn.d) map.set(drawer, storeFor(roomId, turn.g, turn.n, drawer, drawer === me.id));
    return map;
  }, [inkPhase, me.id, roomId, turn]);
  const storeOf = useCallback(
    (g: string, n: number, drawer: string): InkStore => storeFor(roomId, g, n, drawer, drawer === me.id),
    [me.id, roomId],
  );

  const [revealedWords, setRevealedWords] = useState<ReadonlyMap<string, string>>(new Map());
  const [galleryAll, setGallery] = useState<GalleryItem[]>([]);
  const [recaps, setRecaps] = useState<{ turn: Turn; sheets: ReadonlyMap<string, Sheet>; game: Game; score: Score }[]>([]);
  const latestRecap = recaps.at(-1);
  if (
    turn?.phase === 'show' &&
    game &&
    score.n === turn.n &&
    (latestRecap?.turn.g !== turn.g || latestRecap.turn.n !== turn.n || latestRecap.sheets !== sheets)
  ) {
    setRecaps([...recaps.filter((item) => item.turn.g === turn.g && item.turn.n !== turn.n), { turn, sheets, game, score }]);
  }
  const [archiveError, setArchiveError] = useState(false);
  const gameId = game?.id ?? '';
  const gallery = useMemo(
    () =>
      galleryAll
        .filter((item) => item.key.startsWith(`${gameId}:`))
        .map((item) => (item.word ? item : { ...item, word: revealedWords.get(item.key) ?? null })),
    [galleryAll, gameId, revealedWords],
  );
  useEffect(() => {
    if (!turn || (turn.phase !== 'show' && turn.phase !== 'over')) return;
    const capture = (): void => {
      const latest = inputRef.current.sheets;
      for (const drawer of turn.d) {
        const key = `${turn.g}:${turn.n}:${drawer}`;
        const store = STORES.get(`${roomId}:${key}`);
        if (!store || store.isBlank()) continue;
        void saveDrawing(roomId, turn.g, turn.n, drawer, store.canvas).catch(() => setArchiveError(true));
        const word = latest.get(drawer)?.rv?.w ?? null;
        setGallery((current) => {
          const known = current.find((item) => item.key === key);
          if (known)
            return known.word === word || word === null ? current : current.map((item) => (item.key === key ? { ...item, word } : item));
          const thumb = store.thumb();
          return thumb
            ? [...current.filter((item) => item.key.startsWith(`${turn.g}:`)), { key, n: turn.n, drawer, thumb, word }]
            : current;
        });
      }
    };
    capture();
    const second = window.setTimeout(capture, 3500);
    return () => {
      window.clearTimeout(second);
    };
  }, [roomId, turn]);

  const [secret, setSecret] = useState<Secret | null>(() => {
    const stored = readSecret(roomId);
    return stored?.by === me.id ? stored : null;
  });
  const secretRef = useRef<Secret | null>(secret);
  const [choices, setChoices] = useState<{ key: string; list: Choice[] } | null>(null);
  const usedRef = useRef(new Set<string>());
  const pickSeenRef = useRef<{ key: string; at: number } | null>(null);
  const drawStartRef = useRef<{ key: string; at: number } | null>(null);
  const pendingRef = useRef<{ g: string; n: number; ops: WireOp[] } | null>(null);
  const hintOrderRef = useRef<{ key: string; slots: number[] } | null>(null);
  const shareAckRef = useRef<string | null>(null);
  const judgeGapRef = useRef(new Map<string, number>());

  const mySecret = secret && turn && secret.g === turn.g && secret.n === turn.n ? secret : null;
  const mySheet = turn ? (sheets.get(me.id) ?? null) : null;

  const publishSheet = useCallback(
    (next: Sheet): void => {
      put(sheetKey(me.id), sheetValue(next));
    },
    [me.id, put],
  );

  const lockWord = useCallback(
    async (choice: Choice, go: boolean): Promise<void> => {
      const current = inputRef.current.turn;
      if (!current || !current.d.includes(me.id)) return;
      const salt = newSalt();
      const h = await commitment(current.g, current.n, salt, choice.w);
      const latest = inputRef.current.turn;
      if (!latest || latest.g !== current.g || latest.n !== current.n || latest.phase !== 'pick') return;
      const value: Secret = { by: me.id, g: current.g, n: current.n, w: choice.w, s: salt, h, c: choice.c, l: choice.l };
      secretRef.current = value;
      setSecret(value);
      writeSecret(roomId, value);
      publishSheet({
        g: current.g,
        n: current.n,
        h,
        p: pattern(choice.w),
        c: choice.c,
        l: choice.l,
        go,
        k: {},
        ok: {},
        times: {},
        dp: 0,
        x: 0,
        rv: null,
      });
    },
    [me.id, publishSheet, roomId],
  );

  useEffect(() => {
    if (!game || !turn || turn.phase !== 'pick' || !turn.d.includes(me.id)) return;
    const key = turnKey;
    if (pickSeenRef.current?.key !== key) pickSeenRef.current = { key, at: Date.now() };
    if (mySecret || (secretRef.current?.g === turn.g && secretRef.current.n === turn.n)) return;
    const pool = (category: Category, level: Level): readonly string[] => wordsFor(game.lang, category, level, game.theme);
    if (choices?.key === key) return;
    const allPlay = turn.team === -1;
    if (game.mode === 'teams' && allPlay && turn.d[0] !== me.id) return;
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      if (game.mode === 'ffa') {
        setChoices({ key, list: wordOptions({ lang: game.lang, used: usedRef.current, pool, levels: LEVELS }) });
        return;
      }
      const category = allPlay
        ? (shuffled(['object', 'action', 'place', 'person'] as Category[])[0] ?? 'object')
        : ((turn.sq as Category | null) ?? 'object');
      const option = wordOptions({
        lang: game.lang,
        used: usedRef.current,
        pool,
        categories: [category],
        levels: [levelForTeams(Math.random())],
      })[0];
      if (!option) return;
      setChoices({ key, list: [option] });
      void lockWord(option, false);
    });
    return () => {
      live = false;
    };
  }, [choices, game, lockWord, me.id, mySecret, turn, turnKey]);

  useEffect(() => {
    if (!game || !turn || turn.phase !== 'pick' || game.mode !== 'ffa' || !turn.d.includes(me.id) || mySecret) return;
    const list = choices?.key === turnKey ? choices.list : null;
    if (!list) return;
    const seen = pickSeenRef.current?.at ?? Date.now();
    const timer = window.setTimeout(
      () => {
        const fallback = list[1] ?? list[0];
        const locked = secretRef.current?.g === turn.g && secretRef.current.n === turn.n;
        if (fallback && !locked) void lockWord(fallback, true);
      },
      Math.max(0, seen + PICK_MS - 400 - Date.now()),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [choices, game, lockWord, me.id, mySecret, turn, turnKey]);

  const choose = useCallback(
    (index: number): void => {
      const list = choices?.key === turnKey ? choices.list : null;
      const option = list?.[index];
      if (!option || mySecret) return;
      void lockWord(option, true);
    },
    [choices, lockWord, mySecret, turnKey],
  );

  const goDraw = useCallback((): void => {
    if (!mySheet || mySheet.go) return;
    publishSheet({ ...mySheet, go: true });
  }, [mySheet, publishSheet]);

  useEffect(() => {
    if (!game || !turn || turn.phase !== 'pick' || turn.team !== -1 || game.mode !== 'teams') return;
    if (turn.d[0] !== me.id || !mySecret) return;
    const partner = turn.d[1];
    if (!partner) return;
    const key = turnKey;
    const push = (): void => {
      if (shareAckRef.current === key) return;
      send({ t: 'share', g: turn.g, n: turn.n, w: mySecret.w, c: mySecret.c, l: mySecret.l }, partner);
    };
    push();
    const timer = window.setInterval(push, SHARE_RETRY_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [game, me.id, mySecret, send, turn, turnKey]);

  useEffect(() => {
    if (!turn || turn.phase !== 'draw' || !turn.d.includes(me.id)) return;
    if (drawStartRef.current?.key !== turnKey)
      drawStartRef.current = { key: turnKey, at: performance.now() - Math.max(0, Math.min(turn.ms, Date.now() - turn.at)) };
  }, [me.id, turn, turnKey]);

  const flushInk = useCallback((): void => {
    const pending = pendingRef.current;
    if (!pending || pending.ops.length === 0) return;
    let batch: WireOp[] = [];
    let size = 0;
    const out: WireOp[][] = [];
    for (const op of pending.ops) {
      const length = JSON.stringify(op).length;
      if (size + length > MAX_INK_CHARS && batch.length > 0) {
        out.push(batch);
        batch = [];
        size = 0;
      }
      batch.push(op);
      size += length;
    }
    if (batch.length > 0) out.push(batch);
    pendingRef.current = { ...pending, ops: [] };
    const store = storeOf(pending.g, pending.n, me.id);
    for (const ops of out) {
      store.sent += 1;
      send({ t: 'ink', g: pending.g, n: pending.n, d: me.id, q: store.sent, o: ops });
    }
  }, [me.id, send, storeOf]);
  useEffect(() => {
    if (!amDrawer || turn?.phase !== 'draw') return;
    const timer = window.setInterval(flushInk, INK_FLUSH_MS);
    return () => {
      window.clearInterval(timer);
      flushInk();
    };
  }, [amDrawer, flushInk, turn?.phase]);

  const draw = useCallback(
    (ops: WireOp[]): void => {
      const current = inputRef.current.turn;
      if (!current || current.phase !== 'draw' || !current.d.includes(me.id)) return;
      const store = storeOf(current.g, current.n, me.id);
      store.apply(ops);
      const pending = pendingRef.current;
      if (pending?.g === current.g && pending.n === current.n) pending.ops.push(...ops);
      else pendingRef.current = { g: current.g, n: current.n, ops: [...ops] };
    },
    [me.id, storeOf],
  );

  const myStore = turn && amDrawer && inkPhase ? (stores.get(me.id) ?? null) : null;

  useEffect(() => {
    if (!game || !turn || turn.phase !== 'draw' || !mySecret || !mySheet || !game.hints) return;
    const word = mySecret.w;
    const total = hintCount(word);
    if (total === 0) return;
    const letters = puzzleLetters(word);
    if (hintOrderRef.current?.key !== turnKey) hintOrderRef.current = { key: turnKey, slots: shuffled(letterSlots(word)) };
    const tick = (): void => {
      const start = drawStartRef.current;
      const sheet = readSheet(stateRef.current[sheetKey(me.id)], inputRef.current.turn);
      if (!start || start.key !== turnKey || !sheet) return;
      const due = hintsDue(performance.now() - start.at, turn.ms, total);
      const shown = Object.keys(sheet.k).length;
      if (due <= shown) return;
      const slot = hintOrderRef.current?.slots.find((index) => !(String(index) in sheet.k));
      if (slot === undefined) return;
      publishSheet({ ...sheet, k: { ...sheet.k, [String(slot)]: letters[slot] ?? '' } });
    };
    const timer = window.setInterval(tick, 400);
    return () => {
      window.clearInterval(timer);
    };
  }, [game, me.id, mySecret, mySheet, publishSheet, turn, turnKey]);

  useEffect(() => {
    if (!game || !turn || turn.phase !== 'draw' || !mySecret || !mySheet) return;
    const seated = (id: string): boolean => game.players.some((player) => player.id === id);
    const moved = members.filter(
      (member) =>
        member.was !== null &&
        sameOwner(member.id, member.was) &&
        member.was in mySheet.ok &&
        !(member.id in mySheet.ok) &&
        seated(member.id) &&
        !seated(member.was),
    );
    if (moved.length === 0) return;
    const ok = { ...mySheet.ok };
    for (const member of moved) {
      const was = member.was ?? '';
      ok[member.id] = ok[was] ?? 0;
      delete ok[was];
      send({ t: 'verdict', g: turn.g, n: turn.n, k: 'again', v: 'ok', w: mySecret.w, s: mySecret.s, again: true }, member.id);
    }
    publishSheet({ ...mySheet, ok });
  }, [game, members, mySecret, mySheet, publishSheet, send, turn]);

  const revealMine = useCallback(
    (leaving: boolean): boolean => {
      const current = inputRef.current.turn;
      const value = secretRef.current;
      if (!current || !value || value.g !== current.g || value.n !== current.n) return false;
      const sheet = readSheet(stateRef.current[sheetKey(me.id)], current);
      if (!sheet || sheet.rv) return false;
      if (leaving) send({ t: 'rv', g: value.g, n: value.n, w: value.w, s: value.s });
      publishSheet({ ...sheet, rv: { w: value.w, s: value.s } });
      return true;
    },
    [me.id, publishSheet, send],
  );

  useEffect(() => {
    if (!turn || !mySecret || (turn.phase !== 'show' && turn.phase !== 'over')) return;
    usedRef.current.add(canonical(mySecret.w));
    revealMine(false);
  }, [mySecret, revealMine, turn]);

  const revealRef = useRef(revealMine);
  useLayoutEffect(() => {
    revealRef.current = revealMine;
  }, [revealMine]);
  const sendRef = useRef(send);
  useLayoutEffect(() => {
    sendRef.current = send;
  }, [send]);
  useEffect(() => {
    cancelExit(me.id, 'croquis');
    MOUNTED.set(roomId, (MOUNTED.get(roomId) ?? 0) + 1);
    const early = (): void => {
      revealRef.current(true);
      sendRef.current({ t: 'bye' });
    };
    window.addEventListener('beforeunload', early, true);
    window.addEventListener('pagehide', early, true);
    return () => {
      window.removeEventListener('beforeunload', early, true);
      window.removeEventListener('pagehide', early, true);
      MOUNTED.set(roomId, (MOUNTED.get(roomId) ?? 1) - 1);
      const reveal = revealRef.current;
      scheduleExit(me.id, 'croquis', UNMOUNT_REVEAL_MS, () => {
        if ((MOUNTED.get(roomId) ?? 0) === 0) reveal(true);
      });
    };
  }, [me.id, roomId]);

  const [known, setKnown] = useState<ReadonlyMap<string, { w: string; s: string; h: string }>>(new Map());
  const learn = useCallback((g: string, n: number, drawer: string, w: string, s: string): void => {
    const sheet = readSheet(stateRef.current[sheetKey(drawer)], inputRef.current.turn);
    if (!sheet || sheet.g !== g || sheet.n !== n || w.length > 60 || s.length > 64) return;
    void commitment(g, n, s, w).then((h) => {
      if (h !== sheet.h) return;
      setKnown((current) => new Map(current).set(`${g}:${n}:${drawer}`, { w, s, h }));
    });
  }, []);
  useEffect(() => {
    if (!turn || turn.phase !== 'show') return;
    const waiting = turn.d.filter((drawer) => {
      const sheet = sheets.get(drawer);
      const secret = known.get(`${turn.g}:${turn.n}:${drawer}`);
      return sheet !== undefined && !sheet.rv && secret !== undefined && secret.h === sheet.h;
    });
    if (waiting.length === 0) return;
    const timer = window.setTimeout(
      () => {
        const current = inputRef.current.turn;
        if (!current || current.g !== turn.g || current.n !== turn.n || current.phase !== 'show') return;
        for (const drawer of waiting) {
          const sheet = readSheet(stateRef.current[sheetKey(drawer)], current);
          const secret = known.get(`${turn.g}:${turn.n}:${drawer}`);
          if (sheet && !sheet.rv && secret && secret.h === sheet.h)
            put(sheetKey(drawer), sheetValue({ ...sheet, rv: { w: secret.w, s: secret.s } }));
        }
      },
      amGm() ? PUBLISH_GM_MS : PUBLISH_BACKUP_MS + Math.floor(Math.random() * 1200),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [amGm, known, put, sheets, turn]);

  const oldRevealRef = useRef('');
  useEffect(() => {
    if (!settled || !previousSession || !turn || turn.phase !== 'show') return;
    const stored = readSecret(roomId);
    if (!stored || stored.g !== turn.g || stored.n !== turn.n || !turn.d.includes(previousSession)) return;
    const key = `${turn.g}:${turn.n}`;
    if (oldRevealRef.current === key) return;
    const sheet = readSheet(stateRef.current[sheetKey(previousSession)], turn);
    if (!sheet || sheet.rv || sheet.h !== stored.h) return;
    oldRevealRef.current = key;
    put(sheetKey(previousSession), sheetValue({ ...sheet, rv: { w: stored.w, s: stored.s } }));
  }, [previousSession, put, roomId, settled, turn]);

  const escrowRef = useRef<{
    key: string;
    e: string;
    shares: Map<string, { i: number; x: string }>;
    acked: Set<string>;
    tries: number;
  } | null>(null);
  const heldRef = useRef(new Map<string, { e: string; i: number; of: number; x: string }>());
  const openedRef = useRef(new Map<string, Map<number, string>>());
  useEffect(() => {
    if (!game || !turn || turn.phase !== 'draw' || !mySecret || !turn.d.includes(me.id)) return;
    if (escrowRef.current?.key !== turnKey) {
      const holders = game.players.map((player) => player.id).filter((id) => !turn.d.includes(id) && present(id));
      const parts = splitSecret(JSON.stringify({ w: mySecret.w, s: mySecret.s }), holders.length);
      escrowRef.current = {
        key: turnKey,
        e: randomId(),
        shares: new Map(parts ? holders.map((id, index) => [id, { i: index, x: parts[index] ?? '' }]) : []),
        acked: new Set(),
        tries: 0,
      };
    }
    const escrow = escrowRef.current;
    if (escrow.shares.size === 0) return;
    const sheet = readSheet(stateRef.current[sheetKey(me.id)], turn);
    if (sheet && sheet.x !== escrow.shares.size) publishSheet({ ...sheet, x: escrow.shares.size });
    const push = (): void => {
      if (escrow.tries >= ESCROW_TRIES) return;
      escrow.tries += 1;
      for (const [id, share] of escrow.shares)
        if (!escrow.acked.has(id))
          send({ t: 'esc', g: turn.g, n: turn.n, e: escrow.e, i: share.i, of: escrow.shares.size, x: share.x }, id);
    };
    push();
    const timer = window.setInterval(push, ESCROW_RESEND_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [game, me.id, mySecret, present, publishSheet, send, turn, turnKey]);
  const openShares = useCallback(
    (g: string, n: number, drawer: string, e: string, i: number, of: number, x: string): void => {
      const key = `${g}:${n}:${drawer}:${e}`;
      const parts = openedRef.current.get(key) ?? new Map<number, string>();
      parts.set(i, x);
      openedRef.current.set(key, parts);
      if (parts.size !== of) return;
      const text = joinSecret([...parts.values()]);
      if (!text) return;
      try {
        const value = JSON.parse(text) as { w?: unknown; s?: unknown };
        if (typeof value.w === 'string' && typeof value.s === 'string') learn(g, n, drawer, value.w, value.s);
      } catch {
        return;
      }
    },
    [learn],
  );
  useEffect(() => {
    if (!turn || turn.phase !== 'show') return;
    const mine = turn.d.flatMap((drawer) => {
      const share = heldRef.current.get(`${turn.g}:${turn.n}:${drawer}`);
      const sheet = sheets.get(drawer);
      return share && sheet && !sheet.rv && (turn.why === 'left' || !present(drawer)) ? [{ drawer, share }] : [];
    });
    if (mine.length === 0) return;
    const timer = window.setTimeout(() => {
      for (const { drawer, share } of mine) {
        const sheet = readSheet(stateRef.current[sheetKey(drawer)], inputRef.current.turn);
        if (!sheet || sheet.rv) continue;
        send({ t: 'open', g: turn.g, n: turn.n, d: drawer, e: share.e, i: share.i, of: share.of, x: share.x });
        openShares(turn.g, turn.n, drawer, share.e, share.i, share.of, share.x);
      }
    }, ESCROW_OPEN_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [openShares, present, send, sheets, turn]);

  const [verified, setVerified] = useState(new Map<string, boolean>());
  useEffect(() => {
    if (!turn) return;
    for (const [drawer, sheet] of sheets) {
      if (!sheet.rv) continue;
      const key = `${sheet.g}:${sheet.n}:${drawer}:${sheet.h}`;
      if (verified.has(key)) continue;
      const rv = sheet.rv;
      void commitment(sheet.g, sheet.n, rv.s, rv.w).then((h) => {
        setVerified((current) => new Map(current).set(key, h === sheet.h));
        if (h === sheet.h) setRevealedWords((current) => new Map(current).set(`${sheet.g}:${sheet.n}:${drawer}`, rv.w));
      });
    }
  }, [sheets, turn, verified]);
  const mayReveal = useCallback(
    (drawer: string): boolean => {
      const sheet = sheets.get(drawer);
      if (!sheet || !turn) return false;
      return sheet.x >= 2 || Object.keys(sheet.ok).length > 0 || byId.has(drawer) || heldRef.current.has(`${turn.g}:${turn.n}:${drawer}`);
    },
    [byId, sheets, turn],
  );
  const revealFor = useCallback(
    (drawer: string): Reveal | null => {
      const sheet = sheets.get(drawer);
      if (!sheet) return null;
      if (sheet.rv) return { word: sheet.rv.w, verified: verified.get(`${sheet.g}:${sheet.n}:${drawer}:${sheet.h}`) ?? null };
      const secret = known.get(`${sheet.g}:${sheet.n}:${drawer}`);
      return secret && secret.h === sheet.h ? { word: secret.w, verified: true } : null;
    },
    [known, sheets, verified],
  );
  useEffect(() => {
    for (const sheet of sheets.values()) if (sheet.rv) usedRef.current.add(canonical(sheet.rv.w));
  }, [sheets]);

  const lastGuessRef = useRef(0);
  const guess = useCallback(
    (raw: string): boolean => {
      const text = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_GUESS_LENGTH);
      if (text === '' || !game || !turn || turn.phase !== 'draw' || !myDrawer) return false;
      const now = Date.now();
      if (now - lastGuessRef.current < GUESS_GAP_MS) return false;
      lastGuessRef.current = now;
      const key = randomId();
      if (iFound) {
        const sheet = sheets.get(myDrawer);
        const team = teamOf(game, me.id);
        const solvers = Object.keys(sheet?.ok ?? {}).filter((id) => id !== me.id && (game.mode === 'ffa' || teamOf(game, id) === team));
        const drawers = turn.d.filter((id) => id !== me.id && (game.mode === 'ffa' || teamOf(game, id) === team));
        for (const id of new Set([...solvers, ...drawers])) send({ t: 'fchat', g: turn.g, n: turn.n, x: text, k: key }, id);
        addLine({ key, kind: 'found', who: me.id, text, pending: false });
        return true;
      }
      if (!canGuess(game, turn, me.id)) return false;
      addLine({ key, kind: 'mine', who: me.id, text, pending: true });
      send({ t: 'guess', g: turn.g, n: turn.n, x: text, k: key }, myDrawer);
      playSound('send');
      return true;
    },
    [addLine, game, iFound, me.id, myDrawer, send, sheets, turn],
  );

  const drawerChat = useCallback(
    (raw: string): boolean => {
      const text = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_GUESS_LENGTH);
      if (text === '' || !game || !turn || !mySheet) return false;
      const team = teamOf(game, me.id);
      const solvers = Object.keys(mySheet.ok).filter((id) => game.mode === 'ffa' || teamOf(game, id) === team);
      if (solvers.length === 0) return false;
      const key = randomId();
      for (const id of solvers) send({ t: 'fchat', g: turn.g, n: turn.n, x: text, k: key }, id);
      addLine({ key, kind: 'found', who: me.id, text, pending: false });
      return true;
    },
    [addLine, game, me.id, mySheet, send, turn],
  );

  const say = useCallback(
    (raw: string): boolean => {
      const text = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_GUESS_LENGTH);
      if (text === '' || !game || !turn) return false;
      if (turn.phase === 'draw' && (turn.d.includes(me.id) || canGuess(game, turn, me.id))) return false;
      const key = randomId();
      send({ t: 'say', g: turn.g, n: turn.n, x: text, k: key });
      addLine({ key, kind: 'say', who: me.id, text, pending: false });
      return true;
    },
    [addLine, game, me.id, send, turn],
  );

  const needAtRef = useRef(new Map<string, number>());
  const needTriesRef = useRef(new Map<string, number>());
  const requestSnap = useCallback(
    (drawer: string): void => {
      const current = inputRef.current.turn;
      if (!current) return;
      const key = `${current.g}:${current.n}:${drawer}`;
      const now = Date.now();
      if (now - (needAtRef.current.get(key) ?? 0) < 700) return;
      needAtRef.current.set(key, now);
      const tries = (needTriesRef.current.get(key) ?? 0) + 1;
      needTriesRef.current.set(key, tries);
      send({ t: 'need', g: current.g, n: current.n, d: drawer, k: tries });
    },
    [send],
  );
  const stateLines = useRef<ChatLine[]>([]);
  useLayoutEffect(() => {
    stateLines.current = chatAll;
  }, [chatAll]);
  const handlerRef = useRef<(body: JsonValue, from: string) => void>(() => undefined);
  useLayoutEffect(() => {
    handlerRef.current = (raw: JsonValue, from: string): void => {
      if (!isBody(raw) || typeof raw.t !== 'string') return;
      const current = inputRef.current.turn;
      const currentGame = inputRef.current.game;
      if (!current || !currentGame || raw.g !== current.g) return;
      const sameTurn = raw.n === current.n;
      switch (raw.t) {
        case 'ink': {
          if (!sameTurn || !current.d.includes(from) || raw.d !== from || from === me.id || typeof raw.q !== 'number') return;
          const ops = readWire(raw.o);
          if (!ops) return;
          const store = storeOf(current.g, current.n, from);
          if (store.receive(raw.q, ops) === 'gap') requestSnap(from);
          return;
        }
        case 'snap': {
          if (!sameTurn || typeof raw.d !== 'string' || !current.d.includes(raw.d) || raw.d === me.id || from === me.id) return;
          if (from !== raw.d && (needTriesRef.current.get(`${current.g}:${current.n}:${raw.d}`) ?? 0) < 2) return;
          if (
            typeof raw.q !== 'number' ||
            typeof raw.id !== 'string' ||
            typeof raw.i !== 'number' ||
            typeof raw.of !== 'number' ||
            raw.of < 1 ||
            raw.of > 64
          )
            return;
          const ops = readWire(raw.o);
          if (!ops) return;
          const store = storeOf(current.g, current.n, raw.d);
          if (!store.receiveSnap(`${from}:${raw.id}`, raw.q, raw.i, raw.of, ops) && store.needsSnapshot()) requestSnap(raw.d);
          return;
        }
        case 'need': {
          if (!sameTurn || typeof raw.d !== 'string' || !current.d.includes(raw.d) || from === raw.d) return;
          if (current.phase !== 'draw' && current.phase !== 'show') return;
          const target = raw.d;
          const mine = target === me.id;
          if (!mine && (typeof raw.k !== 'number' || raw.k < 2)) return;
          if (mine) flushInk();
          const store = STORES.get(`${roomId}:${current.g}:${current.n}:${target}`);
          if (!store || (!mine && !store.synced)) return;
          const chunks = store.snapshot();
          const id = randomId();
          chunks.forEach((ops, index) => {
            send(
              {
                t: 'snap',
                g: current.g,
                n: current.n,
                d: target,
                q: mine ? store.sent : store.seq,
                id,
                i: index,
                of: chunks.length,
                o: ops,
              },
              from,
            );
          });
          return;
        }
        case 'guess': {
          if (!sameTurn || current.phase !== 'draw' || typeof raw.x !== 'string' || typeof raw.k !== 'string' || raw.k.length > 24) return;
          if (!current.d.includes(me.id) || drawerFor(currentGame, current, from) !== me.id || !canGuess(currentGame, current, from))
            return;
          const value = secretRef.current;
          const start = drawStartRef.current;
          const sheet = readSheet(stateRef.current[sheetKey(me.id)], current);
          if (!value || value.g !== current.g || value.n !== current.n || !sheet || !start || start.key !== `${current.g}:${current.n}`)
            return;
          if (from in sheet.ok) return;
          const now = performance.now();
          if (now - (judgeGapRef.current.get(from) ?? 0) < JUDGE_GAP_MS) return;
          judgeGapRef.current.set(from, now);
          const text = raw.x.slice(0, MAX_GUESS_LENGTH);
          const verdict = judge(text, value.w, vocabOf(currentGame.lang));
          if (verdict === 'ok') {
            const elapsed = Math.max(0, Math.round(now - start.at));
            if (elapsed >= current.ms) return;
            const ffa = currentGame.mode === 'ffa';
            publishSheet({
              ...sheet,
              ok: { ...sheet.ok, [from]: ffa ? guessPoints(elapsed, current.ms, value.l) : elapsed },
              times: { ...sheet.times, [from]: elapsed },
              dp: ffa ? drawerPoints(1, value.l) : 0,
            });
            send({ t: 'verdict', g: current.g, n: current.n, k: raw.k, v: 'ok', w: value.w, s: value.s }, from);
            send({ t: 'hit', g: current.g, n: current.n, id: from });
            addLine({ key: `hit:${current.n}:${from}`, kind: 'hit', who: from, text: '', pending: false });
            playSound('other');
            return;
          }
          send({ t: 'verdict', g: current.g, n: current.n, k: raw.k, v: verdict }, from);
          addLine({ key: raw.k, kind: 'guess', who: from, text, pending: false });
          if (verdict === 'close' || mentions(text, value.w)) return;
          const line = { t: 'chat', g: current.g, n: current.n, id: from, x: text, k: raw.k };
          const team = teamOf(currentGame, from);
          if (currentGame.mode === 'ffa' || current.team !== -1 || team === -1) {
            send(line);
            return;
          }
          for (const person of peopleRef.current)
            if (!person.isMe && teamOf(currentGame, person.id) !== (team === 0 ? 1 : 0)) send(line, person.id);
          return;
        }
        case 'verdict': {
          if (!sameTurn || from !== drawerFor(currentGame, current, me.id) || typeof raw.k !== 'string') return;
          if (raw.v === 'ok' && typeof raw.w === 'string') {
            const again = raw.again === true;
            setFound({ key: `${current.g}:${current.n}`, word: raw.w.slice(0, 60), at: again ? 0 : Date.now() });
            if (typeof raw.s === 'string') learn(current.g, current.n, from, raw.w, raw.s);
            setChat((lines) => lines.filter((line) => line.key !== raw.k));
            addLine({ key: `hit:${current.n}:${me.id}`, kind: 'hit', who: me.id, text: raw.w.slice(0, 60), pending: false });
            if (!again) playOnce(`ok:${current.g}:${current.n}`, 'correct', 30);
          } else {
            setChat((lines) => lines.map((line) => (line.key === raw.k ? { ...line, pending: false } : line)));
            if (raw.v === 'close') {
              const line = stateLines.current.find((item) => item.key === raw.k);
              addLine({ key: `close:${raw.k}`, kind: 'close', who: me.id, text: line?.text ?? '', pending: false });
              playSound('close');
            }
          }
          return;
        }
        case 'chat': {
          if (
            !sameTurn ||
            !current.d.includes(from) ||
            typeof raw.id !== 'string' ||
            typeof raw.x !== 'string' ||
            typeof raw.k !== 'string'
          )
            return;
          if (raw.id === me.id) {
            setChat((lines) => lines.map((line) => (line.key === raw.k ? { ...line, pending: false } : line)));
            return;
          }
          addLine({ key: raw.k.slice(0, 24), kind: 'guess', who: raw.id, text: raw.x.slice(0, MAX_GUESS_LENGTH), pending: false });
          return;
        }
        case 'hit': {
          if (!sameTurn || !current.d.includes(from) || typeof raw.id !== 'string' || raw.id === me.id) return;
          addLine({ key: `hit:${current.n}:${raw.id}`, kind: 'hit', who: raw.id, text: '', pending: false });
          playSound('other');
          return;
        }
        case 'fchat': {
          if (!sameTurn || typeof raw.x !== 'string' || typeof raw.k !== 'string') return;
          const sheetsNow = inputRef.current.sheets;
          const allowed = current.d.includes(from) || [...sheetsNow.values()].some((sheet) => from in sheet.ok);
          const mine = current.d.includes(me.id) || [...sheetsNow.values()].some((sheet) => me.id in sheet.ok);
          if (!allowed || !mine) return;
          addLine({ key: raw.k.slice(0, 24), kind: 'found', who: from, text: raw.x.slice(0, MAX_GUESS_LENGTH), pending: false });
          return;
        }
        case 'say': {
          if (!sameTurn || typeof raw.x !== 'string' || typeof raw.k !== 'string') return;
          if (current.phase === 'draw' && (current.d.includes(from) || canGuess(currentGame, current, from))) return;
          addLine({ key: raw.k.slice(0, 24), kind: 'say', who: from, text: raw.x.slice(0, MAX_GUESS_LENGTH), pending: false });
          return;
        }
        case 'share': {
          if (!sameTurn || current.phase !== 'pick' || current.team !== -1 || current.d[0] !== from || current.d[1] !== me.id) return;
          if (typeof raw.w !== 'string' || raw.w.length > 60 || typeof raw.c !== 'string' || typeof raw.l !== 'number') return;
          send({ t: 'got', g: current.g, n: current.n }, from);
          if (secretRef.current?.g === current.g && secretRef.current.n === current.n) return;
          const category = (['object', 'action', 'place', 'person'] as const).find((item) => item === raw.c) ?? 'object';
          const level: Level = raw.l === 0 || raw.l === 2 || raw.l === 3 ? raw.l : 1;
          void lockWord({ w: raw.w, c: category, l: level }, false);
          return;
        }
        case 'rv': {
          if (!sameTurn || !current.d.includes(from) || typeof raw.w !== 'string' || typeof raw.s !== 'string') return;
          learn(current.g, current.n, from, raw.w, raw.s);
          return;
        }
        case 'esc': {
          if (
            !sameTurn ||
            (current.phase !== 'pick' && current.phase !== 'draw') ||
            !current.d.includes(from) ||
            from === me.id ||
            current.d.includes(me.id)
          )
            return;
          if (typeof raw.e !== 'string' || raw.e.length > 24 || typeof raw.i !== 'number' || typeof raw.of !== 'number' || !isShare(raw.x))
            return;
          if (!Number.isInteger(raw.i) || !Number.isInteger(raw.of) || raw.of < 2 || raw.of > MAX_PLAYERS || raw.i < 0 || raw.i >= raw.of)
            return;
          heldRef.current.set(`${current.g}:${current.n}:${from}`, { e: raw.e, i: raw.i, of: raw.of, x: raw.x });
          send({ t: 'esc-ok', g: current.g, n: current.n, e: raw.e }, from);
          return;
        }
        case 'esc-ok': {
          const escrow = escrowRef.current;
          if (!sameTurn || !escrow || escrow.key !== `${current.g}:${current.n}` || raw.e !== escrow.e) return;
          escrow.acked.add(from);
          return;
        }
        case 'open': {
          if (
            !sameTurn ||
            (current.phase !== 'show' && current.phase !== 'over') ||
            typeof raw.d !== 'string' ||
            !current.d.includes(raw.d)
          )
            return;
          if (typeof raw.e !== 'string' || raw.e.length > 24 || typeof raw.i !== 'number' || typeof raw.of !== 'number' || !isShare(raw.x))
            return;
          if (!Number.isInteger(raw.i) || !Number.isInteger(raw.of) || raw.of < 2 || raw.of > MAX_PLAYERS || raw.i < 0 || raw.i >= raw.of)
            return;
          openShares(current.g, current.n, raw.d, raw.e, raw.i, raw.of, raw.x);
          return;
        }
        case 'got': {
          if (!sameTurn || current.d[0] !== me.id || current.d[1] !== from) return;
          shareAckRef.current = `${current.g}:${current.n}`;
          return;
        }
        default:
          return;
      }
    };
  });

  const rxRef = useRef<string[]>([]);
  useEffect(() => {
    const unsubscribe = subscribe((body, from) => {
      if (import.meta.env.DEV) rxRef.current = [...rxRef.current, JSON.stringify(body)].slice(-MAX_RX_LOG);
      if (isBody(body) && body.t === 'bye') heardRef.current.delete(from);
      else heardRef.current.set(from, Date.now());
      handlerRef.current(body, from);
    });
    return unsubscribe;
  }, [subscribe]);

  useEffect(() => {
    if (!turn || !inkPhase) return;
    const check = (): void => {
      for (const drawer of turn.d) {
        if (drawer === me.id) continue;
        const store = STORES.get(`${roomId}:${turn.g}:${turn.n}:${drawer}`);
        if (store?.needsSnapshot()) requestSnap(drawer);
      }
    };
    const first = window.setTimeout(check, 350);
    const timer = window.setInterval(check, NEED_RETRY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [inkPhase, me.id, requestSnap, roomId, turn]);

  const traceRef = useRef<string[]>([]);
  const phaseSeenRef = useRef('');
  useEffect(() => {
    if (!turn) return;
    const seen = `${turnKey}:${turn.phase}`;
    if (phaseSeenRef.current === seen) return;
    phaseSeenRef.current = seen;
    if (import.meta.env.DEV)
      traceRef.current = [
        ...traceRef.current,
        `${turn.n}:${turn.phase}:${turn.d.map((id) => id.slice(0, 4)).join('+')}@${String(Date.now() % 100000)}`,
      ].slice(-30);
    if (turn.phase === 'pick') {
      if (turn.d.includes(me.id)) playOnce(`turn:${turnKey}`, 'myTurn', 60);
      else playOnce(`turn:${turnKey}`, game?.mode === 'teams' ? 'spin' : 'turn');
    } else if (turn.phase === 'draw') {
      playOnce(`go:${turnKey}`, 'go');
    } else if (turn.phase === 'show') {
      playOnce(`show:${turnKey}`, turn.why === 'time' || turn.why === 'left' || turn.why === 'idle' ? 'time' : 'allFound');
    } else {
      playOnce(`over:${turn.g}`, 'win');
    }
  }, [game?.mode, me.id, turn, turnKey]);

  useEffect(() => {
    if (!turn || turn.phase !== 'draw') return;
    const timer = window.setInterval(() => {
      const left = Math.ceil((turn.at + turn.ms - Date.now()) / 1000);
      if (left > 0 && left <= 10) playOnce(`tick:${turnKey}:${left}`, 'tick');
    }, 200);
    return () => {
      window.clearInterval(timer);
    };
  }, [turn, turnKey]);

  const patternFor = useCallback((drawer: string): string => shownPattern(sheets.get(drawer) ?? null), [sheets]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __croquis?: Record<string, unknown> };
    hook.__croquis = {
      me: me.id,
      name: me.name,
      gm: isGm,
      settled,
      game: game?.id ?? null,
      mode: game?.mode ?? null,
      players: game?.players.map((player) => ({ id: player.id, n: player.n, t: player.t })) ?? [],
      lobby: lobbyPlayers.length,
      phase: turn?.phase ?? null,
      n: turn?.n ?? 0,
      r: turn?.r ?? 0,
      why: turn?.why ?? null,
      drawers: turn?.d ?? [],
      team: turn?.team ?? -1,
      sq: turn?.sq ?? null,
      amDrawer,
      word: mySecret?.w ?? null,
      choices: choices?.key === turnKey ? choices.list.map((item) => item.w) : [],
      pattern: myDrawer ? patternFor(myDrawer) : '',
      found: iFound,
      foundWord,
      canGuess: iCanGuess,
      score: score.p,
      teams: score.t,
      solved: turn ? Object.fromEntries([...sheets].map(([id, sheet]) => [id, Object.keys(sheet.ok)])) : {},
      revealed: turn ? Object.fromEntries([...sheets].map(([id]) => [id, revealFor(id)])) : {},
      synced: Object.fromEntries([...stores].map(([id, store]) => [id, store.synced])),
      ink: Object.fromEntries([...stores].map(([id, store]) => [id, store.ops.length])),
      inkCount: () => Object.fromEntries([...stores].map(([id, store]) => [id, store.inkCount()])),
      dump: () => JSON.stringify(stateRef.current),
      rx: () => rxRef.current.join('\n'),
      trace: traceRef.current,
      heard: [...heardRef.current].map(([id, at]) => `${id.slice(0, 4)}:${String(Date.now() - at)}`),
      chat: chat.map((line) => `${line.kind}:${line.who ?? ''}:${line.text}`),
      gallery: gallery.length,
    };
  });

  return {
    ready: settled,
    roomId,
    archiveError,
    me,
    byId,
    members,
    settings,
    lobbyPlayers,
    myMember,
    game,
    turn,
    score,
    sheets,
    stores,
    isPlayer,
    myTeam,
    amDrawer,
    myDrawer,
    canGuessNow: iCanGuess,
    found: iFound,
    foundWord,
    foundAt: found?.key === turnKey ? found.at : 0,
    secret: mySecret,
    choices: choices?.key === turnKey && turn?.phase === 'pick' && game?.mode === 'ffa' && !mySecret ? choices.list : null,
    chat,
    gallery,
    recaps: recaps.filter((item) => item.turn.g === gameId),
    revealedWords,
    starting,
    isGm,
    present: isHere,
    liveOf,
    patternFor,
    revealFor,
    mayReveal,
    myStore,
    actions: { join, leave, pickTeam, joinGame, start, endGame, setSetting, choose, goDraw, draw, guess, drawerChat, say },
  };
}

export type CroquisModel = ReturnType<typeof useCroquis>;
