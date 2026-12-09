import { fontName } from '@stage-labs/kit/tokens';
import { useId } from 'react';
import { cardRank, cardSuit } from '../cardCrypto';
import type { CardFace } from '../deckEngine';
import {
  AceOfSpades,
  CARD_H,
  CARD_RADIUS,
  CARD_W,
  CardBackArt,
  CornerIndex,
  Court,
  isCourt,
  PAPER_EDGE,
  Pips,
  RED,
  SuitMark,
} from './cardArt';

export const CARD_CORNER_RATIO = CARD_RADIUS / CARD_W;

export interface PlayingCardProps {
  face: CardFace | 'back' | 'unlocking';
  width: number;
}

export function PlayingCard({ face, width }: PlayingCardProps): React.ReactElement {
  const rawId = useId();
  const id = `pc${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const height = (width * CARD_H) / CARD_W;

  if (face === 'unlocking') {
    return (
      <div
        aria-label="Card being unlocked"
        className="pg-skeleton"
        style={{ width, height, flex: 'none', borderRadius: width * CARD_CORNER_RATIO, backgroundColor: '#ebe7de' }}
      />
    );
  }

  let label = 'Face-down card';
  let art: React.ReactElement;
  if (face === 'back') {
    art = <CardBackArt patternId={`${id}p`} />;
  } else if (face === 'invalid') {
    label = 'Card that could not be unlocked';
    art = (
      <text x={CARD_W / 2} y={62} fill={RED} fontFamily={fontName.head} fontSize={40} textAnchor="middle">
        !
      </text>
    );
  } else {
    const suit = cardSuit(face);
    const rank = cardRank(face);
    label = `${rank} of ${suit}`;
    const count = Number(rank);
    art = (
      <>
        <CornerIndex suit={suit} rank={rank} />
        {rank === 'A' && suit === 'spades' ? <AceOfSpades /> : null}
        {rank === 'A' && suit !== 'spades' ? <SuitMark suit={suit} x={CARD_W / 2} y={CARD_H / 2} size={24} /> : null}
        {isCourt(rank) ? <Court rank={rank} suit={suit} clipId={`${id}c`} /> : null}
        {count >= 2 ? <Pips suit={suit} count={count} /> : null}
      </>
    );
  }

  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      style={{ display: 'block', flex: 'none', userSelect: 'none' }}
    >
      {face === 'invalid' ? <title>This card could not be unlocked. Shuffle to deal again.</title> : null}
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#fcfbf7" />
          <stop offset="1" stopColor="#f1eee6" />
        </linearGradient>
      </defs>
      <rect
        x={0.3}
        y={0.3}
        width={CARD_W - 0.6}
        height={CARD_H - 0.6}
        rx={CARD_RADIUS}
        fill={`url(#${id}g)`}
        stroke={PAPER_EDGE}
        strokeWidth={0.6}
      />
      {art}
    </svg>
  );
}
