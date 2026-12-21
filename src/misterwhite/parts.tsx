import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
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
import { ROLE_NAMES, type Role, type Secret } from './rules';
import { playSound } from './sounds';

export const ART = {
  civ: './misterwhite/civilian.webp',
  uc: './misterwhite/undercover.webp',
  mw: './misterwhite/misterwhite.webp',
  back: './misterwhite/back.webp',
  front: './misterwhite/front.webp',
  hero: './misterwhite/hero.webp',
} as const;

const FACE: Record<Role, string> = {
  civ: './misterwhite/civilian-face.webp',
  uc: './misterwhite/undercover-face.webp',
  mw: './misterwhite/misterwhite-face.webp',
};

export const NAVY = '#0c1630';
const CARD_RATIO = 1.5;

interface Look {
  dark: boolean;
  bg: string;
  text: string;
  sub: string;
  border: string;
  panel: string;
  field: string;
  gold: string;
  danger: string;
  role: Record<Role, string>;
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
    gold: dark ? '#e6b450' : '#a8771c',
    danger: dark ? '#ff6b70' : '#d6363c',
    role: dark ? { civ: '#4fd08f', uc: '#ff6b70', mw: '#dcdee6' } : { civ: '#138a5a', uc: '#d6363c', mw: '#4c5163' },
  };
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
        className="mw-press"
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

export function Announce({ text }: { text: string }): React.ReactElement {
  return (
    <div
      aria-live="polite"
      aria-atomic
      style={{
        position: 'absolute',
        width: 1,
        height: 1,
        margin: -1,
        padding: 0,
        overflow: 'hidden',
        clip: 'rect(0 0 0 0)',
        whiteSpace: 'nowrap',
        border: 0,
      }}
    >
      {text}
    </div>
  );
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

export function remainingMs(at: number, ms: number, now: number): number {
  return Math.max(0, Math.min(ms, at + ms - now));
}

export function useElapsed(key: string, untilMs: number): number {
  const [clock, setClock] = useState({ key, elapsed: 0 });
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setClock({ key, elapsed });
      if (elapsed > untilMs) window.clearInterval(timer);
    }, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, [key, untilMs]);
  return clock.key === key ? clock.elapsed : 0;
}

export function Picture({
  src,
  alt,
  fit = 'cover',
  position = 'center',
  style,
}: {
  src: string;
  alt: string;
  fit?: 'cover' | 'contain';
  position?: string;
  style?: React.CSSProperties;
}): React.ReactElement {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      onLoad={() => {
        setLoaded(true);
      }}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: fit,
        objectPosition: position,
        opacity: loaded ? 1 : 0,
        transition: 'opacity 260ms ease',
        userSelect: 'none',
        ...style,
      }}
    />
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

interface FaceProps {
  person: Participant | null;
  name: string;
  color: string;
  avatar: string;
  avatarSize: AvatarSize;
  dim?: boolean;
}

export function Face({ person, name, color, avatar, avatarSize, dim = false }: FaceProps): React.ReactElement {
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
        filter: dim ? 'grayscale(1)' : undefined,
        opacity: dim ? 0.55 : 1,
        transition: 'opacity 300ms ease, filter 300ms ease',
      }}
    >
      <Avatar address={avatar} name={name} color={color} size={avatarSize} />
      {stream ? <LiveVideo stream={stream} mirrored={person?.isMe === true} /> : null}
    </div>
  );
}

export function FaceThumb({ role, size }: { role: Role; size: 24 | 32 | 48 | 64 }): React.ReactElement {
  return (
    <span
      style={{
        position: 'relative',
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 999,
        overflow: 'hidden',
        backgroundColor: NAVY,
      }}
    >
      <Picture src={FACE[role]} alt="" />
    </span>
  );
}

export function RoleChip({ role, count, size = 'md' }: { role: Role; count?: number; size?: 'sm' | 'md' }): React.ReactElement {
  const look = useLook();
  const small = size === 'sm';
  const label = count === undefined ? ROLE_NAMES[role] : `${count} ${count === 1 ? ROLE_NAMES[role] : pluralRole(role)}`;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: small ? 6 : 8,
        height: small ? 28 : 36,
        padding: small ? '0 10px 0 2px' : '0 14px 0 2px',
        borderRadius: 999,
        backgroundColor: withAlpha(look.role[role], look.dark ? 0.16 : 0.1),
        color: look.role[role],
        fontFamily: fontName.head,
        fontSize: small ? 13 : 15,
        whiteSpace: 'nowrap',
        flex: 'none',
      }}
    >
      <FaceThumb role={role} size={small ? 24 : 32} />
      {label}
    </span>
  );
}

