import { mayReveal } from '../secretFlows';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import type { Participant } from '../meet/types';
import { CARD_VALUES, cardOfValue } from './cards';
import { MARKER, createToken, shuffle } from './lock';
import { createLockClient, type LockClient } from './lockClient';
import {
  KEYS,
  MAX_GUESS_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SETTING_KEYS,
  activeSeats,
  cardKey,
  initialFlow,
  memberKey,
  memberValue,
  passKey,
  readAck,
  readAnswer,
  readBallot,
  readBox,
  readFlow,
  readGame,
  readGuess,
  readLeft,
  readMembers,
  readPass,
  readPlays,
  readRelease,
  readSettings,
  referee,
  rekeyKey,
  releaseKey,
  releaseValue,
  roleReleaseKey,
  rolePassKey,
  roleRekeyKey,
  seatKey,
  type Ballot,
  type Epoch,
  type Flow,
  type Game,
  type Member,
  type Phase,
  type Seat,
  type Settings,
} from './rules';
import {
  adoptPlayerId,
  epochKeys,
  hasSecrets,
  knownPids,
  leftProof,
  openWord,
  patchRound,
  peekRound,
  playerId,
  randomHex,
  roundKeys,
  sealWord,
  voteHash,
  wordCommit,
  type EpochKeys,
  type RoundKeys,
} from './secret';

const ACTIVITY = 'piste';
const SETTLE_MS = 1200;
const TICK_MS = 300;
const REWRITE_AFTER_MS = 2500;
const FLOW_REPAIR_MS = 3500;
const CHUNK = 8;
const BEAT_MS = 2000;
const SILENT_MS = 6000;
const NOTICE_PHASES: readonly Phase[] = ['secret', 'play', 'explain', 'vote', 'tally'];

export type Role = 'giver' | 'tracker' | 'bluffer';

interface DeckSpec {
  tag: string;
  size: number;
  holders: readonly number[];
  need: number;
  pass: (index: number) => string;
  rekey: (index: number) => string;
  release: (index: number) => string;
}

interface DeckView {
  passes: (string[] | null)[];
  rekeys: (string[] | null)[];
  releases: Map<number, string>[];
  sealed: string[];
}

export interface HandCard {
  slot: number;
  pos: number;
  card: number | null;
}

export interface TrailCard {
  seat: number;
  lap: number;
  card: number | null;
}

export interface PlayerView {
  seat: number;
  name: string;
  color: string;
  avatar: string;
  person: Participant | null;
  present: boolean;
  out: boolean;
  isMe: boolean;
  total: number;
}

export interface Model {
  ready: boolean;
  supported: boolean;
  game: Game | null;
  flow: Flow | null;
  settings: Settings;
  lobby: { member: Member; person: Participant | null; isMe: boolean }[];
  watchers: Participant[];
  joined: boolean;
  players: PlayerView[];
  mySeat: number;
  role: Role | null;
  word: string | null;
  hand: HandCard[];
  trail: TrailCard[][];
  bluffer: number;
  answer: string | null;
  myVote: number | null;
  voteReady: boolean;
  voted: boolean[];
  acked: boolean[];
  guessSent: string | null;
  progress: { done: number; total: number; holders: { seat: number; done: boolean }[] };
  trackersLeft: number[];
  waitingNext: boolean;
  isGm: boolean;
  starting: boolean;
}

export interface Actions {
  join: () => void;
  leaveLobby: () => void;
  start: () => void;
  setting: (key: string, value: JsonValue) => void;
  ack: () => void;
  lockWord: (word: string) => void;
  play: (slot: number, pos: number) => void;
  vote: (target: number) => void;
  guess: (text: string) => void;
  leaveGame: () => void;
  joinNext: () => void;
}

const parsed = new WeakMap<object, { tag: string; value: string[] | null }>();

function cachedPass(value: JsonValue | undefined, tag: string, longest: number): string[] | null {
  if (typeof value !== 'object' || value === null) return null;
  const hit = parsed.get(value);
  if (hit?.tag === `${tag}:${longest}`) return hit.value;
  const result = readPass(value, tag, longest);
  parsed.set(value, { tag: `${tag}:${longest}`, value: result });
  return result;
}

function readDeck(state: Readonly<Record<string, JsonValue>>, spec: DeckSpec): DeckView {
  const count = spec.holders.length;
  const passes = spec.holders.map((_, index) => cachedPass(state[spec.pass(index)], spec.tag, spec.size));
  const rekeys = spec.holders.map((_, index) => (index < count - 1 ? cachedPass(state[spec.rekey(index)], spec.tag, spec.size) : null));
  const releases = spec.holders.map((_, index) => readRelease(state[spec.release(index)], spec.tag, spec.size));
  const last = passes[count - 1];
  const sealed = count === 1 ? (last?.length === spec.size ? last : []) : (rekeys[count - 2] ?? []);
  return { passes: passes.map((pass) => (pass && pass.length === spec.size ? pass : null)), rekeys, releases, sealed };
}

function pictureSpec(epoch: Epoch, gid: string): DeckSpec {
  return {
    tag: `${gid}/${epoch.id}`,
    size: epoch.cards.length,
    holders: epoch.holders,
    need: epoch.need,
    pass: (index) => passKey(epoch.slot, index),
    rekey: (index) => rekeyKey(epoch.slot, index),
    release: (index) => releaseKey(epoch.slot, index),
  };
}

