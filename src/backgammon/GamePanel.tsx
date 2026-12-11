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
import { Banner, CameraBubble, Checker, PersonAvatar, Pill, Switch, useLook, useTicker } from './parts';
import { matchLabel, matchOver, playerName, pointsText, resignLevel, resultReason, resultTitle, scoreAfter, type Game } from './protocol';
import { CHECKERS, HEAD, canDouble, levelName, other, playText, sideName, variantName, type Side } from './rules';
import { GONE_GRACE_MS, continuing, roleIn, type BackgammonController, type Role } from './useBackgammon';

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
  pips: number | null;
  score: number | null;
  compact: boolean;
}

export function PlayerBar(props: BarProps): React.ReactElement {
  const look = useLook();
  const size = props.compact ? 32 : 48;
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
  const badge = (text: string, label: string, strong = false): React.ReactElement => (
    <span
      aria-label={label}
      style={{
        minWidth: 32,
        height: 32,
        padding: '0 9px',
        borderRadius: 10,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: strong ? look.text : look.panel,
        color: strong ? look.bg : look.text,
        fontFamily: fontName.head,
        fontSize: props.compact ? 14 : 15,
        fontVariantNumeric: 'tabular-nums',
        flex: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );
  return (
    <div
      aria-label={`${props.name}, ${sideName(props.side)}${props.active ? ', to play' : ''}`}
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
          <Checker side={props.side} size={24} />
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
            <span role="status" aria-label="Thinking" style={{ display: 'inline-flex', gap: 3, flex: 'none' }}>
              <span className="bg-dot" />
              <span className="bg-dot" />
              <span className="bg-dot" />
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
      {props.pips !== null ? badge(`${props.pips} pips`, `${props.pips} pips to go`) : null}
      {props.score !== null ? badge(`${props.score}`, `${pointsText(props.score)}`, true) : null}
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

function AwayBanner({
  game,
  controller,
  opponent,
}: {
  game: Game;
  controller: BackgammonController;
  opponent: string;
}): React.ReactElement | null {
  const away = controller.away(game);
  const [hidden, setHidden] = useState<number | null>(null);
  if (!away || hidden === away.since) return null;
  const what = away.left ? `${opponent} left the call` : `${opponent} closed Backgammon`;
  return (
    <Countdown since={away.since} grace={GONE_GRACE_MS}>
      {(left) =>
        left > 0 ? (
          <Banner text={`${what}. The game is paused until they come back.`} tone="warn" />
        ) : (
          <Banner text={`${what}. The game is paused. Wait for them, or let the computer take their seat.`} tone="warn">
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              pill
              label="Keep waiting"
              onPress={() => {
                setHidden(away.since);
              }}
            />
            <Button
              size="sm"
              variant="primary"
              pill
              label="Play the computer"
              accessibility={{ label: 'Let the computer take their seat' }}
              onPress={() => {
                controller.takeOver(game, 2);
              }}
            />
          </Banner>
        )
      }
    </Countdown>
  );
}

export function GameBanners({
  game,
  controller,
  meId,
  onOpenGame,
}: {
  game: Game;
  controller: BackgammonController;
  meId: string;
  onOpenGame: (gid: string) => void;
}): React.ReactElement | null {
  const role = roleIn(game, meId);
  const banners: React.ReactElement[] = [];
  const opponentName = role ? playerName(game, other(role.side)) : '';
  if (controller.reclaimable.some((item) => item.gid === game.gid)) {
    banners.push(
      <Banner key="reclaim" text="You are playing this game in another tab." tone="warn">
        <Button
          size="sm"
          variant="primary"
          pill
          label="Play here"
          onPress={() => {
            controller.reclaim(game);
          }}
        />
      </Banner>,
    );
  }
  if (controller.lostSecret(game))
    banners.push(<Banner key="secret" text="This game was started on another device, so it cannot continue here." tone="warn" />);
  if (game.status === 'live' && role?.bot && controller.botError) {
    banners.push(
      <Banner key="bot" text="The computer could not move." tone="warn">
        <Button size="sm" variant="primary" pill label="Try again" onPress={controller.retryBot} />
      </Banner>,
    );
  }
  if (role && !role.bot && game.status === 'live')
    banners.push(<AwayBanner key="away" game={game} controller={controller} opponent={opponentName} />);
  if (game.status === 'over' && role && !role.bot && game.rematch && !continuing(game)) {
    if (game.rematch.by === role.side) banners.push(<Banner key="rematch" text={`Rematch offered. Waiting for ${opponentName}`} />);
    else
      banners.push(
        <Banner key="rematch" text={`${opponentName} wants a rematch`} tone="good">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            label="No thanks"
            accessibility={{ label: 'Decline the rematch' }}
            onPress={() => {
              controller.answerRematch(game, false);
            }}
          />
          <Button
            size="sm"
            variant="primary"
            pill
            label="Accept"
            accessibility={{ label: 'Accept the rematch' }}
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
  if (continuing(game)) return 'Next game';
  if (role.bot) return game.ml === 1 ? 'Play again' : 'New match';
  if (game.rematch && game.rematch.by !== role.side) return 'Accept rematch';
  if (game.rematch?.by === role.side) return 'Rematch offered';
  return 'Rematch';
}

export function turnText(
  game: Game,
  meId: string,
  thinking: boolean,
  touch: boolean,
  stuck: boolean,
  hint: string | null = null,
  rolloff = false,
): { title: string; detail: string; mine: boolean; warn?: boolean } {
  const role = roleIn(game, meId);
  if (game.status === 'pending')
    return {
      title: 'Waiting for an opponent',
      detail: game.creator.vs
        ? `Waiting for ${game.creator.vsName || 'your opponent'} to join`
        : 'The game starts when someone takes the other seat',
      mine: false,
    };
  if (game.status === 'over')
    return { title: resultTitle(game, role?.side ?? null), detail: resultReason(game, role?.side ?? null), mine: false };
  if (game.phase === 'opening')
    return {
      title: 'Opening roll',
      detail: game.reroll
        ? 'Each side rolls one die. The higher die starts and rolls both dice'
        : 'Each side rolls one die. The higher die moves first with both',
      mine: false,
    };
  const rolled = game.openings.at(-1);
  const rolledText =
    rolled && game.first
      ? `Roll-off: ${sideName(game.first)} ${rolled[game.first]}, ${sideName(other(game.first))} ${rolled[other(game.first)]}`
      : '';
  if (rolloff && game.first) return { title: `${sideName(game.first)} starts`, detail: rolledText, mine: false };
  const turn = game.turn ?? 'a';
  const mine = role?.side === turn;
  const name = mine ? 'You' : playerName(game, turn);
  if (game.phase === 'doubled' && game.offer) {
    const taker = other(game.offer.by);
    if (role?.side === taker)
      return {
        title: `${playerName(game, game.offer.by)} doubles to ${game.offer.value}`,
        detail: 'Take to play on for double, or pass',
        mine: true,
      };
    if (role?.side === game.offer.by)
      return { title: `You doubled to ${game.offer.value}`, detail: `Waiting for ${playerName(game, taker)} to take or pass`, mine: false };
    return {
      title: `${playerName(game, game.offer.by)} doubles to ${game.offer.value}`,
      detail: `${playerName(game, taker)} to take or pass`,
      mine: false,
    };
  }
  if (game.phase === 'preroll') {
    const deciding = canDouble(game.cube, turn, game.match, game.variant);
    if (mine && deciding) return { title: 'Your turn', detail: 'Roll the dice, or offer a double first', mine: true };
    return { title: mine ? 'Your turn' : `${name} to roll`, detail: deciding ? 'Deciding whether to double' : 'Rolling the dice', mine };
  }
  if (game.phase === 'rolling') return { title: mine ? 'Your turn' : `${name} to play`, detail: 'Rolling the dice', mine };
  const dice = game.dice ? `${game.dice[0]}-${game.dice[1]}` : '';
  const opening =
    game.t === 0 && game.dice && game.first
      ? game.reroll
        ? rolledText
        : `Opening roll: ${sideName(game.first)} ${game.dice[0]}, ${sideName(other(game.first))} ${game.dice[1]}`
      : '';
  if (stuck)
    return { title: mine ? 'No legal moves' : `${name} cannot move`, detail: `${dice}: no checker can move, so the turn passes`, mine };
  if (mine && hint) return { title: `Your turn · ${dice}`, detail: hint, mine: true, warn: true };
  const twice =
    game.variant === 'long' &&
    game.dice !== null &&
    game.dice[0] === game.dice[1] &&
    [3, 4, 6].includes(game.dice[0]) &&
    game.board[turn][HEAD] === CHECKERS;
  if (mine)
    return {
      title: `Your turn · ${dice}`,
      detail:
        (twice ? 'First roll: two checkers may leave the head' : '') ||
        opening ||
        (touch ? 'Tap or drag a checker. Double-tap plays the higher die' : 'Drag or click a checker. Double-click plays the higher die'),
      mine: true,
    };
  if (thinking) return { title: `${name} is thinking`, detail: opening || `Rolled ${dice}`, mine: false };
  return {
    title: `${name} to play · ${dice}`,
    detail: role ? `Waiting for ${sideName(turn)}` : `${sideName(turn)} is moving`,
    mine: false,
  };
}

export function TurnCard({
  game,
  meId,
  thinking,
  touch,
  stuck,
  hint = null,
  rolloff = false,
}: {
  game: Game;
  meId: string;
  thinking: boolean;
  touch: boolean;
  stuck: boolean;
  hint?: string | null;
  rolloff?: boolean;
}): React.ReactElement {
  const look = useLook();
  const text = turnText(game, meId, thinking, touch, stuck, hint, rolloff);
  const turn = game.turn;
  const record = turn ? game[turn] : null;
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
        backgroundColor: text.mine ? withAlpha(look.good, 0.12) : look.panel,
      }}
    >
      {turn && game.status === 'live' && game.phase !== 'opening' ? (
        <div style={{ position: 'relative', flex: 'none' }}>
          <PersonAvatar
            name={record?.name ?? sideName(turn)}
            color={record?.color ?? '#888888'}
            avatar={record?.avatar ?? ''}
            kind={record?.bot ? 'bot' : 'person'}
            size={32}
          />
          <span style={{ position: 'absolute', right: -6, bottom: -6, display: 'flex', borderRadius: 999, border: `2px solid ${look.bg}` }}>
            <Checker side={turn} size={24} />
          </span>
        </div>
      ) : null}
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
          {text.title}
        </span>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: text.warn ? look.warn : look.sub, lineHeight: '18px' }}>
          {text.detail}
        </span>
      </div>
    </div>
  );
}

export function GameActions({
  game,
  controller,
  meId,
  compact,
  auto,
  onAuto,
}: {
  game: Game;
  controller: BackgammonController;
  meId: string;
  compact: boolean;
  auto: boolean;
  onAuto: (next: boolean) => void;
}): React.ReactElement | null {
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
        label="Cancel game"
        onPress={() => {
          controller.abort(game);
        }}
      />
    );
  }
  if (!role || game.status !== 'live') return null;
  const level = resignLevel(game.board, role.side, game.variant);
  const lose = game.cube.value * level;
  if (confirming) {
    return (
      <Banner
        text={`Give up this game? You lose ${pointsText(lose)}${level > 1 ? ` (${levelName(level, game.variant)})` : ''}.`}
        tone="warn"
      >
        <Button
          size="sm"
          variant="ghost"
          color="secondary"
          pill
          label="Keep playing"
          onPress={() => {
            setConfirming(false);
          }}
        />
        <Button
          size="sm"
          variant="solid"
          color="danger"
          pill
          label="Give up"
          onPress={() => {
            setConfirming(false);
            controller.resign(game);
          }}
        />
      </Banner>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Switch label="Finish my turn after the last checker" checked={auto} onChange={onAuto} />
      <Button
        size={compact ? 'md' : 'lg'}
        variant="outline"
        color="secondary"
        pill
        block
        label="Give up"
        onPress={() => {
          setConfirming(true);
        }}
      />
    </div>
  );
}

