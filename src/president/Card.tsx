import { memo } from 'react';
import { CARD_RATIO, CardFace } from '../poker/cardArt';

export { CARD_RATIO };

const SHADOW = '0 1px 1.5px rgba(0,0,0,0.38), 0 4px 10px rgba(0,0,0,0.26)';
const BACK = './poker/back.webp';

export const Card = memo(function Card({
  card,
  width,
  selected = false,
  glow = false,
  dim = false,
}: {
  card: number | null;
  width: number;
  selected?: boolean;
  glow?: boolean;
  dim?: boolean;
}): React.ReactElement {
  const radius = width * 0.075;
  const ring = selected ? `0 0 0 ${Math.max(2, width * 0.035)}px #f2c14e, ${SHADOW}` : SHADOW;
  return (
    <div
      className={glow ? 'pr-glow' : undefined}
      style={{
        position: 'relative',
        width,
        height: width * CARD_RATIO,
        flex: 'none',
        borderRadius: radius,
        overflow: 'hidden',
        boxShadow: glow ? undefined : ring,
        backgroundColor: '#fbf9f3',
      }}
    >
      {card === null ? (
        <div style={{ position: 'absolute', inset: 0, padding: width * 0.055, boxSizing: 'border-box' }}>
          <img src={BACK} alt="" draggable={false} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', borderRadius: radius * 0.6 }} />
        </div>
      ) : (
        <CardFace card={card} width={width} fourColor={false} />
      )}
      {dim ? <div style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(16,18,22,0.38)' }} /> : null}
    </div>
  );
});
