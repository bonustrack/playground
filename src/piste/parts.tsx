import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { createContext, useContext, useEffect, useState } from 'react';
import { STYLES as BASE_STYLES, remainingMs, TimerRing, useClock } from '../misterwhite/parts';
import { ICON_SIZE } from '../ui';
import { BACK_URL, cardAlt, cardUrl, preload } from './cards';

export const CARD_RATIO = 1.5;

export interface Look {
  dark: boolean;
  bg: string;
  text: string;
  sub: string;
  border: string;
  panel: string;
  field: string;
  accent: string;
  onAccent: string;
  danger: string;
  success: string;
  gold: string;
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
    accent: dark ? '#4cc3dc' : '#0e7490',
    onAccent: dark ? '#04232b' : '#ffffff',
    danger: dark ? '#ff6b70' : '#d6363c',
    success: dark ? '#4fd08f' : '#138a5a',
    gold: dark ? '#e6b450' : '#a8771c',
  };
}

type Decode = 'loading' | 'ready' | 'failed';

function useDecoded(url: string | null): Decode {
  const [state, setState] = useState<{ url: string; value: Decode } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    void preload(url).then((ok) => {
      if (live) setState({ url, value: ok ? 'ready' : 'failed' });
    });
    return () => {
      live = false;
    };
  }, [url]);
  return url && state?.url === url ? state.value : 'loading';
}

export function cardRadius(width: number): number {
  return width < 84 ? 8 : 12;
}

export function PictureCard({
  card,
  width,
  faceDown = false,
  selected = false,
  dim = false,
  ring,
  label,
  onPress,
  className,
  style,
}: {
  card: number | null;
  width: number;
  faceDown?: boolean;
  selected?: boolean;
  dim?: boolean;
  ring?: string | null;
  label?: string;
  onPress?: () => void;
  className?: string;
  style?: React.CSSProperties;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const height = Math.round(width * CARD_RATIO);
  const url = faceDown ? BACK_URL : card === null ? null : cardUrl(card);
  const decoded = useDecoded(url);
  const radius = cardRadius(width);
  const alt = faceDown ? translate('Face-down card') : card === null ? translate('Card not revealed yet') : cardAlt(card);
  const border = ring ?? (selected ? look.accent : look.dark ? 'rgba(255,255,255,0.14)' : 'rgba(10,20,30,0.14)');
  const body = (
    <>
      {decoded === 'ready' && url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          className="ps-show"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', userSelect: 'none' }}
        />
      ) : decoded === 'failed' && card !== null && !faceDown ? (
        <span
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 10%',
            textAlign: 'center',
            fontFamily: fontName.sans,
            fontSize: Math.max(11, Math.min(15, width * 0.09)),
            lineHeight: 1.25,
            color: look.sub,
          }}
        >
          {alt}
        </span>
      ) : (
        <span className="pg-skeleton" style={{ position: 'absolute', inset: 0, backgroundColor: look.dark ? '#24262b' : '#e6e8ec' }} />
      )}
    </>
  );
  const shared: React.CSSProperties = {
    position: 'relative',
    width,
    height,
    flex: 'none',
    borderRadius: radius,
    overflow: 'hidden',
    border: `${selected || ring ? 2 : 1}px solid ${border}`,
    backgroundColor: look.panel,
    opacity: dim ? 0.45 : 1,
    transition: 'opacity 240ms ease, transform 200ms ease, border-color 160ms ease',
    padding: 0,
    boxSizing: 'border-box',
    ...style,
  };
  if (!onPress) {
    return (
      <div role="img" aria-label={label ?? alt} className={className} style={shared}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={label ?? alt}
      aria-pressed={selected}
      className={`ps-card ${className ?? ''}`}
      onClick={onPress}
      style={{ ...shared, cursor: 'pointer', display: 'block' }}
    >
      {body}
    </button>
  );
}

