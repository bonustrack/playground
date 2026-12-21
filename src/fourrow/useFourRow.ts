import { translate } from '../language';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { askBot, botName, isBotLevel } from './bot';
import {
  emptySide,
  movesMadeBy,
  randomId,
  readGames,
  scoreAfter,
  sideKey,
  sideToJson,
  turnOfGame,
  type ClaimKind,
  type Game,
  type Score,
  type SideBase,
  type SideRecord,
} from './protocol';
import { canDrop, other, type Side } from './rules';
import { playSound, type FourSound } from './sounds';

export const ACTIVITY = 'fourrow';

export interface Role {
  side: Side;
  bot: boolean;
}

interface Seat {
  sides: Side[];
  seat: string;
  at: number;
}

const SEATS_KEY = 'playground.fourrow.seats';
const BACKUP_KEY = 'playground.fourrow.backup';
const TURN_KEY = 'playground.fourrow.turn';
const MAX_BACKUPS = 16;
const BACKUP_MAX_AGE_MS = 12 * 3600 * 1000;
const MAX_TURNS = 8;
const MAX_SEATS = 30;
export const GONE_GRACE_MS = 45000;
const FLAG_GRACE_MS = 2500;
const SETTLE_MS = 1400;
const BOT_MIN_THINK_MS = 550;
const BOT_EXTRA_THINK_MS = 500;
const CHECK_INTERVAL_MS = 250;
const KEEP_FINISHED = 12;
const PRUNE_DELAY_MS = 4000;
const ORPHAN_AGE_MS = 10 * 60 * 1000;
const LONE_GAME_AGE_MS = 60 * 1000;
const MAX_SYNC_MS = 24 * 3600 * 1000;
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

function loadTurns(): Record<string, { key: string; at: number }> {
  const turns: Record<string, { key: string; at: number }> = {};
  for (const [gid, value] of Object.entries(readJson(TURN_KEY))) {
    if (typeof value !== 'object' || value === null) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.key === 'string' && typeof entry.at === 'number') turns[gid] = { key: entry.key, at: entry.at };
  }
  return turns;
}

function storedTurnStart(gid: string, key: string): number | null {
  const turn = loadTurns()[gid];
  if (!turn || turn.key !== key) return null;
  return performance.now() - Math.max(0, Date.now() - turn.at);
}

function storeTurnStart(gid: string, key: string, startedAt: number): void {
  writeKept(TURN_KEY, { ...loadTurns(), [gid]: { key, at: Date.now() - (performance.now() - startedAt) } }, MAX_TURNS);
}

export function roleIn(game: Game, meId: string): Role | null {
  for (const side of ['a', 'b'] as const) {
    const record = game[side];
    if (record && record.sid === meId && record.bot === 0) return { side, bot: game.bot !== null };
  }
  return null;
}

const gameKey = (game: Game): string => `${game.gid}:${game.moves.join('')}`;

interface TurnMoment {
  key: string;
  at: number;
  side: Side;
  cold: boolean;
}

export interface Away {
  since: number;
  left: boolean;
}

interface Moments {
  turns: ReadonlyMap<string, TurnMoment>;
  gone: ReadonlyMap<string, Away & { sid: string }>;
}

interface MomentStore {
  subscribe: (listener: () => void) => () => void;
  get: () => Moments;
  sync: (games: readonly Game[], meId: string, people: ReadonlyMap<string, Participant>) => void;
  adjust: (gid: string, key: string, elapsed: number) => void;
}

function createMomentStore(): MomentStore {
  let snapshot: Moments = { turns: new Map(), gone: new Map() };
  const listeners = new Set<() => void>();
  const publish = (next: Moments): void => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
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
      const turns = new Map(snapshot.turns);
      const gone = new Map(snapshot.gone);
      let changed = false;
      for (const game of games) {
        if (game.status !== 'live') {
          changed = turns.delete(game.gid) || changed;
          changed = gone.delete(game.gid) || changed;
          continue;
        }
        const role = roleIn(game, meId);
        const key = gameKey(game);
        const previous = turns.get(game.gid);
        if (previous?.key !== key) {
          const side = turnOfGame(game);
          const mine = role !== null && side === role.side;
          const at = (mine ? storedTurnStart(game.gid, key) : null) ?? now;
          if (mine) storeTurnStart(game.gid, key, at);
          turns.set(game.gid, { key, at, side, cold: previous === undefined && !mine });
          changed = true;
        }
        const opponent = role && !role.bot ? game[other(role.side)] : null;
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
      if (changed) publish({ turns, gone });
    },
    adjust: (gid, key, elapsed) => {
      const entry = snapshot.turns.get(gid);
      if (!entry || entry.key !== key) return;
      const at = Math.min(entry.at, performance.now() - elapsed);
      if (at === entry.at && !entry.cold) return;
      const turns = new Map(snapshot.turns);
      turns.set(gid, { ...entry, at, cold: false });
      publish({ ...snapshot, turns });
    },
  };
}

