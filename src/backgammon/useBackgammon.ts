import { translate } from '../language';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { callCache } from '../history';
import { askCube, askMove, botName, isBotLevel } from './bot';
import { commitOf, newSeed, revealOf } from './hash';
import {
  emptySide,
  matchOver,
  nextCrawford,
  randomId,
  readGames,
  resignLevel,
  scoreAfter,
  sideKey,
  sideToJson,
  validReveals,
  type Game,
  type Score,
  type SideBase,
  type SideRecord,
} from './protocol';
import { canDouble, encodePlay, isLegalTurn, legalPlays, other, type Side, type Step, type Variant } from './rules';
import { playSound, type GammonSound } from './sounds';

export const ACTIVITY = 'backgammon';

export interface Role {
  side: Side;
  bot: boolean;
}

interface Seat {
  sides: Side[];
  seat: string;
  at: number;
}

const SEATS_KEY = 'playground.backgammon.seats';
const BACKUP_KEY = 'playground.backgammon.backup';
const SECRETS_KEY = 'playground.backgammon.secrets';
const MAX_BACKUPS = 16;
const MAX_SECRETS = 40;
const BACKUP_MAX_AGE_MS = 12 * 3600 * 1000;
const MAX_SEATS = 30;
export { GONE_GRACE_MS } from '../writers';
export const ROLLOFF_MS = 1800;
const SETTLE_MS = 1400;
const BOT_MIN_THINK_MS = 450;
const BOT_EXTRA_THINK_MS = 450;
const BOT_CUBE_MS = 700;
const AUTO_PASS_MS = 1700;
const AUTO_FORCED_MS = 1100;
const KEEP_FINISHED = 12;
const PRUNE_DELAY_MS = 4000;
const ORPHAN_AGE_MS = 10 * 60 * 1000;
const LONE_GAME_AGE_MS = 60 * 1000;
const SEAT_CHECK_MS = 1500;
const PENDING_STALE_MS = 5000;

function readJson(key: string): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeKept<T extends { at: number }>(key: string, entries: Record<string, T>, limit: number): void {
  const kept = Object.entries(entries)
    .sort((left, right) => right[1].at - left[1].at)
    .slice(0, limit);
  try {
    sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    return;
  }
}

function loadSeats(): Record<string, Seat> {
  const seats: Record<string, Seat> = {};
  for (const [gid, value] of Object.entries(readJson(SEATS_KEY))) {
    if (typeof value !== 'object' || value === null) continue;
    const seat = value as Record<string, unknown>;
    const sides = Array.isArray(seat.sides) ? seat.sides.filter((side): side is Side => side === 'a' || side === 'b') : [];
    if (typeof seat.seat === 'string' && sides.length > 0)
      seats[gid] = { sides, seat: seat.seat, at: typeof seat.at === 'number' ? seat.at : 0 };
  }
  return seats;
}

function storeSeat(gid: string, seat: Seat): void {
  writeKept(SEATS_KEY, { ...loadSeats(), [gid]: seat }, MAX_SEATS);
}

const secretMemory = callCache(new Map<string, string>());

function loadSecrets(): Record<string, { seed: string; at: number }> {
  const secrets: Record<string, { seed: string; at: number }> = {};
  for (const [key, value] of Object.entries(readJson(SECRETS_KEY))) {
    if (typeof value !== 'object' || value === null) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.seed === 'string' && typeof entry.at === 'number') secrets[key] = { seed: entry.seed, at: entry.at };
  }
  return secrets;
}

function newChain(gid: string, side: Side): string {
  const seed = newSeed();
  const key = `${gid}:${side}`;
  secretMemory.set(key, seed);
  writeKept(SECRETS_KEY, { ...loadSecrets(), [key]: { seed, at: Date.now() } }, MAX_SECRETS);
  return commitOf(seed);
}

function seedOf(gid: string, side: Side): string | null {
  const key = `${gid}:${side}`;
  const known = secretMemory.get(key);
  if (known) return known;
  const stored = loadSecrets()[key]?.seed ?? null;
  if (stored) secretMemory.set(key, stored);
  return stored;
}

interface Backup {
  room: string;
  value: JsonValue;
  at: number;
}

function loadBackups(): Record<string, Backup> {
  const backups: Record<string, Backup> = {};
  for (const [key, value] of Object.entries(readJson(BACKUP_KEY))) {
    if (typeof value !== 'object' || value === null) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.room === 'string' && typeof entry.at === 'number' && entry.value !== undefined)
      backups[key] = { room: entry.room, value: entry.value as JsonValue, at: entry.at };
  }
  return backups;
}

function storeBackup(roomId: string, key: string, value: JsonValue): void {
  writeKept(BACKUP_KEY, { ...loadBackups(), [`${roomId}|${key}`]: { room: roomId, value, at: Date.now() } }, MAX_BACKUPS);
}

