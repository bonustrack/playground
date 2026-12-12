import { useKitPalette, type KitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName, kitPalette } from '@stage-labs/kit/tokens';
import { createContext, createElement, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export const HUD_FONT = fontName.sans;
export const HUD_HEAD = fontName.head;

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

export function useNarrow(root: HTMLElement, limit = 600): boolean {
  const [narrow, setNarrow] = useState(() => root.clientWidth > 0 && root.clientWidth < limit);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setNarrow(root.clientWidth > 0 && root.clientWidth < limit);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
    };
  }, [root, limit]);
  return narrow;
}
