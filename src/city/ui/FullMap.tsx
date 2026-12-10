import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useEffect, useRef, useState } from 'react';
import { ICON_SIZE } from '../../ui';
import type { GameContext } from '../core/types';
import { BOUNDS } from '../world/layout';
import { HUD_FONT, HUD_HEAD, useHudLook } from './styles';

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

const LEGEND = [
  { label: 'You', color: '#ffffff', shape: 'arrow' },
  { label: 'Players', color: '#ff4f8b', shape: 'dot' },
  { label: 'Cars', color: '#8a9199', shape: 'square' },
  { label: 'Weapons', color: '#2fd8ff', shape: 'ring' },
  { label: 'Stores and places', color: '#ffb000', shape: 'tile' },
  { label: 'Police', color: '#3d8bff', shape: 'dot' },
] as const;

export function FullMap({ ctx, compact }: { ctx: GameContext; compact: boolean }): React.ReactElement {
  const look = useHudLook();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(
    (() => {
      const width = Math.max(1, ctx.root.clientWidth);
      const height = Math.max(1, ctx.root.clientHeight);
      const narrow = height > width * 1.2;
      const me = ctx.player.state;
      const zoom = 2.2;
      const left = BOUNDS.minX - 20;
      const right = BOUNDS.maxX + 60;
      const top = BOUNDS.minZ - 20;
      const bottom = BOUNDS.maxZ + 20;
      const scale = Math.min(width / (right - left), height / (bottom - top)) * zoom;
      const keep = (value: number, low: number, high: number): number =>
        low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));
      return narrow
        ? {
            x: keep(me.x, left + width / 2 / scale, right - width / 2 / scale),
            z: keep(me.z, top + height / 2 / scale, bottom - height / 2 / scale),
            zoom,
            ratio: 1,
          }
        : { x: (BOUNDS.minX + BOUNDS.maxX) / 2 + 10, z: 0, zoom: 1, ratio: 1 };
    })(),
  );
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<number | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    let frame = 0;
    let drawnAt = 0;
    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw);
      if (now - drawnAt < 33) return;
      drawnAt = now;
      const canvas = canvasRef.current;
      const box = boxRef.current;
      if (canvas && box) {
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const width = Math.max(1, Math.round(box.clientWidth * ratio));
        const height = Math.max(1, Math.round(box.clientHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        viewRef.current.ratio = ratio;
        const context = canvas.getContext('2d');
        if (context) ctx.map.draw(context, 'full', viewRef.current);
      }
    };
    frame = requestAnimationFrame(draw);
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') ctx.map.store.set({ open: false });
    };
    window.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', escape);
    };
  }, [ctx]);

  const zoomBy = (factor: number): void => {
    const view = viewRef.current;
    view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
    setTick((value) => value + 1);
  };
  const spread = (): number | null => {
    const points = [...pointersRef.current.values()];
    const [first, second] = points;
    return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : null;
  };
  const close = (): void => {
    ctx.map.store.set({ open: false });
    if (!compact) ctx.input.lock();
  };

  return (
    <div
      role="dialog"
      aria-label="City map"
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#5f97c4',
        pointerEvents: 'auto',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        ref={boxRef}
        onWheel={(event) => {
          zoomBy(event.deltaY > 0 ? 0.88 : 1.14);
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          pinchRef.current = spread();
        }}
        onPointerMove={(event) => {
          const pointers = pointersRef.current;
          const last = pointers.get(event.pointerId);
          const box = boxRef.current;
          if (!last || !box) return;
          const view = viewRef.current;
          if (pointers.size >= 2) {
            pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const now = spread();
            const before = pinchRef.current;
            if (now && before) view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (view.zoom * now) / before));
            pinchRef.current = now;
            return;
          }
          const fit = Math.min(
            box.clientWidth / (BOUNDS.maxX + 60 - (BOUNDS.minX - 20)),
            box.clientHeight / (BOUNDS.maxZ - BOUNDS.minZ + 40),
          );
          const scale = fit * view.zoom;
          view.x -= (event.clientX - last.x) / scale;
          view.z -= (event.clientY - last.y) / scale;
          view.x = Math.min(BOUNDS.maxX + 60, Math.max(BOUNDS.minX - 20, view.x));
          view.z = Math.min(BOUNDS.maxZ + 20, Math.max(BOUNDS.minZ - 20, view.z));
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }}
        onPointerUp={(event) => {
          pointersRef.current.delete(event.pointerId);
          pinchRef.current = spread();
        }}
        onPointerCancel={(event) => {
          pointersRef.current.delete(event.pointerId);
          pinchRef.current = spread();
        }}
        style={{ position: 'relative', flex: 1, minHeight: 0, cursor: 'grab', touchAction: 'none' }}
      >
        <canvas
          ref={canvasRef}
          aria-label="Map of Sunset City"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
        />
      </div>
      <div style={{ position: 'absolute', top: compact ? 72 : 16, right: 16, display: 'flex', gap: 8 }}>
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          pill
          label="Zoom out"
          onPress={() => zoomBy(0.75)}
          style={{ backgroundColor: look.palette.bg }}
        />
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          pill
          label="Zoom in"
          onPress={() => zoomBy(1.33)}
          style={{ backgroundColor: look.palette.bg }}
        />
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          uniform
          pill
          accessibility={{ label: 'Close the map' }}
          onPress={close}
          style={{ backgroundColor: look.palette.bg }}
        >
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={look.palette.link} />
        </Button>
      </div>
      <div
        style={{
          position: 'absolute',
          left: 16,
          bottom: 16,
          padding: '10px 14px',
          borderRadius: 14,
          backgroundColor: look.palette.bg,
          border: `1px solid ${look.palette.border}`,
          display: 'flex',
          flexDirection: compact ? 'row' : 'column',
          flexWrap: 'wrap',
          gap: compact ? 10 : 6,
          maxWidth: 'calc(100% - 32px)',
          boxSizing: 'border-box',
        }}
      >
        {compact ? null : <span style={{ fontFamily: HUD_HEAD, fontSize: 15, color: look.palette.link }}>Sunset City</span>}
        {LEGEND.map((item) => (
          <span
            key={item.label}
            style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: HUD_FONT, fontSize: 13, color: look.palette.sub }}
          >
            <span
              style={{
                width: 12,
                height: 12,
                flex: 'none',
                borderRadius: item.shape === 'square' || item.shape === 'tile' ? 3 : 999,
                backgroundColor: item.shape === 'ring' ? 'transparent' : item.color,
                border: item.shape === 'ring' ? `3px solid ${item.color}` : item.shape === 'arrow' ? '2px solid #6b7280' : 'none',
                boxSizing: 'border-box',
              }}
            />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
