import { translate } from '../language';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { botLevel, botMove } from './bots';
import { sharedEngine } from './engine';
import {
  bankedMs,
  clockRuns,
  emptySide,
  movesMadeBy,
  randomId,
  readRoom,
  seekKey,
  seekToJson,
  sideKey,
  sideToJson,
  turnOfGame,
  type ClaimKind,
  type Game,
  type SeekColor,
  type SeekRecord,
  type SideRecord,
  type TimeControl,
} from './protocol';
import { isLegalUci, other, type Side } from './rules';
import { playChessSound, type ChessSound } from './sounds';
import { currentSettings } from './theme';

export interface Role {
  side: Side;
  bot: boolean;
}

interface Seat {
  sides: Side[];
  seat: string;
  at: number;
}

const SEATS_KEY = 'playground.chess.seats';
const BACKUP_KEY = 'playground.chess.backup';
const MAX_BACKUPS = 24;
const BACKUP_MAX_AGE_MS = 12 * 3600 * 1000;
const TURN_KEY = 'playground.chess.turn';
const MAX_TURNS = 8;
const MAX_SEATS = 40;
const GONE_GRACE_MS = 45000;
const FLAG_GRACE_MS = 3000;
const FIRST_MOVE_MS = 30000;
const FIRST_MOVE_WARN_MS = 10000;
const PENDING_STALE_MS = 5000;
const SETTLE_MS = 1400;
const BOT_MIN_THINK_MS = 650;
const BOT_EXTRA_THINK_MS = 700;
const CHECK_INTERVAL_MS = 250;
const KEEP_FINISHED = 16;
const PRUNE_DELAY_MS = 4000;
const ORPHAN_AGE_MS = 10 * 60 * 1000;
const LONE_GAME_AGE_MS = 60 * 1000;
const MAX_SYNC_MS = 24 * 3600 * 1000;

function loadSeats(): Record<string, Seat> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(SEATS_KEY) ?? '{}');
    if (typeof raw !== 'object' || raw === null) return {};
    const seats: Record<string, Seat> = {};
    for (const [gid, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null) continue;
      const seat = value as Record<string, unknown>;
      const sides = Array.isArray(seat.sides) ? seat.sides.filter((side): side is Side => side === 'w' || side === 'b') : [];
      if (typeof seat.seat === 'string' && sides.length > 0) seats[gid] = { sides, seat: seat.seat, at: typeof seat.at === 'number' ? seat.at : 0 };
    }
    return seats;
  } catch {
    return {};
  }
}

function storeSeat(gid: string, seat: Seat): void {
  const seats = { ...loadSeats(), [gid]: seat };
  const kept = Object.entries(seats)
    .sort((left, right) => right[1].at - left[1].at)
    .slice(0, MAX_SEATS);
  try {
    sessionStorage.setItem(SEATS_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    return;
  }
}

interface Backup {
  room: string;
  value: JsonValue;
  at: number;
}

function loadBackups(): Record<string, Backup> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(BACKUP_KEY) ?? '{}');
    if (typeof raw !== 'object' || raw === null) return {};
    const backups: Record<string, Backup> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null) continue;
      const entry = value as Record<string, unknown>;
      if (typeof entry.room === 'string' && typeof entry.at === 'number' && entry.value !== undefined) {
        backups[key] = { room: entry.room, value: entry.value as JsonValue, at: entry.at };
      }
    }
    return backups;
  } catch {
    return {};
  }
}

function storeBackup(roomId: string, key: string, value: JsonValue): void {
  const backups = { ...loadBackups(), [`${roomId}|${key}`]: { room: roomId, value, at: Date.now() } };
  const kept = Object.entries(backups)
    .sort((left, right) => right[1].at - left[1].at)
    .slice(0, MAX_BACKUPS);
  try {
    sessionStorage.setItem(BACKUP_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    return;
  }
}

function loadTurns(): Record<string, { key: string; wall: number }> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(TURN_KEY) ?? '{}');
    if (typeof raw !== 'object' || raw === null) return {};
    const turns: Record<string, { key: string; wall: number }> = {};
    for (const [gid, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null) continue;
      const entry = value as Record<string, unknown>;
      if (typeof entry.key === 'string' && typeof entry.wall === 'number') turns[gid] = { key: entry.key, wall: entry.wall };
    }
    return turns;
  } catch {
    return {};
  }
}