function backedUpGames(roomId: string): Game[] {
  const values: Record<string, JsonValue> = {};
  for (const [key, entry] of Object.entries(loadBackups())) {
    if (entry.room === roomId && Date.now() - entry.at < BACKUP_MAX_AGE_MS) values[key.slice(roomId.length + 1)] = entry.value;
  }
  return readGames(values);
}

export function expectsGame(roomId: string): boolean {
  const seats = loadSeats();
  return backedUpGames(roomId).some((game) => game.status === 'live' && seats[game.gid] !== undefined);
}

export function roleIn(game: Game, meId: string): Role | null {
  for (const side of ['a', 'b'] as const) {
    const record = game[side];
    if (record && record.sid === meId && record.bot === 0) return { side, bot: game.bot !== null };
  }
  return null;
}

export const playedBy = (game: Game, side: Side): number => game.logs.filter((log) => log.side === side && log.dice !== null).length;

export const rolloffShown = (game: Game): boolean => game.reroll && game.status === 'live' && game.first !== null && game.t === 0;

export function canOffer(game: Game, side: Side): boolean {
  return game.phase === 'preroll' && game.turn === side && canDouble(game.cube, side, game.match, game.variant);
}

export const continuing = (game: Game): boolean => game.ml === 0 || !matchOver(game);

export interface Away {
  since: number;
  left: boolean;
}

interface GoneStore {
  subscribe: (listener: () => void) => () => void;
  get: () => ReadonlyMap<string, Away & { sid: string }>;
  sync: (games: readonly Game[], meId: string, people: ReadonlyMap<string, Participant>) => void;
}

function createGoneStore(): GoneStore {
  let snapshot: ReadonlyMap<string, Away & { sid: string }> = new Map();
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => snapshot,
    sync: (games, meId, people) => {
      const now = performance.now();
      const gone = new Map(snapshot);
      let changed = false;
      for (const game of games) {
        const role = roleIn(game, meId);
        const opponent = game.status === 'live' && role && !role.bot ? game[other(role.side)] : null;
        const person = opponent ? people.get(opponent.sid) : undefined;
        const known = gone.get(game.gid);
        if (opponent && (!person || person.activity !== ACTIVITY)) {
          const left = !person;
          if (!known || known.sid !== opponent.sid || known.left !== left) {
            gone.set(game.gid, { sid: opponent.sid, since: known && known.sid === opponent.sid ? known.since : now, left });
            changed = true;
          }
        } else if (known) {
          gone.delete(game.gid);
          changed = true;
        }
      }
      if (!changed) return;
      snapshot = gone;
      for (const listener of listeners) listener();
    },
  };
}

export interface BackgammonController {
  games: Game[];
  settled: boolean;
  peopleById: Map<string, Participant>;
  openTable: Game | null;
  notice: string | null;
  thinking: ReadonlySet<string>;
  botError: boolean;
  reclaimable: Game[];
  sound: (sound: GammonSound) => void;
  attended: (game: Game) => boolean;
  away: (game: Game) => Away | null;
  lookers: (gid: string) => string[];
  announceLook: (gid: string) => void;
  sit: (side: Side, ml: number, variant: Variant) => string | null;
  leaveSeat: (game: Game) => void;
  playBot: (level: number, side: Side, ml: number, variant: Variant, carry?: { mt: string; n: number; sc: Score; cf: number }) => string;
  roll: (game: Game) => void;
  double: (game: Game) => void;
  answer: (game: Game, take: boolean) => void;
  submit: (game: Game, steps: readonly Step[]) => boolean;
  resign: (game: Game) => void;
  abort: (game: Game) => void;
  takeOver: (game: Game, level: number) => void;
  offerRematch: (game: Game) => string | null;
  answerRematch: (game: Game, accept: boolean) => string | null;
  reclaim: (game: Game) => void;
  retryBot: () => void;
  lostSecret: (game: Game) => boolean;
}

interface StartOptions {
  vr: Variant;
  ml: number;
  mt: string;
  n: number;
  sc: Score;
  cf: number;
  from: string;
  vs: string;
  vsName: string;
  bot: number;
}

function nextGameOptions(game: Game, opponent: SideRecord, from: string): StartOptions {
  const carry = continuing(game);
  return {
    vr: game.variant,
    ml: game.ml,
    mt: carry ? game.mt : randomId(6),
    n: carry ? game.n + 1 : 1,
    sc: carry ? scoreAfter(game) : [0, 0],
    cf: carry ? nextCrawford(game) : 0,
    from,
    vs: opponent.sid,
    vsName: opponent.name,
    bot: 0,
  };
}

