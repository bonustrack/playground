import { useText } from './language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconMapPin } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMapPin';
import { IconPackage } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPackage';
import { IconPeopleVersus } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPeopleVersus';
import { IconRunShortcut } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconRunShortcut';
import { IconUser } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconUser';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, type AvatarSize } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import type { Square, Team } from './rules';
import type { Level } from './words';

export const HERO = './croquis/hero.webp';

export interface Look {
  dark: boolean;
  bg: string;
  text: string;
  sub: string;
  border: string;
  panel: string;
  field: string;
  accent: string;
  good: string;
  warn: string;
  danger: string;
  team: Record<Team, string>;
}

export function useLook(): Look {
  const palette = useKitPalette();
  const dark = useKitScheme() === 'dark';
  return {
    dark,
    bg: palette.bg,
    text: palette.link,
    sub: palette.sub,
    border: palette.border,
    panel: dark ? '#17181b' : '#f4f5f7',
    field: palette.inputBg,
    accent: dark ? '#ff8a4c' : '#e8590c',
    good: dark ? '#4fd08f' : '#1f8a4c',
    warn: dark ? '#f5c451' : '#b7791f',
    danger: dark ? '#ff6b70' : '#d6363c',
    team: dark ? { 0: '#ff7b7b', 1: '#5cb2ff' } : { 0: '#e03131', 1: '#1c6fd6' },
  };
}

export const TEAM_NAMES = { 0: 'Red team', 1: 'Blue team' } as const satisfies Record<Team, string>;
export const SQUARE_NAMES = {
  object: 'Object',
  action: 'Action',
  place: 'Place',
  person: 'Person or animal',
  all: 'Everyone plays',
} as const satisfies Record<Square, string>;
export const LEVEL_NAMES = { 0: 'Easy', 1: 'Medium', 2: 'Hard', 3: 'Very hard' } as const satisfies Record<Level, string>;
export const SQUARE_ICONS: Record<Square, typeof IconPackage> = {
  object: IconPackage,
  action: IconRunShortcut,
  place: IconMapPin,
  person: IconUser,
  all: IconPeopleVersus,
};

export function squareColor(square: Square, dark: boolean): string {
  const light: Record<Square, string> = { object: '#d9480f', action: '#2b8a3e', place: '#1c6fd6', person: '#c2255c', all: '#7048e8' };
  const night: Record<Square, string> = { object: '#ff8a4c', action: '#51cf66', place: '#5cb2ff', person: '#f783ac', all: '#9775fa' };
  return (dark ? night : light)[square];
}

export function useSize(): [React.RefCallback<HTMLDivElement>, { width: number; height: number }] {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const observerRef = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null): void => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box)
        setSize((current) =>
          current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height },
        );
    });
    observer.observe(element);
    observerRef.current = observer;
  }, []);
  return [ref, size];
}

export function useClock(intervalMs: number, running = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [intervalMs, running]);
  return now;
}

export function RoundButton({
  label,
  icon,
  expanded,
  onPress,
}: {
  label: string;
  icon: typeof IconCrossSmall;
  expanded?: boolean;
  onPress: () => void;
}): React.ReactElement {
  const look = useLook();
  const active = expanded === true;
  return (
    <HoverTip label={label} placement="below">
      <button
        type="button"
        aria-label={label}
        aria-haspopup={expanded === undefined ? undefined : 'menu'}
        aria-expanded={expanded}
        className="cq-press"
        onClick={onPress}
        style={{
          width: 40,
          height: 40,
          flex: 'none',
          borderRadius: 999,
          border: `1px solid ${look.border}`,
          backgroundColor: active ? look.text : look.bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={active ? look.bg : look.text} />
      </button>
    </HoverTip>
  );
}

function LiveVideo({ stream, mirrored }: { stream: MediaStream; mirrored: boolean }): React.ReactElement {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setShowing(false);
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);
  return (
    <video
      ref={videoRef}
      muted
      autoPlay
      playsInline
      onLoadedData={() => {
        setShowing(true);
      }}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transform: mirrored ? 'scaleX(-1)' : undefined,
        opacity: showing ? 1 : 0,
        transition: 'opacity 200ms ease',
      }}
    />
  );
}

