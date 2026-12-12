export type WeaponSlot = 1 | 2;

export interface Magazine {
  mag: number;
  reserve: number;
}

export interface PlayerSim {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  duck: number;
  crouched: boolean;
  grounded: boolean;
  alive: boolean;
  health: number;
  life: number;
  slot: WeaponSlot;
  ammo: Record<WeaponSlot, Magazine>;
  nextFireTick: number;
  reloadUntil: number;
  switchUntil: number;
  shotSeq: number;
  spray: number;
  lastShotTick: number;
  viewTicks: number;
  zoomTicks: number;
  reach: number;
  sprinting: boolean;
  sprintOutUntil: number;
  queuedFire: boolean;
  stride: number;
  airTicks: number;
  fallSpeed: number;
}

export function createPlayerSim(): PlayerSim {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    duck: 0,
    crouched: false,
    grounded: true,
    alive: false,
    health: 0,
    life: 0,
    slot: 1,
    ammo: { 1: { mag: 0, reserve: 0 }, 2: { mag: 0, reserve: 0 } },
    nextFireTick: 0,
    reloadUntil: 0,
    switchUntil: 0,
    shotSeq: 0,
    spray: 0,
    lastShotTick: -1000,
    viewTicks: 0,
    zoomTicks: 0,
    reach: 0,
    sprinting: false,
    sprintOutUntil: 0,
    queuedFire: false,
    stride: 0,
    airTicks: 0,
    fallSpeed: 0,
  };
}

export function copyPlayerSim(from: PlayerSim, to: PlayerSim): PlayerSim {
  const ammo = to.ammo;
  Object.assign(to, from);
  to.ammo = ammo;
  ammo[1].mag = from.ammo[1].mag;
  ammo[1].reserve = from.ammo[1].reserve;
  ammo[2].mag = from.ammo[2].mag;
  ammo[2].reserve = from.ammo[2].reserve;
  return to;
}
