import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { Select } from '../components/Select';
import type { Participant } from '../meet/types';
import { PillButton, SeatAvatar, useLook } from '../president/parts';
import { ICON_SIZE } from '../ui';
import { TOP_BAND } from './layout';
import { HERO, teamColor } from './parts';
import { partnerOf, teamOf } from './rules';
import { settingsLine } from './Sheets';
import { LEVEL_NAMES, LEVELS, type Level } from './state';
import type { CoincheTable, LobbySeat } from './useTable';

const AREAS = ['s', 'e', 'n', 'w'];

function heroHeight(narrow: boolean): number {
  return narrow ? 156 : 220;
}

export function LobbySkeleton({ narrow }: { narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const tile = narrow ? 112 : 150;
  return (
    <div role="status" aria-label={translate('Loading La Coinche')} style={{ position: 'absolute', inset: 0, overflow: 'hidden', padding: narrow ? `${TOP_BAND}px 12px 12px` : `${TOP_BAND}px 20px 16px`, display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 880, margin: '0 auto' }}>
      <div className="pg-skeleton" style={{ height: heroHeight(narrow), borderRadius: 20, backgroundColor: look.panel, flex: 'none' }} />
      <div className="pg-skeleton" style={{ width: 140, height: 18, borderRadius: 9, backgroundColor: look.border }} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(3, ${tile}px)`, gridTemplateAreas: '". n ." "w c e" ". s ."', gap: 10, justifyContent: 'center' }}>
        {AREAS.map((area) => (
          <div key={area} className="pg-skeleton" style={{ gridArea: area, height: tile, borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
    </div>
  );
}

function SeatTile({ t, seat, person, narrow, size }: { t: CoincheTable; seat: LobbySeat; person: Participant | null; narrow: boolean; size: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const viewer = t.lobbySeat;
  const team = teamColor(teamOf(seat.seat), viewer);
  const partner = viewer >= 0 && seat.seat === partnerOf(viewer);
  const base: React.CSSProperties = { gridArea: AREAS[seat.seat], position: 'relative', minHeight: size, boxSizing: 'border-box', borderRadius: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: narrow ? '30px 6px 10px' : '30px 10px 14px' };
  const tag = (
    <span style={{ position: 'absolute', top: 8, left: 10, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: fontName.sans, fontSize: 12, color: look.sub }}>
      <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: team }} />
      {seat.kind === 'human' && seat.isMe ? translate('You') : partner ? translate('Partner') : viewer >= 0 ? translate('Opponent') : translate('Team {0}', teamOf(seat.seat) + 1)}
    </span>
  );
  if (seat.kind === 'empty') {
    return (
      <div role="listitem" aria-label={translate('Seat {0}, empty', seat.seat + 1)} style={{ ...base, border: `2px dashed ${withAlpha(look.text, 0.18)}` }}>
        {tag}
        <button
          type="button"
          className="pr-press"
          disabled={!t.identityReady}
          onClick={() => {
            t.sit(seat.seat);
          }}
          style={{ height: 34, padding: '0 14px', borderRadius: 999, border: 'none', backgroundColor: look.text, color: look.bg, fontFamily: fontName.head, fontSize: 14, cursor: 'pointer', opacity: t.identityReady ? 1 : 0.45 }}
        >
          {viewer >= 0 ? translate('Move here') : translate('Sit here')}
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
        {tag}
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
        <div>
          <SeatAvatar person={null} name={seat.name} color={seat.color} avatar="" bot size={narrow ? 32 : 48} />
        </div>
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
      {tag}
      <div>
        <SeatAvatar person={person} name={seat.name} color={seat.color} avatar={seat.avatar} bot={false} size={narrow ? 48 : 64} />
      </div>
      <span style={{ maxWidth: '100%', fontFamily: fontName.head, fontSize: 14, color: look.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{seat.isMe ? translate('{0} (you)', seat.name) : seat.name}</span>
      {seat.isMe ? (
        <button type="button" className="pr-press" onClick={t.stand} style={{ all: 'unset', cursor: 'pointer', fontFamily: fontName.sans, fontSize: 13, color: look.sub, textDecoration: 'underline', textUnderlineOffset: 3 }}>
          {translate('Leave seat')}
        </button>
      ) : null}
    </div>
  );
}

export function Lobby({ t, width, personFor, onSettings }: { t: CoincheTable; width: number; personFor: (seat: LobbySeat) => Participant | null; onSettings: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const [heroLoaded, setHeroLoaded] = useState(false);
  const narrow = width < 600;
  const tile = narrow ? Math.min(124, Math.floor((width - 24 - 16) / 3)) : 150;
  const empty = t.seats.filter((seat) => seat.kind === 'empty').length;
  const hint =
    t.lobbySeat < 0
      ? translate('Pick a seat to play, or just watch.')
      : empty > 0
        ? translate('{0} {1} empty. Wait for friends or add bots.', empty, empty === 1 ? translate('seat is') : translate('seats are'))
        : translate('Everyone is seated. Anyone at the table can start.');
  return (
    <div className="pr-scroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
      <div style={{ maxWidth: 880, margin: '0 auto', padding: narrow ? `${TOP_BAND}px 12px 20px` : `${TOP_BAND}px 20px 24px`, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ position: 'relative', height: heroHeight(narrow), borderRadius: 20, overflow: 'hidden', backgroundColor: look.panel, flex: 'none' }}>
          {!heroLoaded ? <div className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.panel }} /> : null}
          <img
            src={HERO}
            alt=""
            draggable={false}
            onLoad={() => {
              setHeroLoaded(true);
            }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 55%', opacity: heroLoaded ? 1 : 0, transition: 'opacity 300ms ease' }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6,10,8,0.84) 0%, rgba(6,10,8,0.5) 50%, rgba(6,10,8,0) 78%)' }} />
          <div style={{ position: 'absolute', left: narrow ? 16 : 28, bottom: narrow ? 16 : 26, right: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: fontName.head, fontSize: narrow ? 28 : 40, lineHeight: narrow ? '32px' : '44px', color: '#ffffff' }}>La Coinche</span>
            <span style={{ fontFamily: fontName.sans, fontSize: narrow ? 14 : 16, lineHeight: narrow ? '19px' : '22px', color: 'rgba(255,255,255,0.86)', maxWidth: 440 }}>
              {translate('Two teams of two. Bid how many points your team will make, pick the trump, then take the tricks.')}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{translate('Seats')}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('Partners sit across')}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="pr-press" onClick={onSettings} style={{ all: 'unset', cursor: 'pointer', fontFamily: fontName.sans, fontSize: 14, color: look.sub, textDecoration: 'underline', textUnderlineOffset: 3 }}>
            {settingsLine(t.cfg)}
          </button>
        </div>
        <div role="list" aria-label={translate('Seats')} style={{ display: 'grid', gridTemplateColumns: `repeat(3, ${tile}px)`, gridTemplateAreas: '". n ." "w c e" ". s ."', gap: narrow ? 8 : 10, justifyContent: 'center' }}>
          {t.seats.map((seat) => (
            <SeatTile key={seat.seat} t={t} seat={seat} person={personFor(seat)} narrow={narrow} size={tile} />
          ))}
          <div aria-hidden style={{ gridArea: 'c', borderRadius: 999, margin: narrow ? 6 : 10, background: 'radial-gradient(ellipse at 50% 40%, #1f7a55 0%, #135a3d 70%, #0e4630 100%)', border: '3px solid #6b4a2b', boxSizing: 'border-box' }} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <PillButton label={translate('Start the game')} tone="gold" size="lg" disabled={!t.canStart} onPress={t.start} />
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{hint}</span>
        </div>
        {t.watchers > 0 ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('{0} {1} watching', t.watchers, t.watchers === 1 ? translate('person is') : translate('people are'))}</span>
        ) : null}
      </div>
    </div>
  );
}
