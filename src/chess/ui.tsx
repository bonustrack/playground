import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { HoverTip } from '../components/Tips';
import { ICON_SIZE } from '../ui';
import { PIECE_VIEWBOX, pieceOutline } from './pieces';
import type { PieceSymbol } from './rules';

export type IconComponent = Parameters<typeof Glyph>[0]['icon'];

export function useElementSize<T extends HTMLElement>(): [React.RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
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
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, size];
}

export function Figurine({ type, color, size }: { type: PieceSymbol; color: string; size: number }): React.ReactElement {
  return (
    <svg viewBox={PIECE_VIEWBOX} width={size} height={size} aria-hidden style={{ flex: 'none', display: 'block' }}>
      {pieceOutline(type).map((d, index) => (
        <path key={index} d={d} fill={color} stroke={color} strokeWidth={4} strokeLinejoin="round" />
      ))}
    </svg>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  active = false,
  size = 'md',
  tip = true,
}: {
  icon: IconComponent;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tip?: boolean;
}): React.ReactElement {
  const palette = useKitPalette();
  const button = (
    <Button
      size={size}
      variant={active ? 'soft' : 'ghost'}
      color="secondary"
      uniform
      pill
      disabled={disabled}
      accessibility={{ label }}
      onPress={onPress}
    >
      <Glyph icon={icon} size={ICON_SIZE} color={active ? palette.link : palette.sub} />
    </Button>
  );
  return tip ? (
    <HoverTip label={label} placement="above">
      {button}
    </HoverTip>
  ) : (
    button
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  large = false,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (value: T) => void;
  large?: boolean;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 999, backgroundColor: palette.inputBg }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.label}
            className="pg-chess-press"
            onClick={() => {
              onChange(option.value);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              height: large || options.some((item) => item.icon) ? 40 : 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              border: 'none',
              borderRadius: 999,
              cursor: 'pointer',
              backgroundColor: selected ? palette.bg : 'transparent',
              color: selected ? palette.link : palette.sub,
              fontFamily: fontName.sans,
              fontSize: large ? 15 : 14,
              whiteSpace: 'nowrap',
              padding: '0 10px',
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

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="pg-chess-row"
      onClick={() => {
        onChange(!on);
      }}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '10px 12px',
        border: 'none',
        borderRadius: 12,
        backgroundColor: 'transparent',
        cursor: 'pointer',
        color: palette.link,
        fontFamily: fontName.sans,
        fontSize: 15,
        textAlign: 'left',
      }}
    >
      <span>{label}</span>
      <span
        style={{
          width: 36,
          height: 22,
          flex: 'none',
          borderRadius: 999,
          padding: 3,
          boxSizing: 'border-box',
          backgroundColor: on ? palette.link : palette.border,
          display: 'flex',
          justifyContent: on ? 'flex-end' : 'flex-start',
          transition: 'background-color 120ms ease',
        }}
      >
        <span style={{ width: 16, height: 16, borderRadius: 999, backgroundColor: palette.bg }} />
      </span>
    </button>
  );
}

export function SectionTitle({ text, trailing }: { text: string; trailing?: React.ReactNode }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 24 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{text}</span>
      {trailing}
    </div>
  );
}

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'live' | 'warn' }): React.ReactElement {
  const palette = useKitPalette();
  const color = tone === 'live' ? '#d6453d' : tone === 'warn' ? '#c78d05' : palette.sub;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 22,
        padding: '0 8px',
        borderRadius: 999,
        backgroundColor: tone === 'neutral' ? palette.inputBg : withAlpha(color, 0.12),
        color,
        fontFamily: fontName.sans,
        fontSize: 13,
        whiteSpace: 'nowrap',
      }}
    >
      {tone === 'live' ? <span className="pg-chess-live-dot" style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: color }} /> : null}
      {text}
    </span>
  );
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 20000) {
    const tenths = Math.floor(clamped / 100);
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`;
  }
  const total = Math.ceil(clamped / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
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

export function Skeleton({ width, height, radius = 8 }: { width: number | string; height: number; radius?: number }): React.ReactElement {
  const palette = useKitPalette();
  return <div className="pg-skeleton" style={{ width, height, borderRadius: radius, backgroundColor: palette.border, flex: 'none' }} />;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
