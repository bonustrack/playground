import { translate, useLanguage } from '../../language';
import { Button } from '@stage-labs/kit/react-native/button';
import { useEffect, useState } from 'react';
import { BotCard } from '../bots/BotCard';
import { PHONE_LIMIT } from '../bots/roster';
import type { FaceInput } from '../../race/faces';
import { useStore } from '../core/store';
import { FREE_RUN } from '../match/rules';
import type { Member, Session } from '../match/session';
import type { CharacterId } from '../packets';
import portraitSizes, { versions as portraitVersions } from 'virtual:public-sizes/city/lobby';
import { Portrait } from './Portrait';
import { HUD_FONT, HUD_HEAD, useHudLook, useNarrow } from './styles';

const ART = './city/loading.jpg';
const CHARACTERS: readonly { id: CharacterId; name: string; crew: string }[] = [
  { id: 'breakwater', name: 'Breakwater', get crew() { return translate('Coastal response unit'); } },
  { id: 'solstice', name: 'Solstice', get crew() { return translate('Expedition crew'); } },
];

function portraitUrl(id: CharacterId): string {
  const key = `city/lobby/${id}.webp`;
  return `./${key}${portraitSizes[key] ? `?v=${portraitVersions[key] ?? '0'}` : ''}`;
}

function CharacterPicker({ session, narrow }: { session: Session; narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  const chosen = useStore(session.store, (state) => state.character);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const size = narrow ? 64 : 128;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ fontFamily: HUD_HEAD, fontSize: 15, color: look.palette.link }}>{translate('Your character')}</span>
      <div role="radiogroup" aria-label={translate('Character')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: narrow ? 8 : 10 }}>
        {CHARACTERS.map((character) => {
          const selected = chosen === character.id;
          return (
            <button
              key={character.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={character.name}
              onClick={() => {
                session.setCharacter(character.id);
              }}
              style={{
                display: 'flex',
                flexDirection: narrow ? 'column' : 'row',
                minWidth: 0,
                overflowWrap: 'anywhere',
                alignItems: 'center',
                gap: narrow ? 10 : 16,
                padding: narrow ? 10 : 12,
                borderRadius: 16,
                cursor: 'pointer',
                textAlign: narrow ? 'center' : 'left',
                backgroundColor: look.palette.inputBg,
                border: `2px solid ${selected ? look.palette.link : 'transparent'}`,
              }}
            >
              <span style={{ position: 'relative', width: size, height: size, flex: 'none', borderRadius: 12, overflow: 'hidden', backgroundColor: look.palette.bg }}>
                {loaded[character.id] ? null : <span className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.palette.bg }} />}
                <img
                  src={portraitUrl(character.id)}
                  alt=""
                  width={size}
                  height={size}
                  draggable={false}
                  onLoad={() => {
                    setLoaded((value) => ({ ...value, [character.id]: true }));
                  }}
                  style={{ position: 'absolute', inset: 0, width: size, height: size, opacity: loaded[character.id] ? 1 : 0, transition: 'opacity 200ms ease' }}
                />
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontFamily: HUD_HEAD, fontSize: narrow ? 15 : 17, color: look.palette.link }}>{character.name}</span>
                <span style={{ fontFamily: HUD_FONT, fontSize: 13, color: look.palette.sub }}>{character.crew}</span>
                <span style={{ minHeight: 18, fontFamily: HUD_FONT, fontSize: 13, color: '#2fa36b' }}>{selected ? translate('Selected') : ''}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
const TOP_BAND = 64;

const DESKTOP_KEYS: readonly (readonly [string, string])[] = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look'],
  ['Click', 'Shoot'],
  ['Right click', 'Steady aim'],
  ['Shift', 'Sprint'],
  ['Z', 'Walk quietly'],
  ['Ctrl or X', 'Crouch'],
  ['Space', 'Jump'],
  ['R', 'Reload'],
  ['1 2 Q', 'Switch weapon'],
  ['V', 'Switch view'],
  ['Tab', 'Scores'],
  ['Esc', 'Menu'],
];

function heroHeight(narrow: boolean): number {
  return narrow ? 160 : 220;
}

