import { translate, useLanguage } from '../../language';
import { IconEyeOpen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEyeOpen';
import { IconLeaderboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLeaderboard';
import { IconMute } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMute';
import { IconPause } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPause';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useEffect, useRef } from 'react';
import { ACTIVITY_CLOSE_SIZE, ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../../ui';
import type { HudState } from '../core/hud';
import type { CitySettings } from '../core/settings';
import { useStore, type Store } from '../core/store';
import type { FeedEntry } from '../match/ledger';
import type { Session } from '../match/session';
import { weaponIn } from '../weapons/specs';
import { useLedgerFeed, useLedgerRows } from './Scoreboard';
import { HUD_FONT, HUD_HEAD, useHudLook } from './styles';

const GLASS = 'rgba(14, 18, 30, 0.58)';
const LIMESTONE = '#f4ecdf';
const ORANGE = '#ff9a4a';

function pulse(element: HTMLElement | null, peak: string): void {
  if (!element) return;
  element.style.transition = 'none';
  element.style.opacity = peak;
  void element.offsetWidth;
  element.style.transition = 'opacity 420ms ease-out';
  element.style.opacity = '0';
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function Crosshair({ hud }: { hud: Store<HudState> }): React.ReactElement | null {
  const markerRef = useRef<HTMLDivElement | null>(null);
  const spread = useStore(hud, (state) => state.spread);
  const alive = useStore(hud, (state) => state.alive);
  const hit = useStore(hud, (state) => ({ key: state.hitKey, kind: state.hitKind }));
  const aimName = useStore(hud, (state) => state.aimName);
  const head = useStore(hud, (state) => state.aimHead);
  useEffect(() => {
    if (hit.key > 0) pulse(markerRef.current, '1');
  }, [hit.key]);
  if (!alive) return null;
  const gap = Math.round(Math.min(42, 3 + spread * 520));
  const length = 7;
  const marker = hit.kind === 'kill' ? '#ff4d4d' : hit.kind === 'head' ? ORANGE : '#ffffff';
  return (
    <div aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
      {[
        { left: -1, top: -gap - length, width: 2, height: length },
        { left: -1, top: gap, width: 2, height: length },
        { left: -gap - length, top: -1, width: length, height: 2 },
        { left: gap, top: -1, width: length, height: 2 },
      ].map((bar, index) => (
        <div key={index} style={{ position: 'absolute', ...bar, backgroundColor: '#7dffb0', outline: '1px solid rgba(10, 14, 20, 0.5)', transition: 'top 60ms linear, left 60ms linear' }} />
      ))}
      <div
        ref={markerRef}
        style={{
          position: 'absolute',
          left: -12,
          top: -12,
          width: 24,
          height: 24,
          opacity: 0,
          backgroundImage: `linear-gradient(45deg, transparent 44%, ${marker} 44%, ${marker} 56%, transparent 56%), linear-gradient(-45deg, transparent 44%, ${marker} 44%, ${marker} 56%, transparent 56%)`,
        }}
      />
      {aimName ? (
        <span
          style={{
            position: head ? 'fixed' : 'absolute',
            top: head ? `clamp(26px, ${head.y}%, 100%)` : 34,
            left: head ? `clamp(64px, ${head.x}%, 100% - 64px)` : -120,
            transform: head ? 'translate(-50%, -100%)' : undefined,
            width: 240,
            textAlign: 'center',
            fontFamily: HUD_HEAD,
            fontSize: 13,
            color: LIMESTONE,
          }}
        >
          <span style={{ padding: '2px 8px', borderRadius: 999, backgroundColor: GLASS }}>{aimName}</span>
        </span>
      ) : null}
    </div>
  );
}

function Hurt({ hud }: { hud: Store<HudState> }): React.ReactElement {
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLDivElement | null>(null);
  const hurt = useStore(hud, (state) => ({ key: state.hurtKey, angle: state.hurtAngle }));
  useEffect(() => {
    if (hurt.key === 0) return;
    pulse(vignetteRef.current, '0.8');
    if (arrowRef.current) {
      arrowRef.current.style.transform = `rotate(${-hurt.angle}rad)`;
      pulse(arrowRef.current, '1');
    }
  }, [hurt.key, hurt.angle]);
  return (
    <>
      <div ref={vignetteRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0, background: 'radial-gradient(ellipse at center, rgba(200,30,40,0) 55%, rgba(200,30,40,0.5) 100%)' }} />
      <div ref={arrowRef} style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, opacity: 0, pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', left: -40, top: -130, width: 80, height: 24, borderTop: '5px solid rgba(255, 70, 70, 0.9)', borderRadius: '50% 50% 0 0' }} />
      </div>
    </>
  );
}

function Dot({ color }: { color: string }): React.ReactElement {
  return <span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, marginRight: 5, borderRadius: 999, backgroundColor: color, verticalAlign: 'middle' }} />;
}

function Feed({ session, entries, compact }: { session: Session; entries: readonly FeedEntry[]; compact: boolean }): React.ReactElement {
  useLanguage();
  return (
    <div role="log" aria-label={translate('Eliminations')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
      {entries.slice(compact ? -3 : -5).map((entry) => {
        const victim = session.person(entry.victim);
        const killer = entry.killer ? session.person(entry.killer) : null;
        const weapon = entry.weapon === 1 || entry.weapon === 2 ? weaponIn(entry.weapon).name : '';
        const mine = entry.killer === session.myId || entry.victim === session.myId;
        return (
          <div
            key={entry.key}
            style={{
              padding: compact ? '3px 10px' : '4px 12px',
              borderRadius: 999,
              backgroundColor: GLASS,
              border: mine ? `1px solid ${ORANGE}` : '1px solid transparent',
              fontFamily: HUD_FONT,
              fontSize: compact ? 12 : 13,
              color: LIMESTONE,
              whiteSpace: 'nowrap',
            }}
          >
            {killer ? <Dot color={killer.color} /> : null}
            {killer ? <span style={{ fontFamily: HUD_HEAD }}>{killer.name}</span> : null}
            <span style={{ opacity: 0.72 }}>{killer ? `  ${weapon}${entry.head ? translate(', head') : ''}  ` : translate('Out of bounds  ')}</span>
            <Dot color={victim.color} />
            <span style={{ fontFamily: HUD_HEAD }}>{victim.name}</span>
          </div>
        );
      })}
    </div>
  );
}

function TopBar({ session, hud, settings, compact, onScores, onView, onMenu }: { session: Session; hud: Store<HudState>; settings: Store<CitySettings>; compact: boolean; onScores: () => void; onView: () => void; onMenu: () => void }): React.ReactElement {
  useLanguage();
  const look = useHudLook();
  const timeLeft = useStore(hud, (state) => state.timeLeft);
  const muted = useStore(settings, (state) => state.muted);
  const rows = useLedgerRows(session);
  const mine = rows.find((row) => row.id === session.myId);
  const leader = rows[0];
  const feed = useLedgerFeed(session);
  const icon = (label: string, glyph: typeof IconPause, onPress: () => void): React.ReactElement => (
    <Button size="sm" variant="outline" color="secondary" uniform pill accessibility={{ label }} onPress={onPress} style={{ backgroundColor: look.palette.bg }}>
      <Glyph icon={glyph} size={ICON_SIZE} color={look.palette.link} />
    </Button>
  );
  return (
    <>
      <div style={{ position: 'absolute', top: compact ? 92 : 16, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: compact ? 8 : 12, pointerEvents: 'none' }}>
        <span aria-label={translate('Your eliminations')} style={{ minWidth: 40, padding: '4px 10px', borderRadius: 10, backgroundColor: GLASS, fontFamily: HUD_HEAD, fontSize: compact ? 16 : 20, color: ORANGE, textAlign: 'center' }}>
          {mine?.kills ?? 0}
        </span>
        <span role="timer" aria-label={translate('Time left')} style={{ padding: compact ? '4px 12px' : '6px 16px', borderRadius: 12, backgroundColor: GLASS, fontFamily: HUD_HEAD, fontSize: compact ? 18 : 24, color: LIMESTONE }}>
          {clock(timeLeft)}
        </span>
        <span aria-label={translate('Leader eliminations')} style={{ minWidth: 40, padding: '4px 10px', borderRadius: 10, backgroundColor: GLASS, fontFamily: HUD_HEAD, fontSize: compact ? 16 : 20, color: LIMESTONE, textAlign: 'center' }}>
          {leader && leader.id !== session.myId ? leader.kills : (rows[1]?.kills ?? 0)}
        </span>
      </div>
      <div style={{ position: 'absolute', top: 16, right: 16, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, pointerEvents: 'none', maxWidth: '60%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: ACTIVITY_CLOSE_SIZE, marginRight: ACTIVITY_CLOSE_SPACE - 16, pointerEvents: 'auto' }}>
          {compact ? icon('Switch view', IconEyeOpen, onView) : null}
          {compact ? icon('Scores', IconLeaderboard, onScores) : null}
          {icon(muted ? 'Turn the game sound on' : 'Mute the game', muted ? IconMute : IconVolumeFull, () => {
            settings.patch({ muted: !muted });
          })}
          {compact ? icon('Menu', IconPause, onMenu) : null}
        </div>
        <Feed session={session} entries={feed} compact={compact} />
      </div>
    </>
  );
}

function Vitals({ hud, compact }: { hud: Store<HudState>; compact: boolean }): React.ReactElement {
  useLanguage();
  const health = useStore(hud, (state) => state.health);
  const ammo = useStore(hud, (state) => ({ mag: state.mag, reserve: state.reserve, weapon: state.weapon, slot: state.slot, reloading: state.reloading }));
  const color = health > 60 ? LIMESTONE : health > 30 ? '#ffc35a' : '#ff6b6b';
  return (
    <>
      <div aria-label={translate('Health {0}', health)} style={{ position: 'absolute', left: compact ? 12 : 20, ...(compact ? { top: 12 } : { bottom: 20 }), display: 'flex', alignItems: 'center', gap: 10, padding: compact ? '4px 10px' : '6px 14px', borderRadius: 12, backgroundColor: GLASS, pointerEvents: 'none' }}>
        <span style={{ fontFamily: HUD_HEAD, fontSize: compact ? 18 : 26, color }}>{health}</span>
        <div style={{ width: compact ? 60 : 110, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
          <div style={{ width: `${health}%`, height: '100%', backgroundColor: color, transition: 'width 120ms linear' }} />
        </div>
      </div>
      <div aria-label={translate('{0}, {1} of {2}', ammo.weapon, ammo.mag, ammo.reserve)} style={{ position: 'absolute', ...(compact ? { left: 12, top: 50, alignItems: 'flex-start' } : { right: 20, bottom: 20, alignItems: 'flex-end' }), display: 'flex', flexDirection: 'column', gap: 4, pointerEvents: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: compact ? '4px 10px' : '6px 14px', borderRadius: 12, backgroundColor: GLASS }}>
          <span style={{ fontFamily: HUD_FONT, fontSize: compact ? 12 : 14, color: 'rgba(244,236,223,0.75)' }}>{ammo.reloading ? translate('Reloading') : ammo.weapon}</span>
          <span style={{ fontFamily: HUD_HEAD, fontSize: compact ? 18 : 26, color: ammo.mag === 0 ? '#ff6b6b' : LIMESTONE }}>{ammo.mag}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: compact ? 13 : 16, color: 'rgba(244,236,223,0.7)' }}>{`/ ${ammo.reserve}`}</span>
        </div>
        {compact ? null : (
          <div style={{ display: 'flex', gap: 6 }}>
            {([1, 2] as const).map((slot) => (
              <span key={slot} style={{ padding: '2px 8px', borderRadius: 8, backgroundColor: GLASS, fontFamily: HUD_FONT, fontSize: 12, color: slot === ammo.slot ? ORANGE : 'rgba(244,236,223,0.65)', border: `1px solid ${slot === ammo.slot ? ORANGE : 'transparent'}` }}>
                {`${slot} ${weaponIn(slot).name}`}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Center({ session, hud }: { session: Session; hud: Store<HudState> }): React.ReactElement | null {
  useLanguage();
  const state = useStore(hud, (value) => ({ alive: value.alive, respawnIn: value.respawnIn, killer: value.killer, countdown: value.countdown }));
  const phase = useStore(session.store, (value) => value.phase);
  if (phase === 'countdown' && state.countdown > 0) {
    return (
      <div aria-live="assertive" style={{ position: 'absolute', left: 0, right: 0, top: '30%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, pointerEvents: 'none' }}>
        <span style={{ fontFamily: HUD_FONT, fontSize: 16, color: LIMESTONE, padding: '4px 12px', borderRadius: 999, backgroundColor: GLASS }}>{translate('Match starts in')}</span>
        <span style={{ fontFamily: HUD_HEAD, fontSize: 64, lineHeight: '68px', color: LIMESTONE }}>{state.countdown}</span>
      </div>
    );
  }
  if (!state.alive && phase === 'live') {
    const killer = state.killer ? session.person(state.killer).name : null;
    return (
      <div aria-live="polite" style={{ position: 'absolute', left: 0, right: 0, top: '34%', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 18px', borderRadius: 14, backgroundColor: GLASS }}>
          <span style={{ fontFamily: HUD_HEAD, fontSize: 20, color: LIMESTONE }}>{killer ? translate('Eliminated by {0}', killer) : translate('Eliminated')}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: 14, color: 'rgba(244,236,223,0.8)' }}>{translate('Back in {0} s', state.respawnIn.toFixed(1))}</span>
        </div>
      </div>
    );
  }
  return null;
}

export function Hud({
  session,
  hud,
  settings,
  compact,
  onScores,
  onView,
  onMenu,
}: {
  session: Session;
  hud: Store<HudState>;
  settings: Store<CitySettings>;
  compact: boolean;
  onScores: () => void; onView: () => void;
  onMenu: () => void;
}): React.ReactElement {
  return (
    <>
      <Hurt hud={hud} />
      <Crosshair hud={hud} />
      <TopBar session={session} hud={hud} settings={settings} compact={compact} onScores={onScores} onView={onView} onMenu={onMenu} />
      <Vitals hud={hud} compact={compact} />
      <Center session={session} hud={hud} />
    </>
  );
}
