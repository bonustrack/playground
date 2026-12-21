import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { CardFace, CARD_RATIO } from './cardArt';
import { formatChips } from './state';

const CHIP_COLORS = ['white', 'red', 'blue', 'green', 'black', 'purple', 'yellow', 'orange'] as const;
const CHIP_VALUES = [1, 5, 10, 25, 100, 500, 1000, 5000];
const CHIP_ASPECT = 90 / 96;
const CHIP_STEP = 0.094;
const MAX_PER_COLUMN = 10;
const MAX_COLUMNS = 4;

export const asset = (name: string): string => `./poker/${name}`;

const CARD_SHADOW = '0 1px 1.5px rgba(0,0,0,0.38), 0 4px 10px rgba(0,0,0,0.28)';

export interface PlayingCardProps {
  card: number | null;
  width: number;
  fourColor: boolean;
  dim?: boolean;
  highlight?: boolean;
  label?: string;
  flipDelay?: number;
}

export function PlayingCard({ card, width, fourColor, dim = false, highlight = false, label, flipDelay }: PlayingCardProps): React.ReactElement {
  useLanguage();
  const height = width * CARD_RATIO;
  const radius = width * 0.075;
  const faceUp = card !== null;
  const face: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    borderRadius: radius,
    backfaceVisibility: 'hidden',
    WebkitBackfaceVisibility: 'hidden',
    boxShadow: CARD_SHADOW,
    overflow: 'hidden',
  };
  return (
    <div
      role={faceUp ? undefined : 'img'}
      aria-label={faceUp ? undefined : (label ?? translate('Face-down card'))}
      style={{
        width,
        height,
        flex: 'none',
        perspective: width * 8,
        transform: highlight ? 'translateY(-6%)' : undefined,
        transition: 'transform 260ms ease',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          transformStyle: 'preserve-3d',
          transform: faceUp ? 'rotateY(0deg)' : 'rotateY(180deg)',
          transition: 'transform 520ms cubic-bezier(0.3, 0.7, 0.25, 1)',
          animation: faceUp && flipDelay !== undefined ? `pk-turn 760ms cubic-bezier(0.3, 0.7, 0.25, 1) ${flipDelay}ms both` : undefined,
        }}
      >
        <div
          style={{
            ...face,
            boxShadow: highlight ? `0 0 0 ${Math.max(2, width * 0.035)}px #f4c95d, 0 0 ${width * 0.3}px rgba(244,201,93,0.65)` : CARD_SHADOW,
          }}
        >
          {card !== null ? <CardFace card={card} width={width} fourColor={fourColor} /> : null}
          {dim ? <div style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(16,18,22,0.34)' }} /> : null}
        </div>
        <div style={{ ...face, transform: 'rotateY(180deg)', backgroundColor: '#fbf9f3', padding: width * 0.055, boxSizing: 'border-box' }}>
          <img
            src={asset('back.webp')}
            alt=""
            draggable={false}
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', borderRadius: radius * 0.6 }}
          />
          {dim ? <div style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(12,14,16,0.5)' }} /> : null}
        </div>
      </div>
    </div>
  );
}

export function chipUnit(bigBlind: number): number {
  return 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, bigBlind / 2))));
}

function columnsFor(amount: number, unit: number): { color: string; count: number }[] {
  const columns: { color: string; count: number }[] = [];
  let left = Math.max(0, Math.round(amount / unit));
  for (let index = CHIP_VALUES.length - 1; index >= 0 && left > 0; index--) {
    const value = CHIP_VALUES[index] ?? 1;
    let count = Math.floor(left / value);
    left -= count * value;
    while (count > 0) {
      const take = Math.min(MAX_PER_COLUMN, count);
      columns.push({ color: CHIP_COLORS[index] ?? 'white', count: take });
      count -= take;
    }
  }
  if (columns.length === 0 && amount > 0) columns.push({ color: 'white', count: 1 });
  return columns.slice(0, MAX_COLUMNS);
}

export interface ChipStackProps {
  amount: number;
  unit: number;
  size: number;
}

