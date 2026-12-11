import { IconLeaderboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLeaderboard';
import { IconMap } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMap';
import { IconMute } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMute';
import { IconSettingsGear1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsGear1';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { HoverTip } from '../../components/Tips';
import { ACTIVITY_CLOSE_SIZE, ACTIVITY_CLOSE_SPACE, ICON_SIZE, POINTER_CAN_HOVER } from '../../ui';
import type { HudStores } from '../core/hud';
import { useStore } from '../core/store';
import type { GameContext, HudSlot } from '../core/types';
import { formatHour, HUD_FONT, HUD_HEAD, useHudLook, useShortFrame } from './styles';

function pulse(element: HTMLElement | null, peak = '1'): void {
  if (!element) return;
  element.style.transition = 'none';
  element.style.opacity = peak;
  void element.offsetWidth;
  element.style.transition = 'opacity 360ms ease-out';
  element.style.opacity = '0';
}

function Slots({
  ctx,
  stores,
  slot,
  compact,
  style,
}: {
  ctx: GameContext;
  stores: HudStores;
  slot: HudSlot;
  compact: boolean;
  style?: CSSProperties;
}): React.ReactElement | null {
  const mounts = useStore(stores.mounts, (list) => list.filter((item) => item.slot === slot));
  if (mounts.length === 0) return null;
  return (
    <div style={style}>
      {mounts.map((item) => (
        <item.component key={item.id} ctx={ctx} compact={compact} />
      ))}
    </div>
  );
}

export function Crosshair({ ctx, stores }: { ctx: GameContext; stores: HudStores }): React.ReactElement | null {
  const markerRef = useRef<HTMLDivElement | null>(null);
  const kind = useStore(stores.crosshair);
  const hit = useStore(stores.hit);
  const hidden = useStore(ctx.hudState, (state) => state.inCar || state.down);
  useEffect(() => {
    if (hit.key > 0) pulse(markerRef.current);
  }, [hit]);
  if (hidden || kind === 'none' || kind === 'scope') return null;
  const gap = kind === 'dot' ? 3 : kind === 'wide' ? 9 : 5;
  const length = kind === 'dot' ? 4 : 7;
  const markerColor = hit.kind === 'kill' ? '#ff3b30' : hit.kind === 'head' ? '#ffb000' : '#ffffff';
  return (
    <div aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
      {[
        { left: -1, top: -gap - length, width: 2, height: length },
        { left: -1, top: gap, width: 2, height: length },
        { left: -gap - length, top: -1, width: length, height: 2 },
        { left: gap, top: -1, width: length, height: 2 },
      ].map((bar) => (
        <div
          key={`${bar.left}:${bar.top}`}
          style={{ position: 'absolute', ...bar, backgroundColor: '#ffffff', outline: '1px solid rgba(20, 20, 30, 0.45)' }}
        />
      ))}
      <div style={{ position: 'absolute', left: -1.5, top: -1.5, width: 3, height: 3, borderRadius: 999, backgroundColor: '#ffffff' }} />
      <div
        ref={markerRef}
        style={{
          position: 'absolute',
          left: -12,
          top: -12,
          width: 24,
          height: 24,
          opacity: 0,
          backgroundImage: `linear-gradient(45deg, transparent 44%, ${markerColor} 44%, ${markerColor} 56%, transparent 56%), linear-gradient(-45deg, transparent 44%, ${markerColor} 44%, ${markerColor} 56%, transparent 56%)`,
        }}
      />
    </div>
  );
}

export function Hurt({ stores }: { stores: HudStores }): React.ReactElement {
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLDivElement | null>(null);
  const hurt = useStore(stores.hurt);
  useEffect(() => {
    if (hurt.key === 0) return;
    pulse(vignetteRef.current, String(Math.min(1, 0.45 + hurt.amount / 40)));
    if (hurt.angle !== null && arrowRef.current) {
      arrowRef.current.style.transform = `rotate(${-hurt.angle}rad)`;
      pulse(arrowRef.current);
    }
  }, [hurt]);
  return (
    <>
      <div
        ref={vignetteRef}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          opacity: 0,
          background: 'radial-gradient(ellipse at center, rgba(229,72,77,0) 55%, rgba(200,30,40,0.55) 100%)',
        }}
      />
      <div ref={arrowRef} style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, opacity: 0, pointerEvents: 'none' }}>
        <div
          style={{
            position: 'absolute',
            left: -26,
            top: -150,
            width: 52,
            height: 18,
            borderRadius: '50% 50% 0 0',
            background: 'linear-gradient(180deg, rgba(255,60,60,0.95), rgba(255,60,60,0))',
          }}
        />
      </div>
    </>
  );
}

