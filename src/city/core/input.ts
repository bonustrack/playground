import { POINTER_CAN_HOVER } from '../../ui';
import type { ActionName, InputService } from './types';

const DEFAULT_BINDINGS: Record<ActionName, readonly string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  brake: ['Space'],
  crouch: [],
  fire: ['Mouse0'],
  aim: ['Mouse2'],
  reload: ['KeyR'],
  interact: ['KeyE', 'KeyF'],
  next: ['WheelDown'],
  prev: ['WheelUp'],
  throw: ['KeyG'],
  horn: ['KeyH'],
  map: ['KeyM'],
  scores: ['Tab'],
  camera: ['KeyV'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  slot3: ['Digit3'],
  slot4: ['Digit4'],
  slot5: ['Digit5'],
  slot6: ['Digit6'],
  slot7: ['Digit7'],
  slot8: ['Digit8'],
  slot9: ['Digit9'],
};

const UNGATED = new Set(['map', 'scores']);

export interface InputDriver extends InputService {
  endFrame: () => void;
  dispose: () => void;
  setLockListener: (listener: (locked: boolean) => void) => void;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

function inMenu(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[role="dialog"], [role="menu"], [role="listbox"], [role="menuitem"]') !== null;
}

export function createInput(canvas: HTMLCanvasElement, root: HTMLElement): InputDriver {
  const actionsByCode = new Map<string, Set<string>>();
  const down = new Set<string>();
  const touchDown = new Set<string>();
  const pressedNow = new Set<string>();
  const handlers = new Map<string, Set<() => void>>();
  const disabledBy = new Set<string>();
  const look = { dx: 0, dy: 0, touch: false };
  let lockListener: (locked: boolean) => void = () => undefined;
  let lookPointer: { pointerId: number; x: number; y: number } | null = null;
  const stick = { forward: 0, right: 0 };

  const bind = (action: string, codes: readonly string[]): void => {
    for (const code of codes) {
      let set = actionsByCode.get(code);
      if (!set) {
        set = new Set();
        actionsByCode.set(code, set);
      }
      set.add(action);
    }
  };
  for (const [action, codes] of Object.entries(DEFAULT_BINDINGS)) bind(action, codes);

  const enabled = (): boolean => disabledBy.size === 0;
  const press = (action: string): void => {
    if (!enabled() && !UNGATED.has(action)) return;
    pressedNow.add(action);
    const set = handlers.get(action);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler();
      } catch (error) {
        console.error(`city input ${action} failed`, error);
      }
    }
  };
  const codeDown = (code: string, repeat: boolean): boolean => {
    const actions = actionsByCode.get(code);
    if (!actions) return false;
    down.add(code);
    if (!repeat) for (const action of actions) press(action);
    return true;
  };
  const codeUp = (code: string): void => {
    down.delete(code);
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (isTyping(event.target) || event.code === 'Escape') return;
    if (!isLocked() && event.code !== 'KeyM' && inMenu(event.target)) return;
    event.stopPropagation();
    const known = codeDown(event.code, event.repeat);
    if (known && (event.code === 'Tab' || event.code === 'Space' || event.code.startsWith('Arrow'))) event.preventDefault();
  };
  const handleKeyUp = (event: KeyboardEvent): void => {
    codeUp(event.code);
  };
  const handleBlur = (): void => {
    down.clear();
    touchDown.clear();
  };
  const isLocked = (): boolean => document.pointerLockElement === canvas;
  const handleLockChange = (): void => {
    const on = isLocked();
    if (!on) {
      down.delete('Mouse0');
      down.delete('Mouse2');
    }
    lockListener(on);
  };
  const handleMouseMove = (event: MouseEvent): void => {
    if (!isLocked()) return;
    look.dx += event.movementX;
    look.dy += event.movementY;
  };
  const handleMouseDown = (event: MouseEvent): void => {
    if (!isLocked()) return;
    codeDown(`Mouse${event.button}`, false);
  };
  const handleMouseUp = (event: MouseEvent): void => {
    codeUp(`Mouse${event.button}`);
  };
  const handleWheel = (event: WheelEvent): void => {
    if (!isLocked() || Math.abs(event.deltaY) < 4) return;
    const code = event.deltaY > 0 ? 'WheelDown' : 'WheelUp';
    for (const action of actionsByCode.get(code) ?? []) press(action);
  };
  const handleContextMenu = (event: Event): void => {
    if (isLocked()) event.preventDefault();
  };
  const handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' || event.target !== canvas) return;
    lookPointer = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const handlePointerMove = (event: PointerEvent): void => {
    if (lookPointer?.pointerId !== event.pointerId) return;
    look.dx += event.clientX - lookPointer.x;
    look.dy += event.clientY - lookPointer.y;
    look.touch = true;
    lookPointer.x = event.clientX;
    lookPointer.y = event.clientY;
  };
  const handlePointerEnd = (event: PointerEvent): void => {
    if (lookPointer?.pointerId === event.pointerId) lookPointer = null;
  };

  window.addEventListener('keydown', handleKeyDown, { capture: true });
  window.addEventListener('keyup', handleKeyUp, { capture: true });
  window.addEventListener('blur', handleBlur);
  document.addEventListener('pointerlockchange', handleLockChange);
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mousedown', handleMouseDown);
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('wheel', handleWheel, { passive: true });
  document.addEventListener('contextmenu', handleContextMenu);
  root.addEventListener('pointerdown', handlePointerDown);
  root.addEventListener('pointermove', handlePointerMove);
  root.addEventListener('pointerup', handlePointerEnd);
  root.addEventListener('pointercancel', handlePointerEnd);

  const held = (action: string): boolean => {
    if (!enabled() && !UNGATED.has(action)) return false;
    if (touchDown.has(action)) return true;
    for (const code of down) if (actionsByCode.get(code)?.has(action)) return true;
    return false;
  };

  return {
    touch: !POINTER_CAN_HOVER,
    get locked() {
      return isLocked();
    },
    get enabled() {
      return enabled();
    },
    held,
    pressed: (action) => pressedNow.has(action),
    on: (action, handler) => {
      let set = handlers.get(action);
      if (!set) {
        set = new Set();
        handlers.set(action, set);
      }
      set.add(handler);
      return () => {
        set.delete(handler);
      };
    },
    bind,
    setTouch: (action, isDown) => {
      if (isDown) {
        if (!touchDown.has(action)) press(action);
        touchDown.add(action);
      } else touchDown.delete(action);
    },
    tap: (action) => {
      press(action);
    },
    move: () => {
      const forward = (held('forward') ? 1 : 0) - (held('back') ? 1 : 0) + stick.forward;
      const right = (held('right') ? 1 : 0) - (held('left') ? 1 : 0) + stick.right;
      if (!enabled()) return { forward: 0, right: 0 };
      return { forward: Math.max(-1, Math.min(1, forward)), right: Math.max(-1, Math.min(1, right)) };
    },
    takeLook: () => {
      const taken = { ...look };
      look.dx = 0;
      look.dy = 0;
      look.touch = false;
      return enabled() ? taken : { dx: 0, dy: 0, touch: false };
    },
    setStick: (forward, right) => {
      stick.forward = forward;
      stick.right = right;
    },
    addLook: (dx, dy, touch) => {
      look.dx += dx;
      look.dy += dy;
      look.touch = look.touch || touch;
    },
    lock: () => {
      if (!POINTER_CAN_HOVER || isLocked()) return;
      try {
        const request = canvas.requestPointerLock() as unknown;
        if (request instanceof Promise) request.catch(() => undefined);
      } catch {
        return;
      }
    },
    setEnabled: (owner, isEnabled) => {
      if (isEnabled) disabledBy.delete(owner);
      else {
        disabledBy.add(owner);
        touchDown.clear();
      }
    },
    endFrame: () => {
      pressedNow.clear();
    },
    setLockListener: (listener) => {
      lockListener = listener;
    },
    dispose: () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('pointerlockchange', handleLockChange);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('wheel', handleWheel);
      document.removeEventListener('contextmenu', handleContextMenu);
      root.removeEventListener('pointerdown', handlePointerDown);
      root.removeEventListener('pointermove', handlePointerMove);
      root.removeEventListener('pointerup', handlePointerEnd);
      root.removeEventListener('pointercancel', handlePointerEnd);
      if (isLocked()) document.exitPointerLock();
    },
  };
}
