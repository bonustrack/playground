import { fontName } from '@stage-labs/kit/tokens';
import type { CARD_SUITS } from '../cardCrypto';

type Suit = (typeof CARD_SUITS)[number];

export const CARD_W = 72;
export const CARD_H = 100;
export const CARD_RADIUS = 3.6;
const INK = '#17171a';
export const RED = '#c8102e';
const BLUE = '#1f4a9a';
const GOLD = '#f2c12e';
const SKIN = '#f9dfc4';
export const PAPER_EDGE = '#d3cdc0';
const BACK_RED = '#a3162a';
const WHITE = '#fffdf8';

const SUIT_PATHS: Record<Exclude<Suit, 'clubs'>, string> = {
  spades:
    'M50 3C57 17 97 38 97 63C97 78 86 87 74 87C65 87 58 82 54 75C55 85 60 93 68 97H32C40 93 45 85 46 75C42 82 35 87 26 87C14 87 3 78 3 63C3 38 43 17 50 3Z',
  hearts: 'M50 95C43 84 3 58 3 30C3 15 14 5 28 5C39 5 46 12 50 21C54 12 61 5 72 5C86 5 97 15 97 30C97 58 57 84 50 95Z',
  diamonds: 'M50 2C61 21 73 37 90 50C73 63 61 79 50 98C39 79 27 63 10 50C27 37 39 21 50 2Z',
};
const CLUB_STEM = 'M45 40H55L56 66C57 82 62 91 70 97H30C38 91 43 82 44 66Z';

function suitInk(suit: Suit): string {
  return suit === 'hearts' || suit === 'diamonds' ? RED : INK;
}

interface SuitMarkProps {
  suit: Suit;
  x: number;
  y: number;
  size: number;
  flip?: boolean;
  fill?: string;
}

export function SuitMark({ suit, x, y, size, flip = false, fill = suitInk(suit) }: SuitMarkProps): React.ReactElement {
  const place = `${flip ? `rotate(180 ${x} ${y}) ` : ''}translate(${x - size / 2} ${y - size / 2}) scale(${size / 100})`;
  return (
    <g transform={place} fill={fill}>
      {suit === 'clubs' ? (
        <>
          <circle cx={50} cy={27} r={21} />
          <circle cx={26} cy={58} r={21} />
          <circle cx={74} cy={58} r={21} />
          <circle cx={50} cy={50} r={13} />
          <path d={CLUB_STEM} />
        </>
      ) : (
        <path d={SUIT_PATHS[suit]} />
      )}
    </g>
  );
}

const LEFT = 22.5;
const MIDDLE = 36;
const RIGHT = 49.5;
const SIDES = (rows: number[]): [number, number][] =>
  rows.flatMap((row): [number, number][] => [
    [LEFT, row],
    [RIGHT, row],
  ]);
const PIP_LAYOUTS: Record<number, [number, number][]> = {
  2: [
    [MIDDLE, 20],
    [MIDDLE, 80],
  ],
  3: [
    [MIDDLE, 20],
    [MIDDLE, 50],
    [MIDDLE, 80],
  ],
  4: SIDES([20, 80]),
  5: [...SIDES([20, 80]), [MIDDLE, 50]],
  6: SIDES([20, 50, 80]),
  7: [...SIDES([20, 50, 80]), [MIDDLE, 35]],
  8: [...SIDES([20, 50, 80]), [MIDDLE, 35], [MIDDLE, 65]],
  9: [...SIDES([20, 40, 60, 80]), [MIDDLE, 50]],
  10: [...SIDES([20, 40, 60, 80]), [MIDDLE, 30], [MIDDLE, 70]],
};

export function Pips({ suit, count }: { suit: Suit; count: number }): React.ReactElement {
  const size = count >= 9 ? 11.2 : 12;
  return (
    <>
      {(PIP_LAYOUTS[count] ?? []).map(([x, y]) => (
        <SuitMark key={`${x}-${y}`} suit={suit} x={x} y={y} size={size} flip={y > 50} />
      ))}
    </>
  );
}

