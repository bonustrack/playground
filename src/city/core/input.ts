import { POINTER_CAN_HOVER } from '../../ui';
import { BUTTON, MOVE_MAX, type ButtonName, type InputFrame } from '../sim/input';
import { clampPitch, fromRadians, PITCH_LIMIT, TURN, wrapTurn } from '../sim/trig';
import type { CitySettings } from './settings';
import type { Store } from './store';

export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'crouch'
  | 'walk'
  | 'sprint'
  | 'fire'
  | 'alt'
  | 'reload'
  | 'use'
  | 'slot1'
  | 'slot2'
  | 'slot3'
  | 'slot4'
  | 'slot5'
  | 'last'
  | 'next'
  | 'prev'
  | 'scores'
  | 'view';

export const BINDINGS: Record<Action, readonly string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  crouch: ['ControlLeft', 'ControlRight', 'KeyX'],
  walk: ['KeyZ'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  fire: ['Mouse0'],
  alt: ['Mouse2'],
  reload: ['KeyR'],
  use: ['KeyE'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  slot3: ['Digit3'],
  slot4: ['Digit4'],
  slot5: ['Digit5'],
  last: ['KeyQ'],
  next: ['WheelDown'],
  prev: ['WheelUp'],
  scores: ['Tab'],
  view: ['KeyV'],
};

const BUTTON_ACTIONS: readonly (readonly [Action, ButtonName])[] = [
  ['fire', 'fire'],
  ['alt', 'alt'],
  ['jump', 'jump'],
  ['crouch', 'crouch'],
  ['walk', 'walk'],
  ['sprint', 'sprint'],
  ['reload', 'reload'],
  ['use', 'use'],
];

export const STICK_SPRINT = 0.9;
const MOUSE_DEGREES = 0.022;
const TOUCH_DEGREES = 0.28;
const DEGREE = Math.PI / 180;
const PITCH_MAX = (PITCH_LIMIT / TURN) * Math.PI * 2;

export interface Look {
  yaw: number;
  pitch: number;
}

export interface InputDriver {
  readonly touch: boolean;
  readonly look: Look;
  readonly locked: boolean;
  engaged: () => boolean;
  lock: () => void;
  unlock: () => void;
  setTouch: (action: Action, down: boolean) => void;
  tap: (action: Action) => void;
  setStick: (x: number, y: number) => void;
  addTouchLook: (dx: number, dy: number) => void;
  held: (action: Action) => boolean;
  setView: (yaw: number, pitch: number) => void;
  setSlot: (slot: number) => void;
  sample: (tick: number) => InputFrame;
  onLock: (listener: (locked: boolean) => void) => () => void;
  onScores: (listener: (open: boolean) => void) => () => void;
  setForced: (forced: boolean) => void;
  reset: () => void;
  dispose: () => void;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

export function createInput(canvas: HTMLCanvasElement, settings: Store<CitySettings>): InputDriver {
  const byCode = new Map<string, Action[]>();
  for (const [action, codes] of Object.entries(BINDINGS) as [Action, readonly string[]][]) {
    for (const code of codes) byCode.set(code, [...(byCode.get(code) ?? []), action]);
  }
  const down = new Set<string>();
  const touchDown = new Set<Action>();
  const edges = new Set<Action>();
  const look: Look = { yaw: 0, pitch: 0 };
  const stick = { x: 0, y: 0 };
  const lockListeners = new Set<(locked: boolean) => void>();
  const scoreListeners = new Set<(open: boolean) => void>();
  const key = 'playground.city.view';
  let view: 0 | 1 = 0;
  try {
    if (sessionStorage.getItem(key) === 'third') view = 1;
  } catch {
    view = 0;
  }
  let slot = 1;
  let lastSlot = 2;
  let forced = false;
  const touch = !POINTER_CAN_HOVER;

  const isLocked = (): boolean => document.pointerLockElement === canvas;
  const engaged = (): boolean => touch || forced || isLocked();

  const selectSlot = (next: number): void => {
    if (next !== 1 && next !== 2) return;
    if (next !== slot) lastSlot = slot;
    slot = next;
  };
  const press = (action: Action): void => {
    edges.add(action);
    if (action === 'view') {
      view = view === 1 ? 0 : 1;
      try {
        sessionStorage.setItem(key, view ? 'third' : 'first');
      } catch {
        return;
      }
    } else if (action === 'slot1') selectSlot(1);
    else if (action === 'slot2') selectSlot(2);
    else if (action === 'last') selectSlot(lastSlot);
    else if (action === 'next' || action === 'prev') selectSlot(slot === 1 ? 2 : 1);
    else if (action === 'scores') for (const listener of scoreListeners) listener(true);
  };
  const release = (action: Action): void => {
    if (action === 'scores') for (const listener of scoreListeners) listener(false);
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (isTyping(event.target) || event.metaKey) return;
    const actions = byCode.get(event.code);
    if (!actions) return;
    const scoresOnly = actions.every((action) => action === 'scores');
    if (!engaged() && !scoresOnly) return;
    event.stopPropagation();
    if (event.code === 'Tab' || event.code === 'Space' || event.code.startsWith('Arrow') || event.ctrlKey) event.preventDefault();
    if (down.has(event.code)) return;
    down.add(event.code);
    for (const action of actions) press(action);
  };
  const handleKeyUp = (event: KeyboardEvent): void => {
    if (!down.delete(event.code)) return;
    for (const action of byCode.get(event.code) ?? []) release(action);
  };
  const clear = (): void => {
    for (const code of down) for (const action of byCode.get(code) ?? []) release(action);
    down.clear();
    touchDown.clear();
    stick.x = 0;
    stick.y = 0;
  };
  const turn = (dx: number, dy: number, degrees: number): void => {
    const invert = settings.get().invertY ? -1 : 1;
    look.yaw -= dx * degrees * DEGREE;
    look.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, look.pitch - dy * degrees * DEGREE * invert));
    if (look.yaw > Math.PI * 4 || look.yaw < -Math.PI * 4) look.yaw %= Math.PI * 2;
  };
  const handleMouseMove = (event: MouseEvent): void => {
    if (!isLocked()) return;
    turn(event.movementX, event.movementY, MOUSE_DEGREES * settings.get().sensitivity);
  };
  const handleMouseDown = (event: MouseEvent): void => {
    if (!isLocked()) return;
    const code = `Mouse${event.button}`;
    down.add(code);
    for (const action of byCode.get(code) ?? []) press(action);
  };
  const handleMouseUp = (event: MouseEvent): void => {
    down.delete(`Mouse${event.button}`);
  };
  const handleWheel = (event: WheelEvent): void => {
    if (!isLocked() || Math.abs(event.deltaY) < 4) return;
    for (const action of byCode.get(event.deltaY > 0 ? 'WheelDown' : 'WheelUp') ?? []) press(action);
  };
  const handleContextMenu = (event: Event): void => {
    if (isLocked() || event.target === canvas) event.preventDefault();
  };
  const handleLockChange = (): void => {
    const locked = isLocked();
    if (!locked) clear();
    for (const listener of lockListeners) listener(locked);
  };

  window.addEventListener('keydown', handleKeyDown, { capture: true });
  window.addEventListener('keyup', handleKeyUp, { capture: true });
  window.addEventListener('blur', clear);
  document.addEventListener('pointerlockchange', handleLockChange);
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mousedown', handleMouseDown);
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('wheel', handleWheel, { passive: true });
  document.addEventListener('contextmenu', handleContextMenu);

  const actionDown = (action: Action): boolean => {
    if (touchDown.has(action)) return true;
    for (const code of down) if (byCode.get(code)?.includes(action)) return true;
    return false;
  };
  const held = (action: Action): boolean => engaged() && actionDown(action);

  return {
    touch,
    look,
    get locked() {
      return isLocked();
    },
    engaged,
    lock: () => {
      if (touch || isLocked()) return;
      try {
        const request = canvas.requestPointerLock({ unadjustedMovement: true }) as unknown;
        if (request instanceof Promise)
          request.catch(() => {
            const retry = canvas.requestPointerLock() as unknown;
            if (retry instanceof Promise) retry.catch(() => undefined);
          });
      } catch {
        return;
      }
    },
    unlock: () => {
      if (isLocked()) document.exitPointerLock();
    },
    setTouch: (action, isDown) => {
      if (isDown && !touchDown.has(action)) {
        touchDown.add(action);
        press(action);
      } else if (!isDown && touchDown.delete(action)) release(action);
    },
    tap: (action) => {
      press(action);
    },
    setStick: (x, y) => {
      stick.x = Math.max(-1, Math.min(1, x));
      stick.y = Math.max(-1, Math.min(1, y));
    },
    addTouchLook: (dx, dy) => {
      turn(dx, dy, TOUCH_DEGREES * settings.get().touchSensitivity);
    },
    held,
    setView: (yaw, pitch) => {
      look.yaw = yaw;
      look.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch));
    },
    setSlot: (next) => {
      slot = next;
    },
    sample: (tick) => {
      const active = engaged();
      let buttons = 0;
      let pressed = 0;
      if (active) {
        const push = Math.hypot(stick.x, stick.y);
        if (push >= STICK_SPRINT) buttons |= BUTTON.sprint;
        else if (push > 0 && push <= 0.44) buttons |= BUTTON.walk;
        for (const [action, button] of BUTTON_ACTIONS) {
          if (actionDown(action)) buttons |= BUTTON[button];
          if (edges.has(action)) pressed |= BUTTON[button];
        }
      }
      edges.clear();
      const scale = buttons & BUTTON.walk && Math.hypot(stick.x, stick.y) <= 0.44 ? 1 / 0.44 : 1;
      const forward = active ? (actionDown('forward') ? 1 : 0) - (actionDown('back') ? 1 : 0) + stick.y * scale : 0;
      const right = active ? (actionDown('right') ? 1 : 0) - (actionDown('left') ? 1 : 0) + stick.x * scale : 0;
      return {
        tick,
        moveX: Math.round(Math.max(-1, Math.min(1, right)) * MOVE_MAX),
        moveY: Math.round(Math.max(-1, Math.min(1, forward)) * MOVE_MAX),
        yaw: wrapTurn(fromRadians(look.yaw)),
        pitch: clampPitch(fromRadians(look.pitch)),
        held: buttons,
        pressed,
        slot,
        view,
      };
    },
    onLock: (listener) => {
      lockListeners.add(listener);
      return () => {
        lockListeners.delete(listener);
      };
    },
    onScores: (listener) => {
      scoreListeners.add(listener);
      return () => {
        scoreListeners.delete(listener);
      };
    },
    setForced: (next) => {
      forced = next;
    },
    reset: () => {
      clear();
      edges.clear();
    },
    dispose: () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', clear);
      document.removeEventListener('pointerlockchange', handleLockChange);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('wheel', handleWheel);
      document.removeEventListener('contextmenu', handleContextMenu);
      lockListeners.clear();
      scoreListeners.clear();
      if (isLocked()) document.exitPointerLock();
    },
  };
}
