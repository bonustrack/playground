import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { Select } from '../components/Select';
import type { Participant } from '../meet/types';
import { PillButton, SeatAvatar, Segmented, useLook } from '../president/parts';
import { ICON_SIZE } from '../ui';
import type { Level } from './bots';
import { Boule, HERO, TEAM_COLORS, TEAM_STEEL } from './parts';
import { FORMAT_IDS, FORMATS, TARGETS, teamOf, type Team } from './rules';
import { LEVEL_NAMES, LEVELS } from './state';
import type { LobbySeat, PetanqueTable } from './usePetanque';

const TOP_BAND = 64;

function heroHeight(narrow: boolean): number {
  return narrow ? 168 : 232;
}

export function LobbySkeleton({ narrow }: { narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div role="status" aria-label={translate('Loading La Pétanque')} style={{ position: 'absolute', inset: 0, overflow: 'hidden', padding: narrow ? `${TOP_BAND}px 12px 12px` : `${TOP_BAND}px 20px 16px`, display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 880, margin: '0 auto' }}>
      <div className="pg-skeleton" style={{ height: heroHeight(narrow), borderRadius: 20, backgroundColor: look.panel, flex: 'none' }} />
      <div className="pg-skeleton" style={{ width: 260, maxWidth: '80%', height: 34, borderRadius: 999, backgroundColor: look.panel }} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: narrow ? 8 : 14 }}>
        {[0, 1].map((team) => (
          <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="pg-skeleton" style={{ width: 110, height: 16, borderRadius: 8, backgroundColor: look.border }} />
            <div className="pg-skeleton" style={{ height: narrow ? 128 : 150, borderRadius: 16, backgroundColor: look.panel }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function SeatTile({ t, seat, person, narrow }: { t: PetanqueTable; seat: LobbySeat; person: Participant | null; narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const base: React.CSSProperties = {
    position: 'relative',
    minHeight: narrow ? 128 : 150,
    boxSizing: 'border-box',
    borderRadius: 16,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: narrow ? '12px 6px' : '14px 10px',
  };
  if (seat.kind === 'empty') {
    return (
      <div role="listitem" aria-label={translate('Empty seat')} style={{ ...base, border: `2px dashed ${withAlpha(look.text, 0.18)}` }}>
        <button
          type="button"
          className="pr-press"
          onClick={() => {
            t.sit(seat.seat);
          }}
          style={{ height: 34, padding: '0 14px', borderRadius: 999, border: 'none', backgroundColor: look.text, color: look.bg, fontFamily: fontName.head, fontSize: 14, cursor: 'pointer' }}
        >
          {t.lobbySeat >= 0 ? translate('Move here') : translate('Sit here')}
        </button>
        <button
          type="button"
          className="pr-press"
          onClick={() => {
            t.setBot(seat.seat, 'normal');
          }}
          style={{ height: 32, padding: '0 12px', borderRadius: 999, border: 'none', backgroundColor: withAlpha(look.text, 0.07), color: look.text, fontFamily: fontName.sans, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <Glyph icon={IconCuteRobot} size={ICON_SIZE} color={look.sub} />
          {translate('Add a bot')}
        </button>
      </div>
    );
  }
  if (seat.kind === 'bot') {
    return (
      <div role="listitem" aria-label={translate('{0}, computer player, {1}', seat.name, LEVEL_NAMES[seat.level])} className="pr-pop" style={{ ...base, backgroundColor: look.panel }}>
        <button
          type="button"
          aria-label={translate('Remove {0}', seat.name)}
          className="pr-press"
          onClick={() => {
            t.setBot(seat.seat, null);
          }}
          style={{ position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 999, border: 'none', backgroundColor: withAlpha(look.text, 0.08), display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}
        >
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={look.sub} />
        </button>
        <SeatAvatar person={null} name={seat.name} color={seat.color} avatar="" bot size={narrow ? 32 : 48} />
        <span style={{ fontFamily: fontName.head, fontSize: 14, color: look.text }}>{seat.name}</span>
        <div style={{ width: '100%', maxWidth: 124 }}>
          <Select
            label={translate('{0} level', seat.name)}
            options={LEVELS.map((value) => ({ value, label: LEVEL_NAMES[value] }))}
            value={seat.level}
            onChange={(value) => {
              t.setBot(seat.seat, value as Level);
            }}
          />
        </div>
      </div>
    );
  }
  return (
    <div role="listitem" aria-label={seat.isMe ? translate('{0} (you)', seat.name) : seat.name} className="pr-pop" style={{ ...base, backgroundColor: seat.isMe ? (look.dark ? '#2a2412' : '#fbf3dc') : look.panel }}>
      <SeatAvatar person={person} name={seat.name} color={seat.color} avatar={seat.avatar} bot={false} size={narrow ? 48 : 64} />
      <span style={{ maxWidth: '100%', fontFamily: fontName.head, fontSize: 14, color: look.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{seat.isMe ? translate('{0} (you)', seat.name) : seat.name}</span>
      {seat.isMe ? (
        <button type="button" className="pr-press" onClick={t.stand} style={{ all: 'unset', cursor: 'pointer', fontFamily: fontName.sans, fontSize: 13, color: look.sub, textDecoration: 'underline', textUnderlineOffset: 3 }}>
          {translate('Leave seat')}
        </button>
      ) : null}
    </div>
  );
}

function TeamColumn({ t, team, narrow }: { t: PetanqueTable; team: Team; narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const seats = t.seats.filter((seat) => teamOf(seat.seat) === team);
  const mine = t.lobbySeat >= 0 && teamOf(t.lobbySeat) === team;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }}>
        <Boule team={team} size={24} />
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.text, whiteSpace: 'nowrap' }}>{translate('Team {0}{1}', team + 1, mine ? translate(' (you)') : '')}</span>
        {narrow ? null : <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub, whiteSpace: 'nowrap' }}>{translate(TEAM_STEEL[team])}</span>}
        <span aria-hidden style={{ flex: 1, height: 2, borderRadius: 2, backgroundColor: TEAM_COLORS[team], opacity: 0.7, minWidth: 12 }} />
      </div>
      <div role="list" aria-label={translate('Team {0} seats', team + 1)} style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr' : `repeat(${Math.min(2, seats.length)}, 1fr)`, gap: narrow ? 8 : 10 }}>
        {seats.map((seat) => (
          <SeatTile key={seat.seat} t={t} seat={seat} person={seat.kind === 'human' ? t.personOf(seat.sid) : null} narrow={narrow} />
        ))}
      </div>
    </div>
  );
}

export function Lobby({ t, width }: { t: PetanqueTable; width: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [heroLoaded, setHeroLoaded] = useState(false);
  const narrow = width < 600;
  const empty = t.seats.filter((seat) => seat.kind === 'empty').length;
  const hint =
    t.lobbySeat < 0
      ? translate('Pick a seat to play, or just watch.')
      : empty > 0
        ? translate('{0} {1} empty. Wait for friends or add bots.', empty, empty === 1 ? translate('seat is') : translate('seats are'))
        : translate('Everyone is seated. Anyone on the court can start.');
  const info = FORMATS[t.cfg.format];
  return (
    <div className="pr-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
      <div style={{ maxWidth: 880, margin: '0 auto', padding: narrow ? `${TOP_BAND}px 12px 24px` : `${TOP_BAND}px 20px 28px`, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ position: 'relative', height: heroHeight(narrow), borderRadius: 20, overflow: 'hidden', backgroundColor: look.panel, flex: 'none' }}>
          {!heroLoaded ? <div className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.panel }} /> : null}
          <img
            src={HERO}
            alt=""
            draggable={false}
            onLoad={() => {
              setHeroLoaded(true);
            }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '60% 62%', opacity: heroLoaded ? 1 : 0, transition: 'opacity 300ms ease' }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(10,8,4,0.82) 0%, rgba(10,8,4,0.5) 48%, rgba(10,8,4,0) 76%)' }} />
          <div style={{ position: 'absolute', left: narrow ? 16 : 28, bottom: narrow ? 16 : 26, right: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: fontName.head, fontSize: narrow ? 28 : 40, lineHeight: narrow ? '32px' : '44px', color: '#ffffff' }}>La Pétanque</span>
            <span style={{ fontFamily: fontName.sans, fontSize: narrow ? 14 : 16, lineHeight: narrow ? '19px' : '22px', color: 'rgba(255,255,255,0.88)', maxWidth: 420 }}>
              {translate('Throw the cochonnet, then roll, lob or shoot your boules. The team with the boule closest to it scores.')}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Segmented
            label={translate('Format')}
            options={FORMAT_IDS.map((value) => ({ value, label: narrow ? FORMATS[value].short : `${FORMATS[value].name} ${FORMATS[value].short}` }))}
            value={t.cfg.format}
            onChange={(value) => {
              t.setSetting('format', value);
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Segmented
              label={translate('Points to win')}
              options={TARGETS.map((value) => ({ value, label: translate('First to {0}', value) }))}
              value={t.cfg.target}
              onChange={(value) => {
                t.setSetting('target', value);
              }}
            />
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('{0}: {1} boules per player', info.name, info.boules)}</span>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: narrow ? 10 : 18 }}>
          <TeamColumn t={t} team={0} narrow={narrow} />
          <TeamColumn t={t} team={1} narrow={narrow} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <PillButton label={translate('Start the game')} tone="gold" size="lg" disabled={!t.canStart} onPress={t.start} />
          {empty > 0 ? <PillButton label={empty === 1 ? translate('Add a bot') : translate('Fill with bots')} tone="secondary" size="lg" onPress={t.fillBots} /> : null}
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{hint}</span>
        </div>
        {t.watchers > 0 ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('{0} {1} watching', t.watchers, t.watchers === 1 ? translate('person is') : translate('people are'))}</span>
        ) : null}
      </div>
    </div>
  );
}