export function CornerIndex({ suit, rank }: { suit: Suit; rank: string }): React.ReactElement {
  const ink = suitInk(suit);
  const corner = (
    <>
      <text
        x={6.8}
        y={13}
        fill={ink}
        fontFamily={fontName.head}
        fontSize={11.4}
        textAnchor="middle"
        {...(rank === '10' ? { textLength: 10, lengthAdjust: 'spacingAndGlyphs' } : {})}
      >
        {rank}
      </text>
      <SuitMark suit={suit} x={6.8} y={19.4} size={6.6} />
    </>
  );
  return (
    <>
      {corner}
      <g transform={`rotate(180 ${CARD_W / 2} ${CARD_H / 2})`}>{corner}</g>
    </>
  );
}

const WREATH_ANGLES = Array.from({ length: 9 }, (_, index) => 104 + index * 16);

function Wreath({ cx, cy, radius }: { cx: number; cy: number; radius: number }): React.ReactElement {
  const at = (degrees: number, distance: number): [number, number] => [
    cx + Math.cos((degrees * Math.PI) / 180) * distance,
    cy + Math.sin((degrees * Math.PI) / 180) * distance,
  ];
  const [startX, startY] = at(96, radius);
  const [endX, endY] = at(240, radius);
  return (
    <g>
      <path d={`M${startX} ${startY}A${radius} ${radius} 0 0 1 ${endX} ${endY}`} fill="none" stroke={INK} strokeWidth={0.4} />
      {WREATH_ANGLES.flatMap((degrees) =>
        [-1, 1].map((side) => {
          const [lx, ly] = at(degrees, radius + side * 1.5);
          return (
            <ellipse
              key={`${degrees}${side}`}
              cx={lx}
              cy={ly}
              rx={0.75}
              ry={2}
              fill={INK}
              transform={`rotate(${degrees + 90 + side * 38} ${lx} ${ly})`}
            />
          );
        }),
      )}
      <circle cx={endX} cy={endY} r={0.7} fill={INK} />
    </g>
  );
}

export function AceOfSpades(): React.ReactElement {
  const cx = 36;
  const cy = 49;
  return (
    <g>
      <Wreath cx={cx} cy={cy} radius={22} />
      <g transform={`translate(${cx * 2} 0) scale(-1 1)`}>
        <Wreath cx={cx} cy={cy} radius={22} />
      </g>
      <path
        d={`M${cx - 4.2} ${cy + 22.6}Q${cx - 2} ${cy + 19.6} ${cx} ${cy + 22.2}Q${cx + 2} ${cy + 19.6} ${cx + 4.2} ${cy + 22.6}Q${cx + 2} ${cy + 24.8} ${cx} ${cy + 22.2}Q${cx - 2} ${cy + 24.8} ${cx - 4.2} ${cy + 22.6}Z`}
        fill={INK}
      />
      <path
        d={`M${cx - 0.8} ${cy + 22.6}L${cx - 2.6} ${cy + 27}M${cx + 0.8} ${cy + 22.6}L${cx + 2.6} ${cy + 27}`}
        stroke={INK}
        strokeWidth={0.6}
        strokeLinecap="round"
      />
      <path d={`M${cx} ${cy - 25.6}L${cx + 1.1} ${cy - 23.6}L${cx} ${cy - 21.6}L${cx - 1.1} ${cy - 23.6}Z`} fill={INK} />
      <SuitMark suit="spades" x={cx} y={cy} size={32} />
      <g transform={`translate(${cx - 11} ${cy - 10}) scale(0.22)`} fill="none" stroke={WHITE} strokeWidth={2.4}>
        <path d={SUIT_PATHS.spades} />
      </g>
      <g fill="none" stroke={WHITE} strokeWidth={0.5}>
        <circle cx={cx} cy={cy + 1.5} r={3.2} />
        {[0, 60, 120, 180, 240, 300].map((turn) => (
          <ellipse key={turn} cx={cx} cy={cy - 1.2} rx={1} ry={2.3} transform={`rotate(${turn} ${cx} ${cy + 1.5})`} />
        ))}
      </g>
      <circle cx={cx} cy={cy + 1.5} r={0.9} fill={WHITE} />
    </g>
  );
}

type CourtRank = 'J' | 'Q' | 'K';

interface CourtLook {
  head: number;
  robe: string;
  panel: string;
  pipX: number;
}

