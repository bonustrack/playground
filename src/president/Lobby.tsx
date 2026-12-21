import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { IconPlusSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { PillButton, SeatAvatar, useLook } from './parts';
import { MAX_PLAYERS, MIN_PLAYERS, type Settings } from './rules';
import type { LobbyPlayer, PresidentTable } from './useTable';

const HERO = './president/hero.webp';
export const TOP_BAND = 64;

const LEVEL_LABELS: Record<Settings['bot'], string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export function settingsLine(cfg: Settings): string {
  return [
    cfg.goal === 'rounds' ? `${cfg.rounds} ${cfg.rounds === 1 ? translate('round') : translate('rounds')}` : translate('First to {0} points', cfg.score),
    cfg.ouRien ? translate('Ou rien') : null,
    cfg.revolution ? 'Révolution' : null,
    cfg.noTwoFinish ? translate('No finishing on a 2') : null,
    translate('{0} bots', LEVEL_LABELS[cfg.bot]),
  ]
    .filter(Boolean)
    .join(' · ');
}

function Tile({ player, person, onRemove }: { player: LobbyPlayer; person: Participant | null; onRemove?: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div
      role="listitem"
      aria-label={player.bot ? translate('{0}, computer player', player.name) : player.isMe ? translate('{0} (you)', player.name) : player.name}
      className="pr-pop"
      style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '14px 8px 12px', borderRadius: 16, backgroundColor: look.panel, minHeight: 116, boxSizing: 'border-box' }}
    >
      <SeatAvatar person={person} name={player.name} color={player.color} avatar={player.avatar} bot={player.bot} size={64} />
      <span style={{ maxWidth: '100%', fontFamily: fontName.head, fontSize: 15, color: look.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {player.isMe ? translate('{0} (you)', player.name) : player.name}
      </span>
      {onRemove ? (
        <button
          type="button"
          aria-label={translate('Remove {0}', player.name)}
          className="pr-press"
          onClick={onRemove}
          style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 999, border: 'none', backgroundColor: withAlpha(look.text, 0.08), display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}
        >
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={look.sub} />
        </button>
      ) : null}
    </div>
  );
}

function AddTile({ label, icon, disabled, onPress }: { label: string; icon: typeof IconPlusSmall; disabled: boolean; onPress: () => void }): React.ReactElement {
  const look = useLook();
  return (
    <button
      type="button"
      className="pr-press"
      aria-label={label}
      disabled={disabled}
      onClick={onPress}
      style={{ minHeight: 116, borderRadius: 16, border: `2px dashed ${withAlpha(look.text, 0.18)}`, backgroundColor: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: disabled ? 'default' : 'pointer', color: look.text, fontFamily: fontName.head, fontSize: 15, opacity: disabled ? 0.45 : 1 }}
    >
      <span style={{ width: 40, height: 40, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(look.text, 0.06) }}>
        <Glyph icon={icon} size={ICON_SIZE} color={look.text} />
      </span>
      {label}
    </button>
  );
}