export function ChipStack({ amount, unit, size }: ChipStackProps): React.ReactElement | null {
  const columns = columnsFor(amount, unit);
  if (columns.length === 0) return null;
  const chipHeight = size * CHIP_ASPECT;
  const step = size * CHIP_STEP * 1.05;
  const tallest = Math.max(...columns.map((column) => column.count));
  const height = chipHeight + (tallest - 1) * step;
  const overlap = size * 0.82;
  return (
    <div
      aria-hidden
      style={{
        position: 'relative',
        width: size + (columns.length - 1) * overlap,
        height,
        flex: 'none',
        filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.45))',
      }}
    >
      {columns.map((column, columnIndex) =>
        Array.from({ length: column.count }, (_, chipIndex) => (
          <img
            key={`${columnIndex}-${chipIndex}`}
            src={asset(`chip-${column.color}.webp`)}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              left: columnIndex * overlap,
              bottom: chipIndex * step,
              width: size,
              height: chipHeight,
              display: 'block',
            }}
          />
        )),
      )}
    </div>
  );
}

export interface BetProps {
  amount: number;
  unit: number;
  size: number;
  align?: 'left' | 'right';
}

export function Bet({ amount, unit, size, align = 'right' }: BetProps): React.ReactElement {
  const label = (
    <span
      style={{
        padding: '2px 8px',
        borderRadius: 999,
        backgroundColor: 'rgba(8,10,12,0.72)',
        color: '#ffffff',
        fontFamily: fontName.head,
        fontSize: Math.max(12, Math.round(size * 0.55)),
        lineHeight: `${Math.max(16, Math.round(size * 0.75))}px`,
        whiteSpace: 'nowrap',
      }}
    >
      {formatChips(amount)}
    </span>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexDirection: align === 'right' ? 'row' : 'row-reverse' }}>
      <ChipStack amount={amount} unit={unit} size={size} />
      {label}
    </div>
  );
}

export function DealerButton({ size }: { size: number }): React.ReactElement {
  useLanguage();
  return (
    <img
      src={asset('dealer.webp')}
      alt={translate('Dealer button')}
      draggable={false}
      style={{ display: 'block', width: size, height: size * (104 / 112), filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.5))' }}
    />
  );
}

export interface Chance {
  win: number;
  tie: number;
  lead: boolean;
}

const SPLIT_SHOWN = 0.05;

function chanceText(value: number): string {
  if (value <= 0) return '0%';
  if (value >= 1) return '100%';
  return `${Math.min(99, Math.max(1, Math.round(value * 100)))}%`;
}

function chanceLabel(chance: Chance): string {
  const split = chance.tie >= SPLIT_SHOWN ? `, ${chanceText(chance.tie)} chance to split` : '';
  return translate('{0} chance to win{1}', chanceText(chance.win), split);
}

export interface WinChanceProps {
  chance: Chance | null;
  words: boolean;
  size: number;
  label: string;
  tag: string;
}

export function WinChance({ chance, words, size, label, tag }: WinChanceProps): React.ReactElement {
  useLanguage();
  const line = Math.round(size * 1.4);
  const split = chance !== null && chance.tie >= SPLIT_SHOWN;
  return (
    <div
      role="img"
      aria-label={chance ? `${label}: ${chanceLabel(chance)}` : translate('{0}: working out the chance to win', label)}
      data-odds={tag}
      data-state={chance ? 'ready' : 'loading'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        padding: `1px ${Math.round(size * 0.65)}px`,
        borderRadius: 999,
        boxSizing: 'border-box',
        backgroundColor: 'rgba(8,10,12,0.82)',
        border: `1px solid ${chance?.lead ? 'rgba(244,201,93,0.85)' : 'rgba(255,255,255,0.12)'}`,
        color: '#ffffff',
        fontFamily: fontName.head,
        fontSize: size,
        lineHeight: `${line}px`,
        whiteSpace: 'nowrap',
        transition: 'border-color 240ms ease',
      }}
    >
      {chance ? (
        <span key={`${chance.win}:${chance.tie}`} style={{ display: 'flex', gap: 5, animation: 'pk-odds-in 220ms ease-out both' }}>
          <span style={{ color: chance.lead ? '#f4c95d' : '#ffffff', fontVariantNumeric: 'tabular-nums' }}>{chanceText(chance.win)}</span>
          {words ? <span style={{ fontFamily: fontName.sans, color: 'rgba(255,255,255,0.72)' }}>{translate('to win')}</span> : null}
          {split ? <span style={{ fontFamily: fontName.sans, color: 'rgba(255,255,255,0.72)' }}>{translate('· Split {0}', chanceText(chance.tie))}</span> : null}
        </span>
      ) : (
        <span style={{ display: 'flex', alignItems: 'center', height: line, width: Math.round(size * (words ? 4.6 : 2.2)) }}>
          <span className="pg-skeleton" style={{ display: 'block', width: '100%', height: Math.round(size * 0.62), borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.3)' }} />
        </span>
      )}
    </div>
  );
}
