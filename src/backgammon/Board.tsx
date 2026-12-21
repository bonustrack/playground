import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useId, useMemo, useRef, useState } from 'react';
import { ART, CubeFace, reducedMotion } from './parts';
import {
  BAR,
  CHECKERS,
  HEAD,
  OFF,
  across,
  nextSteps,
  other,
  targetsFrom,
  type Side,
  type Step,
  type Target,
  type TurnState,
  type Variant,
} from './rules';

const FRAME = 0.3;
const FRAME_Y = 0.42;
const BAR_W = 1;
const TRAY_GAP = 0.3;
const TRAY = 1.2;
const POINT = 4.8;
const GAP = 1.6;
const SPACING = 0.92;
const CHECKER = 0.9;
const SLICE = 0.25;
const UNITS_W = FRAME + 6 + BAR_W + 6 + TRAY_GAP + TRAY + FRAME;
const UNITS_H = FRAME_Y * 2 + POINT * 2 + GAP;
const ASPECT = UNITS_W / UNITS_H;
const MOVE_MS = 300;
const DRAG_START = 6;
const DOUBLE_TAP_MS = 340;

export function boardHeight(width: number): number {
  return Math.round(width / ASPECT);
}

export function fitBoard(maxWidth: number, maxHeight: number): number {
  return Math.max(0, Math.floor(Math.min(maxWidth, maxHeight * ASPECT)));
}

export type Stacks = Readonly<Record<Side, readonly (readonly number[])[]>>;

const START: readonly (readonly [number, number])[] = [
  [24, 2],
  [13, 5],
  [8, 3],
  [6, 5],
];
const LONG_START: readonly (readonly [number, number])[] = [[HEAD, CHECKERS]];

export function startStacks(variant: Variant): Stacks {
  const build = (offset: number): number[][] => {
    const list: number[][] = Array.from({ length: 26 }, () => []);
    let id = offset;
    for (const [point, count] of variant === 'long' ? LONG_START : START)
      for (let index = 0; index < count; index++) list[point]?.push(id++);
    return list;
  };
  return { a: build(0), b: build(15) };
}

export function stepStacks(stacks: Stacks, side: Side, step: Step, variant: Variant): { stacks: Stacks; id: number; hit: number | null } {
  const mine = stacks[side].map((list) => [...list]);
  const theirs = stacks[other(side)].map((list) => [...list]);
  const [from, to] = step;
  const id = mine[from]?.pop() ?? -1;
  let hit: number | null = null;
  if (to >= 1) {
    const target = theirs[25 - to] ?? [];
    if (variant === 'short' && target.length === 1) {
      hit = target.pop() ?? null;
      if (hit !== null) theirs[BAR]?.push(hit);
    }
    mine[to]?.push(id);
  } else mine[OFF]?.push(id);
  return { stacks: side === 'a' ? { a: mine, b: theirs } : { a: theirs, b: mine }, id, hit };
}

export interface Geometry {
  w: number;
  width: number;
  height: number;
  size: number;
  top: number;
  bottom: number;
  mid: number;
  left: number;
  right: number;
  bar: number;
  tray: number;
  pointX: (view: number) => number;
}

export function geometry(width: number): Geometry {
  const w = width / UNITS_W;
  const height = width / ASPECT;
  const left = FRAME * w;
  const bar = left + 6 * w;
  const right = bar + BAR_W * w;
  const tray = right + 6 * w + TRAY_GAP * w;
  return {
    w,
    width,
    height,
    size: CHECKER * w,
    top: FRAME_Y * w,
    bottom: height - FRAME_Y * w,
    mid: height / 2,
    left,
    right,
    bar,
    tray,
    pointX: (view) =>
      view <= 6
        ? right + (6 - view + 0.5) * w
        : view <= 12
          ? left + (12 - view + 0.5) * w
          : view <= 18
            ? left + (view - 13 + 0.5) * w
            : right + (view - 19 + 0.5) * w,
  };
}

