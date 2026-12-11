import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { useLoaded, useLoading } from './progress';

function useShownFraction(task: string | null, hold: boolean): number | null {
  const fraction = useLoading(task)?.fraction ?? null;
  const loaded = useLoaded(task);
  const [seen, setSeen] = useState<string | null>(null);
  if (hold && task && fraction !== null && seen !== task) setSeen(task);
  return fraction ?? (hold && loaded && seen !== null && seen === task ? 1 : null);
}

export interface LoadBarProps {
  task: string | null;
  label: string;
  width?: number | string;
  color?: string;
  track?: string;
  percent?: boolean;
  hold?: boolean;
  style?: React.CSSProperties;
}

export function LoadBar({
  task,
  label,
  width = '100%',
  color,
  track,
  percent = false,
  hold = true,
  style,
}: LoadBarProps): React.ReactElement {
  const palette = useKitPalette();
  const fraction = useShownFraction(task, hold);
  const fill = color ?? palette.link;
  const value = Math.round((fraction ?? 0) * 100);
  return (
    <div
      role={fraction === null ? undefined : 'progressbar'}
      aria-label={label}
      aria-valuemin={fraction === null ? undefined : 0}
      aria-valuemax={fraction === null ? undefined : 100}
      aria-valuenow={fraction === null ? undefined : value}
      aria-hidden={fraction === null || undefined}
      style={{
        width,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        opacity: fraction === null ? 0 : 1,
        transition: 'opacity 200ms ease',
        ...style,
      }}
    >
      <div
        style={{
          flex: 1,
          height: 4,
          borderRadius: 2,
          overflow: 'hidden',
          backgroundColor: track ?? `color-mix(in srgb, ${fill} 16%, transparent)`,
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 2,
            backgroundColor: fill,
            transform: `scaleX(${fraction ?? 0})`,
            transformOrigin: 'left center',
            transition: 'transform 120ms linear',
          }}
        />
      </div>
      {percent ? (
        <span
          style={{
            minWidth: 36,
            textAlign: 'right',
            fontFamily: fontName.sans,
            fontSize: 13,
            lineHeight: '16px',
            color: color ?? palette.sub,
          }}
        >{`${value}%`}</span>
      ) : null}
    </div>
  );
}

export function LoadRing({
  fraction,
  size,
  color,
  label,
}: {
  fraction: number;
  size: number;
  color: string;
  label: string;
}): React.ReactElement {
  const stroke = 2.5;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <svg
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ display: 'block', transform: 'rotate(-90deg)' }}
    >
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - fraction)}
        style={{ transition: 'stroke-dashoffset 120ms linear' }}
      />
    </svg>
  );
}
