import { translate, useLanguage } from '../language';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Disc } from './parts';
import { cellOf, colOf, COLS, rowOf, ROWS, type Ply, type Side } from './rules';

const FRAME = 0.26;
const LIFT = 1.04;
const ASPECT = (COLS + 2 * FRAME) / (LIFT + ROWS + 2 * FRAME);
export const WOOD = './chess/wood/maple.jpg';
export const DARK_WOOD = './chess/wood/walnut.jpg';
const HOLE = 0.375;
const DISC_SIZE = 0.84;
const FALL_MS = 430;
const BOUNCE_MS = 170;

export function boardHeight(width: number): number {
  return Math.round(width / ASPECT);
}

export function fitBoard(maxWidth: number, maxHeight: number): number {
  return Math.max(0, Math.floor(Math.min(maxWidth, maxHeight * ASPECT)));
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface Geometry {
  cell: number;
  pad: number;
  lift: number;
  width: number;
  height: number;
  x: (col: number) => number;
  y: (row: number) => number;
}

function geometry(width: number): Geometry {
  const cell = width / (COLS + 2 * FRAME);
  const pad = cell * FRAME;
  const lift = cell * LIFT;
  return {
    cell,
    pad,
    lift,
    width,
    height: lift + ROWS * cell + 2 * pad,
    x: (col) => pad + col * cell + cell / 2,
    y: (row) => lift + pad + (ROWS - 1 - row) * cell + cell / 2,
  };
}

function framePath(g: Geometry): string {
  const w = g.width;
  const h = ROWS * g.cell + 2 * g.pad;
  const r = g.cell * 0.32;
  const outer = `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  const radius = g.cell * HOLE;
  const holes: string[] = [];
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const cx = g.x(col);
      const cy = g.y(row) - g.lift;
      holes.push(`M${cx - radius} ${cy}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0Z`);
    }
  }
  return outer + holes.join('');
}

function FrontPanel({ g }: { g: Geometry }): React.ReactElement {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const path = useMemo(() => framePath(g), [g]);
  const h = ROWS * g.cell + 2 * g.pad;
  const tile = Math.round(g.width * 0.95);
  const radius = g.cell * HOLE;
  const wall = g.cell * 0.075;
  const centers: { cx: number; cy: number; key: number }[] = [];
  for (let col = 0; col < COLS; col++)
    for (let row = 0; row < ROWS; row++) centers.push({ cx: g.x(col), cy: g.y(row) - g.lift, key: cellOf(col, row) });
  return (
    <svg
      width={g.width}
      height={h}
      viewBox={`0 0 ${g.width} ${h}`}
      aria-hidden
      style={{ position: 'absolute', left: 0, top: g.lift, display: 'block', pointerEvents: 'none' }}
    >
      <defs>
        <pattern id={`${id}w`} patternUnits="userSpaceOnUse" width={tile} height={tile}>
          <image href={WOOD} width={tile} height={tile} preserveAspectRatio="none" />
        </pattern>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff1da" stopOpacity="0.22" />
          <stop offset="0.45" stopColor="#fff1da" stopOpacity="0" />
          <stop offset="1" stopColor="#3a1d08" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1406" stopOpacity="0.75" />
          <stop offset="0.5" stopColor="#2a1406" stopOpacity="0.15" />
          <stop offset="1" stopColor="#ffe9c8" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffeccc" stopOpacity="0" />
          <stop offset="1" stopColor="#ffeccc" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <path d={path} fillRule="evenodd" fill={`url(#${id}w)`} />
      <path d={path} fillRule="evenodd" fill="#b5652a" opacity={0.5} style={{ mixBlendMode: 'multiply' }} />
      <path d={path} fillRule="evenodd" fill={`url(#${id}s)`} />
      {centers.map((center) => (
        <g key={center.key}>
          <circle cx={center.cx} cy={center.cy} r={radius - wall / 2} fill="none" stroke={`url(#${id}b)`} strokeWidth={wall} />
          <circle
            cx={center.cx}
            cy={center.cy}
            r={radius + g.cell * 0.018}
            fill="none"
            stroke={`url(#${id}c)`}
            strokeWidth={g.cell * 0.03}
          />
        </g>
      ))}
      <rect
        x={0.75}
        y={0.75}
        width={g.width - 1.5}
        height={h - 1.5}
        rx={g.cell * 0.32}
        fill="none"
        stroke="#3a1d08"
        strokeOpacity={0.35}
        strokeWidth={1.5}
      />
    </svg>
  );
}

interface BoardProps {
  width: number;
  gid: string;
  plies: readonly Ply[];
  heights: readonly number[];
  lines: readonly (readonly number[])[];
  hand: Side | null;
  cursor: number | null;
  touch: boolean;
  label: string;
  onCursor: (col: number | null) => void;
  onDrop: (col: number) => void;
  onLand: (row: number) => void;
}

export function Board({
  width,
  gid,
  plies,
  heights,
  lines,
  hand,
  cursor,
  touch,
  label,
  onCursor,
  onDrop,
  onLand,
}: BoardProps): React.ReactElement {
  useLanguage();
  const g = useMemo(() => geometry(width), [width]);
  const [hover, setHover] = useState<number | null>(null);
  const [armed, setArmed] = useState<{ key: string; col: number } | null>(null);
  const [track, setTrack] = useState({ gid, count: plies.length, grew: false, animate: false, id: 0 });
  const [landed, setLanded] = useState(-1);
  const trackRef = useRef(track);
  const discs = useRef(new Map<number, HTMLSpanElement>());
  const latest = useRef({ onLand, plies, g });
  const pointerType = useRef('mouse');
  const key = `${gid}:${plies.length}`;
  if (track.gid !== gid || track.count !== plies.length) {
    const grew = track.gid === gid && plies.length === track.count + 1;
    setTrack({ gid, count: plies.length, grew, animate: grew && !reducedMotion(), id: track.id + 1 });
  }

  useLayoutEffect(() => {
    latest.current = { onLand, plies, g };
  });

  useLayoutEffect(() => {
    trackRef.current = track;
    if (!track.grew) {
      for (const element of discs.current.values()) for (const animation of element.getAnimations()) animation.finish();
      return;
    }
    const { plies: shown, g: shape } = latest.current;
    const last = shown[track.count - 1];
    const element = discs.current.get(track.count - 1);
    if (!last || !element) return;
    if (!track.animate) {
      latest.current.onLand(last.row);
      return;
    }
    const distance = shape.y(last.row) - shape.lift / 2;
    const fall = Math.round(FALL_MS * Math.sqrt(distance / (shape.height - shape.lift / 2)));
    const total = fall + BOUNCE_MS;
    const hop = shape.cell * 0.11;
    const animation = element.animate(
      [
        { transform: `translateY(${-distance}px)`, offset: 0, easing: 'cubic-bezier(0.55, 0, 1, 0.55)' },
        { transform: 'translateY(0px)', offset: fall / total, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
        { transform: `translateY(${-hop}px)`, offset: (fall + BOUNCE_MS * 0.45) / total, easing: 'cubic-bezier(0.6, 0, 1, 0.6)' },
        { transform: 'translateY(0px)', offset: 1 },
      ],
      { duration: total },
    );
    const land = window.setTimeout(() => {
      latest.current.onLand(last.row);
    }, fall);
    animation.onfinish = () => {
        if (trackRef.current === track) setLanded(track.id);
    };
    return () => {
      window.clearTimeout(land);
    };
  }, [track]);

  const interactive = hand !== null;
  const armedColumn = armed?.key === key ? armed.col : null;
  const shownColumn = interactive ? (touch ? armedColumn : (hover ?? cursor)) : null;
  const previewColumn = shownColumn !== null && (heights[shownColumn] ?? ROWS) < ROWS ? shownColumn : null;
  const size = g.cell * DISC_SIZE;
  const last = plies[plies.length - 1];
  const settled = !(track.animate && track.gid === gid && track.count === plies.length && landed !== track.id);
  const highlight = new Set(settled ? lines.flat() : []);

  const drop = (col: number): void => {
    setArmed(null);
    onDrop(col);
  };

  return (
    <div
      role="group"
      aria-label={label}
      aria-roledescription={translate('game board')}
      style={{
        position: 'relative',
        width: g.width,
        height: g.height,
        flex: 'none',
        touchAction: 'manipulation',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      onPointerLeave={() => {
        setHover(null);
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: g.pad * 0.6,
          right: g.pad * 0.6,
          top: g.lift + g.pad * 0.6,
          bottom: g.pad * 0.6,
          borderRadius: g.cell * 0.2,
          backgroundColor: '#24130a',
          backgroundImage: `linear-gradient(180deg, rgba(10, 4, 0, 0.55), rgba(10, 4, 0, 0.2)), url(${DARK_WOOD})`,
          backgroundSize: `auto, ${Math.round(g.width * 0.7)}px`,
        }}
      />
      {previewColumn !== null && hand ? (
        <span style={{ position: 'absolute', left: g.x(previewColumn) - size / 2, top: g.y(heights[previewColumn] ?? 0) - size / 2 }}>
          <Disc side={hand} size={size} ghost />
        </span>
      ) : null}
      {plies.map((ply, index) => (
        <span
          key={index}
          ref={(element) => {
            if (element) discs.current.set(index, element);
            else discs.current.delete(index);
          }}
          style={{
            position: 'absolute',
            left: g.x(ply.col) - size / 2,
            top: g.y(ply.row) - size / 2,
            willChange: index === plies.length - 1 ? 'transform' : undefined,
          }}
        >
          <Disc side={ply.side} size={size} />
        </span>
      ))}
      <FrontPanel g={g} />
      {previewColumn !== null && hand ? (
        <span
          key={previewColumn}
          className="fr-hover"
          style={{ position: 'absolute', left: g.x(previewColumn) - size / 2, top: g.lift / 2 - size / 2, pointerEvents: 'none' }}
        >
          <Disc side={hand} size={size} />
        </span>
      ) : null}
      <svg width={g.width} height={g.height} aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {previewColumn !== null ? (
          <rect
            x={g.pad + previewColumn * g.cell + g.cell * 0.06}
            y={g.lift + g.pad * 0.5}
            width={g.cell * 0.88}
            height={ROWS * g.cell + g.pad}
            rx={g.cell * 0.44}
            fill="#fff6e4"
            opacity={0.1}
          />
        ) : null}
        {last && settled && highlight.size === 0 ? (
          <circle
            cx={g.x(last.col)}
            cy={g.y(last.row)}
            r={g.cell * (HOLE + 0.055)}
            fill="none"
            stroke="#ffd27a"
            strokeWidth={Math.max(2, g.cell * 0.045)}
          />
        ) : null}
        {[...highlight].map((cell) => (
          <circle
            key={cell}
            className="fr-ring"
            cx={g.x(colOf(cell))}
            cy={g.y(rowOf(cell))}
            r={g.cell * (HOLE + 0.05)}
            fill="none"
            stroke="#fff4dc"
            strokeWidth={Math.max(2.5, g.cell * 0.06)}
          />
        ))}
        {settled
          ? lines.map((line) => {
              const head = line[0] ?? 0;
              const tail = line[line.length - 1] ?? 0;
              const points = { x1: g.x(colOf(head)), y1: g.y(rowOf(head)), x2: g.x(colOf(tail)), y2: g.y(rowOf(tail)) };
              return (
                <g key={`${head}-${tail}`}>
                  <line
                    {...points}
                    className="fr-line"
                    pathLength={1}
                    stroke="#2a1406"
                    strokeOpacity={0.55}
                    strokeWidth={g.cell * 0.2}
                    strokeLinecap="round"
                  />
                  <line {...points} className="fr-line" pathLength={1} stroke="#fff4dc" strokeWidth={g.cell * 0.11} strokeLinecap="round" />
                </g>
              );
            })
          : null}
      </svg>
      {Array.from({ length: COLS }, (_, col) => {
        const full = (heights[col] ?? ROWS) >= ROWS;
        return (
          <button
            key={col}
            type="button"
            aria-label={translate('Drop a disc in column {0}', col + 1)}
            disabled={!interactive || full}
            tabIndex={interactive && !full ? 0 : -1}
            onPointerDown={(event) => {
              pointerType.current = event.pointerType;
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setHover(col);
            }}
            onFocus={() => {
              if (interactive) onCursor(col);
            }}
            onClick={(event) => {
              if (!interactive || full) return;
              const viaKeyboard = event.detail === 0;
              if (touch && !viaKeyboard && pointerType.current !== 'mouse' && armedColumn !== col) {
                setArmed({ key, col });
                return;
              }
              drop(col);
            }}
            style={{
              position: 'absolute',
              left: g.pad + col * g.cell,
              top: 0,
              width: g.cell,
              height: g.height,
              padding: 0,
              border: 'none',
              background: 'transparent',
              cursor: interactive && !full ? 'pointer' : 'default',
              outline: 'none',
            }}
          />
        );
      })}
    </div>
  );
}
