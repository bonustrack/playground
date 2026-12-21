import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconCrown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrown';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, type AvatarSize } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import { StreamVideo } from '../meet/media';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { roleName, type Naming, type Role } from './rules';

export interface Look {
  dark: boolean;
  bg: string;
  text: string;
  sub: string;
  border: string;
  panel: string;
  gold: string;
  danger: string;
  accent: string;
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
    gold: dark ? '#e6b450' : '#a8771c',
    danger: dark ? '#ff6b70' : '#d6363c',
    accent: '#b8860b',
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
      if (box) setSize((current) => (current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height }));
    });
    observer.observe(element);
    observerRef.current = observer;
  }, []);
  return [ref, size];
}

export function RoundButton({ label, icon, active = false, onPress }: { label: string; icon: typeof IconCrossSmall; active?: boolean; onPress: () => void }): React.ReactElement {
  const look = useLook();
  return (
    <HoverTip label={label} placement="below">
      <button
        type="button"
        aria-label={label}
        className="pr-press"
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

export function PillButton({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  size = 'md',
  grow = false,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'secondary' | 'gold' | 'danger';
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  grow?: boolean;
}): React.ReactElement {
  const look = useLook();
  const colors = {
    primary: { bg: look.text, fg: look.bg },
    secondary: { bg: withAlpha(look.text, 0.08), fg: look.text },
    gold: { bg: '#f2c14e', fg: '#2a1d00' },
    danger: { bg: look.danger, fg: '#ffffff' },
  }[tone];
  const height = size === 'lg' ? 48 : size === 'md' ? 40 : 32;
  return (
    <button
      type="button"
      className="pr-press"
      disabled={disabled}
      onClick={onPress}
      style={{
        height,
        padding: `0 ${size === 'sm' ? 14 : 20}px`,
        flex: grow ? 1 : 'none',
        borderRadius: 999,
        border: 'none',
        backgroundColor: colors.bg,
        color: colors.fg,
        fontFamily: fontName.head,
        fontSize: size === 'lg' ? 17 : size === 'md' ? 15 : 14,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.45 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }): React.ReactElement {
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
      style={{ position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="pr-fade" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(5, 8, 18, 0.55)', pointerEvents: 'none' }} />
      <section
        role="dialog"
        aria-label={title}
        className="pr-rise"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 560,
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
        <div className="pr-scroll" style={{ overflowY: 'auto', padding: '0 20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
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
            className="pr-press"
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
              opacity: disabled && !selected ? 0.5 : 1,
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
        {hint ? <span style={{ fontFamily: fontName.sans, fontSize: 14, lineHeight: '19px', color: look.sub }}>{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function SeatAvatar({
  person,
  name,
  color,
  avatar,
  bot,
  size,
  video = true,
}: {
  person: Participant | null;
  name: string;
  color: string;
  avatar: string;
  bot: boolean;
  size: AvatarSize;
  video?: boolean;
}): React.ReactElement {
  useLanguage();
  const dark = useKitScheme() === 'dark';
  const stream = video && person?.camOn === true && person.stream !== null && person.stream.getVideoTracks().length > 0 ? person.stream : null;
  return (
    <div style={{ position: 'relative', width: size, height: size, borderRadius: 999, overflow: 'hidden', flex: 'none', backgroundColor: '#1b1f24' }}>
      {bot ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? '#2a3440' : '#dfe7ef' }}>
          <Glyph icon={IconCuteRobot} size={ICON_SIZE} color={dark ? '#a9c1d9' : '#40566c'} />
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Avatar address={avatar} name={name} color={color} size={size} />
        </div>
      )}
      {stream ? <StreamVideo stream={stream} mirrored={person?.isMe === true} label={translate('{0} camera', name)} /> : null}
    </div>
  );
}

const ROLE_COLORS: Record<Role, { bg: string; fg: string }> = {
  president: { bg: '#f2c14e', fg: '#2a1d00' },
  vice: { bg: '#d9dde3', fg: '#1b1f24' },
  neutral: { bg: '#4b525c', fg: '#ffffff' },
  viceLast: { bg: '#8a5a3c', fg: '#fff3e8' },
  last: { bg: '#5b3a29', fg: '#ffe9d6' },
};

export function RoleBadge({ role, names, small = false }: { role: Role; names: Naming; small?: boolean }): React.ReactElement {
  const colors = ROLE_COLORS[role];
  const crown = role === 'president' || role === 'vice';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        height: small ? 22 : 26,
        padding: crown ? `0 ${small ? 8 : 10}px 0 ${small ? 2 : 4}px` : `0 ${small ? 8 : 10}px`,
        borderRadius: 999,
        backgroundColor: colors.bg,
        color: colors.fg,
        fontFamily: fontName.head,
        fontSize: small ? 12 : 13,
        whiteSpace: 'nowrap',
      }}
    >
      {crown ? (
        <span aria-hidden style={{ display: 'inline-flex', margin: small ? '-1px -2px -1px 0' : '0 -1px 0 0' }}>
          <Glyph icon={IconCrown} size={ICON_SIZE} color={colors.fg} />
        </span>
      ) : null}
      {roleName(role, names)}
    </span>
  );
}

export const STYLES = `
@keyframes pr-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes pr-rise-in { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
@keyframes pr-pop-in { 0% { opacity: 0; transform: scale(0.5) } 70% { opacity: 1; transform: scale(1.08) } 100% { opacity: 1; transform: scale(1) } }
@keyframes pr-throw { from { transform: translate(var(--pr-dx, 0px), var(--pr-dy, 0px)) rotate(var(--pr-r0, 0deg)) scale(0.7); opacity: 0.2 } 15% { opacity: 1 } to { transform: translate(0, 0) rotate(0deg) scale(1); opacity: 1 } }
@keyframes pr-sweep { 0% { transform: translate(0, 0) scale(1); opacity: 1 } 25% { transform: translate(0, 0) scale(1.03); opacity: 1 } 100% { transform: translate(var(--pr-dx, 0px), var(--pr-dy, 0px)) scale(0.45) rotate(var(--pr-r1, 20deg)); opacity: 0 } }
@keyframes pr-deal { from { transform: translate(var(--pr-dx, 0px), var(--pr-dy, 0px)) rotate(-25deg) scale(0.6); opacity: 0 } 20% { opacity: 1 } to { transform: none; opacity: 1 } }
@keyframes pr-fly { 0% { transform: translate(0, 0) scale(1); opacity: 0 } 12% { opacity: 1 } 88% { opacity: 1 } 100% { transform: translate(var(--pr-dx, 0px), var(--pr-dy, 0px)) scale(0.9); opacity: 0 } }
@keyframes pr-glow { 0%, 100% { box-shadow: 0 0 0 3px rgba(242,193,78,0.9), 0 0 18px 4px rgba(242,193,78,0.45) } 50% { box-shadow: 0 0 0 3px rgba(242,193,78,1), 0 0 30px 9px rgba(242,193,78,0.65) } }
@keyframes pr-ring { from { stroke-dashoffset: 0 } to { stroke-dashoffset: var(--pr-c) } }
@keyframes pr-ring-color { 0% { stroke: #45d483 } 55% { stroke: #f2c94c } 82% { stroke: #ff5b4f } 100% { stroke: #ff5b4f } }
@keyframes pr-riffle { 0%, 100% { transform: translateX(0) rotate(0deg) } 25% { transform: translateX(-34%) rotate(-7deg) } 50% { transform: translateX(0) rotate(0deg) } 75% { transform: translateX(34%) rotate(7deg) } }
@keyframes pr-bubble { 0% { opacity: 0; transform: translate(-50%, 4px) scale(0.8) } 15% { opacity: 1; transform: translate(-50%, 0) scale(1) } 80% { opacity: 1 } 100% { opacity: 0 } }
@keyframes pr-banner { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.7) } 12% { opacity: 1; transform: translate(-50%, -50%) scale(1.05) } 20% { transform: translate(-50%, -50%) scale(1) } 82% { opacity: 1 } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1) } }
@keyframes pr-pulse { 0%, 100% { opacity: 0.75 } 50% { opacity: 1 } }
.pr-fade { animation: pr-fade-in 240ms ease both }
.pr-rise { animation: pr-rise-in 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.pr-pop { animation: pr-pop-in 360ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.pr-throw { animation: pr-throw 420ms cubic-bezier(0.2, 0.75, 0.25, 1) both }
.pr-sweep { animation: pr-sweep 760ms cubic-bezier(0.5, 0, 0.3, 1) both }
.pr-deal { animation: pr-deal 520ms cubic-bezier(0.2, 0.75, 0.25, 1) both }
.pr-fly { animation: pr-fly 1100ms cubic-bezier(0.45, 0, 0.3, 1) both }
.pr-glow { animation: pr-glow 1.6s ease-in-out infinite }
.pr-riffle { animation: pr-riffle 1.1s ease-in-out infinite }
.pr-bubble { animation: pr-bubble 1800ms ease-out both }
.pr-banner { animation: pr-banner 1900ms ease-out both }
.pr-pulse { animation: pr-pulse 1.4s ease-in-out infinite }
.pr-press { transition: transform 120ms ease, background-color 160ms ease, opacity 160ms ease }
.pr-press:active:not(:disabled) { transform: scale(0.97) }
.pr-scroll { scrollbar-width: thin }
.pr-card { transition: transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1), filter 160ms ease }
@media (hover: hover) { .pr-card[data-playable='true']:hover { transform: translateY(-10px) } }
@media (prefers-reduced-motion: reduce) {
  .pr-fade, .pr-rise, .pr-pop, .pr-throw, .pr-sweep, .pr-deal, .pr-fly, .pr-glow, .pr-riffle, .pr-bubble, .pr-banner, .pr-pulse { animation: none }
}
`;
