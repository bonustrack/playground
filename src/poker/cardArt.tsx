import { fontName } from '@stage-labs/kit/tokens';
import { useId } from 'react';
import { cardName, rankLabel, rankOf, suitOf, type Suit } from './cards';

export const CARD_RATIO = 1.4;
const INK = '#17171a';
const RED = '#c8102e';
const GOLD = '#f2c12e';
const WHITE = '#fffdf8';
const FOUR_COLOR: Record<Suit, string> = { spades: INK, hearts: RED, diamonds: '#1d5fd1', clubs: '#16813a' };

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


type CourtRank = 'j' | 'q' | 'k';

const COURTS: Record<number, CourtRank> = { 9: 'j', 10: 'q', 11: 'k' };

export const courtArt = (rank: CourtRank, suit: Suit): string => `./poker/court-${rank}-${suit === 'hearts' || suit === 'diamonds' ? 'red' : 'blue'}.webp`;
export const COURT_ART = (['k', 'q', 'j'] as const).flatMap((rank) => [courtArt(rank, 'hearts'), courtArt(rank, 'spades')]);

export function suitColor(suit: Suit, fourColor: boolean): string {
  return fourColor ? FOUR_COLOR[suit] : suitInk(suit);
}

export interface CardFaceProps {
  card: number;
  width: number;
  fourColor: boolean;
}

export function CardFace({ card, width, fourColor }: CardFaceProps): React.ReactElement {
  const rawId = useId();
  const id = `cf${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const suit = suitOf(card);
  const rank = rankLabel(card);
  const ink = suitColor(suit, fourColor);
  const court = COURTS[rankOf(card)];
  return (
    <svg
      role="img"
      aria-label={cardName(card)}
      width={width}
      height={width * CARD_RATIO}
      viewBox="0 0 72 100.8"
      style={{ display: 'block', userSelect: 'none' }}
    >
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#fbf9f4" />
          <stop offset="1" stopColor="#efebe1" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x={27} y={50} width={41} height={46.4} rx={2.4} />
        </clipPath>
      </defs>
      <rect x={0.4} y={0.4} width={71.2} height={100} rx={5.4} fill={`url(#${id}p)`} stroke="#cdc5b3" strokeWidth={0.8} />
      <text
        x={13}
        y={29}
        fill={ink}
        fontFamily={fontName.head}
        fontSize={28}
        textAnchor="middle"
        {...(rank === '10' ? { textLength: 21, lengthAdjust: 'spacingAndGlyphs' } : {})}
      >
        {rank}
      </text>
      <SuitMark suit={suit} x={13} y={41} size={15} fill={ink} />
      {court ? (
        <g>
          <rect x={27} y={50} width={41} height={46.4} rx={2.4} fill={WHITE} />
          <image
            href={courtArt(court, suit)}
            x={27}
            y={50}
            width={41}
            height={46.4}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${id}c)`}
          />
          <rect x={27} y={50} width={41} height={46.4} rx={2.4} fill="none" stroke={INK} strokeWidth={0.6} />
          <rect x={28.2} y={51.2} width={38.6} height={44} rx={1.6} fill="none" stroke={GOLD} strokeWidth={0.45} />
          <circle cx={63.4} cy={55.4} r={3.6} fill={WHITE} stroke={GOLD} strokeWidth={0.35} />
          <SuitMark suit={suit} x={63.4} y={55.5} size={4.6} fill={ink} />
        </g>
      ) : (
        <SuitMark suit={suit} x={47} y={69} size={rank === 'A' ? 46 : 40} fill={ink} />
      )}
    </svg>
  );
}
