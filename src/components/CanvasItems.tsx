import { IconFlashcards } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlashcards';
import { IconImages1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconImages1';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconTrashCan } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTrashCan';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { Fragment, memo, useEffect, useRef, useState } from 'react';
import { MAX_SPINNER_ENTRY_LENGTH, MAX_TEXT_ITEM_LENGTH, type CanvasItem, type DeckItem, type Stroke } from '../board';
import { cardInDeal, type DeckView } from '../deckEngine';
import type { RollView } from '../rollEngine';
import { isOnPile, scaledItemSize, type ItemPatch } from '../items';
import { CURSOR_COLORS } from '../presence';
import { ICON_SIZE } from '../ui';
import { DeckPanel, type Person } from './DeckPanel';
import { PlayingCard } from './PlayingCard';
import { Coin, Die, RollCaption, Spinner } from './Rollers';
import { TimerTile } from './TimerTile';
import { StrokeLayer } from './StrokeLayer';
import { HoverTip } from './Tips';
import { VideoTile } from './VideoTile';

const DRAG_START_DISTANCE_PX = 3;
const RESIZE_HIT_SIZE_PX = 32;
const RESIZE_DOT_SIZE_PX = 12;
const MIN_RESIZE_FACTOR = 0.05;
const TEXT_FONT_RATIO = 0.75;
const STICKER_FONT_RATIO = 0.8;
const IMAGE_RADIUS = 8;
const TEXT_SIZE_STEP = 1.25;
const SWATCH_SIZE = 24;

export interface CanvasItemHandlers {
  onSelectItem: (itemId: string | null) => void;
  onEditItem: (itemId: string) => void;
  onFinishEditingItem: (itemId: string, text: string) => void;
  onUpdateItem: (itemId: string, patch: ItemPatch) => void;
  onRaiseItem: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onVideoPlayback: (itemId: string, playing: boolean, position: number) => void;
  onShuffleDeck: (deckId: string) => void;
  onDealRound: (deckId: string) => void;
  onRemoveDeck: (deckId: string) => void;
  onMoveDeck: (deckId: string, x: number, y: number) => void;
  onRollItem: (itemId: string) => void;
  onSetTimer: (itemId: string, time: { running?: boolean; remaining?: number; duration?: number }) => void;
  onFinishEditingChoices: (itemId: string, entries: string[]) => void;
  onQueueVideo: (itemId: string, link: string) => boolean;
  onUnqueueVideo: (itemId: string, index: number) => void;
  onPlayNextVideo: (itemId: string, afterVideoId: string) => void;
}

export interface DeckTable {
  rollersDrawnIn3d: boolean;
  rolls: Record<string, RollView>;
  view: DeckView | null;
  people: Record<string, Person>;
  mySessionId: string;
}

export interface CanvasItemsProps extends CanvasItemHandlers {
  strokes: Stroke[];
  table: DeckTable;
  items: CanvasItem[];
  assetUrls: Record<string, string | null>;
  zoom: number;
  interactive: boolean;
  accentColor: string;
  selectedItemId: string | null;
  editingItemId: string | null;
}

interface TextEditorProps {
  initialText: string;
  onChange: (text: string) => void;
  onDone: (text: string) => void;
}

function TextEditor({ initialText, onChange, onDone }: TextEditorProps): React.ReactElement {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const initialTextRef = useRef(initialText);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.textContent = initialTextRef.current;
    editor.focus();
    const selection = window.getSelection();
    selection?.selectAllChildren(editor);
    selection?.collapseToEnd();
  }, []);

  return (
    <div
      ref={editorRef}
      className="pg-text-editor"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label="Text"
      data-placeholder="Type something"
      onInput={(event) => {
        onChange(event.currentTarget.innerText.slice(0, MAX_TEXT_ITEM_LENGTH));
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.blur();
      }}
      onBlur={(event) => {
        onDone(event.currentTarget.innerText.slice(0, MAX_TEXT_ITEM_LENGTH).trimEnd());
      }}
    />
  );
}

interface ItemFrameProps extends CanvasItemHandlers {
  item: CanvasItem;
  assetUrl: string | null | undefined;
  zoom: number;
  interactive: boolean;
  accentColor: string;
  selected: boolean;
  editing: boolean;
  table: DeckTable;
}