export function WordFace({ title, word, tone, width }: { title: string; word: string; tone: 'accent' | 'danger'; width: number }): React.ReactElement {
  const look = useLook();
  const color = tone === 'danger' ? look.danger : look.accent;
  const shade = tone === 'danger' ? 'linear-gradient(180deg, rgba(70, 8, 14, 0.5) 0%, rgba(34, 4, 8, 0.86) 100%)' : 'linear-gradient(180deg, rgba(4, 18, 26, 0.38) 0%, rgba(3, 12, 18, 0.84) 100%)';
  return (
    <div style={{ position: 'absolute', inset: 0, borderRadius: cardRadius(width), overflow: 'hidden', border: `2px solid ${color}`, boxSizing: 'border-box', backgroundColor: '#0b1418' }}>
      <img src={BACK_URL} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(3px)', transform: 'scale(1.08)' }} />
      <div style={{ position: 'absolute', inset: 0, background: shade }} />
      <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '0 10%', textAlign: 'center' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: width < 140 ? 10 : 13, letterSpacing: width < 140 ? 1 : 2, whiteSpace: 'nowrap', textTransform: 'uppercase', color: 'rgba(255, 255, 255, 0.72)' }}>{title}</span>
        <span style={{ fontFamily: fontName.head, fontSize: Math.max(20, width * (word.length > 10 ? 0.11 : 0.15)), lineHeight: 1.08, color: tone === 'danger' ? '#ffb3b6' : '#ffffff', overflowWrap: 'anywhere' }}>{word}</span>
      </div>
    </div>
  );
}

export function EmptySlot({ width, label }: { width: number; label: string }): React.ReactElement {
  const look = useLook();
  return (
    <div
      role="img"
      aria-label={label}
      style={{
        width,
        height: Math.round(width * CARD_RATIO),
        flex: 'none',
        borderRadius: cardRadius(width),
        border: `1.5px dashed ${withAlpha(look.text, 0.16)}`,
        boxSizing: 'border-box',
      }}
    />
  );
}

interface ZoomState {
  card: number;
  action?: { label: string; onPress: () => void };
}

const ZoomContext = createContext<(zoom: ZoomState | null) => void>(() => undefined);

export const ZoomProvider = ZoomContext.Provider;

export function useZoom(): (zoom: ZoomState | null) => void {
  return useContext(ZoomContext);
}

