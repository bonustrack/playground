import type { WeaponSlot } from '../sim/state';
import { createStore, type Store } from './store';

export interface HudState {
  health: number;
  alive: boolean;
  respawnIn: number;
  killer: string | null;
  slot: WeaponSlot;
  weapon: string;
  mag: number;
  reserve: number;
  reloading: boolean;
  spread: number;
  aimName: string | null;
  aimHead: { x: number; y: number } | null;
  hitKey: number;
  hitKind: 'hit' | 'head' | 'kill';
  hurtKey: number;
  hurtAngle: number;
  countdown: number;
  timeLeft: number;
  locked: boolean;
  scoresHeld: boolean;
  aiming: boolean;
}

export function createHudStore(): Store<HudState> {
  return createStore<HudState>({
    health: 100,
    alive: false,
    respawnIn: 0,
    killer: null,
    slot: 1,
    weapon: 'Marlin',
    mag: 0,
    reserve: 0,
    reloading: false,
    spread: 0,
    aimName: null,
    aimHead: null,
    hitKey: 0,
    hitKind: 'hit',
    hurtKey: 0,
    hurtAngle: 0,
    countdown: 0,
    timeLeft: 0,
    locked: false,
    scoresHeld: false,
    aiming: false,
  });
}