export interface FourRowController {
  games: Game[];
  settled: boolean;
  peopleById: Map<string, Participant>;
  openTable: Game | null;
  notice: string | null;
  thinking: ReadonlySet<string>;
  botError: boolean;
  reclaimable: Game[];
  sound: (sound: FourSound, row?: number) => void;
  turnStart: (game: Game) => number | null;
  attended: (game: Game) => boolean;
  away: (game: Game) => Away | null;
  lookers: (gid: string) => string[];
  announceLook: (gid: string) => void;
  sit: (side: Side, timer: number) => string | null;
  leaveSeat: (game: Game) => void;
  playBot: (level: number, side: Side, first?: Side, carry?: { mt: string; n: number; sc: Score }) => string;
  move: (game: Game, col: number) => boolean;
  resign: (game: Game) => void;
  abort: (game: Game) => void;
  undo: (game: Game) => void;
  claim: (game: Game, kind: ClaimKind) => void;
  offerRematch: (game: Game) => string | null;
  answerRematch: (game: Game, accept: boolean) => string | null;
  reclaim: (game: Game) => void;
  retryBot: () => void;
}

interface StartOptions {
  tm: number;
  first: Side;
  mt: string;
  n: number;
  sc: Score;
  from: string;
  vs: string;
  vsName: string;
  bot: number;
}

function nextGameOptions(game: Game, opponent: SideRecord, from: string): StartOptions {
  return {
    tm: game.tm,
    first: other(game.first),
    mt: game.mt,
    n: game.n + 1,
    sc: scoreAfter(game),
    from,
    vs: opponent.sid,
    vsName: opponent.name,
    bot: 0,
  };
}

const isMessage = (body: JsonValue): body is { [key: string]: JsonValue } =>
  typeof body === 'object' && body !== null && !Array.isArray(body);

