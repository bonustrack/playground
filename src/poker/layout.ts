import { SEAT_COUNT } from './state';

export interface Point {
  x: number;
  y: number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type LayoutMode = 'wide' | 'portrait' | 'short';

export interface ControlsBox {
  left?: number;
  right?: number;
  top?: number;
  bottom: number;
  width: number;
}

export interface SceneLayout {
  mode: LayoutMode;
  width: number;
  height: number;
  portrait: boolean;
  small: boolean;
  table: Box;
  center: Point;
  avatar: 32 | 48 | 64;
  plate: { width: number; height: number };
  boardCard: number;
  heroCard: number;
  seatCard: number;
  shownCard: number;
  chip: number;
  button: 24 | 32;
  seats: Point[];
  portraits: Point[];
  bets: Point[];
  buttons: Point[];
  holes: Point[];
  shownAt: Point[];
  board: Point;
  pot: Point;
  deck: Point;
  status: Point;
  heroCards: Point;
  heroHint: Point;
  felt: Point | null;
  header: boolean;
  pill: boolean;
  controls: ControlsBox;
}

const IMAGE_RATIO = 1.5;
const CARD_RATIO = 1.4;
const PANEL_HEIGHT = 172;
const PILL = { width: 150, height: 52 };

interface Segment {
  length: number;
  at: (distance: number) => Point;
}

function line(from: Point, to: Point): Segment {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { length, at: (distance) => ({ x: from.x + ((to.x - from.x) * distance) / (length || 1), y: from.y + ((to.y - from.y) * distance) / (length || 1) }) };
}

function arc(center: Point, radius: number, start: number, sweep: number): Segment {
  return {
    length: radius * sweep,
    at: (distance) => {
      const angle = start + distance / radius;
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
    },
  };
}

function rail(center: Point, halfWidth: number, halfHeight: number): Segment[] {
  const quarter = Math.PI / 2;
  if (halfWidth >= halfHeight) {
    const flat = halfWidth - halfHeight;
    const r = halfHeight;
    return [
      line({ x: center.x, y: center.y + r }, { x: center.x - flat, y: center.y + r }),
      arc({ x: center.x - flat, y: center.y }, r, quarter, Math.PI),
      line({ x: center.x - flat, y: center.y - r }, { x: center.x + flat, y: center.y - r }),
      arc({ x: center.x + flat, y: center.y }, r, 3 * quarter, Math.PI),
      line({ x: center.x + flat, y: center.y + r }, { x: center.x, y: center.y + r }),
    ];
  }
  const flat = halfHeight - halfWidth;
  const r = halfWidth;
  return [
    arc({ x: center.x, y: center.y + flat }, r, quarter, quarter),
    line({ x: center.x - r, y: center.y + flat }, { x: center.x - r, y: center.y - flat }),
    arc({ x: center.x, y: center.y - flat }, r, Math.PI, Math.PI),
    line({ x: center.x + r, y: center.y - flat }, { x: center.x + r, y: center.y + flat }),
    arc({ x: center.x, y: center.y + flat }, r, 0, quarter),
  ];
}

function walk(segments: readonly Segment[], distance: number): Point {
  let left = distance;
  for (const segment of segments) {
    if (left <= segment.length) return segment.at(left);
    left -= segment.length;
  }
  const last = segments.at(-1);
  return last ? last.at(last.length) : { x: 0, y: 0 };
}

function unit(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

function exit(direction: Point, halfWidth: number, halfHeight: number): number {
  const tx = Math.abs(direction.x) < 1e-6 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(direction.x);
  const ty = Math.abs(direction.y) < 1e-6 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(direction.y);
  return Math.min(tx, ty);
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const hits = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

interface BoardFit {
  size: number;
  y: number;
}

function fitBoard(table: Box, middle: Point, others: readonly Box[], region: Box | null, start: number, chip: number, statusHeight: number): BoardFit {
  const potHeight = chip * 1.5 + 6;
  const half = start * 2.7;
  const column = others.filter((box) => Math.abs(box.x + box.width / 2 - middle.x) < half);
  const above = column.filter((box) => box.y + box.height / 2 < middle.y);
  const below = column.filter((box) => box.y + box.height / 2 >= middle.y);
  const bandTop = Math.max(table.y + table.height * 0.1, ...above.map((box) => box.y + box.height + chip * 1.3 + 6));
  const bandBottom = Math.min(table.y + table.height * 0.9, ...below.map((box) => box.y - chip * 1.3 - 6), region ? region.y - 4 : Number.POSITIVE_INFINITY);
  const room = (top: number, bottom: number): number => {
    const level = others.filter((box) => box.y < bottom && box.y + box.height > top);
    const leftEdge = Math.max(table.x + table.width * 0.06, ...level.filter((box) => box.x + box.width / 2 < middle.x).map((box) => box.x + box.width + 6));
    const rightEdge = Math.min(table.x + table.width * 0.94, ...level.filter((box) => box.x + box.width / 2 >= middle.x).map((box) => box.x - 6));
    return 2 * Math.min(middle.x - leftEdge, rightEdge - middle.x);
  };
  for (let size = start; size >= 28; size -= 1) {
    const cardHeight = size * CARD_RATIO;
    const low = bandTop + potHeight + 8 + cardHeight / 2;
    const high = bandBottom - statusHeight - 8 - cardHeight / 2;
    if (low > high) continue;
    const preferred = (low + high) / 2;
    const steps = Math.ceil((high - low) / 4);
    for (let step = 0; step <= steps; step++) {
      for (const sign of [1, -1]) {
        const y = clamp(preferred + sign * step * 4, low, high);
        const fitsBoard = room(y - cardHeight / 2 - 6, y + cardHeight / 2 + 6) >= size * 5.4;
        const fitsPot = room(y - cardHeight / 2 - 8 - potHeight, y - cardHeight / 2 - 8) >= 124;
        if (fitsBoard && fitsPot) return { size, y };
      }
    }
  }
  return { size: 28, y: (bandTop + bandBottom) / 2 };
}

interface Sizes {
  avatar: 32 | 48 | 64;
  plate: { width: number; height: number };
  halfWidth: number;
  halfHeight: number;
  labelRoom: number;
}

function sizesFor(avatar: 32 | 48 | 64, mode: LayoutMode): Sizes {
  const plate =
    avatar === 64 ? { width: 128, height: 52 } : avatar === 48 ? (mode === 'portrait' ? { width: 86, height: 42 } : { width: 104, height: 46 }) : { width: 84, height: 37 };
  const overlap = avatar === 32 ? 6 : 8;
  return { avatar, plate, halfWidth: plate.width / 2, halfHeight: (avatar + plate.height - overlap) / 2, labelRoom: avatar === 32 ? 9 : 12 };
}

export function sceneLayout(width: number, height: number, compact: boolean, seated: boolean, slots = SEAT_COUNT): SceneLayout {
  const mode: LayoutMode = height > width * 1.05 ? 'portrait' : height < 460 ? 'short' : 'wide';
  const portrait = mode === 'portrait';
  const small = mode !== 'wide' || compact || Math.min(width, height) < 600;
  const count = clamp(Math.round(slots), 2, SEAT_COUNT);
  const centered = portrait || width < 900;
  const panelWidth = Math.min(width - 16, centered ? 520 : 380);
  const controls: ControlsBox =
    mode === 'short'
      ? { right: 8, top: 84, bottom: 8, width: 216 }
      : centered
        ? { left: (width - panelWidth) / 2, bottom: 8, width: panelWidth }
        : { right: 16, bottom: 12, width: panelWidth };
  const obstacles: Box[] =
    mode === 'wide' && !centered
      ? [
          { x: width - 16 - panelWidth, y: height - 12 - PANEL_HEIGHT, width: panelWidth, height: PANEL_HEIGHT },
          { x: 0, y: height - PILL.height - 8, width: PILL.width, height: PILL.height + 8 },
        ]
      : [];
  const top = mode === 'short' ? 58 : portrait ? 64 : small ? 66 : 72;
  const bottom = mode === 'short' ? 6 : portrait ? (seated ? 164 : 88) : centered ? (seated ? 200 : 96) : 14;
  const areaLeft = mode === 'short' ? 4 : 0;
  const areaRight = mode === 'short' ? width - 216 - 12 : width;
  const areaWidth = areaRight - areaLeft;
  const heroGap = mode === 'short' ? 6 : 10;
  const minBoard = mode === 'wide' ? (small ? 44 : 54) : portrait ? 32 : 30;

  const attempt = (sizes: Sizes) => {
    const { halfWidth, halfHeight, labelRoom, plate } = sizes;
    const place = (tableHeight: number, lift: number) => {
      const tableWidth = portrait ? tableHeight / IMAGE_RATIO : tableHeight * IMAGE_RATIO;
      const ringHalfWidth = Math.min(areaWidth / 2 - halfWidth - 4, (tableWidth / 2) * (portrait ? 0.98 : 0.985) + halfWidth * (portrait ? 0.7 : 0.3));
      const ringHalfHeight = (tableHeight / 2) * (portrait ? 0.955 : 0.93);
      const centerY = (top + labelRoom + halfHeight + height - bottom - halfHeight) / 2 - lift;
      const table = { x: areaLeft + (areaWidth - tableWidth) / 2, y: centerY - tableHeight / 2, width: tableWidth, height: tableHeight };
      const middle = { x: table.x + tableWidth / 2, y: centerY };
      const boardCard = Math.round(clamp((portrait ? tableWidth * 0.8 : tableWidth * 0.6) / 5.45, 30, mode === 'wide' && !small ? 76 : 60));
      const heroCard = Math.round(
        mode === 'short'
          ? clamp(tableHeight * 0.27, 42, 58)
          : portrait
            ? clamp(width * 0.17, 54, 70)
            : clamp(boardCard * 1.25, 64, small ? 80 : count >= 8 ? 86 : 94),
      );
      const heroCardsWidth = heroCard * 1.78;
      const group = plate.width + heroGap + heroCardsWidth;
      const segments = rail(middle, ringHalfWidth, ringHalfHeight);
      const perimeter = segments.reduce((sum, segment) => sum + segment.length, 0);
      const fit = (point: Point): Point => ({
        x: clamp(point.x, areaLeft + halfWidth + 4, areaRight - halfWidth - 4),
        y: clamp(point.y, top + labelRoom + halfHeight, height - bottom - halfHeight),
      });
      const boxOf = (seat: Point): Box => ({ x: seat.x - halfWidth - 4, y: seat.y - halfHeight - labelRoom, width: plate.width + 8, height: halfHeight * 2 + labelRoom });
      const start = fit(walk(segments, 0));
      let hero = start;
      let region: Box | null = null;
      if (seated) {
        const reach = heroCard * CARD_RATIO + (mode === 'short' ? 18 : 26);
        const regionAt = (x: number, y: number): Box => ({
          x: x - halfWidth,
          y: Math.min(y - halfHeight - labelRoom - 34, y + halfHeight - reach),
          width: group,
          height: Math.max(halfHeight * 2 + labelRoom + 34, reach),
        });
        let heroX = start.x - group / 2 + halfWidth;
        for (const obstacle of obstacles) {
          if (hits(regionAt(heroX, start.y), obstacle)) heroX = Math.min(heroX, obstacle.x - 10 - group + halfWidth);
        }
        hero = { x: Math.max(areaLeft + halfWidth + 4, heroX), y: start.y };
        region = regionAt(hero.x, hero.y);
      }
      const even = perimeter / count;
      const gap = (direction: 1 | -1): number => {
        if (!region) return even;
        let distance = Math.min(even, perimeter / 4) * 0.5;
        while (distance < perimeter / 2 && hits(boxOf(fit(walk(segments, direction === 1 ? distance : perimeter - distance))), region)) distance += 4;
        return Math.max(distance, Math.min(even, perimeter / 2));
      };
      const left = count > 2 ? gap(1) : perimeter / 2;
      const right = count > 2 ? gap(-1) : perimeter / 2;
      const spread = count > 2 ? (perimeter - left - right) / (count - 2) : 0;
      const seats = Array.from({ length: count }, (_, index) =>
        index === 0 ? hero : fit(walk(segments, count === 2 ? perimeter / 2 : left + (index - 1) * spread)),
      );
      const boxes = seats.map(boxOf);
      const blocked = boxes.some((box, index) => (index > 0 || !seated) && obstacles.some((obstacle) => hits(box, obstacle)));
      const exact = seats.map((seat) => ({ x: seat.x - halfWidth, y: seat.y - halfHeight - labelRoom, width: plate.width, height: halfHeight * 2 + labelRoom }));
      const chip = Math.round(clamp(boardCard * 0.42, sizes.avatar === 32 ? 16 : 18, 28));
      const boardFit = fitBoard(table, middle, exact.filter((_, index) => index > 0 || !seated), region, boardCard, chip, small ? 22 : 26);
      const crowded =
        boardFit.size < minBoard ||
        boxes.some((box, index) => boxes.some((other, otherIndex) => otherIndex > index && (index > 0 || !seated) && hits(box, other))) ||
        (region !== null && boxes.some((box, index) => index > 0 && region !== null && hits(box, region)));
      return { table, middle, seats, boardFit, chip, heroCard, heroCardsWidth, region, exact, blocked, crowded };
    };
    const room = height - top - bottom - 2 * halfHeight - labelRoom;
    const sideRoom = areaWidth - 2 * (halfWidth + 6);
    let tableHeight = portrait ? Math.min(room / 0.955, (areaWidth - 24) * IMAGE_RATIO) : Math.min(room / 0.93, sideRoom / 0.985 / IMAGE_RATIO);
    let placed = place(tableHeight, 0);
    for (let guard = 0; guard < 40 && placed.blocked; guard++) {
      const span = Math.max(0, (height - top - bottom - tableHeight * 0.93) / 2);
      let lifted = placed;
      for (let lift = 6; lift <= span && lifted.blocked; lift += 6) lifted = place(tableHeight, lift);
      if (!lifted.blocked) {
        placed = lifted;
        break;
      }
      if (tableHeight < 140) break;
      tableHeight *= 0.97;
      placed = place(tableHeight, 0);
    }
    return placed;
  };

  const choices: (32 | 48 | 64)[] = mode === 'short' ? [32] : portrait ? [48, 32] : small ? [48, 32] : [64, 48];
  let sizes = sizesFor(choices[0] ?? 48, mode);
  let placed = attempt(sizes);
  for (const avatar of choices.slice(1)) {
    if (!placed.crowded) break;
    sizes = sizesFor(avatar, mode);
    placed = attempt(sizes);
  }
  const { avatar, plate, halfWidth, halfHeight, labelRoom } = sizes;
  const { table, middle, seats, boardFit, chip, heroCard, heroCardsWidth, region, exact: seatBoxes } = placed;
  const center = middle;
  const tiny = avatar === 32;
  const seatCard = Math.round(avatar * (tiny ? 0.62 : 0.56));
  const shownCard = Math.round(avatar * (tiny ? 0.94 : avatar === 48 ? 0.75 : 0.68));
  const button: 24 | 32 = small || tiny ? 24 : 32;
  const portraits = seats.map((seat) => ({ x: seat.x, y: seat.y - halfHeight + avatar / 2 }));
  const hero = seats[0] ?? center;
  const heroCardHeight = heroCard * CARD_RATIO;
  const heroCards = {
    x: hero.x + halfWidth + heroGap + heroCardsWidth / 2,
    y: Math.min(hero.y + halfHeight - heroCardHeight / 2 - (mode === 'short' ? 2 : 0), hero.y),
  };
  const heroHint = { x: heroCards.x, y: heroCards.y - heroCardHeight / 2 - (mode === 'short' ? 10 : 15) };
  const boardSize = boardFit.size;
  const potHeight = chip * 1.5 + 6;
  const cardHeight = boardSize * CARD_RATIO;
  const boardWidth = boardSize * 5 + Math.round(boardSize * 0.1) * 4;
  const board = { x: center.x, y: boardFit.y };
  const boardBox: Box = { x: board.x - boardWidth / 2 - 4, y: board.y - cardHeight / 2 - 4, width: boardWidth + 8, height: cardHeight + 8 };
  const pot = { x: board.x, y: board.y - cardHeight / 2 - 8 - potHeight / 2 };
  const potBox = (point: Point): Box => ({ x: point.x - 56, y: point.y - potHeight / 2, width: 112, height: potHeight });
  const busy = [boardBox, potBox(pot), ...seatBoxes, ...(region ? [region] : [])];

  const sideOf = (point: Point): number => (point.x <= center.x + 1 ? 1 : -1);
  const holes = portraits.map((point, index) => {
    if (index === 0 && !seated) return { x: point.x + avatar * 0.5 + seatCard * 0.45, y: point.y + avatar * 0.1 };
    return { x: point.x + sideOf(point) * (avatar * 0.5 + seatCard * 0.4), y: point.y + avatar * 0.08 };
  });
  const shownAt = portraits.map((point, index) => {
    if (index === 0 && !seated) return { x: point.x + avatar * 0.5 + shownCard * 0.78, y: point.y + avatar * 0.08 };
    return { x: point.x + sideOf(point) * (avatar * 0.5 + shownCard * 0.72), y: point.y + avatar * 0.08 };
  });
  const betBox = (point: Point): Box => ({ x: point.x - chip * 1.6, y: point.y - chip * 0.6, width: chip * 3.2, height: chip * 1.2 });
  const bets = seats.map((seat, index) => {
    if (index === 0 && seated) return { x: seat.x, y: seat.y - halfHeight - labelRoom - chip * 1.05 - 8 };
    const direction = unit(seat, center);
    const near = exit(direction, halfWidth, halfHeight) + chip * 0.7;
    const far = near + (portrait || tiny ? chip * 0.5 : chip * 0.9 + 10);
    for (let distance = far; distance >= near; distance -= 4) {
      const point = { x: seat.x + direction.x * distance, y: seat.y + direction.y * distance };
      if (!hits(betBox(point), boardBox) && !hits(betBox(point), potBox(pot))) return point;
    }
    const direction2 = { x: direction.x, y: 0 };
    const sideways = { x: seat.x + Math.sign(direction2.x || 1) * (halfWidth + chip * 1.7), y: seat.y + halfHeight - chip * 0.7 };
    return sideways;
  });
  const buttonBox = (point: Point): Box => ({ x: point.x - button / 2 - 2, y: point.y - button / 2 - 2, width: button + 4, height: button + 4 });
  const buttons = seats.map((seat, index) => {
    if (index === 0 && seated) return { x: seat.x - halfWidth - button * 0.6 - 4, y: seat.y + halfHeight * 0.35 };
    const toward = sideOf(seat);
    const direction = unit(seat, center);
    const reach = exit(direction, halfWidth, halfHeight) + button * 0.7;
    const side = halfWidth + button * 0.6 + 4;
    const candidates: Point[] = [
      { x: seat.x + direction.x * reach - direction.y * toward * (chip * 1.8 + 10), y: seat.y + direction.y * reach + direction.x * toward * (chip * 1.8 + 10) },
      { x: seat.x + toward * side, y: seat.y + halfHeight - button * 0.5 },
      { x: seat.x - toward * side, y: seat.y + halfHeight - button * 0.5 },
      { x: seat.x + direction.x * reach + direction.y * toward * (chip * 1.8 + 10), y: seat.y + direction.y * reach - direction.x * toward * (chip * 1.8 + 10) },
      { x: seat.x + toward * side, y: seat.y - halfHeight + button * 0.5 },
      { x: seat.x - toward * side, y: seat.y - halfHeight + button * 0.5 },
      { x: seat.x - halfWidth + button * 0.5, y: seat.y + halfHeight + button * 0.6 + 2 },
    ];
    const overlap = (box: Box, other: Box): number =>
      Math.max(0, Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)) *
      Math.max(0, Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y));
    const cost = (point: Point): number => {
      const box = buttonBox(point);
      if (box.x < 2 || box.x + box.width > width - 2 || box.y < top || box.y + box.height > height - 2) return Number.POSITIVE_INFINITY;
      return (
        busy.reduce((sum, other, otherIndex) => sum + (otherIndex === index + 2 ? 0 : overlap(box, other)), 0) +
        bets.reduce((sum, bet) => sum + overlap(box, betBox(bet)), 0)
      );
    };
    return candidates.reduce((best, point) => (cost(point) < cost(best) ? point : best), candidates[0] ?? seat);
  });
  const header = mode === 'wide' && width >= 700;
  const feltBox = (point: Point): Box => ({ x: point.x - Math.min(150, table.width * 0.35), y: point.y, width: Math.min(300, table.width * 0.7), height: small ? 30 : 36 });
  const feltSpots = [{ x: board.x, y: board.y + cardHeight / 2 + (small ? 10 : 14) }, { x: board.x, y: pot.y - potHeight / 2 - (small ? 34 : 40) }];
  const felt =
    header || mode === 'short'
      ? null
      : (feltSpots.find((point) => {
          const box = feltBox(point);
          return !bets.some((bet) => hits(box, betBox(bet))) && !seatBoxes.some((seat) => hits(box, seat)) && !(region && hits(box, region));
        }) ?? null);
  return {
    mode,
    width,
    height,
    portrait,
    small,
    table,
    center,
    avatar,
    plate,
    boardCard: boardSize,
    heroCard,
    seatCard,
    shownCard,
    chip,
    button,
    seats,
    portraits,
    bets,
    buttons,
    holes,
    shownAt,
    board,
    pot,
    deck: { x: board.x, y: board.y - cardHeight * 0.2 },
    status: { x: board.x, y: board.y + cardHeight / 2 + (small ? 8 : 12) },
    heroCards,
    heroHint,
    felt,
    header,
    pill: mode === 'wide' && (!centered || (width - panelWidth) / 2 >= PILL.width + 24),
    controls,
  };
}

export function seatSlots(occupied: readonly boolean[], mySeat: number | null): number[] {
  if (mySeat === null) return occupied.map((_, seat) => seat);
  const order = occupied
    .map((taken, seat) => ({ taken: taken || seat === mySeat, seat, turn: (seat - mySeat + SEAT_COUNT) % SEAT_COUNT }))
    .filter((entry) => entry.taken)
    .sort((a, b) => a.turn - b.turn);
  const slots = occupied.map(() => -1);
  order.forEach((entry, index) => {
    slots[entry.seat] = index;
  });
  return slots;
}
