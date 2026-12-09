import { IconChevronDownSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChevronDownSmall';
import { withAlpha } from '@stage-labs/kit/badge';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { ICON_SIZE } from '../ui';

const MENU_MAX_HEIGHT = 280;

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
  onChange: (value: string) => void;
}

export function Select({ label, options, value, disabled = false, compact = false, onChange }: SelectProps): React.ReactElement {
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
          height: compact ? 30 : 36,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 10px 0 14px',
          borderRadius: 999,
          border: 'none',
          backgroundColor: open ? withAlpha(palette.link, 0.16) : withAlpha(palette.link, 0.08),
          color: palette.link,
          fontFamily: fontName.sans,
          fontSize: compact ? 13 : 14,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span style={{ flex: 1, minWidth: 0, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selected?.label ?? ''}
        </span>
        <Glyph icon={IconChevronDownSmall} size={ICON_SIZE} color={palette.sub} />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={label}
          style={{ position: 'absolute', top: '100%', left: 0, minWidth: '100%', marginTop: 6, zIndex: 70 }}
        >
          <DropdownMenu maxHeight={MENU_MAX_HEIGHT} background={palette.inputBg} style={{ alignSelf: 'stretch', borderRadius: 8 }}>
            {options.map((option) => (
              <DropdownMenuItem
                key={option.value}
                label={option.label}
                color={option.value === selected?.value ? palette.link : withAlpha(palette.link, 0.55)}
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
