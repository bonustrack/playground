import type { CityHitBy, CityHitPart, CityWeapon } from '../packets';
import type { HoldPose } from '../core/types';

export type WeaponKind = 'melee' | 'gun' | 'throw' | 'launcher';

export interface WeaponSpec {
  id: CityWeapon;
  label: string;
  short: string;
  slot: number;
  kind: WeaponKind;
  hold: HoldPose;
  damage: number;
  head: number;
  legs: number;
  every: number;
  auto: boolean;
  clip: number;
  reload: number;
  perShell: boolean;
  infinite: boolean;
  start: number;
  max: number;
  pellets: number;
  spread: number;
  aimSpread: number;
  moveSpread: number;
  bloom: number;
  bloomMax: number;
  recoil: number;
  recoilYaw: number;
  climb: number;
  range: number;
  falloff: readonly [number, number, number];
  flash: number;
  tracer: number;
  zoom: number;
  shake: number;
  kick: number;
  radius: number;
  fuse: number;
  speed: number;
  stats: readonly [number, number, number, number];
}

const BASE: Omit<WeaponSpec, 'id' | 'label' | 'short' | 'slot' | 'kind' | 'hold'> = {
  damage: 0,
  head: 1,
  legs: 1,
  every: 0.5,
  auto: false,
  clip: 0,
  reload: 0,
  perShell: false,
  infinite: false,
  start: 0,
  max: 0,
  pellets: 1,
  spread: 0,
  aimSpread: 0,
  moveSpread: 0,
  bloom: 0,
  bloomMax: 0,
  recoil: 0,
  recoilYaw: 0,
  climb: 0,
  range: 2,
  falloff: [1000, 1001, 1],
  flash: 0,
  tracer: 0,
  zoom: 6,
  shake: 0,
  kick: 0,
  radius: 0,
  fuse: 0,
  speed: 0,
  stats: [0, 0, 0, 0],
};

