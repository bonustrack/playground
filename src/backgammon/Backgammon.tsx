import { translate, useLanguage } from '../language';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { Board, boardHeight, fitBoard, startStacks, stepStacks, type Stacks } from './Board';
import { releaseBot } from './bot';
import {
  GameActions,
  GameBanners,
  GameHeader,
  MoveList,
  PlayerBar,
  ReplayControls,
  ResultModal,
  TurnCard,
  rematchLabel,
} from './GamePanel';
import { Lobby, LobbySkeleton } from './Lobby';
import { ART, CubeFace, Die, RoundButton, Skeleton, useLook, useSize } from './parts';
import { playerName, pointsText, scoreAfter, type Game } from './protocol';
import {
  applySteps,
  diceList,
  forcedRest,
  legalPlays,
  nextSteps,
  offCount,
  other,
  pipCount,
  refusal,
  remainingDice,
  sideName,
  type Plays,
  type Side,
  type Step,
  type TurnState,
  type Variant,
} from './rules';
import { isMuted, setMuted } from './sounds';
import { ACTIVITY, ROLLOFF_MS, canOffer, expectsGame, roleIn, rolloffShown, useBackgammon } from './useBackgammon';
import './backgammon.css';

type Layout = 'stack' | 'wide' | 'side';

interface Frame {
  layout: Layout;
  board: number;
  compact: boolean;
  panel: number;
  pad: number;
}

interface StepFrame {
  stacks: Stacks;
  id: number | null;
  hit: boolean;
  off: boolean;
  log: number;
  side: Side | null;
  from: number;
}

const HEADER = 56;
const MODAL_BOARD = 440;
const STEP_MS = 330;
const AUTO_KEY = 'backgammon.autoconfirm';
const UNITS_W = 15.1;
const NO_STEPS: Step[] = [];

declare global {
  interface Window {
    __backgammon?: {
      controller: unknown;
      props: ActivityProps;
      legal: typeof legalPlays;
      turn: TurnState | null;
      next: typeof nextSteps;
      refusal: typeof refusal;
      playback: { shown: number; target: number; frames: number };
    };
    __activity?: { props: ActivityProps; received: { body: JsonValue; from: string }[] };
  }
}

function frameFor(width: number, height: number, touchPortrait: boolean): Frame {
  const stackBoard = fitBoard(width - 12, height - HEADER - 2 * (32 + 10) - 80);
  if (width < 640 || touchPortrait) return { layout: 'stack', board: Math.max(240, stackBoard), compact: true, panel: 0, pad: 8 };
  const short = height < 560;
  const pad = short ? 8 : 16;
  const sidePanel = Math.round(Math.min(360, Math.max(260, width * 0.32)));
  const side = fitBoard(width - sidePanel - 2 * pad - ACTIVITY_CLOSE_SPACE, height - 2 * pad);
  const widePanel = Math.round(Math.min(360, Math.max(300, width * 0.28)));
  const wide = fitBoard(width - widePanel - 3 * 16, height - 2 * 16 - 2 * (48 + 14));
  if (height >= width && stackBoard >= 1.15 * Math.max(wide, side))
    return { layout: 'stack', board: stackBoard, compact: true, panel: 0, pad: 8 };
  if (!short && wide >= side * 0.85) return { layout: 'wide', board: wide, compact: false, panel: widePanel, pad: 16 };
  return { layout: 'side', board: side, compact: true, panel: width - side - 2 * pad - ACTIVITY_CLOSE_SPACE, pad };
}

const frameCache = new WeakMap<Game, { frames: StepFrame[]; ends: number[] }>();

function framesOf(game: Game): { frames: StepFrame[]; ends: number[] } {
  const known = frameCache.get(game);
  if (known) return known;
  let stacks = startStacks(game.variant);
  const frames: StepFrame[] = [{ stacks, id: null, hit: false, off: false, log: -1, side: null, from: -1 }];
  const ends: number[] = [0];
  game.logs.forEach((log, index) => {
    for (const step of log.steps) {
      const moved = stepStacks(stacks, log.side, step, game.variant);
      stacks = moved.stacks;
      frames.push({ stacks, id: moved.id, hit: moved.hit !== null, off: step[1] <= 0, log: index, side: log.side, from: step[0] });
    }
    ends.push(frames.length - 1);
  });
  const value = { frames, ends };
  frameCache.set(game, value);
  return value;
}

const elapsed = (since: number): number => performance.now() - since;

const NO_FRAMES: { frames: StepFrame[]; ends: number[] } = { frames: [], ends: [0] };
const legalCache = new WeakMap<Game, Plays>();
const turnCache = new WeakMap<Plays, WeakMap<readonly Step[], TurnState>>();
const localCache = new WeakMap<readonly Step[], { frames: StepFrame[]; list: StepFrame[] }>();

function legalOf(game: Game): Plays | null {
  if (!game.dice || !game.turn) return null;
  const known = legalCache.get(game);
  if (known) return known;
  const legal = legalPlays(game.board, game.turn, game.dice, game.variant);
  legalCache.set(game, legal);
  return legal;
}

