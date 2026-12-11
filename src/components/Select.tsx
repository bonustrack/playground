import { IconChevronDownSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDownSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { FORM_FIELD_RADIUS } from '@stage-labs/kit/react-native/text-field';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { ICON_SIZE } from '../ui';

const MENU_MAX_HEIGHT = 280;
export const FLAT_MENU = { shadowOpacity: 0, elevation: 0, flexGrow: 1 } as const;

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  label: string;
  options: readonly SelectOption[];
  value: string | undefined;
  disabled?: boolean;
  compact?: boolean;
  stacked?: boolean;
  onChange: (value: string) => void;
}

export function Select({ label, options, value, disabled = false, compact = false, stacked = false, onChange }: SelectProps): React.ReactElement {
  const palette = useKitPalette();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div ref={rootRef} style={{ position: 'relative', minWidth: compact ? 140 : 0 }}>
      <button
        type="button"
        className="pg-select"
        aria-label={`${label}: ${selected?.label ?? ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen((current) => !current);
        }}
        style={{
          width: '100%',
          height: stacked ? undefined : compact ? 30 : 36,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: stacked ? '8px 12px 12px 16px' : '0 10px 0 14px',
          borderRadius: FORM_FIELD_RADIUS,
          border: 'none',
          backgroundColor: open ? withAlpha(palette.link, 0.16) : palette.border,
          color: palette.link,
          fontFamily: fontName.sans,
          fontSize: compact ? 13 : 14,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        {stacked ? (
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
            <span style={{ fontSize: 14, lineHeight: '20px', color: palette.sub }}>{label}</span>
            <span style={{ fontSize: 16, lineHeight: '24px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected?.label ?? ''}</span>
          </span>
        ) : (
          <span style={{ flex: 1, minWidth: 0, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selected?.label ?? ''}
          </span>
        )}
        <Glyph icon={IconChevronDownSmall} size={ICON_SIZE} color={palette.sub} />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={label}
          style={{ position: 'absolute', top: '100%', left: 0, minWidth: '100%', marginTop: 8, zIndex: 70, display: 'flex' }}
        >
          <DropdownMenu maxHeight={MENU_MAX_HEIGHT} style={FLAT_MENU}>
            {options.map((option) => (
              <DropdownMenuItem
                key={option.value}
                label={option.label}
                selected={option.value === selected?.value}
                onPress={() => {
                  setOpen(false);
                  if (option.value !== selected?.value) onChange(option.value);
                }}
              />
            ))}
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  );
}
