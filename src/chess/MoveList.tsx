import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef } from 'react';
import { CLASS_INFO, type MoveClass } from './analysis';
import type { PieceSymbol, Ply } from './rules';
import { Figurine } from './ui';

export function ClassIcon({ cls, size }: { cls: MoveClass; size: number }): React.ReactElement {
  const info = CLASS_INFO[cls];
  const glyph =
    cls === 'best' ? (
      <path d="M12 4.6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#ffffff" />
    ) : cls === 'excellent' || cls === 'good' ? (
      <path
        d={cls === 'excellent' ? 'M7 12.5l3 3 7-7.5' : 'M7.5 12.5l3 3 6-6.5'}
        fill="none"
        stroke="#ffffff"
        strokeWidth={cls === 'excellent' ? 2.6 : 2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <text
        x="12"
        y="12.6"
        textAnchor="middle"
        dominantBaseline="middle"
        fill="#ffffff"
        style={{ fontFamily: fontName.head, fontSize: info.symbol.length > 1 ? 11 : 13, letterSpacing: -0.6 }}
      >
        {info.symbol}
      </text>
    );
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={info.label} style={{ display: 'block', flex: 'none' }}>
      <circle cx="12" cy="12" r="11" fill={info.color} stroke="#ffffff" strokeWidth={1.4} />
      {glyph}
    </svg>
  );
}

const SAN_PIECE = /^([KQRBN])(.*)$/;
const PROMOTION = /^(.*)=([QRBN])(.*)$/;

export function SanText({ san, color, size }: { san: string; color: string; size: number }): React.ReactElement {
  const piece = SAN_PIECE.exec(san);
  const promo = PROMOTION.exec(san);
  const figure = (letter: string): React.ReactElement => (
    <span style={{ display: 'inline-flex', verticalAlign: '-0.14em', marginRight: 1 }}>
      <Figurine type={letter.toLowerCase() as PieceSymbol} color={color} size={size + 2} />
    </span>
  );
  if (piece) {
    return (
      <span>
        {figure(piece[1] ?? 'N')}
        {piece[2]}
      </span>
    );
  }
  if (promo) {
    return (
      <span>
        {promo[1]}={figure(promo[2] ?? 'Q')}
        {promo[3]}
      </span>
    );
  }
  return <span>{san}</span>;
}

export interface MoveListProps {
  plies: readonly Ply[];
  current: number;
  horizontal: boolean;
  classes: readonly (MoveClass | null)[] | null;
  result: string | null;
  onSelect: (ply: number) => void;
}

export function MoveList({ plies, current, horizontal, classes, result, onSelect }: MoveListProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = scrollRef.current;
    const active = activeRef.current;
    if (!container) return;
    if (!active) {
      if (horizontal) container.scrollLeft = current === 0 ? 0 : container.scrollWidth;
      else container.scrollTop = current === 0 ? 0 : container.scrollHeight;
      return;
    }
    const box = container.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (horizontal) {
      if (item.left < box.left + 8 || item.right > box.right - 8) container.scrollLeft += item.left - box.left - box.width / 2 + item.width / 2;
    } else if (item.top < box.top + 4 || item.bottom > box.bottom - 4) {
      container.scrollTop += item.top - box.top - box.height / 2 + item.height / 2;
    }
  }, [current, horizontal, plies.length]);

  const moveButton = (index: number): React.ReactElement | null => {
    const ply = plies[index];
    if (!ply) return null;
    const active = index + 1 === current;
    const cls = classes?.[index] ?? null;
    return (
      <button
        key={index}
        ref={active ? activeRef : undefined}
        type="button"
        className="pg-chess-move"
        aria-label={translate('Move {0}{1} {2}', Math.floor(index / 2) + 1, index % 2 === 0 ? '' : '...', ply.san)}
        aria-current={active ? 'step' : undefined}
        onClick={() => {
          onSelect(index + 1);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          minWidth: horizontal ? 0 : 0,
          height: horizontal ? 30 : 28,
          padding: '0 7px',
          border: 'none',
          borderRadius: 6,
          cursor: 'pointer',
          backgroundColor: active ? withAlpha(palette.link, 0.12) : 'transparent',
          color: palette.link,
          fontFamily: active ? fontName.head : fontName.sans,
          fontSize: 15,
          whiteSpace: 'nowrap',
          flex: horizontal ? 'none' : undefined,
        }}
      >
        {cls ? <ClassIcon cls={cls} size={16} /> : null}
        <SanText san={ply.san} color={palette.link} size={13} />
      </button>
    );
  };

  if (horizontal) {
    return (
      <div
        ref={scrollRef}
        className="pg-chess-scroll-x"
        role="list"
        aria-label={translate('Moves')}
        style={{ display: 'flex', alignItems: 'center', gap: 2, overflowX: 'auto', overflowY: 'hidden', padding: '2px 0', minHeight: 34 }}
      >
        {plies.length === 0 ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub, padding: '0 6px' }}>{translate('No moves yet')}</span>
        ) : null}
        {plies.map((_, index) => (
          <div key={index} role="listitem" style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
            {index % 2 === 0 ? (
              <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub, padding: '0 2px 0 6px' }}>{index / 2 + 1}.</span>
            ) : null}
            {moveButton(index)}
          </div>
        ))}
        {result ? <span style={{ fontFamily: fontName.head, fontSize: 14, color: palette.sub, padding: '0 8px', flex: 'none' }}>{result}</span> : null}
      </div>
    );
  }

  const rows = Math.ceil(plies.length / 2);
  return (
    <div ref={scrollRef} className="pg-chess-scroll" role="list" aria-label={translate('Moves')} style={{ overflowY: 'auto', minHeight: 0, flex: 1 }}>
      {rows === 0 ? (
        <div style={{ padding: '10px 8px', fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{translate('No moves yet')}</div>
      ) : null}
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          role="listitem"
          style={{
            display: 'grid',
            gridTemplateColumns: '40px 1fr 1fr',
            alignItems: 'center',
            minHeight: 32,
            padding: '0 4px',
            borderRadius: 8,
            backgroundColor: row % 2 === 1 ? withAlpha(palette.link, 0.03) : 'transparent',
          }}
        >
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub, paddingLeft: 6 }}>{row + 1}.</span>
          <div>{moveButton(row * 2)}</div>
          <div>{moveButton(row * 2 + 1)}</div>
        </div>
      ))}
      {result ? (
        <div style={{ padding: '8px 10px 10px', fontFamily: fontName.head, fontSize: 15, color: palette.sub, textAlign: 'center' }}>{result}</div>
      ) : null}
    </div>
  );
}
