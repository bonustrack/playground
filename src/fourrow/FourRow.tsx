import { translate, useLanguage } from '../language';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ActivityProps, JsonValue } from '../activities/types';
import { ACTIVITY_CLOSE_SPACE } from '../ui';
import { Board, DARK_WOOD, fitBoard, boardHeight, WOOD } from './Board';
import { releaseBot } from './bot';
import {
  GameActions,
  GameBanners,
  GameHeader,
  MoveStrip,
  PlayerBar,
  ReplayControls,
  ResultModal,
  TurnCard,
  rematchLabel,
  type TimerInfo,
} from './GamePanel';
import { Lobby, LobbySkeleton } from './Lobby';
import { RoundButton, Skeleton, useLook, useSize } from './parts';
import { playerName, scoreAfter, turnOfGame, type Game } from './protocol';
import { COLS, other, ROWS, rowOf, sideName, type Side } from './rules';
import { isMuted, setMuted } from './sounds';
import { ACTIVITY, expectsGame, roleIn, useFourRow } from './useFourRow';
import './fourrow.css';

type Layout = 'stack' | 'wide' | 'side';

interface Frame {
  layout: Layout;
  board: number;
  compact: boolean;
  panel: number;
  pad: number;
}

const HEADER = 56;
const WIDE_TOP = 64;
const MODAL_BOARD = 460;

declare global {
  interface Window {
    __fourrow?: { controller: unknown; props: ActivityProps };
    __activity?: { props: ActivityProps; received: { body: JsonValue; from: string }[] };
  }
}

