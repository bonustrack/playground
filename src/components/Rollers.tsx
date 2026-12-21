import { translate, useLanguage } from '../language';
import { IconDices } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDices';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useId, useState } from 'react';
import { CURSOR_COLORS } from '../presence';
import type { RollView } from '../rollEngine';
import { ROLL_3D_MS } from '../items';
import { PIP_SPOTS } from '../pips';
import { ICON_SIZE } from '../ui';

const TUMBLE_MS = 900;
const SPIN_MS = 2600;
const TUMBLE_FRAME_MS = 90;
const SPIN_TURNS = 4;
const PAPER = '#ffffff';
const INK = '#141517';
const IVORY = '#ece6d8';
const IVORY_LIGHT = '#fbf9f4';
const IVORY_EDGE = '#cfc6b1';
const GOLD = '#e2b04a';
const GOLD_LIGHT = '#f6d985';
const GOLD_DARK = '#a7781f';
const GOLD_INK = '#7a5410';
export interface RollerProps {
  roll: RollView | undefined;
  size: number;
  drawnIn3d: boolean;
}

function useLanding(roll: RollView | undefined, sides: number, landAfterMs: number): { face: number | null; landed: boolean } {
  const rollId = roll?.rollId ?? null;
  const settled = roll !== undefined && (roll.value !== null || roll.invalid);
  const [landedRollId, setLandedRollId] = useState(settled ? rollId : null);
  const [frame, setFrame] = useState(0);
  const inFlight = rollId !== null && landedRollId !== rollId;

  useEffect(() => {
    if (!inFlight) return;
    const flicker = setInterval(() => {
      setFrame((current) => current + 1);
    }, TUMBLE_FRAME_MS);
    return () => {
      clearInterval(flicker);
    };
  }, [inFlight]);

  useEffect(() => {
    if (!inFlight || !settled) return;
    const landing = setTimeout(() => {
      setLandedRollId(rollId);
    }, landAfterMs);
    return () => {
      clearTimeout(landing);
    };
  }, [inFlight, landAfterMs, rollId, settled]);

  if (inFlight) return { face: frame % sides, landed: false };
  return { face: roll?.value ?? null, landed: true };
}