function turnOf(game: Game, legal: Plays, steps: readonly Step[]): TurnState | null {
  if (!game.dice || !game.turn) return null;
  const byLegal = turnCache.get(legal) ?? new WeakMap<readonly Step[], TurnState>();
  turnCache.set(legal, byLegal);
  const known = byLegal.get(steps);
  if (known) return known;
  const turn: TurnState = { board: game.board, side: game.turn, dice: game.dice, legal, steps };
  byLegal.set(steps, turn);
  return turn;
}

function extendFrames(frames: StepFrame[], side: Side, steps: readonly Step[], variant: Variant): StepFrame[] {
  if (steps.length === 0) return [];
  const known = localCache.get(steps);
  if (known && known.frames === frames) return known.list;
  const list: StepFrame[] = [];
  let stacks = frames.at(-1)?.stacks ?? startStacks(variant);
  for (const step of steps) {
    const moved = stepStacks(stacks, side, step, variant);
    stacks = moved.stacks;
    list.push({ stacks, id: moved.id, hit: moved.hit !== null, off: step[1] <= 0, log: -2, side, from: step[0] });
  }
  localCache.set(steps, { frames, list });
  return list;
}

function GameSkeleton({ frame }: { frame: Frame }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const size = frame.compact ? 32 : 48;
  const bar = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: size }}>
      <Skeleton width={size} height={size} radius={999} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        <Skeleton width={120} height={14} />
        <Skeleton width={72} height={12} />
      </div>
    </div>
  );
  const board = (
    <div
      className="pg-skeleton"
      style={{
        width: frame.board,
        height: boardHeight(frame.board),
        borderRadius: frame.board * 0.025,
        backgroundColor: look.panel,
        flex: 'none',
      }}
    />
  );
  const panel = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Skeleton width="60%" height={18} />
      <Skeleton width="100%" height={56} radius={16} />
      <Skeleton width="100%" height={44} radius={999} />
      <Skeleton width="100%" height={80} radius={12} />
    </div>
  );
  if (frame.layout === 'side') {
    return (
      <div
        role="status"
        aria-label={translate('Loading the game')}
        style={{ position: 'absolute', inset: 0, display: 'flex', gap: frame.pad, padding: frame.pad, paddingRight: ACTIVITY_CLOSE_SPACE }}
      >
        <div style={{ width: frame.panel, flex: 'none', display: 'flex', flexDirection: 'column', gap: 8, paddingTop: HEADER - frame.pad }}>
          {bar}
          {panel}
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{board}</div>
      </div>
    );
  }
  if (frame.layout === 'wide') {
    return (
      <div role="status" aria-label={translate('Loading the game')} style={{ position: 'absolute', inset: 0, display: 'flex', gap: 16, padding: 16 }}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: frame.board }}>
            {bar}
            {board}
            {bar}
          </div>
        </div>
        <div style={{ width: frame.panel, flex: 'none', paddingTop: 4 }}>{panel}</div>
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-label={translate('Loading the game')}
      style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', padding: `${HEADER}px 0 0` }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: frame.board }}>
        {bar}
        {board}
        {bar}
        {panel}
      </div>
    </div>
  );
}

