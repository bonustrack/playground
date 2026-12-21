import { translate, useLanguage } from '../language';
import { IconArrowUndoUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUndoUp';
import { IconChevronDoubleLeft } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDoubleLeft';
import { IconChevronDoubleRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDoubleRight';
import { IconChevronLeft } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronLeft';
import { IconChevronRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronRight';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconFileDownload } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFileDownload';
import { IconFlag1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlag1';
import { IconHandshake } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHandshake';
import { IconLightBulb } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLightBulb';
import { IconSquareBehindSquare1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSquareBehindSquare1';
import { IconTelescope } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTelescope';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { ICON_SIZE } from '../ui';
import type { MoveClass } from './analysis';
import { MoveList } from './MoveList';
import { PersonAvatar } from './PlayerBar';
import { movesMadeBy, pgnResult, playerName, resultReason, resultText, resultTitle, tcCategory, tcLabel, turnOfGame, type Game } from './protocol';
import { buildPgn, other } from './rules';
import { IconButton, Pill, copyText, downloadText, useTicker, type IconComponent } from './ui';
import { FIRST_MOVE_MS, FIRST_MOVE_WARN_MS, GONE_GRACE_MS, roleIn, type ChessController, type Role } from './useChess';

function gamePgn(game: Game): string {
  const clocks = game.moves.map((_, index) => {
    if (!game.tc) return null;
    const side = index % 2 === 0 ? 'w' : 'b';
    let ms = game.tc[0] * 1000;
    let made = 0;
    for (let ply = side === 'w' ? 0 : 1; ply <= index; ply += 2) {
      if (made > 0) ms += game.tc[1] * 1000 - (game.spent[ply] ?? 0);
      made += 1;
    }
    return ms;
  });
  return buildPgn({
    white: playerName(game, 'w'),
    black: playerName(game, 'b'),
    result: pgnResult(game),
    termination: resultText(game) || 'Unterminated',
    timeControl: game.tc ? `${game.tc[0]}+${game.tc[1]}` : '-',
    date: new Date(game.at || Date.now()),
    moves: game.moves,
    clocks,
  });
}

function fileName(game: Game): string {
  const clean = (text: string): string => text.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'player';
  return `${clean(playerName(game, 'w'))}-vs-${clean(playerName(game, 'b'))}.pgn`;
}

function Banner({ text, children, tone = 'neutral' }: { text: string; children?: React.ReactNode; tone?: 'neutral' | 'good' | 'warn' }): React.ReactElement {
  const palette = useKitPalette();
  const background = tone === 'good' ? withAlpha('#1f9d57', 0.1) : tone === 'warn' ? withAlpha('#e07a0c', 0.12) : palette.inputBg;
  return (
    <div
      role="status"
      className="pg-chess-rise"
      style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '10px 12px', borderRadius: 14, backgroundColor: background }}
    >
      <span style={{ flex: '1 1 140px', fontFamily: fontName.sans, fontSize: 15, color: palette.link, lineHeight: '20px' }}>{text}</span>
      {children ? <div style={{ display: 'flex', gap: 6, flex: 'none' }}>{children}</div> : null}
    </div>
  );
}

function Countdown({ since, grace, children }: { since: number; grace: number; children: (left: number) => React.ReactNode }): React.ReactElement {
  const now = useTicker(true, 500);
  return <>{children(Math.max(0, grace - (now - since)))}</>;
}

export interface GamePanelProps {
  game: Game;
  controller: ChessController;
  meId: string;
  viewPly: number;
  compact: boolean;
  hint: string | null;
  hintLoading: boolean;
  classes: readonly (MoveClass | null)[] | null;
  onSelectPly: (ply: number) => void;
  onReview: () => void;
  onNewGame: () => void;
  onOpenGame: (gid: string) => void;
  onHint: () => void;
  onToast: (text: string) => void;
}

export function rematchLabel(game: Game, role: Role | null): string {
  if (!role) return '';
  if (role.bot) return translate('Play again');
  if (game.rematch && game.rematch.by !== role.side) return translate('Accept rematch');
  if (game.rematch?.by === role.side) return translate('Rematch offered');
  return translate('Rematch');
}

export function GameActions({ game, controller, meId, compact, onHint, hint, hintLoading, onToast }: GamePanelProps): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  const role = roleIn(game, meId);
  const [confirming, setConfirming] = useState<'resign' | null>(null);
  if (!role || game.status !== 'live') return null;
  const length = game.moves.length;
  const myTurn = turnOfGame(game) === role.side;
  const myMoves = movesMadeBy(role.side, length);
  const record = game[role.side];
  const drawUsed = Boolean(record?.dr && record.dr.om === movesMadeBy(other(role.side), length));
  const drawDeclined = game.drawDeclined?.by === other(role.side);
  const takebackUsed = Boolean(record?.tb && record.tb.at === length);
  const takebackDeclined = game.takebackDeclined?.by === other(role.side);
  const hintsOn = role.bot && (record?.hints ?? false);
  if (confirming === 'resign') {
    return (
      <Banner text={translate('Resign this game?')} tone="warn">
        <Button
          size="sm"
          variant="ghost"
          color="secondary"
          pill
          label={translate('Keep playing')}
          onPress={() => {
            setConfirming(null);
          }}
        />
        <Button
          size="sm"
          variant="solid"
          color="danger"
          pill
          label={translate('Resign')}
          onPress={() => {
            setConfirming(null);
            controller.resign(game);
          }}
        />
      </Banner>
    );
  }
  const actions: { key: string; label: string; a11y: string; icon: IconComponent; disabled: boolean; active?: boolean; onPress: () => void }[] = [];
  if (length < 2)
    actions.push({
      key: 'abort',
      label: translate('Abort'),
      a11y: translate('Abort the game'),
      icon: IconCrossSmall,
      disabled: false,
      onPress: () => {
        controller.abort(game);
      },
    });
  if (!role.bot)
    actions.push({
      key: 'draw',
      label: drawDeclined ? translate('Declined') : drawUsed ? translate('Offered') : translate('Draw'),
      a11y: drawDeclined ? translate('Draw declined') : drawUsed ? translate('Draw offered') : translate('Offer a draw'),
      icon: IconHandshake,
      disabled: drawUsed || length < 2,
      onPress: () => {
        controller.offerDraw(game);
        onToast(translate('Draw offered'));
      },
    });
  if (!role.bot || hintsOn)
    actions.push({
      key: 'takeback',
      label: takebackDeclined ? translate('Declined') : takebackUsed && !role.bot ? translate('Asked') : translate('Undo'),
      a11y: takebackDeclined ? translate('Takeback declined') : takebackUsed && !role.bot ? translate('Takeback requested') : translate('Ask to take back your last move'),
      icon: IconArrowUndoUp,
      disabled: myMoves === 0 || (takebackUsed && !role.bot),
      onPress: () => {
        controller.requestTakeback(game);
      },
    });
  if (hintsOn)
    actions.push({
      key: 'hint',
      label: translate('Hint'),
      a11y: translate('Show a hint'),
      icon: IconLightBulb,
      disabled: !myTurn || hintLoading,
      active: hint !== null,
      onPress: onHint,
    });
  actions.push({
    key: 'resign',
    label: translate('Resign'),
    a11y: translate('Resign'),
    icon: IconFlag1,
    disabled: length < 2 && !role.bot,
    onPress: () => {
      setConfirming('resign');
    },
  });
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))`, gap: 6 }}>
      {actions.map((action) => (
        <button
          key={action.key}
          type="button"
          aria-label={action.a11y}
          disabled={action.disabled}
          className="pg-chess-press pg-chess-chip"
          onClick={action.onPress}
          style={{
            height: compact ? 50 : 58,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: compact ? 2 : 3,
            border: 'none',
            borderRadius: 14,
            cursor: action.disabled ? 'default' : 'pointer',
            opacity: action.disabled ? 0.4 : 1,
            backgroundColor: action.active ? withAlpha('#5cb03e', 0.16) : palette.inputBg,
            color: palette.link,
            fontFamily: fontName.sans,
            fontSize: 13,
          }}
        >
          <Glyph icon={action.icon} size={ICON_SIZE} color={palette.link} />
          {action.label}
        </button>
      ))}
    </div>
  );
}

export function GameBanners({ game, controller, meId, onOpenGame }: GamePanelProps): React.ReactElement | null {
  useLanguage();
  const role = roleIn(game, meId);
  const banners: React.ReactElement[] = [];
  const opponentSide = role ? other(role.side) : null;
  const opponentName = opponentSide ? playerName(game, opponentSide) : '';
  if (controller.reclaimable.some((item) => item.gid === game.gid)) {
    banners.push(
      <Banner key="reclaim" text={translate('You are playing this game in another tab.')} tone="warn">
        <Button
          size="sm"
          variant="primary"
          pill
          label={translate('Play here')}
          onPress={() => {
            controller.reclaim(game);
          }}
        />
      </Banner>,
    );
  }
  if (game.status === 'live' && role?.bot && controller.engineError) {
    banners.push(
      <Banner key="engine" text={translate('The computer could not start on this device.')} tone="warn">
        <Button size="sm" variant="primary" pill label={translate('Try again')} onPress={controller.retryBot} />
      </Banner>,
    );
  }
  if (game.status === 'pending' && role) {
    banners.push(
      <Banner key="pending" text={translate('Waiting for {0} to join', game.creator.vsName || translate('your opponent'))}>
        <Button
          size="sm"
          variant="ghost"
          color="secondary"
          pill
          label={translate('Cancel')}
          onPress={() => {
            controller.abort(game);
          }}
        />
      </Banner>,
    );
  }
  const deadline = role && turnOfGame(game) === role.side ? controller.firstMoveDeadline(game) : null;
  if (deadline !== null) {
    banners.push(
      <Countdown key="first" since={deadline - FIRST_MOVE_MS} grace={FIRST_MOVE_MS}>
        {(left) => (left > 0 && left <= FIRST_MOVE_MS - FIRST_MOVE_WARN_MS ? <Banner text={translate('Make your first move. The game aborts in {0}s', Math.ceil(left / 1000))} tone="warn" /> : null)}
      </Countdown>,
    );
  }
  if (game.status === 'live' && role && game.drawOffer) {
    if (game.drawOffer.by === role.side) banners.push(<Banner key="draw" text={translate('You offered a draw. Waiting for {0}', opponentName)} />);
    else
      banners.push(
        <Banner key="draw" text={translate('{0} offers a draw', opponentName)} tone="good">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            label={translate('Decline')}
            onPress={() => {
              controller.answerDraw(game, false);
            }}
          />
          <Button
            size="sm"
            variant="primary"
            pill
            label={translate('Accept')}
            accessibility={{ label: translate('Accept the draw') }}
            onPress={() => {
              controller.answerDraw(game, true);
            }}
          />
        </Banner>,
      );
  }
  if (role && game.drawDeclined?.by === opponentSide) banners.push(<Banner key="draw-no" text={translate('{0} declined the draw', opponentName)} />);
  if (game.status === 'live' && role && game.takeback) {
    if (game.takeback.by === role.side) banners.push(<Banner key="takeback" text={translate('You asked to take back. Waiting for {0}', opponentName)} />);
    else
      banners.push(
        <Banner key="takeback" text={translate('{0} asks to take back their last move', opponentName)} tone="good">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            label={translate('Decline')}
            onPress={() => {
              controller.answerTakeback(game, false);
            }}
          />
          <Button
            size="sm"
            variant="primary"
            pill
            label={translate('Accept')}
            accessibility={{ label: translate('Accept the takeback') }}
            onPress={() => {
              controller.answerTakeback(game, true);
            }}
          />
        </Banner>,
      );
  }
  if (role && game.takebackDeclined?.by === opponentSide) banners.push(<Banner key="takeback-no" text={translate('{0} declined the takeback', opponentName)} />);
  const away = role && game.status === 'live' ? controller.away(game) : null;
  if (away) {
    const what = away.left ? translate('{0} left the call', opponentName) : translate('{0} closed Chess', opponentName);
    banners.push(
      <Countdown key="gone" since={away.since} grace={GONE_GRACE_MS}>
        {(left) =>
          left > 0 ? (
            <Banner text={translate('{0}. You can claim the win in {1}s if they do not come back', what, Math.ceil(left / 1000))} tone="warn" />
          ) : (
            <Banner text={what} tone="warn">
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                pill
                label={translate('Draw')}
                accessibility={{ label: translate('Call it a draw') }}
                onPress={() => {
                  controller.claim(game, 'gonedraw');
                }}
              />
              <Button
                size="sm"
                variant="primary"
                pill
                label={translate('Claim win')}
                onPress={() => {
                  controller.claim(game, 'gone');
                }}
              />
            </Banner>
          )
        }
      </Countdown>,
    );
  }
  if (game.status === 'over' && role && !role.bot && game.rematch) {
    if (game.rematch.by === role.side) banners.push(<Banner key="rematch" text={translate('Rematch offered. Waiting for {0}', opponentName)} />);
    else
      banners.push(
        <Banner key="rematch" text={translate('{0} wants a rematch', opponentName)} tone="good">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            label={translate('Decline')}
            onPress={() => {
              controller.answerRematch(game, false);
            }}
          />
          <Button
            size="sm"
            variant="primary"
            pill
            label={translate('Accept')}
            accessibility={{ label: translate('Accept the rematch') }}
            onPress={() => {
              const gid = controller.answerRematch(game, true);
              if (gid) onOpenGame(gid);
            }}
          />
        </Banner>,
      );
  }
  if (banners.length === 0) return null;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{banners}</div>;
}

function rematchHandler(game: Game, controller: ChessController, onOpenGame: (gid: string) => void, onToast: (text: string) => void): () => void {
  return () => {
    const accepting = game.rematch !== null;
    const gid = controller.offerRematch(game);
    if (gid) onOpenGame(gid);
    else if (!accepting) onToast(translate('Rematch offered'));
  };
}

export function ResultCard(props: GamePanelProps & { role: Role | null }): React.ReactElement | null {
  useLanguage();
  const { game, controller, role, onReview, onNewGame, onOpenGame, onToast } = props;
  const palette = useKitPalette();
  const rematch = rematchHandler(game, controller, onOpenGame, onToast);
  if (game.status !== 'over') return null;
  const aborted = game.result?.reason === 'abort';
  const label = rematchLabel(game, role);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 16, backgroundColor: palette.inputBg }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 19, color: palette.link }}>{resultTitle(game, role?.side ?? null)}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{resultReason(game, role?.side ?? null)}</span>
      </div>
      {!aborted && game.moves.length > 1 ? (
        <Button
          size="md"
          variant="primary"
          pill
          block
          label={translate('Game review')}
          iconStart={<Glyph icon={IconTelescope} size={ICON_SIZE} color={palette.bg} />}
          onPress={onReview}
        />
      ) : null}
      <div style={{ display: 'flex', gap: 8 }}>
        {role ? (
          <div style={{ flex: 1, display: 'flex' }}>
            <Button
              size="md"
              variant={label === 'Accept rematch' ? 'primary' : 'outline'}
              color={label === 'Accept rematch' ? undefined : 'secondary'}
              pill
              block
              disabled={label === 'Rematch offered'}
              label={label}
              onPress={rematch}
            />
          </div>
        ) : null}
        <div style={{ flex: 1, display: 'flex' }}>
          <Button size="md" variant="outline" color="secondary" pill block label={translate('New game')} onPress={onNewGame} />
        </div>
      </div>
    </div>
  );
}

export function PgnTools({ game, fen, onToast }: { game: Game; fen: string; onToast: (text: string) => void }): React.ReactElement {
  useLanguage();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      <IconButton
        icon={IconSquareBehindSquare1}
        label={translate('Copy PGN')}
        size="sm"
        onPress={() => {
          void copyText(gamePgn(game)).then((ok) => {
            onToast(ok ? translate('PGN copied') : translate('Could not copy'));
          });
        }}
      />
      <IconButton
        icon={IconFileDownload}
        label={translate('Download PGN')}
        size="sm"
        onPress={() => {
          downloadText(fileName(game), gamePgn(game));
        }}
      />
      <button
        type="button"
        className="pg-chess-row"
        aria-label={translate('Copy FEN of this position')}
        onClick={() => {
          void copyText(fen).then((ok) => {
            onToast(ok ? translate('FEN copied') : translate('Could not copy'));
          });
        }}
        style={{ height: 32, padding: '0 10px', border: 'none', borderRadius: 999, backgroundColor: 'transparent', cursor: 'pointer' }}
      >
        <FenLabel />
      </button>
    </div>
  );
}

function FenLabel(): React.ReactElement {
  const palette = useKitPalette();
  return <span style={{ fontFamily: fontName.head, fontSize: 13, color: palette.sub, letterSpacing: 0.4 }}>FEN</span>;
}

export function NavButtons({
  viewPly,
  total,
  onSelect,
  extra,
}: {
  viewPly: number;
  total: number;
  onSelect: (ply: number) => void;
  extra?: React.ReactNode;
}): React.ReactElement {
  useLanguage();
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <IconButton
          icon={IconChevronDoubleLeft}
          label={translate('First move')}
          disabled={viewPly === 0}
          onPress={() => {
            onSelect(0);
          }}
        />
        <IconButton
          icon={IconChevronLeft}
          label={translate('Previous move')}
          disabled={viewPly === 0}
          onPress={() => {
            onSelect(Math.max(0, viewPly - 1));
          }}
        />
        <IconButton
          icon={IconChevronRight}
          label={translate('Next move')}
          disabled={viewPly >= total}
          onPress={() => {
            onSelect(Math.min(total, viewPly + 1));
          }}
        />
        <IconButton
          icon={IconChevronDoubleRight}
          label={translate('Last move')}
          disabled={viewPly >= total}
          onPress={() => {
            onSelect(total);
          }}
        />
      </div>
      {extra}
    </div>
  );
}

export function GameHeader({ game, watchers }: { game: Game; watchers: number }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const category = game.bot ? translate('Computer') : tcCategory(game.tc) === 'Unlimited' ? translate('Casual') : translate(tcCategory(game.tc));
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 28 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 16, color: palette.link, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {game.bot ? translate('{0} · Level {1}', category, game.bot.level) : `${category} · ${tcLabel(game.tc)}`}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {watchers > 0 ? <Pill text={translate('{0} watching', watchers)} /> : null}
        {game.status === 'live' ? <Pill text={translate('Live')} tone="live" /> : game.status === 'pending' ? <Pill text={translate('Starting')} tone="warn" /> : <Pill text={translate('Finished')} />}
      </div>
    </div>
  );
}

export function GameOverModal({
  game,
  meId,
  onClose,
  onReview,
  onRematch,
  onNewGame,
}: {
  game: Game;
  meId: string;
  onClose: () => void;
  onReview: () => void;
  onRematch: () => void;
  onNewGame: () => void;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const role = roleIn(game, meId);
  const result = game.result;
  const aborted = result?.reason === 'abort';
  const won = role && result?.winner === role.side;
  const label = rematchLabel(game, role);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = rootRef.current;
    const area = root?.closest('[role=application]');
    const here = !previous || previous === document.body || Boolean(area?.contains(previous));
    const first = root?.querySelector('[data-autofocus]')?.querySelector<HTMLElement>('button, [role=button]');
    if (here) first?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      const inside = root?.contains(document.activeElement) ?? false;
      if (event.key === 'Escape' && (inside || document.activeElement === document.body || Boolean(area?.contains(document.activeElement)))) {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !root || !inside) return;
      const focusable = [...root.querySelectorAll<HTMLElement>('button:not([disabled]), [role=button]:not([aria-disabled=true])')];
      const head = focusable[0];
      const tail = focusable[focusable.length - 1];
      if (!head || !tail) return;
      if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const lost = document.activeElement === document.body || Boolean(root?.contains(document.activeElement));
      const target = previous?.isConnected ? previous : area?.querySelector<HTMLElement>('[aria-roledescription="chess board"]');
      if (here && lost) target?.focus({ preventScroll: true });
    };
  }, []);
  const score = (side: 'w' | 'b'): string => (!result || aborted ? '' : result.winner === null ? '½' : result.winner === side ? '1' : '0');
  const showReview = !aborted && game.moves.length > 1;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={resultTitle(game, role?.side ?? null)}
      className="pg-chess-modal"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        zIndex: 80,
        width: 300,
        maxWidth: 'calc(100% - 32px)',
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
      }}
    >
      <div
        style={{
          position: 'relative',
          padding: '20px 18px 16px',
          textAlign: 'center',
          background: won ? 'linear-gradient(180deg, rgba(127, 166, 80, 0.22), rgba(127, 166, 80, 0))' : 'linear-gradient(180deg, rgba(127, 127, 127, 0.16), rgba(127, 127, 127, 0))',
        }}
      >
        <div style={{ position: 'absolute', top: 8, right: 8 }}>
          <IconButton icon={IconCrossSmall} label={translate('Close')} size="sm" onPress={onClose} tip={false} />
        </div>
        <div style={{ fontFamily: fontName.head, fontSize: 24, color: palette.link, padding: '0 28px' }}>{resultTitle(game, role?.side ?? null)}</div>
        <div style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub, marginTop: 2 }}>{resultReason(game, role?.side ?? null)}</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 16 }}>
          {(['w', 'b'] as const).map((side, index) => {
            const record = game[side];
            return (
              <div key={side} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                {index === 1 ? <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.sub }}>{translate('vs')}</span> : null}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: 88 }}>
                  <div style={{ borderRadius: 999, outline: result?.winner === side ? '3px solid #7fa650' : 'none', outlineOffset: 2 }}>
                    <PersonAvatar
                      name={playerName(game, side)}
                      color={record?.color ?? '#888888'}
                      avatar={record?.avatar ?? ''}
                      kind={record?.bot ? 'bot' : 'person'}
                      size={48}
                    />
                  </div>
                  <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.link, maxWidth: 88, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {playerName(game, side)}
                  </span>
                  <span style={{ fontFamily: fontName.head, fontSize: 18, color: palette.link }}>{score(side)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 18px 18px' }}>
        {showReview ? (
          <div data-autofocus style={{ display: 'flex' }}>
            <Button
              size="lg"
              variant="primary"
              pill
              block
              label={translate('Game review')}
              iconStart={<Glyph icon={IconTelescope} size={ICON_SIZE} color={palette.bg} />}
              onPress={onReview}
            />
          </div>
        ) : null}
        <div style={{ display: 'flex', gap: 8 }}>
          {role ? (
            <div data-autofocus={showReview ? undefined : true} style={{ flex: 1, display: 'flex' }}>
              <Button
                size="md"
                variant={label === 'Accept rematch' && !showReview ? 'primary' : 'outline'}
                color={label === 'Accept rematch' && !showReview ? undefined : 'secondary'}
                pill
                block
                disabled={label === 'Rematch offered'}
                label={label}
                onPress={onRematch}
              />
            </div>
          ) : null}
          <div data-autofocus={showReview || role ? undefined : true} style={{ flex: 1, display: 'flex' }}>
            <Button size="md" variant="outline" color="secondary" pill block label={translate('New game')} onPress={onNewGame} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function GamePanel(props: GamePanelProps & { fen: string }): React.ReactElement {
  useLanguage();
  const { game, viewPly, compact, classes, onSelectPly, onToast, fen } = props;
  const palette = useKitPalette();
  const role = roleIn(game, props.meId);
  const result = game.status === 'over' ? pgnResult(game).replace('1/2-1/2', '½-½') : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, flex: 1 }}>
      <GameBanners {...props} />
      <ResultCard {...props} role={role} />
      {compact ? null : (
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 120, flex: 1, borderRadius: 14, backgroundColor: palette.inputBg, padding: 6 }}>
          <MoveList plies={game.replay.plies} current={viewPly} horizontal={false} classes={classes} result={result === '*' ? null : result} onSelect={onSelectPly} />
        </div>
      )}
      <NavButtons viewPly={viewPly} total={game.replay.plies.length} onSelect={onSelectPly} extra={<PgnTools game={game} fen={fen} onToast={onToast} />} />
      <GameActions key={`${game.gid}:${game.status}`} {...props} />
      {game.status === 'live' && !role ? (
        <div style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub, lineHeight: '20px' }}>
          {translate('You are watching')} {playerName(game, 'w')} {translate('(white) against')} {playerName(game, 'b')} {translate('(black).')}
        </div>
      ) : null}
    </div>
  );
}
