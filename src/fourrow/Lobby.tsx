import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import type { Participant } from '../meet/types';
import { BOT_LEVELS } from './bot';
import type { BotLevel } from './engine';
import { Disc, PersonAvatar, Pill, Segmented, useLook } from './parts';
import { playerName, scoreAfter, TIMERS, timerLabel, type Game } from './protocol';
import { sideName, type Side } from './rules';
import { roleIn, type FourRowController } from './useFourRow';

const HERO = './fourrow/hero.webp';
const TOP_BAND = 64;

const choices: { timer: number; level: BotLevel; side: Side } = { timer: 0, level: 2, side: 'a' };

function heroHeight(narrow: boolean): number {
  return narrow ? 160 : 220;
}

export function LobbySkeleton({ narrow }: { narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const block = (height: number, radius = 18): React.ReactElement => (
    <div className="pg-skeleton" style={{ height, borderRadius: radius, backgroundColor: look.panel, flex: 'none' }} />
  );
  return (
    <div role="status" aria-label={translate('Loading Four in a Row')} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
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
        {block(190)}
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
  useLanguage();
  const look = useLook();
  const record = game ? game[side] : null;
  const mine = record?.sid === me.id;
  const seatedElsewhere = game !== null && roleIn(game, me.id) !== null && !mine;
  const person = record ? personOf(record.sid) : null;
  return (
    <div
      role="group"
      aria-label={translate('{0} seat', sideName(side))}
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
        <Disc side={side} size={32} />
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
              {mine ? translate('{0} (you)', record.name) : record.name}
            </span>
          </>
        ) : (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
            {seatedElsewhere ? translate('Waiting for a player') : translate('Free seat')}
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
            label={translate('Leave seat')}
            accessibility={{ label: translate('Leave the {0} seat', sideName(side)) }}
            onPress={onLeave}
          />
        ) : !record && !seatedElsewhere ? (
          <Button size="md" variant="primary" pill label={translate('Sit here')} accessibility={{ label: translate('Sit at {0}', sideName(side)) }} onPress={onSit} />
        ) : null}
      </div>
    </div>
  );
}

function LiveRow({ game, onWatch }: { game: Game; onWatch: () => void }): React.ReactElement {
  useLanguage();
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
          {playerName(game, 'a')} {translate('vs')} {playerName(game, 'b')}
        </span>
        <span
          style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}
        >{translate('Game {0} · {1}-{2} · {3} {4}', game.n, a, b, game.moves.length, game.moves.length === 1 ? 'disc' : 'discs')}</span>
      </div>
      <Pill text={translate('Live')} tone="live" />
      <Button
        size="sm"
        variant="outline"
        color="secondary"
        pill
        label={translate('Watch')}
        accessibility={{ label: translate('Watch {0} and {1}', playerName(game, 'a'), playerName(game, 'b')) }}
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
  controller: FourRowController;
  me: Participant;
  width: number;
  onOpenGame: (gid: string) => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [timer, setTimer] = useState(choices.timer);
  const [level, setLevel] = useState<BotLevel>(choices.level);
  const [side, setSide] = useState<Side>(choices.side);
  const narrow = width < 600;
  const table = controller.openTable;
  const seated = table !== null && roleIn(table, me.id) !== null;
  const personOf = (id: string): Participant | null => controller.peopleById.get(id) ?? null;
  const live = controller.games.filter((game) => game.status === 'live' && controller.attended(game) && roleIn(game, me.id) === null);
  const others = [...controller.peopleById.values()].filter((person) => !person.isMe).length;
  const hint = seated
    ? others === 0
      ? translate('Waiting for someone to take the other seat. Invite a friend to the call.')
      : translate('Waiting for someone to take the other seat.')
    : table
      ? translate('{0} is waiting for an opponent.', table.creator.name)
      : translate('Pick a color. The game starts when both seats are taken.');
  const shownTimer = table ? table.creator.tm : timer;
  const sideOptions = (['a', 'b'] as const).map((value) => ({ value, label: sideName(value), icon: <Disc side={value} size={24} /> }));

  return (
    <div className="fr-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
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
            src={HERO}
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
              objectPosition: narrow ? '74% 50%' : '50% 52%',
              opacity: heroLoaded ? 1 : 0,
              transition: 'opacity 300ms ease',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: narrow
                ? 'linear-gradient(0deg, rgba(20, 10, 4, 0.88) 0%, rgba(20, 10, 4, 0.55) 50%, rgba(20, 10, 4, 0) 85%)'
                : 'linear-gradient(90deg, rgba(20, 10, 4, 0.82) 0%, rgba(20, 10, 4, 0.45) 50%, rgba(20, 10, 4, 0) 78%)',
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
              {translate('Four in a Row')}
            </span>
            <span
              style={{
                fontFamily: fontName.sans,
                fontSize: narrow ? 14 : 16,
                lineHeight: narrow ? '19px' : '22px',
                color: 'rgba(255, 255, 255, 0.88)',
                maxWidth: 400,
              }}
            >
              {translate('Drop your discs in turn. Line up four across, up or on a slant to win.')}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{translate('Play a friend')}</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {(['a', 'b'] as const).map((value) => (
              <SeatCard
                key={value}
                side={value}
                game={table}
                me={me}
                personOf={personOf}
                onSit={() => {
                  const gid = controller.sit(value, timer);
                  if (gid && table && gid === table.gid) onOpenGame(gid);
                }}
                onLeave={() => {
                  if (table) controller.leaveSeat(table);
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none' }}>{translate('Move timer')}</span>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              <Segmented
                label={translate('Move timer')}
                value={shownTimer}
                disabled={table !== null}
                options={TIMERS.map((value) => ({ value, label: value === 0 ? translate('Off') : `${value} s` }))}
                onChange={(next) => {
                  choices.timer = next;
                  setTimer(next);
                }}
              />
            </div>
          </div>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, lineHeight: '20px' }}>
            {table && !seated && shownTimer > 0 ? `${hint} ${timerLabel(shownTimer)}.` : hint}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: `1px solid ${look.border}` }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{translate('Play the computer')}</span>
          <Segmented
            label={translate('Computer level')}
            value={level}
            options={BOT_LEVELS.map((item) => ({ value: item.level, label: item.name }))}
            onChange={(next) => {
              choices.level = next;
              setLevel(next);
            }}
          />
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, minHeight: 20 }}>
            {BOT_LEVELS.find((item) => item.level === level)?.detail}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none' }}>{translate('I play')}</span>
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <Segmented
                label={translate('Your color')}
                value={side}
                options={sideOptions}
                onChange={(next) => {
                  choices.side = next;
                  setSide(next);
                }}
              />
            </div>
          </div>
          <Button
            size="lg"
            variant="primary"
            pill
            block
            label={translate('Play')}
            disabled={seated}
            accessibility={{ label: translate('Play the computer') }}
            onPress={() => {
              onOpenGame(controller.playBot(level, side));
            }}
          />
        </div>
        {live.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text, marginBottom: 4 }}>{translate('Live now')}</span>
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
