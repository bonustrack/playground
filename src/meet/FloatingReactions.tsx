import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useEffect, useRef, useState } from 'react';

const LIFETIME_MS = 3200;

export interface FloatingReaction {
  key: string;
  emoji: string;
  name?: string;
}

export const FloatingReactions = memo(function FloatingReactions({ reactions }: { reactions: readonly FloatingReaction[] }): React.ReactElement {
  const palette = useKitPalette();
  const seenRef = useRef(new Set<string>());
  const [shown, setShown] = useState<(FloatingReaction & { lane: number })[]>([]);

  useEffect(() => {
    const fresh = reactions.filter((reaction) => !seenRef.current.has(reaction.key));
    if (fresh.length === 0) return;
    for (const reaction of fresh) seenRef.current.add(reaction.key);
    setShown((current) => [...current, ...fresh.map((reaction) => ({ ...reaction, lane: Math.random() }))]);
    const keys = new Set(fresh.map((reaction) => reaction.key));
    window.setTimeout(() => {
      setShown((current) => current.filter((reaction) => !keys.has(reaction.key)));
    }, LIFETIME_MS);
  }, [reactions]);

  return (
    <div aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, width: 220, height: '70%', pointerEvents: 'none', zIndex: 20 }}>
      {shown.map((reaction) => (
        <div
          key={reaction.key}
          className="pg-float-reaction"
          style={{
            position: 'absolute',
            bottom: 0,
            left: 16 + reaction.lane * 120,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <span style={{ fontSize: 40, lineHeight: '48px' }}>{reaction.emoji}</span>
          {reaction.name ? (
            <span
              style={{
                padding: '1px 8px',
                borderRadius: 999,
                backgroundColor: palette.bg,
                color: palette.link,
                fontFamily: fontName.sans,
                fontSize: 12,
                whiteSpace: 'nowrap',
              }}
            >
              {reaction.name}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
});