export function Die({ roll, size, drawnIn3d }: RollerProps): React.ReactElement {
  useLanguage();
  const { face, landed } = useLanding(roll, 6, drawnIn3d ? ROLL_3D_MS : TUMBLE_MS);
  const pipId = `pip${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const label = !landed ? translate('Die rolling') : face === null ? translate('Die, not rolled yet') : translate('Die showing {0}', face + 1);
  return (
    <div
      aria-label={label}
      className={landed || drawnIn3d ? undefined : 'pg-tumbling'}
      style={{
        opacity: drawnIn3d ? 0 : 1,
        width: size,
        height: size,
        borderRadius: size * 0.17,
        borderStyle: 'solid',
        borderWidth: Math.max(1, size / 28),
        borderColor: `${IVORY_LIGHT} ${IVORY_EDGE} ${IVORY_EDGE} ${IVORY_LIGHT}`,
        background: `radial-gradient(circle at 35% 30%, ${IVORY_LIGHT}, ${IVORY} 70%)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {face === null ? (
        <Glyph icon={IconDices} size={ICON_SIZE} color={IVORY_EDGE} />
      ) : (
        <svg width="100%" height="100%" viewBox="0 0 100 100">
          <defs>
            <radialGradient id={pipId} cx="0.45" cy="0.4" r="0.6">
              <stop offset="0" stopColor="#3a3a3f" />
              <stop offset="0.75" stopColor="#111113" />
              <stop offset="1" stopColor="#050506" />
            </radialGradient>
          </defs>
          {(PIP_SPOTS[face] ?? []).map(([cx, cy]) => (
            <circle
              key={`${cx}-${cy}`}
              cx={cx}
              cy={cy}
              r={face === 0 ? 12 : 9}
              fill={`url(#${pipId})`}
              stroke="#b7ad97"
              strokeWidth={0.8}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

export function Coin({ roll, size, drawnIn3d }: RollerProps): React.ReactElement {
  useLanguage();
  const { face, landed } = useLanding(roll, 2, drawnIn3d ? ROLL_3D_MS : TUMBLE_MS);
  const side = face === null ? null : face === 0 ? translate('Heads') : translate('Tails');
  const label = !landed ? translate('Coin flipping') : side === null ? translate('Coin, not flipped yet') : translate('Coin showing {0}', side);
  return (
    <div
      aria-label={label}
      className={landed || drawnIn3d ? undefined : 'pg-flipping'}
      style={{
        opacity: drawnIn3d ? 0 : 1,
        width: size,
        height: size,
        borderRadius: 999,
        padding: Math.max(2, size / 22),
        background: `repeating-conic-gradient(${GOLD_DARK} 0deg 2deg, ${GOLD_LIGHT} 2deg 4deg)`,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 999,
          border: `${Math.max(1, size / 20)}px solid ${GOLD}`,
          background: `radial-gradient(circle at 34% 28%, #fff3c4, ${GOLD} 42%, ${GOLD_DARK} 100%)`,
          color: GOLD_INK,
          fontFamily: fontName.head,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          lineHeight: 1,
          boxSizing: 'border-box',
        }}
      >
        <span style={{ fontSize: size / 2.6 }}>{side === null ? '?' : side[0]}</span>
        {side === null ? null : <span style={{ fontSize: size / 7.5, letterSpacing: size / 120 }}>{side.toUpperCase()}</span>}
      </div>
    </div>
  );
}

export interface SpinnerProps extends Omit<RollerProps, 'drawnIn3d'> {
  entries: readonly string[];
}

export function Spinner({ roll, size, entries }: SpinnerProps): React.ReactElement {
  useLanguage();
  const { landed } = useLanding(roll, entries.length, SPIN_MS);
  const slice = 360 / entries.length;
  const winner = roll && roll.value !== null && roll.sides === entries.length ? roll.value : null;
  const turn = winner === null || !roll ? 0 : roll.seq * 360 * SPIN_TURNS - (winner + 0.5) * slice;
  const label = winner === null ? translate('Spinner, not spun yet') : landed ? translate('Spinner landed on {0}', entries[winner] ?? '') : translate('Spinner turning');
  const point = (angle: number, radius: number): string => {
    const radians = ((angle - 90) * Math.PI) / 180;
    return `${50 + radius * Math.cos(radians)} ${50 + radius * Math.sin(radians)}`;
  };

  return (
    <div aria-label={label} style={{ position: 'relative', width: size, height: size }}>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        style={{ transform: `rotate(${turn}deg)`, transition: `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.72, 0.18, 1)` }}
      >
        {entries.map((entry, index) => {
          const from = index * slice;
          const to = from + slice;
          const middle = from + slice / 2;
          return (
            <g key={`${index}-${entry}`}>
              <path
                d={`M50 50L${point(from, 48)}A48 48 0 ${slice > 180 ? 1 : 0} 1 ${point(to, 48)}Z`}
                fill={CURSOR_COLORS[index % CURSOR_COLORS.length]}
                stroke={PAPER}
                strokeWidth={0.8}
              />
              <text
                x={50}
                y={50}
                transform={`rotate(${middle - 90} 50 50) translate(26 0)`}
                textAnchor="middle"
                dominantBaseline="central"
                fill={PAPER}
                fontFamily={fontName.head}
                fontSize={Math.min(7, 60 / Math.max(4, entry.length))}
              >
                {entry}
              </text>
            </g>
          );
        })}
        <circle cx={50} cy={50} r={5} fill={PAPER} />
      </svg>
      <svg width="100%" height="100%" viewBox="0 0 100 100" style={{ position: 'absolute', inset: 0 }}>
        <path d="M44 0h12L50 12Z" fill={INK} stroke={PAPER} strokeWidth={1} />
      </svg>
    </div>
  );
}

export interface RollCaptionProps {
  roll: RollView | undefined;
  waitingName: string | null;
  result?: string | null;
  zoom: number;
}

export function RollCaption({ roll, waitingName, result = null, zoom }: RollCaptionProps): React.ReactElement | null {
  useLanguage();
  const failed = roll?.invalid === true;
  const text = failed ? translate('That roll failed. Roll again.') : waitingName ? translate('Waiting for {0}...', waitingName) : result;
  if (!text) return null;
  return (
    <div
      className={waitingName && !failed ? 'pg-shown-late' : undefined}
      style={{
        position: 'absolute',
        left: '50%',
        top: '100%',
        marginTop: 6 / zoom,
        transform: `translateX(-50%) scale(${1 / zoom})`,
        transformOrigin: 'top center',
        whiteSpace: 'nowrap',
        fontFamily: fontName.head,
        fontSize: 14,
        lineHeight: '20px',
        padding: '2px 10px',
        borderRadius: 999,
        color: PAPER,
        backgroundColor: failed ? '#D92D20' : INK,
        pointerEvents: 'none',
      }}
    >
      {text}
    </div>
  );
}
