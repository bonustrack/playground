import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HoverTip } from '../components/Tips';
import { CardFace, CARD_RATIO } from '../poker/cardArt';
import { ICON_SIZE } from '../ui';
import { THROW_MS } from './rules';

export { CARD_RATIO };
export const TURN_AT = 0.74;
export const TURN_REACH = 0.93;
export const BACK_ART = './poker/back.webp';
export const TABLE_ART = './poker/table.webp';

export interface Look {
  dark: boolean;
  bg: string;
  text: string;
  sub: string;
  border: string;
  panel: string;
  field: string;
  gold: string;
  danger: string;
  good: string;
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
    gold: dark ? '#f2c14e' : '#b07d12',
    danger: dark ? '#ff6b70' : '#d6363c',
    good: dark ? '#4fd08f' : '#138a5a',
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

export function shade(hex: string, amount: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) return hex;
  const value = parseInt(match[1], 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const target = amount < 0 ? 0 : 255;
  const mixed = channels.map((channel) => Math.round(channel + (target - channel) * Math.abs(amount)));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

export function RoundButton({
  label,
  icon,
  active = false,
  tone = 'neutral',
  onPress,
}: {
  label: string;
  icon: typeof IconCrossSmall;
  active?: boolean;
  tone?: 'neutral' | 'danger';
  onPress: () => void;
}): React.ReactElement {
  const look = useLook();
  const color = tone === 'danger' ? look.danger : look.text;
  return (
    <HoverTip label={label} placement="below">
      <button
        type="button"
        aria-label={label}
        className="bc-press"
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
        <Glyph icon={icon} size={ICON_SIZE} color={active ? look.bg : color} />
      </button>
    </HoverTip>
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
      <div className="bc-fade" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(5, 8, 18, 0.5)', pointerEvents: 'none' }} />
      <section
        role="dialog"
        aria-label={title}
        className="bc-rise"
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
        <div className="bc-scroll" style={{ overflowY: 'auto', padding: '0 20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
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
    <div
      role="radiogroup"
      aria-label={label}
      style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 999, backgroundColor: look.field }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            className="bc-press"
            onClick={() => {
              if (!selected) onChange(option.value);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              height: 34,
              padding: '0 10px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: selected ? look.bg : 'transparent',
              color: selected ? look.text : look.sub,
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

export function Toggle({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="bc-press"
      onClick={() => {
        onChange(!on);
      }}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 0',
        border: 'none',
        backgroundColor: 'transparent',
        cursor: 'pointer',
        textAlign: 'left',
      }}
    >
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.text }}>{label}</span>
        {hint ? <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{hint}</span> : null}
      </span>
      <span
        style={{
          width: 40,
          height: 24,
          flex: 'none',
          borderRadius: 999,
          padding: 3,
          boxSizing: 'border-box',
          backgroundColor: on ? look.text : look.border,
          display: 'flex',
          justifyContent: on ? 'flex-end' : 'flex-start',
          transition: 'background-color 120ms ease',
        }}
      >
        <span style={{ width: 18, height: 18, borderRadius: 999, backgroundColor: look.bg }} />
      </span>
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>{label}</span>
        {hint ? <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function Chip({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'gold' | 'danger' | 'good';
}): React.ReactElement {
  const look = useLook();
  const color = tone === 'gold' ? look.gold : tone === 'danger' ? look.danger : tone === 'good' ? look.good : look.sub;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 26,
        padding: '0 10px',
        borderRadius: 999,
        backgroundColor: tone === 'neutral' ? look.field : withAlpha(color, look.dark ? 0.18 : 0.12),
        color: tone === 'neutral' ? look.text : color,
        fontFamily: fontName.sans,
        fontSize: 14,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

export function CardBack({ width }: { width: number }): React.ReactElement {
  const radius = width * 0.075;
  return (
    <div
      style={{
        width,
        height: width * CARD_RATIO,
        borderRadius: radius,
        backgroundColor: '#fbf9f3',
        padding: width * 0.055,
        boxSizing: 'border-box',
        border: '1px solid rgba(60, 40, 20, 0.28)',
      }}
    >
      <img
        src={BACK_ART}
        alt=""
        draggable={false}
        style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', borderRadius: radius * 0.6, userSelect: 'none' }}
      />
    </div>
  );
}

export function Card({ card, width }: { card: number; width: number }): React.ReactElement {
  return <CardFace card={card} width={width} fourColor={false} />;
}

export function HandArt({ color, width }: { color: string; width: number }): React.ReactElement {
  const outline = shade(color, -0.45);
  const crease = shade(color, -0.28);
  const cuff = shade(color, -0.3);
  const shapes = (
    <>
      <path d="M22 64C22 52 31 47 50 47C69 47 79 52 79 64V92C79 106 67 114 50 114C33 114 22 106 22 92Z" />
      <rect x={23} y={15} width={13} height={50} rx={6.5} transform="rotate(-7 29.5 62)" />
      <rect x={38} y={6} width={13.5} height={57} rx={6.75} />
      <rect x={53.5} y={10} width={13} height={53} rx={6.5} transform="rotate(5 60 62)" />
      <rect x={67.5} y={25} width={11} height={40} rx={5.5} transform="rotate(13 73 63)" />
      <rect x={5} y={60} width={14} height={40} rx={7} transform="rotate(-40 19 98)" />
    </>
  );
  return (
    <svg width={width} height={width * 1.32} viewBox="0 0 100 132" aria-hidden style={{ display: 'block', overflow: 'visible' }}>
      <g fill={outline} stroke={outline} strokeWidth={6} strokeLinejoin="round">
        {shapes}
        <rect x={31} y={104} width={38} height={28} rx={5} />
      </g>
      <rect x={31} y={104} width={38} height={28} rx={5} fill={cuff} />
      <rect x={31} y={104} width={38} height={6} rx={3} fill={shade(color, -0.42)} />
      <g fill={color}>{shapes}</g>
      <g fill="none" stroke={crease} strokeWidth={1.7} strokeLinecap="round">
        <path d="M27 40l5-0.6M41 33h7M56 36l6 0.6M69 47l5 1" />
        <path d="M28 54l5-0.5M41 50h7M56 52l6 0.5M69 59l4 0.8" />
        <path d="M33 80C40 76 60 76 67 80" opacity={0.55} />
      </g>
      <g fill={shade(color, 0.35)} opacity={0.5}>
        <ellipse cx={29.5} cy={20} rx={3.2} ry={2.4} />
        <ellipse cx={44.7} cy={11} rx={3.3} ry={2.4} />
        <ellipse cx={60} cy={15} rx={3.2} ry={2.4} />
        <ellipse cx={73.4} cy={30} rx={2.7} ry={2} />
      </g>
    </svg>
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

export const STYLES = `
@keyframes bc-throw { 0% { transform: translate(var(--sx), var(--sy)) rotate(var(--sr)) rotateY(180deg) scale(0.82); animation-timing-function: cubic-bezier(0.2, 0.7, 0.35, 1); } ${Math.round(TURN_AT * 100)}% { transform: translate(var(--mx), var(--my)) rotate(var(--mr)) rotateY(180deg) scale(0.98); animation-timing-function: cubic-bezier(0.35, 0, 0.65, 1); } 100% { transform: translate(var(--ex), var(--ey)) rotate(var(--er)) rotateY(0deg) scale(1); } }
@keyframes bc-hand-in { 0% { transform: translate(var(--h0x), var(--h0y)) rotate(var(--hr)) scale(1.3); opacity: 0; } 35% { opacity: 1; } 72% { transform: translate(var(--hx), var(--hy)) rotate(var(--hr)) scale(0.95); } 100% { transform: translate(var(--hx), var(--hy)) rotate(var(--hr)) scale(1); opacity: 1; } }
@keyframes bc-hand-out { from { transform: translate(var(--hx), var(--hy)) rotate(var(--hr)) scale(1); opacity: 1; } to { transform: translate(var(--h0x), var(--h0y)) rotate(var(--hr)) scale(1.15); opacity: 0; } }
@keyframes bc-collect { from { transform: translate(0, 0) scale(1); opacity: 1; } 80% { opacity: 1; } to { transform: translate(var(--cx), var(--cy)) scale(0.45) rotate(var(--cr)); opacity: 0; } }
@keyframes bc-slide { from { transform: translate(var(--sx), var(--sy)) rotate(var(--sr)); } to { transform: translate(var(--ex), var(--ey)) rotate(var(--er)); } }
@keyframes bc-deal { 0% { transform: translate(0, 0) rotate(0deg) scale(0.95); opacity: 1; } 85% { opacity: 1; } 100% { transform: translate(var(--dx), var(--dy)) rotate(var(--dr)) scale(0.7); opacity: 0; } }
@keyframes bc-deck-out { 0%, 92% { opacity: 1; } 100% { opacity: 0; } }
@keyframes bc-riffle { 0%, 100% { transform: translateX(0) rotate(0deg); } 25% { transform: translateX(-38%) rotate(-8deg); } 50% { transform: translateX(0) rotate(0deg); } 75% { transform: translateX(38%) rotate(8deg); } }
@keyframes bc-ring { 0%, 100% { opacity: 0.55; transform: scale(1); } 50% { opacity: 1; transform: scale(1.06); } }
@keyframes bc-nudge { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
@keyframes bc-shake { 0%, 100% { transform: translateX(0); } 20%, 60% { transform: translateX(-5px); } 40%, 80% { transform: translateX(5px); } }
@keyframes bc-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes bc-rise-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes bc-pop-in { 0% { opacity: 0; transform: translate(-50%, 6px) scale(0.9); } 100% { opacity: 1; transform: translate(-50%, 0) scale(1); } }
.bc-throw { animation: bc-throw ${THROW_MS}ms linear both; }
.bc-hand-in { animation: bc-hand-in 120ms cubic-bezier(0.3, 0.6, 0.35, 1) both; }
.bc-hand-out { animation: bc-hand-out 240ms ease-in both; }
.bc-ring { animation: bc-ring 1.2s ease-in-out infinite; }
.bc-nudge { animation: bc-nudge 1.1s ease-in-out infinite; }
.bc-shake { animation: bc-shake 380ms ease both; }
.bc-fade { animation: bc-fade-in 220ms ease both; }
.bc-rise { animation: bc-rise-in 280ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.bc-toast { animation: bc-pop-in 200ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.bc-riffle { animation: bc-riffle 0.9s ease-in-out infinite; }
.bc-press { transition: transform 120ms ease, background-color 160ms ease, opacity 160ms ease; }
.bc-press:active:not(:disabled) { transform: scale(0.97); }
.bc-scroll { scrollbar-width: thin; }
@media (prefers-reduced-motion: reduce) {
  .bc-ring, .bc-nudge, .bc-riffle, .bc-shake { animation: none; }
}
`;
