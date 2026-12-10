import { useEffect, useRef, type CSSProperties } from 'react';
import { createStore, useStore, type Store } from '../core/store';
import type { GameContext, HudSlotProps } from '../core/types';
import type { CityWeapon } from '../packets';
import { HUD_FONT, HUD_HEAD } from '../ui/styles';
import { weaponIcon } from './icons';
import { SLOT_ORDER, WEAPONS, type WeaponKind } from './specs';

export type CrosshairStyle = 'gun' | 'shotgun' | 'melee' | 'throw' | 'rocket' | 'none';

export interface WeaponHud {
  visible: boolean;
  driveBy: boolean;
  weapon: CityWeapon;
  kind: WeaponKind;
  clip: number;
  reserve: number;
  clipSize: number;
  grenades: number;
  reloading: boolean;
  reloadMs: number;
  reloadKey: number;
  scoped: boolean;
  zoom: number;
  breath: number;
  steady: boolean;
  scopeKey: number;
  wheel: boolean;
  wheelTouch: boolean;
  hover: CityWeapon | null;
  owned: CityWeapon[];
  ammo: Partial<Record<CityWeapon, number>>;
}

interface Danger {
  angle: number;
  distance: number;
  active: boolean;
}

export interface WeaponLive {
  spread: number;
  crosshair: CrosshairStyle;
  cook: number;
  hitKey: number;
  hitKind: 'hit' | 'head' | 'kill';
  dangers: Danger[];
  scopeX: number;
  scopeY: number;
  range: number;
}

export interface WeaponUiApi {
  ctx: GameContext;
  store: Store<WeaponHud>;
  live: WeaponLive;
  pick: (id: CityWeapon) => void;
  closeWheel: () => void;
}

export function createWeaponHud(): { store: Store<WeaponHud>; live: WeaponLive } {
  return {
    store: createStore<WeaponHud>({
      visible: false,
      driveBy: false,
      weapon: 'pistol',
      kind: 'gun',
      clip: 12,
      reserve: -1,
      clipSize: 12,
      grenades: 0,
      reloading: false,
      reloadMs: 0,
      reloadKey: 0,
      scoped: false,
      zoom: 4,
      breath: 1,
      steady: false,
      scopeKey: 0,
      wheel: false,
      wheelTouch: false,
      hover: null,
      owned: ['pistol', 'fists'],
      ammo: {},
    }),
    live: {
      spread: 0.01,
      crosshair: 'gun',
      cook: 0,
      hitKey: 0,
      hitKind: 'hit',
      dangers: [0, 1, 2].map(() => ({ angle: 0, distance: 0, active: false })),
      scopeX: 0,
      scopeY: 0,
      range: 0,
    },
  };
}

const glass: CSSProperties = {
  backgroundColor: 'rgba(12, 14, 20, 0.52)',
  color: '#ffffff',
  borderRadius: 12,
  fontFamily: HUD_FONT,
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
};

function Icon({
  id,
  height,
  color = '#ffffff',
  style,
}: {
  id: CityWeapon;
  height: 24 | 32 | 48 | 64;
  color?: string;
  style?: CSSProperties;
}): React.ReactElement {
  return (
    <img src={weaponIcon(id, color)} alt="" draggable={false} width={height * 2} height={height} style={{ display: 'block', ...style }} />
  );
}

