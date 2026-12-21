import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconPlusSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusSmall';
import { IconRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconRobot';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { FLAT_MENU } from '../components/Select';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { BOT_LEVELS, BOT_PROFILES } from './bots';
import { TOP_BAND } from './layout';
import { Card, Chip, HandArt, TABLE_ART, useLook } from './parts';
import { MAX_PLAYERS, MIN_PLAYERS, type BotLevel, type Settings } from './rules';
import { settingsSummary } from './Sheets';
import type { LobbyPlayer } from './useBataille';

function heroHeight(narrow: boolean, short: boolean, height: number): number {
  if (short) return 132;
  return narrow ? 190 : Math.round(Math.min(280, Math.max(210, height * 0.34)));
}

export function LobbySkeleton({ narrow, short }: { narrow: boolean; short: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div
      role="status"
      aria-label={translate('Loading Bataille corse')}
      style={{
        position: 'absolute',
        inset: 0,
        padding: narrow ? `${TOP_BAND}px 12px 12px` : `${TOP_BAND}px 20px 16px`,
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}
    >
      <div
        className="pg-skeleton"
        style={{ height: heroHeight(narrow, short, 0), borderRadius: 20, backgroundColor: look.panel, flex: 'none' }}
      />
      <div className="pg-skeleton" style={{ width: 120, height: 18, borderRadius: 9, backgroundColor: look.border }} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 128}px, 1fr))`, gap: 10 }}>
        {[0, 1, 2].map((index) => (
          <div key={index} className="pg-skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
    </div>
  );
}

function Hero({ height, narrow, short }: { height: number; narrow: boolean; short: boolean }): React.ReactElement {
  useLanguage();
  const card = short ? 54 : narrow ? 62 : 86;
  const fan = [
    { card: 46, x: 0, y: 10, r: -18 },
    { card: 18, x: card * 0.5, y: -4, r: -3 },
    { card: 5, x: card * 0.98, y: 6, r: 14 },
  ];
  return (
    <div style={{ position: 'relative', height, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0d3d22', flex: 'none' }}>
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: '-40% -10%',
          backgroundImage: `url(${TABLE_ART})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(90deg, rgba(4,22,12,0.86) 0%, rgba(4,22,12,0.5) 45%, rgba(4,22,12,0) 78%)',
        }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute',
          right: narrow ? 14 : '9%',
          top: '50%',
          width: card * 2.2,
          height: card * 1.6,
          transform: 'translateY(-46%)',
        }}
      >
        {fan.map((entry) => (
          <div key={entry.card} style={{ position: 'absolute', left: entry.x, top: entry.y, transform: `rotate(${entry.r}deg)` }}>
            <Card card={entry.card} width={card} />
          </div>
        ))}
        <div style={{ position: 'absolute', left: card * 0.72, top: card * 0.62, transform: 'rotate(-28deg)' }}>
          <HandArt color="#e0703a" width={card * 1.1} />
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          left: narrow || short ? 18 : 28,
          right: narrow ? '44%' : '42%',
          bottom: short ? 14 : narrow ? 16 : 26,
          color: '#ffffff',
        }}
      >
        <div style={{ fontFamily: fontName.head, fontSize: short ? 26 : narrow ? 28 : 40, lineHeight: 1.02, letterSpacing: -0.5 }}>
          Bataille corse
        </div>
        <div
          style={{
            marginTop: 8,
            fontFamily: fontName.sans,
            fontSize: short || narrow ? 14 : 17,
            lineHeight: 1.3,
            color: 'rgba(255,255,255,0.84)',
            maxWidth: 420,
          }}
        >
          {short
            ? translate('Spot the double, slap first.')
            : translate('Flip in turn. Spot a double or a sandwich and slap the pile first. Win every card to win.')}
        </div>
      </div>
    </div>
  );
}

