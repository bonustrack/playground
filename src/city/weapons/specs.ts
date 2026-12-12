import type { WeaponSlot } from '../sim/state';

export type WeaponId = 'marlin' | 'pebble';
export type HitPart = 'head' | 'body' | 'legs';

export interface AccuracyProfile {
  stationary: number;
  crouchMultiplier: number;
  walkMultiplier: number;
  runMultiplier: number;
  airMultiplier: number;
  aimMultiplier: number;
  bloomPerShot: number;
  bloomLimit: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  slot: WeaponSlot;
  damage: number;
  multipliers: Record<HitPart, number>;
  falloff: number;
  range: number;
  capacity: number;
  reserve: number;
  fireIntervalTicks: number;
  reloadTicks: number;
  equipTicks: number;
  automatic: boolean;
  speed: number;
  aimZoom: number;
  accuracy: AccuracyProfile;
  recoil: readonly (readonly [number, number])[];
  recoveryTicks: number;
  sound: 'rifle' | 'pistol';
}

const MARLIN_RECOIL: readonly (readonly [number, number])[] = [
  [0, 0],
  [70, 6],
  [150, -10],
  [235, 12],
  [320, 20],
  [395, 4],
  [455, -40],
  [505, -80],
  [540, -110],
  [565, -70],
  [585, 10],
  [600, 90],
  [612, 150],
  [622, 175],
  [630, 130],
  [636, 60],
  [640, -20],
  [644, -90],
  [648, -140],
  [652, -120],
];

const PEBBLE_RECOIL: readonly (readonly [number, number])[] = [
  [0, 0],
  [90, 8],
  [170, -6],
  [230, 10],
  [270, -4],
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  marlin: {
    id: 'marlin',
    name: 'Marlin',
    slot: 1,
    damage: 31,
    multipliers: { head: 3.5, body: 1, legs: 0.75 },
    falloff: 0.98,
    range: 160,
    capacity: 28,
    reserve: 84,
    fireIntervalTicks: 6,
    reloadTicks: 150,
    equipTicks: 54,
    automatic: true,
    speed: 0.92,
    aimZoom: 1.35,
    accuracy: {
      stationary: 0.006,
      crouchMultiplier: 0.78,
      walkMultiplier: 1.35,
      runMultiplier: 6,
      airMultiplier: 10,
      aimMultiplier: 0.65,
      bloomPerShot: 0.0035,
      bloomLimit: 0.03,
    },
    recoil: MARLIN_RECOIL,
    recoveryTicks: 24,
    sound: 'rifle',
  },
  pebble: {
    id: 'pebble',
    name: 'Pebble',
    slot: 2,
    damage: 24,
    multipliers: { head: 3.5, body: 1, legs: 0.75 },
    falloff: 0.92,
    range: 90,
    capacity: 14,
    reserve: 56,
    fireIntervalTicks: 9,
    reloadTicks: 96,
    equipTicks: 30,
    automatic: false,
    speed: 1,
    aimZoom: 1.2,
    accuracy: {
      stationary: 0.007,
      crouchMultiplier: 0.78,
      walkMultiplier: 1.35,
      runMultiplier: 3,
      airMultiplier: 6,
      aimMultiplier: 0.65,
      bloomPerShot: 0.006,
      bloomLimit: 0.035,
    },
    recoil: PEBBLE_RECOIL,
    recoveryTicks: 20,
    sound: 'pistol',
  },
};

export const LOADOUT: Record<WeaponSlot, WeaponId> = { 1: 'marlin', 2: 'pebble' };

export function weaponIn(slot: WeaponSlot): WeaponSpec {
  return WEAPONS[LOADOUT[slot]];
}

export function damageFor(spec: WeaponSpec, part: HitPart, distance: number): number {
  let scale = spec.multipliers[part];
  const steps = Math.min(30, Math.floor(Math.max(0, distance) / 10));
  for (let step = 0; step < steps; step++) scale *= spec.falloff;
  return Math.max(1, Math.floor(spec.damage * scale + 0.5));
}