const STAR_PATH = 'M12 2.6l2.75 5.9 6.45.75-4.78 4.4 1.27 6.37L12 16.8l-5.69 3.22 1.27-6.37-4.78-4.4 6.45-.75z';

function WantedStars({ wanted, evade, compact }: { wanted: number; evade: number; compact: boolean }): React.ReactElement | null {
  const starsRef = useRef<HTMLDivElement | null>(null);
  const hiding = evade >= 0;
  useEffect(() => {
    const element = starsRef.current;
    if (!element || !hiding || wanted <= 0) return;
    const blink = element.animate([{ opacity: 1 }, { opacity: 0.28 }], {
      duration: 460,
      iterations: Infinity,
      direction: 'alternate',
      easing: 'ease-in-out',
    });
    return () => {
      blink.cancel();
    };
  }, [hiding, wanted]);
  if (wanted <= 0) return null;
  const size = compact ? 18 : 22;
  return (
    <div
      role="status"
      aria-label={hiding ? `Wanted level ${wanted}, out of sight of the police` : `Wanted level ${wanted}`}
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}
    >
      <div ref={starsRef} style={{ display: 'flex', gap: 2 }}>
        {[1, 2, 3, 4, 5].map((star) => (
          <svg key={star} width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ display: 'block' }}>
            <path
              d={STAR_PATH}
              fill={star <= wanted ? '#ffffff' : 'rgba(255, 255, 255, 0.16)'}
              stroke={star <= wanted ? 'rgba(10, 12, 18, 0.55)' : 'rgba(255, 255, 255, 0.3)'}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
          </svg>
        ))}
      </div>
      {hiding ? (
        <div style={{ width: size * 5 + 8, height: 3, borderRadius: 2, backgroundColor: 'rgba(255, 255, 255, 0.2)', overflow: 'hidden' }}>
          <div
            style={{
              width: `${Math.round(evade * 100)}%`,
              height: '100%',
              borderRadius: 2,
              backgroundColor: '#ffffff',
              transition: 'width 160ms linear',
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function CashPop({ cash, compact }: { cash: number; compact: boolean }): React.ReactElement {
  const popRef = useRef<HTMLSpanElement | null>(null);
  const previous = useRef(cash);
  const [delta, setDelta] = useState(0);
  useEffect(() => {
    const change = cash - previous.current;
    previous.current = cash;
    if (change === 0) return;
    setDelta(change);
    const element = popRef.current;
    if (!element) return;
    for (const animation of element.getAnimations()) animation.cancel();
    element.animate(
      [
        { opacity: 1, transform: 'translateY(0px)' },
        { opacity: 1, transform: 'translateY(-4px)', offset: 0.3 },
        { opacity: 0, transform: 'translateY(-12px)' },
      ],
      { duration: 2200, easing: 'ease-out', fill: 'forwards' },
    );
  }, [cash]);
  return (
    <span
      ref={popRef}
      aria-hidden
      style={{
        position: 'absolute',
        right: '100%',
        top: compact ? 6 : 9,
        marginRight: 8,
        fontFamily: HUD_HEAD,
        fontSize: compact ? 15 : 17,
        color: delta >= 0 ? '#8ef0a8' : '#ff8a8f',
        opacity: 0,
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {delta >= 0 ? `+$${delta.toLocaleString('en-US')}` : `-$${(-delta).toLocaleString('en-US')}`}
    </span>
  );
}

function TopRight({ ctx, stores, compact }: { ctx: GameContext; stores: HudStores; compact: boolean }): React.ReactElement {
  const look = useHudLook();
  const muted = useStore(ctx.settings, (settings) => settings.muted);
  const feed = useStore(stores.feed);
  const wanted = useStore(ctx.hudState, (state) => state.wanted);
  const evade = useStore(ctx.hudState, (state) => state.evade);
  const hour = useStore(ctx.hudState, (state) => state.hour);
  const cash = useStore(ctx.economy.store, (state) => state.cash);
  const iconButton = (label: string, icon: typeof IconMap, onPress: () => void, tip: string): React.ReactElement => {
    const button = (
      <Button
        size="sm"
        variant="outline"
        color="secondary"
        uniform
        pill
        accessibility={{ label }}
        onPress={onPress}
        style={{ backgroundColor: look.palette.bg }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={look.palette.link} />
      </Button>
    );
    return POINTER_CAN_HOVER ? (
      <HoverTip label={tip} placement="below">
        {button}
      </HoverTip>
    ) : (
      button
    );
  };
  return (
    <div
      style={{
        position: 'absolute',
        top: 16,
        right: 16,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 8,
        pointerEvents: 'none',
        maxWidth: '60%',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minHeight: ACTIVITY_CLOSE_SIZE,
          marginRight: ACTIVITY_CLOSE_SPACE - 16,
          pointerEvents: 'auto',
        }}
      >
        {POINTER_CAN_HOVER ? null : (
          <Button
            size="sm"
            variant="outline"
            color="secondary"
            pill
            label="Scores"
            onPress={() => {
              ctx.ui.patch({ scoresOpen: !ctx.ui.get().scoresOpen });
            }}
            style={{ backgroundColor: look.palette.bg }}
          />
        )}
        {POINTER_CAN_HOVER
          ? iconButton('Scores', IconLeaderboard, () => ctx.ui.patch({ scoresOpen: !ctx.ui.get().scoresOpen }), 'Scores (Tab)')
          : null}
        {iconButton('Open the map', IconMap, () => ctx.map.store.set({ open: true }), 'Map (M)')}
        {iconButton('Game settings', IconSettingsGear1, () => ctx.ui.patch({ settingsOpen: true }), 'Settings')}
        {iconButton(
          muted ? 'Turn the game sound on' : 'Mute the game',
          muted ? IconMute : IconVolumeFull,
          () => ctx.settings.patch({ muted: !muted }),
          muted ? 'Sound on' : 'Mute',
        )}
      </div>
      <div
        style={{
          ...look.glass,
          position: 'relative',
          padding: compact ? '6px 10px' : '8px 14px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{ fontFamily: HUD_FONT, fontSize: compact ? 12 : 13, opacity: 0.8 }}>{formatHour(hour)}</span>
          <span aria-label="Cash" style={{ fontFamily: HUD_HEAD, fontSize: compact ? 16 : 20, color: '#8ef0a8' }}>
            {`$${cash.toLocaleString('en-US')}`}
          </span>
        </div>
        <WantedStars wanted={wanted} evade={evade} compact={compact} />
        <CashPop cash={cash} compact={compact} />
      </div>
      <Slots
        ctx={ctx}
        stores={stores}
        slot="top-right"
        compact={compact}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}
      />
      <div role="log" aria-label="Knockouts" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
        {feed.map((entry) => (
          <div key={entry.key} style={{ ...look.pill, fontSize: 13, padding: '4px 12px' }}>
            <span style={{ fontFamily: HUD_HEAD, color: entry.byColor }}>{entry.by}</span>
            <span style={{ color: look.palette.sub }}>
              {`  ${entry.verb ?? (entry.weapon === 'car' ? 'ran over' : 'knocked out')}${entry.solo ? '' : '  '}`}
            </span>
            {entry.solo ? null : <span style={{ fontFamily: HUD_HEAD, color: entry.color }}>{entry.name}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function BottomCenter({ ctx, stores, compact }: { ctx: GameContext; stores: HudStores; compact: boolean }): React.ReactElement {
  const look = useHudLook();
  const short = useShortFrame(ctx.root);
  const prompt = useStore(ctx.hudState, (state) => state.prompt);
  const inCar = useStore(ctx.hudState, (state) => state.inCar);
  const speed = useStore(ctx.hudState, (state) => state.speed);
  const units = useStore(ctx.settings, (settings) => settings.units);
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: compact ? (short ? 16 : 200) : 24,
        transform: 'translateX(-50%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      <Slots
        ctx={ctx}
        stores={stores}
        slot="bottom-center"
        compact={compact}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}
      />
      {prompt && !compact ? (
        <div style={{ ...look.pill, display: 'flex', alignItems: 'center', gap: 8 }}>
          {prompt.disabled ? null : (
            <span
              style={{
                minWidth: 22,
                height: 22,
                borderRadius: 6,
                border: `1px solid ${look.palette.border}`,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: HUD_HEAD,
                fontSize: 12,
              }}
            >
              E
            </span>
          )}
          <span style={prompt.disabled ? { color: look.palette.sub } : undefined}>{prompt.label}</span>
        </div>
      ) : null}
      {inCar ? (
        <div style={{ ...look.glass, padding: '6px 16px', display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontFamily: HUD_HEAD, fontSize: 26 }}>{units === 'mph' ? Math.round(speed * 0.6214) : speed}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: 13, opacity: 0.8 }}>{units === 'mph' ? 'mph' : 'km/h'}</span>
        </div>
      ) : null}
    </div>
  );
}

function Knockout({ ctx }: { ctx: GameContext }): React.ReactElement | null {
  const look = useHudLook();
  const down = useStore(ctx.hudState, (state) => state.down);
  const knockedBy = useStore(ctx.hudState, (state) => state.knockedBy);
  const respawnIn = useStore(ctx.hudState, (state) => state.respawnIn);
  if (!down) return null;
  return (
    <div
      role="status"
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        pointerEvents: 'none',
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.05), rgba(0,0,0,0.45))',
      }}
    >
      <span style={{ fontFamily: HUD_HEAD, fontSize: 44, color: '#ffffff', letterSpacing: 0.5 }}>Knocked out</span>
      <span style={look.pill}>{`by ${knockedBy} · back in ${respawnIn}`}</span>
    </div>
  );
}

function Toast({ ctx, stores, compact }: { ctx: GameContext; stores: HudStores; compact: boolean }): React.ReactElement | null {
  const look = useHudLook();
  const toast = useStore(stores.toast);
  const short = useShortFrame(ctx.root);
  if (!toast) return null;
  const place: CSSProperties = !compact
    ? { top: 76, maxWidth: 'calc(100% - 420px)', minWidth: 'min(320px, calc(100% - 32px))' }
    : short
      ? { top: 16, maxWidth: 'calc(100% - 480px)', minWidth: 200 }
      : { top: 'max(244px, 30%)', maxWidth: 'calc(100% - 48px)' };
  return (
    <div
      role="status"
      style={{
        ...look.pill,
        position: 'absolute',
        left: '50%',
        transform: 'translateX(-50%)',
        boxSizing: 'border-box',
        width: 'max-content',
        whiteSpace: 'normal',
        textAlign: 'center',
        padding: '8px 16px',
        borderRadius: 18,
        lineHeight: '20px',
        fontFamily: HUD_HEAD,
        fontSize: compact ? 15 : 16,
        color: toast.tone === 'bad' ? '#e5484d' : look.palette.link,
        pointerEvents: 'none',
        ...place,
      }}
    >
      {toast.text}
    </div>
  );
}

export function Hud({ ctx, stores, compact }: { ctx: GameContext; stores: HudStores; compact: boolean }): React.ReactElement {
  return (
    <>
      <Hurt stores={stores} />
      <Crosshair ctx={ctx} stores={stores} />
      <Slots ctx={ctx} stores={stores} slot="center" compact={compact} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
      <Slots
        ctx={ctx}
        stores={stores}
        slot="top-center"
        compact={compact}
        style={{
          position: 'absolute',
          top: compact ? 120 : 16,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          gap: 8,
          pointerEvents: 'none',
        }}
      />
      <Slots
        ctx={ctx}
        stores={stores}
        slot="top-left"
        compact={compact}
        style={{ position: 'absolute', top: 72, left: compact ? 160 : 16, display: 'flex', flexDirection: 'column', gap: 8 }}
      />
      <TopRight ctx={ctx} stores={stores} compact={compact} />
      <BottomCenter ctx={ctx} stores={stores} compact={compact} />
      <Slots
        ctx={ctx}
        stores={stores}
        slot="bottom-right"
        compact={compact}
        style={{
          position: 'absolute',
          right: 16,
          bottom: compact ? 260 : 64,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 8,
        }}
      />
      <Knockout ctx={ctx} />
      <Toast ctx={ctx} stores={stores} compact={compact} />
      <Slots ctx={ctx} stores={stores} slot="overlay" compact={compact} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    </>
  );
}
