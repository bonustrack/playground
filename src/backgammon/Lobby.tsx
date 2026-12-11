import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import type { Participant } from '../meet/types';
import { BOT_LEVELS } from './bot';
import type { BotLevel } from './engine';
import { ART, Checker, PersonAvatar, Pill, Segmented, useLook } from './parts';
import { MATCHES, gameLabel, playerName, scoreAfter, type Game } from './protocol';
import { VARIANTS, sideName, variantName, type Side, type Variant } from './rules';
import { roleIn, type BackgammonController } from './useBackgammon';

const TOP_BAND = 64;
const VARIANT_KEY = 'backgammon.variant';
const VARIANT_HINTS: Record<Variant, string> = {
  short: 'Short: the classic game with hitting and the doubling cube',
  long: 'Long: everyone starts on one point, no hitting, no cube',
};

const choices: { ml: number; level: BotLevel; side: Side } = { ml: 3, level: 2, side: 'a' };

function heroHeight(narrow: boolean): number {
  return narrow ? 160 : 220;
}

const matchOptions = MATCHES.map((value) => ({ value, label: value === 0 ? 'Money' : value === 1 ? '1 pt' : `${value} pts` }));
const variantOptions = VARIANTS.map((value) => ({ value, label: variantName(value) }));

function loadVariant(): Variant {
  try {
    return localStorage.getItem(VARIANT_KEY) === 'long' ? 'long' : 'short';
  } catch {
    return 'short';
  }
}

function VariantRow({
  value,
  disabled = false,
  onChange,
}: {
  value: Variant;
  disabled?: boolean;
  onChange: (next: Variant) => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none', minWidth: 48 }}>Game</span>
        <div style={{ flex: '1 1 280px', minWidth: 0 }}>
          <Segmented label="Game" value={value} disabled={disabled} options={variantOptions} onChange={onChange} />
        </div>
      </div>
      <span style={{ fontFamily: fontName.sans, fontSize: 13, lineHeight: '18px', color: look.sub }}>{VARIANT_HINTS[value]}</span>
    </div>
  );
}

