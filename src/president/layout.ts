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

export interface Layout {
  width: number;
  height: number;
  short: boolean;
  narrow: boolean;
  portrait: boolean;
  table: Box;
  center: Point;
  pileCard: number;
  handCard: number;
  handTop: number;
  handWidth: number;
  controlsY: number;
  controlsSide: boolean;
  avatar: 32 | 48 | 64;
  seats: Point[];
  inward: Point[];
  me: Point;
  smallCard: number;
}

const TABLE_RATIO = 1.5;
const TOP = 60;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export function slotAngles(players: number, seated: boolean): number[] {
  if (!seated) return Array.from({ length: players }, (_, index) => 90 + (index * 360) / players);
  const others = players - 1;
  const span = Math.min(240, 60 * others);
  return Array.from({ length: players }, (_, index) => (index === 0 ? 90 : 270 - span / 2 + ((index - 1) * span) / Math.max(1, others - 1)));
}

export function computeLayout(width: number, height: number, players: number, mySeat: number, playing: boolean): Layout {
  const short = height < 470;
  const narrow = width < 600;
  const handCard = Math.round(short ? clamp(height * 0.13, 44, 60) : narrow ? clamp(width / 6.3, 54, 66) : clamp(Math.min(width / 12.5, height * 0.125), 64, 104));
  const handHeight = playing ? handCard * CARD_RATIO + Math.round(handCard * 0.22) + 10 : 0;
  const controlsSide = short && playing;
  const controlsSpace = playing && !controlsSide ? 54 : 0;
  const handTop = height - handHeight;
  const controlsY = controlsSide ? handTop + handHeight / 2 : handTop - controlsSpace / 2 - 2;
  const avatar: 32 | 48 | 64 = short || narrow ? 32 : width > 1100 && height > 760 ? 64 : 48;
  const marginX = avatar + (narrow ? 22 : short ? 30 : 52);
  const marginY = short ? 14 : avatar * 0.75 + 22;
  const areaTop = short ? 48 : TOP;
  const areaBottom = handTop - controlsSpace - (playing ? 6 : mySeat < 0 ? (short ? 44 : 60) : 16);
  const areaHeight = Math.max(120, areaBottom - areaTop);
  const areaWidth = width;
  const portrait = !short && areaHeight > areaWidth * 1.05;
  const fitW = Math.max(80, areaWidth - 2 * marginX);
  const fitH = Math.max(80, areaHeight - 2 * marginY + (playing ? avatar * 0.4 : 0));
  let tableWidth: number;
  let tableHeight: number;
  if (portrait) {
    tableWidth = Math.min(fitW, fitH / TABLE_RATIO);
    tableHeight = tableWidth * TABLE_RATIO;
  } else if (short) {
    tableHeight = Math.min(fitH, fitW / TABLE_RATIO);
    tableWidth = Math.min(fitW, tableHeight * 2.3);
  } else {
    tableWidth = Math.min(fitW, fitH * TABLE_RATIO, 1000);
    tableHeight = tableWidth / TABLE_RATIO;
  }
  const center = { x: width / 2, y: areaTop + areaHeight / 2 + (playing ? avatar * 0.2 : 0) };
  const table = { x: center.x - tableWidth / 2, y: center.y - tableHeight / 2, width: tableWidth, height: tableHeight };
  const rx = tableWidth / 2 + (narrow ? 2 : avatar * 0.1);
  const ry = tableHeight / 2 + avatar * 0.05;
  const seated = mySeat >= 0;
  const angles = slotAngles(players, seated);
  const seats: Point[] = [];
  const inward: Point[] = [];
  for (let seat = 0; seat < players; seat++) {
    const slot = seated ? (seat - mySeat + players) % players : seat;
    const angle = ((angles[slot] ?? 90) * Math.PI) / 180;
    const point = { x: center.x + rx * Math.cos(angle), y: center.y + ry * Math.sin(angle) };
    seats.push({ x: clamp(point.x, avatar / 2 + 8, width - avatar / 2 - 8), y: clamp(point.y, areaTop - 6 + avatar / 2, height - avatar / 2 - 8) });
    const dx = center.x - point.x;
    const dy = center.y - point.y;
    const length = Math.hypot(dx, dy) || 1;
    inward.push({ x: dx / length, y: dy / length });
  }
  const me = { x: center.x, y: table.y + tableHeight - (portrait ? tableWidth : tableHeight) * 0.02 };
  return {
    width,
    height,
    short,
    narrow,
    portrait,
    table,
    center,
    pileCard: Math.round(clamp(Math.min(tableWidth, tableHeight) * (portrait ? 0.24 : 0.2), 40, 92)),
    handCard,
    handTop,
    handWidth: Math.min(width - (controlsSide ? 210 : 24), narrow ? width - 16 : 980),
    controlsY,
    controlsSide,
    avatar,
    seats,
    inward,
    me,
    smallCard: avatar >= 48 ? 24 : 18,
  };
}

export interface FanSlot {
  x: number;
  y: number;
  rotate: number;
}

export function fanSlots(count: number, cardWidth: number, available: number, groupStarts: readonly boolean[]): FanSlot[] {
  if (count === 0) return [];
  const gaps = groupStarts.filter(Boolean).length - 1;
  const gapExtra = cardWidth * 0.08;
  const naturalStep = cardWidth * 0.6;
  const step = count > 1 ? Math.min(naturalStep, Math.max(cardWidth * 0.18, (available - cardWidth - gaps * gapExtra) / (count - 1))) : 0;
  const extra = step >= cardWidth * 0.3 ? gapExtra : 0;
  const total = cardWidth + step * (count - 1) + extra * gaps;
  const spread = Math.min(16, count * 1.1);
  const slots: FanSlot[] = [];
  let x = -total / 2 + cardWidth / 2;
  for (let index = 0; index < count; index++) {
    if (index > 0) x += step + (groupStarts[index] ? extra : 0);
    const t = count > 1 ? index / (count - 1) - 0.5 : 0;
    slots.push({ x, y: Math.abs(t) * Math.abs(t) * cardWidth * 0.32, rotate: t * spread });
  }
  return slots;
}
