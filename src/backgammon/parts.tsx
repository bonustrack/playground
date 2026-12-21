import { translate, useLanguage } from '../language';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { IconUser } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconUser';
import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import type { Side } from './rules';

type IconComponent = Parameters<typeof Glyph>[0]['icon'];

export const ART = {
  wood: './backgammon/wood.webp',
  leather: './backgammon/leather.webp',
  felt: './backgammon/felt.webp',
  ivory: './backgammon/ivory.webp',
  ebony: './backgammon/ebony.webp',
  hero: './backgammon/hero.webp',
} as const;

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

export function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function Checker({ side, size, ghost = false }: { side: Side; size: number; ghost?: boolean }): React.ReactElement {
  return (
    <img
      src={side === 'a' ? ART.ivory : ART.ebony}
      alt=""
      draggable={false}
      aria-hidden
      style={{ display: 'block', width: size, height: size, flex: 'none', opacity: ghost ? 0.45 : 1, pointerEvents: 'none' }}
    />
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

export function RoundButton({
  label,
  icon,
  onPress,
  active = false,
}: {
  label: string;
  icon: IconComponent;
  onPress: () => void;
  active?: boolean;
}): React.ReactElement {
  const look = useLook();
  return (
    <HoverTip label={label} placement="below">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active || undefined}
        className="bg-press"
        onClick={onPress}
        style={{
          width: 40,
          height: 40,
          flex: 'none',
          borderRadius: 999,
          border: `1px solid ${look.border}`,
          backgroundColor: active ? look.panel : look.bg,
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
            className="bg-press"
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

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        onChange(!checked);
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        width: '100%',
        minHeight: 40,
        padding: '0 4px',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        fontFamily: fontName.sans,
        fontSize: 14,
        color: look.text,
        textAlign: 'left',
      }}
    >
      <span style={{ flex: 1 }}>{label}</span>
      <span
        aria-hidden
        style={{
          position: 'relative',
          width: 40,
          height: 24,
          borderRadius: 999,
          flex: 'none',
          backgroundColor: checked ? look.good : look.border,
          transition: 'background-color 160ms ease',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: 3,
            width: 18,
            height: 18,
            borderRadius: 999,
            backgroundColor: '#ffffff',
            transform: `translateX(${checked ? 16 : 0}px)`,
            transition: 'transform 160ms ease',
          }}
        />
      </span>
    </button>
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
      className="bg-rise"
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
      {children ? <div style={{ display: 'flex', gap: 6, flex: 'none', flexWrap: 'wrap' }}>{children}</div> : null}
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
      {tone === 'live' ? <span className="bg-live-dot" style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: color }} /> : null}
      {text}
    </span>
  );
}

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.73, 0.73],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.27, 0.25],
    [0.73, 0.25],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.75],
    [0.73, 0.75],
  ],
};

const FACES: readonly { value: number; transform: string }[] = [
  { value: 1, transform: 'rotateY(0deg)' },
  { value: 6, transform: 'rotateY(180deg)' },
  { value: 2, transform: 'rotateX(90deg)' },
  { value: 5, transform: 'rotateX(-90deg)' },
  { value: 3, transform: 'rotateY(90deg)' },
  { value: 4, transform: 'rotateY(-90deg)' },
];

const SHOW: Record<number, readonly [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [-90, 0], 5: [90, 0], 3: [0, -90], 4: [0, 90] };

function Face({ value, size, transform }: { value: number; size: number; transform: string }): React.ReactElement {
  const pip = size * 0.17;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: size * 0.16,
        background: 'radial-gradient(circle at 30% 25%, #fffdf6 0%, #f4ecd9 55%, #e2d4b5 100%)',
        border: `${Math.max(1, size * 0.02)}px solid rgba(120, 96, 60, 0.35)`,
        boxSizing: 'border-box',
        transform: `${transform} translateZ(${size / 2}px)`,
        backfaceVisibility: 'hidden',
      }}
    >
      {(PIPS[value] ?? []).map(([x, y], index) => (
        <span
          key={index}
          style={{
            position: 'absolute',
            left: x * size - pip / 2,
            top: y * size - pip / 2,
            width: pip,
            height: pip,
            borderRadius: 999,
            background: 'radial-gradient(circle at 40% 35%, #3a3330 0%, #141110 70%)',
          }}
        />
      ))}
    </div>
  );
}