function courtLook(rank: CourtRank, suit: Suit): CourtLook {
  const red = suit === 'hearts' || suit === 'diamonds';
  const robe = red ? RED : BLUE;
  const panel = red ? BLUE : RED;
  if (rank === 'K') return { head: 20, robe, panel, pipX: 5 };
  return { head: 24, robe, panel, pipX: 41 };
}

function Face({ x }: { x: number }): React.ReactElement {
  return (
    <g>
      <rect x={x - 2.2} y={20} width={4.4} height={4.6} fill={SKIN} stroke={INK} strokeWidth={0.3} />
      <path
        d={`M${x - 5.8} 14Q${x - 5.8} 7 ${x} 7Q${x + 5.8} 7 ${x + 5.8} 14Q${x + 5.8} 22 ${x} 22.4Q${x - 5.8} 22 ${x - 5.8} 14Z`}
        fill={SKIN}
        stroke={INK}
        strokeWidth={0.35}
      />
      <g fill="none" stroke={INK} strokeWidth={0.32} strokeLinecap="round">
        <path d={`M${x - 3.9} 11.6q1.5 -0.9 2.9 -0.2`} />
        <path d={`M${x + 3.9} 11.6q-1.5 -0.9 -2.9 -0.2`} />
        <path d={`M${x - 3.5} 13.5q1.1 -0.8 2.2 0`} />
        <path d={`M${x + 3.5} 13.5q-1.1 -0.8 -2.2 0`} />
        <path d={`M${x - 0.1} 14.6Q${x - 1.2} 16.9 ${x + 0.5} 17.3`} />
      </g>
      <circle cx={x - 2.4} cy={13.9} r={0.5} fill={INK} />
      <circle cx={x + 2.4} cy={13.9} r={0.5} fill={INK} />
      <path d={`M${x - 1.6} 19.5q1.6 0.8 3.2 0`} fill="none" stroke={RED} strokeWidth={0.55} strokeLinecap="round" />
    </g>
  );
}

function Ermine({ path, spots }: { path: string; spots: [number, number][] }): React.ReactElement {
  return (
    <g>
      <path d={path} fill={WHITE} />
      {spots.map(([sx, sy]) => (
        <path key={`${sx}-${sy}`} d={`M${sx} ${sy - 0.8}L${sx + 0.4} ${sy + 0.5}H${sx - 0.4}Z`} fill={INK} stroke="none" />
      ))}
    </g>
  );
}

