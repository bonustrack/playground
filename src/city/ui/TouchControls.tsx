import { Button } from '@stage-labs/kit/react-native/button';
import { useRef, useState } from 'react';
import { useStore } from '../core/store';
import type { GameContext, InteractionConfirm, TouchButton } from '../core/types';
import type { HudStores } from '../core/hud';
import { HUD_FONT, HUD_HEAD, useHudLook, useShortFrame } from './styles';

const STICK_SIZE = 128;
const KNOB_SIZE = 48;
const STICK_REACH = 36;
const SPRINT_REACH = 1.45;

const SOLID = new Set(['fire', 'interact']);

function tint(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const value = Number.parseInt(color.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

interface Slot extends TouchButton {
  shown: boolean;
}

export function TouchControls({ ctx, stores }: { ctx: GameContext; stores: HudStores }): React.ReactElement {
  const stickRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const feature = useStore(stores.touch);
  const short = useShortFrame(ctx.root);
  const scale = short ? 0.8 : 1;
  const stickSize = short ? 112 : STICK_SIZE;
  const prompt = useStore(ctx.hudState, (state) => state.prompt);
  const inCar = useStore(ctx.hudState, (state) => state.inCar);
  const look = useHudLook();
  const [asked, setConfirming] = useState<InteractionConfirm | null>(null);
  const confirming = asked && asked.title === prompt?.confirm?.title ? asked : null;

  const release = (): void => {
    stickRef.current = null;
    ctx.input.setStick(0, 0);
    ctx.input.setTouch('sprint', false);
    setStick({ x: 0, y: 0 });
  };

  const fire = feature.find((button) => button.id === 'fire');
  const extras = feature.filter((button) => button.id !== 'fire');
  const slots: Slot[] = [
    ...extras.map((button) => ({ ...button, shown: true })),
    {
      id: 'interact',
      label: prompt?.touchLabel ?? (inCar ? 'Exit' : 'Car'),
      action: 'interact',
      color: '#14c3b0',
      size: 56,
      shown: prompt !== null,
    },
    { id: 'jump', label: inCar ? 'Brake' : 'Jump', action: inCar ? 'brake' : 'jump', color: '#ffb000', size: 72, hold: true, shown: true },
    fire ? { ...fire, shown: true } : { id: 'fire', label: 'Fire', action: 'fire', color: '#ff4f8b', size: 88, shown: false },
  ];
  const columns = short ? 3 : 2;
  while (slots.length % columns !== 0)
    slots.unshift({ id: `spacer-${slots.length}`, label: '', action: '', color: 'transparent', size: 48, shown: false });

  return (
    <>
      <div
        aria-label="Move"
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          event.currentTarget.setPointerCapture(event.pointerId);
          stickRef.current = { pointerId: event.pointerId, x: box.left + box.width / 2, y: box.top + box.height / 2 };
        }}
        onPointerMove={(event) => {
          const origin = stickRef.current;
          if (origin?.pointerId !== event.pointerId) return;
          const dx = (event.clientX - origin.x) / 48;
          const dy = (event.clientY - origin.y) / 48;
          const reach = Math.hypot(dx, dy);
          const length = Math.max(1, reach);
          ctx.input.setStick(-dy / length, dx / length);
          ctx.input.setTouch('sprint', reach > SPRINT_REACH);
          setStick({ x: (dx / length) * STICK_REACH, y: (dy / length) * STICK_REACH });
        }}
        onPointerUp={release}
        onPointerCancel={release}
        style={{
          position: 'absolute',
          left: short ? 20 : 24,
          bottom: short ? 16 : 24,
          width: stickSize,
          height: stickSize,
          borderRadius: 999,
          backgroundColor: 'rgba(12, 14, 20, 0.34)',
          border: '2px solid rgba(255, 255, 255, 0.6)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          touchAction: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: (stickSize - KNOB_SIZE) / 2 - 2 + stick.x,
            top: (stickSize - KNOB_SIZE) / 2 - 2 + stick.y,
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            borderRadius: 999,
            backgroundColor: 'rgba(255, 255, 255, 0.92)',
          }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          right: short ? 16 : 20,
          bottom: short ? 16 : 24,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 10,
          maxWidth: 'calc(100% - 180px)',
        }}
      >
        {prompt && !inCar ? (
          <div
            aria-hidden
            style={{
              ...look.glass,
              padding: '6px 12px',
              fontFamily: HUD_FONT,
              fontSize: 14,
              lineHeight: '18px',
              textAlign: 'right',
              opacity: prompt.disabled ? 0.75 : 1,
              pointerEvents: 'none',
            }}
          >
            {prompt.label}
          </div>
        ) : null}
        <div
          style={{ display: 'grid', gridTemplateColumns: short ? 'auto auto auto' : 'auto auto', gap: short ? 10 : 12, alignItems: 'end' }}
        >
          {slots.map((slot) => (
            <button
              key={slot.id}
              type="button"
              aria-label={slot.label || undefined}
              aria-hidden={!slot.shown}
              tabIndex={slot.shown ? 0 : -1}
              onPointerDown={(event) => {
                if (!slot.shown || !slot.action) return;
                if (slot.id === 'interact' && prompt?.confirm && !prompt.disabled) {
                  setConfirming(prompt.confirm);
                  return;
                }
                if (slot.hold) ctx.input.setTouch(slot.action, true);
                else ctx.input.tap(slot.action);
                try {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  return;
                }
              }}
              onPointerUp={() => {
                if (slot.hold && slot.action) ctx.input.setTouch(slot.action, false);
              }}
              onPointerCancel={() => {
                if (slot.hold && slot.action) ctx.input.setTouch(slot.action, false);
              }}
              style={{
                width: Math.round((slot.size ?? 56) * scale),
                height: Math.round((slot.size ?? 56) * scale),
                borderRadius: 999,
                border: `2px solid ${SOLID.has(slot.id) ? 'rgba(255, 255, 255, 0.85)' : tint(slot.color, 0.95)}`,
                backgroundColor:
                  slot.id === 'interact' && prompt?.disabled
                    ? 'rgba(60, 64, 72, 0.7)'
                    : SOLID.has(slot.id)
                      ? tint(slot.color, 0.88)
                      : 'rgba(12, 14, 20, 0.46)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                color: '#ffffff',
                fontFamily: HUD_HEAD,
                fontSize: (slot.size ?? 56) >= 72 && !short ? 16 : short ? 13 : 14,
                padding: 0,
                justifySelf: 'center',
                visibility: slot.shown ? 'visible' : 'hidden',
                touchAction: 'none',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {slot.label}
            </button>
          ))}
        </div>
      </div>
      {confirming ? (
        <div
          role="dialog"
          aria-label={confirming.title}
          style={{
            ...look.panel,
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: short ? 16 : 24,
            width: 'auto',
            maxWidth: 420,
            margin: '0 auto',
            gap: 8,
          }}
        >
          <span style={{ fontFamily: HUD_HEAD, fontSize: 18, color: look.palette.link }}>{confirming.title}</span>
          <span style={{ fontFamily: HUD_FONT, fontSize: 15, lineHeight: '21px', color: look.palette.sub }}>{confirming.detail}</span>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <Button
              size="md"
              variant="outline"
              color="secondary"
              pill
              label="Cancel"
              onPress={() => {
                setConfirming(null);
              }}
            />
            <Button
              size="md"
              variant="primary"
              pill
              label={confirming.action}
              onPress={() => {
                setConfirming(null);
                ctx.input.tap('interact');
              }}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
