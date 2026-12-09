import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph, type CentralIcon } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { useLayoutEffect, useRef, useState } from 'react';
import { Pressable } from 'react-native';
import type { Point } from '../camera';
import { ICON_SIZE } from '../ui';
import { Kbd } from './Tips';

const SCREEN_MARGIN = 8;
const MENU_WIDTH = 240;
const HOVER_ALPHA = 0.08;
const PRESSED_ALPHA = 0.14;
const SEPARATOR_ALPHA = 0.2;

export type MenuEntry = { label: string; icon: CentralIcon; shortcut?: string; danger?: boolean; onPress: () => void } | 'separator';

export interface ContextMenuProps {
  point: Point;
  entries: MenuEntry[];
  onClose: () => void;
}

function MenuRow({ entry, onClose }: { entry: Exclude<MenuEntry, 'separator'>; onClose: () => void }): React.ReactElement {
  const palette = useKitPalette();
  const [hovered, setHovered] = useState(false);
  const color = entry.danger ? palette.danger : palette.link;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={entry.label}
      onHoverIn={() => {
        setHovered(true);
      }}
      onHoverOut={() => {
        setHovered(false);
      }}
      onPress={() => {
        onClose();
        entry.onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 6,
        backgroundColor: pressed ? withAlpha(palette.link, PRESSED_ALPHA) : hovered ? withAlpha(palette.link, HOVER_ALPHA) : 'transparent',
      })}
    >
      <Glyph icon={entry.icon} size={ICON_SIZE} color={color} />
      <Text text={entry.label} size="sm" color={color} truncate style={{ lineHeight: 24, flexGrow: 1, flexShrink: 1 }} />
      {entry.shortcut ? <Kbd label={entry.shortcut} /> : null}
    </Pressable>
  );
}

export function ContextMenu({ point, entries, onClose }: ContextMenuProps): React.ReactElement {
  const palette = useKitPalette();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<Point | null>(null);

  useLayoutEffect(() => {
    const box = menuRef.current?.getBoundingClientRect();
    if (!box) return;
    setPosition({
      x: Math.max(SCREEN_MARGIN, Math.min(point.x, window.innerWidth - box.width - SCREEN_MARGIN)),
      y: Math.max(SCREEN_MARGIN, Math.min(point.y, window.innerHeight - box.height - SCREEN_MARGIN)),
    });
  }, [point]);

  useLayoutEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 60 }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        const { clientX, clientY } = event;
        onClose();
        requestAnimationFrame(() => {
          const below = document.elementFromPoint(clientX, clientY);
          below?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }));
        });
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        style={{
          position: 'absolute',
          left: position?.x ?? point.x,
          top: position?.y ?? point.y,
          width: MENU_WIDTH,
          maxWidth: `calc(100% - ${SCREEN_MARGIN * 2}px)`,
          visibility: position ? 'visible' : 'hidden',
        }}
      >
        <div
          style={{
            maxHeight: `calc(100vh - ${SCREEN_MARGIN * 2}px)`,
            overflowY: 'auto',
            padding: '4px 0',
            borderRadius: 12,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.bg,
          }}
        >
          {entries.map((entry, index) =>
            entry === 'separator' ? (
              <div
                key={`separator-${index}`}
                style={{ height: 1, margin: '4px 0', backgroundColor: withAlpha(palette.text, SEPARATOR_ALPHA) }}
              />
            ) : (
              <MenuRow key={entry.label} entry={entry} onClose={onClose} />
            ),
          )}
        </div>
      </div>
    </div>
  );
}
