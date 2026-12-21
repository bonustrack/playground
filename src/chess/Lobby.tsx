import { translate, useLanguage } from '../language';
import { IconClock } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClock';
import { IconFire1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFire1';
import { IconInfinity } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconInfinity';
import { IconLightning } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLightning';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { Avatar } from '../components/Avatar';
import { ACTIVITY_NAMES, type Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { BOT_LEVELS } from './bots';
import { PersonAvatar } from './PlayerBar';
import { capturedPieceUrl } from './pieces';
import { tcCategory, tcLabel, type Game, type SeekColor, type SeekRecord, type TimeControl } from './protocol';
import { sideName } from './rules';
import { Segmented, SectionTitle, Skeleton, Toggle, type IconComponent } from './ui';
import { roleIn, type ChessController } from './useChess';

const TIME_CONTROLS: readonly (TimeControl | null)[] = [
  [60, 0],
  [120, 1],
  [180, 0],
  [180, 2],
  [300, 0],
  [300, 3],
  [600, 0],
  [600, 5],
  [900, 10],
  [1800, 0],
  null,
];

const CATEGORY_ICON: Record<ReturnType<typeof tcCategory>, IconComponent> = {
  Bullet: IconLightning,
  Blitz: IconFire1,
  Rapid: IconClock,
  Unlimited: IconInfinity,
};

export type PlayMode = 'friend' | 'computer';

const choices = { tc: 4, color: 'r' as SeekColor, level: 3, hints: true };

function KingIcon({ color }: { color: SeekColor }): React.ReactElement {
  const dark = useKitScheme() === 'dark';
  const image = (side: 'w' | 'b', clip?: string): React.ReactElement => (
    <img
      src={capturedPieceUrl(side, 'k', dark)}
      alt=""
      width={32}
      height={32}
      draggable={false}
      style={{ position: 'absolute', inset: 0, margin: -4, width: 32, height: 32, clipPath: clip }}
    />
  );
  return (
    <div style={{ position: 'relative', width: 24, height: 24, flex: 'none' }}>
      {color === 'r' ? (
        <>
          {image('w', 'inset(0 50% 0 0)')}
          {image('b', 'inset(0 0 0 50%)')}
        </>
      ) : (
        image(color)
      )}
    </div>
  );
}

function colorLabel(color: SeekColor): string {
  return color === 'r' ? translate('Random') : sideName(color);
}

function TimeControlPicker({ value, onChange }: { value: number; onChange: (index: number) => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const categories = ['Bullet', 'Blitz', 'Rapid', 'Unlimited'] as const;
  return (
    <div role="radiogroup" aria-label={translate('Time control')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {categories.map((category) => {
        const options = TIME_CONTROLS.map((tc, index) => ({ tc, index })).filter((option) => tcCategory(option.tc) === category);
        return (
          <div key={category} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: palette.sub }}>
              <Glyph icon={CATEGORY_ICON[category]} size={ICON_SIZE} color={palette.sub} />
              <span style={{ fontFamily: fontName.sans, fontSize: 13 }}>{category === 'Unlimited' ? translate('Casual') : translate(category)}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {options.map((option) => {
                const selected = option.index === value;
                return (
                  <button
                    key={option.index}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={tcLabel(option.tc)}
                    className="pg-chess-press pg-chess-chip"
                    onClick={() => {
                      onChange(option.index);
                    }}
                    style={{
                      height: 40,
                      gridColumn: option.tc === null ? 'span 2' : undefined,
                      border: 'none',
                      borderRadius: 10,
                      cursor: 'pointer',
                      backgroundColor: selected ? palette.link : palette.inputBg,
                      color: selected ? palette.bg : palette.link,
                      fontFamily: fontName.head,
                      fontSize: 15,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tcLabel(option.tc)}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PersonRow({
  person,
  status,
  action,
}: {
  person: { name: string; color: string; avatar: string };
  status: string;
  action: React.ReactNode;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '4px 4px 4px 6px', borderRadius: 12 }}>
      <Avatar address={person.avatar} name={person.name} color={person.color} size={32} />
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {person.name}
        </span>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {status}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6, flex: 'none' }}>{action}</div>
    </div>
  );
}

function seekSummary(seek: SeekRecord, forMe: boolean): string {
  const color = seek.side === 'r' ? translate('random colors') : forMe ? translate('you play {0}', sideName(seek.side === 'w' ? 'b' : 'w').toLowerCase()) : translate('{0} plays {1}', seek.name, sideName(seek.side).toLowerCase());
  return `${tcLabel(seek.tc)} · ${color}`;
}

export function Challenges({ controller, onOpenGame }: { controller: ChessController; onOpenGame: (gid: string) => void }): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  if (controller.incoming.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {controller.incoming.map((seek) => (
        <div key={seek.id} className="pg-chess-rise" style={{ borderRadius: 14, padding: 6, backgroundColor: withAlpha('#1f9d57', 0.1) }}>
          <PersonRow
            person={seek}
            status={translate('Challenges you · {0}', seekSummary(seek, true))}
            action={
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  color="secondary"
                  pill
                  label={translate('Decline')}
                  onPress={() => {
                    controller.declineSeek(seek);
                  }}
                />
                <Button
                  size="sm"
                  variant="primary"
                  pill
                  label={translate('Accept')}
                  onPress={() => {
                    onOpenGame(controller.acceptSeek(seek));
                  }}
                />
              </>
            }
          />
        </div>
      ))}
      <div style={{ height: 1, backgroundColor: palette.border, margin: '4px 0' }} />
    </div>
  );
}

export function IncomingCard({ controller, onOpenGame }: { controller: ChessController; onOpenGame: (gid: string) => void }): React.ReactElement | null {
  useLanguage();
  const palette = useKitPalette();
  const seek = controller.incoming[0];
  if (!seek) return null;
  return (
    <div
      role="alertdialog"
      aria-label={translate('{0} challenges you', seek.name)}
      className="pg-chess-rise"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        borderRadius: 18,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <PersonAvatar name={seek.name} color={seek.color} avatar={seek.avatar} kind="person" size={32} />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 16, color: palette.link }}>{seek.name} {translate('challenges you')}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{seekSummary(seek, true)}</span>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <Button
          size="lg"
          variant="outline"
          color="secondary"
          pill
          block
          label={translate('Decline')}
          onPress={() => {
            controller.declineSeek(seek);
          }}
        />
        <Button
          size="lg"
          variant="primary"
          pill
          block
          label={translate('Accept')}
          onPress={() => {
            onOpenGame(controller.acceptSeek(seek));
          }}
        />
      </div>
    </div>
  );
}

export interface PlayPanelProps {
  controller: ChessController;
  me: Participant;
  people: readonly Participant[];
  compact: boolean;
  mode: PlayMode;
  onModeChange: (mode: PlayMode) => void;
  onOpenGame: (gid: string) => void;
}

export function PlayPanel({ controller, people, compact, mode, onModeChange, onOpenGame }: PlayPanelProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const [tcIndex, setTcIndex] = useState(choices.tc);
  const [color, setColor] = useState<SeekColor>(choices.color);
  const [level, setLevel] = useState(choices.level);
  const [hints, setHints] = useState(choices.hints);
  const tc = TIME_CONTROLS[tcIndex] ?? null;
  const others = people.filter((person) => !person.isMe);
  const seek = controller.mySeek;
  const busyIn = (personId: string): Game | undefined => controller.games.find((game) => game.status === 'live' && roleIn(game, personId) !== null);
  const challenging = (personId: string): string | null => {
    const seek = controller.othersChallenges.find((item) => item.sid === personId);
    if (!seek) return null;
    const target = people.find((person) => person.id === seek.to);
    return target ? translate('Challenging {0}', target.name) : null;
  };

  const colorOptions = (['w', 'r', 'b'] as const).map((value) => ({ value, label: colorLabel(value), icon: <KingIcon color={value} /> }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Segmented
        label={translate('Opponent')}
        value={mode}
        large
        options={[
          { value: 'friend', label: translate('Play a friend') },
          { value: 'computer', label: translate('Computer') },
        ]}
        onChange={onModeChange}
      />
      {mode === 'friend' ? (
        <>
          <TimeControlPicker
            value={tcIndex}
            onChange={(index) => {
              choices.tc = index;
              setTcIndex(index);
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SectionTitle text={translate('I play')} />
            <Segmented
              label={translate('Your color')}
              value={color}
              options={colorOptions}
              onChange={(next) => {
                choices.color = next;
                setColor(next);
              }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <SectionTitle text={translate('Challenge someone in the call')} />
            {others.length === 0 ? (
              <div style={{ padding: '10px 6px', fontFamily: fontName.sans, fontSize: 14, color: palette.sub, lineHeight: '20px' }}>
                {translate('Nobody else is here yet. Invite a friend to the call, or play the computer.')}
              </div>
            ) : null}
            {others.map((person) => {
              const waiting = seek?.to === person.id;
              const playing = busyIn(person.id);
              const status = waiting
                ? person.activity === 'chess'
                  ? translate('Waiting for them to accept')
                  : translate('They will see it when they open Chess')
                : playing
                  ? playing.bot
                    ? translate('Playing the computer')
                    : translate('Playing a game')
                  : (challenging(person.id) ??
                    (person.activity === 'chess' ? translate('Here in Chess') : person.activity ? translate('In {0}', ACTIVITY_NAMES[person.activity]) : translate('In the call')));
              return (
                <PersonRow
                  key={person.id}
                  person={person}
                  status={status}
                  action={
                    waiting ? (
                      <Button size="sm" variant="ghost" color="secondary" pill label={translate('Cancel')} onPress={controller.cancelSeek} />
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        color="secondary"
                        pill
                        label={translate('Challenge')}
                        accessibility={{ label: translate('Challenge {0}', person.name) }}
                        onPress={() => {
                          controller.createSeek(tc, color, person.id);
                        }}
                      />
                    )
                  }
                />
              );
            })}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {seek && seek.to === '' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, backgroundColor: palette.inputBg }}>
                <span className="pg-chess-live-dot" style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: '#1f9d57', flex: 'none' }} />
                <span style={{ flex: 1, fontFamily: fontName.sans, fontSize: 14, color: palette.link }}>
                  {translate('Open challenge,')} {tcLabel(seek.tc)}{translate('. Anyone can accept')}
                </span>
                <Button size="sm" variant="ghost" color="secondary" pill label={translate('Cancel')} onPress={controller.cancelSeek} />
              </div>
            ) : (
              <Button
                size="lg"
                variant="primary"
                pill
                block
                label={translate('Create an open challenge')}
                onPress={() => {
                  controller.createSeek(tc, color, '');
                }}
              />
            )}
          </div>
          {controller.openSeeks.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <SectionTitle text={translate('Open challenges')} />
              {controller.openSeeks.map((open) => (
                <PersonRow
                  key={open.id}
                  person={open}
                  status={seekSummary(open, true)}
                  action={
                    <Button
                      size="sm"
                      variant="primary"
                      pill
                      label={translate('Accept')}
                      accessibility={{ label: translate("Accept {0}'s challenge", open.name) }}
                      onPress={() => {
                        onOpenGame(controller.acceptSeek(open));
                      }}
                    />
                  }
                />
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div role="radiogroup" aria-label={translate('Computer level')} style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
            {BOT_LEVELS.map((bot) => {
              const selected = bot.level === level;
              return (
                <button
                  key={bot.level}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={translate('Level {0}, {1}, about {2}', bot.level, bot.name, bot.elo)}
                  className="pg-chess-press pg-chess-chip"
                  onClick={() => {
                    choices.level = bot.level;
                    setLevel(bot.level);
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    padding: '10px 12px',
                    border: 'none',
                    borderRadius: 12,
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: selected ? palette.link : palette.inputBg,
                    color: selected ? palette.bg : palette.link,
                  }}
                >
                  <span style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontFamily: fontName.head, fontSize: 15 }}>{bot.name}</span>
                    <span style={{ fontFamily: fontName.sans, fontSize: 13, opacity: 0.7 }}>{bot.level}</span>
                  </span>
                  <span style={{ fontFamily: fontName.sans, fontSize: 13, opacity: 0.7 }}>{translate('About')} {bot.elo}</span>
                </button>
              );
            })}
          </div>
          <div style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub, lineHeight: '20px', minHeight: 20 }}>
            {BOT_LEVELS.find((bot) => bot.level === level)?.detail}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SectionTitle text={translate('I play')} />
            <Segmented
              label={translate('Your color')}
              value={color}
              options={colorOptions}
              onChange={(next) => {
                choices.color = next;
                setColor(next);
              }}
            />
          </div>
          <div style={{ margin: '0 -12px' }}>
            <Toggle
              label={translate('Hints and takebacks')}
              on={hints}
              onChange={(next) => {
                choices.hints = next;
                setHints(next);
              }}
            />
          </div>
          <Button
            size="lg"
            variant="primary"
            pill
            block
            label={translate('Play')}
            accessibility={{ label: translate('Play the computer') }}
            onPress={() => {
              onOpenGame(controller.playBot(level, color, hints));
            }}
          />
        </>
      )}
    </div>
  );
}

function gameStatus(game: Game): string {
  if (game.status === 'pending') return translate('{0} · Starting', tcLabel(game.tc));
  if (game.status === 'over') {
    const result = game.result;
    const score = !result || result.reason === 'abort' ? translate('Aborted') : result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '½-½';
    return translate('{0} · {1} moves', score, Math.ceil(game.moves.length / 2));
  }
  return translate('{0} · Move {1}', game.bot ? translate('Computer') : tcLabel(game.tc), Math.floor(game.moves.length / 2) + 1);
}

export function GamesPanel({
  controller,
  focusGid,
  onOpenGame,
}: {
  controller: ChessController;
  focusGid: string | null;
  onOpenGame: (gid: string) => void;
}): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const live = controller.games.filter((game) => game.status !== 'over' && controller.attended(game));
  const finished = controller.games.filter((game) => game.status === 'over' && game.result?.reason !== 'abort').slice(0, 12);
  const row = (game: Game): React.ReactElement => {
    const white = game.w ?? game.creator;
    const black = game.b ?? game.creator;
    const selected = game.gid === focusGid;
    return (
      <button
        key={game.gid}
        type="button"
        className="pg-chess-row"
        aria-label={translate('{0} versus {1}', game.w?.name ?? translate('White'), game.b?.name ?? translate('Black'))}
        onClick={() => {
          onOpenGame(game.gid);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          padding: '8px 10px',
          border: 'none',
          borderRadius: 12,
          cursor: 'pointer',
          textAlign: 'left',
          backgroundColor: selected ? withAlpha(palette.link, 0.08) : 'transparent',
        }}
      >
        <div style={{ display: 'flex', flex: 'none' }}>
          <PersonAvatar name={game.w?.name ?? translate('White')} color={white.color} avatar={white.avatar} kind={game.w?.bot ? 'bot' : 'person'} size={32} />
          <div style={{ marginLeft: -10, borderRadius: 999, border: `2px solid ${palette.bg}`, display: 'flex' }}>
            <PersonAvatar name={game.b?.name ?? translate('Black')} color={black.color} avatar={black.avatar} kind={game.b?.bot ? 'bot' : 'person'} size={32} />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
          <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {game.w?.name ?? (game.creator.s === 'w' ? game.creator.name : game.creator.vsName)} {translate('vs')}{' '}
            {game.b?.name ?? (game.creator.s === 'b' ? game.creator.name : game.creator.vsName)}
          </span>
          <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{gameStatus(game)}</span>
        </div>
        {game.status === 'live' ? (
          <span className="pg-chess-live-dot" style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: '#d6453d', flex: 'none' }} />
        ) : null}
      </button>
    );
  };
  if (!controller.settled) {
    return (
      <div role="status" aria-label={translate('Loading games')} style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '6px 10px' }}>
        {[0, 1, 2].map((index) => (
          <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Skeleton width={54} height={32} radius={999} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
              <Skeleton width="70%" height={14} />
              <Skeleton width="40%" height={12} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <SectionTitle text={translate('Live now')} />
        {live.length === 0 ? (
          <div style={{ padding: '8px 0', fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{translate('No games are being played right now.')}</div>
        ) : (
          live.map(row)
        )}
      </div>
      {finished.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <SectionTitle text={translate('Finished')} />
          {finished.map(row)}
        </div>
      ) : null}
    </div>
  );
}