function WeaponCard({ api, compact }: { api: WeaponUiApi; compact: boolean }): React.ReactElement | null {
  const hud = useStore(api.store, (state) => ({
    visible: state.visible || state.driveBy,
    weapon: state.weapon,
    kind: state.kind,
    clip: state.clip,
    reserve: state.reserve,
    clipSize: state.clipSize,
    grenades: state.grenades,
    reloading: state.reloading,
    reloadMs: state.reloadMs,
    reloadKey: state.reloadKey,
  }));
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || !hud.reloading) return;
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(0)';
    void bar.offsetWidth;
    bar.style.transition = `transform ${hud.reloadMs}ms linear`;
    bar.style.transform = 'scaleX(1)';
  }, [hud.reloadKey, hud.reloading, hud.reloadMs]);
  if (!hud.visible) return null;
  const low = hud.kind === 'gun' && hud.clip <= Math.ceil(hud.clipSize * 0.25);
  const clipColor = hud.clip === 0 && hud.kind !== 'melee' ? '#ff6b6b' : low ? '#ffc861' : '#ffffff';
  const iconHeight = compact ? 24 : 32;
  const showGrenades = hud.grenades > 0 && hud.weapon !== 'grenade';
  return (
    <div
      aria-label="Weapon"
      style={{
        ...glass,
        padding: compact ? '6px 10px' : '8px 12px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 4,
        pointerEvents: 'none',
        minWidth: compact ? 0 : 150,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 12 }}>
        <Icon id={hud.weapon} height={iconHeight} />
        {hud.kind === 'melee' ? null : (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, minWidth: compact ? 36 : 56, justifyContent: 'flex-end' }}>
            <span style={{ fontFamily: HUD_HEAD, fontSize: compact ? 18 : 24, color: clipColor, lineHeight: 1 }}>{hud.clip}</span>
            {hud.reserve >= 0 && hud.kind !== 'throw' ? (
              <span style={{ fontFamily: HUD_FONT, fontSize: compact ? 13 : 15, opacity: 0.7, lineHeight: 1 }}>{`/ ${hud.reserve}`}</span>
            ) : null}
          </div>
        )}
      </div>
      {hud.reloading ? (
        <div style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: 12, opacity: 0.85, alignSelf: 'flex-end' }}>Reloading</span>
          <div style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
            <div
              ref={barRef}
              style={{ height: '100%', backgroundColor: '#ffffff', transformOrigin: 'left center', transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      ) : null}
      {showGrenades ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, opacity: 0.85 }}>
          <Icon id="grenade" height={24} style={{ marginRight: -12 }} />
          <span style={{ fontFamily: HUD_HEAD, fontSize: 13 }}>{`× ${hud.grenades}`}</span>
        </div>
      ) : null}
    </div>
  );
}

const HIT_COLORS = { hit: '#ffffff', head: '#ffc23d', kill: '#ff453a' } as const;