const ItemFrame = memo(function ItemFrame({
  item,
  table,
  assetUrl,
  zoom,
  interactive,
  accentColor,
  selected,
  editing,
  onSelectItem,
  onEditItem,
  onFinishEditingItem,
  onUpdateItem,
  onRaiseItem,
  onRemoveItem,
  onVideoPlayback,
  onMoveDeck,
  onRollItem,
  onSetTimer,
  onFinishEditingChoices,
  onQueueVideo,
  onUnqueueVideo,
  onPlayNextVideo,
}: ItemFrameProps): React.ReactElement {
  const palette = useKitPalette();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; itemX: number; itemY: number; moved: boolean } | null>(null);
  const resizeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    widthPx: number;
    heightPx: number;
    item: CanvasItem;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (editing) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      itemX: item.x,
      itemY: item.y,
      moved: false,
    };
    onSelectItem(item.id);
    if (item.kind === 'card') onRaiseItem(item.id);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_START_DISTANCE_PX) return;
    drag.moved = true;
    setDragging(true);
    const x = Math.round(drag.itemX + deltaX / zoom);
    const y = Math.round(drag.itemY + deltaY / zoom);
    if (item.kind === 'deck') onMoveDeck(item.id, x, y);
    else onUpdateItem(item.id, { x, y });
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    setDragging(false);
  };

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>): void => {
    const box = frameRef.current?.getBoundingClientRect();
    if (event.button !== 0 || !box) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      widthPx: Math.max(1, box.width),
      heightPx: Math.max(1, box.height),
      item,
    };
  };

  const handleResizeMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    const factor = Math.max(
      MIN_RESIZE_FACTOR,
      (resize.widthPx + event.clientX - resize.startX) / resize.widthPx,
      (resize.heightPx + event.clientY - resize.startY) / resize.heightPx,
    );
    onUpdateItem(item.id, scaledItemSize(resize.item, factor));
  };

  const handleResizeEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (resizeRef.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    resizeRef.current = null;
  };

  const stopPointerDown = (event: React.PointerEvent): void => {
    event.stopPropagation();
  };

  let content: React.ReactNode;
  if (item.kind === 'image') {
    const imageBox = { display: 'block', width: '100%', height: '100%', borderRadius: IMAGE_RADIUS } as const;
    if (assetUrl) content = <img src={assetUrl} alt="" draggable={false} style={{ ...imageBox, pointerEvents: 'none' }} />;
    else if (assetUrl === null) {
      content = (
        <div
          title="This image is no longer available"
          style={{ ...imageBox, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: palette.border }}
        >
          <Glyph icon={IconImages1} size={ICON_SIZE} color={palette.sub} />
        </div>
      );
    } else content = <div className="pg-skeleton" style={{ ...imageBox, backgroundColor: palette.border }} />;
  } else if (item.kind === 'sticker') {
    content = (
      <div style={{ width: '100%', fontSize: item.height * STICKER_FONT_RATIO, lineHeight: `${item.height}px`, textAlign: 'center' }}>
        {item.emoji}
      </div>
    );
  } else if (item.kind === 'text') {
    content = (
      <div
        style={{
          minWidth: item.height / 2,
          fontFamily: fontName.sans,
          fontSize: item.height * TEXT_FONT_RATIO,
          lineHeight: `${item.height}px`,
          color: item.color,
          whiteSpace: 'pre',
        }}
      >
        {editing ? (
          <TextEditor
            initialText={item.text}
            onChange={(text) => {
              onUpdateItem(item.id, { text });
            }}
            onDone={(text) => {
              onFinishEditingItem(item.id, text);
            }}
          />
        ) : (
          item.text
        )}
      </div>
    );
  } else if (item.kind === 'video') {
    content = (
      <VideoTile
        item={item}
        zoom={zoom}
        onPlayback={onVideoPlayback}
        onRemove={onRemoveItem}
        onQueueVideo={onQueueVideo}
        onUnqueueVideo={onUnqueueVideo}
        onPlayNext={onPlayNextVideo}
        onResize={onUpdateItem}
      />
    );
  } else if (item.kind === 'deck') {
    content = (
      <div
        aria-label="Deck of cards"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 14,
          border: `2px dashed ${palette.border}`,
        }}
      >
        <Glyph icon={IconFlashcards} size={ICON_SIZE} color={palette.sub} />
      </div>
    );
  } else if (item.kind === 'card') {
    content = <PlayingCard face={item.faceUp ? (table.view?.faces[item.card] ?? 'unlocking') : 'back'} width={item.width} />;
  } else if (item.kind === 'timer') {
    content = <TimerTile item={item} onSetTimer={onSetTimer} />;
  } else {
    const roll = table.rolls[item.id];
    const waitingFor = roll && roll.value === null && !roll.invalid ? roll.waitingFor : null;
    const waitingName =
      waitingFor === null ? null : waitingFor === table.mySessionId ? 'you' : (table.people[waitingFor]?.name ?? 'someone who left');
    const winner =
      item.kind === 'spinner' && roll && roll.value !== null && roll.sides === item.entries.length ? item.entries[roll.value] : null;
    content = (
      <>
        {item.kind === 'die' ? <Die roll={roll} size={item.width} drawnIn3d={table.rollersDrawnIn3d} /> : null}
        {item.kind === 'coin' ? <Coin roll={roll} size={item.width} drawnIn3d={table.rollersDrawnIn3d} /> : null}
        {item.kind === 'spinner' ? <Spinner roll={roll} size={item.width} entries={item.entries} /> : null}
        {item.kind === 'spinner' && editing ? (
          <div
            style={{
              position: 'absolute',
              inset: '15%',
              padding: 8,
              overflow: 'auto',
              borderRadius: 12,
              backgroundColor: palette.bg,
              border: `1px solid ${palette.border}`,
              color: palette.link,
              fontFamily: fontName.sans,
              fontSize: 14,
              lineHeight: '20px',
            }}
          >
            <TextEditor
              initialText={item.entries.join('\n')}
              onChange={() => undefined}
              onDone={(text) => {
                onFinishEditingChoices(
                  item.id,
                  text
                    .split('\n')
                    .map((line) => line.trim().slice(0, MAX_SPINNER_ENTRY_LENGTH))
                    .filter(Boolean),
                );
              }}
            />
          </div>
        ) : (
          <RollCaption roll={roll} waitingName={waitingName} result={winner} zoom={zoom} />
        )}
      </>
    );
  }

  const isCardGame = item.kind === 'deck' || item.kind === 'card';
  const isRoller = item.kind === 'die' || item.kind === 'coin' || item.kind === 'spinner';
  const cardsReady = table.view?.ready === true && item.kind === 'card' && table.view.deckId === item.deckId;
  const canTake = cardsReady && table.view?.lockers.includes(table.mySessionId) === true;
  const showsToolbar = selected && !editing && item.kind !== 'video' && !isCardGame;
  const resizeHitSize = RESIZE_HIT_SIZE_PX / zoom;
  const resizeDotSize = RESIZE_DOT_SIZE_PX / zoom;

  return (
    <div
      ref={frameRef}
      data-item-kind={item.kind}
      data-item-id={item.id}
      style={{
        position: 'absolute',
        left: item.x,
        top: item.y,
        width: item.kind === 'text' ? 'max-content' : item.width,
        height: item.kind === 'text' ? undefined : item.height,
        pointerEvents: interactive ? 'auto' : 'none',
        cursor: editing ? 'text' : dragging ? 'grabbing' : 'grab',
        userSelect: editing ? 'text' : 'none',
        WebkitUserSelect: editing ? 'text' : 'none',
        outline: selected ? `${2 / zoom}px solid ${accentColor}` : undefined,
        outlineOffset: 2 / zoom,
        borderRadius: IMAGE_RADIUS,
        transition: dragging ? undefined : 'left 80ms linear, top 80ms linear',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onDoubleClick={() => {
        if (item.kind === 'text') onEditItem(item.id);
        else if (isRoller && !editing) onRollItem(item.id);
      }}
    >
      {content}

      {showsToolbar ? (
        <div
          onPointerDown={stopPointerDown}
          style={{
            position: 'absolute',
            left: 0,
            bottom: '100%',
            paddingBottom: 8,
            transform: `scale(${1 / zoom})`,
            transformOrigin: 'bottom left',
            cursor: 'default',
          }}
        >
          <Row
            align="center"
            gap={2}
            padding={{ x: 6, y: 4 }}
            style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 999 }}
          >
            {isRoller ? (
              <Button
                size="sm"
                variant="primary"
                pill
                label={item.kind === 'coin' ? 'Flip' : item.kind === 'spinner' ? 'Spin' : 'Roll'}
                accessibility={{
                  label: item.kind === 'coin' ? 'Flip the coin' : item.kind === 'spinner' ? 'Spin the wheel' : 'Roll the die',
                }}
                onPress={() => {
                  onRollItem(item.id);
                }}
              />
            ) : null}
            {item.kind === 'spinner' ? (
              <HoverTip label="Edit the choices, one per line">
                <Button
                  size="sm"
                  variant="ghost"
                  color="secondary"
                  uniform
                  pill
                  accessibility={{ label: 'Edit the choices' }}
                  onPress={() => {
                    onEditItem(item.id);
                  }}
                >
                  <Glyph icon={IconPencil} size={ICON_SIZE} color={palette.link} />
                </Button>
              </HoverTip>
            ) : null}
            {item.kind === 'text' ? (
              <>
                <HoverTip label="Edit text">
                  <Button
                    size="sm"
                    variant="ghost"
                    color="secondary"
                    uniform
                    pill
                    accessibility={{ label: 'Edit text' }}
                    onPress={() => {
                      onEditItem(item.id);
                    }}
                  >
                    <Glyph icon={IconPencil} size={ICON_SIZE} color={palette.link} />
                  </Button>
                </HoverTip>
                <HoverTip label="Smaller text">
                  <Button
                    size="sm"
                    variant="ghost"
                    color="secondary"
                    pill
                    label="A-"
                    accessibility={{ label: 'Smaller text' }}
                    onPress={() => {
                      onUpdateItem(item.id, scaledItemSize(item, 1 / TEXT_SIZE_STEP));
                    }}
                  />
                </HoverTip>
                <HoverTip label="Bigger text">
                  <Button
                    size="sm"
                    variant="ghost"
                    color="secondary"
                    pill
                    label="A+"
                    accessibility={{ label: 'Bigger text' }}
                    onPress={() => {
                      onUpdateItem(item.id, scaledItemSize(item, TEXT_SIZE_STEP));
                    }}
                  />
                </HoverTip>
                {CURSOR_COLORS.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Text color ${swatch}`}
                    aria-pressed={swatch === item.color}
                    onClick={() => {
                      onUpdateItem(item.id, { color: swatch });
                    }}
                    style={{
                      width: SWATCH_SIZE,
                      height: SWATCH_SIZE,
                      flex: 'none',
                      padding: 0,
                      borderRadius: 999,
                      cursor: 'pointer',
                      backgroundColor: swatch,
                      border: swatch === item.color ? `2px solid ${palette.link}` : 'none',
                    }}
                  />
                ))}
              </>
            ) : null}
            <HoverTip label="Delete" shortcut="Del">
              <Button
                size="sm"
                variant="ghost"
                color="danger"
                uniform
                pill
                accessibility={{ label: 'Remove from playground' }}
                onPress={() => {
                  onRemoveItem(item.id);
                }}
              >
                <Glyph icon={IconTrashCan} size={ICON_SIZE} color={palette.danger} />
              </Button>
            </HoverTip>
          </Row>
        </div>
      ) : null}

      {selected && item.kind === 'card' ? (
        <div
          onPointerDown={stopPointerDown}
          style={{
            position: 'absolute',
            left: 0,
            bottom: '100%',
            paddingBottom: 8,
            transform: `scale(${1 / zoom})`,
            transformOrigin: 'bottom left',
            cursor: 'default',
          }}
        >
          <Row
            align="center"
            gap={4}
            padding={{ x: 6, y: 4 }}
            style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 999 }}
          >
            <Button
              size="sm"
              variant="primary"
              pill
              label="Take"
              disabled={!canTake}
              accessibility={{ label: 'Take this card into your hand' }}
              onPress={() => {
                onUpdateItem(item.id, { holder: table.mySessionId, opener: table.mySessionId, faceUp: false });
                onSelectItem(null);
              }}
            />
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              pill
              label={item.faceUp ? 'Turn face down' : 'Turn face up'}
              disabled={!cardsReady}
              onPress={() => {
                onUpdateItem(item.id, { faceUp: !item.faceUp });
              }}
            />
          </Row>
        </div>
      ) : null}

      {selected && !editing && !isCardGame && item.kind !== 'timer' ? (
        <div
          title="Drag to resize"
          onPointerDown={handleResizeStart}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeEnd}
          onPointerCancel={handleResizeEnd}
          style={{
            position: 'absolute',
            right: -resizeHitSize / 2,
            bottom: -resizeHitSize / 2,
            width: resizeHitSize,
            height: resizeHitSize,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'nwse-resize',
          }}
        >
          <div
            style={{
              width: resizeDotSize,
              height: resizeDotSize,
              borderRadius: 999,
              backgroundColor: accentColor,
              border: `${2 / zoom}px solid ${palette.bg}`,
            }}
          />
        </div>
      ) : null}
    </div>
  );
});

const DECK_MENU_WIDTH = 260;
const DECK_MENU_GAP = 8;

interface DeckMenuProps {
  deck: DeckItem;
  zoom: number;
  interactive: boolean;
  onMoveDeck: (deckId: string, x: number, y: number) => void;
  onSelectItem: (itemId: string | null) => void;
  children: React.ReactNode;
}

function DeckMenu({ deck, zoom, interactive, onMoveDeck, onSelectItem, children }: DeckMenuProps): React.ReactElement {
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; deckX: number; deckY: number } | null>(null);
  return (
    <div
      data-deck-menu=""
      style={{
        position: 'absolute',
        left: deck.x + deck.width + DECK_MENU_GAP / zoom,
        top: deck.y,
        width: DECK_MENU_WIDTH,
        transform: `scale(${1 / zoom})`,
        transformOrigin: 'top left',
        pointerEvents: interactive ? 'auto' : 'none',
        cursor: 'grab',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, deckX: deck.x, deckY: deck.y };
        onSelectItem(deck.id);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (drag?.pointerId !== event.pointerId) return;
        const deltaX = event.clientX - drag.startX;
        const deltaY = event.clientY - drag.startY;
        if (Math.hypot(deltaX, deltaY) < DRAG_START_DISTANCE_PX) return;
        onMoveDeck(deck.id, Math.round(drag.deckX + deltaX / zoom), Math.round(drag.deckY + deltaY / zoom));
      }}
      onPointerUp={(event) => {
        if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
      }}
      onPointerCancel={(event) => {
        if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
      }}
    >
      {children}
    </div>
  );
}

function layerStrokes(items: readonly CanvasItem[], strokes: readonly Stroke[]): { under: Stroke[][]; above: Stroke[] } {
  const byDepth = [...strokes].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  let placed = 0;
  const under = items.map((item) => {
    const start = placed;
    while (placed < byDepth.length && (byDepth[placed]?.z ?? 0) < item.z) placed += 1;
    return byDepth.slice(start, placed);
  });
  return { under, above: byDepth.slice(placed) };
}

export function CanvasItems({
  items,
  assetUrls,
  zoom,
  interactive,
  accentColor,
  selectedItemId,
  editingItemId,
  table,
  strokes,
  ...handlers
}: CanvasItemsProps): React.ReactElement {
  const dealId = table.view?.dealId ?? '';
  const cards = items.filter((item) => item.kind === 'card').map((card) => cardInDeal(card, dealId));
  const cardById = new Map(cards.map((card) => [card.id, card]));

  const selected = items.find((item) => item.id === selectedItemId);
  const openDeck =
    items.find(
      (item): item is DeckItem =>
        item.kind === 'deck' &&
        (item.id === selected?.id || (selected?.kind === 'card' && selected.deckId === item.id && isOnPile(selected, item))),
    ) ?? null;
  const visibleItems = items
    .map((placed) => cardById.get(placed.id) ?? placed)
    .filter((item) => (item.kind !== 'card' || !item.holder) && (item.kind !== 'video' || item.stage !== true));
  const layers = layerStrokes(visibleItems, strokes);

  return (
    <>
      {visibleItems.map((item, index) => (
        <Fragment key={item.id}>
          {layers.under[index]?.length ? <StrokeLayer strokes={layers.under[index]} /> : null}
          <ItemFrame
            item={item}
            table={table}
            assetUrl={item.kind === 'image' ? assetUrls[item.assetId] : undefined}
            zoom={zoom}
            interactive={interactive}
            accentColor={accentColor}
            selected={selectedItemId === item.id}
            editing={editingItemId === item.id}
            {...handlers}
          />
        </Fragment>
      ))}
      <StrokeLayer strokes={layers.above} />
      {openDeck ? (
        <DeckMenu
          deck={openDeck}
          zoom={zoom}
          interactive={interactive}
          onMoveDeck={handlers.onMoveDeck}
          onSelectItem={handlers.onSelectItem}
        >
          <DeckPanel
            deckId={openDeck.id}
            view={table.view?.deckId === openDeck.id ? table.view : null}
            cards={cards.filter((card) => card.deckId === openDeck.id)}
            people={table.people}
            mySessionId={table.mySessionId}
            onShuffle={handlers.onShuffleDeck}
            onDealRound={handlers.onDealRound}
            onRemove={handlers.onRemoveDeck}
          />
        </DeckMenu>
      ) : null}
    </>
  );
}