export function slotOf(g: Geometry, bottom: Side, side: Side, point: number, index: number, variant: Variant): { x: number; y: number } {
  const near = side === bottom;
  if (point === BAR) {
    const k = Math.min(index, 3);
    return { x: g.bar + (BAR_W * g.w) / 2, y: near ? g.mid - 0.78 * g.w - k * SPACING * g.w : g.mid + 0.78 * g.w + k * SPACING * g.w };
  }
  if (point === OFF) {
    const y = (index + 0.5) * SLICE * g.w + 0.12 * g.w;
    return { x: g.tray + (TRAY * g.w) / 2, y: near ? g.bottom - y : g.top + y };
  }
  const view = near ? point : across(point, variant);
  const k = Math.min(index, 4);
  const offset = (k + 0.5) * SPACING * g.w + 0.02 * g.w;
  return { x: g.pointX(view), y: view >= 13 ? g.top + offset : g.bottom - offset };
}

export function cubeSpot(g: Geometry, bottom: Side, owner: Side | null): { x: number; y: number } {
  const x = g.tray + (TRAY * g.w) / 2;
  if (owner === null) return { x, y: g.mid };
  return { x, y: owner === bottom ? g.mid + 1.32 * g.w : g.mid - 1.32 * g.w };
}

function locate(g: Geometry, x: number, y: number): number | null {
  const top = y < g.mid;
  if (x >= g.left && x < g.bar) {
    const col = Math.floor((x - g.left) / g.w);
    return top ? 13 + col : 12 - col;
  }
  if (x >= g.right && x < g.right + 6 * g.w) {
    const col = Math.floor((x - g.right) / g.w);
    return top ? 19 + col : 6 - col;
  }
  if (x >= g.bar && x < g.right) return BAR;
  if (x >= g.right + 6 * g.w) return OFF;
  return null;
}

