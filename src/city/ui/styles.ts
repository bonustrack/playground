import { useKitPalette, type KitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName, kitPalette } from '@stage-labs/kit/tokens';
import { createContext, createElement, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export const HUD_FONT = fontName.sans;
export const HUD_HEAD = fontName.head;

export function hpColor(hp: number): string {
  return hp > 60 ? '#34c759' : hp > 30 ? '#ffb000' : '#e5484d';
}

export interface HudLook {
  pill: CSSProperties;
  panel: CSSProperties;
  glass: CSSProperties;
  palette: ReturnType<typeof useKitPalette>;
}

const HudPalette = createContext<KitPalette | null>(null);
const FALLBACK_PALETTE = kitPalette('light');

export function HudTheme({ children }: { children: ReactNode }): React.ReactElement {
  const palette = useKitPalette();
  return createElement(HudPalette.Provider, { value: palette }, children);
}

export function useHudLook(): HudLook {
  const palette = useContext(HudPalette) ?? FALLBACK_PALETTE;
  return {
    palette,
    pill: {
      padding: '6px 14px',
      borderRadius: 999,
      backgroundColor: palette.bg,
      border: `1px solid ${palette.border}`,
      fontFamily: HUD_FONT,
      fontSize: 14,
      color: palette.link,
      whiteSpace: 'nowrap',
    },
    panel: {
      pointerEvents: 'auto',
      padding: 20,
      borderRadius: 20,
      backgroundColor: palette.bg,
      border: `1px solid ${palette.border}`,
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
      width: 360,
      maxWidth: 'calc(100% - 32px)',
      boxSizing: 'border-box',
    },
    glass: {
      backgroundColor: 'rgba(12, 14, 20, 0.52)',
      color: '#ffffff',
      borderRadius: 12,
      fontFamily: HUD_FONT,
      backdropFilter: 'blur(10px)',
      WebkitBackdropFilter: 'blur(10px)',
    },
  };
}

export const centered: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
};

export function formatHour(hour: number): string {
  const total = Math.round(hour * 60) % (24 * 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const suffix = hours < 12 ? 'AM' : 'PM';
  const shown = hours % 12 === 0 ? 12 : hours % 12;
  return `${shown}:${minutes.toString().padStart(2, '0')} ${suffix}`;
}

const SHORT_FRAME = 500;

export function useShortFrame(root: HTMLElement, limit = SHORT_FRAME): boolean {
  const [short, setShort] = useState(() => root.clientHeight > 0 && root.clientHeight < limit);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setShort(root.clientHeight > 0 && root.clientHeight < limit);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
    };
  }, [root, limit]);
  return short;
}

export function usePortrait(root: HTMLElement): boolean {
  const [portrait, setPortrait] = useState(() => root.clientHeight > root.clientWidth * 1.2);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setPortrait(root.clientHeight > root.clientWidth * 1.2);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
    };
  }, [root]);
  return portrait;
}

export function useEscape(onEscape: () => void, first = false): void {
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onEscape();
    };
    window.addEventListener('keydown', handle, { capture: first });
    return () => {
      window.removeEventListener('keydown', handle, { capture: first });
    };
  }, [onEscape, first]);
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}
