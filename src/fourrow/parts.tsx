import { translate, useLanguage } from '../language';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { IconUser } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconUser';
import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import type { Side } from './rules';

type IconComponent = Parameters<typeof Glyph>[0]['icon'];

interface Look {
  dark: boolean;
  bg: string;
  text: string;
  sub: string;
  border: string;
  panel: string;
  good: string;
  warn: string;
  danger: string;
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
    panel: palette.inputBg,
    good: dark ? '#5cc48a' : '#1f8a4c',
    warn: dark ? '#f0a75a' : '#b45f06',
    danger: dark ? '#ff6b70' : '#d6363c',
  };
}

export function useSize(): [React.RefCallback<HTMLDivElement>, { width: number; height: number }] {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const observerRef = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null): void => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!element) return;
    const measure = (): void => {
      setSize((current) =>
        current.width === element.clientWidth && current.height === element.clientHeight
          ? current
          : { width: element.clientWidth, height: element.clientHeight },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observerRef.current = observer;
  }, []);
  return [ref, size];
}

export function useTicker(active: boolean, intervalMs: number): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const tick = (): void => {
      setNow(performance.now());
    };
    const frame = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, intervalMs);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [active, intervalMs]);
  return now;
}

const DISC = {
  a: {
    get name() { return translate('Ivory'); },
    base: '#efe5cf',
    face: 'radial-gradient(circle at 34% 30%, #fffaf0 0%, #f3e9d3 42%, #dccaa6 100%)',
    rim: '#cdb88f',
    mark: '',
  },
  b: {
    get name() { return translate('Teal'); },
    base: '#1d6b6f',
    face: 'radial-gradient(circle at 34% 30%, #5aa9a7 0%, #23787a 44%, #134c50 100%)',
    rim: '#0f3f42',
    mark: 'rgba(214, 245, 238, 0.72)',
  },
} as const;

export function Disc({ side, size, ghost = false }: { side: Side; size: number; ghost?: boolean }): React.ReactElement {
  const look = DISC[side];
  const rim = Math.max(1, Math.round(size * 0.06));
  return (
    <span
      aria-hidden
      style={{
        position: 'relative',
        display: 'block',
        width: size,
        height: size,
        borderRadius: 999,
        flex: 'none',
        boxSizing: 'border-box',
        background: look.face,
        border: `${rim}px solid ${look.rim}`,
        opacity: ghost ? 0.4 : 1,
      }}
    >
      <span
        style={{
          position: 'absolute',
          inset: '16%',
          borderRadius: 999,
          border: `${Math.max(1, Math.round(size * 0.035))}px solid ${side === 'a' ? 'rgba(160, 132, 84, 0.35)' : 'rgba(8, 40, 42, 0.45)'}`,
        }}
      />
      {look.mark ? (
        <span
          style={{ position: 'absolute', inset: '33%', borderRadius: 999, border: `${Math.max(1.5, size * 0.05)}px solid ${look.mark}` }}
        />
      ) : null}
    </span>
  );
}

export function PersonAvatar({
  name,
  color,
  avatar,
  kind,
  size,
}: {
  name: string;
  color: string;
  avatar: string;
  kind: 'person' | 'bot' | 'empty';
  size: 32 | 48 | 64;
}): React.ReactElement {
  const dark = useKitScheme() === 'dark';
  if (kind === 'person') return <Avatar address={avatar} name={name} color={color} size={size} />;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        flex: 'none',
        backgroundColor: kind === 'bot' ? (dark ? '#2a3440' : '#dfe7ef') : dark ? '#26282b' : '#eceef1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Glyph
        icon={kind === 'bot' ? IconCuteRobot : IconUser}
        size={ICON_SIZE}
        color={kind === 'bot' ? (dark ? '#a9c1d9' : '#40566c') : dark ? '#7a7a7e' : '#8a929d'}
      />
    </div>
  );
}

export function CameraBubble({ person, size }: { person: Participant; size: 32 | 48 }): React.ReactElement {
  useLanguage();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !person.stream) return;
    video.srcObject = person.stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [person.stream]);
  return (
    <div style={{ width: size, height: size, borderRadius: 999, overflow: 'hidden', flex: 'none', backgroundColor: '#000000' }}>
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        aria-label={translate('{0} camera', person.name)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', transform: person.isMe ? 'scaleX(-1)' : undefined }}
      />
    </div>
  );
}

export function RoundButton({ label, icon, onPress }: { label: string; icon: IconComponent; onPress: () => void }): React.ReactElement {
  const look = useLook();
  return (
    <HoverTip label={label} placement="below">
      <button
        type="button"
        aria-label={label}
        className="fr-press"
        onClick={onPress}
        style={{
          width: 40,
          height: 40,
          flex: 'none',
          borderRadius: 999,
          border: `1px solid ${look.border}`,
          backgroundColor: look.bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={look.text} />
      </button>
    </HoverTip>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}): React.ReactElement {
  const look = useLook();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 999, backgroundColor: look.panel, opacity: disabled ? 0.55 : 1 }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.label}
            disabled={disabled}
            className="fr-press"
            onClick={() => {
              onChange(option.value);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              border: 'none',
              borderRadius: 999,
              cursor: disabled ? 'default' : 'pointer',
              backgroundColor: selected ? look.bg : 'transparent',
              color: selected ? look.text : look.sub,
              fontFamily: fontName.sans,
              fontSize: 14,
              whiteSpace: 'nowrap',
              padding: '0 8px',
            }}
          >
            {option.icon}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Banner({
  text,
  tone = 'neutral',
  children,
}: {
  text: string;
  tone?: 'neutral' | 'good' | 'warn';
  children?: React.ReactNode;
}): React.ReactElement {
  const look = useLook();
  const background = tone === 'good' ? withAlpha(look.good, 0.12) : tone === 'warn' ? withAlpha(look.warn, 0.14) : look.panel;
  return (
    <div
      role="status"
      className="fr-rise"
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        padding: '10px 12px',
        borderRadius: 14,
        backgroundColor: background,
      }}
    >
      <span style={{ flex: '1 1 140px', fontFamily: fontName.sans, fontSize: 14, color: look.text, lineHeight: '20px' }}>{text}</span>
      {children ? <div style={{ display: 'flex', gap: 6, flex: 'none' }}>{children}</div> : null}
    </div>
  );
}

export function Skeleton({ width, height, radius = 8 }: { width: number | string; height: number; radius?: number }): React.ReactElement {
  const look = useLook();
  return <div className="pg-skeleton" style={{ width, height, borderRadius: radius, backgroundColor: look.border, flex: 'none' }} />;
}

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'live' }): React.ReactElement {
  const look = useLook();
  const color = tone === 'live' ? '#d6453d' : look.sub;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 24,
        padding: '0 9px',
        borderRadius: 999,
        backgroundColor: tone === 'neutral' ? look.panel : withAlpha(color, 0.12),
        color,
        fontFamily: fontName.sans,
        fontSize: 13,
        whiteSpace: 'nowrap',
      }}
    >
      {tone === 'live' ? <span className="fr-live-dot" style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: color }} /> : null}
      {text}
    </span>
  );
}

export function formatSeconds(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