const Surface = memo(function Surface({ width, bottom, numbers }: { width: number; bottom: Side; numbers: boolean }): React.ReactElement {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = geometry(width);
  const { w } = g;
  const field = (x: number): React.ReactElement => (
    <g>
      <rect x={x} y={g.top} width={6 * w} height={g.bottom - g.top} fill={`url(#${id}l)`} />
      <rect x={x} y={g.top} width={6 * w} height={g.bottom - g.top} fill={`url(#${id}v)`} />
    </g>
  );
  const triangles = Array.from({ length: 24 }, (_, index) => {
    const view = index + 1;
    const cx = g.pointX(view);
    const top = view >= 13;
    const base = top ? g.top : g.bottom;
    const tip = top ? g.top + POINT * w * 0.96 : g.bottom - POINT * w * 0.96;
    const half = w * 0.47;
    const points = `${cx - half},${base} ${cx + half},${base} ${cx},${tip}`;
    const dark = view % 2 === (bottom === 'a' ? 1 : 0);
    return (
      <g key={view}>
        <polygon points={points} fill={`url(#${id}f)`} />
        <polygon points={points} fill={dark ? '#7c2420' : '#efe2c4'} style={{ mixBlendMode: 'multiply' }} />
        <polygon points={points} fill={`url(#${id}${top ? 'pt' : 'pb'})`} />
      </g>
    );
  });
  const trayHeight = POINT * w;
  return (
    <svg
      width={width}
      height={g.height}
      viewBox={`0 0 ${width} ${g.height}`}
      aria-hidden
      style={{ position: 'absolute', inset: 0, display: 'block' }}
    >
      <defs>
        <pattern id={`${id}w`} patternUnits="userSpaceOnUse" width={width * 0.5} height={width * 0.5}>
          <image href={ART.wood} width={width * 0.5} height={width * 0.5} preserveAspectRatio="none" />
        </pattern>
        <pattern id={`${id}l`} patternUnits="userSpaceOnUse" width={w * 6} height={w * 6}>
          <image href={ART.leather} width={w * 6} height={w * 6} preserveAspectRatio="none" />
        </pattern>
        <pattern id={`${id}f`} patternUnits="userSpaceOnUse" width={w * 3} height={w * 3}>
          <image href={ART.felt} width={w * 3} height={w * 3} preserveAspectRatio="none" />
        </pattern>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000000" stopOpacity="0.32" />
          <stop offset="0.06" stopColor="#000000" stopOpacity="0" />
          <stop offset="0.94" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id={`${id}pt`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000000" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={`${id}pb`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#000000" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1da" stopOpacity="0.16" />
          <stop offset="0.5" stopColor="#fff1da" stopOpacity="0" />
          <stop offset="1" stopColor="#2a1406" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={width} height={g.height} rx={w * 0.38} fill={`url(#${id}w)`} />
      <rect x={0} y={0} width={width} height={g.height} rx={w * 0.38} fill="#5a2e12" opacity={0.28} style={{ mixBlendMode: 'multiply' }} />
      <rect x={0} y={0} width={width} height={g.height} rx={w * 0.38} fill={`url(#${id}s)`} />
      {field(g.left)}
      {field(g.right)}
      {triangles}
      {[g.left, g.right].map((x) => (
        <rect
          key={x}
          x={x - 0.75}
          y={g.top - 0.75}
          width={6 * w + 1.5}
          height={g.bottom - g.top + 1.5}
          fill="none"
          stroke="#1d0d04"
          strokeOpacity={0.55}
          strokeWidth={1.5}
        />
      ))}
      {[g.top, g.bottom - trayHeight].map((y) => (
        <g key={y}>
          <rect x={g.tray} y={y} width={TRAY * w} height={trayHeight} rx={w * 0.12} fill={`url(#${id}l)`} />
          <rect x={g.tray} y={y} width={TRAY * w} height={trayHeight} rx={w * 0.12} fill="#000000" opacity={0.28} />
          <rect
            x={g.tray - 0.75}
            y={y - 0.75}
            width={TRAY * w + 1.5}
            height={trayHeight + 1.5}
            rx={w * 0.12}
            fill="none"
            stroke="#1d0d04"
            strokeOpacity={0.55}
            strokeWidth={1.5}
          />
        </g>
      ))}
      <line
        x1={g.bar + (BAR_W * w) / 2}
        y1={w * 0.08}
        x2={g.bar + (BAR_W * w) / 2}
        y2={g.height - w * 0.08}
        stroke="#1d0d04"
        strokeOpacity={0.45}
        strokeWidth={Math.max(1, w * 0.04)}
      />
      {[g.mid - POINT * w * 0.55, g.mid + POINT * w * 0.55].map((y) => (
        <rect
          key={y}
          x={g.bar + BAR_W * w * 0.3}
          y={y - w * 0.32}
          width={BAR_W * w * 0.4}
          height={w * 0.64}
          rx={w * 0.06}
          fill="#c89b4a"
          stroke="#7a5520"
          strokeWidth={Math.max(1, w * 0.03)}
          opacity={0.9}
        />
      ))}
      <rect
        x={0.75}
        y={0.75}
        width={width - 1.5}
        height={g.height - 1.5}
        rx={w * 0.38}
        fill="none"
        stroke="#1d0d04"
        strokeOpacity={0.4}
        strokeWidth={1.5}
      />
      {numbers
        ? Array.from({ length: 24 }, (_, index) => {
            const view = index + 1;
            return (
              <text
                key={view}
                x={g.pointX(view)}
                y={view >= 13 ? g.top - w * 0.12 : g.bottom + w * 0.31}
                textAnchor="middle"
                fontFamily={fontName.sans}
                fontSize={w * 0.27}
                fill="#f6e7c8"
                fillOpacity={0.62}
              >
                {view}
              </text>
            );
          })
        : null}
    </svg>
  );
});

interface Drag {
  id: number;
  from: number;
  pointer: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moving: boolean;
}

export interface BoardProps {
  width: number;
  variant: Variant;
  bottom: Side;
  stacks: Stacks;
  turn: TurnState | null;
  moved: number | null;
  recent: ReadonlySet<number>;
  traces: readonly { side: Side; point: number }[];
  cube: { value: number; owner: Side | null; offered: boolean } | null;
  leftGap?: React.ReactNode;
  rightGap?: React.ReactNode;
  center?: React.ReactNode;
  label: string;
  onPlay: (path: Step[]) => void;
  onRefuse?: (from: number, to: number | null) => void;
}

export function Board({
  width,
  variant,
  bottom,
  stacks,
  turn,
  moved,
  recent,
  traces,
  cube,
  leftGap,
  rightGap,
  center,
  label,
  onPlay,
  onRefuse,
}: BoardProps): React.ReactElement {
  useLanguage();
  const g = useMemo(() => geometry(width), [width]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<{ key: string; point: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const lastTap = useRef<{ point: number; at: number }>({ point: -1, at: 0 });
  const [still] = useState(reducedMotion);
  const turnKey = turn ? `${turn.dice.join('')}:${turn.steps.length}:${turn.steps.flat().join(',')}` : '';
  const next = useMemo(() => (turn ? nextSteps(turn) : []), [turn]);
  const movable = useMemo(() => new Set(next.map((step) => step[0])), [next]);
  const chosen = selected && selected.key === turnKey && movable.has(selected.point) ? selected.point : null;
  const active = drag?.moving ? drag.from : chosen;
  const targets = useMemo<Target[]>(() => (turn && active !== null ? targetsFrom(turn, active) : []), [turn, active]);
  const counts = (side: Side, point: number): number => stacks[side][point]?.length ?? 0;

  const play = (path: Step[]): void => {
    setSelected(null);
    onPlay(path);
  };

  const smart = (point: number): boolean => {
    if (!turn) return false;
    const singles = targetsFrom(turn, point)
      .filter((target) => target.path.length === 1)
      .sort((left, right) => right.path[0]![0] - right.path[0]![1] - (left.path[0]![0] - left.path[0]![1]));
    const best = singles[0];
    if (!best) return false;
    play(best.path);
    return true;
  };

  const tap = (point: number | null): void => {
    if (!turn || point === null) {
      setSelected(null);
      return;
    }
    const now = performance.now();
    const double = lastTap.current.point === point && now - lastTap.current.at < DOUBLE_TAP_MS;
    lastTap.current = { point, at: now };
    if (chosen !== null) {
      const target = targets.find((item) => item.to === point);
      if (target) {
        play(target.path);
        return;
      }
      if (point !== chosen) onRefuse?.(chosen, point);
    }
    if (movable.has(point)) {
      if (double && smart(point)) {
        lastTap.current = { point: -1, at: 0 };
        return;
      }
      setSelected(chosen === point && !double ? null : { key: turnKey, point });
      return;
    }
    if (chosen === null && point !== BAR) {
      const landing = next.filter((step) => Math.max(0, step[1]) === point);
      const only = landing[0];
      if (only && landing.every((step) => step[0] === only[0] && step[1] === only[1])) {
        play([only]);
        return;
      }
      if (counts(bottom, point) > 0) onRefuse?.(point, null);
    }
    setSelected(null);
  };

  const local = (event: React.PointerEvent): { x: number; y: number } => {
    const rect = rootRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!turn || event.button > 0) return;
    const { x, y } = local(event);
    const point = locate(g, x, y);
    if (point === null || !movable.has(point)) return;
    const id = stacks[bottom][point]?.at(-1);
    if (id === undefined) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id, from: point, pointer: event.pointerId, startX: x, startY: y, x, y, moving: false });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const { x, y } = local(event);
    const moving = drag.moving || Math.hypot(x - drag.startX, y - drag.startY) > DRAG_START;
    setDrag({ ...drag, x, y, moving });
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>): void => {
    const { x, y } = local(event);
    const point = locate(g, x, y);
    if (drag && drag.pointer === event.pointerId && drag.moving) {
      setDrag(null);
      const target = targets.find((item) => item.to === point);
      if (target) play(target.path);
      else if (point !== null && point !== drag.from) onRefuse?.(drag.from, point);
      return;
    }
    setDrag(null);
    tap(point);
  };

  const checkers: React.ReactElement[] = [];
  const labels: React.ReactElement[] = [];
  for (const side of ['a', 'b'] as const) {
    stacks[side].forEach((list, point) => {
      list.forEach((id, index) => {
        const spot = slotOf(g, bottom, side, point, index, variant);
        const off = point === OFF;
        const dragging = drag?.moving && drag.id === id;
        const x = dragging ? drag.x : spot.x;
        const y = dragging ? drag.y : spot.y;
        const top = index === list.length - 1;
        const ring = turn && side === bottom && top && !off && (point === chosen || (chosen === null && !drag && movable.has(point)));
        checkers.push(
          <div
            key={id}
            data-checker={id}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: g.size,
              height: g.size,
              transform: `translate3d(${x - g.size / 2}px, ${y - g.size / 2}px, 0)${dragging ? ' scale(1.1)' : point === chosen && top ? ' scale(1.05)' : ''}`,
              transition: dragging || still ? 'none' : `transform ${MOVE_MS}ms cubic-bezier(0.3, 0.7, 0.3, 1)`,
              zIndex: dragging ? 40 : id === moved ? 30 : off ? 1 : 2 + Math.min(index, 4),
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: (g.size - TRAY * g.w * 0.84) / 2,
                top: (g.size - SLICE * g.w * 0.86) / 2,
                width: TRAY * g.w * 0.84,
                height: SLICE * g.w * 0.86,
                borderRadius: g.w * 0.06,
                background:
                  side === 'a'
                    ? 'linear-gradient(180deg, #fffaf0 0%, #eadcbd 55%, #c9b48b 100%)'
                    : 'linear-gradient(180deg, #4a3d36 0%, #1e1915 55%, #0d0a08 100%)',
                opacity: off ? 1 : 0,
                transform: off ? 'scaleY(1)' : 'scaleY(3)',
                transition: still
                  ? 'none'
                  : `opacity 160ms ease ${off ? MOVE_MS - 140 : 0}ms, transform 200ms ease ${off ? MOVE_MS - 160 : 0}ms`,
              }}
            />
            <img
              src={side === 'a' ? ART.ivory : ART.ebony}
              alt=""
              draggable={false}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'block',
                width: g.size,
                height: g.size,
                borderRadius: 999,
                opacity: off ? 0 : 1,
                transform: off ? 'scaleY(0.3)' : 'scaleY(1)',
                transition: still
                  ? 'none'
                  : `opacity 160ms ease ${off ? MOVE_MS - 160 : 0}ms, transform 200ms ease ${off ? MOVE_MS - 180 : 0}ms`,
                outline: ring
                  ? `${Math.max(2, g.w * 0.07)}px solid ${point === chosen ? '#ffd36b' : 'rgba(255, 211, 107, 0.55)'}`
                  : recent.has(id)
                    ? `${Math.max(1.5, g.w * 0.05)}px solid rgba(255, 224, 150, 0.7)`
                    : 'none',
                outlineOffset: -1,
              }}
            />
          </div>,
        );
      });
      const shown = point === OFF ? 0 : point === BAR ? 4 : 5;
      if (shown > 0 && list.length > shown) {
        const spot = slotOf(g, bottom, side, point, shown - 1, variant);
        labels.push(
          <span
            key={`${side}${point}`}
            style={{
              position: 'absolute',
              left: spot.x - g.size / 2,
              top: spot.y - g.size / 2,
              width: g.size,
              height: g.size,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: fontName.head,
              fontSize: g.size * 0.46,
              color: side === 'a' ? '#4a3418' : '#f4e7cf',
              zIndex: 35,
              pointerEvents: 'none',
            }}
          >
            {list.length}
          </span>,
        );
      }
    });
  }

  const ghosts = targets.map((target) => {
    if (target.to === OFF) return null;
    const spot = slotOf(g, bottom, bottom, target.to, counts(bottom, target.to), variant);
    return (
      <span
        key={target.to}
        style={{
          position: 'absolute',
          left: spot.x - g.size / 2,
          top: spot.y - g.size / 2,
          width: g.size,
          height: g.size,
          zIndex: 20,
          pointerEvents: 'none',
        }}
      >
        <img
          src={bottom === 'a' ? ART.ivory : ART.ebony}
          alt=""
          draggable={false}
          style={{ display: 'block', width: g.size, height: g.size, opacity: 0.55 }}
        />
      </span>
    );
  });

  const glow = targets.map((target) => {
    if (target.to === OFF) {
      return (
        <rect
          key="off"
          className="bg-glow"
          x={g.tray + 1}
          y={g.bottom - POINT * g.w + 1}
          width={TRAY * g.w - 2}
          height={POINT * g.w - 2}
          rx={g.w * 0.12}
          fill="rgba(255, 211, 107, 0.3)"
          stroke="#ffd36b"
          strokeWidth={Math.max(2, g.w * 0.07)}
        />
      );
    }
    const cx = g.pointX(target.to);
    const top = target.to >= 13;
    const base = top ? g.top : g.bottom;
    const tip = top ? g.top + POINT * g.w * 0.96 : g.bottom - POINT * g.w * 0.96;
    const half = g.w * 0.47;
    return (
      <polygon
        key={target.to}
        className="bg-glow"
        points={`${cx - half},${base} ${cx + half},${base} ${cx},${tip}`}
        fill="rgba(255, 211, 107, 0.42)"
        stroke="#ffd36b"
        strokeWidth={Math.max(2, g.w * 0.07)}
        strokeLinejoin="round"
      />
    );
  });

  const cubePlace = cubeSpot(g, bottom, cube?.owner ?? null);
  const cubeSize = g.w * 0.86;

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      aria-roledescription={translate('game board')}
      style={{
        position: 'relative',
        width: g.width,
        height: g.height,
        flex: 'none',
        touchAction: turn ? 'none' : 'manipulation',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        cursor: turn ? 'pointer' : 'default',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        setDrag(null);
      }}
    >
      <Surface width={width} bottom={bottom} numbers={g.w >= 30} />
      <svg width={g.width} height={g.height} aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}>
        {glow}
        {traces.map((trace, index) => {
          const spot = slotOf(g, bottom, trace.side, trace.point, Math.max(0, counts(trace.side, trace.point)), variant);
          return (
            <circle
              key={`${trace.side}${trace.point}${index}`}
              cx={spot.x}
              cy={spot.y}
              r={g.size * 0.42}
              fill="none"
              stroke="rgba(255, 228, 160, 0.75)"
              strokeWidth={Math.max(1.5, g.w * 0.05)}
              strokeDasharray={`${g.w * 0.16} ${g.w * 0.12}`}
            />
          );
        })}
      </svg>
      {checkers}
      {labels}
      {ghosts}
      {cube ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transform: `translate3d(${cubePlace.x - cubeSize / 2}px, ${cubePlace.y - cubeSize / 2}px, 0)`,
            transition: still ? 'none' : 'transform 420ms cubic-bezier(0.3, 0.7, 0.3, 1)',
            zIndex: 25,
            pointerEvents: 'none',
          }}
        >
          <CubeFace value={cube.value} size={cubeSize} offered={cube.offered} />
        </div>
      ) : null}
      {[
        { node: leftGap, x: g.left },
        { node: rightGap, x: g.right },
      ].map((gap, index) =>
        gap.node ? (
          <div
            key={index}
            className="bg-gap"
            onPointerDown={(event) => {
              event.stopPropagation();
            }}
            onPointerUp={(event) => {
              event.stopPropagation();
            }}
            style={{
              position: 'absolute',
              left: gap.x,
              top: g.mid - (GAP * g.w) / 2,
              width: 6 * g.w,
              height: GAP * g.w,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: g.w * 0.3,
              zIndex: 45,
              pointerEvents: 'none',
            }}
          >
            {gap.node}
          </div>
        ) : null,
      )}
      {center ? (
        <div
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
          }}
          className="bg-gap"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            pointerEvents: 'none',
          }}
        >
          {center}
        </div>
      ) : null}
    </div>
  );
}