export function LobbySkeleton({ narrow }: { narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div role="status" aria-label={translate('Loading Président')} style={{ position: 'absolute', inset: 0, overflow: 'hidden', padding: narrow ? `${TOP_BAND}px 12px 12px` : `${TOP_BAND}px 20px 16px`, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 880, margin: '0 auto' }}>
      <div className="pg-skeleton" style={{ height: narrow ? 168 : 240, borderRadius: 20, backgroundColor: look.panel, flex: 'none' }} />
      <div className="pg-skeleton" style={{ width: 120, height: 18, borderRadius: 9, backgroundColor: look.border }} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 104 : 132}px, 1fr))`, gap: 10 }}>
        {[0, 1, 2].map((index) => (
          <div key={index} className="pg-skeleton" style={{ height: 116, borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
    </div>
  );
}

export function Lobby({ t, width, personFor, onSettings }: { t: PresidentTable; width: number; personFor: (player: LobbyPlayer) => Participant | null; onSettings: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [heroLoaded, setHeroLoaded] = useState(false);
  const narrow = width < 600;
  const total = t.lobby.length;
  const humans = t.lobby.filter((player) => !player.bot).length;
  const canStart = t.joined && total >= MIN_PLAYERS && total <= MAX_PLAYERS && t.identityReady;
  const hint = !t.joined
    ? translate('Join to play, or just watch.')
    : total < MIN_PLAYERS
      ? translate('Add {0} more {1} to start.', MIN_PLAYERS - total, MIN_PLAYERS - total === 1 ? translate('player or bot') : translate('players or bots'))
      : translate('{0} players. Anyone in the game can start.', total);
  return (
    <div className="pr-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
      <div style={{ maxWidth: 880, margin: '0 auto', padding: narrow ? `${TOP_BAND}px 12px 20px` : `${TOP_BAND}px 20px 24px`, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ position: 'relative', height: narrow ? 168 : 240, borderRadius: 20, overflow: 'hidden', backgroundColor: look.panel, flex: 'none' }}>
          {!heroLoaded ? <div className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.panel }} /> : null}
          <img
            src={HERO}
            alt=""
            draggable={false}
            onLoad={() => {
              setHeroLoaded(true);
            }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 62%', opacity: heroLoaded ? 1 : 0, transition: 'opacity 300ms ease' }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6,10,8,0.82) 0%, rgba(6,10,8,0.45) 48%, rgba(6,10,8,0) 75%)' }} />
          <div style={{ position: 'absolute', left: narrow ? 16 : 28, bottom: narrow ? 16 : 26, right: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: fontName.head, fontSize: narrow ? 28 : 40, lineHeight: narrow ? '32px' : '44px', color: '#ffffff' }}>Président</span>
            <span style={{ fontFamily: fontName.sans, fontSize: narrow ? 14 : 16, lineHeight: narrow ? '19px' : '22px', color: 'rgba(255,255,255,0.86)', maxWidth: 420 }}>
              {translate('Get rid of your cards first. The winner becomes Président and takes the best cards next round.')}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{translate('Players')}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('{0} to {1} players', MIN_PLAYERS, MAX_PLAYERS)}</span>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            className="pr-press"
            onClick={onSettings}
            style={{ all: 'unset', cursor: 'pointer', fontFamily: fontName.sans, fontSize: 14, color: look.sub, textDecoration: 'underline', textUnderlineOffset: 3 }}
          >
            {settingsLine(t.cfg)}
          </button>
        </div>
        <div role="list" aria-label={translate('Players')} style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 104 : 132}px, 1fr))`, gap: 10 }}>
          {t.lobby.map((player) => (
            <Tile
              key={player.key}
              player={player}
              person={personFor(player)}
              onRemove={
                player.bot && t.joined
                  ? () => {
                      t.setBots(t.bots - 1);
                    }
                  : undefined
              }
            />
          ))}
          {!t.joined ? <AddTile label={translate('Join')} icon={IconPlusSmall} disabled={!t.identityReady || humans >= MAX_PLAYERS} onPress={t.join} /> : null}
          {t.joined && total < MAX_PLAYERS ? (
            <AddTile
              label={translate('Add a bot')}
              icon={IconCuteRobot}
              disabled={false}
              onPress={() => {
                t.setBots(t.bots + 1);
              }}
            />
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <PillButton label={translate('Start the game')} tone="gold" size="lg" disabled={!canStart} onPress={t.start} />
          {t.joined ? <PillButton label={translate('Leave')} tone="secondary" size="lg" onPress={t.leaveLobby} /> : null}
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{hint}</span>
        </div>
        {t.watchers > 0 ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('{0} {1} watching', t.watchers, t.watchers === 1 ? translate('person is') : translate('people are'))}</span>
        ) : null}
      </div>
    </div>
  );
}
