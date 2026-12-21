import { translate, useLanguage } from '../language';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem, DropdownMenuSeparator } from '@stage-labs/kit/react-native/dropdown-menu';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FLAT_MENU } from '../components/Select';
import { useDismiss } from '../components/useDismiss';
import { BOT_LEVELS, type BotLevel } from './bots';
import type { Point } from './layout';
import { BOT_LEVEL_NAMES } from './Seat';

export const BOT_TRIGGER = '[data-bot-trigger]';
export const BOT_MENU_WIDTH = 210;
const ITEM_HEIGHT = 44;

export function botMenuAt(point: Point, radius: number, items: number, width: number, height: number): React.CSSProperties {
  const tall = items * ITEM_HEIGHT + 24;
  const left = Math.max(8, Math.min(width - BOT_MENU_WIDTH - 8, point.x - BOT_MENU_WIDTH / 2));
  const below = point.y + radius + 8;
  return { left, top: below + tall <= height - 8 ? below : Math.max(8, point.y - radius - 8 - tall) };
}

export interface BotMenuProps {
  label: string;
  current?: BotLevel;
  removeLabel?: string;
  style: React.CSSProperties;
  ignore?: string;
  onPick: (level: BotLevel) => void;
  onRemove?: () => void;
  onClose: () => void;
}

export function BotMenu({ label, current, removeLabel, style, ignore = BOT_TRIGGER, onPick, onRemove, onClose }: BotMenuProps): React.ReactElement {
  useLanguage();
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(ref, true, onClose, ignore);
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
    <div ref={ref} role="menu" aria-label={label} style={{ position: 'absolute', zIndex: 30, display: 'flex', width: BOT_MENU_WIDTH, ...style }}>
      <DropdownMenu style={FLAT_MENU}>
        {BOT_LEVELS.map((level) => (
          <DropdownMenuItem
            key={level}
            label={current ? BOT_LEVEL_NAMES[level] : translate('{0} bot', BOT_LEVEL_NAMES[level])}
            selected={current === level}
            onPress={() => {
              onPick(level);
              onClose();
            }}
          />
        ))}
        {onRemove ? <DropdownMenuSeparator /> : null}
        {onRemove ? (
          <DropdownMenuItem
            label={removeLabel ?? translate('Remove')}
            danger
            onPress={() => {
              onRemove();
              onClose();
            }}
          />
        ) : null}
      </DropdownMenu>
    </div>
  );
}

export function AddBotButton({ onPick }: { onPick: (level: BotLevel) => void }): React.ReactElement {
  useLanguage();
  const [open, setOpen] = useState(false);
  const close = useCallback((): void => {
    setOpen(false);
  }, []);
  return (
    <div data-add-bot style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
      <Button
        size="md"
        variant="primary"
        pill
        label={translate('Add a bot')}
        onPress={() => {
          setOpen((value) => !value);
        }}
      />
      {open ? <BotMenu label={translate('Pick a bot level')} ignore="[data-add-bot]" style={{ right: 0, bottom: '100%', marginBottom: 8 }} onPick={onPick} onClose={close} /> : null}
    </div>
  );
}
