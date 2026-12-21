import { translate, useLanguage } from '../language';
import { IconPlusSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { Avatar } from '../components/Avatar';
import { Face, Picture } from '../misterwhite/parts';
import { ICON_SIZE } from '../ui';
import { HERO_URL } from './cards';
import { useLook } from './parts';
import { BEST_PLAYERS, MAX_PLAYERS, MIN_PLAYERS } from './rules';
import type { Model } from './useGame';

export const TOP_BAND = 64;

function heroHeightFor(narrow: boolean, short: boolean, height: number): number {
  if (short) return 112;
  return narrow ? 176 : Math.round(Math.min(300, Math.max(220, height * 0.36)));
}

export function LobbySkeleton({ narrow, short }: { narrow: boolean; short: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <div
      role="status"
      aria-label={translate('Loading Fausse piste')}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        padding: narrow ? `${TOP_BAND}px 12px 12px` : `${TOP_BAND}px 20px 16px`,
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}
    >
      <div className="pg-skeleton" style={{ height: heroHeightFor(narrow, short, 0), borderRadius: 20, backgroundColor: look.panel, flex: 'none' }} />
      <div className="pg-skeleton" style={{ width: 120, height: 18, borderRadius: 9, backgroundColor: look.border }} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 132}px, 1fr))`, gap: 10 }}>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="pg-skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
    </div>
  );
}

function PlayerTile({ name, person, color, avatar, isMe }: { name: string; person: Model['lobby'][number]['person']; color: string; avatar: string; isMe: boolean }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const label = isMe ? translate('{0} (you)', name) : name;
  return (
    <div
      role="listitem"
      aria-label={label}
      className="mw-pop"
      style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 16, overflow: 'hidden', backgroundColor: look.panel }}
    >
      <Face person={person} name={name} color={color} avatar={avatar} avatarSize={64} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)', pointerEvents: 'none' }} />
      <span
        style={{
          position: 'absolute',
          left: 10,
          right: 10,
          bottom: 8,
          fontFamily: fontName.head,
          fontSize: 15,
          color: '#ffffff',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </span>
    </div>
  );
}

function JoinTile({ disabled, onJoin }: { disabled: boolean; onJoin: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  return (
    <button
      type="button"
      className="mw-press"
      aria-label={translate('Join the game')}
      disabled={disabled}
      onClick={onJoin}
      style={{
        aspectRatio: '1 / 1',
        borderRadius: 16,
        border: `2px dashed ${withAlpha(look.text, 0.18)}`,
        backgroundColor: 'transparent',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        cursor: disabled ? 'default' : 'pointer',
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
        <Glyph icon={IconPlusSmall} size={ICON_SIZE} color={look.text} />
      </span>
      {translate('Join')}
    </button>
  );
}

const STEPS = ['Look at your pictures', 'Follow the secret word', 'Spot the bluffer'];

export function Lobby({
  model,
  width,
  height,
  starting,
  onJoin,
  onLeave,
  onStart,
}: {
  model: Model;
  width: number;
  height: number;
  starting: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onStart: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const narrow = width < 600;
  const short = height < 480;
  const total = model.lobby.length;
  const joined = model.lobby.some((entry) => entry.isMe);
  const canStart = joined && total >= MIN_PLAYERS && total <= MAX_PLAYERS && !starting;
  const hint = !joined
    ? translate('Join to play, or just watch.')
    : total < MIN_PLAYERS
      ? translate('Waiting for {0} more {1}.', MIN_PLAYERS - total, MIN_PLAYERS - total === 1 ? translate('player') : translate('players'))
      : total < BEST_PLAYERS
        ? translate('{0} players in. Best with {1} to {2} players.', total, BEST_PLAYERS, MAX_PLAYERS)
        : translate('{0} players in. Anyone can start.', total);
  const rounds = model.settings.rounds === 2 ? 'twice' : 'once';
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: TOP_BAND, flex: 'none' }} />
      <div className="mw-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : short ? '0 20px 16px' : '0 20px 24px' }}>
        <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: narrow || short ? 18 : 26 }}>
          <div className="mw-fade" style={{ position: 'relative', height: heroHeightFor(narrow, short, height), borderRadius: 20, overflow: 'hidden', backgroundColor: '#0b1418', flex: 'none' }}>
            <Picture src={HERO_URL} alt="" position={narrow ? '70% center' : 'right center'} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(4,10,14,0.86) 0%, rgba(4,10,14,0.5) 44%, rgba(4,10,14,0) 76%)' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(4,10,14,0) 45%, rgba(4,10,14,0.6) 100%)' }} />
            <div style={{ position: 'absolute', left: narrow || short ? 18 : 28, right: narrow ? 18 : '40%', bottom: short ? 14 : narrow ? 16 : 26, color: '#ffffff' }}>
              <div style={{ fontFamily: fontName.head, fontSize: short ? 26 : narrow ? 30 : 42, lineHeight: 1.02, letterSpacing: -0.5 }}>Fausse piste</div>
              <div style={{ marginTop: short ? 6 : 8, fontFamily: fontName.sans, fontSize: short || narrow ? 15 : 17, lineHeight: 1.3, color: 'rgba(255,255,255,0.84)', maxWidth: 440 }}>
                {translate('One word, one bluffer, a table of pictures. Play cards that fit the secret word, explain them on camera, then find who was faking it.')}
              </div>
            </div>
          </div>
          <section aria-label={translate('Players')} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Players')}</span>
              <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
                {total} {translate('of')} {MAX_PLAYERS}
              </span>
            </div>
            <div role="list" style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 132}px, 1fr))`, gap: 10 }}>
              {model.lobby.map(({ member, person, isMe }) => (
                <PlayerTile key={member.pid} name={member.name} person={person} color={member.color} avatar={member.avatar} isMe={isMe} />
              ))}
              {joined ? null : <JoinTile disabled={total >= MAX_PLAYERS} onJoin={onJoin} />}
            </div>
            {model.watchers.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex' }}>
                  {model.watchers.slice(0, 5).map((person, index) => (
                    <span key={person.id} style={{ marginLeft: index === 0 ? 0 : -6, borderRadius: 999, border: `2px solid ${look.bg}`, display: 'flex' }}>
                      <Avatar address={person.avatar} name={person.name} color={person.color} size={24} />
                    </span>
                  ))}
                </div>
                <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
                  {model.watchers.length === 1 ? translate('{0} is watching', model.watchers[0]?.name ?? '') : translate('{0} people are watching', model.watchers.length)}
                </span>
              </div>
            ) : null}
          </section>
          <section aria-label={translate('How it goes')} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('How it goes')}</span>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {STEPS.map((step, index) => (
                <li
                  key={step}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    height: 36,
                    padding: '0 14px 0 6px',
                    borderRadius: 999,
                    backgroundColor: withAlpha(look.accent, look.dark ? 0.16 : 0.09),
                    color: look.text,
                    fontFamily: fontName.sans,
                    fontSize: 15,
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: look.accent,
                      color: look.onAccent,
                      fontFamily: fontName.head,
                      fontSize: 13,
                    }}
                  >
                    {index + 1}
                  </span>
                  {translate(step ?? '')}
                </li>
              ))}
            </ol>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: 1.35, color: look.sub }}>
              {translate('Everyone is clue giver')} {rounds}{translate('. Best with')} {BEST_PLAYERS} {translate('to')} {MAX_PLAYERS} {translate('players.')}
            </span>
          </section>
        </div>
      </div>
      <footer style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10, padding: narrow ? '10px 12px' : '12px 20px', borderTop: `1px solid ${look.border}`, backgroundColor: look.bg }}>
        <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 15, color: look.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: narrow ? 'normal' : 'nowrap' }}>
          {hint}
        </span>
        {joined ? (
          <>
            <Button size="lg" variant="ghost" color="secondary" pill label={translate('Leave')} accessibility={{ label: translate('Leave the game') }} onPress={onLeave} />
            <Button
              size="lg"
              variant="primary"
              pill
              label={starting ? translate('Shuffling…') : translate('Start game')}
              accessibility={{ label: translate('Start the game') }}
              disabled={!canStart}
              onPress={onStart}
            />
          </>
        ) : (
          <Button size="lg" variant="primary" pill label={translate('Join the game')} disabled={total >= MAX_PLAYERS} onPress={onJoin} />
        )}
      </footer>
    </div>
  );
}