function storedTurnStart(gid: string, key: string): number | null {
  const turn = loadTurns()[gid];
  if (!turn || turn.key !== key) return null;
  return performance.now() - Math.max(0, Date.now() - turn.wall);
}

function storeTurnStart(gid: string, key: string, startedAt: number): void {
  const turns = { ...loadTurns(), [gid]: { key, wall: Date.now() - (performance.now() - startedAt) } };
  const kept = Object.entries(turns)
    .sort((left, right) => right[1].wall - left[1].wall)
    .slice(0, MAX_TURNS);
  try {
    sessionStorage.setItem(TURN_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    return;
  }
}

export function roleIn(game: Game, meId: string): Role | null {
  for (const side of ['w', 'b'] as const) {
    const record = game[side];
    if (record && record.sid === meId && record.bot === 0) return { side, bot: game.bot !== null };
  }
  return null;
}

export const gameKey = (game: Game): string => `${game.gid}:${game.moves.join('')}`;
export const turnKey = (game: Game): string => `${gameKey(game)}|${game.w?.ta ?? ''}|${game.b?.ta ?? ''}`;

interface TurnMoment {
  key: string;
  at: number;
  side: Side;
  runs: boolean;
  length: number;
  cold: boolean;
}

export interface Away {
  since: number;
  left: boolean;
}

interface Moments {
  turns: ReadonlyMap<string, TurnMoment>;
  gone: ReadonlyMap<string, Away & { sid: string }>;
  ended: ReadonlyMap<string, { side: Side; elapsed: number }>;
}

interface MomentStore {
  subscribe: (listener: () => void) => () => void;
  get: () => Moments;
  sync: (games: readonly Game[], meId: string, people: ReadonlyMap<string, Participant>) => void;
  adjust: (gid: string, key: string, elapsed: number) => void;
}

function createMomentStore(): MomentStore {
  let snapshot: Moments = { turns: new Map(), gone: new Map(), ended: new Map() };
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
      const ended = new Map(snapshot.ended);
      let changed = false;
      for (const game of games) {
        if (game.status !== 'live') {
          const entry = turns.get(game.gid);
          if (entry) {
            if (game.status === 'over' && entry.runs && game.moves.length === entry.length) ended.set(game.gid, { side: entry.side, elapsed: now - entry.at });
            turns.delete(game.gid);
            changed = true;
          }
          changed = gone.delete(game.gid) || changed;
          continue;
        }
        const role = roleIn(game, meId);
        const key = turnKey(game);
        const previous = turns.get(game.gid);
        if (previous?.key !== key) {
          const side = turnOfGame(game);
          const mine = role !== null && side === role.side;
          const at = (mine ? storedTurnStart(game.gid, key) : null) ?? now;
          if (mine) storeTurnStart(game.gid, key, at);
          turns.set(game.gid, { key, at, side, runs: clockRuns(game), length: game.moves.length, cold: previous === undefined && !mine });
          changed = true;
        }
        const opponent = role && !role.bot ? game[other(role.side)] : null;
        const person = opponent ? people.get(opponent.sid) : undefined;
        const known = gone.get(game.gid);
        if (opponent && (!person || person.activity !== 'chess')) {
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
      if (changed) publish({ turns, gone, ended });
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

export interface ChessController {
  games: Game[];
  settled: boolean;
  peopleById: Map<string, Participant>;
  mySeek: SeekRecord | null;
  incoming: SeekRecord[];
  openSeeks: SeekRecord[];
  othersChallenges: SeekRecord[];
  notice: string | null;
  thinking: ReadonlySet<string>;
  engineError: boolean;
  premoves: Record<string, string[]>;
  reclaimable: Game[];
  sound: (sound: ChessSound) => void;
  turnStart: (game: Game) => number | null;
  endedElapsed: (game: Game) => { side: Side; elapsed: number } | null;
  firstMoveDeadline: (game: Game) => number | null;
  attended: (game: Game) => boolean;
  away: (game: Game) => Away | null;
  lookers: (gid: string) => string[];
  announceLook: (gid: string) => void;
  createSeek: (tc: TimeControl | null, color: SeekColor, to: string) => void;
  cancelSeek: () => void;
  acceptSeek: (seek: SeekRecord) => string;
  declineSeek: (seek: SeekRecord) => void;
  playBot: (level: number, color: SeekColor, hints: boolean) => string;
  move: (game: Game, uci: string) => void;
  setPremoves: (gid: string, premoves: string[]) => void;
  resign: (game: Game) => void;
  abort: (game: Game) => void;
  offerDraw: (game: Game) => void;
  answerDraw: (game: Game, accept: boolean) => void;
  requestTakeback: (game: Game) => void;
  answerTakeback: (game: Game, accept: boolean) => void;
  claim: (game: Game, kind: ClaimKind) => void;
  offerRematch: (game: Game) => string | null;
  answerRematch: (game: Game, accept: boolean) => string | null;
  reclaim: (game: Game) => void;
  retryBot: () => void;
  dismissNotice: () => void;
}

const isMessage = (body: JsonValue): body is { [key: string]: JsonValue } => typeof body === 'object' && body !== null && !Array.isArray(body);

export function useChess(props: ActivityProps, onJoinGame: (gid: string) => void): ChessController {
  const { me, people, state, setState, send, subscribe, roomId } = props;
  const room = useMemo(() => readRoom(state), [state]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const [waited, setWaited] = useState(false);
  const settled = waited || Object.keys(state).length > 0 || people.length <= 1;
  const [declined, setDeclined] = useState<ReadonlySet<string>>(new Set());
  const [moments] = useState(createMomentStore);
  const momentSnapshot = useSyncExternalStore(moments.subscribe, moments.get);
  const [notice, setNotice] = useState<string | null>(null);
  const [thinking, setThinking] = useState<ReadonlySet<string>>(new Set());
  const [engineError, setEngineError] = useState(false);
  const [premoves, setPremovesState] = useState<Record<string, string[]>>({});
  const [botRetry, setBotRetry] = useState(0);
  const [looks, setLooks] = useState<ReadonlyMap<string, string>>(new Map());
  const cache = useRef(new Map<string, SideRecord>());
  const confirmed = useRef(new Set<string>());
  const botBusy = useRef(new Set<string>());
  const pendingSince = useRef(new Map<string, number>());
  const syncAsked = useRef(new Set<string>());
  const look = useRef<{ gid: string; announced: boolean }>({ gid: '', announced: false });
  const joinRef = useRef(onJoinGame);
  const latest = useRef({ room, me, peopleById });

  useLayoutEffect(() => {
    latest.current = { room, me, peopleById };
    joinRef.current = onJoinGame;
  });

  useLayoutEffect(() => {
    moments.sync(room.games, me.id, peopleById);
  }, [me.id, moments, peopleById, room.games]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  const sound = useCallback((name: ChessSound): void => {
    if (currentSettings().sound) playChessSound(name);
  }, []);

  const readSide = useCallback((game: Game, side: Side): SideRecord | null => {
    const stored = game[side];
    const cached = cache.current.get(sideKey(game.gid, side));
    if (cached && (!stored || cached.v > stored.v)) return cached;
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
    const values: Record<string, JsonValue> = {};
    for (const [key, entry] of Object.entries(loadBackups())) {
      if (entry.room === roomId && Date.now() - entry.at < BACKUP_MAX_AGE_MS) values[key.slice(roomId.length + 1)] = entry.value;
    }
    const seats = loadSeats();
    for (const game of readRoom(values).games) {
      const seat = seats[game.gid];
      if (!game.bot || game.status !== 'live' || !seat || !game.w || !game.b) continue;
      if (known.has(sideKey(game.gid, 'w')) || known.has(sideKey(game.gid, 'b'))) continue;
      for (const record of [game.w, game.b]) writeSide({ ...record, sid: me.id });
    }
  }, [me.id, roomId, settled, state, writeSide]);

  const turnStart = useCallback(
    (game: Game): number | null => {
      const entry = momentSnapshot.turns.get(game.gid);
      return entry && entry.key === turnKey(game) ? entry.at : null;
    },
    [momentSnapshot],
  );

  const endedElapsed = useCallback((game: Game) => (game.status === 'over' ? (momentSnapshot.ended.get(game.gid) ?? null) : null), [momentSnapshot]);

  const away = useCallback((game: Game): Away | null => {
    const entry = momentSnapshot.gone.get(game.gid);
    return entry ? { since: entry.since, left: entry.left } : null;
  }, [momentSnapshot]);

  const firstMoveDeadline = useCallback(
    (game: Game): number | null => {
      if (!game.tc || game.status !== 'live' || game.moves.length >= 2 || game.bot) return null;
      const entry = momentSnapshot.turns.get(game.gid);
      return entry && entry.key === turnKey(game) ? entry.at + FIRST_MOVE_MS : null;
    },
    [momentSnapshot],
  );

  const attended = useCallback(
    (game: Game): boolean => [game.w, game.b].some((record) => record !== null && record.bot === 0 && peopleById.has(record.sid)),
    [peopleById],
  );

  const lookers = useCallback(
    (gid: string): string[] => [...looks].filter(([id, shown]) => shown === gid && peopleById.get(id)?.activity === 'chess').map(([id]) => id),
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

  const latestTurnStart = useCallback(
    (game: Game): number => {
      const entry = moments.get().turns.get(game.gid);
      return entry && entry.key === turnKey(game) ? entry.at : performance.now();
    },
    [moments],
  );

  const mySeek = useMemo(() => room.seeks.find((seek) => seek.sid === me.id) ?? null, [me.id, room.seeks]);
  const present = (seek: SeekRecord): boolean => {
    const owner = peopleById.get(seek.sid);
    return owner !== undefined && owner.activity === 'chess' && !declined.has(seek.id);
  };
  const incoming = room.seeks.filter((seek) => seek.to === me.id && present(seek));
  const openSeeks = room.seeks.filter((seek) => seek.sid !== me.id && seek.to === '' && present(seek));
  const othersChallenges = room.seeks.filter((seek) => seek.sid !== me.id && seek.to !== '' && seek.to !== me.id && present(seek));

  const personInfo = useCallback(() => {
    const person = latest.current.me;
    return { name: person.name.slice(0, 40), color: person.color, avatar: person.avatar };
  }, []);

  const createSeek = useCallback(
    (tc: TimeControl | null, color: SeekColor, to: string): void => {
      const seek: SeekRecord = { id: randomId(6), sid: me.id, tc, side: color, to, ...personInfo(), at: Date.now() };
      setState(seekKey(me.id), seekToJson(seek));
    },
    [me.id, personInfo, setState],
  );

  const cancelSeek = useCallback((): void => {
    setState(seekKey(me.id), null);
  }, [me.id, setState]);

  const startGame = useCallback(
    (side: Side, options: { tc: TimeControl | null; from: string; vs: string; vsName: string; bot: number; hints: boolean }): string => {
      const gid = randomId(8);
      const seat = randomId(10);
      const record = emptySide({
        gid,
        s: side,
        sid: latest.current.me.id,
        seat,
        ...personInfo(),
        bot: 0,
        hints: options.hints,
        tc: options.tc,
        from: options.from,
        vs: options.vs,
        vsName: options.vsName,
        at: Date.now(),
      });
      writeSide(record);
      const sides: Side[] = [side];
      if (options.bot > 0) {
        const level = botLevel(options.bot);
        writeSide(
          emptySide({
            gid,
            s: other(side),
            sid: latest.current.me.id,
            seat,
            name: level.name,
            color: '#5b6b7b',
            avatar: '',
            bot: options.bot,
            hints: options.hints,
            tc: null,
            from: options.from,
            vs: latest.current.me.id,
            vsName: record.name,
            at: record.at + 1,
          }),
        );
        sides.push(other(side));
      }
      storeSeat(gid, { sides, seat, at: Date.now() });
      return gid;
    },
    [personInfo, writeSide],
  );

  const acceptSeek = useCallback(
    (seek: SeekRecord): string => {
      const side: Side = seek.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : other(seek.side);
      return startGame(side, { tc: seek.tc, from: seek.id, vs: seek.sid, vsName: seek.name, bot: 0, hints: false });
    },
    [startGame],
  );

  const declineSeek = useCallback(
    (seek: SeekRecord): void => {
      setDeclined((current) => new Set([...current, seek.id]));
      send({ t: 'decline', id: seek.id }, seek.sid);
      setNotice(null);
    },
    [send],
  );

  const playBot = useCallback(
    (level: number, color: SeekColor, hints: boolean): string => {
      const side: Side = color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
      const gid = startGame(side, { tc: null, from: `bot${level}`, vs: '', vsName: botLevel(level).name, bot: level, hints });
      void sharedEngine('play').catch(() => {
        setEngineError(true);
      });
      return gid;
    },
    [startGame],
  );

  const appendMove = useCallback(
    (game: Game, side: Side, uci: string, spent: number): void => {
      const record = readSide(game, side);
      if (!record) return;
      const made = movesMadeBy(side, game.moves.length);
      writeSide({ ...record, m: [...record.m.slice(0, made), uci], t: [...record.t.slice(0, made), made === 0 ? 0 : Math.round(spent)], tb: null });
    },
    [readSide, writeSide],
  );

  const move = useCallback(
    (game: Game, uci: string): void => {
      const role = roleIn(game, me.id);
      if (!role || game.status !== 'live' || turnOfGame(game) !== role.side) return;
      const fen = game.replay.fens[game.replay.fens.length - 1] ?? '';
      if (!isLegalUci(fen, uci)) return;
      const spent = clockRuns(game) ? performance.now() - latestTurnStart(game) : 0;
      appendMove(game, role.side, uci, spent);
    },
    [appendMove, latestTurnStart, me.id],
  );

  const setPremoves = useCallback((gid: string, next: string[]): void => {
    setPremovesState((current) => ({ ...current, [gid]: next }));
  }, []);

  const mine = useCallback(
    (game: Game): SideRecord | null => {
      const role = roleIn(game, me.id);
      return role ? readSide(game, role.side) : null;
    },
    [me.id, readSide],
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

  const offerDraw = useCallback(
    (game: Game): void => {
      const record = mine(game);
      const role = roleIn(game, me.id);
      if (!record || !role || game.status !== 'live') return;
      const om = movesMadeBy(other(role.side), game.moves.length);
      if (record.dr && record.dr.om === om) return;
      writeSide({ ...record, dr: { n: randomId(6), om } });
    },
    [me.id, mine, writeSide],
  );

  const answerDraw = useCallback(
    (game: Game, accept: boolean): void => {
      const record = mine(game);
      const offer = game.drawOffer;
      if (!record || !offer || offer.by === record.s) return;
      writeSide(accept ? { ...record, da: { n: offer.n, at: game.moves.length } } : { ...record, dx: offer.n });
    },
    [mine, writeSide],
  );

  const truncate = useCallback(
    (game: Game, side: Side, to: number, patch: Partial<SideRecord>): void => {
      const record = readSide(game, side);
      if (!record) return;
      const keep = movesMadeBy(side, to);
      writeSide({ ...record, m: record.m.slice(0, keep), t: record.t.slice(0, keep), ...patch });
    },
    [readSide, writeSide],
  );

  const requestTakeback = useCallback(
    (game: Game): void => {
      const role = roleIn(game, me.id);
      const record = mine(game);
      if (!role || !record || game.status !== 'live') return;
      const length = game.moves.length;
      const to = turnOfGame(game) === role.side ? length - 2 : length - 1;
      if (to < 0 || movesMadeBy(role.side, length) === 0) return;
      if (role.bot) {
        botBusy.current.delete(gameKey(game));
        truncate(game, role.side, to, { tb: null });
        truncate(game, other(role.side), to, {});
        return;
      }
      if (record.tb && record.tb.at === length) return;
      writeSide({ ...record, tb: { n: randomId(6), at: length, to } });
    },
    [me.id, mine, truncate, writeSide],
  );

  const answerTakeback = useCallback(
    (game: Game, accept: boolean): void => {
      const record = mine(game);
      const request = game.takeback;
      if (!record || !request || request.by === record.s) return;
      if (accept) truncate(game, record.s, request.to, { ta: request.n });
      else writeSide({ ...record, tx: request.n });
    },
    [mine, truncate, writeSide],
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
      const existing = latest.current.room.games.find((item) => item.creator.from === offer.n && roleIn(item, me.id) !== null);
      if (existing) return existing.gid;
      if (confirmed.current.has(`rm:${offer.n}`)) return null;
      confirmed.current.add(`rm:${offer.n}`);
      return startGame(other(role.side), { tc: game.tc, from: offer.n, vs: opponent.sid, vsName: opponent.name, bot: 0, hints: false });
    },
    [me.id, mine, startGame, writeSide],
  );

  const offerRematch = useCallback(
    (game: Game): string | null => {
      const role = roleIn(game, me.id);
      const record = mine(game);
      if (!role || !record || game.status !== 'over') return null;
      if (role.bot) {
        const level = game.bot?.level ?? 1;
        return playBot(level, role.side, record.hints);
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
      const seats = loadSeats();
      const seat = seats[game.gid];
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
    return room.games.filter((game) => {
      const seat = seats[game.gid];
      if (!seat || game.status === 'over') return false;
      return seat.sides.some((side) => {
        const record = game[side];
        return record !== null && record.seat === seat.seat && record.sid !== me.id;
      });
    });
  }, [me.id, room.games]);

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
    if (!mySeek) return;
    for (const game of room.games) {
      if (game.status !== 'pending' || game.creator.vs !== me.id || game.creator.from !== mySeek.id || confirmed.current.has(game.gid)) continue;
      confirmed.current.add(game.gid);
      const side = other(game.creator.s);
      const seat = randomId(10);
      writeSide(
        emptySide({
          gid: game.gid,
          s: side,
          sid: me.id,
          seat,
          ...personInfo(),
          bot: 0,
          hints: false,
          tc: game.creator.tc,
          from: game.creator.from,
          vs: game.creator.sid,
          vsName: game.creator.name,
          at: Date.now(),
        }),
      );
      storeSeat(game.gid, { sides: [side], seat, at: Date.now() });
      setState(seekKey(me.id), null);
      joinRef.current(game.gid);
      return;
    }
  }, [me.id, mySeek, personInfo, room.games, setState, writeSide]);

  useEffect(() => {
    const offers = new Set<string>();
    for (const game of room.games) {
      const role = roleIn(game, me.id);
      const record = role ? game[role.side] : null;
      if (record?.rm) offers.add(record.rm);
    }
    for (const game of room.games) {
      if (game.status !== 'pending' || game.creator.vs !== me.id || !offers.has(game.creator.from) || confirmed.current.has(game.gid)) continue;
      confirmed.current.add(game.gid);
      const side = other(game.creator.s);
      const seat = randomId(10);
      writeSide(
        emptySide({
          gid: game.gid,
          s: side,
          sid: me.id,
          seat,
          ...personInfo(),
          bot: 0,
          hints: false,
          tc: game.creator.tc,
          from: game.creator.from,
          vs: game.creator.sid,
          vsName: game.creator.name,
          at: Date.now(),
        }),
      );
      storeSeat(game.gid, { sides: [side], seat, at: Date.now() });
      joinRef.current(game.gid);
      return;
    }
    const origins = new Set(room.games.flatMap((game) => [game.w?.from ?? '', game.b?.from ?? '']).filter(Boolean));
    for (const game of room.games) {
      const role = roleIn(game, me.id);
      if (!role || role.bot || game.status !== 'over') continue;
      const record = game[role.side];
      const opponent = game[other(role.side)];
      if (!record?.rm || !opponent?.rm || origins.has(record.rm) || origins.has(opponent.rm) || me.id > opponent.sid) continue;
      if (confirmed.current.has(`rm:${opponent.rm}`)) continue;
      confirmed.current.add(`rm:${opponent.rm}`);
      const gid = startGame(other(role.side), { tc: game.tc, from: opponent.rm, vs: opponent.sid, vsName: opponent.name, bot: 0, hints: false });
      joinRef.current(gid);
      return;
    }
  }, [me.id, personInfo, room.games, startGame, writeSide]);

  useEffect(() => {
    for (const game of room.games) {
      const role = roleIn(game, me.id);
      if (!role || game.status !== 'live') continue;
      const record = readSide(game, role.side);
      const opponent = game[other(role.side)];
      if (record?.tb && opponent?.ta === record.tb.n) {
        const keep = movesMadeBy(role.side, record.tb.to);
        writeSide({ ...record, m: record.m.slice(0, keep), t: record.t.slice(0, keep), tb: null });
      }
    }
  }, [me.id, readSide, room.games, writeSide]);

  useEffect(() => {
    const now = performance.now();
    const rematchNonces = new Set(room.games.flatMap((game) => [game.w?.rm ?? '', game.b?.rm ?? '']).filter(Boolean));
    let deadline = Infinity;
    for (const game of room.games) {
      if (game.status !== 'pending' || game.creator.sid !== me.id || game.creator.bot > 0) continue;
      const seekAlive = room.seeks.some((seek) => seek.sid === game.creator.vs && seek.id === game.creator.from);
      const stale = !peopleById.has(game.creator.vs) || (!seekAlive && !rematchNonces.has(game.creator.from));
      if (!stale) {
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
        for (const game of latest.current.room.games) {
          const since = pendingSince.current.get(game.gid);
          if (game.status !== 'pending' || game.creator.sid !== latest.current.me.id || since === undefined || at - since < PENDING_STALE_MS - 50) continue;
          const record = readSide(game, game.creator.s);
          if (record && record.ab === null) {
            writeSide({ ...record, ab: 0 });
            setNotice(translate('That challenge is no longer available'));
          }
        }
      },
      Math.max(0, deadline - now),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [me.id, peopleById, readSide, room.games, room.seeks, writeSide]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = performance.now();
      for (const game of latest.current.room.games) {
        const role = roleIn(game, latest.current.me.id);
        if (!role || role.bot || !game.tc || game.status !== 'live') continue;
        const record = readSide(game, role.side);
        if (!record) continue;
        const turn = turnOfGame(game);
        const elapsed = now - latestTurnStart(game);
        if (game.moves.length < 2) {
          const limit = turn === role.side ? FIRST_MOVE_MS : FIRST_MOVE_MS + FLAG_GRACE_MS;
          if (elapsed > limit && record.ab === null) writeSide({ ...record, ab: game.moves.length, ai: turn });
          continue;
        }
        if (!clockRuns(game)) continue;
        const remaining = bankedMs(game.tc, game.spent, turn, game.moves.length) - elapsed;
        if (turn === role.side && remaining <= 0 && record.fl === null) writeSide({ ...record, fl: game.moves.length });
        if (turn !== role.side && remaining < -FLAG_GRACE_MS && record.cl === null) writeSide({ ...record, cl: { k: 'time', at: game.moves.length } });
      }
    }, CHECK_INTERVAL_MS);
    return () => {
      window.clearInterval(interval);
    };
  }, [latestTurnStart, readSide, writeSide]);

  useEffect(() => {
    for (const game of room.games) {
      const role = roleIn(game, me.id);
      if (!role?.bot || game.status !== 'live' || !game.bot || turnOfGame(game) !== game.bot.side) continue;
      const key = gameKey(game);
      if (botBusy.current.has(key)) continue;
      botBusy.current.add(key);
      const fen = game.replay.fens[game.replay.fens.length - 1] ?? '';
      const level = game.bot.level;
      const botSide = game.bot.side;
      const startedAt = performance.now();
      setThinking((current) => new Set([...current, game.gid]));
      void (async () => {
        try {
          const engine = await sharedEngine('play');
          setEngineError(false);
          const uci = await botMove(engine, fen, level);
          const wait = BOT_MIN_THINK_MS + Math.random() * BOT_EXTRA_THINK_MS - (performance.now() - startedAt);
          if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
          const current = latest.current.room.games.find((item) => item.gid === game.gid);
          if (!current || gameKey(current) !== key || current.status !== 'live' || !botBusy.current.has(key)) return;
          if (!uci) {
            botBusy.current.delete(key);
            setBotRetry((count) => count + 1);
            return;
          }
          appendMove(current, botSide, uci, 0);
        } catch {
          setEngineError(true);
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
  }, [appendMove, botRetry, me.id, room.games]);

  useEffect(() => {
    for (const [gid, entry] of momentSnapshot.turns) {
      if (!entry.cold || !entry.runs || syncAsked.current.has(entry.key)) continue;
      const game = room.games.find((item) => item.gid === gid);
      const mover = game?.[entry.side];
      if (!game || !mover || mover.bot > 0 || mover.sid === me.id || !peopleById.has(mover.sid)) continue;
      syncAsked.current.add(entry.key);
      send({ t: 'clk?', g: gid, k: entry.key }, mover.sid);
    }
  }, [me.id, momentSnapshot, peopleById, room.games, send]);

  useEffect(
    () =>
      subscribe((body: JsonValue, from: string) => {
        if (!isMessage(body)) return;
        const { room: currentRoom, me: currentMe, peopleById: currentPeople } = latest.current;
        if (body.t === 'decline' && typeof body.id === 'string') {
          const current = currentRoom.seeks.find((seek) => seek.sid === currentMe.id);
          if (current?.id !== body.id || current.to !== from) return;
          setState(seekKey(currentMe.id), null);
          const name = currentPeople.get(from)?.name ?? translate('They');
          setNotice(translate('{0} declined your challenge', name));
          return;
        }
        if (body.t === 'look' && typeof body.g === 'string') {
          const gid = body.g.slice(0, 16);
          setLooks((current) => {
            if (current.get(from) === gid) return current;
            const next = new Map(current);
            next.set(from, gid);
            return next;
          });
          if (body.ask === true && look.current.announced) send({ t: 'look', g: look.current.gid }, from);
          return;
        }
        if ((body.t === 'clk?' || body.t === 'clk') && typeof body.g === 'string' && typeof body.k === 'string') {
          const game = currentRoom.games.find((item) => item.gid === body.g);
          if (!game || game.status !== 'live' || turnKey(game) !== body.k) return;
          const mover = game[turnOfGame(game)];
          if (body.t === 'clk?') {
            if (mover?.sid !== currentMe.id || mover.bot > 0) return;
            send({ t: 'clk', g: body.g, k: body.k, ms: Math.round(performance.now() - latestTurnStart(game)) }, from);
            return;
          }
          if (mover?.sid !== from || typeof body.ms !== 'number' || !Number.isFinite(body.ms) || body.ms < 0 || body.ms > MAX_SYNC_MS) return;
          moments.adjust(game.gid, body.k, body.ms);
        }
      }),
    [latestTurnStart, moments, send, setState, subscribe],
  );

  useEffect(() => {
    if (!mySeek?.to) return;
    if (!peopleById.has(mySeek.to)) setState(seekKey(me.id), null);
  }, [me.id, mySeek, peopleById, setState]);

  const gameCount = room.games.length;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { room: current, me: person, peopleById: everyone } = latest.current;
      const seats = loadSeats();
      const now = Date.now();
      const keep = new Set(
        current.games
          .filter((game) => game.status === 'over' && game.w && game.b)
          .slice(0, KEEP_FINISHED)
          .map((game) => game.gid),
      );
      const inChess = [...everyone.values()].filter((item) => item.activity === 'chess').map((item) => item.id);
      const janitor = inChess.length > 0 && inChess.every((id) => id >= person.id);
      for (const game of current.games) {
        const records = [game.w, game.b].filter((record): record is SideRecord => record !== null);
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
      if (!janitor) return;
      for (const seek of current.seeks) {
        if (!everyone.has(seek.sid) && now - seek.at > ORPHAN_AGE_MS) setState(seekKey(seek.sid), null);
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

  const seekRef = useRef(mySeek);
  useEffect(() => {
    seekRef.current = mySeek;
  }, [mySeek]);
  useEffect(
    () => () => {
      if (seekRef.current) setState(seekKey(latest.current.me.id), null);
    },
    [setState],
  );

  return {
    games: room.games,
    settled,
    peopleById,
    mySeek,
    incoming,
    openSeeks,
    othersChallenges,
    notice,
    thinking,
    engineError,
    premoves,
    reclaimable,
    sound,
    turnStart,
    endedElapsed,
    firstMoveDeadline,
    attended,
    away,
    lookers,
    announceLook,
    createSeek,
    cancelSeek,
    acceptSeek,
    declineSeek,
    playBot,
    move,
    setPremoves,
    resign,
    abort,
    offerDraw,
    answerDraw,
    requestTakeback,
    answerTakeback,
    claim,
    offerRematch,
    answerRematch,
    reclaim,
    retryBot: () => {
      botBusy.current.clear();
      setEngineError(false);
      setBotRetry((current) => current + 1);
    },
    dismissNotice: () => {
      setNotice(null);
    },
  };
}

export { FIRST_MOVE_MS, FIRST_MOVE_WARN_MS, GONE_GRACE_MS };
