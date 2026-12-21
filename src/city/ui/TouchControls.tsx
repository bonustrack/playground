import { translate, useLanguage } from '../../language';
import { useEffect, useRef, useState } from 'react';
import { STICK_SPRINT, type Action, type InputDriver } from '../core/input';
import { HUD_HEAD } from './styles';

const STICK = 128;
const KNOB = 52;
const REACH = 40;

interface Pad {
  id: string;
  label: string;
  action: Action;
  mode: 'hold' | 'tap' | 'toggle';
  size: number;
  right: number;
  bottom: number;
  fill?: string;
}

const PADS: readonly Pad[] = [
  { id: 'fire', get label() { return translate('Fire'); }, action: 'fire', mode: 'hold', size: 80, right: 24, bottom: 32, fill: 'rgba(255, 122, 69, 0.82)' },
  { id: 'jump', get label() { return translate('Jump'); }, action: 'jump', mode: 'hold', size: 56, right: 122, bottom: 24 },
  { id: 'crouch', get label() { return translate('Crouch'); }, action: 'crouch', mode: 'toggle', size: 52, right: 128, bottom: 94 },
  { id: 'aim', get label() { return translate('Aim'); }, action: 'alt', mode: 'toggle', size: 52, right: 96, bottom: 160 },
  { id: 'reload', get label() { return translate('Reload'); }, action: 'reload', mode: 'tap', size: 52, right: 34, bottom: 128 },
  { id: 'swap', get label() { return translate('Swap'); }, action: 'last', mode: 'tap', size: 52, right: 34, bottom: 192 },
];

export function TouchControls({ input }: { input: InputDriver }): React.ReactElement {
  useLanguage();
  const stickRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const lookRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const dragRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  useEffect(
    () => () => {
      input.reset();
    },
    [input],
  );

  const moveKnob = (x: number, y: number): void => {
    if (!knobRef.current) return;
    const sprint = Math.hypot(x, y) >= REACH * STICK_SPRINT && -y >= Math.abs(x) / Math.sqrt(3);
    knobRef.current.style.backgroundColor = sprint ? '#ffb27a' : 'rgba(255, 255, 255, 0.9)';
    knobRef.current.style.transform = `translate(${x}px, ${y}px)`;
  };
  const releaseStick = (): void => {
    stickRef.current = null;
    input.setStick(0, 0);
    moveKnob(0, 0);
  };
  const endLook = (event: React.PointerEvent): void => {
    if (lookRef.current?.pointerId === event.pointerId) lookRef.current = null;
  };

  return (
    <>
      <div
        aria-label={translate('Look around')}
        onPointerDown={(event) => {
          if (lookRef.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          lookRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          const look = lookRef.current;
          if (look?.pointerId !== event.pointerId) return;
          input.addTouchLook(event.clientX - look.x, event.clientY - look.y);
          look.x = event.clientX;
          look.y = event.clientY;
        }}
        onPointerUp={endLook}
        onPointerCancel={endLook}
        style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
      />
      <div
        aria-label={translate('Move')}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          event.currentTarget.setPointerCapture(event.pointerId);
          stickRef.current = { pointerId: event.pointerId, x: box.left + box.width / 2, y: box.top + box.height / 2 };
        }}
        onPointerMove={(event) => {
          const origin = stickRef.current;
          if (origin?.pointerId !== event.pointerId) return;
          const dx = event.clientX - origin.x;
          const dy = event.clientY - origin.y;
          const distance = Math.hypot(dx, dy);
          const scale = distance > REACH ? REACH / distance : 1;
          moveKnob(dx * scale, dy * scale);
          input.setStick((dx * scale) / REACH, (-dy * scale) / REACH);
        }}
        onPointerUp={releaseStick}
        onPointerCancel={releaseStick}
        style={{
          position: 'absolute',
          left: 20,
          bottom: 28,
          width: STICK,
          height: STICK,
          borderRadius: 999,
          backgroundColor: 'rgba(12, 16, 26, 0.36)',
          border: '2px solid rgba(255, 255, 255, 0.55)',
          touchAction: 'none',
        }}
      >
        <div
          ref={knobRef}
          style={{
            position: 'absolute',
            left: (STICK - KNOB) / 2 - 2,
            top: (STICK - KNOB) / 2 - 2,
            width: KNOB,
            height: KNOB,
            borderRadius: 999,
            backgroundColor: 'rgba(255, 255, 255, 0.9)',
            pointerEvents: 'none',
          }}
        />
      </div>
      {PADS.map((pad) => {
        const on = toggled[pad.id] === true;
        return (
          <button
            key={pad.id}
            type="button"
            aria-label={pad.label}
            aria-pressed={pad.mode === 'toggle' ? on : undefined}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              dragRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
              if (pad.mode === 'hold') input.setTouch(pad.action, true);
              else if (pad.mode === 'tap') input.tap(pad.action);
              else {
                input.setTouch(pad.action, !on);
                setToggled((current) => ({ ...current, [pad.id]: !on }));
              }
            }}
            onPointerMove={(event) => {
              const last = dragRef.current.get(event.pointerId);
              if (!last || pad.id !== 'fire') return;
              input.addTouchLook(event.clientX - last.x, event.clientY - last.y);
              last.x = event.clientX;
              last.y = event.clientY;
            }}
            onPointerUp={(event) => {
              dragRef.current.delete(event.pointerId);
              if (pad.mode === 'hold') input.setTouch(pad.action, false);
            }}
            onPointerCancel={(event) => {
              dragRef.current.delete(event.pointerId);
              if (pad.mode === 'hold') input.setTouch(pad.action, false);
            }}
            style={{
              position: 'absolute',
              right: pad.right,
              bottom: pad.bottom,
              width: pad.size,
              height: pad.size,
              padding: 0,
              borderRadius: 999,
              border: `2px solid ${on ? '#ffb27a' : 'rgba(255, 255, 255, 0.7)'}`,
              backgroundColor: pad.fill ?? (on ? 'rgba(255, 140, 70, 0.55)' : 'rgba(12, 16, 26, 0.42)'),
              color: '#ffffff',
              fontFamily: HUD_HEAD,
              fontSize: pad.size >= 72 ? 16 : 13,
              touchAction: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            {pad.label}
          </button>
        );
      })}
    </>
  );
}
