import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useState } from 'react';
import { Avatar, type AvatarSize } from '../components/Avatar';
import type { SeatView, TableActions, TableModel } from './model';
import {
  MAX_GUESS_LENGTH,
  RESULT_INTRO_MS,
  ROLE_NAMES,
  SUSPENSE_MS,
  VOTE_STAGGER_MS,
  remainingCounts,
  resultTimeline,
  type Role,
} from './rules';
import { Announce, Face, RoleCard, SecretCard, TextInput, TimerRing, useElapsed, useLook } from './parts';
import { playOnce } from './sounds';

function fitGrid(
  count: number,
  width: number,
  height: number,
  gap: number,
  aspect: number,
  maxWidth: number,
): { columns: number; tileWidth: number; tileHeight: number } {
  let best = { columns: 1, tileWidth: 0, tileHeight: 0 };
  for (let columns = 1; columns <= Math.max(1, count); columns++) {
    const rows = Math.ceil(count / columns);
    let tileWidth = Math.min(maxWidth, (width - gap * (columns - 1)) / columns);
    let tileHeight = tileWidth / aspect;
    const tallest = (height - gap * (rows - 1)) / rows;
    if (tileHeight > tallest) {
      tileHeight = tallest;
      tileWidth = tileHeight * aspect;
    }
    if (tileWidth * tileHeight > best.tileWidth * best.tileHeight + 1) best = { columns, tileWidth, tileHeight };
  }
  return {
    columns: best.columns,
    tileWidth: Math.max(60, Math.floor(best.tileWidth)),
    tileHeight: Math.max(60, Math.floor(best.tileHeight)),
  };
}

function avatarFor(width: number): AvatarSize {
  return width >= 170 ? 64 : width >= 104 ? 48 : 32;
}

function ClueChips({ clues, round, compact }: { clues: readonly string[]; round: number; compact: boolean }): React.ReactElement | null {
  const shown = clues
    .map((clue, index) => ({ clue, index }))
    .filter((entry) => entry.clue !== '')
    .slice(compact ? -1 : -3);
  if (shown.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {shown.map(({ clue, index }) => (
        <span
          key={index}
          style={{
            maxWidth: '100%',
            padding: '2px 8px',
            borderRadius: 999,
            backgroundColor: index === round - 1 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(0, 0, 0, 0.5)',
            color: index === round - 1 ? '#111111' : '#ffffff',
            fontFamily: fontName.sans,
            fontSize: compact ? 12 : 13,
            lineHeight: '18px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {clue}
        </span>
      ))}
    </div>
  );
}

interface SeatTileProps {
  seat: SeatView;
  width: number;
  height: number;
  round: number;
  selected?: boolean;
  disabled?: boolean;
  badge?: React.ReactNode;
  topLeft?: React.ReactNode;
  ring?: string | null;
  dim?: boolean;
  label?: string;
  onPress?: () => void;
}

function SeatTile({
  seat,
  width,
  height,
  round,
  selected = false,
  disabled = false,
  badge,
  topLeft,
  ring = null,
  dim = false,
  label,
  onPress,
}: SeatTileProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const compact = width < 120;
  const content = (
    <>
      <Face person={seat.person} name={seat.name} color={seat.color} avatar={seat.avatar} avatarSize={avatarFor(width)} dim={dim} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(0,0,0,0.62) 100%)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 8,
          right: 8,
          bottom: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          alignItems: 'flex-start',
          pointerEvents: 'none',
        }}
      >
        <ClueChips clues={seat.clues} round={round} compact={compact} />
        <span
          style={{
            maxWidth: '100%',
            fontFamily: fontName.head,
            fontSize: compact ? 13 : 15,
            color: '#ffffff',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {seat.isMe ? translate('You') : seat.name}
        </span>
      </div>
      {topLeft ? (
        <div style={{ position: 'absolute', top: 8, left: 8, display: 'flex', gap: 4, flexWrap: 'wrap', right: 44 }}>{topLeft}</div>
      ) : null}
      {badge || !seat.active ? (
        <div style={{ position: 'absolute', top: 8, right: 8 }}>{badge ?? <Badge tone="dark">{seat.present ? translate('Away') : translate('Left')}</Badge>}</div>
      ) : null}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 16,
          border: `3px solid ${selected ? look.gold : (ring ?? 'transparent')}`,
          transition: 'border-color 160ms ease',
          pointerEvents: 'none',
        }}
      />
    </>
  );
  const style: React.CSSProperties = {
    position: 'relative',
    width,
    height,
    flex: 'none',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: look.panel,
    padding: 0,
    border: 'none',
    opacity: dim ? 0.5 : 1,
    transform: selected ? 'scale(1.02)' : undefined,
  };
  if (!onPress) {
    return (
      <div role="listitem" aria-label={label ?? seat.name} className="mw-tile" style={style}>
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="mw-tile"
      aria-label={label ?? seat.name}
      aria-pressed={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onPress}
      style={{ ...style, cursor: disabled ? 'default' : 'pointer' }}
    >
      {content}
    </button>
  );
}