function Robe({ x, look, rank }: { x: number; look: CourtLook; rank: CourtRank }): React.ReactElement {
  const motifs: [number, number][] = [
    [4.6, 38],
    [x - 10, 32.6],
    [x - 9, 40.4],
    [x + 10, 32.6],
    [x + 9, 40.4],
    [41.6, 38],
  ];
  const strip = (from: number, to: number): string => `M${from} 26.4L${from - 1} 46H${to - 1}L${to} 26.4Z`;
  const stripSpots = (at: number): [number, number][] =>
    [29.4, 33.4, 37.4, 41.4].map((y): [number, number] => [at - (y - 26.4) / 19.6 + 0.0, y]);
  return (
    <g stroke={INK} strokeWidth={0.32}>
      <path
        d={`M0.8 46V35Q1.6 29.6 6.4 27.6Q9.8 25.6 ${x - 8.5} 24.3H${x + 8.5}Q${46 - (x - 8.5) / 3} 25.6 39.6 27.6Q44.4 29.6 45.2 35V46Z`}
        fill={look.robe}
      />
      <path d={`M${x + 4.6} 24.3H${x + 8.5}Q${46 - (x - 8.5) / 3} 25.6 39.6 27.6Q44.4 29.6 45.2 35V46H${x + 5.6}Z`} fill={look.panel} />
      <path
        d={`M4.4 46Q5 40 8 35.4M10 46Q10.8 41 13.2 37.4M${x + 10} 46Q${x + 10.6} 41 ${x + 12.8} 37.4M41.6 46Q41 40 38 35.4`}
        fill="none"
        strokeWidth={0.24}
      />
      {motifs.map(([mx, my]) => (
        <g key={`${mx}-${my}`}>
          <circle cx={mx} cy={my} r={1.4} fill={GOLD} />
          <circle cx={mx} cy={my} r={0.5} fill={INK} stroke="none" />
        </g>
      ))}
      <path d={`M${x - 4.6} 26.4H${x + 4.6}L${x + 5.6} 46H${x - 5.6}Z`} fill={GOLD} />
      {[30, 34, 38, 42].map((y) => (
        <g key={y}>
          <path d={`M${x} ${y - 1.5}L${x + 1.3} ${y}L${x} ${y + 1.5}L${x - 1.3} ${y}Z`} fill={RED} strokeWidth={0.22} />
          <circle cx={x - 2.6} cy={y + 2} r={0.4} fill={INK} stroke="none" />
          <circle cx={x + 2.6} cy={y + 2} r={0.4} fill={INK} stroke="none" />
        </g>
      ))}
      {rank === 'J' ? (
        <path d={`${strip(x - 4.6, x - 3.4)}${strip(x + 3.4, x + 4.6)}`} fill={look.robe} strokeWidth={0.22} />
      ) : (
        <>
          <Ermine path={strip(x - 6.6, x - 4.6)} spots={stripSpots(x - 5.6)} />
          <Ermine path={strip(x + 4.6, x + 6.6)} spots={stripSpots(x + 5.6)} />
        </>
      )}
      {rank === 'K' ? <path d={`M${x + 6.6} 29.6L${x + 7.8} 27.4L44.6 40.2V43.4Z`} fill={GOLD} /> : null}
      {rank === 'Q' ? (
        <path
          d={`M0.8 39.4Q${x - 7} 41.4 ${x - 6.6} 41.4M${x + 6.4} 41.4Q${x + 7} 41.4 45.2 39.4`}
          fill="none"
          stroke={GOLD}
          strokeWidth={1.4}
        />
      ) : null}
      {rank === 'J' ? (
        <path d={`M${x - 12} 24.6Q${x} 29.8 ${x + 12} 24.6L${x + 10.2} 22.4Q${x} 26.8 ${x - 10.2} 22.4Z`} fill={GOLD} />
      ) : (
        <Ermine
          path={`M${x - 12} 25Q${x} 30.6 ${x + 12} 25L${x + 10.2} 22.4Q${x} 27 ${x - 10.2} 22.4Z`}
          spots={[
            [x - 8.4, 25.1],
            [x - 4.2, 26.6],
            [x, 27.2],
            [x + 4.2, 26.6],
            [x + 8.4, 25.1],
          ]}
        />
      )}
    </g>
  );
}

function Arm({ from, to, color }: { from: [number, number]; to: [number, number]; color: string }): React.ReactElement {
  const bend = `M${from[0]} ${from[1]}Q${to[0]} ${from[1]} ${to[0]} ${to[1]}`;
  return (
    <g fill="none" strokeLinecap="round">
      <path d={bend} stroke={INK} strokeWidth={4.4} />
      <path d={bend} stroke={color} strokeWidth={3.7} />
      <circle cx={to[0]} cy={to[1] - 0.8} r={2.3} fill={GOLD} stroke={INK} strokeWidth={0.3} />
    </g>
  );
}

