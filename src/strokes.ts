import type { Stroke } from './board';

export type DrawTool = 'move' | 'pen' | 'eraser';
export type StrokeShape = 'line' | 'arrow' | 'rect' | 'ellipse';
export type PenShape = 'free' | StrokeShape;

export const STROKE_SHAPES: readonly string[] = ['line', 'arrow', 'rect', 'ellipse'];
export const PEN_WIDTHS = [2, 5, 10] as const;
export const PEN_COLORS = [
  '#b60205',
  '#d93f0b',
  '#fbca04',
  '#0e8a16',
  '#006b75',
  '#1d76db',
  '#0052cc',
  '#5319e7',
  '#e99695',
  '#f9d0c4',
  '#fef2c0',
  '#c2e0c6',
  '#bfdadc',
  '#c5def5',
  '#bfd4f2',
  '#d4c5f9',
] as const;

function channels(color: string): [number, number, number] {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function nearestPenColor(color: string): string {
  const [r, g, b] = channels(color);
  let best: string = PEN_COLORS[0];
  let bestDistance = Infinity;
  for (const swatch of PEN_COLORS.slice(0, 8)) {
    const [sr, sg, sb] = channels(swatch);
    const distance = (sr - r) ** 2 + (sg - g) ** 2 + (sb - b) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = swatch;
    }
  }
  return best;
}
export const DEFAULT_PEN_WIDTH = PEN_WIDTHS[1];

const ARROW_HEAD_ANGLE = (5 * Math.PI) / 6;
const ARROW_HEAD_MIN_LENGTH = 12;
const ARROW_HEAD_WIDTHS = 4;
const ELLIPSE_OUTLINE_STEPS = 32;
const SNAP_ANGLE = Math.PI / 4;

function freehandPathData(points: readonly number[]): string {
  const [startX = 0, startY = 0] = points;
  let path = `M${startX} ${startY}`;
  if (points.length <= 2) return `${path}L${startX} ${startY}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const x = points[i] ?? 0;
    const y = points[i + 1] ?? 0;
    const nextX = points[i + 2] ?? x;
    const nextY = points[i + 3] ?? y;
    path += `Q${x} ${y} ${(x + nextX) / 2} ${(y + nextY) / 2}`;
  }
  return `${path}L${points.at(-2) ?? startX} ${points.at(-1) ?? startY}`;
}

export function strokePathData(stroke: Pick<Stroke, 'points' | 'shape' | 'width'>): string {
  if (!stroke.shape) return freehandPathData(stroke.points);
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = stroke.points;
  if (stroke.shape === 'rect') return `M${x1} ${y1}H${x2}V${y2}H${x1}Z`;
  if (stroke.shape === 'ellipse') {
    const radiusX = Math.abs(x2 - x1) / 2;
    const radiusY = Math.abs(y2 - y1) / 2;
    const left = Math.min(x1, x2);
    const middleY = (y1 + y2) / 2;
    if (radiusX === 0 || radiusY === 0) return `M${x1} ${y1}L${x2} ${y2}`;
    return `M${left} ${middleY}A${radiusX} ${radiusY} 0 1 0 ${left + radiusX * 2} ${middleY}A${radiusX} ${radiusY} 0 1 0 ${left} ${middleY}Z`;
  }
  const line = `M${x1} ${y1}L${x2} ${y2}`;
  if (stroke.shape === 'line') return line;
  const length = Math.hypot(x2 - x1, y2 - y1);
  const head = Math.min(length, Math.max(ARROW_HEAD_MIN_LENGTH, stroke.width * ARROW_HEAD_WIDTHS));
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const wing = (turn: number): string =>
    `${(x2 + head * Math.cos(angle + turn)).toFixed(1)} ${(y2 + head * Math.sin(angle + turn)).toFixed(1)}`;
  return `${line}M${wing(ARROW_HEAD_ANGLE)}L${x2} ${y2}L${wing(-ARROW_HEAD_ANGLE)}`;
}

function outlinePoints(stroke: Stroke): readonly number[] {
  if (!stroke.shape || stroke.shape === 'line' || stroke.shape === 'arrow') return stroke.points;
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = stroke.points;
  if (stroke.shape === 'rect') return [x1, y1, x2, y1, x2, y2, x1, y2, x1, y1];
  const outline: number[] = [];
  for (let step = 0; step <= ELLIPSE_OUTLINE_STEPS; step++) {
    const angle = (step / ELLIPSE_OUTLINE_STEPS) * Math.PI * 2;
    outline.push((x1 + x2) / 2 + (Math.abs(x2 - x1) / 2) * Math.cos(angle), (y1 + y2) / 2 + (Math.abs(y2 - y1) / 2) * Math.sin(angle));
  }
  return outline;
}

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function strokeIsNear(stroke: Stroke, x: number, y: number, reach: number): boolean {
  const points = outlinePoints(stroke);
  const tolerance = reach + stroke.width / 2;
  for (let i = 0; i < points.length; i += 2) {
    const ax = points[i] ?? 0;
    const ay = points[i + 1] ?? 0;
    const bx = points[i + 2] ?? ax;
    const by = points[i + 3] ?? ay;
    if (distanceToSegment(x, y, ax, ay, bx, by) <= tolerance) return true;
  }
  return false;
}

export function constrainedShapeEnd(shape: StrokeShape, startX: number, startY: number, x: number, y: number): { x: number; y: number } {
  const dx = x - startX;
  const dy = y - startY;
  if (shape === 'rect' || shape === 'ellipse') {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: startX + Math.sign(dx || 1) * side, y: startY + Math.sign(dy || 1) * side };
  }
  const angle = Math.round(Math.atan2(dy, dx) / SNAP_ANGLE) * SNAP_ANGLE;
  const length = Math.hypot(dx, dy);
  return { x: startX + length * Math.cos(angle), y: startY + length * Math.sin(angle) };
}
