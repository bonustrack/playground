import { translate, useLanguage } from '../language';
import { IconChevronDoubleLeft } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDoubleLeft';
import { IconChevronDoubleRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDoubleRight';
import { IconChevronLeft } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronLeft';
import { IconChevronRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronRight';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { Banner, CameraBubble, Disc, PersonAvatar, Pill, Skeleton, formatSeconds, useLook, useTicker } from './parts';
import { movesMadeBy, playerName, resultReason, resultTitle, scoreAfter, timerLabel, turnOfGame, type Game } from './protocol';
import { other, sideName, type Ply, type Side } from './rules';
import { GONE_GRACE_MS, roleIn, type FourRowController, type Role } from './useFourRow';

export interface TimerInfo {
  since: number;
  limit: number;
}

function TurnTimer({ timer, mine, onTick }: { timer: TimerInfo; mine: boolean; onTick: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const now = useTicker(true, 200);
  const left = timer.limit - (now - timer.since);
  const low = left <= 5000;
  const second = Math.ceil(left / 1000);
  const lastTick = useRef(0);
  useEffect(() => {
    if (!mine || !low || second <= 0 || lastTick.current === second) return;
    lastTick.current = second;
    onTick();
  }, [low, mine, onTick, second]);
  return (
    <span
      role="timer"
      aria-label={translate('{0} seconds left', Math.max(0, second))}
      style={{
        minWidth: 52,
        height: 32,
        padding: '0 10px',
        borderRadius: 10,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: low ? look.danger : look.text,
        color: low ? '#ffffff' : look.bg,
        fontFamily: fontName.head,
        fontSize: 17,
        fontVariantNumeric: 'tabular-nums',
        flex: 'none',
      }}
    >
      {formatSeconds(left)}
    </span>
  );
}

interface BarProps {
  side: Side;
  name: string;
  color: string;
  avatar: string;
  person: Participant | null;
  bot: boolean;
  placeholder: boolean;
  active: boolean;
  status: string;
  warn: boolean;
  thinking: boolean;
  wins: number | null;
  timer: TimerInfo | null;
  mine: boolean;
  compact: boolean;
  loading: boolean;
  onTick: () => void;
}

export function PlayerBar(props: BarProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const size = props.compact ? 32 : 48;
  if (props.loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: size }}>
        <Skeleton width={size} height={size} radius={999} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          <Skeleton width={120} height={14} />
          <Skeleton width={72} height={12} />
        </div>
      </div>
    );
  }
  const avatar =
    !props.bot && !props.placeholder && props.person?.camOn && props.person.stream ? (
      <CameraBubble person={props.person} size={props.compact ? 32 : 48} />
    ) : (
      <PersonAvatar
        name={props.name}
        color={props.color}
        avatar={props.avatar}
        kind={props.bot ? 'bot' : props.placeholder ? 'empty' : 'person'}
        size={size}
      />
    );
  return (
    <div
      aria-label={`${props.name}, ${sideName(props.side)}${props.active ? translate(', to play') : ''}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minHeight: size,
        minWidth: 0,
        padding: 4,
        margin: -4,
        borderRadius: 999,
        backgroundColor: props.active ? withAlpha(look.text, 0.06) : 'transparent',
        transition: 'background-color 160ms ease',
      }}
    >
      <div
        style={{
          position: 'relative',
          flex: 'none',
          borderRadius: 999,
          outline: props.active ? `2.5px solid ${look.text}` : 'none',
          outlineOffset: 2,
        }}
      >
        {avatar}
        <span style={{ position: 'absolute', right: -6, bottom: -6, display: 'flex', borderRadius: 999, border: `2px solid ${look.bg}` }}>
          <Disc side={props.side} size={24} />
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0, paddingLeft: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              fontFamily: fontName.head,
              fontSize: props.compact ? 15 : 16,
              color: look.text,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {props.name}
          </span>
          {props.thinking ? (
            <span role="status" aria-label={translate('Thinking')} style={{ display: 'inline-flex', gap: 3, flex: 'none' }}>
              <span className="fr-dot" />
              <span className="fr-dot" />
              <span className="fr-dot" />
            </span>
          ) : null}
        </div>
        <span
          style={{
            fontFamily: fontName.sans,
            fontSize: 13,
            color: props.warn ? look.danger : look.sub,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            minHeight: 18,
          }}
        >
          {props.status}
        </span>
      </div>
      {props.timer ? <TurnTimer timer={props.timer} mine={props.mine} onTick={props.onTick} /> : null}
      {props.wins !== null ? (
        <span
          aria-label={`${props.wins} ${props.wins === 1 ? translate('win') : translate('wins')}`}
          style={{
            minWidth: 32,
            height: 32,
            padding: '0 8px',
            borderRadius: 10,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: look.panel,
            color: look.text,
            fontFamily: fontName.head,
            fontSize: 17,
            flex: 'none',
          }}
        >
          {props.wins}
        </span>
      ) : null}
    </div>
  );
}

function Countdown({
  since,
  grace,
  children,
}: {
  since: number;
  grace: number;
  children: (left: number) => React.ReactNode;
}): React.ReactElement {
  const now = useTicker(true, 500);
  return <>{children(Math.max(0, grace - (now - since)))}</>;
}

export function GameBanners({
  game,
  controller,
  meId,
  onOpenGame,
}: {
  game: Game;
  controller: FourRowController;
  meId: string;
  onOpenGame: (gid: string) => void;
}): React.ReactElement | null {
  useLanguage();
  const role = roleIn(game, meId);
  const banners: React.ReactElement[] = [];
  const opponentName = role ? playerName(game, other(role.side)) : '';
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
  if (game.status === 'live' && role?.bot && controller.botError) {
    banners.push(
      <Banner key="bot" text={translate('The computer could not move.')} tone="warn">
        <Button size="sm" variant="primary" pill label={translate('Try again')} onPress={controller.retryBot} />
      </Banner>,
    );
  }
  const away = role && game.status === 'live' ? controller.away(game) : null;
  if (away) {
    const what = away.left ? translate('{0} left the call', opponentName) : translate('{0} closed Four in a Row', opponentName);
    banners.push(
      <Countdown key="gone" since={away.since} grace={GONE_GRACE_MS}>
        {(left) =>
          left > 0 ? (
            <Banner text={translate('{0}. If they do not come back, you can take the win in {1} s.', what, Math.ceil(left / 1000))} tone="warn" />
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
                label={translate('Take the win')}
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
            label={translate('No thanks')}
            accessibility={{ label: translate('Decline the rematch') }}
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

export function rematchLabel(game: Game, role: Role | null): string {
  if (!role) return '';
  if (role.bot) return translate('Play again');
  if (game.rematch && game.rematch.by !== role.side) return translate('Accept rematch');
  if (game.rematch?.by === role.side) return translate('Rematch offered');
  return translate('Rematch');
}

export function TurnCard({
  game,
  meId,
  controller,
  touch,
}: {
  game: Game;
  meId: string;
  controller: FourRowController;
  touch: boolean;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const role = roleIn(game, meId);
  if (game.status === 'over') {
    return (
      <div
        style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '10px 14px', borderRadius: 16, backgroundColor: look.panel }}
      >
        <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{resultTitle(game, role?.side ?? null)}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{resultReason(game, role?.side ?? null)}</span>
      </div>
    );
  }
  const turn = turnOfGame(game);
  const record = game[turn];
  const mine = role?.side === turn;
  const thinking = Boolean(record?.bot && controller.thinking.has(game.gid));
  const title =
    game.status === 'pending'
      ? translate('Waiting for an opponent')
      : mine
        ? translate('Your turn')
        : record?.bot
          ? translate('The computer is thinking')
          : translate("{0}'s turn", playerName(game, turn));
  const detail =
    game.status === 'pending'
      ? game.creator.vs
        ? translate('Waiting for {0} to join', game.creator.vsName || translate('your opponent'))
        : translate('The game starts when someone takes the other seat')
      : mine
        ? touch
          ? translate('Tap a column, then tap it again to drop')
          : translate('Click a column or press 1 to 7')
        : role
          ? translate('Waiting for {0}', sideName(turn))
          : translate('{0} to play', sideName(turn));
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 14px',
        borderRadius: 16,
        backgroundColor: mine ? withAlpha(look.good, 0.12) : look.panel,
      }}
    >
      <div style={{ position: 'relative', flex: 'none' }}>
        <PersonAvatar
          name={record?.name ?? sideName(turn)}
          color={record?.color ?? '#888888'}
          avatar={record?.avatar ?? ''}
          kind={record?.bot ? 'bot' : record ? 'person' : 'empty'}
          size={32}
        />
        <span style={{ position: 'absolute', right: -6, bottom: -6, display: 'flex', borderRadius: 999, border: `2px solid ${look.bg}` }}>
          <Disc side={turn} size={24} />
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, paddingLeft: 4 }}>
        <span
          style={{
            fontFamily: fontName.head,
            fontSize: 17,
            color: look.text,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </span>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>{thinking ? translate('Picking a column') : detail}</span>
      </div>
    </div>
  );
}

export function GameActions({
  game,
  controller,
  meId,
  compact,
}: {
  game: Game;
  controller: FourRowController;
  meId: string;
  compact: boolean;
}): React.ReactElement | null {
  useLanguage();
  const [confirming, setConfirming] = useState(false);
  const role = roleIn(game, meId);
  if (role && game.status === 'pending') {
    return (
      <Button
        size={compact ? 'md' : 'lg'}
        variant="outline"
        color="secondary"
        pill
        block
        label={translate('Cancel game')}
        onPress={() => {
          controller.abort(game);
        }}
      />
    );
  }
  if (!role || game.status !== 'live') return null;
  if (confirming) {
    return (
      <Banner text={translate('Give up this game?')} tone="warn">
        <Button
          size="sm"
          variant="ghost"
          color="secondary"
          pill
          label={translate('Keep playing')}
          onPress={() => {
            setConfirming(false);
          }}
        />
        <Button
          size="sm"
          variant="solid"
          color="danger"
          pill
          label={translate('Give up')}
          onPress={() => {
            setConfirming(false);
            controller.resign(game);
          }}
        />
      </Banner>
    );
  }
  const length = game.moves.length;
  const myMoves = movesMadeBy(game.first, role.side, length);
  const cancel = !role.bot && length < 2;
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      {role.bot ? (
        <div style={{ flex: 1, display: 'flex' }}>
          <Button
            size={compact ? 'md' : 'lg'}
            variant="outline"
            color="secondary"
            pill
            block
            label={translate('Undo')}
            disabled={myMoves === 0}
            accessibility={{ label: translate('Take back your last move') }}
            onPress={() => {
              controller.undo(game);
            }}
          />
        </div>
      ) : null}
      <div style={{ flex: 1, display: 'flex' }}>
        <Button
          size={compact ? 'md' : 'lg'}
          variant="outline"
          color="secondary"
          pill
          block
          label={cancel ? translate('Cancel game') : translate('Give up')}
          onPress={() => {
            if (cancel) controller.abort(game);
            else setConfirming(true);
          }}
        />
      </div>
    </div>
  );
}

export function MoveStrip({
  plies,
  current,
  onSelect,
}: {
  plies: readonly Ply[];
  current: number;
  onSelect: (ply: number) => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[data-current="true"]');
    if (!list) return;
    if (active) list.scrollTo({ left: Math.max(0, active.offsetLeft - list.clientWidth / 2 + active.clientWidth / 2), behavior: 'smooth' });
    else list.scrollTo({ left: list.scrollWidth });
  }, [current, plies.length]);
  if (plies.length === 0) {
    return (
      <div
        style={{
          height: 40,
          display: 'flex',
          alignItems: 'center',
          padding: '0 10px',
          fontFamily: fontName.sans,
          fontSize: 14,
          color: look.sub,
          borderRadius: 12,
          backgroundColor: look.panel,
        }}
      >
        {translate('No discs yet')}
      </div>
    );
  }
  return (
    <div
      ref={listRef}
      role="list"
      aria-label={translate('Moves')}
      className="fr-scroll-x"
      style={{ display: 'flex', gap: 4, overflowX: 'auto', padding: 4, borderRadius: 12, backgroundColor: look.panel }}
    >
      {plies.map((ply, index) => {
        const selected = index + 1 === current;
        return (
          <button
            key={index}
            type="button"
            role="listitem"
            data-current={selected}
            aria-label={translate('Move {0}, {1} in column {2}', index + 1, sideName(ply.side), ply.col + 1)}
            className="fr-press"
            onClick={() => {
              onSelect(index + 1);
            }}
            style={{
              flex: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              height: 32,
              padding: '0 8px 0 4px',
              border: 'none',
              borderRadius: 999,
              cursor: 'pointer',
              backgroundColor: selected ? look.bg : 'transparent',
              color: look.text,
              fontFamily: fontName.head,
              fontSize: 14,
            }}
          >
            <Disc side={ply.side} size={24} />
            {ply.col + 1}
          </button>
        );
      })}
    </div>
  );
}

function NavButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: typeof IconChevronLeft;
  label: string;
  disabled: boolean;
  onPress: () => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      className="fr-press"
      onClick={onPress}
      style={{
        flex: 1,
        height: 40,
        border: 'none',
        borderRadius: 12,
        backgroundColor: look.panel,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Glyph icon={icon} size={ICON_SIZE} color={look.text} />
    </button>
  );
}

export function ReplayControls({
  current,
  total,
  onSelect,
}: {
  current: number;
  total: number;
  onSelect: (ply: number) => void;
}): React.ReactElement {
  useLanguage();
  return (
    <div role="group" aria-label={translate('Replay')} style={{ display: 'flex', gap: 6 }}>
      <NavButton
        icon={IconChevronDoubleLeft}
        label={translate('First move')}
        disabled={current === 0}
        onPress={() => {
          onSelect(0);
        }}
      />
      <NavButton
        icon={IconChevronLeft}
        label={translate('Previous move')}
        disabled={current === 0}
        onPress={() => {
          onSelect(current - 1);
        }}
      />
      <NavButton
        icon={IconChevronRight}
        label={translate('Next move')}
        disabled={current >= total}
        onPress={() => {
          onSelect(current + 1);
        }}
      />
      <NavButton
        icon={IconChevronDoubleRight}
        label={translate('Last move')}
        disabled={current >= total}
        onPress={() => {
          onSelect(total);
        }}
      />
    </div>
  );
}

export function GameHeader({ game, watchers }: { game: Game; watchers: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [a, b, d] = scoreAfter(game);
  const title = game.bot ? translate('Game {0} · Computer', game.n) : translate('Game {0} · {1}', game.n, timerLabel(game.tm));
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 28, flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span
          style={{
            fontFamily: fontName.head,
            fontSize: 16,
            color: look.text,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </span>
        <span
          style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}
        >{translate('Score {0}-{1}{2}', a, b, d > 0 ? ` · ${d} ${d === 1 ? 'draw' : 'draws'}` : '')}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {watchers > 0 ? <Pill text={translate('{0} watching', watchers)} /> : null}
        {game.status === 'live' ? (
          <Pill text={translate('Live')} tone="live" />
        ) : game.status === 'over' ? (
          <Pill text={translate('Finished')} />
        ) : (
          <Pill text={translate('Waiting')} />
        )}
      </div>
    </div>
  );
}

export function ResultModal({
  game,
  meId,
  place,
  onClose,
  onRematch,
  onLobby,
}: {
  game: Game;
  meId: string;
  place: 'top' | 'bottom' | 'center';
  onClose: () => void;
  onRematch: () => void;
  onLobby: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const role = roleIn(game, meId);
  const result = game.result;
  const won = role && result?.winner === role.side;
  const label = rematchLabel(game, role);
  const [a, b] = scoreAfter(game);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const root = rootRef.current;
    const area = root?.closest('[role=application]');
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const here = !previous || previous === document.body || Boolean(area?.contains(previous));
    if (here) root?.querySelector<HTMLElement>('[data-autofocus] button, [data-autofocus] [role=button]')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (
        root?.contains(document.activeElement) ||
        document.activeElement === document.body ||
        Boolean(area?.contains(document.activeElement))
      ) {
        event.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={resultTitle(game, role?.side ?? null)}
      className="fr-modal"
      style={{
        position: 'absolute',
        left: '50%',
        top: place === 'top' ? '15%' : place === 'center' ? '50%' : undefined,
        bottom: place === 'bottom' ? '3%' : undefined,
        transform: `translate(-50%, ${place === 'center' ? '-50%' : '0'})`,
        zIndex: 80,
        width: 300,
        maxWidth: 'calc(100% - 24px)',
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: look.bg,
        border: `1px solid ${look.border}`,
      }}
    >
      <div
        style={{
          position: 'relative',
          padding: '18px 16px 14px',
          textAlign: 'center',
          background: won
            ? 'linear-gradient(180deg, rgba(92, 176, 62, 0.24), rgba(92, 176, 62, 0))'
            : 'linear-gradient(180deg, rgba(127, 127, 127, 0.16), rgba(127, 127, 127, 0))',
        }}
      >
        <div style={{ position: 'absolute', top: 8, right: 8 }}>
          <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: translate('Close') }} onPress={onClose}>
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={look.sub} />
          </Button>
        </div>
        <div style={{ fontFamily: fontName.head, fontSize: 24, color: look.text, padding: '0 28px' }}>
          {resultTitle(game, role?.side ?? null)}
        </div>
        <div style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, marginTop: 2 }}>
          {resultReason(game, role?.side ?? null)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 14 }}>
          {(['a', 'b'] as const).map((side, index) => {
            const record = game[side];
            return (
              <div key={side} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {index === 1 ? <span style={{ fontFamily: fontName.head, fontSize: 22, color: look.text }}>{`${a}-${b}`}</span> : null}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: 84 }}>
                  <div
                    style={{
                      position: 'relative',
                      borderRadius: 999,
                      outline: result?.winner === side ? `3px solid ${look.good}` : 'none',
                      outlineOffset: 2,
                    }}
                  >
                    <PersonAvatar
                      name={playerName(game, side)}
                      color={record?.color ?? '#888888'}
                      avatar={record?.avatar ?? ''}
                      kind={record?.bot ? 'bot' : 'person'}
                      size={48}
                    />
                    <span
                      style={{
                        position: 'absolute',
                        right: -6,
                        bottom: -6,
                        display: 'flex',
                        borderRadius: 999,
                        border: `2px solid ${look.bg}`,
                      }}
                    >
                      <Disc side={side} size={24} />
                    </span>
                  </div>
                  <span
                    style={{
                      fontFamily: fontName.sans,
                      fontSize: 13,
                      color: look.text,
                      maxWidth: 84,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {playerName(game, side)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '0 16px 16px' }}>
        {role ? (
          <div data-autofocus style={{ flex: 1, display: 'flex' }}>
            <Button size="md" variant="primary" pill block disabled={label === 'Rematch offered'} label={label} onPress={onRematch} />
          </div>
        ) : null}
        <div data-autofocus={role ? undefined : true} style={{ flex: 1, display: 'flex' }}>
          <Button size="md" variant="outline" color="secondary" pill block label={role ? translate('New game') : translate('Lobby')} onPress={onLobby} />
        </div>
      </div>
    </div>
  );
}