function Badge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: 'gold' | 'dark' | 'light' | 'danger' | 'success';
}): React.ReactElement {
  const look = useLook();
  const colors = {
    gold: { bg: look.gold, fg: look.dark ? '#1b1405' : '#ffffff' },
    dark: { bg: 'rgba(0, 0, 0, 0.55)', fg: '#ffffff' },
    light: { bg: 'rgba(255, 255, 255, 0.92)', fg: '#111111' },
    danger: { bg: look.danger, fg: '#ffffff' },
    success: { bg: look.role.civ, fg: '#ffffff' },
  }[tone];
  return (
    <span
      className="mw-pop"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        height: 24,
        minWidth: 24,
        justifyContent: 'center',
        padding: '0 8px',
        borderRadius: 999,
        backgroundColor: colors.bg,
        color: colors.fg,
        fontFamily: fontName.head,
        fontSize: 13,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

function SeatGrid({
  seats,
  width,
  height,
  short = false,
  render,
}: {
  seats: readonly SeatView[];
  width: number;
  height: number;
  short?: boolean;
  render: (seat: SeatView, size: { width: number; height: number }) => React.ReactElement;
}): React.ReactElement {
  const gap = width < 480 || short ? 8 : 12;
  const { columns, tileWidth, tileHeight } = fitGrid(seats.length, width, height, gap, short ? 1.2 : 0.92, 260);
  return (
    <div
      role="list"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap,
        justifyContent: 'center',
        alignContent: 'center',
        width: '100%',
        height: '100%',
        maxWidth: columns * tileWidth + (columns - 1) * gap,
        margin: '0 auto',
      }}
    >
      {seats.map((seat) => (
        <div key={seat.index} style={{ display: 'flex' }}>
          {render(seat, { width: tileWidth, height: tileHeight })}
        </div>
      ))}
    </div>
  );
}

interface StageProps {
  model: TableModel;
  width: number;
  height: number;
  short: boolean;
}

export function CardsStage({ model, width, height, short }: StageProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const seated = model.mySeat >= 0;
  if (!seated) {
    return (
      <SeatGrid
        seats={model.seats}
        width={width}
        height={height}
        short={short}
        render={(seat, size) => (
          <SeatTile
            seat={seat}
            width={size.width}
            height={size.height}
            round={1}
            badge={seat.acked ? <Badge tone="success">{translate('Ready')}</Badge> : null}
          />
        )}
      />
    );
  }
  const hint = (
    <span
      style={{
        fontFamily: fontName.sans,
        fontSize: 16,
        color: look.sub,
        textAlign: short ? 'left' : 'center',
        maxWidth: short ? 260 : 320,
      }}
    >
      {translate('Press and hold the card to peek. Keep it to yourself.')}
    </span>
  );
  if (short) {
    const cardWidth = Math.round(Math.max(96, Math.min(220, (height - 8) / 1.5)));
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
        <div className="mw-rise">
          <SecretCard secret={model.secret} width={cardWidth} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 22, color: look.text }}>{translate('Your secret card')}</span>
          {hint}
        </div>
      </div>
    );
  }
  const cardWidth = Math.round(Math.max(120, Math.min(260, width * 0.5, (height - 88) / 1.5)));
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
      <div className="mw-rise">
        <SecretCard secret={model.secret} width={cardWidth} />
      </div>
      {hint}
    </div>
  );
}