function useAssetsReady(urls: readonly string[]): boolean {
  const key = urls.join('|');
  const [ready, setReady] = useState('');
  useEffect(() => {
    let live = true;
    void Promise.all(
      key.split('|').map(
        (src) =>
          new Promise<void>((resolve) => {
            const image = new Image();
            image.onload = () => {
              void image.decode().then(resolve, resolve);
            };
            image.onerror = () => {
              resolve();
            };
            image.src = src;
          }),
      ),
    ).then(() => {
      if (live) setReady(key);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return ready === key;
}

const ASSETS = [ART.wood, ART.leather, ART.felt, ART.ivory, ART.ebony];

function loadAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
}

function BoardButton({
  label,
  onPress,
  primary = false,
  height,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  height: number;
  disabled?: boolean;
}): React.ReactElement {
  return (
    <button
      type="button"
      className="bg-board-button"
      disabled={disabled}
      onClick={onPress}
      style={{
        height,
        minWidth: height * 1.9,
        padding: `0 ${Math.round(height * 0.42)}px`,
        borderRadius: 999,
        border: primary ? '1px solid rgba(80, 52, 20, 0.5)' : '1px solid rgba(255, 236, 200, 0.28)',
        background: primary ? 'linear-gradient(180deg, #fffaf0 0%, #efe3c6 100%)' : 'rgba(22, 13, 6, 0.72)',
        color: primary ? '#2d1d0c' : '#f8ecd4',
        fontFamily: fontName.head,
        fontSize: Math.max(13, Math.min(17, height * 0.42)),
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        whiteSpace: 'nowrap',
        flex: 'none',
        pointerEvents: 'auto',
      }}
    >
      {label}
    </button>
  );
}

function BoardNote({ text, height }: { text: string; height: number }): React.ReactElement {
  return (
    <span
      role="status"
      className="bg-rise"
      style={{
        height,
        display: 'inline-flex',
        alignItems: 'center',
        padding: `0 ${Math.round(height * 0.45)}px`,
        borderRadius: 999,
        background: 'rgba(22, 13, 6, 0.72)',
        color: '#f8ecd4',
        fontFamily: fontName.sans,
        fontSize: Math.max(12, Math.min(15, height * 0.4)),
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );
}

export default function Backgammon(props: ActivityProps): React.ReactElement {
  useLanguage();
  const { me } = props;
  const look = useLook();
  const [rootRef, box] = useSize();
  const [focus, setFocus] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [lobby, setLobby] = useState(false);
  const [view, setView] = useState<{ gid: string; ply: number } | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [auto, setAutoState] = useState(loadAuto);
  const [local, setLocal] = useState<{ key: string; steps: Step[]; mark: number }>({ key: '', steps: [], mark: 0 });
  const [liveSeen, setLiveSeen] = useState<ReadonlySet<string>>(new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const assetsReady = useAssetsReady(ASSETS);
  const [expectGame] = useState(() => expectsGame(props.roomId));
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

  const openGame = useCallback((gid: string): void => {
    setFocus(gid);
    setLobby(false);
    setView(null);
  }, []);

  const controller = useBackgammon(props, openGame);
  const { games } = controller;

  useEffect(
    () => () => {
      releaseBot();
    },
    [],
  );

  const visible = (gid: string | null): Game | null =>
    gid ? (games.find((item) => item.gid === gid && !(item.result?.reason === 'abort' && !(item.a && item.b))) ?? null) : null;
  const myActive = games.find((item) => item.status === 'live' && roleIn(item, me.id) !== null) ?? null;
  const waiting = controller.openTable !== null && roleIn(controller.openTable, me.id) !== null;
  if (myActive && lobby) setLobby(false);
  const featured =
    games
      .filter((item) => item.status === 'live' && roleIn(item, me.id) === null && controller.attended(item))
      .sort((left, right) => Number(left.bot !== null) - Number(right.bot !== null) || right.at - left.at)[0] ?? null;
  const base = myActive ?? (lobby || waiting ? null : (visible(focus) ?? visible(pinned) ?? featured));
  const players = base ? [base.a, base.b].flatMap((record) => (record && record.bot === 0 ? [record.sid] : [])) : [];
  const followed =
    base && base.status === 'over' && roleIn(base, me.id) === null
      ? (games.find(
          (item) =>
            item.status === 'live' &&
            item.at > base.at &&
            roleIn(item, me.id) === null &&
            [item.a, item.b].some((record) => record !== null && record.bot === 0 && players.includes(record.sid)),
        ) ?? null)
      : null;
  const game = followed ?? base;
  const role = game ? roleIn(game, me.id) : null;
  if (followed && focus !== followed.gid) setFocus(followed.gid);
  else if (game && !followed && focus !== game.gid && pinned !== game.gid) setPinned(game.gid);
  if (game && game.status === 'live' && !liveSeen.has(game.gid)) setLiveSeen(new Set([...liveSeen, game.gid]));

  const bottom: Side = role?.side ?? 'a';
  const over = game?.status === 'over';
  const totalLogs = game ? game.logs.length : 0;
  const viewPly = over && view && game && view.gid === game.gid ? Math.min(view.ply, totalLogs) : null;
  const viewing = viewPly !== null && viewPly < totalLogs;
  const reclaimBlocked = game ? controller.reclaimable.some((item) => item.gid === game.gid) : false;
  const myMove = Boolean(
    game && role && game.status === 'live' && game.phase === 'moving' && game.turn === role.side && game.dice && !reclaimBlocked,
  );
  const turnKey = myMove && game ? `${game.gid}:${game.t}` : '';
  const rolloffKey = game && rolloffShown(game) ? `${game.gid}:${game.openings.length}` : '';
  const [rolloffDone, setRolloffDone] = useState('');
  useEffect(() => {
    if (!rolloffKey || rolloffDone === rolloffKey) return;
    const timer = window.setTimeout(() => {
      setRolloffDone(rolloffKey);
    }, ROLLOFF_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [rolloffKey, rolloffDone]);
  const rolloff = rolloffKey !== '' && rolloffDone !== rolloffKey;
  const steps = local.key === turnKey && turnKey ? local.steps : NO_STEPS;
  const mySide = role?.side ?? null;
  const legal = myMove && game ? legalOf(game) : null;
  const forcedAll = legal !== null && legal.plays.length <= 1;
  const turnState = game && legal && !forcedAll ? turnOf(game, legal, steps) : null;
  const complete = turnState !== null && steps.length === turnState.legal.max;

  const { frames, ends } = game ? framesOf(game) : NO_FRAMES;
  const localFrames = mySide && game ? extendFrames(frames, mySide, steps, game.variant) : [];
  const gid = game?.gid ?? '';
  const target = viewPly !== null ? (ends[viewPly] ?? 0) : Math.max(0, frames.length - 1 + localFrames.length);
  const [shown, setShown] = useState({ gid, index: target });
  const lastAdvance = useRef(0);
  let shownIndex = shown.index;
  if (shown.gid !== gid || shown.index > target) {
    shownIndex = target;
    setShown({ gid, index: target });
  }
  const frameAt = (index: number): StepFrame | undefined => (index < frames.length ? frames[index] : localFrames[index - frames.length]);
  const shownFrame = frameAt(shownIndex) ?? frameAt(target);
  const caughtUp = shownIndex >= target;

  useEffect(() => {
    if (shown.gid !== gid || shown.index >= target) return;
    const behind = target - shown.index;
    const delay = behind > 12 ? 0 : elapsed(lastAdvance.current) > STEP_MS + 80 ? 20 : STEP_MS;
    const timer = window.setTimeout(() => {
      lastAdvance.current = performance.now();
      setShown({ gid, index: behind > 12 ? target : shown.index + 1 });
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [gid, shown, target]);

  const soundIndex = useRef({ gid: '', index: -1 });
  useEffect(() => {
    const previous = soundIndex.current;
    soundIndex.current = { gid, index: shownIndex };
    if (previous.gid !== gid || shownIndex !== previous.index + 1) return;
    const frame = frameAt(shownIndex);
    if (!frame || frame.id === null) return;
    controller.sound(frame.hit ? 'hit' : frame.off ? 'off' : 'move');
  });

  const stuck = Boolean(myMove && legal && legal.max === 0);
  const opponentStuck = Boolean(
    game && game.status === 'live' && game.phase === 'moving' && game.turn && game.turn !== role?.side && legalOf(game)?.max === 0,
  );

  const autoTimer = useRef(0);
  const play = (path: Step[]): void => {
    if (!turnState || !role || !game) return;
    const next = [...steps, ...path];
    const forced = forcedRest({ ...turnState, steps: next });
    const all = forced ? [...next, ...forced] : next;
    setLocal({ key: turnKey, steps: all, mark: forced ? next.length : all.length });
    window.clearTimeout(autoTimer.current);
    if (auto && all.length === turnState.legal.max) {
      autoTimer.current = window.setTimeout(
        () => {
          controller.submit(game, all);
        },
        STEP_MS * (all.length - steps.length) + 160,
      );
    }
  };

  const [refused, setRefused] = useState<{ key: string; text: string } | null>(null);
  const refusedKey = `${turnKey}:${steps.length}`;
  const refusedText = refused && turnKey && refused.key === refusedKey ? refused.text : null;
  const refuse = (from: number, to: number | null): void => {
    if (!turnState) return;
    const why = refusal(turnState, from, to);
    if (!why) return;
    const text =
      why === 'block'
        ? translate('Six points in a row need an opponent checker ahead of them')
        : turnState.legal.rules.limit > 1
          ? translate('Only two checkers can leave the head on this roll')
          : translate('Only one checker can leave the head each turn');
    setRefused({ key: refusedKey, text });
  };

  const undo = (): void => {
    window.clearTimeout(autoTimer.current);
    if (steps.length === 0) return;
    const keep = local.mark < steps.length ? Math.max(0, local.mark - 1) : steps.length - 1;
    setLocal({ key: turnKey, steps: steps.slice(0, keep), mark: keep });
  };

  const done = (): void => {
    if (game && complete) controller.submit(game, steps);
  };

  const soundState = useRef<{ gid: string | null; status: string | null; rematch: string; offer: string }>({
    gid: null,
    status: null,
    rematch: '',
    offer: '',
  });
  const soundTimers = useRef<number[]>([]);
  useEffect(() => {
    const previous = soundState.current;
    const id = game?.gid ?? null;
    const status = game?.status ?? null;
    const rematch = game?.rematch && mySide && game.rematch.by !== mySide ? game.rematch.n : '';
    const offer = game?.offer ? `${game.gid}:${game.t}` : '';
    soundState.current = { gid: id, status, rematch, offer };
    if (!game) return;
    if (rematch && rematch !== previous.rematch) controller.sound('notify');
    if (offer && offer !== previous.offer) controller.sound('double');
    if (previous.gid !== id) {
      if (mySide && status === 'live' && game.logs.length === 0) controller.sound('start');
      return;
    }
    if (previous.status === 'pending' && status === 'live' && mySide) controller.sound('start');
    const result = game.result;
    if (previous.status !== 'live' || status !== 'over' || !result || result.reason === 'abort') return;
    const sound = mySide && result.winner !== mySide ? 'lose' : 'win';
    soundTimers.current.push(
      window.setTimeout(() => {
        controller.sound(sound);
      }, 700),
    );
  }, [controller, game, mySide]);

  useEffect(() => {
    const timers = soundTimers.current;
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, []);

  const { announceLook } = controller;
  useEffect(() => {
    announceLook(game?.gid ?? '');
  }, [announceLook, game?.gid]);

  const selectPly = (ply: number): void => {
    if (!game || game.status !== 'over') return;
    setView({ gid: game.gid, ply: Math.max(0, Math.min(game.logs.length, ply)) });
  };
  const currentPly = viewPly ?? totalLogs;

  const canDoubleNow = Boolean(game && role && canOffer(game, role.side) && !reclaimBlocked);
  const takerTurn = Boolean(game && role && game.phase === 'doubled' && game.offer && game.offer.by !== role.side);

  const handleKey = useEffectEvent((event: KeyboardEvent): boolean => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return false;
    const targetNode = event.target;
    if (targetNode instanceof HTMLElement && (targetNode.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetNode.tagName)))
      return false;
    if (targetNode instanceof HTMLElement && targetNode.closest('[role=dialog]')) return false;
    if (!game) return false;
    if (game.status === 'over') {
      if (event.key === 'ArrowLeft') selectPly(currentPly - 1);
      else if (event.key === 'ArrowRight') selectPly(currentPly + 1);
      else if (event.key === 'Home') selectPly(0);
      else if (event.key === 'End') selectPly(totalLogs);
      else return false;
      return true;
    }
    const key = event.key.toLowerCase();
    if (canDoubleNow && (key === 'r' || ((key === ' ' || key === 'enter') && !(targetNode instanceof HTMLButtonElement)))) {
      controller.roll(game);
      return true;
    }
    if (canDoubleNow && key === 'd') {
      controller.double(game);
      return true;
    }
    if (turnState && (key === 'backspace' || key === 'u' || key === 'z')) {
      undo();
      return true;
    }
    if (complete && (key === 'enter' || key === ' ') && !(targetNode instanceof HTMLButtonElement)) {
      done();
      return true;
    }
    return false;
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      if (!handleKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', listener, true);
    return () => {
      window.removeEventListener('keydown', listener, true);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__backgammon = {
      controller,
      props,
      legal: legalPlays,
      turn: caughtUp && !viewing && !rolloff ? turnState : null,
      next: nextSteps,
      refusal,
      playback: { shown: shownIndex, target, frames: frames.length },
    };
    window.__activity = { props, received: window.__activity?.received ?? [] };
  });

  const { subscribe } = props;
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    return subscribe((body, from) => {
      window.__activity?.received.push({ body, from });
    });
  }, [subscribe]);

  const touchPortrait = box.height > box.width && touch;
  const frame = frameFor(box.width, box.height, touchPortrait);
  const { layout, compact, pad } = frame;
  const boardWidth = frame.board;
  const unit = boardWidth / UNITS_W;
  const loading = !controller.settled && games.length === 0;
  const modalOpen = Boolean(
    game && over && liveSeen.has(game.gid) && !dismissed.has(game.gid) && caughtUp && (role || game.result?.reason !== 'abort'),
  );

  const dismissModal = (): void => {
    if (game) setDismissed(new Set([...dismissed, game.gid]));
  };

  const toLobby = (): void => {
    dismissModal();
    setFocus(null);
    setPinned(null);
    setView(null);
    setLobby(true);
  };

  const rematch = (): void => {
    if (!game) return;
    dismissModal();
    const next = controller.offerRematch(game);
    if (next) openGame(next);
  };

  const toggleMute = (): void => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const setAuto = (next: boolean): void => {
    setAutoState(next);
    try {
      localStorage.setItem(AUTO_KEY, next ? '1' : '0');
    } catch {
      return;
    }
  };

  const watchers = game ? controller.lookers(game.gid).filter((id) => id !== me.id && id !== game.a?.sid && id !== game.b?.sid).length : 0;
  const thinking = Boolean(game?.bot && controller.thinking.has(game.gid));
  const scores = game ? (over ? scoreAfter(game) : game.prior) : ([0, 0] as const);
  const shownBoard = !game
    ? null
    : viewPly === null
      ? game.board
      : viewPly === 0
        ? (game.logs[0]?.before ?? game.board)
        : (game.logs[viewPly - 1]?.after ?? game.board);
  const localBoard =
    !game || !shownBoard || !mySide || steps.length === 0 || viewPly !== null
      ? shownBoard
      : applySteps(shownBoard, mySide, steps, game.variant);

  const bar = (side: Side): React.ReactElement | null => {
    if (!game) return null;
    const record = game[side];
    const person = record && record.bot === 0 ? (controller.peopleById.get(record.sid) ?? null) : null;
    const isMe = record?.sid === me.id && record.bot === 0;
    const live = game.status === 'live';
    const off = localBoard ? offCount(localBoard[side]) : 0;
    const status = !record
      ? translate('Free seat')
      : record.bot
        ? controller.botError && live
          ? translate('Could not move')
          : `${sideName(side)}${off > 0 ? translate(' · {0} off', off) : ''}`
        : live && !person
          ? translate('Left the call')
          : live && person && person.activity !== ACTIVITY
            ? translate('Away from the board')
            : `${sideName(side)}${isMe ? translate(' · You') : ''}${off > 0 ? translate(' · {0} off', off) : ''}`;
    return (
      <PlayerBar
        side={side}
        name={record ? playerName(game, side) : translate('Waiting for a player')}
        color={record?.color ?? '#9aa1aa'}
        avatar={record?.avatar ?? ''}
        person={person}
        bot={Boolean(record?.bot)}
        placeholder={!record}
        active={Boolean(live && game.turn === side && game.phase !== 'opening')}
        status={status}
        warn={status === 'Left the call' || status === 'Could not move'}
        thinking={Boolean(record?.bot && thinking && game.turn === side)}
        pips={record && localBoard ? pipCount(localBoard, side) : null}
        score={game.a && game.b && game.ml !== 1 ? (side === 'a' ? scores[0] : scores[1]) : null}
        compact={compact}
      />
    );
  };

  const dieSize = Math.max(18, Math.round(unit * 0.98));
  const buttonHeight = Math.round(Math.max(30, Math.min(44, unit * 1.3)));

  const diceView = (():
    | { side: Side; values: (number | null)[]; used: boolean[]; roll: string }
    | { opening: true; values: [number | null, number | null]; roll: string }
    | null => {
    if (!game) return null;
    const animatingLog =
      viewPly !== null ? (viewPly > 0 ? viewPly - 1 : null) : shownIndex < frames.length - 1 ? (frames[shownIndex + 1]?.log ?? null) : null;
    if (animatingLog !== null) {
      const log = game.logs[animatingLog];
      if (!log?.dice) return null;
      const doneSteps = log.steps.filter((_, index) => (ends[animatingLog] ?? 0) - log.steps.length + index + 1 <= shownIndex);
      const values = diceList(log.dice);
      const left = remainingDice(log.dice, doneSteps);
      const used = values.map((value) => {
        const at = left.indexOf(value);
        if (at >= 0) {
          left.splice(at, 1);
          return false;
        }
        return true;
      });
      return { side: log.side, values, used, roll: `${game.gid}:${log.r}` };
    }
    if (game.status !== 'live') return null;
    if (game.phase === 'opening') {
      return { opening: true, values: [null, null], roll: `${game.gid}:o${game.r}` };
    }
    const last = game.openings.at(-1);
    if (rolloff && last)
      return { opening: true, values: [last[other(bottom)], last[bottom]], roll: `${game.gid}:o${game.openings.length - 1}` };
    const turn = game.turn;
    if (!turn) return null;
    if (game.phase === 'rolling' || (game.phase === 'preroll' && !canOffer(game, turn)))
      return { side: turn, values: [null, null], used: [false, false], roll: `${game.gid}:${game.r}` };
    if (game.phase === 'moving' && game.dice) {
      const values = diceList(game.dice);
      if (turn !== role?.side) return { side: turn, values, used: values.map(() => false), roll: `${game.gid}:${game.r}` };
      const left = remainingDice(game.dice, steps);
      const used = values.map((value) => {
        const at = left.indexOf(value);
        if (at >= 0) {
          left.splice(at, 1);
          return false;
        }
        return true;
      });
      return { side: turn, values, used, roll: `${game.gid}:${game.r}` };
    }
    return null;
  })();

  const throwSound = (): void => {
    controller.sound('roll');
  };

  const diceNode = (side: Side, values: (number | null)[], used: boolean[], roll: string): React.ReactElement => (
    <div style={{ display: 'flex', gap: unit * 0.22, alignItems: 'center', pointerEvents: 'none' }}>
      {values.map((value, index) => (
        <Die
          key={`${roll}:${index}`}
          value={value}
          size={values.length > 2 ? Math.round(dieSize * 0.86) : dieSize}
          used={used[index] ?? false}
          roll={`${roll}:${index}`}
          from={side === bottom ? 1 : -1}
          delay={index * 50}
          onThrow={index === 0 ? throwSound : undefined}
        />
      ))}
    </div>
  );

  let leftGap: React.ReactNode = null;
  let rightGap: React.ReactNode = null;
  if (diceView && 'opening' in diceView) {
    leftGap = diceNode(other(bottom), [diceView.values[0]], [false], `${diceView.roll}:l`);
    rightGap = diceNode(bottom, [diceView.values[1]], [false], `${diceView.roll}:r`);
    if (rolloff && game?.first) {
      const note = <BoardNote text={translate('{0} starts', sideName(game.first))} height={buttonHeight} />;
      if (game.first === bottom)
        rightGap = (
          <>
            {rightGap}
            {note}
          </>
        );
      else
        leftGap = (
          <>
            {leftGap}
            {note}
          </>
        );
    }
  } else if (diceView) {
    const node = diceNode(diceView.side, diceView.values, diceView.used, diceView.roll);
    if (diceView.side === bottom) rightGap = node;
    else leftGap = node;
  }
  if (game && caughtUp && !viewing && !rolloff) {
    if (canDoubleNow) {
      leftGap = (
        <BoardButton
          label={translate('Double to {0}', game.cube.value * 2)}
          height={buttonHeight}
          onPress={() => {
            controller.double(game);
          }}
        />
      );
      rightGap = (
        <BoardButton
          label={translate('Roll')}
          primary
          height={buttonHeight}
          onPress={() => {
            controller.roll(game);
          }}
        />
      );
    } else if (myMove && stuck) leftGap = <BoardNote text={translate('No legal moves')} height={buttonHeight} />;
    else if (myMove && forcedAll) leftGap = <BoardNote text={translate('Forced move')} height={buttonHeight} />;
    else if (myMove && turnState) {
      leftGap =
        steps.length > 0 || complete ? (
          <>
            <BoardButton label={translate('Undo')} height={buttonHeight} disabled={steps.length === 0} onPress={undo} />
            {complete && !auto ? <BoardButton label={translate('Done')} primary height={buttonHeight} onPress={done} /> : null}
          </>
        ) : null;
    } else if (opponentStuck && game.turn) {
      const node = <BoardNote text={translate('{0} cannot move', playerName(game, game.turn))} height={buttonHeight} />;
      if (game.turn === bottom) leftGap = node;
      else rightGap = node;
    }
  }

  const center =
    game && game.phase === 'doubled' && game.offer && caughtUp ? (
      <div
        role="dialog"
        aria-label={translate('Double offered')}
        className="bg-modal-fast"
        style={{
          width: Math.min(320, boardWidth - 24),
          borderRadius: 18,
          padding: '16px 16px 14px',
          backgroundColor: look.bg,
          border: `1px solid ${look.border}`,
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <CubeFace value={game.offer.value} size={48} offered />
        <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>
          {game.offer.by === role?.side
            ? translate('You doubled to {0}', game.offer.value)
            : translate('{0} doubles to {1}', playerName(game, game.offer.by), game.offer.value)}
        </span>
        <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, lineHeight: '19px' }}>
          {takerTurn
            ? translate('Take to play on for {0} and own the cube, or pass and lose {1} now.', pointsText(game.offer.value), pointsText(game.cube.value))
            : game.offer.by === role?.side
              ? translate('Waiting for {0} to take or pass', playerName(game, other(game.offer.by)))
              : translate('{0} to take or pass', playerName(game, other(game.offer.by)))}
        </span>
        {takerTurn ? (
          <div style={{ display: 'flex', gap: 8, width: '100%' }}>
            <div style={{ flex: 1, display: 'flex' }}>
              <Button
                size="md"
                variant="outline"
                color="secondary"
                pill
                block
                label={translate('Pass')}
                accessibility={{ label: translate('Pass and lose this game') }}
                onPress={() => {
                  controller.answer(game, false);
                }}
              />
            </div>
            <div style={{ flex: 1, display: 'flex' }}>
              <Button
                size="md"
                variant="primary"
                pill
                block
                label={translate('Take')}
                accessibility={{ label: translate('Take the double') }}
                onPress={() => {
                  controller.answer(game, true);
                }}
              />
            </div>
          </div>
        ) : null}
      </div>
    ) : modalOpen && game && boardWidth >= MODAL_BOARD ? (
      <ResultModal game={game} meId={me.id} onClose={dismissModal} onRematch={rematch} onLobby={toLobby} />
    ) : null;

  const lastLog = game && !viewing ? game.logs.at(-1) : null;
  const showTrace = Boolean(lastLog && lastLog.dice && caughtUp && game && (lastLog.side !== role?.side || !role) && steps.length === 0);
  const lastIndex = totalLogs - 1;
  const recent = new Set(showTrace ? frames.filter((item) => item.log === lastIndex && item.id !== null).map((item) => item.id ?? -1) : []);
  const traces =
    showTrace && lastLog
      ? lastLog.steps
          .filter((step, index) => !lastLog.steps.slice(0, index).some((earlier) => earlier[1] === step[0]))
          .map((step) => ({ side: lastLog.side, point: step[0] }))
      : [];

  const interactive = caughtUp && !viewing && !rolloff ? turnState : null;
  const boardBlock =
    game && boardWidth > 0 && shownFrame ? (
      <div style={{ position: 'relative', width: boardWidth, height: boardHeight(boardWidth), flex: 'none' }}>
        {assetsReady ? (
          <Board
            width={boardWidth}
            variant={game.variant}
            bottom={bottom}
            stacks={shownFrame.stacks}
            turn={interactive}
            moved={shownFrame.id}
            recent={recent}
            traces={traces}
            cube={
              game.ml === 1 || game.variant === 'long'
                ? null
                : { value: game.cube.value, owner: game.cube.owner, offered: game.phase === 'doubled' }
            }
            leftGap={leftGap}
            rightGap={rightGap}
            center={center}
            label={translate('Backgammon board, {0} at the bottom, {1} {2} played', sideName(bottom), game.logs.length, game.logs.length === 1 ? translate('turn') : translate('turns'))}
            onPlay={play}
            onRefuse={refuse}
          />
        ) : (
          <div
            role="status"
            aria-label={translate('Loading the board')}
            className="pg-skeleton"
            style={{ position: 'absolute', inset: 0, borderRadius: boardWidth * 0.025, backgroundColor: look.panel }}
          />
        )}
      </div>
    ) : null;

  const resultButtons =
    game && over ? (
      <div style={{ display: 'flex', gap: 8 }}>
        {role ? (
          <div style={{ flex: 1, display: 'flex' }}>
            <Button
              size="md"
              variant="primary"
              pill
              block
              label={rematchLabel(game, role)}
              disabled={rematchLabel(game, role) === 'Rematch offered'}
              onPress={rematch}
            />
          </div>
        ) : null}
        <div style={{ flex: 1, display: 'flex' }}>
          <Button size="md" variant="outline" color="secondary" pill block label={translate('Lobby')} onPress={toLobby} />
        </div>
      </div>
    ) : null;

  const spectatorNote =
    game && !role ? (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ flex: '1 1 160px', fontFamily: fontName.sans, fontSize: 14, color: look.sub, lineHeight: '20px' }}>
          {translate('You are watching {0} (Ivory) and {1} (Ebony).', playerName(game, 'a'), playerName(game, 'b'))}
        </span>
        {over ? null : (
          <Button
            size="sm"
            variant="outline"
            color="secondary"
            pill
            label={translate('Lobby')}
            accessibility={{ label: translate('Back to the lobby') }}
            onPress={toLobby}
          />
        )}
      </div>
    ) : null;

  const details = game ? (
    <>
      <GameBanners game={game} controller={controller} meId={me.id} onOpenGame={openGame} />
      <TurnCard
        game={game}
        meId={me.id}
        thinking={thinking}
        touch={touch}
        stuck={stuck || opponentStuck}
        hint={refusedText}
        rolloff={rolloff}
      />
      {over ? (
        resultButtons
      ) : (
        <GameActions
          key={`${game.gid}:${game.status}`}
          game={game}
          controller={controller}
          meId={me.id}
          compact={compact}
          auto={auto}
          onAuto={setAuto}
        />
      )}
      <MoveList game={game} current={currentPly} onSelect={over ? selectPly : null} />
      {over && totalLogs > 0 ? <ReplayControls current={currentPly} total={totalLogs} onSelect={selectPly} /> : null}
      {spectatorNote}
    </>
  ) : null;

  const sound = (
    <RoundButton label={muted ? translate('Turn sounds on') : translate('Mute sounds')} icon={muted ? IconVolumeOff : IconVolumeFull} onPress={toggleMute} />
  );
  const soundInPanel = game !== null && layout === 'side';
  const tools = (
    <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, zIndex: 40, display: 'flex', gap: 8 }}>{sound}</div>
  );
  const topSide = other(bottom);

  let content: React.ReactElement;
  if (box.width === 0) content = <></>;
  else if (loading) content = expectGame ? <GameSkeleton frame={frame} /> : <LobbySkeleton narrow={box.width < 600} />;
  else if (!game) content = <Lobby controller={controller} me={me} width={box.width} onOpenGame={openGame} />;
  else if (layout === 'wide') {
    content = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 16, padding: 16 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: boardWidth }}>
            {bar(topSide)}
            {boardBlock}
            {bar(bottom)}
          </div>
        </div>
        <div
          className="bg-scroll"
          style={{
            width: frame.panel,
            flex: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            minHeight: 0,
            overflowY: 'auto',
            paddingTop: 4,
          }}
        >
          <div style={{ paddingRight: ACTIVITY_CLOSE_SPACE + 36 }}>
            <GameHeader game={game} watchers={watchers} />
          </div>
          {details}
        </div>
      </div>
    );
  } else if (layout === 'side') {
    content = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: pad, padding: pad, paddingRight: ACTIVITY_CLOSE_SPACE }}>
        <div style={{ width: frame.panel, flex: 'none', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
          <div style={{ height: HEADER - pad, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
            {sound}
          </div>
          {bar(topSide)}
          <div
            className="bg-scroll"
            style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '6px 2px 6px 0' }}
          >
            <GameHeader game={game} watchers={watchers} />
            {details}
          </div>
          {bar(bottom)}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{boardBlock}</div>
      </div>
    );
  } else {
    content = (
      <div className="bg-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 10, width: boardWidth, margin: '0 auto', padding: `${HEADER}px 0 24px` }}
        >
          {bar(topSide)}
          {boardBlock}
          {bar(bottom)}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
            {details}
            <GameHeader game={game} watchers={watchers} />
          </div>
        </div>
      </div>
    );
  }

  const notice = controller.notice;
  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="Backgammon"
      data-player={me.id}
      data-layout={game ? layout : 'lobby'}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans }}
    >
      {content}
      {loading || soundInPanel ? null : tools}
      {notice ? (
        <div
          role="status"
          className="bg-rise"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 16,
            transform: 'translateX(-50%)',
            zIndex: 90,
            padding: '9px 16px',
            borderRadius: 999,
            backgroundColor: look.text,
            color: look.bg,
            fontFamily: fontName.sans,
            fontSize: 14,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {notice}
        </div>
      ) : null}
    </div>
  );
}