export function LobbySkeleton({ root }: { root: HTMLElement }): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  const narrow = useNarrow(root);
  const panel = look.palette.inputBg;
  return (
    <div role="status" aria-label={translate('Loading Sunset City')} style={{ position: 'absolute', inset: 0, backgroundColor: look.palette.bg }}>
      <div style={{ maxWidth: 880, margin: '0 auto', padding: narrow ? `${TOP_BAND}px 12px 24px` : `${TOP_BAND}px 20px 28px`, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="pg-skeleton" style={{ height: heroHeight(narrow), borderRadius: 20, backgroundColor: panel }} />
        <div style={{ display: 'flex', gap: 8 }}>
          {[96, 96, 150].map((width, index) => (
            <div key={index} className="pg-skeleton" style={{ width, height: 32, borderRadius: 999, backgroundColor: panel }} />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: narrow ? 8 : 10, marginTop: 27 }}>
          {[0, 1].map((index) => (
            <div key={index} className="pg-skeleton" style={{ height: narrow ? 88 : 156, borderRadius: 16, backgroundColor: panel }} />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 10 }}>
          {[0, 1].map((index) => (
            <div key={index} className="pg-skeleton" style={{ height: narrow ? 128 : 150, borderRadius: 16, backgroundColor: panel }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function PlayerCard({ member, host, face, narrow }: { member: Member; host: boolean; face: FaceInput | undefined; narrow: boolean }): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  const status = member.match ? translate('In a match') : member.ready ? translate('Ready') : translate('Not ready');
  return (
    <div
      role="listitem"
      aria-label={`${member.name}${member.me ? translate(' (you)') : ''}, ${status}${host ? translate(', host') : ''}`}
      style={{
        minHeight: narrow ? 128 : 150,
        boxSizing: 'border-box',
        borderRadius: 16,
        padding: narrow ? '12px 6px' : '14px 10px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: look.palette.inputBg,
        border: `2px solid ${member.ready && !member.match ? '#2fa36b' : 'transparent'}`,
      }}
    >
      <Portrait face={face} name={member.name} color={member.color} size={narrow ? 48 : 64} me={member.me} />
      <span style={{ maxWidth: '100%', fontFamily: HUD_HEAD, fontSize: 14, color: look.palette.link, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {member.me ? translate('{0} (you)', member.name) : member.name}
      </span>
      <span style={{ fontFamily: HUD_FONT, fontSize: 13, color: member.ready && !member.match ? '#2fa36b' : look.palette.sub }}>{host ? translate('{0} · Host', status) : status}</span>
      <span style={{ fontFamily: HUD_FONT, fontSize: 12, color: look.palette.sub }}>{member.character === 'solstice' ? 'Solstice' : 'Breakwater'}</span>
    </div>
  );
}

export function Lobby({ session, faces, root, compact, onLeave }: { session: Session; faces: Record<string, FaceInput>; root: HTMLElement; compact: boolean; onLeave: () => void }): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  const state = useStore(session.store);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const narrow = useNarrow(root);
  const lobby = state.members.filter((member) => member.match === '');
  const playing = state.members.filter((member) => member.match !== '' && !member.me);
  const me = state.members.find((member) => member.me);
  const host = state.members.find((member) => member.id === state.host);
  const amHost = state.host === session.myId;
  const count = lobby.length + state.bots.length;
  const capped = count >= FREE_RUN.maxPlayers || (compact && state.bots.length >= PHONE_LIMIT);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const scope = window as unknown as { __city?: unknown };
    const hook = {
      phase: () => session.store.get().phase,
      bots: () => session.store.get().bots.map((bot) => ({ ...bot, state: 'lobby', x: null, y: null, z: null, health: null, target: null })),
      addBot: session.addBot,
      removeBot: session.removeBot,
      setDifficulty: session.setDifficulty,
    };
    scope.__city = hook;
    return () => {
      if (scope.__city === hook) delete scope.__city;
    };
  }, [session]);
  const allReady = lobby.length > 0 && lobby.every((member) => member.ready);
  const waiting = lobby.filter((member) => !member.ready).length;
  const hint = amHost
    ? allReady
      ? count === 1
        ? translate('Everyone is ready. You can start a solo Free Run, or wait for friends.')
        : translate('Everyone is ready. Start when you like.')
      : translate('Waiting for {0} {1} to be ready.', waiting, waiting === 1 ? translate('player') : translate('players'))
    : allReady
      ? translate('Everyone is ready. {0} can start the match.', host?.name ?? translate('The host'))
      : translate('{0} starts the match once everyone is ready.', host?.name ?? translate('The host'));
  const minutes = Math.round(FREE_RUN.lengthTicks / 3600);
  return (
    <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', backgroundColor: look.palette.bg }}>
      <div style={{ maxWidth: 880, margin: '0 auto', padding: narrow ? `${TOP_BAND}px 12px 24px` : `${TOP_BAND}px 20px 28px`, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ position: 'relative', height: heroHeight(narrow), borderRadius: 20, overflow: 'hidden', backgroundColor: look.palette.inputBg, flex: 'none' }}>
          {heroLoaded ? null : <div className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.palette.inputBg }} />}
          <img
            src={ART}
            alt=""
            draggable={false}
            onLoad={() => {
              setHeroLoaded(true);
            }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 60%', opacity: heroLoaded ? 1 : 0, transition: 'opacity 300ms ease' }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(10,8,14,0.82) 0%, rgba(10,8,14,0.45) 50%, rgba(10,8,14,0) 80%)' }} />
          <div style={{ position: 'absolute', left: narrow ? 16 : 28, bottom: narrow ? 16 : 26, right: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: HUD_HEAD, fontSize: narrow ? 28 : 40, lineHeight: narrow ? '32px' : '44px', color: '#ffffff' }}>Sunset City</span>
            <span style={{ fontFamily: HUD_FONT, fontSize: narrow ? 14 : 16, lineHeight: narrow ? '19px' : '22px', color: 'rgba(255,255,255,0.88)', maxWidth: 440 }}>
              {translate('Quick matches with your friends, with your faces on the players.')}
            </span>
          </div>
        </div>
        <div role="list" aria-label={translate('Match settings')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {[translate('Free Run'), 'Saltworks', translate('{0} min, first to {1}', minutes, FREE_RUN.killLimit)].map((label) => (
            <span key={label} role="listitem" style={{ ...look.pill, backgroundColor: look.palette.inputBg, border: 'none' }}>
              {label}
            </span>
          ))}
        </div>
        {state.notice ? (
          <div role="alert" style={{ padding: '10px 14px', borderRadius: 12, backgroundColor: look.palette.inputBg, fontFamily: HUD_FONT, fontSize: 14, color: look.palette.link }}>
            {state.notice}
          </div>
        ) : null}
        {playing.length > 0 ? (
          <div style={{ padding: '10px 14px', borderRadius: 12, backgroundColor: look.palette.inputBg, fontFamily: HUD_FONT, fontSize: 14, color: look.palette.link }}>
            {translate('A match is on with {0}. You can play the next one.', playing.map((member) => member.name).join(', '))}
          </div>
        ) : null}
        <CharacterPicker session={session} narrow={narrow} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontFamily: HUD_HEAD, fontSize: 15, color: look.palette.link }}>{translate('Players {0} / {1}', count, FREE_RUN.maxPlayers)}</span>
            {amHost ? (
              <Button
                size="md"
                variant="outline"
                color="secondary"
                pill
                label={translate('Add bot')}
                disabled={capped}
                onPress={() => {
                  session.addBot();
                }}
              />
            ) : null}
          </div>
          <div role="list" aria-label={translate('Players')} style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr 1fr' : 'repeat(4, 1fr)', gap: narrow ? 8 : 10 }}>
            {lobby.map((member) => (
              <PlayerCard key={member.id} member={member} host={member.id === state.host} face={faces[member.id]} narrow={narrow} />
            ))}
            {state.bots.map((bot) => (
              <BotCard key={bot.id} bot={bot} portrait={portraitUrl(bot.look)} narrow={narrow} host={amHost ? session : null} />
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Button
            size="md"
            variant={me?.ready ? 'outline' : 'primary'}
            color={me?.ready ? 'secondary' : undefined}
            pill
            label={me?.ready ? translate('Not ready') : translate('Ready')}
            accessibility={{ label: me?.ready ? translate('Not ready') : translate('Ready') }}
            onPress={() => {
              session.setReady(!me?.ready);
            }}
          />
          {amHost ? (
            <Button
              size="md"
              variant="primary"
              pill
              label={translate('Start match')}
              disabled={!allReady}
              onPress={() => {
                session.start();
              }}
            />
          ) : null}
          <span style={{ flex: 1, minWidth: 180, fontFamily: HUD_FONT, fontSize: 14, color: look.palette.sub }}>{hint}</span>
          <Button size="md" variant="ghost" color="secondary" pill label={translate('Leave')} accessibility={{ label: translate('Leave Sunset City') }} onPress={onLeave} />
        </div>
        {state.results ? <LastMatch results={state.results} /> : null}
        {compact ? (
          <span style={{ fontFamily: HUD_FONT, fontSize: 14, lineHeight: '20px', color: look.palette.sub }}>
            Move with the stick on the left. Drag anywhere on the right to look. Hold Fire to shoot; drag it to aim while firing.
          </span>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', columnGap: 16, rowGap: 6 }}>
            {DESKTOP_KEYS.map(([keys, action]) => (
              <div key={keys} style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span style={{ flex: 'none', padding: '2px 8px', borderRadius: 6, backgroundColor: look.palette.inputBg, fontFamily: HUD_HEAD, fontSize: 13, lineHeight: '20px', color: look.palette.link }}>{keys}</span>
                <span style={{ fontFamily: HUD_FONT, fontSize: 14, color: look.palette.sub, whiteSpace: 'nowrap' }}>{translate(action)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function LastMatch({ results }: { results: NonNullable<ReturnType<Session['store']['get']>['results']> }): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontFamily: HUD_HEAD, fontSize: 15, color: look.palette.link }}>{translate('Last match')}</span>
      {results.botsLeft ? <span style={{ fontFamily: HUD_FONT, fontSize: 14, color: look.palette.sub }}>{translate('The bots left with the host.')}</span> : null}
      {results.rows.map((row, index) => (
        <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: HUD_FONT, fontSize: 14, color: look.palette.link }}>
          <span style={{ width: 20, color: look.palette.sub }}>{index + 1}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{results.names[row.id]?.name ?? translate('Player')}</span>
          <span>{`${row.kills} / ${row.deaths}`}</span>
        </div>
      ))}
    </div>
  );
}
