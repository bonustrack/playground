export interface Point {
  x: number;
  y: number;
}

export interface TableLayout {
  width: number;
  height: number;
  portrait: boolean;
  narrow: boolean;
  flat: boolean;
  table: { x: number; y: number; w: number; h: number };
  center: Point;
  card: number;
  seatCard: number;
  myCard: number;
  avatar: 32 | 48;
  seats: Point[];
  stacks: Point[];
  angles: number[];
}

export const TOP_BAND = 64;
const IMAGE_RATIO = 1.5;
const RATIO = 1.4;
const PILE_REACH = 0.62;
const BADGE_HALF = 30;
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export function isFlat(width: number, height: number): boolean {
  return height < 440 && width >= height * 1.6;
}

export function tableLayout(width: number, height: number, count: number): TableLayout {
  const portrait = height > width * 1.1;
  const flat = isFlat(width, height);
  const narrow = width < 560 || height < 480;
  const avatar: 32 | 48 = narrow ? 32 : 48;
  const band = flat ? 0 : TOP_BAND;
  const sideMargin = avatar / 2 + 10;
  const topMargin = flat ? 8 : avatar / 2 + 6;
  const bottomMargin = flat ? 8 : avatar / 2 + 30;
  const availW = Math.max(120, width - sideMargin * 2);
  const availH = Math.max(120, height - band - topMargin - bottomMargin);
  let w: number;
  let h: number;
  if (portrait) {
    w = Math.min(availW, availH / IMAGE_RATIO);
    h = w * IMAGE_RATIO;
  } else {
    h = Math.min(availH, availW / IMAGE_RATIO);
    w = h * IMAGE_RATIO;
  }
  const center = { x: width / 2, y: band + topMargin + availH / 2 };
  const table = { x: center.x - w / 2, y: center.y - h / 2, w, h };
  const rx = (w / 2) * 0.92;
  const ry = (h / 2) * 0.9;
  const myReach = flat ? 0.74 : 0.62;
  const myGap = ry * myReach - 8;
  const fit = myGap / (PILE_REACH * RATIO + 0.78 * RATIO * 0.5);
  const card = Math.round(clamp(Math.min(Math.min(w, h) * (portrait ? 0.2 : flat ? 0.2 : 0.17), fit), 36, 112));
  const seatCard = Math.round(clamp(card * (count > 5 ? 0.46 : 0.55), 24, 60));
  const myCard = Math.round(clamp(card * 0.78, 32, 88));
  const seatRx = flat ? Math.min(width / 2 - avatar / 2 - 56, w / 2 + 96) : rx;
  const seatRy = flat ? h / 2 - 6 : ry;
  const seats: Point[] = [];
  const stacks: Point[] = [];
  const angles: number[] = [];
  for (let slot = 0; slot < count; slot++) {
    const angle = Math.PI / 2 + (slot * 2 * Math.PI) / count;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    angles.push(angle);
    const reach = slot === 0 ? myReach : count > 5 ? 0.68 : 0.64;
    const stack = { x: center.x + rx * reach * cos, y: center.y + ry * reach * sin };
    const plate = Math.max(avatar, 48);
    if (flat && slot === 0) {
      stacks.push(stack);
      seats.push({ x: stack.x - myCard / 2 - 18 - plate, y: Math.min(height - BADGE_HALF - 14, stack.y + 20) });
      continue;
    }
    if (flat && sin < -0.99) {
      const unit = seatCard + 18 + plate * 2;
      const left = center.x - unit / 2 + (count > 5 ? 0 : plate / 2);
      stacks.push({ x: left + seatCard / 2, y: stack.y });
      seats.push({ x: left + seatCard + 18 + plate, y: stack.y });
      continue;
    }
    stacks.push(stack);
    seats.push({
      x: clamp(center.x + seatRx * cos, avatar / 2 + 6, width - avatar / 2 - 6),
      y: clamp(center.y + seatRy * sin, band + (flat ? BADGE_HALF + 6 : avatar / 2 + 4), height - avatar / 2 - 26),
    });
  }
  return { width, height, portrait, narrow, flat, table, center, card, seatCard, myCard, avatar, seats, stacks, angles };
}
