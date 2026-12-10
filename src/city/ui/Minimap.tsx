import { useEffect, useRef } from 'react';
import type { GameContext } from '../core/types';
import { useStore } from '../core/store';
import { hpColor, useHudLook, usePortrait, useShortFrame } from './styles';

const DRAW_EVERY_MS = 30;

export function Minimap({ ctx, compact }: { ctx: GameContext; compact: boolean }): React.ReactElement {
  const look = useHudLook();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hp = useStore(ctx.hudState, (state) => state.hp);
  const armor = useStore(ctx.hudState, (state) => state.armor);
  const short = useShortFrame(ctx.root);
  const portrait = usePortrait(ctx.root);
  const size = compact ? (short ? 96 : portrait ? 112 : 128) : 176;
  const ratio = Math.min(3, Math.max(1, Math.ceil(window.devicePixelRatio || 1)));

  useEffect(() => {
    let frame = 0;
    let drawnAt = 0;
    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw);
      if (now - drawnAt < DRAW_EVERY_MS) return;
      drawnAt = now;
      const context = canvasRef.current?.getContext('2d');
      if (context) ctx.map.draw(context, 'mini');
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [ctx]);

  const bar = (value: number, color: string, label: string): React.ReactElement => (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      style={{ flex: 1, height: 6, borderRadius: 999, backgroundColor: 'rgba(12, 14, 20, 0.55)', overflow: 'hidden' }}
    >
      <div
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          height: '100%',
          borderRadius: 999,
          backgroundColor: color,
          transition: 'width 160ms',
        }}
      />
    </div>
  );

  return (
    <div
      style={{
        position: 'absolute',
        left: 16,
        ...(compact ? { top: 72 } : { bottom: 16 }),
        width: size,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <canvas
        ref={canvasRef}
        width={size * ratio}
        height={size * ratio}
        aria-label="Map"
        role="button"
        tabIndex={-1}
        onClick={() => {
          ctx.map.store.set({ open: true });
        }}
        style={{
          width: size,
          height: size,
          borderRadius: 999,
          border: `3px solid ${look.palette.bg}`,
          cursor: 'pointer',
          boxSizing: 'border-box',
        }}
      />
      <div style={{ display: 'flex', gap: 4, padding: '0 6px' }}>
        {bar(hp, hpColor(hp), 'Health')}
        {armor > 0 ? bar(armor, '#4f8dff', 'Armor') : null}
      </div>
    </div>
  );
}
