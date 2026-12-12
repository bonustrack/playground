import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { Tooltip } from '@stage-labs/kit/react-native/tooltip';
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const TIP_OFFSET = 6;
const SCREEN_MARGIN = 8;
const KEY_SIZE = 20;

type TipPlacement = 'above' | 'below';

interface ShownTip {
  label: string;
  shortcut?: string;
  placement: TipPlacement;
  centerX: number;
  top: number;
  bottom: number;
}

let shownTip: ShownTip | null = null;
const listeners = new Set<() => void>();

function setShownTip(next: ShownTip | null): void {
  if (next === shownTip) return;
  shownTip = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function hideTip(): void {
  setShownTip(null);
}

export function Kbd({ label }: { label: string }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
        minWidth: KEY_SIZE,
        height: KEY_SIZE,
        padding: '0 4px',
        borderRadius: 4,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
      }}
    >
      <Text text={label} size="3xs" color="secondary" numberOfLines={1} />
    </span>
  );
}

export interface HoverTipProps {
  label: string;
  shortcut?: string;
  placement?: TipPlacement;
  children: React.ReactNode;
}

export function HoverTip({ label, shortcut, placement = 'above', children }: HoverTipProps): React.ReactElement {
  const mineRef = useRef<ShownTip | null>(null);
  useEffect(
    () => () => {
      if (mineRef.current !== null && shownTip === mineRef.current) hideTip();
    },
    [],
  );
  return (
    <div
      style={{ display: 'flex', flex: 'none' }}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse') return;
        const box = event.currentTarget.getBoundingClientRect();
        mineRef.current = { label, shortcut, placement, centerX: box.left + box.width / 2, top: box.top, bottom: box.bottom };
        setShownTip(mineRef.current);
      }}
      onPointerLeave={hideTip}
      onPointerDown={hideTip}
    >
      {children}
    </div>
  );
}

const TIP_ROOM = 48;

function Tip({ tip }: { tip: ShownTip }): React.ReactElement {
  const [width, setWidth] = useState(0);
  const leftOverflow = SCREEN_MARGIN - (tip.centerX - width / 2);
  const rightOverflow = tip.centerX + width / 2 - (window.innerWidth - SCREEN_MARGIN);
  const shift = width === 0 ? 0 : leftOverflow > 0 ? leftOverflow : rightOverflow > 0 ? -rightOverflow : 0;
  const roomAbove = tip.top > TIP_ROOM;
  const roomBelow = window.innerHeight - tip.bottom > TIP_ROOM;
  const above = tip.placement === 'above' ? roomAbove || !roomBelow : !roomBelow && roomAbove;
  return (
    <Tooltip
      label={tip.label}
      trailing={tip.shortcut === undefined ? undefined : <Kbd label={tip.shortcut} />}
      arrow={above ? 'down' : 'up'}
      bubbleOffset={shift}
      onBubbleWidth={setWidth}
      style={{
        position: 'absolute',
        left: tip.centerX,
        top: above ? tip.top - TIP_OFFSET : tip.bottom + TIP_OFFSET,
        transform: above ? [{ translateX: '-50%' }, { translateY: '-100%' }] : [{ translateX: '-50%' }],
        filter: 'none',
      }}
    />
  );
}

export const TipHost = memo(function TipHost(): React.ReactElement | null {
  const tip = useSyncExternalStore(subscribe, () => shownTip);
  if (!tip) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 80, pointerEvents: 'none' }}>
      <Tip key={`${tip.label}:${tip.centerX}`} tip={tip} />
    </div>
  );
});
