import { translate, useLanguage } from '../language';
import { IconArrowTopBottom } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowTopBottom';
import { IconSettingsGear1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsGear1';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { Board, type BoardArrow, type BoardBadge } from './Board';
import { ENGINE_TASK, releaseEngines, sharedEngine } from './engine';
import { GameActions, GameBanners, GameHeader, GameOverModal, GamePanel, NavButtons, PgnTools, ResultCard } from './GamePanel';
import { Challenges, GamesPanel, IncomingCard, PlayPanel, type PlayMode } from './Lobby';
import { ClassIcon, MoveList } from './MoveList';
import { PlayerBar, type ClockInfo } from './PlayerBar';
import { bankedMs, clockRuns, pgnResult, playerName, turnOfGame, type Game } from './protocol';
import { EvalBar, partialReview, ReviewPanel, useReview } from './ReviewPanel';
import { isLegalUci, kingSquare, materialOf, other, START_FEN, type Side, type Square } from './rules';
import { SettingsSheet } from './Settings';
import { LoadBar } from '../loading/LoadBar';
import { ART_TASK, assetsFor, boardTheme, pieceSet, preloadImages, useChessSettings } from './theme';
import { IconButton, Segmented, useElementSize } from './ui';
import { gameKey, roleIn, useChess } from './useChess';
import './chess.css';

type Tab = 'play' | 'game' | 'games';
type Layout = 'stack' | 'wide' | 'side';

const HINT_ARROW = 'rgba(92, 176, 62, 0.9)';
const BEST_ARROW = 'rgba(92, 176, 62, 0.85)';
const TOP_CLEARANCE = 64;
const HEADER_HEIGHT = 56;
const TOOLS_WIDTH = 88;

let lastMode: PlayMode = 'friend';

declare global {
  interface Window {
    __chess?: { controller: unknown; props: ActivityProps };
    __activity?: { props: ActivityProps; received: { body: JsonValue; from: string }[] };
  }
}

interface Frame {
  layout: Layout;
  board: number;
  compact: boolean;
  panel: number;
  pad: number;
  evalWidth: number;
  evalGap: number;
  clearTop: boolean;
}

function frameFor(width: number, height: number, touchPortrait: boolean, overhang: number, withEval: boolean): Frame {
  const tall = 1 + overhang / 8;
  const fit = (size: number): number => Math.max(160, Math.floor(size / 8) * 8);
  const stackEval = withEval ? 12 : 0;
  const stackGap = withEval ? 6 : 0;
  const chrome = HEADER_HEIGHT + 6 + 2 * (40 + 6) + 8;
  const controls = width >= 600 ? 38 + 40 + 50 + 3 * 6 + 4 : 0;
  const stack: Frame = { layout: 'stack', board: fit(Math.min(width - 16 - stackEval - stackGap, (height - chrome - controls) / tall)), compact: true, panel: 0, pad: 8, evalWidth: stackEval, evalGap: stackGap, clearTop: false };
  if (width < 600 || touchPortrait) return stack;
  const short = height < 480;
  const pad = short ? 8 : 16;
  const evalWidth = withEval ? (short ? 12 : 24) : 0;
  const evalGap = withEval ? (short ? 6 : 8) : 0;
  const panelWide = Math.round(Math.min(400, Math.max(310, width * 0.33)));
  const wide = fit(Math.min(width - panelWide - 3 * 16 - evalWidth - evalGap, (height - TOP_CLEARANCE - 16 - 2 * (48 + 12)) / tall));
  const tight = height < 560;
  const sideBoard = (top: number, right: number): number => fit(Math.min((height - top - pad) / tall, width - (tight ? 280 : 320) - 2 * pad - right - evalWidth - evalGap));
  const below = sideBoard(ACTIVITY_CLOSE_SPACE, pad);
  const beside = sideBoard(pad, ACTIVITY_CLOSE_SPACE);
  const side = Math.max(below, beside);
  if (height >= width && stack.board >= 1.2 * Math.max(wide, side)) return stack;
  if (!short && (wide >= 640 || side <= wide * 1.1)) return { layout: 'wide', board: wide, compact: false, panel: panelWide, pad: 16, evalWidth, evalGap, clearTop: false };
  const clearTop = below >= beside;
  return { layout: 'side', board: side, compact: tight, panel: width - side - evalWidth - evalGap - 2 * pad - (clearTop ? pad : ACTIVITY_CLOSE_SPACE), pad, evalWidth, evalGap, clearTop };
}

function lowThreshold(game: Game): number {
  if (!game.tc) return 0;
  return Math.min(30000, Math.max(10000, game.tc[0] * 100));
}

function useAssetsReady(urls: readonly string[]): boolean {
  const key = urls.join('|');
  const [ready, setReady] = useState('');
  useEffect(() => {
    if (urls.length === 0) return;
    let live = true;
    void preloadImages(urls).then(() => {
      if (live) setReady(key);
    });
    return () => {
      live = false;
    };
  }, [key, urls]);
  return ready === key || urls.length === 0;
}

function visibleGame(games: readonly Game[], gid: string | null): Game | null {
  if (!gid) return null;
  return games.find((game) => game.gid === gid && !(game.result?.reason === 'abort' && !(game.w && game.b))) ?? null;
}

export default function Chess(props: ActivityProps): React.ReactElement {
  useLanguage();
  const { me, people, compact: hostCompact } = props;
  const palette = useKitPalette();
  const settings = useChessSettings();
  const [rootRef, box] = useElementSize<HTMLDivElement>();
  const [focus, setFocus] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [tabChoice, setTab] = useState<Tab | null>(null);
  const [view, setView] = useState<{ gid: string; ply: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [liveSeen, setLiveSeen] = useState<ReadonlySet<string>>(new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [hint, setHint] = useState<{ key: string; uci: string } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [mode, setModeState] = useState<PlayMode>(lastMode);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const setMode = useCallback((next: PlayMode): void => {
    lastMode = next;
    setModeState(next);
  }, []);

  const openGame = useCallback((gid: string): void => {
    setFocus(gid);
    setPinned(null);
    setTab('game');
    setView(null);
    setReviewing(false);
  }, []);

  const controller = useChess(props, openGame);
  const { games } = controller;

  useEffect(
    () => () => {
      releaseEngines();
    },
    [],
  );

  const myActive = useMemo(() => games.find((item) => item.status !== 'over' && roleIn(item, me.id) !== null) ?? null, [games, me.id]);
  const featured = games
    .filter((item) => item.status === 'live' && roleIn(item, me.id) === null && controller.attended(item))
    .sort((left, right) => Number(left.bot !== null) - Number(right.bot !== null) || right.at - left.at)[0];
  const focusGame = visibleGame(games, focus);
  const pinnedGame = visibleGame(games, pinned);
  const baseGame = focusGame ?? myActive ?? pinnedGame ?? featured ?? null;
  const players = baseGame ? [baseGame.w, baseGame.b].filter((record) => record !== null && record.bot === 0).map((record) => record?.sid) : [];
  const followed =
    baseGame && baseGame.status === 'over' && !reviewing && roleIn(baseGame, me.id) === null
      ? (games.find(
          (item) =>
            item.status === 'live' &&
            item.at > baseGame.at &&
            roleIn(item, me.id) === null &&
            [item.w, item.b].some((record) => record !== null && record.bot === 0 && players.includes(record.sid)),
        ) ?? null)
      : null;
  const game = followed ?? baseGame;
  const role = game ? roleIn(game, me.id) : null;
  const shownGid = game?.gid ?? '';

  if (followed && focus !== followed.gid) setFocus(followed.gid);
  else if (game && !followed && !focusGame && pinned !== game.gid) setPinned(game.gid);

  if (game && game.status === 'live' && !liveSeen.has(game.gid)) setLiveSeen(new Set([...liveSeen, game.gid]));
  const modalOpen = Boolean(game && game.status === 'over' && liveSeen.has(game.gid) && !dismissed.has(game.gid) && !reviewing && (role || game.result?.reason !== 'abort'));

  const tab: Tab = tabChoice === 'game' && !game ? 'play' : (tabChoice ?? (game ? 'game' : 'play'));
  const viewPly = view && game && view.gid === game.gid ? view.ply : null;
  const setViewPly = useCallback(
    (ply: number | null): void => {
      setView(ply === null || !game ? null : { gid: game.gid, ply });
    },
    [game],
  );

  const total = game ? game.replay.plies.length : 0;
  const shownPly = viewPly === null ? total : Math.min(viewPly, total);
  const atLive = shownPly === total;
  const review = useReview(game && game.status === 'over' ? game : null, reviewing && game?.status === 'over');
  const reviewData = reviewing && game ? (review.review ?? partialReview(game, review.evals)) : null;

  const orientation: Side = ((): Side => {
    const base: Side = role ? role.side : 'w';
    return flipped ? other(base) : base;
  })();

  const theme = boardTheme(settings.board);
  const pieces = pieceSet(settings.pieces);
  const assets = useMemo(() => assetsFor(theme, pieces), [theme, pieces]);
  const assetsReady = useAssetsReady(assets);

  const showToast = useCallback((text: string): void => {
    setToast(text);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 2600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toast]);

  const soundState = useRef<{ gid: string | null; length: number; status: string | null }>({ gid: null, length: 0, status: null });
  useEffect(() => {
    const previous = soundState.current;
    const gid = game?.gid ?? null;
    const length = game?.moves.length ?? 0;
    const status = game?.status ?? null;
    soundState.current = { gid, length, status };
    if (!game) return;
    if (previous.gid !== gid) {
      if (role && length === 0 && status !== 'over') controller.sound('start');
      return;
    }
    if (length === previous.length + 1) {
      const ply = game.replay.plies[length - 1];
      if (ply) controller.sound(ply.castle ? 'castle' : ply.promotion ? 'promote' : ply.check ? 'check' : ply.captured ? 'capture' : 'move');
    }
    if (previous.status === 'pending' && status === 'live') controller.sound('start');
    if (previous.status === 'live' && status === 'over') {
      window.setTimeout(() => {
        controller.sound('end');
      }, 120);
    }
  }, [controller, game, role]);

  const lowAlerted = useRef(new Set<string>());
  const handleLow = useCallback((): void => {
    if (!shownGid || lowAlerted.current.has(shownGid)) return;
    lowAlerted.current.add(shownGid);
    controller.sound('lowtime');
  }, [controller, shownGid]);

  const playingLive = games.some((item) => item.status === 'live' && item.bot === null && roleIn(item, me.id) !== null);
  const lastIncoming = useRef(0);
  useEffect(() => {
    if (controller.incoming.length > lastIncoming.current && !playingLive) controller.sound('notify');
    lastIncoming.current = controller.incoming.length;
  }, [controller, controller.incoming.length, playingLive]);

  const offerKey = game ? `${game.drawOffer?.n ?? ''}|${game.takeback?.n ?? ''}|${game.rematch?.n ?? ''}` : '';
  const lastOffer = useRef('');
  useEffect(() => {
    if (offerKey && offerKey !== lastOffer.current && offerKey !== '||') {
      const incoming = game && role && (game.drawOffer?.by === other(role.side) || game.takeback?.by === other(role.side) || game.rematch?.by === other(role.side));
      if (incoming) controller.sound('notify');
    }
    lastOffer.current = offerKey;
  }, [controller, game, offerKey, role]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [shownGid]);

  const { announceLook } = controller;
  useEffect(() => {
    announceLook(shownGid);
  }, [announceLook, shownGid]);

  const premoves = game ? (controller.premoves[game.gid] ?? []) : [];
  const liveKey = game ? gameKey(game) : '';
  const runPremove = useEffectEvent((): void => {
    if (!game || !role || game.status !== 'live' || turnOfGame(game) !== role.side) return;
    const queued = controller.premoves[game.gid] ?? [];
    const [first, ...rest] = queued;
    if (!first) return;
    const fen = game.replay.fens[game.replay.fens.length - 1] ?? '';
    if (isLegalUci(fen, first)) {
      controller.move(game, first);
      controller.setPremoves(game.gid, rest);
    } else {
      controller.setPremoves(game.gid, []);
    }
  });
  useEffect(() => {
    runPremove();
  }, [liveKey]);

  useEffect(() => {
    if (game && game.status !== 'live' && (controller.premoves[game.gid]?.length ?? 0) > 0) controller.setPremoves(game.gid, []);
  }, [controller, game]);

  const selectPly = useCallback(
    (ply: number): void => {
      if (!game) return;
      const next = Math.max(0, Math.min(game.replay.plies.length, ply));
      const current = viewPly === null ? game.replay.plies.length : viewPly;
      if (next === current + 1) {
        const played = game.replay.plies[next - 1];
        if (played) controller.sound(played.castle ? 'castle' : played.check ? 'check' : played.captured ? 'capture' : 'move');
      }
      setViewPly(next >= game.replay.plies.length ? null : next);
    },
    [controller, game, setViewPly, viewPly],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (!game) return;
      if (event.key === 'ArrowLeft') selectPly(shownPly - 1);
      else if (event.key === 'ArrowRight') selectPly(shownPly + 1);
      else if (event.key === 'ArrowUp' || event.key === 'Home') selectPly(0);
      else if (event.key === 'ArrowDown' || event.key === 'End') selectPly(total);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [game, selectPly, shownPly, total]);

  const requestHint = useCallback((): void => {
    if (!game) return;
    const key = gameKey(game);
    const fen = game.replay.fens[game.replay.fens.length - 1] ?? '';
    setHintLoading(true);
    void sharedEngine('play')
      .then((engine) => engine.search(fen, { depth: 14, movetime: 1500, multipv: 1, skill: 20, elo: null }))
      .then((result) => {
        if (result?.bestmove && result.bestmove !== '(none)') setHint({ key, uci: result.bestmove });
      })
      .catch(() => {
        showToast(translate('Hints are not available right now'));
      })
      .finally(() => {
        setHintLoading(false);
      });
  }, [game, showToast]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__chess = { controller, props };
    const debug = window.__activity;
    window.__activity = { props, received: debug?.received ?? [] };
  });

  const { subscribe } = props;
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    return subscribe((body, from) => {
      window.__activity?.received.push({ body, from });
    });
  }, [subscribe]);

  const touchPortrait = useMemo(() => box.height > box.width && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches, [box.height, box.width]);
  const frame = frameFor(box.width, box.height, touchPortrait, pieces.overhang, reviewing && game?.status === 'over');
  const { layout, compact, evalWidth, evalGap, pad } = frame;
  const boardSize = box.width === 0 ? 0 : frame.board;
  const square = boardSize / 8;
  const tallMargin = Math.round(square * pieces.overhang);

  const fen = game ? (game.replay.fens[shownPly] ?? START_FEN) : START_FEN;
  const lastPly = game && shownPly > 0 ? game.replay.plies[shownPly - 1] : undefined;
  const turn: Side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const check = lastPly?.check ? kingSquare(fen, turn) : null;
  const material = materialOf(fen);
  const live = game?.status === 'live';
  const myTurn = Boolean(game && role && live && turnOfGame(game) === role.side);
  const canInteract = Boolean(game && role && live && atLive && !reviewing && controller.reclaimable.every((item) => item.gid !== game.gid));
  const movable = canInteract && myTurn && role ? role.side : null;
  const premovable = canInteract && !myTurn && settings.premoves && role ? role.side : null;

  const arrows: BoardArrow[] = [];
  if (hint && game && hint.key === gameKey(game) && atLive && myTurn) arrows.push({ from: hint.uci.slice(0, 2) as Square, to: hint.uci.slice(2, 4) as Square, color: HINT_ARROW });
  let badge: BoardBadge | null = null;
  if (reviewData && game && shownPly > 0) {
    const reviewed = reviewData.moves[shownPly - 1];
    const ply = game.replay.plies[shownPly - 1];
    if (reviewed && ply) {
      badge = { square: ply.to, node: <ClassIcon cls={reviewed.cls} size={Math.round(square * 0.46)} /> };
      if (reviewed.bestUci && !['best', 'brilliant', 'great'].includes(reviewed.cls) && reviewed.bestUci !== ply.uci) {
        arrows.push({ from: reviewed.bestUci.slice(0, 2) as Square, to: reviewed.bestUci.slice(2, 4) as Square, color: BEST_ARROW });
      }
    }
  }
  const evalScore = reviewing && game ? (review.evals[shownPly] ?? null) : null;

  const bottomSide = orientation;
  const topSide = other(orientation);
  const watchers = game ? controller.lookers(game.gid).filter((id) => id !== me.id && id !== game.w?.sid && id !== game.b?.sid).length : 0;
  const ended = game ? controller.endedElapsed(game) : null;

  const loading = !controller.settled && games.length === 0;
  const barFor = (side: Side): React.ReactElement => {
    if (loading) {
      return (
        <PlayerBar
          name=""
          color="#9aa1aa"
          avatar=""
          person={null}
          bot={false}
          side={side}
          captured={[]}
          advantage={0}
          clock={null}
          active={false}
          status=""
          statusTone="normal"
          thinking={false}
          compact={compact}
          score={null}
          loading
        />
      );
    }
    if (!game) {
      const isMine = side === bottomSide;
      const computer = mode === 'computer';
      return (
        <PlayerBar
          name={isMine ? me.name : computer ? translate('Computer') : translate('Opponent')}
          color={isMine ? me.color : '#9aa1aa'}
          avatar={isMine ? me.avatar : ''}
          person={isMine ? me : null}
          bot={!isMine && computer}
          placeholder={!isMine && !computer}
          side={side}
          captured={[]}
          advantage={0}
          clock={null}
          active={false}
          status={isMine ? '' : computer ? translate('Pick a level, then press Play') : translate('Pick a time control and challenge someone')}
          statusTone="normal"
          thinking={false}
          compact={compact}
          score={null}
          loading={false}
        />
      );
    }
    const record = game[side];
    const sid = record ? record.sid : game.creator.vs;
    const person = record?.bot ? null : (controller.peopleById.get(sid) ?? null);
    const name = playerName(game, side);
    const frozen = atLive && ended && ended.side === side ? ended.elapsed : 0;
    const timedOut = game.result && (game.result.reason === 'timeout' || game.result.reason === 'timeout-draw') && game.result.side === side;
    const clock: ClockInfo | null = game.tc
      ? {
          banked: bankedMs(game.tc, game.spent, side, atLive ? game.moves.length : shownPly) - frozen,
          runningSince: atLive && clockRuns(game) && turnOfGame(game) === side ? controller.turnStart(game) : null,
          low: lowThreshold(game),
          flagged: Boolean(timedOut) && atLive,
        }
      : null;
    const statusText = !record
      ? translate('Waiting to join')
      : record.bot
        ? controller.engineError && live
          ? translate('Could not start the computer')
          : ''
        : live && !person
          ? translate('Left the call')
          : live && person && person.activity !== 'chess'
            ? translate('Away from the board')
            : '';
    return (
      <PlayerBar
        name={record?.bot ? translate('{0} · Level {1}', name, record.bot) : name}
        color={record?.color ?? '#9aa1aa'}
        avatar={record?.avatar ?? ''}
        person={person}
        bot={Boolean(record?.bot)}
        side={side}
        captured={material.captured[side]}
        advantage={material.advantage[side]}
        clock={clock}
        active={live && turnOfGame(game) === side}
        status={statusText}
        statusTone={statusText === 'Left the call' || statusText.startsWith('Could not') ? 'warn' : 'normal'}
        thinking={Boolean(record?.bot && controller.thinking.has(game.gid))}
        engine={record?.bot ? ENGINE_TASK : null}
        compact={compact}
        score={null}
        loading={false}
        onLow={role && role.side === side ? handleLow : undefined}
      />
    );
  };

  const dismissModal = (): void => {
    if (game) setDismissed(new Set([...dismissed, game.gid]));
  };

  const newGame = (): void => {
    dismissModal();
    setFocus(null);
    setPinned(null);
    setReviewing(false);
    setTab('play');
  };

  const panelProps = (shown: Game): React.ComponentProps<typeof GamePanel> => ({
    game: shown,
    controller,
    meId: me.id,
    viewPly: shownPly,
    compact,
    hint: hint?.uci ?? null,
    hintLoading,
    classes: null,
    fen,
    onSelectPly: selectPly,
    onReview: () => {
      setReviewing(true);
      setViewPly(0);
    },
    onNewGame: newGame,
    onOpenGame: openGame,
    onHint: requestHint,
    onToast: showToast,
  });

  const boardBlock = (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: evalGap, marginTop: tallMargin, flex: 'none' }}>
      {evalWidth > 0 ? <EvalBar score={evalScore} orientation={orientation} height={boardSize} width={evalWidth} /> : null}
      <div style={{ position: 'relative' }}>
        {loading && boardSize > 0 ? (
          <div role="status" aria-label={translate('Loading the board')} className="pg-skeleton" style={{ width: boardSize, height: boardSize, borderRadius: 6, backgroundColor: palette.border }} />
        ) : boardSize > 0 ? (
          <Board
            fen={fen}
            orientation={orientation}
            size={boardSize}
            theme={theme}
            pieces={pieces}
            coords={settings.coords}
            showLegal={settings.legal}
            lastMove={lastPly ? { from: lastPly.from, to: lastPly.to } : null}
            check={check}
            movable={movable}
            premovable={premovable}
            premoves={atLive ? premoves : []}
            autoQueen={settings.autoQueen}
            arrows={arrows}
            badge={badge}
            dimmed={!assetsReady}
            onMove={(uci) => {
              if (game) {
                setHint(null);
                controller.move(game, uci);
              }
            }}
            onPremove={(uci) => {
              if (!game) return;
              controller.setPremoves(game.gid, [...premoves, uci].slice(0, 12));
              controller.sound('premove');
            }}
            onClearPremoves={() => {
              if (game) controller.setPremoves(game.gid, []);
            }}
            onIllegal={() => {
              controller.sound('illegal');
            }}
          />
        ) : null}
        {!assetsReady && boardSize > 0 ? (
          <>
            <div className="pg-skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 6, backgroundColor: 'rgba(255, 255, 255, 0.18)', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
              <LoadBar task={ART_TASK} label={translate('Loading the board')} width={Math.min(160, boardSize / 2)} color="#ffffff" track="rgba(255, 255, 255, 0.35)" />
            </div>
          </>
        ) : null}
        {modalOpen && game ? (
          <GameOverModal
            game={game}
            meId={me.id}
            onClose={dismissModal}
            onReview={() => {
              dismissModal();
              setReviewing(true);
              setTab('game');
              setViewPly(0);
            }}
            onRematch={() => {
              dismissModal();
              const accepting = game.rematch !== null;
              const gid = controller.offerRematch(game);
              if (gid) openGame(gid);
              else if (!accepting) showToast(translate('Rematch offered'));
            }}
            onNewGame={newGame}
          />
        ) : null}
        {!atLive && game ? (
          <button
            type="button"
            className="pg-chess-press"
            onClick={() => {
              setViewPly(null);
            }}
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 10,
              transform: 'translateX(-50%)',
              zIndex: 55,
              height: 32,
              padding: '0 14px',
              border: 'none',
              borderRadius: 999,
              cursor: 'pointer',
              backgroundColor: 'rgba(20, 20, 20, 0.78)',
              color: '#ffffff',
              fontFamily: fontName.sans,
              fontSize: 14,
              display: reviewing ? 'none' : 'block',
            }}
          >
            {live ? translate('Back to the game') : translate('Jump to the end')}
          </button>
        ) : null}
      </div>
    </div>
  );

  const resultMark = game && game.status === 'over' ? pgnResult(game).replace('1/2-1/2', '½-½').replace('*', '') || null : null;
  const classes = reviewData ? reviewData.moves.map((move) => move.cls) : null;
  const pgnTools = game ? <PgnTools game={game} fen={fen} onToast={showToast} /> : null;

  const compactControls = game ? (
    <>
      <div style={{ borderRadius: 12, backgroundColor: palette.inputBg, padding: '2px 4px' }}>
        <MoveList plies={game.replay.plies} current={shownPly} horizontal classes={classes} result={resultMark} onSelect={selectPly} />
      </div>
      <NavButtons viewPly={shownPly} total={total} onSelect={selectPly} extra={pgnTools} />
      {reviewing ? null : (
        <>
          <GameBanners {...panelProps(game)} />
          <GameActions key={`${game.gid}:${game.status}`} {...panelProps(game)} />
        </>
      )}
    </>
  ) : null;

  const reviewPanel = game ? (
    <ReviewPanel
      game={game}
      state={review}
      current={shownPly}
      compact={compact}
      onSelect={selectPly}
      onClose={() => {
        setReviewing(false);
        setViewPly(null);
      }}
    />
  ) : null;

  const gameTab = game ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, flex: compact ? undefined : 1 }}>
      <GameHeader game={game} watchers={watchers} />
      {reviewing && game.status === 'over' ? (
        <>
          {reviewPanel}
          {compact ? null : (
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: 140, flex: 1, borderRadius: 14, backgroundColor: palette.inputBg, padding: 6 }}>
              <MoveList plies={game.replay.plies} current={shownPly} horizontal={false} classes={classes} result={pgnResult(game).replace('1/2-1/2', '½-½')} onSelect={selectPly} />
            </div>
          )}
          {compact ? null : <NavButtons viewPly={shownPly} total={total} onSelect={selectPly} extra={pgnTools} />}
        </>
      ) : compact ? (
        <ResultCard {...panelProps(game)} role={role} />
      ) : (
        <GamePanel {...panelProps(game)} />
      )}
    </div>
  ) : null;

  const liveCount = games.filter((item) => item.status === 'live' && controller.attended(item)).length;
  const tabs = (
    <Segmented<Tab>
      label={translate('Chess panel')}
      value={tab === 'game' && !game ? 'play' : tab}
      options={[
        { value: 'play', label: translate('Play') },
        ...(game ? [{ value: 'game' as const, label: translate('Game') }] : []),
        { value: 'games', label: liveCount > 1 ? translate('Games {0}', liveCount) : translate('Games') },
      ]}
      onChange={(next) => {
        setTab(next);
        if (next === 'games' || next === 'play') setReviewing(false);
      }}
    />
  );

  const tools = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2, flex: 'none' }}>
      <IconButton
        icon={IconArrowTopBottom}
        label={translate('Flip the board')}
        onPress={() => {
          setFlipped((current) => !current);
        }}
      />
      <div data-chess-settings-toggle style={{ display: 'flex' }}>
        <IconButton
          icon={IconSettingsGear1}
          label={translate('Board settings')}
          active={settingsOpen}
          onPress={() => {
            setSettingsOpen((current) => !current);
          }}
        />
      </div>
    </div>
  );

  const loadingPanel = (
    <div role="status" aria-label={translate('Loading games')} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="pg-skeleton" style={{ height: index === 0 ? 40 : 56, borderRadius: 14, backgroundColor: palette.border }} />
      ))}
    </div>
  );
  const otherPanels =
    tab === 'games' ? (
      <GamesPanel controller={controller} focusGid={game?.gid ?? null} onOpenGame={openGame} />
    ) : (
      <PlayPanel controller={controller} me={me} people={people} compact={compact} mode={mode} onModeChange={setMode} onOpenGame={openGame} />
    );
  const panelContent = loading ? loadingPanel : tab === 'game' && gameTab ? gameTab : otherPanels;
  const challenges = playingLive ? null : <Challenges controller={controller} onOpenGame={openGame} />;

  const shownToast = toast ?? controller.notice;
  const toastView = shownToast ? (
    <div
      role="status"
      className="pg-chess-rise"
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 16,
        transform: 'translateX(-50%)',
        zIndex: 90,
        padding: '9px 16px',
        borderRadius: 999,
        backgroundColor: palette.link,
        color: palette.bg,
        fontFamily: fontName.sans,
        fontSize: 14,
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
      }}
    >
      {shownToast}
    </div>
  ) : null;

  const columnWidth = boardSize + evalWidth + evalGap;
  const barRow = (side: Side): React.ReactElement => <div style={{ paddingLeft: evalWidth + evalGap }}>{barFor(side)}</div>;
  const showIncoming = controller.incoming.length > 0 && !playingLive;

  let content: React.ReactElement;
  if (layout === 'wide') {
    content = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 16, padding: 16 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', paddingTop: TOP_CLEARANCE - 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: columnWidth }}>
            {barRow(topSide)}
            {boardBlock}
            {barRow(bottomSide)}
          </div>
        </div>
        <div style={{ width: frame.panel, flex: 'none', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: ACTIVITY_CLOSE_SPACE - 16 }}>
            <div style={{ flex: 1, minWidth: 0 }}>{tabs}</div>
            {tools}
          </div>
          <div className="pg-chess-scroll" style={{ flex: 1, minHeight: 0, overflowY: tab === 'game' && !reviewing ? 'hidden' : 'auto', display: 'flex', flexDirection: 'column', paddingRight: 2 }}>
            {challenges}
            {panelContent}
          </div>
        </div>
      </div>
    );
  } else if (layout === 'side') {
    const tabsInHeader = frame.panel - TOOLS_WIDTH >= 180;
    const sideGame = compact && tab === 'game' && game && !loading;
    content = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: pad, padding: pad, paddingRight: frame.clearTop ? pad : ACTIVITY_CLOSE_SPACE }}>
        <div style={{ width: frame.panel, flex: 'none', display: 'flex', flexDirection: 'column', gap: compact ? 6 : 12, minHeight: 0 }}>
          <div style={{ height: HEADER_HEIGHT - pad, flex: 'none', display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>{tabsInHeader ? tabs : null}</div>
            {tools}
          </div>
          {tabsInHeader ? null : tabs}
          {barFor(topSide)}
          <div
            ref={scrollRef}
            className="pg-chess-scroll"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: compact ? 6 : 12,
              paddingRight: 2,
            }}
          >
            {challenges}
            {sideGame ? (
              <>
                {compactControls}
                {reviewing && game.status === 'over' ? reviewPanel : <ResultCard {...panelProps(game)} role={role} />}
              </>
            ) : (
              panelContent
            )}
          </div>
          {barFor(bottomSide)}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: frame.clearTop ? ACTIVITY_CLOSE_SPACE - pad : 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>{boardBlock}</div>
        </div>
      </div>
    );
  } else {
    content = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ height: HEADER_HEIGHT, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', padding: `0 ${ACTIVITY_CLOSE_SPACE}px 0 8px` }}>{tools}</div>
        <div
          ref={scrollRef}
          className="pg-chess-scroll"
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: `6px 8px ${showIncoming ? 160 : 24}px` }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: columnWidth, margin: '0 auto' }}>
            {barRow(topSide)}
            {boardBlock}
            {barRow(bottomSide)}
            {compactControls}
            <div style={{ marginTop: 10 }}>{tabs}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6 }}>{panelContent}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      role="application"
      aria-label={translate('Chess')}
      data-player={me.id}
      data-layout={layout}
      data-state={import.meta.env.DEV ? JSON.stringify(props.state) : undefined}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: palette.bg, color: palette.link, fontFamily: fontName.sans }}
    >
      {box.width > 0 ? content : null}
      {settingsOpen ? (
        <SettingsSheet
          compact={compact || hostCompact}
          left={layout === 'side' ? Math.max(pad, pad + frame.panel - 340) : null}
          onClose={() => {
            setSettingsOpen(false);
          }}
        />
      ) : null}
      {compact && showIncoming ? (
        <div style={{ position: 'absolute', left: pad, bottom: pad, zIndex: 85, width: layout === 'side' ? frame.panel : `calc(100% - ${pad * 2}px)` }}>
          <IncomingCard controller={controller} onOpenGame={openGame} />
        </div>
      ) : null}
      {toastView}
    </div>
  );
}