export function LobbySkeleton({ narrow }: { narrow: boolean }): React.ReactElement {
  const look = useLook();
  const block = (height: number, radius = 18): React.ReactElement => (
    <div className="pg-skeleton" style={{ height, borderRadius: radius, backgroundColor: look.panel, flex: 'none' }} />
  );
  return (
    <div role="status" aria-label="Loading Backgammon" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div
        style={{
          maxWidth: 760,
          margin: '0 auto',
          padding: narrow ? `${TOP_BAND}px 12px 16px` : `${TOP_BAND}px 20px 20px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {block(heroHeight(narrow), 20)}
        <div className="pg-skeleton" style={{ width: 120, height: 18, borderRadius: 9, backgroundColor: look.border }} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {block(156)}
          {block(156)}
        </div>
        {block(44, 999)}
        {block(240)}
      </div>
    </div>
  );
}

function SeatCard({
  side,
  game,
  me,
  personOf,
  onSit,
  onLeave,
}: {
  side: Side;
  game: Game | null;
  me: Participant;
  personOf: (id: string) => Participant | null;
  onSit: () => void;
  onLeave: () => void;
}): React.ReactElement {
  const look = useLook();
  const record = game ? game[side] : null;
  const mine = record?.sid === me.id;
  const seatedElsewhere = game !== null && roleIn(game, me.id) !== null && !mine;
  const person = record ? personOf(record.sid) : null;
  return (
    <div
      role="group"
      aria-label={`${sideName(side)} seat`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: '16px 12px 14px',
        borderRadius: 18,
        backgroundColor: mine ? withAlpha(look.good, 0.1) : look.panel,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Checker side={side} size={32} />
        <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>{sideName(side)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 32, maxWidth: '100%' }}>
        {record ? (
          <>
            <PersonAvatar name={record.name} color={record.color} avatar={person?.avatar ?? record.avatar} kind="person" size={32} />
            <span
              style={{
                fontFamily: fontName.sans,
                fontSize: 14,
                color: look.text,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {mine ? `${record.name} (you)` : record.name}
            </span>
          </>
        ) : (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
            {seatedElsewhere ? 'Waiting for a player' : 'Free seat'}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', minHeight: 40 }}>
        {mine ? (
          <Button
            size="md"
            variant="outline"
            color="secondary"
            pill
            label="Leave seat"
            accessibility={{ label: `Leave the ${sideName(side)} seat` }}
            onPress={onLeave}
          />
        ) : !record && !seatedElsewhere ? (
          <Button size="md" variant="primary" pill label="Sit here" accessibility={{ label: `Sit at ${sideName(side)}` }} onPress={onSit} />
        ) : null}
      </div>
    </div>
  );
}

function LiveRow({ game, onWatch }: { game: Game; onWatch: () => void }): React.ReactElement {
  const look = useLook();
  const [a, b] = scoreAfter(game);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px 8px 8px', borderRadius: 14 }}>
      <div style={{ display: 'flex', flex: 'none' }}>
        {(['a', 'b'] as const).map((side, index) => {
          const record = game[side];
          return (
            <div
              key={side}
              style={{
                marginLeft: index === 0 ? 0 : -10,
                borderRadius: 999,
                border: index === 0 ? 'none' : `2px solid ${look.bg}`,
                display: 'flex',
              }}
            >
              <PersonAvatar
                name={record?.name ?? sideName(side)}
                color={record?.color ?? '#888888'}
                avatar={record?.avatar ?? ''}
                kind={record?.bot ? 'bot' : 'person'}
                size={32}
              />
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <span
          style={{
            fontFamily: fontName.head,
            fontSize: 15,
            color: look.text,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {playerName(game, 'a')} vs {playerName(game, 'b')}
        </span>
        <span
          style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}
        >{`${gameLabel(game.variant, game.ml)} · ${a}-${b} · ${game.logs.length} ${game.logs.length === 1 ? 'turn' : 'turns'}`}</span>
      </div>
      <Pill text="Live" tone="live" />
      <Button
        size="sm"
        variant="outline"
        color="secondary"
        pill
        label="Watch"
        accessibility={{ label: `Watch ${playerName(game, 'a')} and ${playerName(game, 'b')}` }}
        onPress={onWatch}
      />
    </div>
  );
}

export function Lobby({
  controller,
  me,
  width,
  onOpenGame,
}: {
  controller: BackgammonController;
  me: Participant;
  width: number;
  onOpenGame: (gid: string) => void;
}): React.ReactElement {
  const look = useLook();
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [ml, setMl] = useState(choices.ml);
  const [level, setLevel] = useState<BotLevel>(choices.level);
  const [side, setSide] = useState<Side>(choices.side);
  const [variant, setVariant] = useState<Variant>(loadVariant);
  const narrow = width < 600;
  const table = controller.openTable;
  const seated = table !== null && roleIn(table, me.id) !== null;
  const personOf = (id: string): Participant | null => controller.peopleById.get(id) ?? null;
  const live = controller.games.filter((game) => game.status === 'live' && controller.attended(game) && roleIn(game, me.id) === null);
  const others = [...controller.peopleById.values()].filter((person) => !person.isMe).length;
  const shownMl = table ? table.creator.ml : ml;
  const shownVariant = table ? table.variant : variant;
  const hint = seated
    ? others === 0
      ? 'Waiting for someone to take the other seat. Invite a friend to the call.'
      : 'Waiting for someone to take the other seat.'
    : table
      ? `${table.creator.name} is waiting for an opponent. ${gameLabel(shownVariant, shownMl)}.`
      : 'Pick a color. The game starts when both seats are taken.';
  const pickMl = (next: number): void => {
    choices.ml = next;
    setMl(next);
  };
  const pickVariant = (next: Variant): void => {
    setVariant(next);
    try {
      localStorage.setItem(VARIANT_KEY, next);
    } catch {
      return;
    }
  };
  const sideOptions = (['a', 'b'] as const).map((value) => ({ value, label: sideName(value), icon: <Checker side={value} size={24} /> }));

  return (
    <div className="bg-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
      <div
        style={{
          maxWidth: 760,
          margin: '0 auto',
          padding: narrow ? `${TOP_BAND}px 12px 20px` : `${TOP_BAND}px 20px 24px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div
          style={{
            position: 'relative',
            height: heroHeight(narrow),
            borderRadius: 20,
            overflow: 'hidden',
            backgroundColor: look.panel,
            flex: 'none',
          }}
        >
          {!heroLoaded ? <div className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.panel }} /> : null}
          <img
            src={ART.hero}
            alt=""
            draggable={false}
            onLoad={() => {
              setHeroLoaded(true);
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: narrow ? '62% 50%' : '50% 55%',
              opacity: heroLoaded ? 1 : 0,
              transition: 'opacity 300ms ease',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: narrow
                ? 'linear-gradient(0deg, rgba(14, 10, 6, 0.9) 0%, rgba(14, 10, 6, 0.55) 50%, rgba(14, 10, 6, 0) 85%)'
                : 'linear-gradient(90deg, rgba(14, 10, 6, 0.84) 0%, rgba(14, 10, 6, 0.48) 50%, rgba(14, 10, 6, 0) 78%)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: narrow ? 16 : 26,
              bottom: narrow ? 16 : 24,
              right: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <span style={{ fontFamily: fontName.head, fontSize: narrow ? 28 : 38, lineHeight: narrow ? '32px' : '42px', color: '#ffffff' }}>
              Backgammon
            </span>
            <span
              style={{
                fontFamily: fontName.sans,
                fontSize: narrow ? 14 : 16,
                lineHeight: narrow ? '19px' : '22px',
                color: 'rgba(255, 255, 255, 0.88)',
                maxWidth: 420,
              }}
            >
              Race your fifteen checkers home and bear them off first. Hit, block and double to win bigger.
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>Play a friend</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {(['a', 'b'] as const).map((value) => (
              <SeatCard
                key={value}
                side={value}
                game={table}
                me={me}
                personOf={personOf}
                onSit={() => {
                  const gid = controller.sit(value, ml, variant);
                  if (gid && table && gid === table.gid) onOpenGame(gid);
                }}
                onLeave={() => {
                  if (table) controller.leaveSeat(table);
                }}
              />
            ))}
          </div>
          <VariantRow value={shownVariant} disabled={table !== null} onChange={pickVariant} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none', minWidth: 48 }}>Match</span>
            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <Segmented label="Match length" value={shownMl} disabled={table !== null} options={matchOptions} onChange={pickMl} />
            </div>
          </div>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, lineHeight: '20px' }}>{hint}</span>
        </div>
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: `1px solid ${look.border}` }}
        >
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>Play the computer</span>
          <Segmented
            label="Computer level"
            value={level}
            options={BOT_LEVELS.map((item) => ({ value: item.level, label: item.name }))}
            onChange={(next) => {
              choices.level = next;
              setLevel(next);
            }}
          />
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, minHeight: 20 }}>
            {BOT_LEVELS.find((item) => item.level === level)?.[variant === 'long' ? 'long' : 'detail']}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none', minWidth: 48 }}>I play</span>
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <Segmented
                label="Your color"
                value={side}
                options={sideOptions}
                onChange={(next) => {
                  choices.side = next;
                  setSide(next);
                }}
              />
            </div>
          </div>
          <VariantRow value={variant} onChange={pickVariant} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none', minWidth: 48 }}>Match</span>
            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <Segmented label="Match length against the computer" value={ml} options={matchOptions} onChange={pickMl} />
            </div>
          </div>
          <Button
            size="lg"
            variant="primary"
            pill
            block
            label="Play"
            disabled={seated}
            accessibility={{ label: 'Play the computer' }}
            onPress={() => {
              onOpenGame(controller.playBot(level, side, ml, variant));
            }}
          />
        </div>
        {live.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text, marginBottom: 4 }}>Live now</span>
            {live.map((game) => (
              <LiveRow
                key={game.gid}
                game={game}
                onWatch={() => {
                  onOpenGame(game.gid);
                }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
