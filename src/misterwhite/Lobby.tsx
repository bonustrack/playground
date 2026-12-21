import { translate, useLanguage } from '../language';
import { IconPlusSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { Avatar } from '../components/Avatar';
import { ICON_SIZE } from '../ui';
import type { LobbyActions, LobbyModel, Player } from './model';
import { MAX_PLAYERS, MIN_PLAYERS, type Role } from './rules';
import { ART, Face, Picture, RoleChip, useLook } from './parts';

const ROLE_ORDER: readonly Role[] = ['civ', 'uc', 'mw'];

function PlayerTile({ player }: { player: Player }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const { member, person, isMe } = player;
  return (
    <div
      role="listitem"
      aria-label={isMe ? translate('{0} (you)', member.name) : member.name}
      className="mw-pop"
      style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 16, overflow: 'hidden', backgroundColor: look.panel }}
    >
      <Face person={person} name={member.name} color={member.color} avatar={member.avatar} avatarSize={64} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)',
          pointerEvents: 'none',
        }}
      />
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
        {isMe ? translate('{0} (you)', member.name) : member.name}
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
      aria-label={translate('Loading Mister White')}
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
      <div
        className="pg-skeleton"
        style={{ height: heroHeightFor(narrow, short, 0), borderRadius: 20, backgroundColor: look.panel, flex: 'none' }}
      />
      <div className="pg-skeleton" style={{ width: 120, height: 18, borderRadius: 9, backgroundColor: look.border }} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 132}px, 1fr))`, gap: 10 }}>
        {[0, 1, 2].map((index) => (
          <div key={index} className="pg-skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
    </div>
  );
}

export function Lobby({
  model,
  actions,
  width,
  height,
}: {
  model: LobbyModel;
  actions: LobbyActions;
  width: number;
  height: number;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const narrow = width < 600;
  const short = height < 480;
  const { players, watchers, joined, counts, scores, settings } = model;
  const heroHeight = heroHeightFor(narrow, short, height);
  const total = players.length;
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: TOP_BAND, flex: 'none' }} />
      <div
        className="mw-scroll"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : short ? '0 20px 16px' : '0 20px 24px' }}
      >
        <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: narrow || short ? 18 : 26 }}>
          <div
            className="mw-fade"
            style={{
              position: 'relative',
              height: heroHeight,
              borderRadius: 20,
              overflow: 'hidden',
              backgroundColor: '#070b18',
              flex: 'none',
            }}
          >
            <Picture src={ART.hero} alt="" position={narrow ? '72% center' : short ? 'right 40%' : 'right center'} />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(90deg, rgba(5,8,20,0.88) 0%, rgba(5,8,20,0.55) 42%, rgba(5,8,20,0) 75%)',
              }}
            />
            <div
              style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(5,8,20,0) 45%, rgba(5,8,20,0.6) 100%)' }}
            />
            <div
              style={{
                position: 'absolute',
                left: narrow || short ? 18 : 28,
                right: narrow ? 18 : '40%',
                bottom: short ? 14 : narrow ? 16 : 26,
                color: '#ffffff',
              }}
            >
              <div style={{ fontFamily: fontName.head, fontSize: short ? 26 : narrow ? 30 : 42, lineHeight: 1.02, letterSpacing: -0.5 }}>
                Mister White
              </div>
              <div
                style={{
                  marginTop: short ? 6 : 8,
                  fontFamily: fontName.sans,
                  fontSize: short || narrow ? 15 : 17,
                  lineHeight: 1.3,
                  color: 'rgba(255,255,255,0.82)',
                  maxWidth: 420,
                }}
              >
                {translate('One secret word, a few impostors. Give one-word clues, then vote out whoever is bluffing.')}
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
            <div
              role="list"
              style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 132}px, 1fr))`, gap: 10 }}
            >
              {players.map((player) => (
                <PlayerTile key={player.member.id} player={player} />
              ))}
              {joined ? null : <JoinTile disabled={!model.keysReady || total >= MAX_PLAYERS} onJoin={actions.onJoin} />}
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
          <section aria-label={translate('Roles')} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Roles')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {ROLE_ORDER.map((role) => (counts[role] > 0 ? <RoleChip key={role} role={role} count={counts[role]} /> : null))}
            </div>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: 1.35, color: look.sub }}>
              {total < MIN_PLAYERS ? translate('With {0} players, dealt at random.', MIN_PLAYERS) : translate('For {0} players, dealt at random.', total)}{' '}
              {settings.end === 'even'
                ? translate('The impostors win as soon as civilians no longer outnumber them, so every vote counts.')
                : translate('The impostors win if they last until only one civilian is left.')}
            </span>
          </section>
          {scores.rows.length > 0 ? (
            <section aria-label={translate('Scoreboard')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Scoreboard')}</span>
              <ScoreList rows={scores.rows.slice(0, 10)} />
            </section>
          ) : null}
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
          {model.startHint}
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
              onPress={actions.onLeave}
            />
            <Button
              size="lg"
              variant="primary"
              pill
              label={model.starting ? translate('Dealing…') : translate('Start game')}
              accessibility={{ label: translate('Start the game') }}
              disabled={!model.canStart || model.starting}
              onPress={actions.onStart}
            />
          </>
        ) : (
          <Button
            size="lg"
            variant="primary"
            pill
            label={translate('Join the game')}
            disabled={!model.keysReady || total >= MAX_PLAYERS}
            onPress={actions.onJoin}
          />
        )}
      </footer>
    </div>
  );
}

export function ScoreList({
  rows,
  gains,
}: {
  rows: readonly { k: string; n: string; c: string; a: string; p: number; w: number; g: number }[];
  gains?: ReadonlyMap<string, number>;
}): React.ReactElement {
  const look = useLook();
  return (
    <ol role="list" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2 }}>
      {rows.map((row, index) => {
        const gain = gains?.get(row.k) ?? 0;
        return (
          <li
            key={row.k}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              height: 48,
              padding: '0 12px',
              borderRadius: 12,
              backgroundColor: index === 0 ? withAlpha(look.gold, look.dark ? 0.12 : 0.1) : 'transparent',
            }}
          >
            <span
              style={{ width: 18, fontFamily: fontName.head, fontSize: 15, color: index === 0 ? look.gold : look.sub, textAlign: 'center' }}
            >
              {index + 1}
            </span>
            <Avatar address={row.a} name={row.n} color={row.c} size={32} />
            <span
              style={{
                flex: 1,
                minWidth: 0,
                fontFamily: fontName.sans,
                fontSize: 16,
                color: look.text,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {row.n}
            </span>
            {gain > 0 ? (
              <span className="mw-pop" style={{ fontFamily: fontName.head, fontSize: 14, color: look.role.civ }}>
                +{gain}
              </span>
            ) : null}
            <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text, minWidth: 54, textAlign: 'right' }}>
              {row.p} {row.p === 1 ? 'pt' : 'pts'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