const isMessage = (body: JsonValue): body is { [key: string]: JsonValue } =>
  typeof body === 'object' && body !== null && !Array.isArray(body);

function revealsUpTo(game: Game, record: SideRecord, index: number): string[] | null {
  const seed = seedOf(game.gid, record.s);
  if (!seed) return null;
  const valid = validReveals(record);
  if (valid > index) return null;
  const base = record.tk?.at ?? 0;
  const list = record.rv.slice(0, valid);
  for (let at = valid; at <= index; at++) {
    const value = revealOf(seed, at, base);
    if (!value) return null;
    list.push(value);
  }
  return list;
}

function wantedReveal(game: Game): number | null {
  if (game.status !== 'live') return null;
  if (game.phase === 'opening' || game.phase === 'rolling') return game.r;
  if (game.phase !== 'preroll' || !game.turn) return null;
  return canDouble(game.cube, game.turn, game.match, game.variant) ? null : game.r;
}

export function useBackgammon(props: ActivityProps, onJoinGame: (gid: string) => void): BackgammonController {
  const { me, people, state, setState, send, subscribe, roomId } = props;
  const games = useMemo(() => readGames(state), [state]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const [waited, setWaited] = useState(false);
  const settled = waited || Object.keys(state).length > 0 || people.length <= 1;
  const [goneStore] = useState(createGoneStore);
  const goneSnapshot = useSyncExternalStore(goneStore.subscribe, goneStore.get);
  const [notice, setNotice] = useState<string | null>(null);
  const [thinking, setThinking] = useState<ReadonlySet<string>>(new Set());
  const [botError, setBotError] = useState(false);
  const [botRetry, setBotRetry] = useState(0);
  const [looks, setLooks] = useState<ReadonlyMap<string, string>>(new Map());
  const cache = useRef(new Map<string, SideRecord>());
  const confirmed = useRef(new Set<string>());
  const botBusy = useRef(new Set<string>());
  const acted = useRef(new Set<string>());
  const attempts = useRef(new Map<string, number>());
  const pendingSince = useRef(new Map<string, number>());
  const look = useRef<{ gid: string; announced: boolean }>({ gid: '', announced: false });
  const joinRef = useRef(onJoinGame);
  const latest = useRef({ games, me, peopleById });

  useLayoutEffect(() => {
    latest.current = { games, me, peopleById };
    joinRef.current = onJoinGame;
  });

  useLayoutEffect(() => {
    goneStore.sync(games, me.id, peopleById);
  }, [games, me.id, goneStore, peopleById]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  const sound = useCallback((name: GammonSound): void => {
    playSound(name);
  }, []);

  const readSide = useCallback((game: Game, side: Side): SideRecord | null => {
    const stored = game[side];
    const cached = cache.current.get(sideKey(game.gid, side, game.variant));
    if (cached && (!stored || (cached.v > stored.v && cached.sid === stored.sid))) return cached;
    return stored;
  }, []);

  const writeSide = useCallback(
    (record: SideRecord): void => {
      const key = sideKey(record.gid, record.s, record.vr);
      const known = cache.current.get(key);
      const next = { ...record, v: Math.max(record.v, known?.v ?? 0) + 1 };
      cache.current.set(key, next);
      const json = sideToJson(next);
      setState(key, json);
      storeBackup(roomId, key, json);
    },
    [roomId, setState],
  );

  const restored = useRef(false);
  useEffect(() => {
    if (!settled || restored.current) return;
    restored.current = true;
    const known = new Set(Object.keys(state));
    const seats = loadSeats();
    for (const game of backedUpGames(roomId)) {
      const seat = seats[game.gid];
      if (!game.bot || game.status !== 'live' || !seat || !game.a || !game.b) continue;
      if (known.has(sideKey(game.gid, 'a', game.variant)) || known.has(sideKey(game.gid, 'b', game.variant))) continue;
      for (const record of [game.a, game.b]) writeSide({ ...record, sid: me.id });
    }
  }, [me.id, roomId, settled, state, writeSide]);

  const away = useCallback(
    (game: Game): Away | null => {
      const entry = goneSnapshot.get(game.gid);
      return entry ? { since: entry.since, left: entry.left } : null;
    },
    [goneSnapshot],
  );

  const attended = useCallback(
    (game: Game): boolean => [game.a, game.b].some((record) => record !== null && record.bot === 0 && peopleById.has(record.sid)),
    [peopleById],
  );

  const lookers = useCallback(
    (gid: string): string[] =>
      [...looks].filter(([id, shown]) => shown === gid && peopleById.get(id)?.activity === ACTIVITY).map(([id]) => id),
    [looks, peopleById],
  );

  const announceLook = useCallback(
    (gid: string): void => {
      if (look.current.announced && look.current.gid === gid) return;
      const ask = !look.current.announced;
      look.current = { gid, announced: true };
      send(ask ? { t: 'look', g: gid, ask: true } : { t: 'look', g: gid });
    },
    [send],
  );

  const personInfo = useCallback(() => {
    const person = latest.current.me;
    return { name: person.name.slice(0, 40), color: person.color, avatar: person.avatar };
  }, []);

  const present = useCallback(
    (record: SideRecord): boolean => {
      const person = peopleById.get(record.sid);
      return record.sid === me.id || (person !== undefined && person.activity === ACTIVITY);
    },
    [me.id, peopleById],
  );

  const openTables = useMemo(
    () =>
      games
        .filter((game) => game.status === 'pending' && game.creator.bot === 0 && game.creator.vs === '' && present(game.creator))
        .sort((left, right) => left.at - right.at || (left.gid < right.gid ? -1 : 1)),
    [games, present],
  );
  const openTable = openTables[0] ?? null;

  const startGame = useCallback(
    (side: Side, options: StartOptions): string => {
      const gid = randomId(8);
      const seat = randomId(10);
      const base: SideBase = {
        gid,
        s: side,
        sid: latest.current.me.id,
        seat,
        ...personInfo(),
        bot: 0,
        vr: options.vr,
        ml: options.ml,
        mt: options.mt || randomId(6),
        n: options.n,
        sc: options.sc,
        cf: options.cf,
        from: options.from,
        vs: options.vs,
        vsName: options.vsName,
        at: Date.now(),
        ch: newChain(gid, side),
      };
      writeSide(emptySide(base));
      const sides: Side[] = [side];
      if (options.bot > 0) {
        writeSide(
          emptySide({
            ...base,
            s: other(side),
            name: botName(options.bot),
            color: '#5b6b7b',
            avatar: '',
            bot: options.bot,
            vs: base.sid,
            vsName: base.name,
            at: base.at + 1,
            ch: newChain(gid, other(side)),
          }),
        );
        sides.push(other(side));
      }
      storeSeat(gid, { sides, seat, at: Date.now() });
      return gid;
    },
    [personInfo, writeSide],
  );

  const joinGame = useCallback(
    (game: Game, side: Side): void => {
      const seat = randomId(10);
      const creator = game.creator;
      writeSide(
        emptySide({
          gid: game.gid,
          s: side,
          sid: latest.current.me.id,
          seat,
          ...personInfo(),
          bot: 0,
          vr: game.variant,
          ml: creator.ml,
          mt: creator.mt,
          n: creator.n,
          sc: creator.sc,
          cf: creator.cf,
          from: creator.from,
          vs: creator.sid,
          vsName: creator.name,
          at: Date.now(),
          ch: newChain(game.gid, side),
        }),
      );
      storeSeat(game.gid, { sides: [side], seat, at: Date.now() });
      attempts.current.set(sideKey(game.gid, side, game.variant), performance.now());
    },
    [personInfo, writeSide],
  );

  const sit = useCallback(
    (side: Side, ml: number, variant: Variant): string | null => {
      const table = openTable;
      if (table && table.creator.sid !== me.id && table.creator.s !== side) {
        joinGame(table, side);
        return table.gid;
      }
      if (table && table.creator.sid !== me.id) {
        setNotice(translate('{0} is already sitting there', table.creator.name));
        return null;
      }
      if (table) return null;
      return startGame(side, { vr: variant, ml, mt: '', n: 1, sc: [0, 0], cf: 0, from: '', vs: '', vsName: '', bot: 0 });
    },
    [joinGame, me.id, openTable, startGame],
  );

  const mine = useCallback(
    (game: Game): SideRecord | null => {
      const role = roleIn(game, me.id);
      return role ? readSide(game, role.side) : null;
    },
    [me.id, readSide],
  );

  const leaveSeat = useCallback(
    (game: Game): void => {
      const record = mine(game);
      if (record && game.status === 'pending') writeSide({ ...record, ab: 0 });
    },
    [mine, writeSide],
  );

  const playBot = useCallback(
    (level: number, side: Side, ml: number, variant: Variant, carry?: { mt: string; n: number; sc: Score; cf: number }): string => {
      const safe = isBotLevel(level) ? level : 2;
      return startGame(side, {
        vr: variant,
        ml,
        mt: carry?.mt ?? '',
        n: carry?.n ?? 1,
        sc: carry?.sc ?? [0, 0],
        cf: carry?.cf ?? 0,
        from: `bot${safe}`,
        vs: '',
        vsName: botName(safe),
        bot: safe,
      });
    },
    [startGame],
  );

  const reveal = useCallback(
    (game: Game, side: Side, index: number, change: Partial<SideRecord> = {}): boolean => {
      const record = readSide(game, side);
      if (!record || record.sid !== latest.current.me.id) return false;
      const list = validReveals(record) > index ? null : revealsUpTo(game, record, index);
      if (!list && Object.keys(change).length === 0) return false;
      writeSide({ ...record, ...change, ...(list ? { rv: list } : {}) });
      return true;
    },
    [readSide, writeSide],
  );

  const roll = useCallback(
    (game: Game): void => {
      const role = roleIn(game, me.id);
      if (!role || game.phase !== 'preroll' || game.turn !== role.side) return;
      reveal(game, role.side, game.r);
    },
    [me.id, reveal],
  );

  const offerDouble = useCallback(
    (game: Game, side: Side): void => {
      const record = readSide(game, side);
      if (!record || !canOffer(game, side) || record.d.includes(game.t)) return;
      writeSide({ ...record, d: [...record.d, game.t] });
    },
    [readSide, writeSide],
  );

  const double = useCallback(
    (game: Game): void => {
      const role = roleIn(game, me.id);
      if (role) offerDouble(game, role.side);
    },
    [me.id, offerDouble],
  );

  const respond = useCallback(
    (game: Game, side: Side, take: boolean): void => {
      const record = readSide(game, side);
      if (!record || game.phase !== 'doubled' || !game.offer || game.offer.by === side) return;
      const key = `answer:${game.gid}:${game.t}`;
      if (acted.current.has(key)) return;
      acted.current.add(key);
      const faced = game.logs.filter((log) => log.double && log.side !== side).length;
      const answers = `${record.r.slice(0, faced)}${take ? 't' : 'd'}`;
      if (!take || !reveal(game, side, game.r, { r: answers })) writeSide({ ...record, r: answers });
    },
    [readSide, reveal, writeSide],
  );

  const answer = useCallback(
    (game: Game, take: boolean): void => {
      const role = roleIn(game, me.id);
      if (role) respond(game, role.side, take);
    },
    [me.id, respond],
  );

  const play = useCallback(
    (game: Game, side: Side, steps: readonly Step[]): boolean => {
      const record = readSide(game, side);
      if (!record || game.phase !== 'moving' || game.turn !== side || !game.dice) return false;
      if (!isLegalTurn(game.board, side, game.dice, steps, game.variant)) return false;
      const key = `play:${game.gid}:${game.t}`;
      if (acted.current.has(key)) return false;
      acted.current.add(key);
      const turns = [...record.t.slice(0, playedBy(game, side)), encodePlay(steps)];
      const opponentStuck = !canDouble(game.cube, other(side), game.match, game.variant);
      if (!opponentStuck || !reveal(game, side, game.r + 1, { t: turns })) writeSide({ ...record, t: turns });
      return true;
    },
    [readSide, reveal, writeSide],
  );

  const submit = useCallback(
    (game: Game, steps: readonly Step[]): boolean => {
      const role = roleIn(game, me.id);
      return role ? play(game, role.side, steps) : false;
    },
    [me.id, play],
  );

  const resign = useCallback(
    (game: Game): void => {
      const record = mine(game);
      if (record && game.status === 'live')
        writeSide({ ...record, rs: { at: game.t, lv: resignLevel(game.board, record.s, game.variant) } });
    },
    [mine, writeSide],
  );

  const abort = useCallback(
    (game: Game): void => {
      const record = mine(game);
      if (record && game.status === 'pending') writeSide({ ...record, ab: 0 });
    },
    [mine, writeSide],
  );

  const takeOver = useCallback(
    (game: Game, level: number): void => {
      const role = roleIn(game, me.id);
      const mineRecord = role ? readSide(game, role.side) : null;
      const opponent = role ? readSide(game, other(role.side)) : null;
      if (!role || !mineRecord || !opponent || game.status !== 'live' || opponent.bot > 0) return;
      const safe = isBotLevel(level) ? level : 2;
      const valid = validReveals(opponent);
      writeSide({
        ...opponent,
        sid: me.id,
        seat: mineRecord.seat,
        bot: safe,
        name: botName(safe),
        color: '#5b6b7b',
        avatar: '',
        rv: opponent.rv.slice(0, valid),
        tk: { at: valid, ch: newChain(game.gid, opponent.s) },
        rm: '',
        rx: '',
      });
      storeSeat(game.gid, { sides: [role.side, opponent.s], seat: mineRecord.seat, at: Date.now() });
    },
    [me.id, readSide, writeSide],
  );

  const answerRematch = useCallback(
    (game: Game, accept: boolean): string | null => {
      const role = roleIn(game, me.id);
      const record = mine(game);
      const offer = game.rematch;
      const opponent = role ? game[other(role.side)] : null;
      if (!role || !record || !offer || offer.by === role.side || !opponent) return null;
      if (!accept) {
        writeSide({ ...record, rx: offer.n });
        return null;
      }
      const existing = latest.current.games.find((item) => item.creator.from === offer.n && roleIn(item, me.id) !== null);
      if (existing) return existing.gid;
      if (confirmed.current.has(`rm:${offer.n}`)) return null;
      confirmed.current.add(`rm:${offer.n}`);
      return startGame(role.side, nextGameOptions(game, opponent, offer.n));
    },
    [me.id, mine, startGame, writeSide],
  );

  const offerRematch = useCallback(
    (game: Game): string | null => {
      const role = roleIn(game, me.id);
      const record = mine(game);
      if (!role || !record || game.status !== 'over') return null;
      if (role.bot) {
        const carry = continuing(game);
        return playBot(game.bot?.level ?? 2, role.side, game.ml, game.variant, {
          mt: carry ? game.mt : randomId(6),
          n: carry ? game.n + 1 : 1,
          sc: carry ? scoreAfter(game) : [0, 0],
          cf: carry ? nextCrawford(game) : 0,
        });
      }
      if (game.rematch && game.rematch.by !== role.side) return answerRematch(game, true);
      if (game.rematch?.by === role.side) return null;
      writeSide({ ...record, rm: randomId(6) });
      return null;
    },
    [answerRematch, me.id, mine, playBot, writeSide],
  );

  const reclaim = useCallback(
    (game: Game): void => {
      const seat = loadSeats()[game.gid];
      if (!seat) return;
      for (const side of seat.sides) {
        const record = readSide(game, side);
        if (record && record.seat === seat.seat && record.sid !== me.id) writeSide({ ...record, sid: me.id });
      }
    },
    [me.id, readSide, writeSide],
  );

  const reclaimable = useMemo(() => {
    const seats = loadSeats();
    return games.filter((game) => {
      const seat = seats[game.gid];
      if (!seat || game.status === 'over') return false;
      return seat.sides.some((side) => {
        const record = game[side];
        return record !== null && record.seat === seat.seat && record.sid !== me.id;
      });
    });
  }, [games, me.id]);

  const lostSecret = useCallback(
    (game: Game): boolean => {
      const role = roleIn(game, me.id);
      return role !== null && game.status === 'live' && seedOf(game.gid, role.side) === null;
    },
    [me.id],
  );

  useEffect(() => {
    for (const game of reclaimable) {
      const seat = loadSeats()[game.gid];
      if (!seat) continue;
      const records = seat.sides.map((side) => game[side]);
      if (records.some((record) => record !== null && peopleById.has(record.sid))) continue;
      const attempt = `seat:${game.gid}:${records.map((record) => record?.sid ?? '').join(',')}`;
      if (confirmed.current.has(attempt)) continue;
      confirmed.current.add(attempt);
      reclaim(game);
      joinRef.current(game.gid);
    }
  }, [peopleById, reclaim, reclaimable]);

  useEffect(() => {
    const table = openTable;
    if (!table || table.creator.sid === me.id) return;
    for (const game of openTables) {
      if (game === table || game.creator.sid !== me.id || confirmed.current.has(`merge:${game.gid}`)) continue;
      confirmed.current.add(`merge:${game.gid}`);
      const record = readSide(game, game.creator.s);
      if (record) writeSide({ ...record, ab: 0 });
      joinGame(table, other(table.creator.s));
      joinRef.current(table.gid);
      return;
    }
  }, [joinGame, me.id, openTable, openTables, readSide, writeSide]);

  useEffect(() => {
    if (attempts.current.size === 0) return;
    const timer = window.setTimeout(() => {
      const now = performance.now();
      for (const [key, at] of attempts.current) {
        if (now - at < SEAT_CHECK_MS) continue;
        attempts.current.delete(key);
        const [, gid, side] = key.split(':');
        const game = latest.current.games.find((item) => item.gid === gid);
        const record = game && (side === 'a' || side === 'b') ? game[side] : null;
        if (record && record.sid !== latest.current.me.id) setNotice(translate('{0} took that seat first', record.name));
      }
    }, SEAT_CHECK_MS + 50);
    return () => {
      window.clearTimeout(timer);
    };
  }, [games]);

  useEffect(() => {
    const offers = new Set<string>();
    for (const game of games) {
      const role = roleIn(game, me.id);
      const record = role ? game[role.side] : null;
      if (record?.rm) offers.add(record.rm);
    }
    for (const game of games) {
      if (game.status !== 'pending' || game.creator.vs !== me.id || !offers.has(game.creator.from) || confirmed.current.has(game.gid))
        continue;
      confirmed.current.add(game.gid);
      joinGame(game, other(game.creator.s));
      joinRef.current(game.gid);
      return;
    }
    const origins = new Set(games.flatMap((game) => [game.a?.from ?? '', game.b?.from ?? '']).filter(Boolean));
    for (const game of games) {
      const role = roleIn(game, me.id);
      if (!role || role.bot || game.status !== 'over') continue;
      const record = game[role.side];
      const opponent = game[other(role.side)];
      if (!opponent?.rm || origins.has(opponent.rm) || confirmed.current.has(`rm:${opponent.rm}`)) continue;
      const both = Boolean(record?.rm) && !origins.has(record?.rm ?? '');
      if (both && me.id > opponent.sid) continue;
      if (!both && !(continuing(game) && game.rematch?.by === opponent.s)) continue;
      confirmed.current.add(`rm:${opponent.rm}`);
      const gid = startGame(role.side, nextGameOptions(game, opponent, opponent.rm));
      joinRef.current(gid);
      return;
    }
  }, [games, joinGame, me.id, startGame]);

  useEffect(() => {
    const now = performance.now();
    let deadline = Infinity;
    for (const game of games) {
      if (game.status !== 'pending' || game.creator.sid !== me.id || !game.creator.vs) continue;
      if (peopleById.has(game.creator.vs)) {
        pendingSince.current.delete(game.gid);
        continue;
      }
      const since = pendingSince.current.get(game.gid) ?? now;
      pendingSince.current.set(game.gid, since);
      deadline = Math.min(deadline, since + PENDING_STALE_MS);
    }
    if (deadline === Infinity) return;
    const timer = window.setTimeout(
      () => {
        const at = performance.now();
        for (const game of latest.current.games) {
          const since = pendingSince.current.get(game.gid);
          if (
            game.status !== 'pending' ||
            game.creator.sid !== latest.current.me.id ||
            since === undefined ||
            at - since < PENDING_STALE_MS - 50
          )
            continue;
          if (latest.current.peopleById.has(game.creator.vs)) continue;
          const record = readSide(game, game.creator.s);
          if (record && record.ab === null) {
            writeSide({ ...record, ab: 0 });
            setNotice(translate('{0} is no longer here', game.creator.vsName || translate('Your opponent')));
          }
        }
      },
      Math.max(0, deadline - now),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [games, me.id, peopleById, readSide, writeSide]);

  useEffect(() => {
    for (const game of games) {
      if (game.status !== 'live') continue;
      for (const side of ['a', 'b'] as const) {
        const record = readSide(game, side);
        if (!record || record.sid !== me.id) continue;
        const index = wantedReveal(game);
        if (index === null || validReveals(record) > index) continue;
        const witness = game.phase === 'rolling' && game.turn !== side && !game.taken && record.sn < game.t;
        reveal(game, side, index, witness ? { sn: game.t } : {});
      }
    }
  }, [games, me.id, readSide, reveal]);

  useEffect(() => {
    const timers: number[] = [];
    for (const game of games) {
      const role = roleIn(game, me.id);
      if (!role || game.status !== 'live' || game.phase !== 'moving' || game.turn !== role.side || !game.dice) continue;
      const legal = legalPlays(game.board, role.side, game.dice, game.variant);
      const forced = legal.max === 0 ? [] : legal.plays.length === 1 ? (legal.plays[0]?.steps ?? null) : null;
      if (forced === null) continue;
      const current = game;
      timers.push(
        window.setTimeout(
          () => {
            play(current, role.side, forced);
          },
          (legal.max === 0 ? AUTO_PASS_MS : AUTO_FORCED_MS) + (rolloffShown(game) ? ROLLOFF_MS : 0),
        ),
      );
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [games, me.id, play]);

  useEffect(() => {
    for (const game of games) {
      if (game.status !== 'live' || !game.bot) continue;
      const botSide = game.bot.side;
      const record = game[botSide];
      if (!record || record.sid !== me.id) continue;
      const level = isBotLevel(game.bot.level) ? game.bot.level : 2;
      const key = `${game.gid}:${game.phase}:${game.t}:${game.r}`;
      const acting =
        (game.phase === 'preroll' && game.turn === botSide && canOffer(game, botSide)) ||
        (game.phase === 'doubled' && game.offer !== null && game.offer.by !== botSide) ||
        (game.phase === 'moving' && game.turn === botSide && game.dice !== null);
      if (!acting || botBusy.current.has(key)) continue;
      botBusy.current.add(key);
      const startedAt = performance.now();
      const phase = game.phase;
      void (async () => {
        if (phase === 'moving') setThinking((current) => new Set([...current, game.gid]));
        try {
          let decision: { kind: 'move'; steps: Step[] } | { kind: 'cube'; yes: boolean };
          if (phase === 'moving' && game.dice)
            decision = { kind: 'move', steps: await askMove(game.board, botSide, game.dice, level, game.variant) };
          else
            decision = {
              kind: 'cube',
              yes: await askCube(phase === 'preroll' ? 'double' : 'take', game.board, botSide, game.cube, game.match, level),
            };
          setBotError(false);
          const pause =
            (phase === 'moving' ? BOT_MIN_THINK_MS + Math.random() * BOT_EXTRA_THINK_MS : BOT_CUBE_MS) +
            (rolloffShown(game) ? ROLLOFF_MS : 0);
          const wait = pause - (performance.now() - startedAt);
          if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
          const current = latest.current.games.find((item) => item.gid === game.gid);
          if (!current || current.phase !== phase || current.t !== game.t || current.status !== 'live' || !botBusy.current.has(key)) return;
          if (decision.kind === 'move') {
            if (!play(current, botSide, decision.steps)) {
              botBusy.current.delete(key);
              setBotRetry((value) => value + 1);
            }
          } else if (phase === 'preroll') {
            if (decision.yes) offerDouble(current, botSide);
            else reveal(current, botSide, current.r);
          } else respond(current, botSide, decision.yes);
        } catch {
          setBotError(true);
          botBusy.current.delete(key);
        } finally {
          if (phase === 'moving')
            setThinking((current) => {
              const next = new Set(current);
              next.delete(game.gid);
              return next;
            });
        }
      })();
    }
  }, [botRetry, games, me.id, offerDouble, play, respond, reveal]);

  useEffect(
    () =>
      subscribe((body: JsonValue, from: string) => {
        if (!isMessage(body) || body.t !== 'look' || typeof body.g !== 'string') return;
        const gid = body.g.slice(0, 16);
        setLooks((known) => {
          if (known.get(from) === gid) return known;
          const next = new Map(known);
          next.set(from, gid);
          return next;
        });
        if (body.ask === true && look.current.announced) send({ t: 'look', g: look.current.gid }, from);
      }),
    [send, subscribe],
  );

  const gameCount = games.length;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { games: current, me: person, peopleById: everyone } = latest.current;
      const seats = loadSeats();
      const now = Date.now();
      const keep = new Set(
        current
          .filter((game) => game.status === 'over' && game.a && game.b)
          .slice(0, KEEP_FINISHED)
          .map((game) => game.gid),
      );
      const here = [...everyone.values()].filter((item) => item.activity === ACTIVITY).map((item) => item.id);
      const janitor = here.length > 0 && here.every((id) => id >= person.id);
      for (const game of current) {
        const records = [game.a, game.b].filter((record): record is SideRecord => record !== null);
        const lone = records.length < 2;
        const deserted = records.every((record) => record.bot > 0 || !everyone.has(record.sid));
        const old = now - game.at > ORPHAN_AGE_MS;
        const stale = game.status === 'over' ? (lone ? now - game.at > LONE_GAME_AGE_MS : !keep.has(game.gid)) : deserted && old;
        if (!stale) continue;
        for (const record of records) {
          const own = record.sid === person.id || seats[game.gid]?.seat === record.seat;
          const orphan = janitor && !everyone.has(record.sid) && (old || game.status === 'over');
          if ((own && game.status === 'over') || orphan) {
            cache.current.delete(sideKey(game.gid, record.s, game.variant));
            setState(sideKey(game.gid, record.s, game.variant), null);
          }
        }
      }
    }, PRUNE_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [gameCount, setState]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      setNotice(null);
    }, 4500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [notice]);

  const waiting = games.find((game) => game.status === 'pending' && game.creator.sid === me.id && game.creator.vs === '') ?? null;
  const waitingRef = useRef<Game | null>(null);
  useEffect(() => {
    waitingRef.current = waiting;
  }, [waiting]);
  useEffect(
    () => () => {
      const table = waitingRef.current;
      const record = table ? cache.current.get(sideKey(table.gid, table.creator.s, table.variant)) : undefined;
      if (table && record && record.sid === latest.current.me.id)
        setState(sideKey(table.gid, table.creator.s, table.variant), sideToJson({ ...record, ab: 0, v: record.v + 1 }));
    },
    [setState],
  );

  return {
    games,
    settled,
    peopleById,
    openTable,
    notice,
    thinking,
    botError,
    reclaimable,
    sound,
    attended,
    away,
    lookers,
    announceLook,
    sit,
    leaveSeat,
    playBot,
    roll,
    double,
    answer,
    submit,
    resign,
    abort,
    takeOver,
    offerRematch,
    answerRematch,
    reclaim,
    retryBot: () => {
      botBusy.current.clear();
      setBotError(false);
      setBotRetry((value) => value + 1);
    },
    lostSecret,
  };
}