function Headwear({ x, rank }: { x: number; rank: CourtRank }): React.ReactElement {
  if (rank === 'K') {
    return (
      <g stroke={INK} strokeWidth={0.32}>
        <path d={`M${x - 6} 10Q${x - 8.4} 14 ${x - 7.2} 19Q${x - 5.8} 16 ${x - 5.6} 12Z`} fill={GOLD} />
        <path d={`M${x + 6} 10Q${x + 8.4} 14 ${x + 7.2} 19Q${x + 5.8} 16 ${x + 5.6} 12Z`} fill={GOLD} />
        <path d={`M${x - 6.2} 5.6L${x - 6.8} 1.2L${x - 3.4} 3.4L${x} 0.9L${x + 3.4} 3.4L${x + 6.8} 1.2L${x + 6.2} 5.6Z`} fill={GOLD} />
        <rect x={x - 6.4} y={5.4} width={12.8} height={2.6} fill={GOLD} />
        <circle cx={x - 3.2} cy={6.7} r={0.75} fill={RED} />
        <circle cx={x} cy={6.7} r={0.75} fill={BLUE} />
        <circle cx={x + 3.2} cy={6.7} r={0.75} fill={RED} />
        {[-6.8, 0, 6.8].map((offset) => (
          <circle key={offset} cx={x + offset} cy={offset === 0 ? 0.9 : 1.2} r={0.6} fill={WHITE} />
        ))}
        <path
          d={`M${x - 5.6} 16.4Q${x - 5.2} 25.5 ${x} 27Q${x + 5.2} 25.5 ${x + 5.6} 16.4Q${x + 3} 20 ${x} 19.8Q${x - 3} 20 ${x - 5.6} 16.4Z`}
          fill={GOLD}
        />
        <path d={`M${x - 3.4} 19.2Q${x} 17.4 ${x + 3.4} 19.2Q${x} 19 ${x - 3.4} 19.2Z`} fill={GOLD} />
        <path
          d={`M${x - 2.6} 21.5Q${x - 2.2} 24 ${x - 0.8} 25.6M${x} 20.6V26M${x + 2.6} 21.5Q${x + 2.2} 24 ${x + 0.8} 25.6`}
          fill="none"
          strokeWidth={0.25}
        />
      </g>
    );
  }
  if (rank === 'Q') {
    return (
      <g stroke={INK} strokeWidth={0.32}>
        <path d={`M${x - 5.9} 12Q${x - 8.6} 20 ${x - 9.2} 29H${x - 5.6}Q${x - 5.8} 20 ${x - 5.2} 13Z`} fill={GOLD} />
        <path d={`M${x + 5.9} 12Q${x + 8.6} 20 ${x + 9.2} 29H${x + 5.6}Q${x + 5.8} 20 ${x + 5.2} 13Z`} fill={GOLD} />
        <path d={`M${x - 7.4} 18Q${x - 7.8} 23 ${x - 7.6} 28M${x + 7.4} 18Q${x + 7.8} 23 ${x + 7.6} 28`} fill="none" strokeWidth={0.22} />
        <path
          d={`M${x - 5.9} 12.2Q${x - 5.5} 6 ${x} 6.2Q${x + 5.5} 6 ${x + 5.9} 12.2Q${x + 3} 9.2 ${x} 9.4Q${x - 3} 9.2 ${x - 5.9} 12.2Z`}
          fill={GOLD}
        />
        <rect x={x - 5} y={4.6} width={10} height={1.8} fill={GOLD} />
        <path
          d={`M${x - 4.6} 4.6Q${x - 3.6} 1.8 ${x - 2.2} 4.6M${x - 1.2} 4.6Q${x} 0.8 ${x + 1.2} 4.6M${x + 2.2} 4.6Q${x + 3.6} 1.8 ${x + 4.6} 4.6`}
          fill={GOLD}
        />
        <circle cx={x} cy={1.6} r={0.6} fill={RED} />
        <circle cx={x} cy={5.5} r={0.55} fill={BLUE} />
      </g>
    );
  }
  return (
    <g stroke={INK} strokeWidth={0.32}>
      <path d={`M${x - 5.9} 9.5Q${x - 8.4} 13 ${x - 6.8} 17.4Q${x - 5.6} 15 ${x - 5.6} 12Z`} fill={GOLD} />
      <path d={`M${x + 5.9} 9.5Q${x + 8.4} 13 ${x + 6.8} 17.4Q${x + 5.6} 15 ${x + 5.6} 12Z`} fill={GOLD} />
      <path d={`M${x + 4.5} 4.5Q${x + 9} 1 ${x + 13} 1.2Q${x + 10} 3.6 ${x + 5.5} 5.6Z`} fill={BLUE} />
      <path d={`M${x - 6.6} 8.4Q${x - 6} 2 ${x + 1} 1.6Q${x + 7} 2 ${x + 7.2} 7L${x + 6.6} 8.4Z`} fill={RED} />
      <rect x={x - 6.9} y={7.2} width={14} height={2.2} fill={GOLD} />
      <circle cx={x} cy={8.3} r={0.6} fill={BLUE} />
    </g>
  );
}