function Crosshair({ api }: { api: WeaponUiApi }): React.ReactElement | null {
  const visible = useStore(api.store, (state) => (state.visible || state.driveBy) && !state.wheel && !state.scoped);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const linesRef = useRef<(HTMLDivElement | null)[]>([]);
  const circleRef = useRef<HTMLDivElement | null>(null);
  const bracketRef = useRef<HTMLDivElement | null>(null);
  const cookRef = useRef<SVGCircleElement | null>(null);
  const markerRef = useRef<HTMLDivElement | null>(null);
  const markerLines = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (!visible) return;
    let frame = 0;
    let shownKey = api.live.hitKey;
    let markerAt = -Infinity;
    let gap = 6;
    const ctx = api.ctx;
    const tick = (): void => {
      frame = requestAnimationFrame(tick);
      const live = api.live;
      const height = ctx.root.clientHeight || 600;
      const fov = (ctx.three.camera.fov * Math.PI) / 180;
      const target = Math.max(3, (Math.tan(live.spread) / Math.tan(fov / 2)) * (height / 2));
      gap += (target - gap) * 0.35;
      const style = live.crosshair;
      const lines = linesRef.current;
      const showLines = style === 'gun' || style === 'rocket';
      for (const [index, line] of lines.entries()) {
        if (!line) continue;
        line.style.display = showLines ? 'block' : 'none';
        const offset = gap + 1;
        const transforms = [
          `translate(-1px, ${-offset - 8}px)`,
          `translate(-1px, ${offset}px)`,
          `translate(${-offset - 8}px, -1px)`,
          `translate(${offset}px, -1px)`,
        ];
        line.style.transform = transforms[index] ?? '';
      }
      if (circleRef.current) {
        circleRef.current.style.display = style === 'shotgun' ? 'block' : 'none';
        const size = Math.max(14, gap * 2);
        circleRef.current.style.width = `${size}px`;
        circleRef.current.style.height = `${size}px`;
        circleRef.current.style.transform = `translate(${-size / 2 - 1.5}px, ${-size / 2 - 1.5}px)`;
      }
      if (bracketRef.current) bracketRef.current.style.display = style === 'rocket' ? 'block' : 'none';
      if (cookRef.current) {
        const length = 2 * Math.PI * 13;
        cookRef.current.style.display = style === 'throw' && live.cook > 0 ? 'block' : 'none';
        cookRef.current.style.strokeDashoffset = String(length * (1 - live.cook));
        cookRef.current.style.stroke = live.cook > 0.75 ? '#ff453a' : '#ffffff';
      }
      if (live.hitKey !== shownKey) {
        shownKey = live.hitKey;
        markerAt = performance.now();
        const color = HIT_COLORS[live.hitKind];
        for (const line of markerLines.current) if (line) line.style.backgroundColor = color;
      }
      if (markerRef.current) {
        const age = (performance.now() - markerAt) / (live.hitKind === 'hit' ? 260 : 420);
        const opacity = Math.max(0, 1 - age);
        markerRef.current.style.opacity = String(opacity);
        const grow = live.hitKind === 'hit' ? 1 : 1.35;
        markerRef.current.style.transform = `scale(${grow * (1.25 - Math.min(1, age) * 0.25)})`;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [api, visible]);
  if (!visible) return null;
  const bar = (index: number, vertical: boolean): React.ReactElement => (
    <div
      key={index}
      ref={(element) => {
        linesRef.current[index] = element;
      }}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: vertical ? 2 : 8,
        height: vertical ? 8 : 2,
        backgroundColor: '#ffffff',
        outline: '1px solid rgba(15, 15, 25, 0.45)',
      }}
    />
  );
  return (
    <div ref={rootRef} aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
      {bar(0, true)}
      {bar(1, true)}
      {bar(2, false)}
      {bar(3, false)}
      <div
        ref={circleRef}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          borderRadius: 999,
          border: '1.5px solid rgba(255,255,255,0.9)',
          boxSizing: 'content-box',
          display: 'none',
        }}
      />
      <div ref={bracketRef} style={{ position: 'absolute', left: -22, top: -16, width: 44, height: 32, display: 'none' }}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: 8,
            border: '2px solid #ffffff',
            borderRight: 'none',
            borderRadius: '4px 0 0 4px',
          }}
        />
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            bottom: 0,
            width: 8,
            border: '2px solid #ffffff',
            borderLeft: 'none',
            borderRadius: '0 4px 4px 0',
          }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          left: -2,
          top: -2,
          width: 4,
          height: 4,
          borderRadius: 999,
          backgroundColor: '#ffffff',
          outline: '1px solid rgba(15,15,25,0.35)',
        }}
      />
      <svg width={32} height={32} viewBox="0 0 32 32" style={{ position: 'absolute', left: -16, top: -16, overflow: 'visible' }}>
        <circle
          ref={cookRef}
          cx={16}
          cy={16}
          r={13}
          fill="none"
          stroke="#ffffff"
          strokeWidth={3}
          strokeDasharray={String(2 * Math.PI * 13)}
          transform="rotate(-90 16 16)"
          style={{ display: 'none' }}
        />
      </svg>
      <div ref={markerRef} style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, opacity: 0 }}>
        {[45, 135, 225, 315].map((angle, index) => (
          <div
            key={angle}
            ref={(element) => {
              markerLines.current[index] = element;
            }}
            style={{
              position: 'absolute',
              left: -1,
              top: -1,
              width: 2.5,
              height: 9,
              backgroundColor: '#ffffff',
              transformOrigin: '1px 1px',
              transform: `rotate(${angle}deg) translateY(7px)`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function ScopeOverlay({ api, compact }: { api: WeaponUiApi; compact: boolean }): React.ReactElement | null {
  const scope = useStore(api.store, (state) => ({
    scoped: state.scoped && state.visible,
    zoom: state.zoom,
    breath: state.breath,
    steady: state.steady,
    scopeKey: state.scopeKey,
  }));
  const lensRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const rangeRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!scope.scoped) return;
    let frame = 0;
    const tick = (): void => {
      frame = requestAnimationFrame(tick);
      if (lensRef.current) lensRef.current.style.transform = `translate(${api.live.scopeX}px, ${api.live.scopeY}px)`;
      if (rangeRef.current) {
        const text = api.live.range > 0 ? `${Math.round(api.live.range)} m` : '---';
        if (rangeRef.current.textContent !== text) rangeRef.current.textContent = text;
      }
    };
    frame = requestAnimationFrame(tick);
    const hint = hintRef.current;
    if (hint) {
      hint.style.transition = 'none';
      hint.style.opacity = '1';
      void hint.offsetWidth;
      hint.style.transition = 'opacity 600ms ease 3200ms';
      hint.style.opacity = '0';
    }
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [api, scope.scoped, scope.scopeKey]);
  if (!scope.scoped) return null;
  const lens = 92;
  const bar = (x: number, y: number, w: number, h: number, key: string): React.ReactElement => (
    <rect key={key} x={x} y={y} width={w} height={h} fill="#0a0a0a" />
  );
  const dots: React.ReactElement[] = [];
  for (let step = 1; step <= 4; step++) {
    const offset = step * 11;
    dots.push(<circle key={`r${step}`} cx={offset} cy={0} r={1.25} fill="#0a0a0a" />);
    dots.push(<circle key={`l${step}`} cx={-offset} cy={0} r={1.25} fill="#0a0a0a" />);
    dots.push(<circle key={`d${step}`} cx={0} cy={offset} r={1.25} fill="#0a0a0a" />);
    dots.push(<circle key={`u${step}`} cx={0} cy={-offset} r={1.25} fill="#0a0a0a" />);
  }
  return (
    <div aria-label="Sniper scope" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      <div ref={lensRef} style={{ position: 'absolute', inset: 0 }}>
        <svg
          width="100%"
          height="100%"
          viewBox="-100 -100 200 200"
          preserveAspectRatio="xMidYMid meet"
          style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
        >
          <defs>
            <radialGradient id="city-scope-lens" cx="0" cy="0" r={lens} gradientUnits="userSpaceOnUse">
              <stop offset="0.7" stopColor="rgba(0,0,0,0)" />
              <stop offset="0.93" stopColor="rgba(8,18,28,0.4)" />
              <stop offset="1" stopColor="rgba(0,0,0,0.88)" />
            </radialGradient>
            <mask id="city-scope-mask">
              <rect x="-2000" y="-2000" width="4000" height="4000" fill="#ffffff" />
              <circle cx="0" cy="0" r={lens} fill="#000000" />
            </mask>
          </defs>
          <circle cx="0" cy="0" r={lens} fill="url(#city-scope-lens)" />
          <rect x="-2000" y="-2000" width="4000" height="4000" fill="#040404" mask="url(#city-scope-mask)" />
          <circle cx="0" cy="0" r={lens} fill="none" stroke="#000000" strokeWidth="2" />
          {bar(-lens, -0.35, lens - 9, 0.7, 'h1')}
          {bar(9, -0.35, lens - 9, 0.7, 'h2')}
          {bar(-0.35, -lens, 0.7, lens - 9, 'v1')}
          {bar(-0.35, 9, 0.7, lens - 9, 'v2')}
          {bar(-lens, -1.3, lens * 0.42, 2.6, 'hp1')}
          {bar(lens * 0.58, -1.3, lens * 0.42, 2.6, 'hp2')}
          {bar(-1.3, lens * 0.58, 2.6, lens * 0.42, 'vp1')}
          {bar(-1.3, -lens, 2.6, lens * 0.42, 'vp2')}
          {dots}
          <circle cx="0" cy="0" r="0.6" fill="#d42a2a" />
        </svg>
      </div>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          bottom: compact ? 280 : 40,
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontFamily: HUD_HEAD, fontSize: 15, color: '#ffffff', opacity: 0.85 }}>{`${scope.zoom}×`}</span>
          <span
            ref={rangeRef}
            style={{ fontFamily: HUD_HEAD, fontSize: 15, color: '#ffffff', opacity: 0.85, minWidth: 48, textAlign: 'center' }}
          >
            ---
          </span>
          <div style={{ width: 120, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.round(scope.breath * 100)}%`,
                backgroundColor: scope.steady ? '#8ef0a8' : scope.breath < 0.2 ? '#ff6b6b' : '#ffffff',
                transition: 'width 120ms linear',
              }}
            />
          </div>
        </div>
        <div ref={hintRef} style={{ fontFamily: HUD_FONT, fontSize: 13, color: '#ffffff', opacity: 0.85, whiteSpace: 'nowrap' }}>
          {api.ctx.input.touch ? 'Hold Steady to hold your breath' : 'Hold Shift to hold your breath · Wheel to zoom'}
        </div>
      </div>
    </div>
  );
}

function sector(index: number, count: number, inner: number, outer: number): string {
  const gap = 0.012;
  const start = (index / count) * Math.PI * 2 - Math.PI / 2 - Math.PI / count + gap;
  const end = ((index + 1) / count) * Math.PI * 2 - Math.PI / 2 - Math.PI / count - gap;
  const point = (radius: number, angle: number): string =>
    `${(Math.cos(angle) * radius).toFixed(2)} ${(Math.sin(angle) * radius).toFixed(2)}`;
  return `M ${point(outer, start)} A ${outer} ${outer} 0 0 1 ${point(outer, end)} L ${point(inner, end)} A ${inner} ${inner} 0 0 0 ${point(inner, start)} Z`;
}

export function wheelIndexAt(x: number, y: number): number {
  const angle = Math.atan2(y, x) + Math.PI / 2 + Math.PI / SLOT_ORDER.length;
  const turn = (angle / (Math.PI * 2) + 1) % 1;
  return Math.floor(turn * SLOT_ORDER.length) % SLOT_ORDER.length;
}

function WeaponWheel({ api, compact }: { api: WeaponUiApi; compact: boolean }): React.ReactElement | null {
  const wheel = useStore(api.store, (state) => ({
    open: state.wheel && state.visible,
    touch: state.wheelTouch,
    hover: state.hover,
    weapon: state.weapon,
    owned: state.owned,
    ammo: state.ammo,
  }));
  if (!wheel.open) return null;
  const frameHeight = api.ctx.root.clientHeight || 700;
  const frameWidth = api.ctx.root.clientWidth || 700;
  const size = Math.round(Math.min(compact ? 300 : 400, frameHeight * 0.56, frameWidth * 0.86));
  const outer = 96;
  const inner = 40;
  const count = SLOT_ORDER.length;
  const focus = wheel.hover ?? wheel.weapon;
  const spec = WEAPONS[focus];
  const focusAmmo = wheel.ammo[focus];
  return (
    <div
      role="dialog"
      aria-label="Weapon wheel"
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: wheel.touch ? 'rgba(6, 8, 12, 0.62)' : 'radial-gradient(circle at center, rgba(0,0,0,0.28), rgba(0,0,0,0.55))',
        pointerEvents: wheel.touch ? 'auto' : 'none',
        zIndex: 10,
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) api.closeWheel();
      }}
    >
      <svg width={size} height={size} viewBox="-100 -100 200 200" style={{ overflow: 'visible' }}>
        {SLOT_ORDER.map((id, index) => {
          const owned = wheel.owned.includes(id);
          const active = id === focus;
          const mid = (index / count) * Math.PI * 2 - Math.PI / 2;
          const radius = (outer + inner) / 2 + 2;
          const cx = Math.cos(mid) * radius;
          const cy = Math.sin(mid) * radius;
          const rounds = wheel.ammo[id];
          return (
            <g
              key={id}
              role="button"
              aria-label={owned ? WEAPONS[id].label : `${WEAPONS[id].label}, not owned yet`}
              style={{ cursor: owned ? 'pointer' : 'default', pointerEvents: wheel.touch ? 'auto' : 'none' }}
              onPointerDown={(event) => {
                event.stopPropagation();
                if (owned) api.pick(id);
              }}
            >
              <path
                d={sector(index, count, inner, outer)}
                fill={active ? 'rgba(255,255,255,0.22)' : 'rgba(14,16,22,0.62)'}
                stroke={active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.12)'}
                strokeWidth={active ? 1.4 : 0.8}
              />
              <image href={weaponIcon(id, owned ? '#ffffff' : 'rgba(255,255,255,0.28)')} x={cx - 17} y={cy - 12} width={34} height={17} />
              <text
                x={cx}
                y={cy + 14}
                textAnchor="middle"
                fontFamily={HUD_FONT}
                fontSize={7}
                fill={owned ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.3)'}
              >
                {owned ? (rounds === undefined ? '' : rounds < 0 ? '∞' : String(rounds)) : ''}
              </text>
              <text x={cx} y={cy - 15} textAnchor="middle" fontFamily={HUD_HEAD} fontSize={6.5} fill="rgba(255,255,255,0.55)">
                {String(WEAPONS[id].slot)}
              </text>
            </g>
          );
        })}
        <circle
          cx={0}
          cy={0}
          r={inner - 3}
          fill="rgba(14,16,22,0.7)"
          role="button"
          aria-label="Close the weapon wheel"
          style={{ pointerEvents: wheel.touch ? 'auto' : 'none', cursor: 'pointer' }}
          onPointerDown={(event) => {
            event.stopPropagation();
            api.closeWheel();
          }}
        />
        <text x={0} y={-3} textAnchor="middle" fontFamily={HUD_HEAD} fontSize={8.5} fill="#ffffff">
          {spec.short}
        </text>
        <text x={0} y={9} textAnchor="middle" fontFamily={HUD_FONT} fontSize={7} fill="rgba(255,255,255,0.7)">
          {focusAmmo === undefined ? 'Melee' : focusAmmo < 0 ? 'Unlimited' : `${focusAmmo} left`}
        </text>
      </svg>
      {compact ? null : (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: `calc(50% + ${size / 2 + 14}px)`,
            transform: 'translateX(-50%)',
            display: 'grid',
            gridTemplateColumns: 'auto 96px',
            columnGap: 10,
            rowGap: 5,
            alignItems: 'center',
            ...glass,
            padding: '10px 14px',
          }}
        >
          {(['Damage', 'Fire rate', 'Range', 'Accuracy'] as const).map((label, index) => (
            <div key={label} style={{ display: 'contents' }}>
              <span style={{ fontSize: 12, opacity: 0.8 }}>{label}</span>
              <div style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.round((spec.stats[index] ?? 0) * 100)}%`, backgroundColor: '#ffffff' }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function GrenadeWarning({ api }: { api: WeaponUiApi }): React.ReactElement | null {
  const visible = useStore(api.store, (state) => state.visible && !state.wheel);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (!visible) return;
    let frame = 0;
    const tick = (): void => {
      frame = requestAnimationFrame(tick);
      for (const [index, danger] of api.live.dangers.entries()) {
        const element = refs.current[index];
        if (!element) continue;
        if (!danger.active) {
          element.style.opacity = '0';
          continue;
        }
        const closeness = Math.max(0, 1 - danger.distance / 10);
        element.style.opacity = String(0.55 + closeness * 0.45);
        element.style.transform = `rotate(${danger.angle}rad) translateY(-118px) rotate(${-danger.angle}rad) scale(${0.85 + closeness * 0.3})`;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [api, visible]);
  if (!visible) return null;
  return (
    <div aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          style={{
            position: 'absolute',
            left: -20,
            top: -20,
            width: 40,
            height: 40,
            borderRadius: 999,
            border: '2px solid #ff453a',
            backgroundColor: 'rgba(20, 8, 8, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0,
            transformOrigin: '20px 20px',
          }}
        >
          <img src={weaponIcon('grenade', '#ffffff')} alt="" width={48} height={24} draggable={false} style={{ marginLeft: 1 }} />
        </div>
      ))}
    </div>
  );
}

export function weaponHudComponents(
  api: WeaponUiApi,
): Record<'card' | 'crosshair' | 'scope' | 'wheel' | 'warning', React.ComponentType<HudSlotProps>> {
  return {
    card: ({ compact }) => <WeaponCard api={api} compact={compact} />,
    crosshair: () => <Crosshair api={api} />,
    scope: ({ compact }) => <ScopeOverlay api={api} compact={compact} />,
    wheel: ({ compact }) => <WeaponWheel api={api} compact={compact} />,
    warning: () => <GrenadeWarning api={api} />,
  };
}
