import { useText } from './language';
import { IconArrowUndoUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUndoUp';
import { IconEraser } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEraser';
import { IconPaintBucket } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPaintBucket';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconTrashCan } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTrashCan';
import { withAlpha } from '@stage-labs/kit/badge';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { HoverTip } from '../components/Tips';
import { ICON_SIZE, MOD_KEY } from '../ui';
import { ERASER, ERASER_SIZES, PALETTE, PAPER_H, PAPER_W, PEN_SIZES, colorOf, factor, type InkStore, type Tool, type WireOp } from './ink';
import { useLook } from './parts';

export interface Pen {
  tool: Tool;
  color: number;
  size: number;
}

const SMOOTHING: Record<string, number> = { mouse: 0.5, pen: 0.62, touch: 0.48 };
const MIN_STEP = 1.6;

function useStoreVersion(store: InkStore | null): number {
  const subscribe = useCallback((listener: () => void) => (store ? store.subscribe(listener) : () => undefined), [store]);
  return useSyncExternalStore(subscribe, () => store?.version ?? 0);
}

interface Live {
  pointer: number;
  id: number;
  c: number;
  w: number;
  sx: number;
  sy: number;
  lx: number;
  ly: number;
  px: number;
  py: number;
  p: number;
  t: number;
  kind: string;
}

export function Paper({
  store,
  drawing,
  pen,
  label,
  width,
  height,
  onDraw,
  frame,
}: {
  store: InkStore | null;
  drawing: boolean;
  pen: Pen;
  label: string;
  width: number;
  height: number;
  onDraw: (ops: WireOp[]) => void;
  frame?: string;
}): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef<Live | null>(null);
  const penSeenRef = useRef(Number.NEGATIVE_INFINITY);
  useStoreVersion(store);
  const synced = store?.synced === true;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !store) return;
    const canvas = store.canvas;
    host.prepend(canvas);
    return () => {
      if (canvas.parentElement === host) canvas.remove();
    };
  }, [store]);

  const scale = Math.min(width / PAPER_W, height / PAPER_H);
  const boxWidth = Math.max(0, Math.floor(PAPER_W * scale));
  const boxHeight = Math.max(0, Math.floor(PAPER_H * scale));

  const toPaper = (event: { clientX: number; clientY: number }): { x: number; y: number } => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { x: 0, y: 0 };
    return { x: ((event.clientX - rect.left) / rect.width) * PAPER_W, y: ((event.clientY - rect.top) / rect.height) * PAPER_H };
  };

  const drawOverlay = (x: number, y: number, live: Live | null): void => {
    const overlay = overlayRef.current;
    const ctx = overlay?.getContext('2d');
    if (!overlay || !ctx) return;
    ctx.clearRect(0, 0, PAPER_W, PAPER_H);
    if (live) {
      ctx.strokeStyle = colorOf(live.c);
      ctx.lineCap = 'round';
      ctx.lineWidth = live.w * factor(live.p);
      ctx.beginPath();
      ctx.moveTo((live.px + live.lx) / 2, (live.py + live.ly) / 2);
      ctx.lineTo(live.lx, live.ly);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    if (pen.tool !== 'fill' && x >= 0) {
      const radius = (pen.tool === 'eraser' ? (ERASER_SIZES[pen.size] ?? 36) : (PEN_SIZES[pen.size] ?? 12)) / 2;
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  };

  const clearOverlay = (): void => {
    overlayRef.current?.getContext('2d')?.clearRect(0, 0, PAPER_W, PAPER_H);
  };

  const pressureOf = (event: PointerEvent | React.PointerEvent, live: Live | null, x: number, y: number): number => {
    if (event.pointerType === 'pen' && event.pressure > 0) {
      const target = Math.max(0, Math.min(10, event.pressure * 12));
      return live ? live.p * 0.6 + target * 0.4 : target;
    }
    if (!live) return 7;
    const dt = Math.max(1, event.timeStamp - live.t);
    const speed = Math.hypot(x - live.lx, y - live.ly) / dt;
    const target = Math.max(4, Math.min(9, 9 - speed * 1.4));
    return live.p * 0.75 + target * 0.25;
  };

  const down = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!drawing || !store) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.pointerType === 'pen') penSeenRef.current = performance.now();
    if (event.pointerType === 'touch' && performance.now() - penSeenRef.current < 4000) return;
    if (liveRef.current) return;
    event.preventDefault();
    const { x, y } = toPaper(event);
    if (pen.tool === 'fill') {
      const fx = Math.max(0, Math.min(PAPER_W - 1, Math.floor(x)));
      const fy = Math.max(0, Math.min(PAPER_H - 1, Math.floor(y)));
      const spans = store.fillSpans(fx, fy, pen.color);
      if (spans !== false) onDraw([['f', pen.color, fx, fy, spans ?? '']]);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const id = store.nextStrokeId();
    const c = pen.tool === 'eraser' ? ERASER : pen.color;
    const w = pen.tool === 'eraser' ? (ERASER_SIZES[pen.size] ?? 36) : (PEN_SIZES[pen.size] ?? 12);
    const p = pressureOf(event, null, x, y);
    liveRef.current = { pointer: event.pointerId, id, c, w, sx: x, sy: y, lx: x, ly: y, px: x, py: y, p, t: event.timeStamp, kind: event.pointerType };
    onDraw([['s', id, c, w, Math.round(x), Math.round(y), Math.round(p)]]);
  };

  const move = (event: React.PointerEvent<HTMLDivElement>): void => {
    const live = liveRef.current;
    if (!live || live.pointer !== event.pointerId) {
      if (drawing && event.pointerType === 'mouse') {
        const { x, y } = toPaper(event);
        drawOverlay(x, y, null);
      }
      return;
    }
    const native = event.nativeEvent;
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const list: PointerEvent[] = events.length > 0 ? events : [native];
    const points: number[] = [];
    const alpha = SMOOTHING[live.kind] ?? 0.5;
    let rx = live.lx;
    let ry = live.ly;
    for (const item of list) {
      const raw = toPaper(item);
      rx = raw.x;
      ry = raw.y;
      live.sx += (raw.x - live.sx) * alpha;
      live.sy += (raw.y - live.sy) * alpha;
      if (Math.hypot(live.sx - live.lx, live.sy - live.ly) < MIN_STEP) continue;
      live.p = pressureOf(item, live, live.sx, live.sy);
      live.t = item.timeStamp;
      live.px = live.lx;
      live.py = live.ly;
      live.lx = live.sx;
      live.ly = live.sy;
      points.push(Math.round(live.sx), Math.round(live.sy), Math.round(live.p));
    }
    if (points.length > 0) onDraw([['p', live.id, ...points]]);
    drawOverlay(rx, ry, live);
  };

  const up = (event: React.PointerEvent<HTMLDivElement>): void => {
    const live = liveRef.current;
    if (!live || live.pointer !== event.pointerId) return;
    liveRef.current = null;
    const { x, y } = toPaper(event);
    const ops: WireOp[] = [];
    if (Math.hypot(x - live.lx, y - live.ly) >= 1) ops.push(['p', live.id, Math.round(x), Math.round(y), Math.round(live.p)]);
    ops.push(['e', live.id]);
    onDraw(ops);
    if (event.pointerType === 'mouse') drawOverlay(x, y, null);
    else clearOverlay();
  };

  return (
    <div style={{ width: boxWidth, height: boxHeight, position: 'relative', flex: 'none' }}>
      <div
        ref={hostRef}
        role="img"
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={(event) => {
          if (!liveRef.current && event.pointerType === 'mouse') clearOverlay();
        }}
        onContextMenu={(event) => {
          if (drawing) event.preventDefault();
        }}
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: frame ? 10 : 16,
          overflow: 'hidden',
          backgroundColor: '#ffffff',
          border: frame ? `2px solid ${frame}` : `1px solid ${look.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)'}`,
          touchAction: drawing ? 'none' : 'auto',
          cursor: drawing ? (pen.tool === 'fill' ? 'cell' : 'none') : 'default',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      >
        {drawing ? (
          <canvas
            ref={overlayRef}
            width={PAPER_W}
            height={PAPER_H}
            aria-hidden
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          />
        ) : null}
        {synced ? null : (
          <div
            role="status"
            aria-label={translate('Loading the drawing')}
            className="pg-skeleton"
            style={{ position: 'absolute', inset: 0, backgroundColor: withAlpha('#c8ccd4', 0.35) }}
          />
        )}
      </div>
    </div>
  );
}