function MiniDie({ value }: { value: number }): React.ReactElement {
  return (
    <span
      aria-hidden
      style={{
        width: 20,
        height: 20,
        borderRadius: 5,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f4ecd9',
        border: '1px solid rgba(120, 96, 60, 0.4)',
        color: '#2a1d10',
        fontFamily: fontName.head,
        fontSize: 12,
        flex: 'none',
      }}
    >
      {value}
    </span>
  );
}

export function MoveList({
  game,
  current,
  onSelect,
}: {
  game: Game;
  current: number;
  onSelect: ((ply: number) => void) | null;
}): React.ReactElement {
  const look = useLook();
  const listRef = useRef<HTMLDivElement | null>(null);
  const count = game.logs.length;
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const active = list.querySelector<HTMLElement>('[data-current="true"]');
    if (active) list.scrollTo({ top: Math.max(0, active.offsetTop - list.clientHeight / 2), behavior: 'smooth' });
    else list.scrollTo({ top: list.scrollHeight });
  }, [current, count]);
  if (count === 0) {
    return (
      <div
        style={{
          minHeight: 40,
          display: 'flex',
          alignItems: 'center',
          padding: '0 12px',
          fontFamily: fontName.sans,
          fontSize: 14,
          color: look.sub,
          borderRadius: 12,
          backgroundColor: look.panel,
        }}
      >
        No moves yet
      </div>
    );
  }
  return (
    <div
      ref={listRef}
      role="list"
      aria-label="Moves"
      className="bg-scroll"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        padding: 4,
        borderRadius: 12,
        backgroundColor: look.panel,
        maxHeight: 220,
        overflowY: 'auto',
      }}
    >
      {game.logs.map((log, index) => {
        const selected = onSelect !== null && index + 1 === current;
        const doubleText = log.double ? `Doubles to ${log.double.value}, ${log.double.took ? 'taken' : 'passed'}` : '';
        const moveText = log.dice ? playText(log.steps, log.hits) : '';
        return (
          <button
            key={index}
            type="button"
            role="listitem"
            data-current={selected}
            disabled={onSelect === null}
            aria-label={`${sideName(log.side)}${log.dice ? ` rolled ${log.dice[0]} and ${log.dice[1]}` : ''}: ${[doubleText, moveText].filter(Boolean).join('. ')}`}
            className="bg-press"
            onClick={() => {
              onSelect?.(index + 1);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minHeight: 32,
              padding: '4px 8px 4px 4px',
              border: 'none',
              borderRadius: 10,
              cursor: onSelect ? 'pointer' : 'default',
              backgroundColor: selected ? look.bg : 'transparent',
              color: look.text,
              fontFamily: fontName.sans,
              fontSize: 13,
              textAlign: 'left',
            }}
          >
            <span style={{ width: 22, color: look.sub, fontVariantNumeric: 'tabular-nums', flex: 'none', textAlign: 'right' }}>
              {index + 1}
            </span>
            <Checker side={log.side} size={24} />
            {log.dice ? (
              <span style={{ display: 'inline-flex', gap: 3, flex: 'none' }}>
                <MiniDie value={log.dice[0]} />
                <MiniDie value={log.dice[1]} />
              </span>
            ) : null}
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {[doubleText, moveText].filter(Boolean).join(' · ')}
            </span>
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
      className="bg-press"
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
  return (
    <div role="group" aria-label="Replay" style={{ display: 'flex', gap: 6 }}>
      <NavButton
        icon={IconChevronDoubleLeft}
        label="First move"
        disabled={current === 0}
        onPress={() => {
          onSelect(0);
        }}
      />
      <NavButton
        icon={IconChevronLeft}
        label="Previous move"
        disabled={current === 0}
        onPress={() => {
          onSelect(current - 1);
        }}
      />
      <NavButton
        icon={IconChevronRight}
        label="Next move"
        disabled={current >= total}
        onPress={() => {
          onSelect(current + 1);
        }}
      />
      <NavButton
        icon={IconChevronDoubleRight}
        label="Last move"
        disabled={current >= total}
        onPress={() => {
          onSelect(total);
        }}
      />
    </div>
  );
}

export function GameHeader({ game, watchers }: { game: Game; watchers: number }): React.ReactElement {
  const look = useLook();
  const [a, b] = scoreAfter(game);
  const long = game.variant === 'long';
  const crawford = game.match.crawford && !long ? ' · Crawford game' : '';
  const title = `${variantName(game.variant)} · ${game.ml === 0 ? 'Money game' : game.ml === 1 ? 'Single game' : matchLabel(game.ml)}${game.bot ? ' · Computer' : ''}`;
  const round = game.ml > 1 ? `Game ${game.n} · ` : '';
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
        >{`${round}${game.ml === 0 ? 'Points' : 'Score'} ${a}-${b}${game.ml === 1 || long ? '' : ` · Cube ${game.cube.value}`}${crawford}`}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {watchers > 0 ? <Pill text={`${watchers} watching`} /> : null}
        {game.status === 'live' ? (
          <Pill text="Live" tone="live" />
        ) : game.status === 'over' ? (
          <Pill text="Finished" />
        ) : (
          <Pill text="Waiting" />
        )}
      </div>
    </div>
  );
}

export function ResultModal({
  game,
  meId,
  onClose,
  onRematch,
  onLobby,
}: {
  game: Game;
  meId: string;
  onClose: () => void;
  onRematch: () => void;
  onLobby: () => void;
}): React.ReactElement {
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
  const done = game.ml > 1 && matchOver(game);
  const footer =
    game.ml === 0
      ? 'Money game, points carry over'
      : game.ml === 1
        ? ''
        : done
          ? `${matchLabel(game.ml)} is over`
          : `${matchLabel(game.ml)}, next game when you are ready`;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={resultTitle(game, role?.side ?? null)}
      className="bg-modal"
      style={{
        width: 300,
        maxWidth: 'calc(100% - 24px)',
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: look.bg,
        border: `1px solid ${look.border}`,
        pointerEvents: 'auto',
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
          <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: 'Close' }} onPress={onClose}>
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
                      <Checker side={side} size={24} />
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
        {footer ? <div style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub, marginTop: 10 }}>{footer}</div> : null}
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '0 16px 16px' }}>
        {role ? (
          <div data-autofocus style={{ flex: 1, display: 'flex' }}>
            <Button size="md" variant="primary" pill block disabled={label === 'Rematch offered'} label={label} onPress={onRematch} />
          </div>
        ) : null}
        <div data-autofocus={role ? undefined : true} style={{ flex: 1, display: 'flex' }}>
          <Button size="md" variant="outline" color="secondary" pill block label="Lobby" onPress={onLobby} />
        </div>
      </div>
    </div>
  );
}