function roleSpec(flow: Flow): DeckSpec | null {
  if (flow.rid === '' || flow.order.length < 2) return null;
  const size = flow.order.length - 1;
  return { tag: flow.rid, size, holders: flow.order, need: size, pass: rolePassKey, rekey: roleRekeyKey, release: roleReleaseKey };
}

const PHASE_ORDER: readonly Phase[] = ['deal', 'pick', 'secret', 'play', 'explain', 'vote', 'tally', 'reveal', 'guess', 'answer', 'points', 'over'];
const phaseAt = (phase: Phase): number => PHASE_ORDER.indexOf(phase);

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

export function useGame({ roomId, me, people, state, setState, send, subscribe }: ActivityProps): { model: Model; actions: Actions } {
  const supported = typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined';
  const [pid, setPid] = useState(() => playerId(roomId,me.id));
  const waited = useWaited(SETTLE_MS);
  const clientRef = useRef<LockClient | null>(null);
  const [opened, setOpened] = useState<{ g: string; values: ReadonlyMap<string, string> }>({ g: '', values: new Map() });
  const [secret, setSecret] = useState<{ key: string; word: string | null } | null>(null);
  const flights = useRef(new Set<string>());
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const client = createLockClient();
    clientRef.current = client;
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, []);

  const put = useCallback(
    (key: string, value: JsonValue): void => {
      if (JSON.stringify(stateRef.current[key] ?? null) === JSON.stringify(value)) return;
      stateRef.current = { ...stateRef.current, [key]: value };
      setState(key, value);
    },
    [setState],
  );

  const heard = useRef(new Map<string, number>());
  const peopleRef = useRef(people);
  useLayoutEffect(() => {
    peopleRef.current = people;
  }, [people]);
  useEffect(
    () =>
      subscribe((body, from) => {
        if (typeof body === 'object' && body !== null && !Array.isArray(body) && body.t === 'beat') heard.current.set(from, Date.now());
      }),
    [subscribe],
  );
  const [silent, setSilent] = useState<readonly string[]>([]);
  useEffect(() => {
    let sent = 0;
    const tick = (): void => {
      const now = Date.now();
      if (now - sent >= BEAT_MS) {
        sent = now;
        send({ t: 'beat' });
      }
      const ids = new Set(peopleRef.current.filter((person) => !person.isMe && person.activity === ACTIVITY).map((person) => person.id));
      for (const id of heard.current.keys()) if (!ids.has(id)) heard.current.delete(id);
      for (const id of ids) if (!heard.current.has(id)) heard.current.set(id, now);
      const quiet = [...ids].filter((id) => now - (heard.current.get(id) ?? now) > SILENT_MS).sort();
      setSilent((current) => (current.join() === quiet.join() ? current : quiet));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [send]);

  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const inActivity = useCallback(
    (id: string): boolean => id === me.id || (byId.get(id)?.activity === ACTIVITY && !silent.includes(id)),
    [byId, me.id, silent],
  );
  const members = useMemo(() => readMembers(state), [state]);
  const membersRef = useRef(members);
  useLayoutEffect(() => {
    membersRef.current = members;
  }, [members]);
  const settings = useMemo(() => readSettings(state), [state]);
  const gameValue = state[KEYS.game];
  const flowValue = state[KEYS.flow];
  const game = useMemo(() => readGame(gameValue), [gameValue]);
  const permitted = mayReveal(flowValue);
  const flow = useMemo(() => readFlow(flowValue, game), [flowValue, game]);
  const gid = game?.id ?? '';
  const settled = Object.keys(state).length > 0 || waited;

  const present = useMemo(() => {
    const map = new Map<string, Participant>();
    for (const member of members) {
      const person = byId.get(member.id);
      if (person && inActivity(member.id) && !map.has(member.pid)) map.set(member.pid, person);
    }
    return map;
  }, [byId, inActivity, members]);
  const myMembers = members.filter((member) => member.pid === pid);
  const joined = myMembers.length > 0;
  const seats = useMemo(() => flow?.seats ?? [], [flow]);
  const mySeat = seats.findIndex((seat) => seat.pid === pid);
  const presentSeats = useMemo(
    () => (flow ? flow.seats.map((seat) => (seat.pid === pid ? joined : present.has(seat.pid))) : []),
    [flow, joined, pid, present],
  );

  const epochs = useMemo(() => flow?.epochs ?? [], [flow]);
  const liveIds = useMemo(() => epochs.map((epoch) => epoch.id), [epochs]);
  const decks = useMemo(
    () =>
      epochs.map((epoch) => {
        const spec = pictureSpec(epoch, gid);
        return { epoch, spec, view: readDeck(state, spec) };
      }),
    [epochs, gid, state],
  );
  const myEpochKeys = useMemo(() => {
    const keys = new Map<string, EpochKeys>();
    if (!gid || mySeat < 0) return keys;
    for (const epoch of epochs) {
      if (epoch.holders.includes(mySeat)) keys.set(epoch.id, epochKeys(roomId, pid, gid, epoch.id, epoch.cards.length, liveIds));
    }
    return keys;
  }, [epochs, gid, liveIds, mySeat, pid, roomId]);

  const role = useMemo(() => (flow ? roleSpec(flow) : null), [flow]);
  const roleView = useMemo(() => (role ? readDeck(state, role) : null), [role, state]);
  const myRoleIndex = flow && role ? flow.order.indexOf(mySeat) : -1;
  const rid = flow?.rid ?? '';
  const amGiver = flow !== null && mySeat >= 0 && flow.giver === mySeat;
  const myRoleKeys = useMemo((): RoundKeys | null => {
    if (!gid || !role || myRoleIndex < 0) return null;
    const keys = roundKeys(roomId, pid, gid, role.tag, role.size);
    if (amGiver && (!keys.t || keys.t.length !== role.size - 1)) {
      return patchRound(roomId, pid, gid, role.tag, { t: Array.from({ length: role.size - 1 }, () => createToken()) }) ?? keys;
    }
    return keys;
  }, [amGiver, gid, myRoleIndex, pid, role, roomId]);

  const box = useMemo(() => (role ? readBox(state[KEYS.box], role.tag, role.size - 1) : null), [role, state]);
  const boxForRound = (() => {
    const raw = state[KEYS.box];
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && raw.g === gid ? box : null;
  })();

  useEffect(() => {
    const client = clientRef.current;
    if (!client || !gid || !flow || mySeat < 0) return;
    const run = (flight: string, task: () => Promise<string[]>, done: (values: string[]) => void): void => {
      if (flights.current.has(flight)) return;
      flights.current.add(flight);
      task().then(done, () => {
        flights.current.delete(flight);
      });
    };
    const duties = (spec: DeckSpec, view: DeckView, index: number, keys: EpochKeys | RoundKeys, plain: string[] | null, release: ReadonlySet<number>): void => {
      const count = spec.holders.length;
      if (!view.passes[index]) {
        const input = index === 0 ? plain : view.passes[index - 1];
        if (input && input.length === spec.size) {
          run(
            `${gid}:${spec.tag}:x${index}`,
            () =>
              index < count - 1
                ? client.run({ op: 'shuffle', values: input, key: keys.s })
                : client.run({ op: 'pick', values: input, keys: keys.k.slice(0, spec.size) }),
            (values) => {
              put(spec.pass(index), { e: spec.tag, v: values });
            },
          );
        }
      }
      const last = view.passes[count - 1];
      if (index < count - 1 && last) {
        const input = index === 0 ? last : view.rekeys[index - 1];
        const mine = view.rekeys[index] ?? [];
        const target = Math.min(input?.length ?? 0, spec.need);
        if (input && mine.length < target) {
          const from = mine.length;
          const to = Math.min(target, from + CHUNK);
          run(
            `${gid}:${spec.tag}:y${index}:${to}`,
            () => client.run({ op: 'rekey', values: input.slice(from, to), key: keys.s, keys: keys.k.slice(from, to) }),
            (values) => {
              put(spec.rekey(index), { e: spec.tag, v: [...mine, ...values] });
            },
          );
        }
      }
      const current = view.releases[index] ?? new Map<number, string>();
      const wanted = new Map(current);
      for (const position of release) {
        const key = keys.k[position];
        if (key && !wanted.has(position)) wanted.set(position, key);
      }
      if (wanted.size !== current.size) put(spec.release(index), releaseValue(spec.tag, wanted));
    };
    for (const { epoch, spec, view } of decks) {
      const index = epoch.holders.indexOf(mySeat);
      const keys = myEpochKeys.get(epoch.id);
      if (index < 0 || !keys) continue;
      const release = new Set<number>();
      flow.hands.forEach((hand, seat) => {
        if (seat === mySeat) return;
        for (const [slot, position] of hand) if (slot === epoch.slot && position !== undefined) release.add(position);
      });
      for (const entry of flow.table) if (entry[0] !== mySeat && entry[1] === epoch.slot && entry[2] !== undefined) release.add(entry[2]);
      const plain = epoch.cards.map((card) => CARD_VALUES[card] ?? '4');
      duties(spec, view, index, keys, plain, release);
    }
    if (role && roleView && myRoleIndex >= 0 && myRoleKeys) {
      const own = myRoleIndex - 1;
      const release = new Set<number>();
      for (let position = 0; position < role.size; position++) if (position !== own) release.add(position);
      const at = phaseAt(flow.phase);
      const myValue = own >= 0 ? opened.values.get(`r:${role.tag}:${own}`) : undefined;
      const revealOwn = (myValue === MARKER && at >= phaseAt('tally')) || at >= phaseAt('answer') || (flow.void !== '' && flow.phase === 'points');
      if (permitted && own >= 0 && revealOwn) release.add(own);
      const plain = amGiver && myRoleKeys.t ? [MARKER, ...myRoleKeys.t] : null;
      duties(role, roleView, myRoleIndex, myRoleKeys, plain, release);
    }
  }, [permitted, amGiver, decks, flow, gid, myEpochKeys, myRoleIndex, myRoleKeys, mySeat, opened.values, put, role, roleView]);

  const plays = useMemo(() => {
    if (!flow || !game) return [];
    return flow.seats.map((_, seat) => {
      const allowed = new Set([...(flow.hands[seat] ?? []), ...flow.table.filter((entry) => entry[0] === seat).map((entry) => [entry[1], entry[2]])].map((pos) => `${pos[0]}:${pos[1]}`));
      const seen = new Set<string>();
      const list: { s: number; p: number; k: string }[] = [];
      for (const play of readPlays(state, game, flow.rid, seat)) {
        const id = `${play.s}:${play.p}`;
        if (!allowed.has(id) || seen.has(id)) break;
        seen.add(id);
        list.push(play);
      }
      return list;
    });
  }, [flow, game, state]);

  useEffect(() => {
    const client = clientRef.current;
    if (!client || !gid || !flow) return;
    const items: { id: string; value: string; keys: string[] }[] = [];
    const want = (id: string, value: string | undefined, keys: (string | undefined)[]): void => {
      if (opened.g === gid && opened.values.has(id)) return;
      if (value === undefined || keys.some((key) => key === undefined)) return;
      items.push({ id, value, keys: keys.filter((key): key is string => key !== undefined) });
    };
    for (const { epoch, view } of decks) {
      const mine = myEpochKeys.get(epoch.id);
      const myIndex = epoch.holders.indexOf(mySeat);
      for (const [slot, position] of flow.hands[mySeat] ?? []) {
        if (slot !== epoch.slot || position === undefined || !mine || myIndex < 0) continue;
        want(
          `c:${epoch.id}:${position}`,
          view.sealed[position],
          epoch.holders.map((_, index) => (index === myIndex ? mine.k[position] : view.releases[index]?.get(position))),
        );
      }
      plays.forEach((list, seat) => {
        const ownerIndex = epoch.holders.indexOf(seat);
        for (const play of list) {
          if (play.s !== epoch.slot || ownerIndex < 0) continue;
          want(
            `c:${epoch.id}:${play.p}`,
            view.sealed[play.p],
            epoch.holders.map((_, index) => (index === ownerIndex ? play.k : view.releases[index]?.get(play.p))),
          );
        }
      });
    }
    if (role && roleView) {
      for (let position = 0; position < role.size; position++) {
        const ownerIndex = position + 1;
        want(
          `r:${role.tag}:${position}`,
          roleView.sealed[position],
          role.holders.map((_, index) =>
            index === ownerIndex && index === myRoleIndex ? myRoleKeys?.k[position] : roleView.releases[index]?.get(position),
          ),
        );
      }
    }
    if (items.length === 0) return;
    const flight = `open:${gid}:${items.map((item) => item.id).join(',')}`;
    if (flights.current.has(flight)) return;
    flights.current.add(flight);
    client.run({ op: 'open', items: items.map(({ value, keys }) => ({ value, keys })) }).then(
      (values) => {
        setOpened((current) => {
          const next = new Map(current.g === gid ? current.values : []);
          items.forEach((item, index) => {
            const value = values[index];
            if (value !== undefined && (!item.id.startsWith('c:') || cardOfValue(value) !== null)) next.set(item.id, value);
          });
          return { g: gid, values: next };
        });
      },
      () => {
        flights.current.delete(flight);
      },
    );
  }, [decks, flow, gid, myEpochKeys, myRoleIndex, myRoleKeys, mySeat, opened, plays, role, roleView]);

  const openedValues = opened.g === gid ? opened.values : null;
  const cardAt = useCallback(
    (epochId: string, position: number): number | null => {
      const value = openedValues?.get(`c:${epochId}:${position}`);
      return value === undefined ? null : cardOfValue(value);
    },
    [openedValues],
  );
  const cards = useMemo(() => {
    const map = new Map<string, number>();
    for (const epoch of epochs) {
      for (let position = 0; position < epoch.cards.length; position++) {
        const card = cardAt(epoch.id, position);
        if (card !== null) map.set(cardKey(epoch.id, position), card);
      }
    }
    return map;
  }, [cardAt, epochs]);

  const roleValues = useMemo(() => {
    if (!role) return [];
    return Array.from({ length: role.size }, (_, position) => openedValues?.get(`r:${role.tag}:${position}`) ?? null);
  }, [openedValues, role]);
  const publicRoleValues = useMemo(() => {
    if (!role || !roleView) return [];
    return roleValues.map((value, position) => {
      const ownerIndex = position + 1;
      return roleView.releases[ownerIndex]?.has(position) === true ? value : null;
    });
  }, [role, roleValues, roleView]);
  const publicBluffer = useMemo(() => {
    if (!flow) return -1;
    const index = publicRoleValues.indexOf(MARKER);
    return index >= 0 ? (flow.order[index + 1] ?? -1) : -1;
  }, [flow, publicRoleValues]);
  const myOwn = myRoleIndex - 1;
  const myValue = myOwn >= 0 ? (roleValues[myOwn] ?? null) : null;
  const myRole: Role | null = amGiver ? 'giver' : myValue === null ? null : myValue === MARKER ? 'bluffer' : 'tracker';

  const secretKey = myRole === 'tracker' && boxForRound && myValue ? `${gid}:${rid}:${myValue.slice(0, 16)}:${boxForRound.c}` : '';
  useEffect(() => {
    if (!secretKey || !boxForRound || !myValue) return;
    const flight = `word:${secretKey}`;
    if (flights.current.has(flight)) return;
    flights.current.add(flight);
    void openWord(boxForRound.b, myValue, `${gid}:${rid}`).then((found) => {
      const word = found && wordCommit(gid, rid, found.w, found.n) === boxForRound.c ? found.w : null;
      if (found && word) patchRound(roomId, pid, gid, rid, { w: found.w, n: found.n });
      setSecret((current) => (current?.key === secretKey && current.word === word ? current : { key: secretKey, word }));
    });
  }, [boxForRound, gid, myValue, pid, rid, roomId, secretKey]);
  const localRound = gid && rid && myRoleIndex >= 0 ? peekRound(roomId, pid, gid, rid) : null;
  const myWord = myRole === 'giver' ? (localRound?.w ?? null) : myRole === 'tracker' && secret?.key === secretKey ? secret.word : null;
  const knownWord = localRound?.w ?? '';
  const knownNonce = localRound?.n ?? '';
  const trackersLeft = useMemo(() => {
    if (!flow || !game || !NOTICE_PHASES.includes(flow.phase) || flow.void !== '') return [];
    return flow.part.filter((seat) => {
      if (seat === flow.giver || seat === mySeat || !flow.out.includes(seat)) return false;
      const proof = readLeft(state, game, flow.rid, seat);
      return proof !== null && (knownWord === '' || knownNonce === '' || leftProof(game.id, flow.rid, seat, knownWord, knownNonce) === proof);
    });
  }, [flow, game, knownNonce, knownWord, mySeat, state]);

  const answerValue = state[KEYS.ans];
  const answer = useMemo(() => {
    const raw = readAnswer(answerValue, rid);
    if (!raw || !boxForRound || !gid) return null;
    return wordCommit(gid, rid, raw.w, raw.n) === boxForRound.c ? raw.w : null;
  }, [answerValue, boxForRound, gid, rid]);

  useEffect(() => {
    if (!flow || !gid || mySeat < 0) return;
    const revealing = flow.phase === 'answer' || (flow.phase === 'points' && flow.void !== '');
    if (!permitted || !revealing || answer !== null || (flow.void === '' && publicBluffer !== flow.bluffer)) return;
    const local = peekRound(roomId, pid, gid, rid);
    const giverHere = presentSeats[flow.giver] === true;
    if (local?.w && local.n && (amGiver || !giverHere)) put(KEYS.ans, { g: gid, r: rid, w: local.w, n: local.n });
  }, [permitted, publicBluffer, amGiver, answer, flow, gid, mySeat, pid, presentSeats, put, rid, roomId]);

  const [lastWord, setLastWord] = useState<{ round: number; word: string } | null>(null);
  const [leftGame, setLeftGame] = useState('');
  useEffect(() => {
    if (!flow || !amGiver || flow.phase !== 'pick' || !myRoleKeys?.t || !role || boxForRound) return;
    if (!lastWord || lastWord.round !== flow.round) return;
    const flight = `box:${gid}:${rid}`;
    if (flights.current.has(flight)) return;
    flights.current.add(flight);
    const nonce = randomHex(16);
    const tokens = shuffle(myRoleKeys.t);
    void sealWord(tokens, `${gid}:${rid}`, lastWord.word, nonce).then((boxes) => {
      patchRound(roomId, pid, gid, rid, { w: lastWord.word, n: nonce });
      put(KEYS.box, { g: gid, r: rid, c: wordCommit(gid, rid, lastWord.word, nonce), b: boxes as unknown as JsonValue });
    });
  }, [amGiver, boxForRound, flow, gid, lastWord, myRoleKeys, pid, put, rid, role, roomId]);

  const ballots = useMemo((): (Ballot | null)[] => {
    if (!flow || !game) return [];
    return flow.seats.map((_, seat) => readBallot(state, game, flow.rid, seat, flow.seats.length));
  }, [flow, game, state]);
  const acks = useMemo(() => (flow && game ? flow.seats.map((_, seat) => readAck(state, game, seat)) : []), [flow, game, state]);
  const voteNonce = useMemo(() => {
    if (!gid || !rid || myRoleIndex < 0 || !flow || (flow.phase !== 'vote' && flow.phase !== 'tally')) return null;
    const local = peekRound(roomId, pid, gid, rid);
    if (local?.v) return local.v;
    return patchRound(roomId, pid, gid, rid, { v: randomHex(16) })?.v ?? null;
  }, [flow, gid, myRoleIndex, pid, rid, roomId]);
  const myBallot = mySeat >= 0 ? (ballots[mySeat] ?? null) : null;
  const myHash = flow?.phase === 'tally' ? (flow.hs[mySeat] ?? '') : (myBallot?.h ?? '');
  const myVote = useMemo(() => {
    if (!flow || !voteNonce || myHash === '') return null;
    return flow.part.find((target) => voteHash(gid, rid, mySeat, target, voteNonce) === myHash) ?? null;
  }, [flow, gid, myHash, mySeat, rid, voteNonce]);
  useEffect(() => {
    if (!flow || flow.phase !== 'tally' || mySeat < 0 || !voteNonce || myVote === null || myHash === '' || myBallot?.t === myVote) return;
    put(seatKey('v', mySeat), { g: gid, r: rid, h: myHash, t: myVote, n: voteNonce });
  }, [flow, gid, myBallot, myHash, mySeat, myVote, put, rid, voteNonce]);

  const guessFor = flow && game && flow.bluffer >= 0 ? readGuess(state, game, flow.rid, flow.bluffer) : null;

  const dealt = useMemo(() => {
    if (!flow) return false;
    return flow.hands.every((hand, seat) =>
      hand.every(([slot, position]) => {
        const deck = decks.find((candidate) => candidate.epoch.slot === slot);
        if (!deck || position === undefined || deck.view.sealed[position] === undefined) return false;
        return deck.epoch.holders.every((holder, index) => holder === seat || deck.view.releases[index]?.has(position) === true);
      }),
    );
  }, [decks, flow]);
  const roleReady = useMemo(() => {
    if (!flow || !role || !roleView || !boxForRound) return false;
    if (roleView.sealed.length < role.size) return false;
    for (let position = 0; position < role.size; position++) {
      for (let index = 0; index < role.holders.length; index++) {
        if (index !== position + 1 && roleView.releases[index]?.has(position) !== true) return false;
      }
    }
    return true;
  }, [boxForRound, flow, role, roleView]);

  const quits = useMemo(() => {
    if (!flow || !settled) return [];
    const pids = new Set(members.map((member) => member.pid));
    return flow.seats.map((seat, index) => (pids.has(seat.pid) ? -1 : index)).filter((index) => index >= 0);
  }, [flow, members, settled]);
  const joinerSeats = useMemo((): Seat[] => {
    if (!flow) return [];
    const seated = new Set(flow.seats.map((seat) => seat.pid));
    const list: Seat[] = [];
    for (const member of members) {
      if (seated.has(member.pid) || !present.has(member.pid) || list.some((seat) => seat.pid === member.pid)) continue;
      list.push({ pid: member.pid, n: member.name, c: member.color, a: member.avatar });
    }
    return list;
  }, [flow, members, present]);
  const returning = useMemo(
    () => (flow ? flow.out.filter((seat) => presentSeats[seat] === true) : []),
    [flow, presentSeats],
  );

  const gmId = useMemo(() => {
    const ids = [me.id, ...people.filter((person) => person.activity === ACTIVITY && person.id !== me.id).map((person) => person.id)].sort();
    return ids.find((id) => !silent.includes(id)) ?? me.id;
  }, [me.id, people, silent]);
  const isGm = gmId === me.id && settled;
  const awaySince = useRef(new Map<number, number>());
  const inputRef = useRef<Omit<Parameters<typeof referee>[0], 'now' | 'away'> | null>(null);
  useLayoutEffect(() => {
    inputRef.current =
      game && flow
        ? {
            game,
            flow,
            present: presentSeats,
            quits,
            joiners: joinerSeats,
            returning,
            dealt,
            roleReady,
            acks,
            plays: plays.map((list) => list.map((play) => [play.s, play.p])),
            cards,
            ballots,
            bluffer: publicBluffer,
            guess: guessFor,
            word: answer,
          }
        : null;
  });
  const lastWriteRef = useRef({ g: '', step: 0, at: 0 });
  const tick = useCallback((): void => {
    const input = inputRef.current;
    if (!input) return;
    const now = Date.now();
    const lastBeat = (pid: string): number => {
      let at = 0;
      for (const member of membersRef.current) if (member.pid === pid) at = Math.max(at, heard.current.get(member.id) ?? 0);
      return at > 0 ? Math.min(at, now) : now;
    };
    const away = input.flow.seats.map((seatInfo, seat) => {
      if (input.present[seat] === true) {
        awaySince.current.delete(seat);
        return 0;
      }
      const since = awaySince.current.get(seat) ?? lastBeat(seatInfo.pid);
      awaySince.current.set(seat, since);
      return now - since;
    });
    const next = referee({ ...input, now, away });
    if (!next) return;
    const last = lastWriteRef.current;
    if (last.g === next.g && last.step >= next.step && now - last.at < REWRITE_AFTER_MS) return;
    lastWriteRef.current = { g: next.g, step: next.step, at: now };
    setState(KEYS.flow, next as unknown as JsonValue);
  }, [setState]);
  useEffect(() => {
    if (!isGm) return;
    awaySince.current.clear();
    const timer = window.setInterval(tick, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [isGm, tick]);

  useEffect(() => {
    if (!isGm || !game || flow) return;
    const timer = window.setTimeout(() => {
      const current = readFlow(stateRef.current[KEYS.flow], readGame(stateRef.current[KEYS.game]));
      if (current) return;
      const raw = stateRef.current[KEYS.flow];
      if (raw === undefined || raw === null) setState(KEYS.game, null);
    }, FLOW_REPAIR_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [flow, game, isGm, setState]);

  useEffect(() => {
    if (!settled || !game || !flow || flow.phase === 'over' || mySeat >= 0) return;
    const candidate = knownPids(roomId).find(
      (known) => known !== pid && flow.seats.some((seat) => seat.pid === known) && !present.has(known) && hasSecrets(roomId, known, game.id),
    );
    if (!candidate) return;
    adoptPlayerId(roomId, candidate);
    const timer = window.setTimeout(() => {
      setPid(candidate);
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [flow, game, mySeat, pid, present, roomId, settled]);

  useEffect(() => {
    if (!settled) return;
    const stale = myMembers.filter((member) => member.id !== me.id && !byId.has(member.id));
    for (const member of stale) put(memberKey(member.id), null);
    const mine = myMembers.find((member) => member.id === me.id);
    const seated = mySeat >= 0 && flow !== null && flow.phase !== 'over' && !flow.out.includes(mySeat) && leftGame !== flow.g;
    const wanted = seated || myMembers.length > 0;
    if (!wanted) return;
    if (mine && mine.name === me.name && mine.color === me.color && mine.avatar === me.avatar) return;
    put(
      memberKey(me.id),
      memberValue({ pid, name: me.name, color: me.color, avatar: me.avatar, at: mine?.at ?? myMembers[0]?.at ?? Date.now() }),
    );
  }, [byId, flow, leftGame, me.avatar, me.color, me.id, me.name, mySeat, myMembers, pid, put, settled]);

  const myTurn = flow?.phase === 'play' && flow.order[flow.turn % Math.max(1, flow.order.length)] === mySeat;
  const handCards = useMemo((): HandCard[] => {
    if (!flow || mySeat < 0) return [];
    return (flow.hands[mySeat] ?? []).map(([slot = 0, pos = 0]) => {
      const epoch = epochs.find((candidate) => candidate.slot === slot);
      return { slot, pos, card: epoch ? cardAt(epoch.id, pos) : null };
    });
  }, [cardAt, epochs, flow, mySeat]);

  const playCard = useCallback(
    (slot: number, pos: number): void => {
      if (!flow || !game || mySeat < 0 || flow.phase !== 'play') return;
      const epoch = epochs.find((candidate) => candidate.slot === slot);
      const keys = epoch ? myEpochKeys.get(epoch.id) : undefined;
      const key = keys?.k[pos];
      if (!key) return;
      const list = readPlays(stateRef.current, game, flow.rid, mySeat);
      if (list.some((play) => play.s === slot && play.p === pos)) return;
      const lap = flow.turn < flow.order.length ? 1 : 2;
      if (list.length >= lap) return;
      put(seatKey('t', mySeat), { g: game.id, r: flow.rid, l: [...list, { s: slot, p: pos, k: key }] });
    },
    [epochs, flow, game, myEpochKeys, mySeat, put],
  );

  useEffect(() => {
    if (!flow || !myTurn || flow.ms <= 0) return;
    const playable = handCards.filter((card) => card.card !== null);
    const wait = flow.at + flow.ms - Date.now();
    const timer = window.setTimeout(
      () => {
        const pick = playable[Math.floor(Math.random() * playable.length)];
        if (pick) playCard(pick.slot, pick.pos);
      },
      Math.max(0, wait),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [flow, handCards, myTurn, playCard]);

  const trail = useMemo((): TrailCard[][] => {
    if (!flow) return [];
    return flow.order.map((seat) => {
      const list = plays[seat] ?? [];
      const fromTable = flow.table.filter((entry) => entry[0] === seat);
      return [0, 1].flatMap((lap): TrailCard[] => {
        const entry = fromTable[lap];
        const play = list[lap];
        const slot = entry ? entry[1] : play?.s;
        const position = entry ? entry[2] : play?.p;
        if (slot === undefined || position === undefined) return [];
        const epoch = epochs.find((candidate) => candidate.slot === slot);
        const known = entry && (entry[3] ?? -1) >= 0 ? (entry[3] ?? null) : null;
        return [{ seat, lap: lap + 1, card: known ?? (epoch ? cardAt(epoch.id, position) : null) }];
      });
    });
  }, [cardAt, epochs, flow, plays]);

  const progress = useMemo(() => {
    const fresh = decks.filter(({ view, epoch }) => epoch.next > 0 && view.sealed.length < Math.min(epoch.next, epoch.cards.length));
    const holders = fresh.flatMap(({ epoch, view }) =>
      epoch.holders.map((seat, index) => ({
        seat,
        done: view.passes[index] !== null && (index === epoch.holders.length - 1 || (view.rekeys[index]?.length ?? 0) >= epoch.next),
      })),
    );
    return { done: holders.filter((holder) => holder.done).length, total: holders.length, holders };
  }, [decks]);

  const players = useMemo(
    (): PlayerView[] =>
      seats.map((seat, index) => ({
        seat: index,
        name: seat.n,
        color: seat.c,
        avatar: seat.a,
        person: seat.pid === pid ? (people.find((person) => person.isMe) ?? null) : (present.get(seat.pid) ?? null),
        present: presentSeats[index] === true,
        out: flow?.out.includes(index) === true,
        isMe: seat.pid === pid,
        total: flow?.totals[index] ?? 0,
      })),
    [flow, people, pid, present, presentSeats, seats],
  );

  const lobby = useMemo(() => {
    const seen = new Set<string>();
    const list: { member: Member; person: Participant | null; isMe: boolean }[] = [];
    for (const member of members) {
      if (seen.has(member.pid) || !byId.has(member.id) || !inActivity(member.id)) continue;
      seen.add(member.pid);
      list.push({ member, person: byId.get(member.id) ?? null, isMe: member.pid === pid });
    }
    return list.slice(0, MAX_PLAYERS);
  }, [byId, inActivity, members, pid]);
  const watchers = people.filter((person) => !person.isMe && inActivity(person.id) && !lobby.some((entry) => entry.member.id === person.id));

  const join = useCallback((): void => {
    setLeftGame('');
    put(memberKey(me.id), memberValue({ pid, name: me.name, color: me.color, avatar: me.avatar, at: Date.now() }));
  }, [me.avatar, me.color, me.id, me.name, pid, put]);
  const leaveLobby = useCallback((): void => {
    for (const member of members) if (member.pid === pid) put(memberKey(member.id), null);
  }, [members, pid, put]);

  const [starting, setStarting] = useState(false);
  const start = useCallback((): void => {
    if (starting || lobby.length < MIN_PLAYERS || lobby.length > MAX_PLAYERS || !lobby.some((entry) => entry.isMe)) return;
    setStarting(true);
    const seatsNow: Seat[] = lobby.map(({ member }) => ({ pid: member.pid, n: member.name, c: member.color, a: member.avatar }));
    const first = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % seatsNow.length);
    const order = seatsNow.map((_, index) => (first + index) % seatsNow.length);
    const queue = Array.from({ length: settings.rounds }, () => order).flat();
    const now = Date.now();
    const next: Game = { id: randomHex(8), at: now, set: settings };
    for (const key of Object.keys(stateRef.current)) {
      if (/^(x|y|k)\.\d\.\d$|^r[xyk]\.\d$|^[avtql]\.\d$/.test(key) && stateRef.current[key] !== null) setState(key, null);
    }
    setState(KEYS.box, null);
    setState(KEYS.ans, null);
    setState(KEYS.game, next as unknown as JsonValue);
    setState(KEYS.flow, initialFlow(next, seatsNow, queue, now) as unknown as JsonValue);
    window.setTimeout(() => {
      setStarting(false);
    }, 800);
  }, [lobby, settings, setState, starting]);

  const ack = useCallback((): void => {
    if (!flow || mySeat < 0) return;
    put(seatKey('a', mySeat), { g: gid, s: flow.step });
  }, [flow, gid, mySeat, put]);

  const lockWord = useCallback(
    (word: string): void => {
      if (!flow || !amGiver || flow.phase !== 'pick') return;
      setLastWord({ round: flow.round, word });
    },
    [amGiver, flow],
  );

  const vote = useCallback(
    (target: number): void => {
      if (!flow || flow.phase !== 'vote' || mySeat < 0 || !voteNonce || target === mySeat || target === flow.giver) return;
      put(seatKey('v', mySeat), { g: gid, r: rid, h: voteHash(gid, rid, mySeat, target, voteNonce) });
    },
    [flow, gid, mySeat, put, rid, voteNonce],
  );

  const guess = useCallback(
    (text: string): void => {
      if (!flow || flow.phase !== 'guess' || mySeat !== flow.bluffer) return;
      put(seatKey('q', mySeat), { g: gid, r: rid, t: text.trim().slice(0, MAX_GUESS_LENGTH) });
    },
    [flow, gid, mySeat, put, rid],
  );

  const leaveGame = useCallback((): void => {
    if (flow && role && roleView && myRole === 'bluffer' && myRoleKeys && myRoleIndex >= 1) {
      const own = myRoleIndex - 1;
      const current = roleView.releases[myRoleIndex] ?? new Map<number, string>();
      const key = myRoleKeys.k[own];
      if (key) put(role.release(myRoleIndex), releaseValue(role.tag, new Map([...current, [own, key]])));
    }
    const local = flow && gid && myRole === 'tracker' ? peekRound(roomId, pid, gid, flow.rid) : null;
    if (flow && local?.w && local.n && NOTICE_PHASES.includes(flow.phase)) {
      put(seatKey('l', mySeat), { g: gid, r: flow.rid, h: leftProof(gid, flow.rid, mySeat, local.w, local.n) });
    }
    if (flow) setLeftGame(flow.g);
    for (const member of members) if (member.pid === pid) put(memberKey(member.id), null);
  }, [flow, gid, members, myRole, myRoleIndex, myRoleKeys, mySeat, pid, put, role, roleView, roomId]);

  const setting = useCallback(
    (key: string, value: JsonValue): void => {
      if (!(Object.values(SETTING_KEYS) as string[]).includes(key)) return;
      put(key, value);
    },
    [put],
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __piste?: Record<string, unknown> };
    hook.__piste = {
      renders: Number(hook.__piste?.renders ?? 0) + 1,
      me: me.id,
      name: me.name,
      pid,
      seat: mySeat,
      game: gid || null,
      phase: flow?.phase ?? null,
      step: flow?.step ?? 0,
      round: flow?.round ?? 0,
      rid,
      giver: flow?.giver ?? -1,
      turn: flow ? (flow.phase === 'play' ? (flow.order[flow.turn % Math.max(1, flow.order.length)] ?? -1) : flow.phase === 'explain' ? ([...flow.order.slice(1), ...flow.order.slice(0, 1)][flow.turn] ?? -1) : -1) : -1,
      role: myRole,
      word: myWord,
      hand: handCards.map((card) => card.card),
      handPos: handCards.map((card) => [card.slot, card.pos]),
      epochs: epochs.map((epoch) => ({ slot: epoch.slot, id: epoch.id, holders: epoch.holders })),
      order: flow?.order ?? [],
      roleIndex: myRoleIndex,
      players: lobby.length,
      seats: seats.map((seat) => seat.n),
      out: flow?.out ?? [],
      bluffer: flow?.bluffer ?? -1,
      caught: flow?.caught ?? null,
      ok: flow?.ok ?? null,
      answer: flow?.word ?? null,
      void: flow?.void ?? '',
      totals: flow?.totals ?? [],
      pts: flow?.pts ?? [],
      table: trail.flat().map((card) => card.card),
      gm: isGm,
      silent,
      dealt,
      roleReady,
      myVote,
      progress: progress.total === 0 ? null : `${progress.done}/${progress.total}`,
    };
  });

  const model: Model = {
    ready: settled,
    supported,
    game,
    flow,
    settings,
    lobby,
    watchers,
    joined,
    players,
    mySeat,
    role: myRole,
    word: myWord,
    hand: handCards,
    trail,
    bluffer: flow?.bluffer ?? -1,
    answer,
    myVote,
    voteReady: voteNonce !== null,
    voted: flow ? flow.seats.map((_, seat) => (flow.phase === 'tally' ? (flow.hs[seat] ?? '') !== '' : ballots[seat] !== null && ballots[seat] !== undefined)) : [],
    acked: flow ? acks.map((step) => step === flow.step) : [],
    guessSent: guessFor,
    progress,
    trackersLeft,
    waitingNext: mySeat < 0 && joined,
    isGm,
    starting,
  };
  const actions: Actions = {
    join,
    leaveLobby,
    start,
    setting,
    ack,
    lockWord,
    play: playCard,
    vote,
    guess,
    leaveGame,
    joinNext: join,
  };
  return { model, actions };
}

export const PLAYERS = { min: MIN_PLAYERS, max: MAX_PLAYERS };
export { activeSeats };