function Prop({ x, rank, sleeve }: { x: number; rank: CourtRank; sleeve: string }): React.ReactElement {
  if (rank === 'K') {
    const sx = x + 13.5;
    return (
      <g stroke={INK} strokeWidth={0.3}>
        <Arm from={[x + 7, 27.4]} to={[sx, 33.4]} color={sleeve} />
        <path d={`M${sx - 0.8} 29.4V2L${sx} 0.6L${sx + 0.8} 2V29.4Z`} fill="#e7ebf1" />
        <path d={`M${sx} 2.6V28.6`} strokeWidth={0.2} />
        <rect x={sx - 3.2} y={29.2} width={6.4} height={1.4} rx={0.5} fill={GOLD} />
        <rect x={sx - 0.6} y={30.6} width={1.2} height={4} fill={INK} />
        <ellipse cx={sx} cy={33.4} rx={2.1} ry={1.7} fill={SKIN} />
      </g>
    );
  }
  if (rank === 'Q') {
    const fx = x - 12.6;
    return (
      <g stroke={INK} strokeWidth={0.3}>
        <Arm from={[x - 7, 27.4]} to={[fx + 0.4, 33.4]} color={sleeve} />
        <path d={`M${fx + 0.4} 33Q${fx - 1.2} 22 ${fx} 13`} fill="none" strokeWidth={0.55} />
        <path d={`M${fx - 0.3} 24Q${fx - 3.4} 22.4 ${fx - 3.6} 20Q${fx - 0.8} 21 ${fx - 0.3} 24Z`} fill={BLUE} />
        <path d={`M${fx - 0.1} 19Q${fx + 2.8} 17.6 ${fx + 3} 15.4Q${fx + 0.4} 16.4 ${fx - 0.1} 19Z`} fill={BLUE} />
        {[0, 72, 144, 216, 288].map((turn) => (
          <ellipse key={turn} cx={fx} cy={9.4} rx={1.5} ry={2.2} fill={RED} transform={`rotate(${turn} ${fx} 11.4)`} />
        ))}
        <circle cx={fx} cy={11.4} r={1.1} fill={GOLD} />
        <ellipse cx={fx + 0.4} cy={33.4} rx={2.1} ry={1.7} fill={SKIN} />
      </g>
    );
  }
  const px = x - 13;
  return (
    <g stroke={INK} strokeWidth={0.3}>
      <Arm from={[x - 7, 27.4]} to={[px, 31.4]} color={sleeve} />
      <rect x={px - 0.6} y={5} width={1.2} height={31} fill={GOLD} />
      <path d={`M${px} 0.8Q${px - 3.6} 5 ${px} 9.6Q${px + 3.6} 5 ${px} 0.8Z`} fill={BLUE} />
      <path d={`M${px} 2.6V8`} strokeWidth={0.22} />
      <rect x={px - 2.2} y={9.4} width={4.4} height={1.2} fill={RED} />
      <ellipse cx={px} cy={31.4} rx={2.1} ry={1.7} fill={SKIN} />
    </g>
  );
}

function CourtHalf({ rank, suit }: { rank: CourtRank; suit: Suit }): React.ReactElement {
  const look = courtLook(rank, suit);
  const x = look.head;
  return (
    <g>
      <Robe x={x} look={look} rank={rank} />
      <Face x={x} />
      <Headwear x={x} rank={rank} />
      <Prop x={x} rank={rank} sleeve={rank === 'K' ? look.robe : look.panel} />
      <SuitMark suit={suit} x={look.pipX} y={5.2} size={6} />
    </g>
  );
}

export function Court({ rank, suit, clipId }: { rank: CourtRank; suit: Suit; clipId: string }): React.ReactElement {
  const frame = { x: 13, y: 11, width: 46, height: 78 };
  const half = (
    <g clipPath={`url(#${clipId})`}>
      <g transform={`translate(${frame.x} ${frame.y})`}>
        <CourtHalf rank={rank} suit={suit} />
      </g>
    </g>
  );
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <path d="M13 11H59V47.6L13 52.4Z" />
        </clipPath>
      </defs>
      <rect {...frame} fill={WHITE} />
      {half}
      <g transform={`rotate(180 ${CARD_W / 2} ${CARD_H / 2})`}>{half}</g>
      <path d="M13 52.4L59 47.6" stroke={INK} strokeWidth={0.4} />
      <rect {...frame} fill="none" stroke={INK} strokeWidth={0.55} />
      <rect
        x={frame.x + 0.9}
        y={frame.y + 0.9}
        width={frame.width - 1.8}
        height={frame.height - 1.8}
        fill="none"
        stroke={GOLD}
        strokeWidth={0.35}
      />
    </g>
  );
}

