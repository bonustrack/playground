import { useText } from './language';
import { IconPlusSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Downloads } from './Downloads';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { Avatar } from '../components/Avatar';
import { ICON_SIZE } from '../ui';
import { MAX_PLAYERS, MIN_PLAYERS, balanceTeams, browserLang, type Member, type Mode, type Team } from './rules';
import { Face, HERO, TEAM_NAMES, useLook } from './parts';
import type { CroquisModel } from './useCroquis';

export const TOP_BAND = 64;

function heroHeight(narrow: boolean, short: boolean, height: number): number {
  if (short) return 120;
  return narrow ? 180 : Math.round(Math.min(280, Math.max(210, height * 0.32)));
}

export function LobbySkeleton({ narrow, short }: { narrow: boolean; short: boolean }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  return (
    <div
      role="status"
      aria-label={translate('Loading Croquis')}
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
        style={{ height: heroHeight(narrow, short, 0), borderRadius: 20, backgroundColor: look.panel, flex: 'none' }}
      />
      <div style={{ display: 'flex', gap: 10 }}>
        {[0, 1].map((index) => (
          <div key={index} className="pg-skeleton" style={{ flex: 1, height: 76, borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 128}px, 1fr))`, gap: 10 }}>
        {[0, 1, 2].map((index) => (
          <div key={index} className="pg-skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 16, backgroundColor: look.panel }} />
        ))}
      </div>
    </div>
  );
}

function PlayerTile({ model, member, ring }: { model: CroquisModel; member: Member; ring?: string }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const isMe = member.id === model.me.id;
  return (
    <div
      role="listitem"
      aria-label={isMe ? `${member.n} (${translate('you')})` : member.n}
      className="cq-pop"
      style={{
        position: 'relative',
        aspectRatio: '1 / 1',
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: look.panel,
        outline: ring ? `3px solid ${ring}` : 'none',
        outlineOffset: -3,
      }}
    >
      <Face person={model.byId.get(member.id) ?? null} name={member.n} color={member.c} avatar={member.a} avatarSize={64} />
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
        {isMe ? `${member.n} (${translate('you')})` : member.n}
      </span>
    </div>
  );
}

function JoinTile({ disabled, label, onJoin }: { disabled: boolean; label: string; onJoin: () => void }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  return (
    <button
      type="button"
      className="cq-press"
      aria-label={label}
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

function ModeCard({
  mode,
  selected,
  disabled,
  onPick,
}: {
  mode: Mode;
  selected: boolean;
  disabled: boolean;
  onPick: () => void;
}): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const title = mode === 'ffa' ? translate('Free for all') : translate('Teams');
  const detail =
    mode === 'ffa'
      ? translate('Everyone draws in turn. Guess fast to score more.')
      : translate('Red against Blue, with category squares and Everyone plays rounds.');
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled && !selected}
      className="cq-press"
      onClick={onPick}
      style={{
        flex: 1,
        minWidth: 0,
        textAlign: 'left',
        padding: '12px 14px',
        borderRadius: 16,
        border: `2px solid ${selected ? look.accent : look.border}`,
        backgroundColor: selected ? withAlpha(look.accent, look.dark ? 0.12 : 0.06) : 'transparent',
        cursor: disabled ? 'default' : 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        opacity: disabled && !selected ? 0.6 : 1,
      }}
    >
      <span style={{ fontFamily: fontName.head, fontSize: 17, color: look.text }}>{title}</span>
      <span style={{ fontFamily: fontName.sans, fontSize: 14, lineHeight: 1.3, color: look.sub }}>{detail}</span>
    </button>
  );
}

function TeamColumn({
  model,
  team,
  members,
  canPick,
}: {
  model: CroquisModel;
  team: Team;
  members: Member[];
  canPick: boolean;
}): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const mine = model.myMember?.t === team;
  return (
    <section
      aria-label={translate(TEAM_NAMES[team])}
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        borderRadius: 18,
        backgroundColor: withAlpha(look.team[team], look.dark ? 0.1 : 0.06),
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 34 }}>
        <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: look.team[team] }} />
        <span style={{ flex: 1, fontFamily: fontName.head, fontSize: 17, color: look.team[team] }}>{translate(TEAM_NAMES[team])}</span>
        {canPick && !mine ? (
          <Button
            size="sm"
            variant="soft"
            color="secondary"
            pill
            label={translate(team === 0 ? 'Join Red' : 'Join Blue')}
            onPress={() => model.actions.pickTeam(team)}
          />
        ) : null}
      </div>
      <div role="list" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))', gap: 8 }}>
        {members.map((member) => (
          <PlayerTile key={member.id} model={model} member={member} ring={look.team[team]} />
        ))}
        {members.length === 0 ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('Nobody yet.')}</span>
        ) : null}
      </div>
    </section>
  );
}

export function Lobby({ model, width, height }: { model: CroquisModel; width: number; height: number }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const [balanceSeed] = useState(() => Math.floor(Math.random() * 2));
  const narrow = width < 600;
  const short = height < 480;
  const { settings, lobbyPlayers, myMember } = model;
  const joined = myMember !== null;
  const total = lobbyPlayers.length;
  const need = MIN_PLAYERS[settings.mode];
  const watchers = [...model.byId.values()].filter(
    (person) => !person.isMe && person.activity === 'croquis' && !lobbyPlayers.some((member) => member.id === person.id),
  );
  const canStart = joined && total >= need && !model.starting;
  const hint = !joined
    ? translate('Join to play, or just watch.')
    : total < need
      ? translate('Players needed: {0}', need - total)
      : translate('{0} players in. Anyone can start.', total);
  const lang = settings.lang ?? browserLang();
  const placed = settings.mode === 'teams' ? balanceTeams(lobbyPlayers, balanceSeed) : null;
  const teamMembers = (team: Team): Member[] => lobbyPlayers.filter((member) => member.t === team);
  const autoMembers = lobbyPlayers.filter((member) => member.t === null);
  const summary = [
    `${translate('Time to draw')}: ${settings.time} s`,
    settings.mode === 'ffa' ? `${translate('Rounds')}: ${settings.rounds}` : `${translate('Turns per team')}: ${settings.turns}`,
    settings.hints ? translate('Letter hints') : translate('No hints'),
    lang === 'fr' ? translate('French words') : translate('English words'),
    translate(settings.theme),
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: TOP_BAND, flex: 'none' }} />
      <div className="cq-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : '0 20px 24px' }}>
        <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: narrow || short ? 18 : 24 }}>
          <div
            className="cq-fade"
            style={{
              position: 'relative',
              height: heroHeight(narrow, short, height),
              borderRadius: 20,
              overflow: 'hidden',
              backgroundColor: '#e9e4da',
              flex: 'none',
            }}
          >
            <img
              src={HERO}
              alt=""
              draggable={false}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: narrow ? '78% center' : 'right 45%',
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: narrow
                  ? 'linear-gradient(0deg, rgba(251,249,245,0.97) 0%, rgba(251,249,245,0.88) 46%, rgba(251,249,245,0) 78%)'
                  : 'linear-gradient(90deg, rgba(251,249,245,0.96) 0%, rgba(251,249,245,0.82) 38%, rgba(251,249,245,0) 70%)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: narrow || short ? 18 : 30,
                right: narrow ? 18 : '45%',
                bottom: short ? 14 : narrow ? 18 : 28,
                color: '#1c1a17',
              }}
            >
              <div style={{ fontFamily: fontName.head, fontSize: short ? 28 : narrow ? 34 : 46, lineHeight: 1, letterSpacing: -0.5 }}>
                Croquis
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontFamily: fontName.sans,
                  fontSize: short || narrow ? 15 : 17,
                  lineHeight: 1.3,
                  color: 'rgba(28,26,23,0.78)',
                  maxWidth: 400,
                }}
              >
                {translate('Draw a secret word while everyone races to guess it. Quick sketches, wild guesses.')}
              </div>
            </div>
          </div>
          <section aria-label={translate('Game mode')} style={{ display: 'flex', flexDirection: 'column', gap: 10, order: narrow ? 2 : 1 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Mode')}</span>
            <div
              role="radiogroup"
              aria-label={translate('Game mode')}
              style={{ display: 'flex', gap: 10, flexDirection: narrow ? 'column' : 'row' }}
            >
              {(['ffa', 'teams'] as const).map((mode) => (
                <ModeCard
                  key={mode}
                  mode={mode}
                  selected={settings.mode === mode}
                  disabled={!joined}
                  onPick={() => {
                    if (joined) model.actions.setSetting('mode', mode);
                  }}
                />
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {summary.map((item) => (
                <span
                  key={item}
                  style={{
                    height: 28,
                    padding: '0 10px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    borderRadius: 999,
                    backgroundColor: withAlpha(look.text, 0.06),
                    fontFamily: fontName.sans,
                    fontSize: 14,
                    color: look.sub,
                  }}
                >
                  {item}
                </span>
              ))}
            </div>
          </section>
          <section aria-label={translate('Players')} style={{ display: 'flex', flexDirection: 'column', gap: 12, order: narrow ? 1 : 2 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Players')}</span>
              <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
                {total} / {MAX_PLAYERS}
              </span>
            </div>
            {settings.mode === 'teams' ? (
              <>
                <div style={{ display: 'flex', gap: 10, flexDirection: narrow ? 'column' : 'row' }}>
                  <TeamColumn model={model} team={0} members={teamMembers(0)} canPick={joined} />
                  <TeamColumn model={model} team={1} members={teamMembers(1)} canPick={joined} />
                </div>
                {autoMembers.length > 0 || !joined ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
                      {autoMembers.length > 0 ? translate('Not picked yet. They join the smaller team at the start.') : ''}
                    </span>
                    <div
                      role="list"
                      style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 88 : 112}px, 1fr))`, gap: 8 }}
                    >
                      {autoMembers.map((member) => {
                        const team = placed?.get(member.id);
                        return (
                          <PlayerTile
                            key={member.id}
                            model={model}
                            member={member}
                            ring={team === undefined ? undefined : withAlpha(look.team[team], 0.5)}
                          />
                        );
                      })}
                      {joined ? null : (
                        <JoinTile disabled={total >= MAX_PLAYERS} label={translate('Join the game')} onJoin={model.actions.join} />
                      )}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div
                role="list"
                style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 96 : 128}px, 1fr))`, gap: 10 }}
              >
                {lobbyPlayers.map((member) => (
                  <PlayerTile key={member.id} model={model} member={member} />
                ))}
                {joined ? null : (
                  <JoinTile disabled={total >= MAX_PLAYERS} label={translate('Join the game')} onJoin={model.actions.join} />
                )}
              </div>
            )}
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
                  {watchers.length === 1
                    ? translate('{0} is watching', watchers[0]?.name ?? '')
                    : `${translate('Spectators')}: ${watchers.length}`}
                </span>
              </div>
            ) : null}
          </section>
          <Downloads model={model} />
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
              onPress={model.actions.leave}
            />
            <Button
              size="lg"
              variant="primary"
              pill
              label={model.starting ? translate('Starting…') : translate('Start game')}
              accessibility={{ label: translate('Start the game') }}
              disabled={!canStart}
              onPress={model.actions.start}
            />
          </>
        ) : (
          <Button
            size="lg"
            variant="primary"
            pill
            label={translate('Join the game')}
            disabled={total >= MAX_PLAYERS}
            onPress={model.actions.join}
          />
        )}
      </footer>
    </div>
  );
}
