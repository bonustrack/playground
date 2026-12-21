import { translate, useLanguage } from '../language';
import { mayReveal } from '../secretFlows';
import { IconQuestionmarkCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconQuestionmarkCircle';
import { IconSettingsSliderThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsSliderThree';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { dealGame, openLedger, openSecret, reissueSecret } from './deal';
import { Lobby, LobbySkeleton } from './Lobby';
import type { LobbyModel, ResultsModel, SeatView, TableModel } from './model';
import { RoundButton, STYLES, preloadArt, useLook, useSize } from './parts';
import { Results } from './Results';
import {
  KEYS,
  MAX_CLUE_LENGTH,
  MAX_GUESS_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ballotTarget,
  initialFlow,
  memberKey,
  memberValue,
  readAck,
  readBallot,
  readClues,
  readConfirm,
  readDealerReveals,
  readFlow,
  readGame,
  readGuess,
  readMembers,
  readReissue,
  readScores,
  readSelfReveal,
  readSettings,
  readUsed,
  readVerdict,
  referee,
  resolveCounts,
  resolveSeats,
  sameName,
  sameWord,
  seatKey,
  verifiedRole,
  verifiedWord,
  voteHash,
  voteStep,
  withScores,
  withUsedPair,
  type Ledger,
  type PendingClaim,
  type Role,
  type Secret,
} from './rules';
import { adoptKey, cryptoAvailable, loadKeyRing, privateNonce, type KeyPair, type KeyRing } from './seal';
import { RulesSheet, SettingsSheet } from './Sheets';
import { playOnce, playSound } from './sounds';
import { Table } from './Table';

const ACTIVITY = 'misterwhite';
const SESSION_PREFIX = 'pg-misterwhite-session:';
const SETTLE_MS = 1200;
const SCORE_WAIT_MS = 10_000;
const FLOW_REPAIR_MS = 3500;
const REFEREE_TICK_MS = 300;
const REWRITE_AFTER_MS = 2500;
const SHORT_BELOW = 480;

function useKeyRing(roomId: string): KeyRing | null | false {
  const supported = cryptoAvailable();
  const [ring, setRing] = useState<{ room: string; value: KeyRing | false } | null>(null);
  useEffect(() => {
    if (!supported) return;
    let live = true;
    void loadKeyRing(roomId).then(
      (value) => {
        if (live) setRing({ room: roomId, value });
      },
      () => {
        if (live) setRing({ room: roomId, value: false });
      },
    );
    return () => {
      live = false;
    };
  }, [roomId, supported]);
  if (!supported) return false;
  return ring?.room === roomId ? ring.value : null;
}

function usePreviousSession(roomId: string, myId: string): string | null {
  const [previous] = useState(() => {
    try {
      return sessionStorage.getItem(`${SESSION_PREFIX}${roomId}`);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(`${SESSION_PREFIX}${roomId}`, myId);
    } catch {
      return;
    }
  }, [myId, roomId]);
  return previous === myId ? null : previous;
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

export default function MisterWhite({ roomId, me, people, state, setState, compact }: ActivityProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [rootRef, size] = useSize();
  const ring = useKeyRing(roomId);
  const [adopted, setAdopted] = useState<KeyPair | null>(null);
  const keys: KeyPair | null | false = ring === false ? false : ring === null ? null : (adopted ?? ring.own);
  const previousSession = usePreviousSession(roomId, me.id);
  const waited = useWaited(SETTLE_MS);
  const [ledgerState, setLedgerState] = useState<{ game: string; value: Ledger | null } | null>(null);
  const [secretState, setSecretState] = useState<{ key: string; value: Secret | null } | null>(null);
  const [nonceState, setNonceState] = useState<{ key: string; value: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'settings' | 'rules' | null>(null);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);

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
  const members = useMemo(() => readMembers(state), [state]);
  const settings = useMemo(() => readSettings(state), [state]);
  const gameValue = state[KEYS.game];
  const flowValue = state[KEYS.flow];
  const scoresValue = state[KEYS.scores];
  const game = useMemo(() => readGame(gameValue), [gameValue]);
  const permitted = mayReveal(flowValue);
  const flow = useMemo(() => readFlow(flowValue, game), [flowValue, game]);
  const scores = useMemo(() => readScores(scoresValue), [scoresValue]);
  const othersHere = people.some((person) => !person.isMe && person.activity === ACTIVITY);
  const settled = Object.keys(state).length > 0 || !othersHere || waited;
  const myMember = members.find((member) => member.id === me.id) ?? null;
  const inActivity = useCallback((id: string): boolean => id === me.id || byId.get(id)?.activity === ACTIVITY, [byId, me.id]);
  const lobbyPlayers = useMemo(
    () => members.filter((member) => byId.has(member.id) && inActivity(member.id)).slice(0, MAX_PLAYERS),
    [byId, inActivity, members],
  );

  const reissues = useMemo(() => (game ? game.seats.map((_, index) => readReissue(state, game, index)) : []), [game, state]);
  const confirms = useMemo(() => (game ? game.seats.map((_, index) => readConfirm(state, game, index)) : []), [game, state]);
  const flowOut = flow?.out;
  const seatHolders = useMemo(() => {
    if (!game) return { holders: [], byName: [], pending: [] };
    return resolveSeats({ game, members, present: (id) => byId.has(id), reissues, confirms, out: flowOut ?? [] });
  }, [byId, confirms, flowOut, game, members, reissues]);
  const holders = seatHolders.holders;
  const mySeat = holders.indexOf(me.id);

  const roles = useMemo((): (Role | null)[] => {
    if (!game) return [];
    const fromDealer = readDealerReveals(state, game);
    return game.seats.map(
      (_, index) => verifiedRole(game, index, readSelfReveal(state, game, index)) ?? verifiedRole(game, index, fromDealer[index] ?? null),
    );
  }, [game, state]);
  const words = useMemo((): (string | null)[] => {
    if (!game) return [];
    const fromDealer = readDealerReveals(state, game);
    return game.seats.map(
      (_, index) => verifiedWord(game, index, readSelfReveal(state, game, index)) ?? verifiedWord(game, index, fromDealer[index] ?? null),
    );
  }, [game, state]);

  const reissued = mySeat >= 0 ? (reissues[mySeat] ?? null) : null;
  const secretKey = game && mySeat >= 0 && keys ? `${game.id}:${mySeat}:${keys.pub}:${reissued?.ct ?? ''}` : '';
  useEffect(() => {
    if (!secretKey || !game || !keys) return;
    let live = true;
    void openSecret(game, mySeat, keys, reissued).then((value) => {
      if (live) setSecretState({ key: secretKey, value });
    });
    return () => {
      live = false;
    };
  }, [game, keys, mySeat, reissued, secretKey]);
  const mySecret = secretKey !== '' && secretState?.key === secretKey ? secretState.value : undefined;

  const amDealer = keys !== null && keys !== false && game !== null && game.seats[game.dealer]?.k === keys.pub;
  useEffect(() => {
    if (!game || !keys || !amDealer) return;
    if (ledgerState?.game === game.id) return;
    let live = true;
    void openLedger(game, keys).then((value) => {
      if (live) setLedgerState({ game: game.id, value });
    });
    return () => {
      live = false;
    };
  }, [amDealer, game, keys, ledgerState]);
  const ledger = game && ledgerState?.game === game.id ? ledgerState.value : null;

  const voting = flow !== null && (flow.phase === 'vote' || flow.phase === 'tally');
  const ballotStep = flow && voting ? voteStep(flow) : 0;
  const ballots = useMemo(
    () => (game && ballotStep > 0 ? game.seats.map((_, index) => readBallot(state, game, index, ballotStep)) : []),
    [ballotStep, game, state],
  );
  const nonceKey = game && keys && mySeat >= 0 && ballotStep > 0 ? `${game.id}:${ballotStep}:${mySeat}:${keys.pub}` : '';
  useEffect(() => {
    if (!nonceKey || !keys) return;
    let live = true;
    void privateNonce(keys.priv, keys.pub, `vote:${nonceKey}`).then((value) => {
      if (live) setNonceState({ key: nonceKey, value });
    });
    return () => {
      live = false;
    };
  }, [keys, nonceKey]);
  const voteNonce = nonceKey !== '' && nonceState?.key === nonceKey ? nonceState.value : null;
  const myBallot = mySeat >= 0 ? (ballots[mySeat] ?? null) : null;
  const myHash = flow?.phase === 'tally' ? (flow.hs[mySeat] ?? '') : (myBallot?.h ?? '');
  const myVote = game && flow && voteNonce && myHash !== '' ? ballotTarget(game, ballotStep, mySeat, myHash, voteNonce, flow.cand) : null;

  useEffect(() => {
    if (!game || !flow || flow.phase !== 'tally' || mySeat < 0 || !voteNonce || myVote === null || myHash === '' || myBallot?.t === myVote)
      return;
    put(seatKey('v', mySeat), { g: game.id, s: ballotStep, h: myHash, t: myVote, n: voteNonce });
  }, [ballotStep, flow, game, myBallot, myHash, mySeat, myVote, put, voteNonce]);

  const seats = useMemo((): SeatView[] => {
    if (!game || !flow) return [];
    return game.seats.map((seat, index) => {
      const holder = holders[index] ?? seat.id;
      const person = byId.get(holder) ?? null;
      const alive = !flow.out.includes(index);
      const eliminatedNow = (flow.phase === 'result' || flow.phase === 'guess') && flow.elim === index;
      const visible = flow.phase === 'over' || !alive || eliminatedNow;
      return {
        index,
        name: seat.n,
        color: seat.c,
        avatar: seat.a,
        person,
        present: person !== null,
        active: person !== null && inActivity(holder),
        alive,
        role: visible ? (roles[index] ?? null) : null,
        word: flow.phase === 'over' ? (words[index] ?? null) : null,
        clues: readClues(state, game, index),
        acked: readAck(state, game, index) === flow.step,
        voted: voting && (flow.phase === 'tally' ? (flow.hs[index] ?? '') !== '' : (ballots[index] ?? null) !== null),
        isMe: holder === me.id,
      };
    });
  }, [ballots, byId, flow, game, holders, inActivity, me.id, roles, state, voting, words]);

  const verdict = useMemo((): boolean | null => {
    if (!game || !flow || flow.phase !== 'guess' || flow.guess === null || flow.ok !== null) return null;
    for (let index = 0; index < game.seats.length; index++) {
      const judge = index === game.dealer || (flow.out.includes(index) && roles[index] === 'civ' && index !== flow.elim);
      const value = judge ? readVerdict(state, game, index, flow.step) : null;
      if (value !== null) return value;
    }
    return null;
  }, [flow, game, roles, state]);

  const refereeInput = useMemo(() => {
    if (!game || !flow) return null;
    return {
      game,
      flow,
      present: seats.map((seat) => seat.present),
      acks: game.seats.map((_, index) => readAck(state, game, index)),
      ballots: game.seats.map((_, index) => (voting ? (ballots[index] ?? null) : null)),
      guess: flow.phase === 'guess' && flow.guess === null && flow.elim >= 0 ? readGuess(state, game, flow.elim, flow.step) : null,
      verdict,
      roles,
    };
  }, [ballots, flow, game, roles, seats, state, verdict, voting]);

  const gmId = useMemo(
    () => [me.id, ...people.filter((person) => person.activity === ACTIVITY).map((person) => person.id)].sort()[0] ?? me.id,
    [me.id, people],
  );
  const isGm = gmId === me.id && settled;
  const refereeRef = useRef(refereeInput);
  useLayoutEffect(() => {
    refereeRef.current = refereeInput;
  }, [refereeInput]);
  const lastWriteRef = useRef({ game: '', step: 0, at: 0 });
  const runReferee = useCallback((): void => {
    const input = refereeRef.current;
    if (!input) return;
    const now = Date.now();
    const next = referee({ ...input, now });
    if (!next) return;
    const last = lastWriteRef.current;
    if (last.game === next.g && last.step >= next.step && now - last.at < REWRITE_AFTER_MS) return;
    lastWriteRef.current = { game: next.g, step: next.step, at: now };
    setState(KEYS.flow, next);
  }, [setState]);
  useEffect(() => {
    if (!isGm) return;
    const timer = window.setInterval(runReferee, REFEREE_TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [isGm, runReferee]);
  useEffect(() => {
    if (isGm && refereeInput) runReferee();
  }, [isGm, refereeInput, runReferee]);

  useEffect(() => {
    if (!isGm || !game || flow) return;
    const timer = window.setTimeout(() => {
      const current = readFlow(stateRef.current[KEYS.flow], readGame(stateRef.current[KEYS.game]));
      if (!current && readGame(stateRef.current[KEYS.game])?.id === game.id) setState(KEYS.flow, initialFlow(game, Date.now()));
    }, FLOW_REPAIR_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [flow, game, isGm, setState]);

  const rolesRef = useRef(roles);
  useLayoutEffect(() => {
    rolesRef.current = roles;
  }, [roles]);
  const allRolesKnown = roles.length > 0 && roles.every((role) => role !== null);
  useEffect(() => {
    if (!isGm || !game || !flow || flow.phase !== 'over' || flow.win === null || scores.games.includes(game.id)) return;
    const commit = (): void => {
      const latest = readScores(stateRef.current[KEYS.scores]);
      if (!latest.games.includes(game.id)) setState(KEYS.scores, withScores(latest, game, flow, rolesRef.current));
    };
    if (allRolesKnown) {
      commit();
      return;
    }
    const timer = window.setTimeout(commit, Math.max(0, flow.at + SCORE_WAIT_MS - Date.now()));
    return () => {
      window.clearTimeout(timer);
    };
  }, [allRolesKnown, flow, game, isGm, scores.games, setState]);

  useEffect(() => {
    if (!permitted || !game || !flow || !ledger) return;
    const over = flow.phase === 'over';
    const shown = game.seats.map((_, index) => {
      const secret = ledger.seats[index];
      const visible = over || flow.out.includes(index) || ((flow.phase === 'result' || flow.phase === 'guess') && flow.elim === index);
      if (!secret || !visible) return null;
      return { r: secret.r, nr: secret.nr, w: over ? secret.w : null, nw: over ? secret.nw : null };
    });
    put(KEYS.dealer, { g: game.id, roles: shown });
    if (flow.phase === 'guess' && flow.guess !== null && flow.guess !== '' && flow.ok === null) {
      put(seatKey('j', game.dealer), { g: game.id, s: flow.step, ok: sameWord(flow.guess, ledger.civ) });
    }
    if (over) put(KEYS.used, withUsedPair(readUsed(stateRef.current[KEYS.used]), ledger.pair));
  }, [permitted, flow, game, ledger, put]);

  const pendingReissues = useRef(new Set<string>());
  const flowPhase = flow?.phase ?? null;
  const flowElim = flow?.elim ?? -1;
  useEffect(() => {
    if (!game || !ledger || flowPhase === null || flowPhase === 'over') return;
    game.seats.forEach((seat, index) => {
      if (!seatHolders.byName[index]) return;
      if ((flowOut ?? []).includes(index) || ((flowPhase === 'result' || flowPhase === 'guess') && flowElim === index)) return;
      const claimant = members.find((member) => member.id === seatHolders.holders[index]);
      const secret = ledger.seats[index];
      if (!claimant || !secret || !sameName(claimant.name, seat.n) || claimant.pub === seat.k || reissues[index]?.k === claimant.pub)
        return;
      const job = `${game.id}:${index}:${claimant.pub}`;
      if (pendingReissues.current.has(job)) return;
      pendingReissues.current.add(job);
      void reissueSecret(game, index, claimant.pub, secret).then((value) => {
        put(seatKey('e', index), value);
      });
    });
  }, [flowElim, flowOut, flowPhase, game, ledger, members, put, reissues, seatHolders]);

  useEffect(() => {
    if (!permitted || !game || !flow || mySeat < 0 || !mySecret) return;
    const eliminated = flow.out.includes(mySeat) || ((flow.phase === 'result' || flow.phase === 'guess') && flow.elim === mySeat);
    if (flow.phase === 'over') {
      put(seatKey('x', mySeat), { g: game.id, r: mySecret.r, nr: mySecret.nr, w: mySecret.w, nw: mySecret.nw });
    } else if (eliminated) {
      put(seatKey('x', mySeat), { g: game.id, r: mySecret.r, nr: mySecret.nr, w: null, nw: null });
    }
    const judging = flow.phase === 'guess' && flow.guess !== null && flow.guess !== '' && flow.ok === null;
    if (judging && mySecret.r === 'civ' && flow.out.includes(mySeat) && mySeat !== flow.elim && flow.guess !== null) {
      put(seatKey('j', mySeat), { g: game.id, s: flow.step, ok: sameWord(flow.guess, mySecret.w) });
    }
  }, [permitted, flow, game, mySeat, mySecret, put]);

  useEffect(() => {
    if (!ring || !keys || !game || !flow || flow.phase === 'over' || mySeat >= 0 || !settled) return;
    for (const [index, seat] of game.seats.entries()) {
      const holder = holders[index];
      const free = holder === undefined || !byId.has(holder) || holder === previousSession;
      const wanted = free ? [seat.k, reissues[index]?.k] : seatHolders.byName[index] ? [seat.k] : [];
      const pair = ring.ring.find((candidate) => candidate.pub !== keys.pub && wanted.includes(candidate.pub));
      if (!pair) continue;
      void adoptKey(roomId, pair).then(() => {
        setAdopted(pair);
      });
      return;
    }
  }, [byId, flow, game, holders, keys, mySeat, previousSession, reissues, ring, roomId, seatHolders.byName, settled]);

  const rejoinedRef = useRef('');
  useEffect(() => {
    if (!settled || !keys || !game || !flow || mySeat >= 0) return;
    const index = game.seats.findIndex((seat, seatIndex) => {
      const original = seat.k === keys.pub;
      if (!original && reissues[seatIndex]?.k !== keys.pub) return false;
      const holder = holders[seatIndex] ?? seat.id;
      if (!byId.has(holder) || holder === previousSession) return true;
      const holderPub = holder === seat.id ? seat.k : members.find((member) => member.id === holder)?.pub;
      return original && holderPub !== keys.pub;
    });
    if (index < 0) return;
    const now = Date.now();
    if (flow.phase === 'over') {
      if (!myMember && rejoinedRef.current !== game.id)
        put(memberKey(me.id), memberValue({ name: me.name, color: me.color, avatar: me.avatar, pub: keys.pub, at: now, claim: null }));
      rejoinedRef.current = game.id;
      return;
    }
    put(
      memberKey(me.id),
      memberValue({
        name: me.name,
        color: me.color,
        avatar: me.avatar,
        pub: keys.pub,
        at: myMember?.at ?? now,
        claim: { g: game.id, i: index, at: now },
      }),
    );
  }, [
    byId,
    flow,
    game,
    holders,
    keys,
    me.avatar,
    me.color,
    me.id,
    me.name,
    members,
    mySeat,
    myMember,
    previousSession,
    put,
    reissues,
    settled,
  ]);

  useEffect(() => {
    if (!keys || !myMember) return;
    if (myMember.name === me.name && myMember.color === me.color && myMember.avatar === me.avatar && myMember.pub === keys.pub) return;
    put(memberKey(me.id), memberValue({ ...myMember, name: me.name, color: me.color, avatar: me.avatar, pub: keys.pub }));
  }, [keys, me.avatar, me.color, me.id, me.name, myMember, put]);

  const gameId = game?.id ?? '';
  useEffect(() => {
    if (gameId) preloadArt();
  }, [gameId]);

  useEffect(() => {
    if (!flow) return;
    const key = `${flow.g}:${flow.step}`;
    if (flow.phase === 'cards' && flow.step === 1) playOnce(key, 'deal');
    else if (flow.phase === 'clues')
      playOnce(key, flow.order[flow.turn] === mySeat ? 'myTurn' : 'turn', flow.order[flow.turn] === mySeat ? 40 : 0);
    else if (flow.phase === 'discuss' || flow.phase === 'vote') playOnce(key, 'phase');
  }, [flow, mySeat]);

  const join = useCallback((): void => {
    if (!keys) return;
    put(memberKey(me.id), memberValue({ name: me.name, color: me.color, avatar: me.avatar, pub: keys.pub, at: Date.now(), claim: null }));
  }, [keys, me.avatar, me.color, me.id, me.name, put]);
  const leave = useCallback((): void => {
    put(memberKey(me.id), null);
  }, [me.id, put]);

  const start = useCallback((): void => {
    if (starting || !keys || !myMember) return;
    const players = lobbyPlayers;
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS || !players.some((player) => player.id === me.id)) return;
    setStarting(true);
    void dealGame({ players, settings, dealerId: me.id, used: readUsed(stateRef.current[KEYS.used]), now: Date.now() })
      .then((dealt) => {
        if (!dealt) return;
        setLedgerState({ game: dealt.game.id, value: dealt.ledger });
        setState(KEYS.game, dealt.game);
        setState(KEYS.flow, dealt.flow);
        setLobbyFor(null);
        setSheet(null);
      })
      .finally(() => {
        setStarting(false);
      });
  }, [keys, lobbyPlayers, me.id, myMember, setState, settings, starting]);

  const livingHere = seats.some((seat) => seat.alive && seat.present);
  const canEnd = (mySeat >= 0 && seats[mySeat]?.alive === true) || !livingHere;
  const myPending = seatHolders.pending.find((claim) => claim.id === me.id) ?? null;
  const claimWrite = useCallback(
    (claim: { i: number } | null): void => {
      if (!game || !keys) return;
      const now = Date.now();
      put(
        memberKey(me.id),
        memberValue({
          name: me.name,
          color: me.color,
          avatar: me.avatar,
          pub: keys.pub,
          at: myMember?.at ?? now,
          claim: claim ? { g: game.id, i: claim.i, at: now } : null,
        }),
      );
    },
    [game, keys, me.avatar, me.color, me.id, me.name, myMember, put],
  );

  const tableActions = useMemo(() => {
    const ack = (): void => {
      if (!game || !flow || mySeat < 0) return;
      put(seatKey('a', mySeat), { g: game.id, s: flow.step });
    };
    return {
      onAck: ack,
      onVote: (target: number): void => {
        if (!game || !flow || flow.phase !== 'vote' || mySeat < 0 || !voteNonce) return;
        put(seatKey('v', mySeat), { g: game.id, s: flow.step, h: voteHash(game.id, flow.step, mySeat, target, voteNonce) });
        playSound('vote');
      },
      onClue: (text: string): void => {
        if (!game || !flow || mySeat < 0) return;
        const clue = text.trim().slice(0, MAX_CLUE_LENGTH);
        if (clue !== '') {
          const clues = readClues(stateRef.current, game, mySeat);
          const next = Array.from({ length: Math.max(clues.length, flow.round) }, (_, index) => clues[index] ?? '');
          next[flow.round - 1] = clue;
          put(seatKey('k', mySeat), { g: game.id, c: next });
        }
        ack();
      },
      onGuess: (text: string): void => {
        if (!game || !flow || mySeat < 0) return;
        put(seatKey('w', mySeat), { g: game.id, s: flow.step, t: text.trim().slice(0, MAX_GUESS_LENGTH) });
      },
      onEnd: (): void => {
        if (!flow || flow.phase === 'over' || !canEnd) return;
        setState(KEYS.flow, { ...flow, phase: 'over', win: null, stop: 'user', ms: 0, step: flow.step + 1, at: Date.now() });
      },
      onClaim: (index: number): void => {
        claimWrite({ i: index });
      },
      onCancelClaim: (): void => {
        claimWrite(null);
      },
      onConfirm: (claim: PendingClaim): void => {
        if (!game || mySeat < 0) return;
        put(seatKey('c', mySeat), { g: game.id, i: claim.seat, id: claim.id });
      },
      onDismiss: (claim: PendingClaim): void => {
        setDismissed((current) => [...current, `${claim.seat}:${claim.id}`]);
      },
      onToggleNext: (): void => {
        if (myMember) leave();
        else join();
      },
    };
  }, [canEnd, claimWrite, flow, game, join, leave, myMember, mySeat, put, setState, voteNonce]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __misterwhite?: Record<string, unknown> };
    hook.__misterwhite = {
      me: me.id,
      name: me.name,
      seat: mySeat,
      game: game?.id ?? null,
      phase: flow?.phase ?? null,
      step: flow?.step ?? 0,
      round: flow?.round ?? 0,
      turn: flow ? (flow.order[flow.turn] ?? -1) : -1,
      out: flow?.out ?? [],
      elim: flow?.elim ?? -1,
      win: flow?.win ?? null,
      role: mySecret?.r ?? null,
      word: mySecret?.w ?? null,
      gm: isGm,
      dealer: amDealer,
      players: lobbyPlayers.length,
      roles: seats.map((seat) => seat.role),
      pending: seatHolders.pending.map((claim) => ({
        seat: claim.seat,
        id: claim.id,
        confirmers: claim.confirmers.length,
        need: claim.need,
      })),
      myVote,
      gmId,
      keys: keys === null ? 'loading' : keys === false ? 'none' : 'ready',
    };
  });

  const width = size.width;
  const height = size.height;
  const narrow = width < 600;
  const short = height > 0 && height < SHORT_BELOW;
  const ready = settled && keys !== null && width > 0;
  const showTable = game !== null && flow !== null && flow.phase !== 'over';
  const showResults = game !== null && flow !== null && flow.phase === 'over' && lobbyFor !== game.id;
  const n = lobbyPlayers.length;
  const offers =
    game && flow && mySeat < 0 && !myPending
      ? seats.filter(
          (seat) =>
            !seat.present &&
            seat.index !== game.dealer &&
            seats[game.dealer]?.present === true &&
            sameName(seat.name, me.name) &&
            (seat.alive || (flow.phase === 'guess' && flow.elim === seat.index && flow.guess === null)),
        )
      : [];
  const asks =
    mySeat >= 0 && seats[mySeat]?.alive === true
      ? seatHolders.pending
          .filter(
            (claim) =>
              claim.eligible.includes(mySeat) && !claim.confirmers.includes(mySeat) && !dismissed.includes(`${claim.seat}:${claim.id}`),
          )
          .map((claim) => ({ claim, person: byId.get(claim.id) ?? null }))
      : [];
  const lobbyModel: LobbyModel = {
    players: lobbyPlayers.map((member) => ({ member, person: byId.get(member.id) ?? null, isMe: member.id === me.id })),
    watchers: people.filter(
      (person) => !person.isMe && person.activity === ACTIVITY && !lobbyPlayers.some((member) => member.id === person.id),
    ),
    joined: myMember !== null,
    counts: resolveCounts(Math.max(MIN_PLAYERS, n), settings),
    settings,
    scores,
    canStart: myMember !== null && n >= MIN_PLAYERS && n <= MAX_PLAYERS && keys !== null,
    startHint: !myMember
      ? translate('Join to play, or just watch.')
      : n < MIN_PLAYERS
        ? translate('Waiting for {0} more {1}.', MIN_PLAYERS - n, MIN_PLAYERS - n === 1 ? translate('player') : translate('players'))
        : translate('{0} players in. Anyone can start.', n),
    starting,
    keysReady: keys !== null && keys !== false,
  };

  let screen: React.ReactNode;
  if (keys === false) {
    screen = (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
        }}
      >
        <span style={{ fontFamily: fontName.sans, fontSize: 17, color: look.sub, maxWidth: 360 }}>
          {translate('Mister White needs a secure connection to keep the words secret. Open this call with an https link to play.')}
        </span>
      </div>
    );
  } else if (!ready) {
    screen = <LobbySkeleton narrow={narrow} short={short} />;
  } else if (showTable) {
    const tableModel: TableModel = {
      game,
      flow,
      seats,
      mySeat,
      secret: mySecret,
      myVote,
      voteReady: voteNonce !== null,
      offers,
      myClaim: myPending,
      asks,
      joinedNext: myMember !== null,
      canEnd,
    };
    screen = (
      <Table
        model={tableModel}
        actions={tableActions}
        width={width}
        height={height}
        compact={compact}
        onRules={() => {
          setSheet('rules');
        }}
      />
    );
  } else if (game && !flow) {
    screen = <LobbySkeleton narrow={narrow} short={short} />;
  } else if (showResults) {
    const resultsModel: ResultsModel = {
      game,
      flow,
      seats,
      mySeat,
      scores,
      civWord:
        game.seats.map((_, index) => (roles[index] === 'civ' ? words[index] : null)).find((word) => word !== null && word !== undefined) ??
        null,
      ucWord:
        game.seats.map((_, index) => (roles[index] === 'uc' ? words[index] : null)).find((word) => word !== null && word !== undefined) ??
        null,
      canPlayAgain: lobbyModel.canStart,
      starting,
    };
    screen = (
      <Results
        model={resultsModel}
        width={width}
        height={height}
        onPlayAgain={start}
        onLobby={() => {
          setLobbyFor(game.id);
        }}
      />
    );
  } else {
    screen = <Lobby model={lobbyModel} actions={{ onJoin: join, onLeave: leave, onStart: start }} width={width} height={height} />;
  }

  const inLobby = ready && keys !== false && !showTable && !showResults && !(game && !flow);
  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="Mister White"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans }}
    >
      <style>{STYLES}</style>
      {screen}
      {ready && !showTable && keys !== false ? (
        <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, display: 'flex', gap: 8, zIndex: 30 }}>
          <RoundButton
            label={translate('How to play')}
            icon={IconQuestionmarkCircle}
            onPress={() => {
              setSheet('rules');
            }}
          />
          {inLobby && myMember ? (
            <RoundButton
              label={translate('Game settings')}
              icon={IconSettingsSliderThree}
              onPress={() => {
                setSheet('settings');
              }}
            />
          ) : null}
        </div>
      ) : null}
      {sheet === 'rules' ? (
        <RulesSheet
          settings={settings}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'settings' && inLobby && myMember ? (
        <SettingsSheet
          settings={settings}
          players={n}
          hasScores={scores.rows.length > 0}
          onSetting={(key, value) => {
            put(key, value);
          }}
          onResetScores={() => {
            put(KEYS.scores, null);
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
    </div>
  );
}