function Tile({ player, onRemove }: { player: LobbyPlayer; onRemove: (() => void) | null }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div
      role="listitem"
      aria-label={player.isMe ? translate('{0} (you)', player.name) : player.bot ? translate('{0}, {1} bot', player.name, BOT_PROFILES[player.bot].name) : player.name}
      className="bc-rise"
      style={{
        position: 'relative',
        aspectRatio: '1 / 1',
        borderRadius: 16,
        backgroundColor: withAlpha(player.color, look.dark ? 0.2 : 0.14),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        padding: 8,
      }}
    >
      <Avatar address={player.avatar} name={player.name} color={player.color} size={64} />
      <span
        style={{
          maxWidth: '100%',
          fontFamily: fontName.head,
          fontSize: 15,
          color: look.text,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {player.isMe ? translate('{0} (you)', player.name) : player.name}
      </span>
      {player.bot ? (
        <span
          style={{ marginTop: -8, display: 'flex', alignItems: 'center', gap: 4, fontFamily: fontName.sans, fontSize: 14, color: look.sub }}
        >
          <Glyph icon={IconRobot} size={ICON_SIZE} color={look.sub} />
          {BOT_PROFILES[player.bot].name} {translate('bot')}
        </span>
      ) : null}
      {onRemove ? (
        <span style={{ position: 'absolute', right: 4, top: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            uniform
            pill
            accessibility={{ label: translate('Remove {0}', player.name) }}
            onPress={onRemove}
          >
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={look.sub} />
          </Button>
        </span>
      ) : null}
    </div>
  );
}

function AddTile({
  label,
  icon,
  disabled,
  onPress,
  expanded,
}: {
  label: string;
  icon: typeof IconPlusSmall;
  disabled: boolean;
  onPress: () => void;
  expanded?: boolean;
}): React.ReactElement {
  const look = useLook();
  return (
    <button
      type="button"
      className="bc-press"
      aria-label={label}
      aria-haspopup={expanded === undefined ? undefined : 'menu'}
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onPress}
      style={{
        width: '100%',
        aspectRatio: '1 / 1',
        borderRadius: 16,
        border: `2px dashed ${withAlpha(look.text, 0.18)}`,
        backgroundColor: expanded ? withAlpha(look.text, 0.05) : 'transparent',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        color: look.text,
        fontFamily: fontName.head,
        fontSize: 15,
      }}
    >
      <span
        style={{
          width: 40,
          height: 40,
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: withAlpha(look.text, 0.06),
        }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={look.text} />
      </span>
      {label}
    </button>
  );
}

function BotMenu({ disabled, onAdd }: { disabled: boolean; onAdd: (level: BotLevel) => void }): React.ReactElement {
  useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <AddTile
        label={translate('Add a bot')}
        icon={IconRobot}
        disabled={disabled}
        expanded={open}
        onPress={() => {
          setOpen((current) => !current);
        }}
      />
      {open ? (
        <div
          role="menu"
          aria-label={translate('Add a bot')}
          style={{ position: 'absolute', top: '100%', left: 0, marginTop: 8, zIndex: 40, display: 'flex', minWidth: 240 }}
        >
          <DropdownMenu style={FLAT_MENU}>
            {BOT_LEVELS.map((level) => (
              <DropdownMenuItem
                key={level}
                label={`${BOT_PROFILES[level].name}: ${BOT_PROFILES[level].detail.toLowerCase()}`}
                onPress={() => {
                  setOpen(false);
                  onAdd(level);
                }}
              />
            ))}
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  );
}

export interface LobbyProps {
  players: readonly LobbyPlayer[];
  watchers: readonly Participant[];
  joined: boolean;
  canStart: boolean;
  settings: Settings;
  width: number;
  height: number;
  onJoin: () => void;
  onLeave: () => void;
  onAddBot: (level: BotLevel) => void;
  onRemoveBot: (name: string) => void;
  onStart: () => void;
  onSettings: () => void;
}

export function Lobby(props: LobbyProps): React.ReactElement {
  useLanguage();
  const { players, watchers, joined, canStart, settings, width, height } = props;
  const look = useLook();
  const narrow = width < 600;
  const short = height < 520;
  const full = players.length >= MAX_PLAYERS;
  const humans = players.filter((player) => player.bot === 0).length;
  const hint = !joined
    ? translate('Join to play, or just watch.')
    : players.length < MIN_PLAYERS
      ? translate('Waiting for one more player. Add a bot to play now.')
      : translate('{0} players in. Anyone can start.', players.length);
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: TOP_BAND, flex: 'none' }} />
      <div className="bc-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : '0 20px 24px' }}>
        <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: narrow || short ? 18 : 24 }}>
          <Hero height={heroHeight(narrow, short, height)} narrow={narrow} short={short} />
          <section aria-label={translate('Players')} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Players')}</span>
              <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
                {players.length} {translate('of')} {MAX_PLAYERS}
              </span>
            </div>
            <div
              role="list"
              style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 100 : 128}px, 1fr))`, gap: 10 }}
            >
              {players.map((player) => (
                <Tile
                  key={player.key}
                  player={player}
                  onRemove={
                    player.bot && joined
                      ? () => {
                          props.onRemoveBot(player.name);
                        }
                      : null
                  }
                />
              ))}
              {joined ? null : <AddTile label={translate('Join')} icon={IconPlusSmall} disabled={full} onPress={props.onJoin} />}
              {joined && !full ? <BotMenu disabled={full} onAdd={props.onAddBot} /> : null}
            </div>
            {watchers.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex' }}>
                  {watchers.slice(0, 5).map((person, index) => (
                    <span
                      key={person.id}
                      style={{ marginLeft: index === 0 ? 0 : -6, borderRadius: 999, border: `2px solid ${look.bg}`, display: 'flex' }}
                    >
                      <Avatar address={person.avatar} name={person.name} color={person.color} size={24} />
                    </span>
                  ))}
                </div>
                <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
                  {watchers.length === 1 ? translate('{0} is watching', watchers[0]?.name ?? '') : translate('{0} people are watching', watchers.length)}
                </span>
              </div>
            ) : null}
          </section>
          <section aria-label={translate('Table rules')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1, fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Table rules')}</span>
              {joined ? (
                <Button
                  size="sm"
                  variant="soft"
                  color="secondary"
                  pill
                  label={translate('Change')}
                  accessibility={{ label: translate('Change the table rules') }}
                  onPress={props.onSettings}
                />
              ) : null}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {settingsSummary(settings).map((item) => (
                <Chip key={item}>{item}</Chip>
              ))}
            </div>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: 1.4, color: look.sub }}>
              {translate('An ace gives the next player 4 tries to play an honour, a king 3, a queen 2 and a jack 1. Fail, and whoever laid the honour takes the pile.')}
            </span>
          </section>
        </div>
      </div>
      <footer
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: narrow ? '10px 12px' : '12px 20px',
          borderTop: `1px solid ${look.border}`,
          backgroundColor: look.bg,
        }}
      >
        <span
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: fontName.sans,
            fontSize: 15,
            color: look.sub,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: narrow ? 'normal' : 'nowrap',
          }}
        >
          {hint}
        </span>
        {joined ? (
          <>
            <Button
              size="lg"
              variant="ghost"
              color="secondary"
              pill
              label={translate('Leave')}
              accessibility={{ label: translate('Leave the game') }}
              onPress={props.onLeave}
            />
            <Button
              size="lg"
              variant="primary"
              pill
              label={translate('Start game')}
              accessibility={{ label: translate('Start the game') }}
              disabled={!canStart || humans < 1}
              onPress={props.onStart}
            />
          </>
        ) : (
          <Button size="lg" variant="primary" pill label={translate('Join the game')} disabled={full} onPress={props.onJoin} />
        )}
      </footer>
    </div>
  );
}