function frameFor(width: number, height: number, touchPortrait: boolean): Frame {
  const stackBoard = fitBoard(width - 16, height - HEADER - 2 * (32 + 10) - 74);
  if (width < 640 || touchPortrait) return { layout: 'stack', board: Math.max(200, stackBoard), compact: true, panel: 0, pad: 8 };
  const short = height < 540;
  const pad = short ? 8 : 16;
  const sidePanel = Math.round(Math.min(380, Math.max(270, width * 0.36)));
  const side = fitBoard(width - sidePanel - 2 * pad - ACTIVITY_CLOSE_SPACE, height - 2 * pad);
  const widePanel = Math.round(Math.min(380, Math.max(300, width * 0.3)));
  const wide = fitBoard(width - widePanel - 3 * 16, height - WIDE_TOP - 16 - 2 * (48 + 14));
  if (height >= width && stackBoard >= 1.15 * Math.max(wide, side))
    return { layout: 'stack', board: stackBoard, compact: true, panel: 0, pad: 8 };
  if (!short && wide >= side * 0.85) return { layout: 'wide', board: wide, compact: false, panel: widePanel, pad: 16 };
  return { layout: 'side', board: side, compact: true, panel: width - side - 2 * pad - ACTIVITY_CLOSE_SPACE, pad };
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
    <div style={{ width: frame.board, height: boardHeight(frame.board), display: 'flex', alignItems: 'flex-end', flex: 'none' }}>
      <div className="pg-skeleton" style={{ width: '100%', height: boardHeight(frame.board) - frame.board * 0.135, borderRadius: frame.board * 0.04, backgroundColor: look.panel }} />
    </div>
  );
  const panel = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Skeleton width="60%" height={18} />
      <Skeleton width="100%" height={56} radius={16} />
      <Skeleton width="100%" height={44} radius={999} />
      <Skeleton width="100%" height={40} radius={12} />
    </div>
  );
  if (frame.layout === 'side') {
    return (
      <div role="status" aria-label={translate('Loading the game')} style={{ position: 'absolute', inset: 0, display: 'flex', gap: frame.pad, padding: frame.pad, paddingRight: ACTIVITY_CLOSE_SPACE }}>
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
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', paddingTop: WIDE_TOP - 16 }}>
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
    <div role="status" aria-label={translate('Loading the game')} style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', padding: `${HEADER}px 0 0` }}>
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
              resolve();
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

const ASSETS = [WOOD, DARK_WOOD];

export default function FourRow(props: ActivityProps): React.ReactElement {
  useLanguage();
  const { me } = props;
  const look = useLook();
  const [rootRef, box] = useSize();
  const [focus, setFocus] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [lobby, setLobby] = useState(false);
  const [view, setView] = useState<{ gid: string; ply: number } | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [liveSeen, setLiveSeen] = useState<ReadonlySet<string>>(new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const assetsReady = useAssetsReady(ASSETS);
  const [expectGame] = useState(() => expectsGame(props.roomId));

  const openGame = useCallback((gid: string): void => {
    setFocus(gid);
    setLobby(false);
    setView(null);
  }, []);

  const controller = useFourRow(props, openGame);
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

  const total = game ? game.replay.plies.length : 0;
  const over = game?.status === 'over';
  const viewPly = over && view && game && view.gid === game.gid ? Math.min(view.ply, total) : total;
  const atEnd = viewPly === total;
  const shownPlies = game ? game.replay.plies.slice(0, viewPly) : [];
  const heights = Array.from({ length: COLS }, (_, col) => shownPlies.reduce((height, ply) => (ply.col === col ? ply.row + 1 : height), 0));
  const lines = atEnd && game?.replay.end?.winner && game.result?.reason === 'four' ? game.replay.end.lines : [];
  const live = game?.status === 'live';
  const winRows = lines.flat().map(rowOf);
  const modalPlace = winRows.length === 0 ? 'center' : winRows.reduce((sum, row) => sum + row, 0) / winRows.length < (ROWS - 1) / 2 ? 'top' : 'bottom';
  const turn = game ? turnOfGame(game) : null;
  const myTurn = Boolean(game && role && live && turn === role.side && controller.reclaimable.every((item) => item.gid !== game.gid));
  const hand = myTurn && role ? role.side : null;
  const modalOpen = Boolean(
    game && over && liveSeen.has(game.gid) && !dismissed.has(game.gid) && (role || game.result?.reason !== 'abort'),
  );
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

  const selectPly = (ply: number): void => {
    if (!game || game.status !== 'over') return;
    setView({ gid: game.gid, ply: Math.max(0, Math.min(game.replay.plies.length, ply)) });
  };

  const drop = (col: number): void => {
    if (game) controller.move(game, col);
  };

  const soundState = useRef<{ gid: string | null; status: string | null; rematch: string }>({ gid: null, status: null, rematch: '' });
  const soundTimers = useRef<number[]>([]);
  const mySide = role?.side ?? null;
  useEffect(() => {
    const previous = soundState.current;
    const gid = game?.gid ?? null;
    const status = game?.status ?? null;
    const rematch = game?.rematch && mySide && game.rematch.by !== mySide ? game.rematch.n : '';
    soundState.current = { gid, status, rematch };
    if (!game) return;
    if (rematch && rematch !== previous.rematch) controller.sound('notify');
    if (previous.gid !== gid) {
      if (mySide && status === 'live' && game.moves.length === 0) controller.sound('start');
      return;
    }
    if (previous.status === 'pending' && status === 'live' && mySide) controller.sound('start');
    const result = game.result;
    if (previous.status !== 'live' || status !== 'over' || !result || result.reason === 'abort') return;
    const sound = result.winner === null ? 'draw' : mySide && result.winner !== mySide ? 'lose' : 'win';
    soundTimers.current.push(
      window.setTimeout(() => {
        controller.sound(sound);
      }, 560),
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

  const handleKey = useEffectEvent((event: KeyboardEvent): boolean => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return false;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return false;
    if (target instanceof HTMLElement && target.closest('[role=dialog]')) return false;
    if (!game) return false;
    if (game.status === 'over') {
      if (event.key === 'ArrowLeft') selectPly(viewPly - 1);
      else if (event.key === 'ArrowRight') selectPly(viewPly + 1);
      else if (event.key === 'Home') selectPly(0);
      else if (event.key === 'End') selectPly(total);
      else return false;
      return true;
    }
    if (!myTurn) return false;
    const digit = /^[1-7]$/.test(event.key) ? Number(event.key) - 1 : -1;
    if (digit >= 0) {
      if (!event.repeat) {
        setCursor(digit);
        drop(digit);
      }
      return true;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      setCursor((current) => (current === null ? 3 : Math.max(0, Math.min(COLS - 1, current + step))));
      return true;
    }
    if ((event.key === 'Enter' || event.key === ' ') && !(target instanceof HTMLButtonElement)) {
      if (!event.repeat) drop(cursor ?? 3);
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
    window.__fourrow = { controller, props };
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
  const loading = !controller.settled && games.length === 0;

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
    const gid = controller.offerRematch(game);
    if (gid) openGame(gid);
  };

  const toggleMute = (): void => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const topSide: Side = role ? other(role.side) : 'b';
  const bottomSide: Side = role ? role.side : 'a';
  const watchers = game ? controller.lookers(game.gid).filter((id) => id !== me.id && id !== game.a?.sid && id !== game.b?.sid).length : 0;

  const bar = (side: Side): React.ReactElement | null => {
    if (!game) return null;
    const record = game[side];
    const person = record && record.bot === 0 ? (controller.peopleById.get(record.sid) ?? null) : null;
    const isMe = record?.sid === me.id && record.bot === 0;
    const start = live && turn === side && game.tm > 0 ? controller.turnStart(game) : null;
    const timer: TimerInfo | null = start !== null && game.tm > 0 ? { since: start, limit: game.tm * 1000 } : null;
    const status = !record
      ? translate('Free seat')
      : record.bot
        ? controller.botError && live
          ? translate('Could not move')
          : sideName(side)
        : live && !person
          ? translate('Left the call')
          : live && person && person.activity !== ACTIVITY
            ? translate('Away from the board')
            : isMe
              ? translate('{0} · You', sideName(side))
              : sideName(side);
    const [a, b] = scoreAfter(game);
    return (
      <PlayerBar
        side={side}
        name={record ? playerName(game, side) : translate('Waiting for a player')}
        color={record?.color ?? '#9aa1aa'}
        avatar={record?.avatar ?? ''}
        person={person}
        bot={Boolean(record?.bot)}
        placeholder={!record}
        active={Boolean(live && turn === side)}
        status={status}
        warn={status === 'Left the call' || status === 'Could not move'}
        thinking={Boolean(record?.bot && controller.thinking.has(game.gid))}
        wins={game.a && game.b ? (side === 'a' ? a : b) : null}
        timer={timer}
        mine={isMe}
        compact={compact}
        loading={false}
        onTick={() => {
          controller.sound('tick');
        }}
      />
    );
  };

  const boardBlock =
    game && boardWidth > 0 ? (
      <div style={{ position: 'relative', width: boardWidth, height: boardHeight(boardWidth), flex: 'none' }}>
        {assetsReady ? (
          <Board
            width={boardWidth}
            gid={game.gid}
            plies={shownPlies}
            heights={heights}
            lines={lines}
            hand={atEnd ? hand : null}
            cursor={cursor}
            touch={touch}
            label={translate('Four in a Row board, {0} {1}', shownPlies.length, shownPlies.length === 1 ? 'disc' : 'discs')}
            onCursor={setCursor}
            onDrop={drop}
            onLand={(row) => {
              controller.sound('drop', row);
            }}
          />
        ) : (
          <div
            role="status"
            aria-label={translate('Loading the board')}
            className="pg-skeleton"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: boardHeight(boardWidth) - boardWidth * 0.135,
              borderRadius: boardWidth * 0.04,
              backgroundColor: look.panel,
            }}
          />
        )}
        {modalOpen && game && boardWidth >= MODAL_BOARD ? <ResultModal game={game} meId={me.id} place={modalPlace} onClose={dismissModal} onRematch={rematch} onLobby={toLobby} /> : null}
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
          <Button size="md" variant="outline" color="secondary" pill block label={role ? translate('New game') : translate('Lobby')} onPress={toLobby} />
        </div>
      </div>
    ) : null;

  const spectatorNote =
    game && !role ? (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ flex: '1 1 160px', fontFamily: fontName.sans, fontSize: 14, color: look.sub, lineHeight: '20px' }}>
          {translate('You are watching {0} (Ivory) and {1} (Teal).', playerName(game, 'a'), playerName(game, 'b'))}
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
      <TurnCard game={game} meId={me.id} controller={controller} touch={touch} />
      {over ? (
        resultButtons
      ) : (
        <GameActions key={`${game.gid}:${game.status}`} game={game} controller={controller} meId={me.id} compact={compact} />
      )}
      <MoveStrip plies={game.replay.plies} current={viewPly} onSelect={selectPly} />
      {over && total > 0 ? <ReplayControls current={viewPly} total={total} onSelect={selectPly} /> : null}
      {spectatorNote}
    </>
  ) : null;

  const sound = <RoundButton label={muted ? translate('Turn sounds on') : translate('Mute sounds')} icon={muted ? IconVolumeOff : IconVolumeFull} onPress={toggleMute} />;
  const soundInPanel = game !== null && layout === 'side';
  const tools = <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, zIndex: 40, display: 'flex', gap: 8 }}>{sound}</div>;

  let content: React.ReactElement;
  if (box.width === 0) {
    content = <></>;
  } else if (loading) {
    content = expectGame ? <GameSkeleton frame={frame} /> : <LobbySkeleton narrow={box.width < 600} />;
  } else if (!game) {
    content = <Lobby controller={controller} me={me} width={box.width} onOpenGame={openGame} />;
  } else if (layout === 'wide') {
    content = (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 16, padding: 16 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: WIDE_TOP - 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: boardWidth }}>
            {bar(topSide)}
            {boardBlock}
            {bar(bottomSide)}
          </div>
        </div>
        <div
          className="fr-scroll"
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
          <div style={{ height: HEADER - pad, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>{sound}</div>
          {bar(topSide)}
          <div
            className="fr-scroll"
            style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '6px 2px 6px 0' }}
          >
            <GameHeader game={game} watchers={watchers} />
            {details}
          </div>
          {bar(bottomSide)}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{boardBlock}</div>
      </div>
    );
  } else {
    content = (
      <div className="fr-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 10, width: boardWidth, margin: '0 auto', padding: `${HEADER}px 0 24px` }}
        >
          {bar(topSide)}
          {boardBlock}
          {bar(bottomSide)}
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
      aria-label={translate('Four in a Row')}
      data-player={me.id}
      data-layout={game ? layout : 'lobby'}
      data-state={import.meta.env.DEV ? JSON.stringify(props.state) : undefined}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans }}
    >
      {content}
      {loading || soundInPanel ? null : tools}
      {notice ? (
        <div
          role="status"
          className="fr-rise"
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
