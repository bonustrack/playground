import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef } from 'react';
import { BOARD_THEMES, PIECE_SETS, updateSettings, useChessSettings, type BoardTheme } from './theme';
import { IconButton, Toggle } from './ui';

function Swatch({ theme }: { theme: BoardTheme }): React.ReactElement {
  const cell = (light: boolean): React.CSSProperties =>
    theme.texture
      ? { backgroundImage: `url("${light ? theme.texture.light : theme.texture.dark}")`, backgroundSize: '96px 96px', backgroundPosition: light ? '-12px -30px' : '-40px -8px' }
      : { backgroundColor: light ? theme.light : theme.dark };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', width: 48, height: 48, borderRadius: 8, overflow: 'hidden', flex: 'none' }}>
      <div style={cell(true)} />
      <div style={cell(false)} />
      <div style={cell(false)} />
      <div style={cell(true)} />
    </div>
  );
}

export function SettingsSheet({ onClose, compact, left }: { onClose: () => void; compact: boolean; left: number | null }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const settings = useChessSettings();
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      if (event.target instanceof Element && event.target.closest('[data-chess-settings-toggle]')) return;
      onClose();
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', escape);
    };
  }, [onClose]);

  const option = (selected: boolean): React.CSSProperties => ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    border: 'none',
    borderRadius: 12,
    cursor: 'pointer',
    backgroundColor: selected ? withAlpha(palette.link, 0.1) : 'transparent',
    outline: selected ? `2px solid ${palette.link}` : 'none',
    outlineOffset: -2,
    color: palette.link,
    fontFamily: fontName.sans,
    fontSize: 13,
  });

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label={translate('Board settings')}
      className="pg-chess-rise"
      style={{
        position: 'absolute',
        top: compact ? 60 : 64,
        ...(left === null ? { right: compact ? 8 : 16 } : { left }),
        zIndex: 70,
        width: 340,
        maxWidth: 'calc(100% - 16px)',
        maxHeight: compact ? 'calc(100% - 68px)' : 'calc(100% - 80px)',
        overflowY: 'auto',
        padding: 14,
        borderRadius: 18,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontFamily: fontName.head, fontSize: 17, color: palette.link }}>{translate('Board settings')}</span>
        <IconButton icon={IconCrossSmall} label={translate('Close the settings')} size="sm" onPress={onClose} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{translate('Board')}</span>
        <div role="radiogroup" aria-label={translate('Board')} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {BOARD_THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={settings.board === theme.id}
              aria-label={translate('{0} board', theme.name)}
              className="pg-chess-press"
              onClick={() => {
                updateSettings({ board: theme.id });
              }}
              style={option(settings.board === theme.id)}
            >
              <Swatch theme={theme} />
              {theme.name}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{translate('Pieces')}</span>
        <div role="radiogroup" aria-label={translate('Pieces')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {PIECE_SETS.map((set) => (
            <button
              key={set.id}
              type="button"
              role="radio"
              aria-checked={settings.pieces === set.id}
              aria-label={translate('{0} pieces', set.name)}
              className="pg-chess-press"
              onClick={() => {
                updateSettings({ pieces: set.id });
              }}
              style={option(settings.pieces === set.id)}
            >
              <div style={{ display: 'flex', alignItems: 'flex-end', height: 48 }}>
                {(['k', 'n'] as const).map((type, index) => (
                  <div
                    key={type}
                    style={{
                      width: 48,
                      height: set.tall ? 64 : 48,
                      marginTop: set.tall ? -16 : 0,
                      marginLeft: index === 0 ? 0 : -8,
                      backgroundImage: `url("${set.url(index === 0 ? 'w' : 'b', type)}")`,
                      backgroundSize: 'contain',
                      backgroundRepeat: 'no-repeat',
                      backgroundPosition: 'center bottom',
                    }}
                  />
                ))}
              </div>
              {set.name}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -12px' }}>
        <Toggle
          label={translate('Sounds')}
          on={settings.sound}
          onChange={(on) => {
            updateSettings({ sound: on });
          }}
        />
        <Toggle
          label={translate('Coordinates')}
          on={settings.coords}
          onChange={(on) => {
            updateSettings({ coords: on });
          }}
        />
        <Toggle
          label={translate('Show legal moves')}
          on={settings.legal}
          onChange={(on) => {
            updateSettings({ legal: on });
          }}
        />
        <Toggle
          label={translate('Premoves')}
          on={settings.premoves}
          onChange={(on) => {
            updateSettings({ premoves: on });
          }}
        />
        <Toggle
          label={translate('Always promote to a queen')}
          on={settings.autoQueen}
          onChange={(on) => {
            updateSettings({ autoQueen: on });
          }}
        />
      </div>
    </div>
  );
}