function OrderStrip({ model, align = 'center' }: { model: TableModel; align?: 'center' | 'start' }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const { flow, seats } = model;
  return (
    <ol
      aria-label={translate('Speaking order')}
      className="mw-scroll"
      style={{
        margin: 0,
        padding: '4px 8px',
        listStyle: 'none',
        display: 'flex',
        gap: 4,
        overflowX: 'auto',
        maxWidth: '100%',
        justifyContent: align === 'center' ? 'safe center' : 'flex-start',
      }}
    >
      {flow.order.map((index, position) => {
        const seat = seats[index];
        if (!seat) return null;
        const current = position === flow.turn;
        const done = position < flow.turn;
        return (
          <li
            key={index}
            aria-current={current ? 'step' : undefined}
            aria-label={`${position + 1}. ${seat.name}${done ? translate(', done') : current ? translate(', speaking') : ''}`}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: 'none', width: 64 }}
          >
            <span
              style={{
                position: 'relative',
                display: 'flex',
                borderRadius: 999,
                padding: 2,
                border: `2px solid ${current ? look.gold : 'transparent'}`,
                opacity: done ? 0.45 : 1,
              }}
            >
              <Avatar address={seat.avatar} name={seat.name} color={seat.color} size={32} />
              {done ? (
                <span
                  style={{
                    position: 'absolute',
                    right: -2,
                    bottom: -2,
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    border: `2px solid ${look.bg}`,
                    backgroundColor: look.role.civ,
                  }}
                />
              ) : null}
            </span>
            {done && (seat.clues[flow.round - 1] ?? '') !== '' ? (
              <span
                className="mw-pop"
                style={{
                  maxWidth: 64,
                  padding: '0 6px',
                  borderRadius: 999,
                  backgroundColor: withAlpha(look.gold, look.dark ? 0.2 : 0.14),
                  fontFamily: fontName.head,
                  fontSize: 12,
                  lineHeight: '18px',
                  color: look.text,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {seat.clues[flow.round - 1]}
              </span>
            ) : (
              <span
                style={{
                  fontFamily: fontName.sans,
                  fontSize: 12,
                  lineHeight: '18px',
                  color: current ? look.text : look.sub,
                  maxWidth: 64,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {seat.isMe ? translate('You') : seat.name}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function CluesStage({ model, width, height, short }: StageProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const { flow, seats } = model;
  const speaker = seats[flow.order[flow.turn] ?? -1];
  const size = short
    ? Math.round(Math.max(96, Math.min(260, height - 32, width * 0.4)))
    : Math.round(Math.max(110, Math.min(300, width * 0.62, height - 190)));
  if (!speaker) return <div />;
  const clue = speaker.clues[flow.round - 1] ?? '';
  const status = speaker.isMe
    ? model.secret?.r === 'mw'
      ? translate('You have no word. Say one that blends in.')
      : translate('Say one word about your word, out loud.')
    : !speaker.present
      ? translate('{0} left the call. Skipping in a moment.', speaker.name)
      : translate("Listen to {0}'s clue.", speaker.name);
  const spotlight = (
    <div key={flow.step} className="mw-pop" style={{ position: 'relative', display: 'flex', flex: 'none' }}>
      <div
        className="mw-spot"
        style={{
          position: 'absolute',
          inset: -size * 0.22,
          borderRadius: 999,
          background: `radial-gradient(circle, ${withAlpha(look.gold, look.dark ? 0.28 : 0.2)} 0%, ${withAlpha(look.gold, 0)} 68%)`,
          pointerEvents: 'none',
        }}
      />
      <TimerRing at={flow.at} ms={flow.ms} size={size + 20} stroke={6} color={look.gold} track={withAlpha(look.text, 0.08)}>
        <Face
          person={speaker.person}
          name={speaker.name}
          color={speaker.color}
          avatar={speaker.avatar}
          avatarSize={size >= 200 ? 128 : 64}
        />
      </TimerRing>
    </div>
  );
  const info = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: short ? 'flex-start' : 'center',
        gap: 4,
        textAlign: short ? 'left' : 'center',
        padding: short ? 0 : '0 16px',
      }}
    >
      <span style={{ fontFamily: fontName.head, fontSize: short ? 22 : 24, color: look.text }}>
        {speaker.isMe ? translate('Your turn') : speaker.name}
      </span>
      <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>{status}</span>
    </div>
  );
  const said = clue ? (
    <span
      className="mw-pop"
      style={{
        alignSelf: short ? 'flex-start' : 'center',
        padding: '6px 16px',
        borderRadius: 999,
        backgroundColor: withAlpha(look.gold, look.dark ? 0.2 : 0.14),
        color: look.text,
        fontFamily: fontName.head,
        fontSize: 18,
      }}
    >
      “{clue}”
    </span>
  ) : null;
  if (short) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 28, minWidth: 0 }}>
        {spotlight}
        <div
          style={{
            flex: '0 1 auto',
            minWidth: 0,
            maxWidth: Math.max(220, width - size - 80),
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {info}
          {said}
          <OrderStrip model={model} align="start" />
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        minHeight: 0,
      }}
    >
      {spotlight}
      {info}
      {said}
      <OrderStrip model={model} />
    </div>
  );
}

export function DiscussStage({ model, width, height, short }: StageProps): React.ReactElement {
  useLanguage();
  const alive = model.seats.filter((seat) => seat.alive);
  return (
    <SeatGrid
      seats={alive}
      width={width}
      height={height}
      short={short}
      render={(seat, size) => (
        <SeatTile
          seat={seat}
          width={size.width}
          height={size.height}
          round={model.flow.round}
          badge={seat.acked ? <Badge tone="success">{translate('Ready')}</Badge> : null}
        />
      )}
    />
  );
}

export function VoteStage({ model, actions, width, height, short }: StageProps & { actions: TableActions }): React.ReactElement {
  useLanguage();
  const { flow, seats, mySeat } = model;
  const counting = flow.phase === 'tally';
  const canVote = mySeat >= 0 && seats[mySeat]?.alive === true && !counting && model.voteReady;
  const candidates = seats.filter((seat) => flow.cand.includes(seat.index));
  return (
    <SeatGrid
      seats={candidates}
      width={width}
      height={height}
      short={short}
      render={(seat, size) => {
        const mine = seat.index === mySeat;
        const selected = model.myVote === seat.index;
        return (
          <SeatTile
            seat={seat}
            width={size.width}
            height={size.height}
            round={flow.round}
            selected={selected}
            disabled={!canVote || mine}
            dim={counting && !selected}
            label={mine ? translate('You') : selected ? translate('Your vote: {0}', seat.name) : translate('Vote for {0}', seat.name)}
            badge={selected ? <Badge tone="gold">{translate('Your vote')}</Badge> : null}
            onPress={
              canVote && !mine
                ? () => {
                    actions.onVote(seat.index);
                  }
                : undefined
            }
          />
        );
      }}
    />
  );
}

function VoterStack({ voters }: { voters: readonly (SeatView | undefined)[] }): React.ReactElement | null {
  const shown = voters.filter((voter) => voter !== undefined);
  if (shown.length === 0) return null;
  const visible = shown.slice(0, shown.length > 4 ? 3 : 4);
  const extra = shown.length - visible.length;
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {visible.map((voter, index) => (
        <span
          key={voter.index}
          className="mw-pop"
          style={{ display: 'flex', marginLeft: index === 0 ? 0 : -8, borderRadius: 999, border: '2px solid rgba(255,255,255,0.92)' }}
        >
          <Avatar address={voter.avatar} name={voter.name} color={voter.color} size={24} />
        </span>
      ))}
      {extra > 0 ? (
        <span
          className="mw-pop"
          style={{
            marginLeft: -8,
            height: 28,
            minWidth: 28,
            padding: '0 6px',
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(255,255,255,0.92)',
            color: '#111111',
            fontFamily: fontName.head,
            fontSize: 12,
          }}
        >
          +{extra}
        </span>
      ) : null}
    </div>
  );
}

function revealTitle(name: string, role: Role, isMe: boolean): string {
  const subject = isMe ? translate('You were') : translate('{0} was', name);
  if (role === 'mw') return translate('{0} Mister White!', subject);
  return role === 'uc' ? translate('{0} an Undercover!', subject) : translate('{0} a Civilian', subject);
}

function revealSubtitle(role: Role, luck: boolean): string {
  const lead = luck ? translate('Still tied, so luck decided. ') : '';
  if (role === 'mw') return translate('{0}Caught! But Mister White gets one guess at the word.', lead);
  return role === 'uc' ? translate('{0}One impostor down.', lead) : translate('{0}Ouch. An innocent civilian is out.', lead);
}

export function ResultStage({ model, width, height, short }: StageProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const { flow, seats } = model;
  const key = `${flow.g}:${flow.step}`;
  const elapsed = useElapsed(key, 30_000);
  const ballots = flow.votes.map((target, voter) => ({ voter, target })).filter((ballot) => ballot.target >= 0);
  const timeline = resultTimeline(ballots.length);
  const landed = Math.max(0, Math.min(ballots.length, Math.floor((elapsed - RESULT_INTRO_MS) / VOTE_STAGGER_MS) + 1));
  const counted = elapsed >= timeline.votesDone;
  const tie = flow.elim < 0;
  const eliminated = seats[flow.elim];
  const role = eliminated?.role ?? null;
  const flipped = !tie && elapsed >= timeline.flipAt && role !== null;
  const waiting = !tie && eliminated !== undefined && role === null && elapsed >= timeline.flipAt + 1500;

  useEffect(() => {
    if (landed > 0) playOnce(`${key}:thunk:${landed}`, 'thunk');
  }, [key, landed]);
  useEffect(() => {
    if (!counted) return;
    playOnce(`${key}:counted`, tie ? 'tie' : 'drumroll');
  }, [counted, key, tie]);
  useEffect(() => {
    if (flipped && role) playOnce(`${key}:flip`, role, 30);
  }, [flipped, key, role]);

  const shown = ballots.slice(0, landed);
  const tally = (seat: number): number => shown.filter((ballot) => ballot.target === seat).length;
  const candidates = seats.filter((seat) => flow.cand.includes(seat.index));
  const tiedNames = flow.tied.map((seat) => (seats[seat]?.isMe ? 'you' : (seats[seat]?.name ?? ''))).join(translate(' and '));
  const banner =
    counted && tie
      ? translate("It's a tie. Vote again between {0}.", tiedNames)
      : waiting && eliminated
        ? translate('Waiting for {0} card to be revealed…', eliminated.isMe ? 'your' : `${eliminated.name}’s`)
        : null;
  const reserve = banner ? (short ? 44 : 52) : 0;
  const cardWidth = short
    ? Math.round(Math.max(90, Math.min(200, (height - 12) / 1.5)))
    : Math.round(Math.max(130, Math.min(280, width * 0.42, (height - 110) / 1.5)));
  const announcement =
    flipped && eliminated && role
      ? `${revealTitle(eliminated.name, role, eliminated.isMe)} ${revealSubtitle(role, flow.luck)}`
      : (banner ?? (counted ? '' : translate('The votes are in.')));
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <Announce text={announcement} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: reserve, transition: 'bottom 240ms ease' }}>
        <SeatGrid
          seats={candidates}
          width={width}
          height={height - reserve}
          short={short}
          render={(seat, size) => {
            const count = tally(seat.index);
            const chosen = counted && (tie ? flow.tied.includes(seat.index) : seat.index === flow.elim);
            return (
              <SeatTile
                seat={seat}
                width={size.width}
                height={size.height}
                round={flow.round}
                ring={chosen ? (tie ? look.gold : look.danger) : null}
                dim={counted && !chosen}
                badge={
                  count > 0 ? (
                    <Badge key={count} tone={chosen && !tie ? 'danger' : 'light'}>
                      {count}
                    </Badge>
                  ) : null
                }
                topLeft={
                  <VoterStack voters={shown.filter((ballot) => ballot.target === seat.index).map((ballot) => seats[ballot.voter])} />
                }
              />
            );
          }}
        />
      </div>
      {banner ? (
        <div
          className="mw-rise"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: reserve,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              maxWidth: '100%',
              padding: '8px 16px',
              borderRadius: 999,
              backgroundColor: tie ? look.gold : withAlpha(look.text, 0.08),
              color: tie ? (look.dark ? '#1b1405' : '#ffffff') : look.sub,
              fontFamily: tie ? fontName.head : fontName.sans,
              fontSize: 15,
              textAlign: 'center',
            }}
          >
            {banner}
          </span>
        </div>
      ) : null}
      {flipped && eliminated && role ? (
        <div
          className="mw-fade"
          style={{
            position: 'absolute',
            top: 0,
            left: short ? -6 : -12,
            right: short ? -6 : -12,
            bottom: short ? -6 : -12,
            display: 'flex',
            flexDirection: short ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: short ? 24 : 14,
            backgroundColor: look.dark ? 'rgba(8, 10, 18, 0.9)' : 'rgba(252, 252, 253, 0.92)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            borderRadius: 20,
          }}
        >
          <div className="mw-reveal">
            <RoleCard role={role} width={cardWidth} title={ROLE_NAMES[role]} />
          </div>
          <div
            className="mw-rise"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: short ? 'flex-start' : 'center',
              gap: 4,
              textAlign: short ? 'left' : 'center',
              padding: short ? 0 : '0 16px',
              maxWidth: short ? 320 : undefined,
            }}
          >
            <span style={{ fontFamily: fontName.head, fontSize: short ? 22 : 24, color: look.role[role] }}>
              {revealTitle(eliminated.name, role, eliminated.isMe)}
            </span>
            <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>{revealSubtitle(role, flow.luck)}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function GuessStage({
  model,
  actions,
  width,
  height,
  short,
  compact,
}: StageProps & { actions: TableActions; compact: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const { flow, seats, mySeat, game } = model;
  const guesser = seats[flow.elim];
  const mine = flow.elim === mySeat;
  const [text, setText] = useState('');
  const key = `${flow.g}:${flow.step}`;
  const elapsed = useElapsed(key, SUSPENSE_MS + 1000);
  const verdictShown = flow.ok !== null;
  useEffect(() => {
    if (flow.ok === null || flow.guess === '') return;
    playOnce(`${key}:verdict`, flow.ok ? 'right' : 'wrong');
  }, [flow.ok, flow.guess, key]);
  const column = width < 560 && !short;
  const cardWidth = short
    ? Math.round(Math.max(90, Math.min(200, (height - 8) / 1.5)))
    : Math.round(Math.max(110, Math.min(220, column ? width * 0.42 : width * 0.3, (height - (mine ? 190 : 130)) / 1.5)));
  const submit = (): void => {
    const guess = text.trim();
    if (guess) actions.onGuess(guess);
  };
  const name = guesser?.isMe ? translate('You') : (guesser?.name ?? 'Mister White');
  const left = remainingCounts(
    game,
    flow.out,
    seats.map((seat) => seat.role),
  );
  const wrongLine = left.uc + left.mw > 0 ? translate('Wrong! The game goes on.') : translate('Wrong! The civilians win.');
  const verdictLine = flow.ok ? translate('Correct! Mister White wins.') : flow.checked ? wrongLine : translate('Nobody could check it, so it doesn’t count.');
  let body: React.ReactNode;
  if (flow.guess === null) {
    body = mine ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', maxWidth: 380 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>{translate('Guess the civilians’ word. Small typos are fine.')}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <TextInput
            label={translate('Your guess')}
            value={text}
            placeholder={translate('The word is…')}
            maxLength={MAX_GUESS_LENGTH}
            autoFocus={!compact}
            onChange={setText}
            onSubmit={submit}
          />
          <Button size="lg" variant="primary" pill label={translate('Guess')} disabled={text.trim() === ''} onPress={submit} />
        </div>
      </div>
    ) : (
      <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
        {name} {translate("is guessing the civilians’ word. If it's right, Mister White wins.")}
      </span>
    );
  } else if (flow.guess === '') {
    body = <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.sub }}>{translate('No guess in time.')}</span>;
  } else {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: column ? 'center' : 'flex-start' }}>
        <span
          key={verdictShown ? 'verdict' : 'guess'}
          className={verdictShown && flow.ok === false ? 'mw-shake' : verdictShown ? 'mw-pop' : 'mw-breathe'}
          style={{
            maxWidth: '100%',
            padding: '8px 18px',
            borderRadius: 999,
            fontFamily: fontName.head,
            fontSize: short ? 22 : 26,
            color: verdictShown ? '#ffffff' : look.text,
            backgroundColor: verdictShown ? (flow.ok ? look.gold : look.danger) : withAlpha(look.text, 0.08),
            overflowWrap: 'anywhere',
          }}
        >
          “{flow.guess}”
        </span>
        <span style={{ fontFamily: fontName.head, fontSize: 20, color: verdictShown ? (flow.ok ? look.gold : look.danger) : look.sub }}>
          {!verdictShown ? (elapsed < SUSPENSE_MS ? translate('Is it right?') : translate('Checking…')) : verdictLine}
        </span>
      </div>
    );
  }
  const announcement =
    flow.guess === null
      ? mine
        ? ''
        : translate('{0} is guessing the word.', name)
      : flow.guess === ''
        ? translate('No guess in time.')
        : verdictShown
          ? `${flow.guess}. ${verdictLine}`
          : translate('{0} guessed {1}.', name, flow.guess);
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: column ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: column ? 16 : short ? 24 : 32,
        textAlign: column ? 'center' : 'left',
      }}
    >
      <Announce text={announcement} />
      <div className="mw-rise" style={{ flex: 'none' }}>
        <RoleCard role="mw" width={cardWidth} title="Mister White" />
      </div>
      <div
        style={{
          flex: '0 1 auto',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: short ? 8 : 12,
          alignItems: column ? 'center' : 'flex-start',
          maxWidth: 420,
        }}
      >
        <span style={{ fontFamily: fontName.head, fontSize: column || short ? 22 : 28, color: look.text }}>
          {mine ? translate('You were caught!') : translate('{0} was Mister White', name)}
        </span>
        {body}
      </div>
    </div>
  );
}