export function Face({
  person,
  name,
  color,
  avatar,
  avatarSize,
}: {
  person: Participant | null;
  name: string;
  color: string;
  avatar: string;
  avatarSize: AvatarSize;
}): React.ReactElement {
  const look = useLook();
  const stream = person?.camOn === true && person.stream !== null && person.stream.getVideoTracks().length > 0 ? person.stream : null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: withAlpha(color, look.dark ? 0.22 : 0.16),
      }}
    >
      <Avatar address={avatar} name={name} color={color} size={avatarSize} />
      {stream ? <LiveVideo stream={stream} mirrored={person?.isMe === true} /> : null}
    </div>
  );
}

export function FaceBubble({
  person,
  name,
  color,
  avatar,
  size,
  ring,
}: {
  person: Participant | null;
  name: string;
  color: string;
  avatar: string;
  size: 32 | 48 | 64 | 128;
  ring?: string;
}): React.ReactElement {
  const inner: AvatarSize = size === 128 ? 64 : size === 64 ? 48 : size === 48 ? 32 : 24;
  return (
    <span
      style={{
        position: 'relative',
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 999,
        overflow: 'hidden',
        display: 'block',
        boxSizing: 'border-box',
        outline: ring ? `3px solid ${ring}` : undefined,
        outlineOffset: ring ? 2 : undefined,
      }}
    >
      <Face person={person} name={name} color={color} avatar={avatar} avatarSize={inner} />
    </span>
  );
}

export function Sheet({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const palette = useKitPalette();
  useEffect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
    };
  }, [onClose]);
  return (
    <div
      style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cq-fade" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(5, 8, 18, 0.55)', pointerEvents: 'none' }} />
      <section
        role="dialog"
        aria-label={title}
        className="cq-rise"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: wide ? 640 : 520,
          maxHeight: 'calc(100% - 24px)',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '20px 20px 0 0',
          backgroundColor: look.bg,
          borderTop: `1px solid ${look.border}`,
          overflow: 'hidden',
        }}
      >
        <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 12px 10px 20px', flex: 'none' }}>
          <span style={{ flex: 1, fontFamily: fontName.head, fontSize: 20, color: look.text }}>{title}</span>
          <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: translate('Close') }} onPress={onClose}>
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
          </Button>
        </header>
        <div className="cq-scroll" style={{ overflowY: 'auto', padding: '0 20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {children}
        </div>
      </section>
    </div>
  );
}

export function Segmented<T extends string | number | boolean>({
  label,
  options,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            className="cq-press"
            onClick={() => {
              if (!selected) onChange(option.value);
            }}
            style={{
              height: 34,
              padding: '0 14px',
              borderRadius: 999,
              border: 'none',
              cursor: disabled ? 'default' : 'pointer',
              backgroundColor: selected ? look.text : withAlpha(look.text, 0.06),
              color: selected ? look.bg : look.text,
              fontFamily: fontName.sans,
              fontSize: 15,
              whiteSpace: 'nowrap',
              opacity: disabled && !selected ? 0.6 : 1,
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.text }}>{label}</span>
        {hint ? <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function SquareChip({ square, size = 'md', label }: { square: Square; size?: 'sm' | 'md'; label?: string }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const color = squareColor(square, look.dark);
  const small = size === 'sm';
  const bare = label === '';
  return (
    <span
      role={bare ? 'img' : undefined}
      aria-label={bare ? translate(SQUARE_NAMES[square]) : undefined}
      title={bare ? translate(SQUARE_NAMES[square]) : undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: small ? 28 : 32,
        padding: bare ? '0 4px' : small ? '0 10px 0 6px' : '0 12px 0 8px',
        borderRadius: 999,
        backgroundColor: withAlpha(color, look.dark ? 0.18 : 0.12),
        color,
        fontFamily: fontName.head,
        fontSize: small ? 13 : 14,
        whiteSpace: 'nowrap',
        flex: 'none',
      }}
    >
      <Glyph icon={SQUARE_ICONS[square]} size={ICON_SIZE} color={color} />
      {label ?? translate(SQUARE_NAMES[square])}
    </span>
  );
}

export function Splash({
  at,
  text,
  color,
  ms = 1500,
}: {
  at: number;
  text: string;
  color: string;
  ms?: number;
}): React.ReactElement | null {
  const now = useClock(200, true);
  if (at <= 0 || now - at > ms || now < at - 1000) return null;
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 5,
      }}
    >
      <span
        className="cq-splash"
        style={{
          fontFamily: fontName.head,
          fontSize: 64,
          lineHeight: 1,
          color,
          padding: '14px 28px',
          borderRadius: 24,
          backgroundColor: 'rgba(255,255,255,0.92)',
          animationDuration: `${ms}ms`,
        }}
      >
        {text}
      </span>
    </div>
  );
}