export function useFourRow(props: ActivityProps, onJoinGame: (gid: string) => void): FourRowController {
  const { me, people, state, setState, send, subscribe, roomId } = props;
  const games = useMemo(() => readGames(state), [state]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const [waited, setWaited] = useState(false);
  const settled = waited || Object.keys(state).length > 0 || people.length <= 1;
  const [moments] = useState(createMomentStore);
  const momentSnapshot = useSyncExternalStore(moments.subscribe, moments.get);
  const [notice, setNotice] = useState<string | null>(null);
  const [thinking, setThinking] = useState<ReadonlySet<string>>(new Set());
  const [botError, setBotError] = useState(false);
  const [botRetry, setBotRetry] = useState(0);
  const [looks, setLooks] = useState<ReadonlyMap<string, string>>(new Map());
  const cache = useRef(new Map<string, SideRecord>());
  const confirmed = useRef(new Set<string>());
  const botBusy = useRef(new Set<string>());
  const played = useRef(new Set<string>());
  const syncAsked = useRef(new Set<string>());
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
    moments.sync(games, me.id, peopleById);
  }, [games, me.id, moments, peopleById]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  const sound = useCallback((name: FourSound, row = 0): void => {
    playSound(name, row);
  }, []);

  const readSide = useCallback((game: Game, side: Side): SideRecord | null => {
    const stored = game[side];
    const cached = cache.current.get(sideKey(game.gid, side));
    if (cached && (!stored || (cached.v > stored.v && cached.sid === stored.sid))) return cached;
    return stored;
  }, []);

  const writeSide = useCallback(
    (record: SideRecord): void => {
      const key = sideKey(record.gid, record.s);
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
      if (known.has(sideKey(game.gid, 'a')) || known.has(sideKey(game.gid, 'b'))) continue;
      for (const record of [game.a, game.b]) writeSide({ ...record, sid: me.id });
    }
  }, [me.id, roomId, settled, state, writeSide]);

  const turnStart = useCallback(
    (game: Game): number | null => {
      const entry = momentSnapshot.turns.get(game.gid);
      return entry && entry.key === gameKey(game) ? entry.at : null;
    },
    [momentSnapshot],
  );

  const away = useCallback(
    (game: Game): Away | null => {
      const entry = momentSnapshot.gone.get(game.gid);
      return entry ? { since: entry.since, left: entry.left } : null;
    },
    [momentSnapshot],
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

  const lookShownTo = useRef(new Set<string>());
  useEffect(() => {
    for (const id of peopleById.keys()) {
      if (id === me.id || lookShownTo.current.has(id)) continue;
      lookShownTo.current.add(id);
      if (look.current.announced && look.current.gid) send({ t: 'look', g: look.current.gid }, id);
    }
  }, [me.id, peopleById, send]);

  const latestTurnStart = useCallback(
    (game: Game): number => {
      const entry = moments.get().turns.get(game.gid);
      return entry && entry.key === gameKey(game) ? entry.at : performance.now();
    },
    [moments],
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
        first: options.first,
        tm: options.bot > 0 ? 0 : options.tm,
        mt: options.mt || randomId(6),
        n: options.n,
        sc: options.sc,
        from: options.from,
        vs: options.vs,
        vsName: options.vsName,
        at: Date.now(),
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
          first: creator.first,
          tm: creator.tm,
          mt: creator.mt,
          n: creator.n,
          sc: creator.sc,
          from: creator.from,
          vs: creator.sid,
          vsName: creator.name,
          at: Date.now(),
        }),
      );
      storeSeat(game.gid, { sides: [side], seat, at: Date.now() });
      attempts.current.set(sideKey(game.gid, side), performance.now());
    },
    [personInfo, writeSide],
  );

  const sit = useCallback(
    (side: Side, timer: number): string | null => {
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
      return startGame(side, { tm: timer, first: 'a', mt: '', n: 1, sc: [0, 0, 0], from: '', vs: '', vsName: '', bot: 0 });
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
    (level: number, side: Side, first?: Side, carry?: { mt: string; n: number; sc: Score }): string => {
      const safe = isBotLevel(level) ? level : 1;
      return startGame(side, {
        tm: 0,
        first: first ?? side,
        mt: carry?.mt ?? '',
        n: carry?.n ?? 1,
        sc: carry?.sc ?? [0, 0, 0],
        from: `bot${safe}`,
        vs: '',
        vsName: botName(safe),
        bot: safe,
      });
    },
    [startGame],
  );

  const appendMove = useCallback(
    (game: Game, side: Side, col: number): void => {
      const record = readSide(game, side);
      if (!record) return;
      const made = movesMadeBy(game.first, side, game.moves.length);
      writeSide({ ...record, m: [...record.m.slice(0, made), col] });
    },
    [readSide, writeSide],
  );

  const move = useCallback(
    (game: Game, col: number): boolean => {
      const role = roleIn(game, me.id);
      if (!role || game.status !== 'live' || turnOfGame(game) !== role.side || !canDrop(game.replay, col)) return false;
      const key = gameKey(game);
      if (played.current.has(key)) return false;
      played.current.add(key);
      appendMove(game, role.side, col);
      return true;
    },
    [appendMove, me.id],
  );

  const resign = useCallback(
    (game: Game): void => {
      const record = mine(game);
      if (record && game.status === 'live') writeSide({ ...record, rs: game.moves.length });
    },
    [mine, writeSide],
  );

  const abort = useCallback(
    (game: Game): void => {
      const record = mine(game);
      if (!record) return;
      if (game.status === 'pending' || (game.status === 'live' && game.moves.length < 2)) writeSide({ ...record, ab: game.moves.length });
    },
    [mine, writeSide],
  );

  const undo = useCallback(
    (game: Game): void => {
      const role = roleIn(game, me.id);
      if (!role?.bot || game.status !== 'live') return;
      const length = game.moves.length;
      const to = turnOfGame(game) === role.side ? length - 2 : length - 1;
      if (to < 0 || movesMadeBy(game.first, role.side, to) === movesMadeBy(game.first, role.side, length)) return;
      botBusy.current.clear();
      for (const side of ['a', 'b'] as const) {
        const record = readSide(game, side);
        if (record) writeSide({ ...record, m: record.m.slice(0, movesMadeBy(game.first, side, to)) });
      }
      played.current.clear();
    },
    [me.id, readSide, writeSide],
  );

  const claim = useCallback(
    (game: Game, kind: ClaimKind): void => {
      const record = mine(game);
      if (record && game.status === 'live') writeSide({ ...record, cl: { k: kind, at: game.moves.length } });
    },
    [mine, writeSide],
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
      if (role.bot)
        return playBot(game.bot?.level ?? 1, role.side, other(game.first), { mt: game.mt, n: game.n + 1, sc: scoreAfter(game) });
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
      if (!record?.rm || !opponent?.rm || origins.has(record.rm) || origins.has(opponent.rm) || me.id > opponent.sid) continue;
      if (confirmed.current.has(`rm:${opponent.rm}`)) continue;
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
          if (game.status !== 'pending' || game.creator.sid !== latest.current.me.id || since === undefined || at - since < PENDING_STALE_MS - 50) continue;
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
    const interval = window.setInterval(() => {
      const now = performance.now();
      for (const game of latest.current.games) {
        const role = roleIn(game, latest.current.me.id);
        if (!role || role.bot || !game.tm || game.status !== 'live') continue;
        const record = readSide(game, role.side);
        if (!record) continue;
        const turn = turnOfGame(game);
        const remaining = game.tm * 1000 - (now - latestTurnStart(game));
        if (turn === role.side && remaining <= 0 && record.fl === null) writeSide({ ...record, fl: game.moves.length });
        if (turn !== role.side && remaining < -FLAG_GRACE_MS && record.cl === null)
          writeSide({ ...record, cl: { k: 'time', at: game.moves.length } });
      }
    }, CHECK_INTERVAL_MS);
    return () => {
      window.clearInterval(interval);
    };
  }, [latestTurnStart, readSide, writeSide]);

  useEffect(() => {
    for (const game of games) {
      const role = roleIn(game, me.id);
      if (!role?.bot || game.status !== 'live' || !game.bot || turnOfGame(game) !== game.bot.side) continue;
      const key = gameKey(game);
      if (botBusy.current.has(key)) continue;
      botBusy.current.add(key);
      const level = game.bot.level;
      const botSide = game.bot.side;
      const startedAt = performance.now();
      setThinking((current) => new Set([...current, game.gid]));
      void (async () => {
        try {
          const col = await askBot(game.moves, isBotLevel(level) ? level : 1);
          setBotError(false);
          const wait = BOT_MIN_THINK_MS + Math.random() * BOT_EXTRA_THINK_MS - (performance.now() - startedAt);
          if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
          const current = latest.current.games.find((item) => item.gid === game.gid);
          if (!current || gameKey(current) !== key || current.status !== 'live' || !botBusy.current.has(key)) return;
          if (!canDrop(current.replay, col)) {
            botBusy.current.delete(key);
            setBotRetry((value) => value + 1);
            return;
          }
          appendMove(current, botSide, col);
        } catch {
          setBotError(true);
          botBusy.current.delete(key);
        } finally {
          setThinking((current) => {
            const next = new Set(current);
            next.delete(game.gid);
            return next;
          });
        }
      })();
    }
  }, [appendMove, botRetry, games, me.id]);

  useEffect(() => {
    for (const [gid, entry] of momentSnapshot.turns) {
      if (!entry.cold || syncAsked.current.has(entry.key)) continue;
      const game = games.find((item) => item.gid === gid);
      const mover = game?.[entry.side];
      if (!game || !game.tm || !mover || mover.bot > 0 || mover.sid === me.id || !peopleById.has(mover.sid)) continue;
      syncAsked.current.add(entry.key);
      send({ t: 'clk?', g: gid, k: entry.key }, mover.sid);
    }
  }, [games, me.id, momentSnapshot, peopleById, send]);

  useEffect(
    () =>
      subscribe((body: JsonValue, from: string) => {
        if (!isMessage(body)) return;
        const { games: current, me: person } = latest.current;
        if (body.t === 'look' && typeof body.g === 'string') {
          const gid = body.g.slice(0, 16);
          setLooks((known) => {
            if (known.get(from) === gid) return known;
            const next = new Map(known);
            next.set(from, gid);
            return next;
          });
          if (body.ask === true && look.current.announced) send({ t: 'look', g: look.current.gid }, from);
          return;
        }
        if ((body.t === 'clk?' || body.t === 'clk') && typeof body.g === 'string' && typeof body.k === 'string') {
          const game = current.find((item) => item.gid === body.g);
          if (!game || game.status !== 'live' || gameKey(game) !== body.k) return;
          const mover = game[turnOfGame(game)];
          if (body.t === 'clk?') {
            if (mover?.sid !== person.id || mover.bot > 0) return;
            send({ t: 'clk', g: body.g, k: body.k, ms: Math.round(performance.now() - latestTurnStart(game)) }, from);
            return;
          }
          if (mover?.sid !== from || typeof body.ms !== 'number' || !Number.isFinite(body.ms) || body.ms < 0 || body.ms > MAX_SYNC_MS)
            return;
          moments.adjust(game.gid, body.k, body.ms);
        }
      }),
    [latestTurnStart, moments, send, subscribe],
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
            cache.current.delete(sideKey(game.gid, record.s));
            setState(sideKey(game.gid, record.s), null);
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
      const record = table ? cache.current.get(sideKey(table.gid, table.creator.s)) : undefined;
      if (table && record && record.sid === latest.current.me.id)
        setState(sideKey(table.gid, table.creator.s), sideToJson({ ...record, ab: 0, v: record.v + 1 }));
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
    turnStart,
    attended,
    away,
    lookers,
    announceLook,
    sit,
    leaveSeat,
    playBot,
    move,
    resign,
    abort,
    undo,
    claim,
    offerRematch,
    answerRematch,
    reclaim,
    retryBot: () => {
      botBusy.current.clear();
      setBotError(false);
      setBotRetry((value) => value + 1);
    },
  };
}