export const WEAPONS: Record<CityWeapon, WeaponSpec> = {
  pistol: {
    ...BASE,
    id: 'pistol',
    label: 'Pistol',
    short: 'Pistol',
    slot: 1,
    kind: 'gun',
    hold: 'pistol',
    damage: 25,
    head: 2,
    legs: 0.8,
    every: 0.17,
    clip: 12,
    reload: 1.35,
    infinite: true,
    spread: 0.014,
    aimSpread: 0.0025,
    moveSpread: 0.012,
    bloom: 0.008,
    bloomMax: 0.03,
    recoil: 0.034,
    recoilYaw: 0.01,
    climb: 0.3,
    range: 140,
    falloff: [30, 90, 0.6],
    flash: 0.55,
    tracer: 1,
    zoom: 12,
    shake: 0.06,
    kick: 0.32,
    stats: [0.35, 0.45, 0.4, 0.6],
  },
  rifle: {
    ...BASE,
    id: 'rifle',
    label: 'Assault rifle',
    short: 'Rifle',
    slot: 2,
    kind: 'gun',
    hold: 'rifle',
    damage: 20,
    head: 2,
    legs: 0.8,
    every: 0.105,
    auto: true,
    clip: 30,
    reload: 2.1,
    start: 90,
    max: 360,
    spread: 0.022,
    aimSpread: 0.0045,
    moveSpread: 0.014,
    bloom: 0.0035,
    bloomMax: 0.025,
    recoil: 0.016,
    recoilYaw: 0.008,
    climb: 0.45,
    range: 220,
    falloff: [45, 140, 0.6],
    flash: 0.62,
    tracer: 3,
    zoom: 18,
    shake: 0.05,
    kick: 0.14,
    stats: [0.45, 0.75, 0.75, 0.7],
  },
  smg: {
    ...BASE,
    id: 'smg',
    label: 'SMG',
    short: 'SMG',
    slot: 3,
    kind: 'gun',
    hold: 'rifle',
    damage: 15,
    head: 1.8,
    legs: 0.8,
    every: 0.072,
    auto: true,
    clip: 30,
    reload: 1.7,
    start: 120,
    max: 360,
    spread: 0.03,
    aimSpread: 0.011,
    moveSpread: 0.01,
    bloom: 0.004,
    bloomMax: 0.03,
    recoil: 0.012,
    recoilYaw: 0.012,
    climb: 0.35,
    range: 100,
    falloff: [15, 55, 0.45],
    flash: 0.45,
    tracer: 3,
    zoom: 14,
    shake: 0.04,
    kick: 0.12,
    stats: [0.3, 0.95, 0.45, 0.5],
  },
  shotgun: {
    ...BASE,
    id: 'shotgun',
    label: 'Pump shotgun',
    short: 'Shotgun',
    slot: 4,
    kind: 'gun',
    hold: 'rifle',
    damage: 12,
    head: 1.5,
    legs: 0.8,
    every: 0.95,
    clip: 6,
    reload: 0.5,
    perShell: true,
    start: 24,
    max: 64,
    pellets: 8,
    spread: 0.085,
    aimSpread: 0.06,
    moveSpread: 0.01,
    recoil: 0.11,
    recoilYaw: 0.02,
    climb: 0.15,
    range: 50,
    falloff: [6, 26, 0.15],
    flash: 0.95,
    tracer: 1,
    zoom: 10,
    shake: 0.22,
    kick: 0.42,
    stats: [0.9, 0.2, 0.2, 0.3],
  },
  sniper: {
    ...BASE,
    id: 'sniper',
    label: 'Sniper rifle',
    short: 'Sniper',
    slot: 5,
    kind: 'gun',
    hold: 'rifle',
    damage: 72,
    head: 2.5,
    legs: 0.7,
    every: 1.35,
    clip: 5,
    reload: 2.8,
    start: 15,
    max: 45,
    spread: 0.07,
    aimSpread: 0,
    moveSpread: 0.05,
    recoil: 0.06,
    recoilYaw: 0.01,
    climb: 0.1,
    range: 650,
    flash: 0.85,
    tracer: 1,
    zoom: 6,
    shake: 0.15,
    kick: 0.36,
    stats: [0.95, 0.1, 1, 0.95],
  },
  rocket: {
    ...BASE,
    id: 'rocket',
    label: 'Rocket launcher',
    short: 'Rocket',
    slot: 6,
    kind: 'launcher',
    hold: 'heavy',
    damage: 140,
    every: 1,
    clip: 1,
    reload: 2.6,
    start: 3,
    max: 10,
    spread: 0.012,
    aimSpread: 0.002,
    recoil: 0.05,
    climb: 0.2,
    range: 160,
    flash: 1.2,
    zoom: 12,
    shake: 0.35,
    kick: 0.3,
    radius: 6.5,
    speed: 58,
    stats: [1, 0.1, 0.65, 0.6],
  },
  grenade: {
    ...BASE,
    id: 'grenade',
    label: 'Grenades',
    short: 'Grenade',
    slot: 7,
    kind: 'throw',
    hold: 'throw',
    damage: 125,
    every: 0.9,
    start: 3,
    max: 10,
    range: 40,
    zoom: 6,
    radius: 7,
    fuse: 3.6,
    speed: 18,
    stats: [1, 0.2, 0.35, 0.4],
  },
  bat: {
    ...BASE,
    id: 'bat',
    label: 'Baseball bat',
    short: 'Bat',
    slot: 8,
    kind: 'melee',
    hold: 'melee',
    damage: 34,
    head: 1.6,
    every: 0.8,
    range: 2.4,
    shake: 0.12,
    stats: [0.5, 0.35, 0.1, 0.8],
  },
  fists: {
    ...BASE,
    id: 'fists',
    label: 'Fists',
    short: 'Fists',
    slot: 9,
    kind: 'melee',
    hold: 'melee',
    damage: 14,
    head: 1.5,
    every: 0.42,
    auto: true,
    range: 1.9,
    shake: 0.05,
    stats: [0.2, 0.6, 0.05, 0.9],
  },
};

export const SLOT_ORDER: readonly CityWeapon[] = ['pistol', 'rifle', 'smg', 'shotgun', 'sniper', 'rocket', 'grenade', 'bat', 'fists'];

export const ALWAYS_OWNED: readonly CityWeapon[] = ['pistol', 'fists'];

export const DAMAGE_CAP: Partial<Record<CityHitBy, number>> = {
  pistol: 50,
  rifle: 40,
  fists: 21,
  bat: 55,
  smg: 27,
  shotgun: 144,
  sniper: 180,
  grenade: 125,
  rocket: 140,
  car: 100,
  explosion: 150,
  fall: 100,
  npc: 40,
  melee: 35,
};

export const SCOPE_ZOOMS: readonly number[] = [4, 8];

export function specOf(id: string): WeaponSpec | undefined {
  return (WEAPONS as Record<string, WeaponSpec | undefined>)[id];
}

export function partFactor(spec: WeaponSpec, part: CityHitPart | null): number {
  return part === 'head' ? spec.head : part === 'legs' ? spec.legs : 1;
}

export function falloffAt(spec: WeaponSpec, distance: number): number {
  const [start, end, floor] = spec.falloff;
  if (distance <= start) return 1;
  if (distance >= end) return floor;
  return 1 + (floor - 1) * ((distance - start) / (end - start));
}

export function hasMagazine(spec: WeaponSpec): boolean {
  return spec.kind === 'gun' || spec.kind === 'launcher';
}
