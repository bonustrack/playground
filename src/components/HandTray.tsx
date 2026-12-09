import { Button } from '@stage-labs/kit/react-native/button';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CardItem } from '../board';
import type { CardFace } from '../deckEngine';
import { CARD_HEIGHT, CARD_WIDTH } from '../items';
import { CARD_CORNER_RATIO, PlayingCard } from './PlayingCard';

const TRAY_CARD_WIDTH = 48;
const UNKNOWN_FACE_ORDER = 1000;
const DRAG_START_DISTANCE_PX = 8;
const UNDER_CURSOR_Z_INDEX = 14;

interface Press {
  card: CardItem;
  pointerId: number;
  x: number;
  y: number;
  grabX: number;
  grabY: number;
  dragged: boolean;
}

export interface HandTrayProps {
  cards: CardItem[];
  faces: Record<number, CardFace>;
  onPlayCard: (itemId: string, faceUp: boolean) => void;
  zoom: number;
  onDropCard: (itemId: string, left: number, top: number, faceUp: boolean) => void;
}

export function HandTray({ cards, faces, zoom, onPlayCard, onDropCard }: HandTrayProps): React.ReactElement | null {
  const palette = useKitPalette();
  const trayRef = useRef<HTMLDivElement | null>(null);
  const pressRef = useRef<Press | null>(null);
  const zoomRef = useRef(zoom);
  const dropRef = useRef(onDropCard);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<{ press: Press; x: number; y: number } | null>(null);
  const draggedWidth = CARD_WIDTH * zoom;
  const draggedHeight = CARD_HEIGHT * zoom;

  useEffect(() => {
    zoomRef.current = zoom;
    dropRef.current = onDropCard;
  }, [onDropCard, zoom]);

  useEffect(() => {
    const handleMove = (event: PointerEvent): void => {
      const press = pressRef.current;
      if (!press || press.pointerId !== event.pointerId) return;
      if (!press.dragged && Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_START_DISTANCE_PX) return;
      press.dragged = true;
      setDragged({ press, x: event.clientX, y: event.clientY });
    };
    const handleEnd = (event: PointerEvent): void => {
      const press = pressRef.current;
      if (!press || press.pointerId !== event.pointerId) return;
      pressRef.current = null;
      setDragged(null);
      if (!press.dragged) {
        if (event.type === 'pointerup') setPickedId((current) => (current === press.card.id ? null : press.card.id));
        return;
      }
      const tray = trayRef.current?.getBoundingClientRect();
      const insideTray =
        tray !== undefined &&
        event.clientX >= tray.left &&
        event.clientX <= tray.right &&
        event.clientY >= tray.top &&
        event.clientY <= tray.bottom;
      if (event.type !== 'pointerup' || insideTray) return;
      setPickedId(null);
      const scale = zoomRef.current;
      dropRef.current(
        press.card.id,
        event.clientX - press.grabX * CARD_WIDTH * scale,
        event.clientY - press.grabY * CARD_HEIGHT * scale,
        !event.shiftKey,
      );
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
    };
  }, []);

  if (cards.length === 0) return null;

  const faceOrder = (card: CardItem): number => {
    const face = faces[card.card];
    return typeof face === 'number' ? face : UNKNOWN_FACE_ORDER;
  };
  const sorted = [...cards].sort((a, b) => faceOrder(a) - faceOrder(b) || a.card - b.card);
  const picked = sorted.find((card) => card.id === pickedId) ?? null;
  const play = (faceUp: boolean) => (): void => {
    if (picked) onPlayCard(picked.id, faceUp);
    setPickedId(null);
  };

  return (
    <div
      ref={trayRef}
      aria-label="Your hand"
      style={{
        pointerEvents: 'auto',
        flex: 'none',
        maxWidth: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        padding: 8,
        borderRadius: 16,
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
      }}
    >
      {picked ? (
        <Row gap={6}>
          <Button size="sm" variant="primary" label="Play face up" onPress={play(true)} />
          <Button size="sm" variant="outline" color="secondary" label="Play face down" onPress={play(false)} />
        </Row>
      ) : (
        <Text text="Your hand, only you can see it. Drag a card onto the table, or pick one." size="3xs" color="secondary" />
      )}
      <div style={{ display: 'flex', gap: 4, maxWidth: '100%', overflowX: 'auto', padding: '6px 2px 2px' }}>
        {sorted.map((card) => (
          <button
            key={card.id}
            type="button"
            aria-pressed={card.id === pickedId}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              if (event.pointerType === 'mouse') event.preventDefault();
              const box = event.currentTarget.getBoundingClientRect();
              pressRef.current = {
                card,
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                grabX: Math.min(1, Math.max(0, (event.clientX - box.left) / Math.max(1, box.width))),
                grabY: Math.min(1, Math.max(0, (event.clientY - box.top) / Math.max(1, box.height))),
                dragged: false,
              };
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') setPickedId((current) => (current === card.id ? null : card.id));
            }}
            style={{
              flex: 'none',
              padding: 0,
              border: 'none',
              background: 'transparent',
              cursor: 'grab',
              touchAction: 'pan-x',
              opacity: dragged?.press.card.id === card.id ? 0.35 : 1,
              borderRadius: TRAY_CARD_WIDTH * CARD_CORNER_RATIO,
              outline: card.id === pickedId ? `2px solid ${palette.link}` : 'none',
              outlineOffset: 1,
              transform: card.id === pickedId ? 'translateY(-4px)' : undefined,
            }}
          >
            <PlayingCard face={faces[card.card] ?? 'unlocking'} width={TRAY_CARD_WIDTH} />
          </button>
        ))}
      </div>
      {dragged
        ? createPortal(
            <div
              aria-hidden
              style={{
                position: 'fixed',
                left: dragged.x - dragged.press.grabX * draggedWidth,
                top: dragged.y - dragged.press.grabY * draggedHeight,
                zIndex: UNDER_CURSOR_Z_INDEX,
                pointerEvents: 'none',
              }}
            >
              <PlayingCard face={faces[dragged.press.card.card] ?? 'unlocking'} width={draggedWidth} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
