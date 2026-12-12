import { useEffect, useRef, useState, type RefObject } from 'react';
import { CURSOR_COLORS } from '../presence';

const CONFETTI_PIECES = 28;
const TRAIL_LIFETIME_MS = 260;
const TRAIL_MIN_SPEED_PX_PER_MS = 0.9;
const TRAIL_WIDTH = 6;
const TRAIL_OPACITY = 0.5;
const TRAIL_SIMPLIFY_PX = 0.75;
const TRAIL_STEP_PX = 4;

interface ConfettiPiece {
  dx: number;
  dy: number;
  spin: number;
  color: string;
  delay: number;
}

export function Confetti({ x, y, onDone }: { x: number; y: number; onDone: () => void }): React.ReactElement {
  const [pieces] = useState<ConfettiPiece[]>(() =>
    Array.from({ length: CONFETTI_PIECES }, (_, index) => {
      const angle = Math.random() * Math.PI * 2;
      const reach = 60 + Math.random() * 140;
      return {
        dx: Math.cos(angle) * reach,
        dy: Math.sin(angle) * reach - 60,
        spin: (Math.random() - 0.5) * 900,
        color: CURSOR_COLORS[index % CURSOR_COLORS.length] ?? CURSOR_COLORS[0],
        delay: Math.random() * 80,
      };
    }),
  );
  return (
    <div
      className="pg-confetti"
      style={{ left: x, top: y }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onDone();
      }}
    >
      {pieces.map((piece, index) => (
        <i
          key={index}
          style={
            {
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}ms`,
              '--dx': `${piece.dx}px`,
              '--dy': `${piece.dy}px`,
              '--spin': `${piece.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export interface TrailCursor {
  id: string;
  x: number;
  y: number;
  color: string;
}

interface TrailPoint {
  x: number;
  y: number;
  at: number;
}

function distanceToLine(point: TrailPoint, from: TrailPoint, to: TrailPoint): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(point.x - from.x, point.y - from.y);
  return Math.abs(dy * point.x - dx * point.y + to.x * from.y - to.y * from.x) / length;
}

function simplify(points: TrailPoint[]): TrailPoint[] {
  if (points.length < 3) return points;
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return points;
  let farthest = 0;
  let split = 0;
  for (let index = 1; index < points.length - 1; index++) {
    const point = points[index];
    const away = point ? distanceToLine(point, first, last) : 0;
    if (away > farthest) {
      farthest = away;
      split = index;
    }
  }
  if (farthest <= TRAIL_SIMPLIFY_PX) return [first, last];
  return [...simplify(points.slice(0, split + 1)).slice(0, -1), ...simplify(points.slice(split))];
}

function smoothTrail(points: TrailPoint[]): TrailPoint[] {
  const corners = simplify(points);
  const smooth: TrailPoint[] = [];
  for (let index = 0; index < corners.length - 1; index++) {
    const p1 = corners[index];
    const p2 = corners[index + 1];
    if (!p1 || !p2) continue;
    const p0 = corners[index - 1] ?? p1;
    const p3 = corners[index + 2] ?? p2;
    const steps = Math.min(24, Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / TRAIL_STEP_PX)));
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const blend = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      smooth.push({ x: blend(p0.x, p1.x, p2.x, p3.x), y: blend(p0.y, p1.y, p2.y, p3.y), at: p1.at + (p2.at - p1.at) * t });
    }
  }
  const head = corners.at(-1);
  if (head) smooth.push(head);
  return smooth;
}

export type TrailFeed = (cursors: TrailCursor[], inFrame: boolean) => void;

export function CursorTrails({ feedRef }: { feedRef: RefObject<TrailFeed | null> }): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const layer = document.createElement('canvas');
    const ink = layer.getContext('2d');
    if (!canvas || !context || !ink) return;
    const trails = new Map<string, { color: string; points: TrailPoint[] }>();
    let cursors: TrailCursor[] = [];
    let frame = 0;

    const draw = (): void => {
      frame = 0;
      const now = performance.now();
      const scale = window.devicePixelRatio || 1;
      const width = Math.round(canvas.clientWidth * scale);
      const height = Math.round(canvas.clientHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        layer.width = width;
        layer.height = height;
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, width, height);
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clearRect(0, 0, width, height);
      ink.setTransform(scale, 0, 0, scale, 0, 0);
      ink.lineCap = 'round';
      ink.lineJoin = 'round';

      const present = new Set<string>();
      for (const cursor of cursors) {
        present.add(cursor.id);
        const trail = trails.get(cursor.id) ?? { color: cursor.color, points: [] };
        trail.color = cursor.color;
        const last = trail.points.at(-1);
        if (!last || last.x !== cursor.x || last.y !== cursor.y) trail.points.push({ x: cursor.x, y: cursor.y, at: now });
        trails.set(cursor.id, trail);
      }

      let alive = false;
      let drawn = false;
      for (const [id, trail] of trails) {
        trail.points = trail.points.filter((point) => now - point.at <= TRAIL_LIFETIME_MS);
        if (trail.points.length === 0 && !present.has(id)) trails.delete(id);
        const [oldest] = trail.points;
        const newest = trail.points.at(-1);
        if (!oldest || !newest || trail.points.length < 2) continue;
        alive = true;
        const travelled = Math.hypot(newest.x - oldest.x, newest.y - oldest.y);
        if (travelled / Math.max(1, newest.at - oldest.at) < TRAIL_MIN_SPEED_PX_PER_MS) continue;
        const smooth = smoothTrail(trail.points);
        ink.strokeStyle = trail.color;
        for (let index = 1; index < smooth.length; index++) {
          const from = smooth[index - 1];
          const to = smooth[index];
          if (!from || !to) continue;
          const freshness = Math.max(0, 1 - (now - to.at) / TRAIL_LIFETIME_MS);
          ink.lineWidth = Math.max(0.5, TRAIL_WIDTH * Math.sqrt(freshness));
          ink.beginPath();
          ink.moveTo(from.x, from.y);
          ink.lineTo(to.x, to.y);
          ink.stroke();
          drawn = true;
        }
      }
      if (drawn && width > 0 && height > 0) {
        context.globalAlpha = TRAIL_OPACITY;
        context.drawImage(layer, 0, 0);
        context.globalAlpha = 1;
      }
      if (alive) frame = requestAnimationFrame(draw);
    };

    feedRef.current = (next, inFrame) => {
      cursors = next;
      if (inFrame) {
        cancelAnimationFrame(frame);
        draw();
      } else if (frame === 0) frame = requestAnimationFrame(draw);
    };
    return () => {
      feedRef.current = null;
      cancelAnimationFrame(frame);
    };
  }, [feedRef]);

  return (
    <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 13 }} />
  );
}