export function Skeleton({ style }: { style: React.CSSProperties }): React.ReactElement {
  const look = useLook();
  return <div className="pg-skeleton" style={{ borderRadius: 12, backgroundColor: look.panel, ...style }} />;
}

export const STYLES = `
@keyframes cq-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes cq-rise-in { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
@keyframes cq-pop-in { 0% { opacity: 0; transform: scale(0.5) } 70% { opacity: 1; transform: scale(1.08) } 100% { opacity: 1; transform: scale(1) } }
@keyframes cq-pulse { 0%, 100% { transform: scale(1) } 50% { transform: scale(1.12) } }
@keyframes cq-shake { 0%, 100% { transform: translateX(0) } 20%, 60% { transform: translateX(-5px) } 40%, 80% { transform: translateX(5px) } }
@keyframes cq-flip-in { 0% { opacity: 0; transform: perspective(900px) rotateX(-90deg) } 100% { opacity: 1; transform: perspective(900px) rotateX(0) } }
@keyframes cq-grow { from { transform: scaleY(0) } to { transform: scaleY(1) } }
@keyframes cq-shine { 0% { transform: translateX(-120%) rotate(18deg) } 100% { transform: translateX(220%) rotate(18deg) } }
@keyframes cq-float { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }
@keyframes cq-letter { 0% { opacity: 0; transform: translateY(-10px) scale(1.4) } 100% { opacity: 1; transform: none } }
@keyframes cq-splash { 0% { opacity: 0; transform: scale(0.55) } 18% { opacity: 1; transform: scale(1.08) } 30% { transform: scale(1) } 75% { opacity: 1 } 100% { opacity: 0; transform: scale(1.04) } }
@keyframes cq-glow { 0%, 100% { opacity: 0.45 } 50% { opacity: 1 } }
.cq-fade { animation: cq-fade-in 240ms ease both }
.cq-rise { animation: cq-rise-in 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.cq-pop { animation: cq-pop-in 380ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.cq-pulse { animation: cq-pulse 1s ease-in-out infinite }
.cq-shake { animation: cq-shake 380ms ease both }
.cq-flip { animation: cq-flip-in 520ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.cq-grow { transform-origin: bottom; animation: cq-grow 700ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.cq-float { animation: cq-float 2.6s ease-in-out infinite }
.cq-letter { animation: cq-letter 420ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.cq-glow { animation: cq-glow 1.6s ease-in-out infinite }
.cq-splash { animation: cq-splash 1.5s cubic-bezier(0.2, 0.8, 0.2, 1) both }
.cq-press { transition: transform 120ms ease, background-color 160ms ease, opacity 160ms ease }
.cq-press:active:not(:disabled) { transform: scale(0.96) }
.cq-scroll { scrollbar-width: thin }
.cq-shine { position: absolute; top: -20%; bottom: -20%; width: 30%; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.55), rgba(255,255,255,0)); animation: cq-shine 2.8s ease-in-out infinite; pointer-events: none }
@media (prefers-reduced-motion: reduce) {
  .cq-fade, .cq-rise, .cq-pop, .cq-pulse, .cq-shake, .cq-flip, .cq-grow, .cq-float, .cq-letter, .cq-glow, .cq-shine, .cq-splash { animation: none }
}
`;