function ToolButton({
  label,
  shortcut,
  icon,
  active,
  disabled = false,
  size,
  onPress,
}: {
  label: string;
  shortcut?: string;
  icon: typeof IconPencil;
  active: boolean;
  disabled?: boolean;
  size: number;
  onPress: () => void;
}): React.ReactElement {
  const look = useLook();
  return (
    <HoverTip label={label} shortcut={shortcut}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        className="cq-press"
        onClick={onPress}
        style={{
          width: size,
          height: size,
          flex: 'none',
          borderRadius: 12,
          border: 'none',
          backgroundColor: active ? look.text : withAlpha(look.text, 0.06),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.4 : 1,
          padding: 0,
        }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={active ? look.bg : look.text} />
      </button>
    </HoverTip>
  );
}

export type ToolbarLayout = 'row' | 'stack' | 'rail';

const TOOL_KEYS = new Set(['b', 'p', 'e', 'f', 'g', '1', '2', '3', '4']);

export function railWidth(height: number): number {
  const { swatch, button } = railSizes(height);
  return swatch * 2 + 4 + button * 2 + 16;
}

function railSizes(height: number): { swatch: number; button: number } {
  return { swatch: Math.max(18, Math.min(26, Math.floor((height - 6 * 4) / 7))), button: Math.max(32, Math.min(40, Math.floor((height - 4 * 4 - 9) / 5))) };
}

export function Toolbar({
  pen,
  store,
  layout,
  height = 0,
  width = 360,
  onPen,
  onDraw,
}: {
  pen: Pen;
  store: InkStore | null;
  layout: ToolbarLayout;
  height?: number;
  width?: number;
  onPen: (pen: Pen) => void;
  onDraw: (ops: WireOp[]) => void;
}): React.ReactElement {
  const translate = useText();
  const look = useLook();
  useStoreVersion(store);
  const canUndo = store !== null && store.ops.length > 0;
  const blank = store === null || store.isBlank();
  const undo = useCallback((): void => {
    if (store && store.ops.length > 0) onDraw([['u']]);
  }, [onDraw, store]);
  const clear = useCallback((): void => {
    if (store && !store.isBlank()) onDraw([['x']]);
  }, [onDraw, store]);
  useEffect(() => {
    const key = (event: KeyboardEvent): void => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const lower = event.key.toLowerCase();
      const mod = event.metaKey || event.ctrlKey;
      const handled = mod ? lower === 'z' && !event.altKey && !event.shiftKey : !event.altKey && TOOL_KEYS.has(lower);
      if (!handled) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (mod) undo();
      else if (lower === 'b' || lower === 'p') onPen({ ...pen, tool: 'pen' });
      else if (lower === 'e') onPen({ ...pen, tool: 'eraser' });
      else if (lower === 'f' || lower === 'g') onPen({ ...pen, tool: 'fill' });
      else onPen({ ...pen, size: Number(lower) - 1 });
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
    };
  }, [onPen, pen, undo]);
  const rail = layout === 'rail';
  const compact = layout === 'stack';
  const railSize = railSizes(height);
  const swatch = rail ? railSize.swatch : compact ? 28 : 24;
  const button = rail ? railSize.button : compact ? Math.max(30, Math.min(36, Math.floor((width - 24) / 9))) : 40;
  const colors = (
    <div role="radiogroup" aria-label={translate('Colors')} style={{ display: 'grid', gridTemplateColumns: `repeat(${rail ? 2 : 7}, ${swatch}px)`, gap: rail ? 4 : compact ? 6 : 5, flex: 'none' }}>
      {PALETTE.map((color, index) => {
        const selected = pen.color === index && pen.tool !== 'eraser';
        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${translate('Color')} ${index + 1}`}
            className="cq-press"
            onClick={() => {
              onPen({ ...pen, color: index, tool: pen.tool === 'eraser' ? 'pen' : pen.tool });
            }}
            style={{
              width: swatch,
              height: swatch,
              padding: 0,
              borderRadius: 999,
              cursor: 'pointer',
              backgroundColor: color,
              border: `1px solid ${color === '#ffffff' ? withAlpha(look.text, 0.25) : 'transparent'}`,
              outline: selected ? `2px solid ${look.text}` : 'none',
              outlineOffset: 2,
            }}
          />
        );
      })}
    </div>
  );
  const sizes = (
    <div role="radiogroup" aria-label={translate('Brush size')} style={{ display: 'flex', flexDirection: rail ? 'column' : 'row', gap: rail ? 4 : compact ? 2 : 4, flex: 'none' }}>
      {PEN_SIZES.map((value, index) => {
        const selected = pen.size === index;
        const dot = [6, 10, 16, 22][index] ?? 10;
        return (
          <HoverTip key={value} label={`${translate('Size')} ${index + 1}`} shortcut={String(index + 1)}>
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${translate('Brush size')} ${index + 1}`}
              className="cq-press"
              onClick={() => {
                onPen({ ...pen, size: index });
              }}
              style={{
                width: button,
                height: button,
                padding: 0,
                borderRadius: 12,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: selected ? withAlpha(look.text, 0.12) : 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span
                style={{
                  width: dot,
                  height: dot,
                  borderRadius: 999,
                  backgroundColor: pen.tool === 'eraser' ? withAlpha(look.text, 0.35) : colorOf(pen.color),
                  boxSizing: 'border-box',
                  border: `1px solid ${withAlpha(look.text, 0.35)}`,
                }}
              />
            </button>
          </HoverTip>
        );
      })}
    </div>
  );
  const tools = (
    <div style={{ display: 'flex', flexDirection: rail ? 'column' : 'row', gap: rail ? 4 : compact ? 2 : 6, alignItems: 'center', flex: 'none' }}>
      <ToolButton size={button} label={translate('Pencil')} shortcut="B" icon={IconPencil} active={pen.tool === 'pen'} onPress={() => onPen({ ...pen, tool: 'pen' })} />
      <ToolButton size={button} label={translate('Eraser')} shortcut="E" icon={IconEraser} active={pen.tool === 'eraser'} onPress={() => onPen({ ...pen, tool: 'eraser' })} />
      <ToolButton size={button} label={translate('Fill')} shortcut="F" icon={IconPaintBucket} active={pen.tool === 'fill'} onPress={() => onPen({ ...pen, tool: 'fill' })} />
      <span style={rail ? { width: 24, height: 1, backgroundColor: look.border, margin: '0' } : { width: 1, height: 24, backgroundColor: look.border, margin: '0 2px' }} />
      <ToolButton size={button} label={translate('Undo')} shortcut={`${MOD_KEY} Z`} icon={IconArrowUndoUp} active={false} disabled={!canUndo} onPress={undo} />
      <ToolButton size={button} label={translate('Clear the drawing')} icon={IconTrashCan} active={false} disabled={blank} onPress={clear} />
    </div>
  );
  if (rail) {
    return (
      <div role="toolbar" aria-label={translate('Drawing tools')} aria-orientation="vertical" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
        {colors}
        {tools}
        {sizes}
      </div>
    );
  }
  if (compact) {
    return (
      <div role="toolbar" aria-label={translate('Drawing tools')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flex: 'none' }}>
        {colors}
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'nowrap', justifyContent: 'center' }}>
          {sizes}
          {tools}
        </div>
      </div>
    );
  }
  return (
    <div role="toolbar" aria-label={translate('Drawing tools')} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center', flex: 'none' }}>
      {colors}
      {sizes}
      {tools}
    </div>
  );
}