export function CardZoom({ zoom, width, height, onClose }: { zoom: ZoomState; width: number; height: number; onClose: () => void }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const palette = useKitPalette();
  const side = height < 480 && width > height * 1.3;
  const cardWidth = Math.round(Math.max(96, side ? Math.min(520, width * 0.42, (height - 32) / CARD_RATIO) : Math.min(520, width - 48, (height - 150) / CARD_RATIO)));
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
      role="dialog"
      aria-label={cardAlt(zoom.card)}
      className="mw-fade"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 45,
        display: 'flex',
        flexDirection: side ? 'row' : 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: side ? 24 : 14,
        padding: side ? '0 72px 0 24px' : 0,
        boxSizing: 'border-box',
        backgroundColor: look.dark ? 'rgba(4, 6, 10, 0.86)' : 'rgba(12, 16, 24, 0.72)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
    >
      <div style={{ position: 'absolute', top: 16, right: 16 }}>
        <Button size="sm" variant="default" uniform pill accessibility={{ label: translate('Close') }} onPress={onClose}>
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.link} />
        </Button>
      </div>
      <div className="ps-zoom" style={{ pointerEvents: 'none' }}>
        <PictureCard card={zoom.card} width={cardWidth} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: side ? 'flex-start' : 'center', gap: 14, maxWidth: side ? 280 : undefined, pointerEvents: 'none' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: 'rgba(255,255,255,0.78)', textAlign: side ? 'left' : 'center', padding: side ? 0 : '0 24px' }}>
          {cardAlt(zoom.card)}
        </span>
        {zoom.action ? (
          <div style={{ display: 'flex', justifyContent: 'center', pointerEvents: 'auto' }}>
            <Button
              size="lg"
              variant="primary"
              pill
              label={zoom.action.label}
              onPress={() => {
                zoom.action?.onPress();
                onClose();
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function TimerChip({ at, ms }: { at: number; ms: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const now = useClock(250);
  const left = remainingMs(at, ms, now);
  const urgent = left <= 5000;
  const seconds = Math.ceil(left / 1000);
  return (
    <div
      role="timer"
      aria-label={translate('{0} seconds left', seconds)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        height: 40,
        padding: '0 12px 0 8px',
        borderRadius: 999,
        backgroundColor: look.bg,
        border: `1px solid ${look.border}`,
        flex: 'none',
      }}
    >
      <TimerRing at={at} ms={ms} size={24} stroke={3} color={urgent ? look.danger : look.accent} track={withAlpha(look.text, 0.1)} />
      <span
        style={{
          fontFamily: fontName.head,
          fontSize: 15,
          color: urgent ? look.danger : look.text,
          fontVariantNumeric: 'tabular-nums',
          minWidth: 30,
          textAlign: 'right',
        }}
      >
        {seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`}
      </span>
    </div>
  );
}

export function Badge({ tone, children }: { tone: 'accent' | 'danger' | 'success' | 'muted' | 'gold'; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  const color = tone === 'accent' ? look.accent : tone === 'danger' ? look.danger : tone === 'success' ? look.success : tone === 'gold' ? look.gold : look.sub;
  return (
    <span
      className="mw-pop"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        height: 24,
        padding: '0 9px',
        borderRadius: 999,
        backgroundColor: withAlpha(color, look.dark ? 0.2 : 0.13),
        color,
        fontFamily: fontName.head,
        fontSize: 13,
        whiteSpace: 'nowrap',
        flex: 'none',
      }}
    >
      {children}
    </span>
  );
}

export function preloadCards(cards: readonly (number | null)[]): Promise<boolean[]> {
  return Promise.all(cards.filter((card): card is number => card !== null).map((card) => preload(cardUrl(card))));
}

export const STYLES = `${BASE_STYLES}
@keyframes ps-show-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes ps-deal-in { from { opacity: 0; transform: translateY(-40px) rotate(-8deg) scale(0.9) } to { opacity: 1; transform: none } }
@keyframes ps-land { 0% { opacity: 0; transform: translateY(-28px) scale(1.08) } 60% { opacity: 1; transform: translateY(2px) scale(0.98) } 100% { opacity: 1; transform: none } }
@keyframes ps-flip { 0% { transform: perspective(1200px) rotateY(0deg) } 100% { transform: perspective(1200px) rotateY(180deg) } }
@keyframes ps-zoom-in { from { opacity: 0; transform: scale(0.86) } to { opacity: 1; transform: none } }
@keyframes ps-shuffle { 0%, 100% { transform: translateX(0) rotate(0deg) } 25% { transform: translateX(-26px) rotate(-6deg) } 75% { transform: translateX(26px) rotate(6deg) } }
@keyframes ps-pulse { 0%, 100% { opacity: 0.55 } 50% { opacity: 1 } }
@keyframes ps-banner { 0% { opacity: 0; transform: scale(0.6) } 60% { opacity: 1; transform: scale(1.08) } 100% { opacity: 1; transform: scale(1) } }
@keyframes ps-chip { 0% { opacity: 0; transform: translateY(-36px) scale(0.5) } 70% { opacity: 1; transform: translateY(3px) scale(1.1) } 100% { opacity: 1; transform: none } }
@keyframes ps-float { 0% { opacity: 0; transform: translateY(10px) } 30% { opacity: 1; transform: translateY(0) } 100% { opacity: 1; transform: translateY(0) } }
.ps-show { animation: ps-show-in 260ms ease both }
.ps-deal { animation: ps-deal-in 420ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.ps-land { animation: ps-land 420ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.ps-zoom { animation: ps-zoom-in 240ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.ps-shuffle { animation: ps-shuffle 1.2s ease-in-out infinite }
.ps-pulse { animation: ps-pulse 1.4s ease-in-out infinite }
.ps-banner { animation: ps-banner 520ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.ps-chip { animation: ps-chip 380ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
.ps-float { animation: ps-float 600ms ease both }
.ps-card { transition: transform 180ms ease, opacity 240ms ease, border-color 160ms ease }
@media (hover: hover) { .ps-fan .ps-card:hover { transform: translateY(-14px) scale(1.04) } }
@media (prefers-reduced-motion: reduce) {
  .ps-show, .ps-deal, .ps-land, .ps-zoom, .ps-shuffle, .ps-pulse, .ps-banner, .ps-chip, .ps-float { animation: none }
}
`;
