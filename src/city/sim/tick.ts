export const TICK_RATE = 60;
export const TICK_MS = 1000 / TICK_RATE;
export const TICK_SECONDS = 1 / TICK_RATE;
export const MAX_CATCH_UP = 6;
export const HISTORY_TICKS = 120;
export const INTERP_TICKS = 6;

export function ticksOf(seconds: number): number {
  return Math.round(seconds * TICK_RATE);
}

export function quantize(value: number): number {
  return Math.round(value * 1000) / 1000;
}
