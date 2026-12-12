export const BUTTON = {
  fire: 1,
  alt: 2,
  jump: 4,
  crouch: 8,
  walk: 16,
  reload: 32,
  use: 64,
  sprint: 128,
} as const;

export type ButtonName = keyof typeof BUTTON;

export const MOVE_MAX = 127;

export interface InputFrame {
  tick: number;
  moveX: number;
  moveY: number;
  yaw: number;
  pitch: number;
  held: number;
  pressed: number;
  slot: number;
  view: 0 | 1;
}

export function isHeld(frame: InputFrame, button: ButtonName): boolean {
  return (frame.held & BUTTON[button]) !== 0;
}

export function isPressed(frame: InputFrame, button: ButtonName): boolean {
  return (frame.pressed & BUTTON[button]) !== 0;
}