export function isCourt(rank: string): rank is CourtRank {
  return rank === 'J' || rank === 'Q' || rank === 'K';
}

const CORNER_FLOURISH = 'M8.6 17.5Q8.6 8.6 17.5 8.6M11 14Q11 11 14 11';

export function CardBackArt({ patternId }: { patternId: string }): React.ReactElement {
  const corners = [
    '',
    `translate(${CARD_W} 0) scale(-1 1)`,
    `translate(0 ${CARD_H}) scale(1 -1)`,
    `rotate(180 ${CARD_W / 2} ${CARD_H / 2})`,
  ];
  return (
    <g>
      <defs>
        <pattern id={patternId} width={3.2} height={3.2} patternUnits="userSpaceOnUse" patternTransform="rotate(45 36 50)">
          <rect width={3.2} height={3.2} fill={BACK_RED} />
          <path d="M0 0H3.2M0 3.2H3.2M0 0V3.2M3.2 0V3.2" stroke={WHITE} strokeWidth={0.26} />
          <circle cx={1.6} cy={1.6} r={0.78} fill="none" stroke={WHITE} strokeWidth={0.2} />
          <circle cx={1.6} cy={1.6} r={0.24} fill={WHITE} />
        </pattern>
      </defs>
      <rect x={4} y={4} width={64} height={92} rx={2.2} fill={`url(#${patternId})`} />
      <rect x={4} y={4} width={64} height={92} rx={2.2} fill="none" stroke={BACK_RED} strokeWidth={1.4} />
      <rect x={6} y={6} width={60} height={88} rx={1.4} fill="none" stroke={WHITE} strokeWidth={0.6} />
      <rect x={7.1} y={7.1} width={57.8} height={85.8} rx={1} fill="none" stroke={WHITE} strokeWidth={0.25} />
      {corners.map((place) => (
        <g key={place || 'top-left'} transform={place || undefined}>
          <path d="M7.2 20Q7.2 7.2 20 7.2V12.2Q12.2 12.2 12.2 20Z" fill={BACK_RED} />
          <path d={CORNER_FLOURISH} fill="none" stroke={WHITE} strokeWidth={0.5} strokeLinecap="round" />
          <circle cx={10.2} cy={10.2} r={1} fill={WHITE} />
          <circle cx={15.4} cy={15.4} r={0.6} fill={WHITE} />
        </g>
      ))}
      <ellipse cx={36} cy={50} rx={14} ry={18} fill={BACK_RED} stroke={WHITE} strokeWidth={0.8} />
      <ellipse cx={36} cy={50} rx={12.3} ry={16.3} fill="none" stroke={WHITE} strokeWidth={0.28} />
      {Array.from({ length: 24 }, (_, index) => (index / 24) * Math.PI * 2).map((angle) => (
        <circle key={angle} cx={36 + Math.cos(angle) * 10.9} cy={50 + Math.sin(angle) * 14.6} r={0.34} fill={WHITE} />
      ))}
      <g fill="none" stroke={WHITE} strokeWidth={0.42}>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => (
          <ellipse
            key={turn}
            cx={36}
            cy={43.6}
            rx={2.2}
            ry={5.4}
            transform={`rotate(${turn} 36 50) translate(0 ${turn % 90 === 0 ? 0 : 1})`}
          />
        ))}
      </g>
      <circle cx={36} cy={50} r={2.6} fill={WHITE} />
      <circle cx={36} cy={50} r={1.3} fill={BACK_RED} />
      <path d="M36 30.4L37.4 32.4L36 34.4L34.6 32.4Z M36 65.6L37.4 67.6L36 69.6L34.6 67.6Z" fill={WHITE} />
    </g>
  );
}