export function pluralRole(role: Role): string {
  return role === 'civ' ? translate('Civilians') : role === 'uc' ? translate('Undercovers') : translate('Mister Whites');
}

export function TimerRing({
  at,
  ms,
  size,
  stroke,
  color,
  track,
  children,
}: {
  at: number;
  ms: number;
  size: number;
  stroke: number;
  color: string;
  track: string;
  children?: React.ReactNode;
}): React.ReactElement {
  const circleRef = useRef<SVGCircleElement | null>(null);
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  useEffect(() => {
    let frame = 0;
    const draw = (): void => {
      const left = ms > 0 ? remainingMs(at, ms, Date.now()) / ms : 0;
      circleRef.current?.setAttribute('stroke-dashoffset', String(length * (1 - left)));
      if (left > 0) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [at, ms, length]);
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          ref={circleRef}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={0}
        />
      </svg>
      <div style={{ position: 'absolute', inset: stroke + 2, borderRadius: 999, overflow: 'hidden' }}>{children}</div>
    </div>
  );
}

function SecondsLeft({ at, ms, color }: { at: number; ms: number; color: string }): React.ReactElement {
  const now = useClock(250);
  const seconds = Math.ceil(remainingMs(at, ms, now) / 1000);
  return (
    <span style={{ fontFamily: fontName.head, fontSize: 15, color, fontVariantNumeric: 'tabular-nums', minWidth: 30, textAlign: 'right' }}>
      {seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`}
    </span>
  );
}

export function TimerChip({ at, ms }: { at: number; ms: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const now = useClock(500);
  const urgent = remainingMs(at, ms, now) <= 5000;
  return (
    <div
      role="timer"
      aria-label={translate('Time left')}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        height: 40,
        padding: '0 12px 0 8px',
        borderRadius: 999,
        backgroundColor: look.bg,
        border: `1px solid ${look.border}`,
      }}
    >
      <TimerRing at={at} ms={ms} size={24} stroke={3} color={urgent ? look.danger : look.gold} track={withAlpha(look.text, 0.1)} />
      <SecondsLeft at={at} ms={ms} color={urgent ? look.danger : look.text} />
    </div>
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
  useLanguage();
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
      <div className="mw-fade" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(5, 8, 18, 0.55)', pointerEvents: 'none' }} />
      <section
        role="dialog"
        aria-label={title}
        className="mw-rise"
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
        <div className="mw-scroll" style={{ overflowY: 'auto', padding: '0 20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {children}
        </div>
      </section>
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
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
            className="mw-press"
            onClick={() => {
              if (!selected) onChange(option.value);
            }}
            style={{
              height: 34,
              padding: '0 14px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: selected ? look.text : withAlpha(look.text, 0.06),
              color: selected ? look.bg : look.text,
              fontFamily: fontName.sans,
              fontSize: 15,
              whiteSpace: 'nowrap',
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

export function TextInput({
  label,
  value,
  placeholder,
  maxLength,
  autoFocus = false,
  onChange,
  onSubmit,
}: {
  label: string;
  value: string;
  placeholder: string;
  maxLength: number;
  autoFocus?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      autoFocus={autoFocus}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="send"
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onSubmit();
        }
        event.stopPropagation();
      }}
      style={{
        flex: 1,
        minWidth: 0,
        height: 44,
        padding: '0 16px',
        borderRadius: 999,
        border: 'none',
        outline: 'none',
        backgroundColor: look.field,
        color: look.text,
        fontFamily: fontName.sans,
        fontSize: 17,
      }}
    />
  );
}

function useHold(onStart: () => void): { holding: boolean; handlers: React.HTMLAttributes<HTMLDivElement> } {
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    if (!holding) return;
    const stop = (): void => {
      setHolding(false);
    };
    window.addEventListener('blur', stop);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('blur', stop);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [holding]);
  const begin = (): void => {
    setHolding(true);
    onStart();
  };
  return {
    holding,
    handlers: {
      onPointerDown: (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        begin();
      },
      onKeyDown: (event) => {
        if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
          event.preventDefault();
          begin();
        }
      },
      onKeyUp: (event) => {
        if (event.key === ' ' || event.key === 'Enter') setHolding(false);
      },
      onContextMenu: (event) => {
        event.preventDefault();
      },
    },
  };
}

export function SecretCard({
  secret,
  width,
  peekWidth = 0,
  label = translate('Your card'),
}: {
  secret: Secret | null | undefined;
  width: number;
  peekWidth?: number;
  label?: string;
}): React.ReactElement {
  const { holding, handlers } = useHold(() => {
    playSound('flip');
  });
  const height = Math.round(width * CARD_RATIO);
  const small = width < 120;
  const peek = peekWidth > 0;
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label={translate('{0}. Press and hold to see your secret word', label)}
        aria-pressed={holding}
        {...handlers}
        style={{
          width,
          height,
          flex: 'none',
          perspective: 1200,
          cursor: 'pointer',
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transformStyle: 'preserve-3d',
            transition: 'transform 420ms cubic-bezier(0.2, 0.8, 0.2, 1)',
            transform: holding ? (peek ? 'translateY(-4px) scale(1.06)' : 'rotateY(180deg) scale(1.03)') : 'rotateY(0deg)',
          }}
        >
          <CardFace small={small}>
            <Picture src={ART.back} alt="" />
          </CardFace>
          {peek ? null : (
            <CardFace flipped small={small}>
              {holding ? <CardFront secret={secret} width={width} small={small} /> : null}
            </CardFace>
          )}
        </div>
      </div>
      {peek && holding ? (
        <div
          className="mw-fade"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            backgroundColor: 'rgba(5, 8, 18, 0.5)',
            perspective: 1400,
          }}
        >
          <div className="mw-peek" style={{ position: 'relative', width: peekWidth, height: Math.round(peekWidth * CARD_RATIO) }}>
            <CardFace small={false}>
              <CardFront secret={secret} width={peekWidth} small={false} />
            </CardFace>
          </div>
        </div>
      ) : null}
    </>
  );
}

function CardFace({
  flipped = false,
  small,
  children,
}: {
  flipped?: boolean;
  small: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: small ? 8 : 14,
        overflow: 'hidden',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        transform: flipped ? 'rotateY(180deg)' : undefined,
        backgroundColor: flipped ? '#efe4cf' : NAVY,
        boxShadow: small ? '0 1px 3px rgba(4, 8, 20, 0.28)' : '0 10px 30px rgba(4, 8, 20, 0.35), 0 2px 6px rgba(4, 8, 20, 0.25)',
      }}
    >
      {children}
    </div>
  );
}

function CardFront({ secret, width, small }: { secret: Secret | null | undefined; width: number; small: boolean }): React.ReactElement {
  useLanguage();
  if (secret === undefined) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Picture src={ART.front} alt="" />
        <div
          className="pg-skeleton"
          style={{
            position: 'relative',
            width: '56%',
            height: Math.max(10, width * 0.08),
            borderRadius: 999,
            backgroundColor: 'rgba(120, 90, 40, 0.25)',
          }}
        />
      </div>
    );
  }
  if (secret === null) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 14%' }}>
        <Picture src={ART.front} alt="" />
        <span
          style={{
            position: 'relative',
            fontFamily: fontName.sans,
            fontSize: Math.max(12, width * 0.07),
            lineHeight: 1.3,
            color: '#8a6a2c',
            textAlign: 'center',
          }}
        >
          {translate('Waiting for your card…')}
        </span>
      </div>
    );
  }
  if (secret.r === 'mw') {
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <Picture src={ART.mw} alt="" position="center 20%" />
        <div
          style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(8,14,32,0) 45%, rgba(8,14,32,0.92) 82%)' }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: small ? 8 : '9%',
            padding: '0 10%',
            textAlign: 'center',
            color: '#ffffff',
          }}
        >
          <div style={{ fontFamily: fontName.head, fontSize: Math.max(13, width * 0.105), lineHeight: 1.1 }}>{translate('You are Mister White')}</div>
          {small ? null : (
            <div
              style={{
                marginTop: 6,
                fontFamily: fontName.sans,
                fontSize: Math.max(12, width * 0.058),
                lineHeight: 1.25,
                color: 'rgba(255,255,255,0.78)',
              }}
            >
              {translate('No word for you. Listen, blend in, and guess theirs.')}
            </div>
          )}
        </div>
      </div>
    );
  }
  const scale = secret.w.length <= 6 ? 0.2 : secret.w.length <= 11 ? 0.15 : 0.11;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: small ? 4 : 10,
        padding: '0 12%',
      }}
    >
      <Picture src={ART.front} alt="" />
      <span
        style={{
          position: 'relative',
          fontFamily: fontName.sans,
          fontSize: Math.max(11, width * 0.055),
          letterSpacing: 2,
          textTransform: 'uppercase',
          color: '#8a6a2c',
        }}
      >
        {translate('Your word')}
      </span>
      <span
        style={{
          position: 'relative',
          fontFamily: fontName.head,
          fontSize: Math.max(15, width * scale),
          lineHeight: 1.05,
          color: '#1c1a17',
          textAlign: 'center',
          overflowWrap: 'anywhere',
        }}
      >
        {secret.w}
      </span>
    </div>
  );
}

export function RoleCard({
  role,
  width,
  title,
  subtitle,
}: {
  role: Role;
  width: number;
  title: string;
  subtitle?: string;
}): React.ReactElement {
  const height = Math.round(width * CARD_RATIO);
  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        flex: 'none',
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: NAVY,
        boxShadow: '0 18px 50px rgba(4, 8, 20, 0.45), 0 3px 10px rgba(4, 8, 20, 0.3)',
      }}
    >
      <Picture src={ART[role]} alt={ROLE_NAMES[role]} position="center 18%" />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(8,14,32,0) 48%, rgba(8,14,32,0.94) 84%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: '7%', padding: '0 8%', textAlign: 'center', color: '#ffffff' }}>
        <div style={{ fontFamily: fontName.head, fontSize: Math.max(18, width * 0.11), lineHeight: 1.08 }}>{title}</div>
        {subtitle ? (
          <div style={{ marginTop: 6, fontFamily: fontName.sans, fontSize: Math.max(13, width * 0.055), color: 'rgba(255,255,255,0.8)' }}>
            {subtitle}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function preloadArt(): void {
  for (const src of [ART.civ, ART.uc, ART.mw, ART.back, ART.front, ...Object.values(FACE)]) {
    const image = new Image();
    image.src = src;
  }
}

export const STYLES = `
@keyframes mw-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes mw-rise-in { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
@keyframes mw-pop-in { 0% { opacity: 0; transform: scale(0.4) } 70% { opacity: 1; transform: scale(1.12) } 100% { opacity: 1; transform: scale(1) } }
@keyframes mw-reveal-in { 0% { opacity: 0; transform: perspective(1200px) rotateY(-100deg) scale(0.8) } 60% { opacity: 1 } 100% { opacity: 1; transform: perspective(1200px) rotateY(0deg) scale(1) } }
@keyframes mw-breathe { 0%, 100% { transform: scale(1) } 50% { transform: scale(1.035) } }
@keyframes mw-glow { 0%, 100% { opacity: 0.55 } 50% { opacity: 1 } }
@keyframes mw-shake { 0%, 100% { transform: translateX(0) } 20%, 60% { transform: translateX(-6px) } 40%, 80% { transform: translateX(6px) } }
@keyframes mw-spot { 0%, 100% { transform: scale(1); opacity: 0.85 } 50% { transform: scale(1.08); opacity: 1 } }
@keyframes mw-peek-in { from { opacity: 0; transform: rotateY(-70deg) scale(0.86) } to { opacity: 1; transform: none } }
.mw-fade { animation: mw-fade-in 240ms ease both }
.mw-rise { animation: mw-rise-in 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.mw-pop { animation: mw-pop-in 360ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.mw-reveal { animation: mw-reveal-in 900ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.mw-breathe { animation: mw-breathe 1.6s ease-in-out infinite }
.mw-glow { animation: mw-glow 1.4s ease-in-out infinite }
.mw-shake { animation: mw-shake 420ms ease both }
.mw-spot { animation: mw-spot 2.4s ease-in-out infinite }
.mw-peek { animation: mw-peek-in 260ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.mw-press { transition: transform 120ms ease, background-color 160ms ease, opacity 160ms ease }
.mw-press:active:not(:disabled) { transform: scale(0.97) }
.mw-tile { transition: transform 160ms ease, opacity 300ms ease }
.mw-tile:active:not([aria-disabled='true']) { transform: scale(0.98) }
.mw-scroll { scrollbar-width: thin }
@media (prefers-reduced-motion: reduce) {
  .mw-fade, .mw-rise, .mw-pop, .mw-reveal, .mw-breathe, .mw-glow, .mw-shake, .mw-spot, .mw-peek { animation: none }
}
`;
