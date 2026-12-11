import { CARD_RATIO } from '../poker/cardArt';

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Side = 'bottom' | 'right' | 'top' | 'left';

export interface Layout {
  width: number;
  height: number;
  short: boolean;
  narrow: boolean;
  portrait: boolean;
  table: Box;
  center: Point;
  trickCard: number;
  handCard: number;
  handTop: number;
  handWidth: number;
  handCenter: number;
  controlsY: number;
  controlsSide: boolean;
  avatar: 32 | 48 | 64;
  sides: Side[];
  seats: Point[];
  smallCard: number;
  me: Point;
}

export const TOP_BAND = 64;
const SIDES: Side[] = ['bottom', 'right', 'top', 'left'];
const TABLE_RATIO = 1.5;
export const SIDE_ROOM = 236;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export function sideOf(seat: number, viewer: number): Side {
  return SIDES[(seat - Math.max(0, viewer) + 4) % 4] ?? 'bottom';
}

export function computeLayout(width: number, height: number, viewer: number, playing: boolean): Layout {
  const short = height < 470;
  const narrow = width < 600;
  const handCard = Math.round(short ? clamp(height * 0.15, 46, 62) : narrow ? clamp(width / 5.5, 56, 76) : clamp(Math.min(width / 11, height * 0.14), 70, 112));
  const handHeight = playing ? handCard * CARD_RATIO + Math.round(handCard * 0.22) + 10 : 0;
  const controlsSide = short && playing;
  const controlsSpace = playing && !controlsSide ? 56 : 0;
  const handTop = height - handHeight;
  const controlsY = controlsSide ? handTop + handHeight / 2 : handTop - controlsSpace / 2 - 2;
  const avatar: 32 | 48 | 64 = short || narrow ? 32 : width > 1100 && height > 760 ? 64 : 48;
  const areaTop = short ? 44 : narrow ? TOP_BAND + 40 : TOP_BAND;
  const areaBottom = playing ? handTop - controlsSpace - (short ? 2 : 6) : height - (short ? 56 : 76);
  const sideRoom = controlsSide ? SIDE_ROOM : 0;
  const areaWidth = width - sideRoom;
  const areaHeight = Math.max(140, areaBottom - areaTop);
  const portrait = !short && areaHeight > areaWidth * (narrow ? 0.9 : 1.05);
  const marginX = avatar + (narrow ? 26 : short ? 30 : 56);
  const marginY = avatar * 0.5 + (short ? 12 : 22);
  const fitW = Math.max(120, areaWidth - 2 * marginX);
  const fitH = Math.max(100, areaHeight - 2 * marginY);
  let tableWidth: number;
  let tableHeight: number;
  if (portrait) {
    tableWidth = Math.min(fitW, fitH / TABLE_RATIO);
    tableHeight = Math.min(fitH, tableWidth * TABLE_RATIO);
  } else if (short) {
    tableHeight = fitH;
    tableWidth = Math.min(fitW, fitH * 2.3);
  } else {
    tableWidth = Math.min(fitW, fitH * TABLE_RATIO, 980);
    tableHeight = Math.min(fitH, tableWidth / TABLE_RATIO);
  }
  const center = { x: (width - sideRoom) / 2 + (controlsSide ? 8 : 0), y: areaTop + areaHeight / 2 };
  const table = { x: center.x - tableWidth / 2, y: center.y - tableHeight / 2, width: tableWidth, height: tableHeight };
  const reachX = tableWidth / 2 + avatar * (narrow ? 0.2 : 0.5);
  const reachY = tableHeight / 2 + avatar * 0.35;
  const points: Record<Side, Point> = {
    bottom: { x: center.x, y: center.y + reachY },
    top: { x: center.x, y: center.y - reachY },
    left: { x: center.x - reachX, y: center.y },
    right: { x: center.x + reachX, y: center.y },
  };
  const sides = [0, 1, 2, 3].map((seat) => sideOf(seat, viewer));
  const seats = sides.map((side) => {
    const point = points[side];
    return { x: clamp(point.x, avatar / 2 + 10, width - sideRoom - avatar / 2 - 10), y: clamp(point.y, areaTop - 8 + avatar / 2, height - avatar / 2 - 30) };
  });
  const trickCard = Math.round(clamp(Math.min(tableWidth / 4.4, tableHeight / 3.9), 38, short ? 54 : 84));
  return {
    width,
    height,
    short,
    narrow,
    portrait,
    table,
    center,
    trickCard,
    handCard,
    handTop,
    handWidth: Math.min(width - sideRoom - 16, narrow ? width - 12 : 900),
    handCenter: (width - sideRoom) / 2 + (controlsSide ? 8 : 0),
    controlsY,
    controlsSide,
    avatar,
    sides,
    seats,
    smallCard: avatar >= 48 ? 24 : 18,
    me: short ? { x: 74, y: handTop + handHeight / 2 } : { x: (width - sideRoom) / 2, y: Math.min(center.y + reachY, handTop - controlsSpace - 44) },
  };
}

export function trickSpot(side: Side, center: Point, card: number): { x: number; y: number; rotate: number } {
  const dx = card * 0.8;
  const dy = card * CARD_RATIO * 0.44;
  if (side === 'bottom') return { x: center.x, y: center.y + dy, rotate: -3 };
  if (side === 'top') return { x: center.x, y: center.y - dy, rotate: 4 };
  if (side === 'left') return { x: center.x - dx, y: center.y, rotate: -8 };
  return { x: center.x + dx, y: center.y, rotate: 9 };
}