export interface DieProps {
  value: number | null;
  size: number;
  used?: boolean;
  roll: string;
  from: number;
  delay?: number;
  onThrow?: () => void;
}

function seeded(text: string): () => number {
  let state = 2166136261;
  for (const character of text) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
}

export function Die({ value, size, used = false, roll, from, delay = 0, onThrow }: DieProps): React.ReactElement {
  useLanguage();
  const cubeRef = useRef<HTMLDivElement | null>(null);
  const landed = useRef('');
  const throwRef = useRef(onThrow);
  useLayoutEffect(() => {
    throwRef.current = onThrow;
  });
  const random = seeded(roll);
  const twist = (random() - 0.5) * 30;
  const [x, y] = value ? (SHOW[value] ?? [0, 0]) : [0, 0];
  const rest = `translate3d(0px, 0px, 0px) rotateX(${x}deg) rotateY(${y}deg) rotateZ(${twist}deg)`;

  useLayoutEffect(() => {
    const element = cubeRef.current;
    if (!element || value === null || landed.current === roll) return;
    landed.current = roll;
    throwRef.current?.();
    if (reducedMotion()) return;
    const spinX = x + 360 * (2 + Math.floor(random() * 2)) * (random() < 0.5 ? -1 : 1);
    const spinY = y + 360 * (1 + Math.floor(random() * 2)) * (random() < 0.5 ? -1 : 1);
    const start = `translate3d(${from * size * 2.6}px, ${(random() - 0.5) * size * 1.4}px, 0px) rotateX(${spinX}deg) rotateY(${spinY}deg) rotateZ(${twist + 200}deg)`;
    const middle = `translate3d(${from * size * 0.5}px, ${(random() - 0.5) * size * 0.3}px, 0px) rotateX(${x + (spinX - x) * 0.18}deg) rotateY(${y + (spinY - y) * 0.18}deg) rotateZ(${twist + 30}deg)`;
    element.animate(
      [
        { transform: start, opacity: 0, offset: 0 },
        { transform: middle, opacity: 1, offset: 0.55, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { transform: rest, opacity: 1, offset: 1 },
      ],
      { duration: 620, delay, easing: 'cubic-bezier(0.25, 0.6, 0.35, 1)', fill: 'backwards' },
    );
  });

  return (
    <div
      aria-label={value ? translate('Die showing {0}', value) : translate('Rolling die')}
      role="img"
      style={{
        width: size,
        height: size,
        perspective: size * 11,
        flex: 'none',
        opacity: used ? 0.38 : 1,
        transition: 'opacity 200ms ease',
      }}
    >
      <div
        ref={cubeRef}
        className={value === null ? 'bg-spin' : undefined}
        style={{
          position: 'relative',
          width: size,
          height: size,
          transformStyle: 'preserve-3d',
          transform: value === null ? undefined : rest,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: size * 0.04,
            background: '#e9dec6',
            transform: 'translateZ(0px)',
            borderRadius: size * 0.1,
          }}
        />
        {FACES.map((face) => (
          <Face key={face.value} value={face.value} size={size} transform={face.transform} />
        ))}
      </div>
    </div>
  );
}

export function CubeFace({ value, size, offered = false }: { value: number; size: number; offered?: boolean }): React.ReactElement {
  useLanguage();
  return (
    <div
      role="img"
      aria-label={translate('Doubling cube at {0}', value)}
      className={offered ? 'bg-pulse' : undefined}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.16,
        background: 'linear-gradient(145deg, #fbf6ea 0%, #efe4cb 60%, #dccaa3 100%)',
        border: `${Math.max(1, size * 0.04)}px solid #b39a6b`,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: fontName.head,
        fontSize: size * (value >= 10 ? 0.44 : 0.52),
        lineHeight: 1,
        color: '#3b2a17',
        flex: 'none',
      }}
    >
      {value === 1 ? 64 : value}
    </div>
  );
}
