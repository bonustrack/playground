import type { Vehicle, VehicleModel } from '../core/types';
import type { Look } from './looks';

export type PedMode = 'walk' | 'idle' | 'wait' | 'run' | 'cower' | 'down' | 'aim' | 'phone' | 'hurt' | 'fly' | 'rest';

export const PED_MODES: readonly PedMode[] = ['walk', 'idle', 'wait', 'run', 'cower', 'down', 'aim', 'phone', 'hurt', 'fly', 'rest'];

type PedJob = 'stroll' | 'flee' | 'cower' | 'chase' | 'guard' | 'return' | 'down' | 'rest' | 'door';

export interface Sample {
  t: number;
  x: number;
  z: number;
  yaw: number;
}

export interface Ped {
  id: number;
  police: boolean;
  look: Look;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  mode: PedMode;
  aux: number;
  hp: number;
  alive: boolean;
  downAt: number;
  fall: number;
  fallSpin: number;
  phase: number;
  time: number;
  flinch: number;
  seen: number;
  job: PedJob;
  edge: number;
  toNode: number;
  lat: number;
  pace: number;
  until: number;
  fromX: number;
  fromZ: number;
  target: string;
  car: number;
  shotAt: number;
  aimUntil: number;
  lostAt: number;
  vy: number;
  scared: number;
  next: number;
  bumpedAt: number;
  collideAt: number;
  lag: number;
  sampleMode: PedMode;
  samples: Sample[];
  unregister: () => void;
}

export type CarRole = 'traffic' | 'police' | 'parked' | 'ride';

export interface LifeCar {
  id: number;
  role: CarRole;
  model: VehicleModel;
  color: number;
  vehicle: Vehicle;
  driver: boolean;
  passenger: boolean;
  siren: boolean;
  horn: number;
  brake: boolean;
  rider: string;
  riderAt: number;
  path: number[];
  lengths: number[];
  limits: number[];
  stops: { s: number; axis: 'x' | 'z'; node: number }[];
  cursor: number;
  seg: number;
  node: number;
  heading: number;
  cruise: number;
  blockedFor: number;
  blockedBy: string;
  honkAt: number;
  panicUntil: number;
  target: string;
  arrived: boolean;
  crew: number[];
  stuckFor: number;
  spawnedAt: number;
  samples: Sample[];
  speedGoal: number;
  steerGoal: number;
  ignore: string;
  ignoreUntil: number;
  nudgeUntil: number;
  holdUntil: number;
}

export const CAR_MODELS: readonly VehicleModel[] = ['sedan', 'coupe', 'suv', 'taxi', 'police', 'van'];

export const CAR_COLORS: readonly string[] = [
  '#b3122e',
  '#0f2a4a',
  '#f2f2ee',
  '#1c1c1f',
  '#8a9199',
  '#c9a227',
  '#1f5e3b',
  '#d75f1c',
  '#5b6f8f',
  '#e8e4da',
  '#3a0f1e',
  '#6c7a82',
  '#2c4a6e',
  '#9c2f2f',
  '#d9d4c7',
  '#44484d',
];

export const PED_RADIUS = 0.42;
export const FEET_TO_ROOT = 0.52;
const POLICE_HP = 100;
const CIVILIAN_HP = 50;

export function pedTargetId(id: number): string {
  return `npc:${id}`;
}

export function pedIdOf(target: string): number | null {
  if (!target.startsWith('npc:')) return null;
  const id = Number(target.slice(4));
  return Number.isInteger(id) ? id : null;
}

export function newPed(id: number, police: boolean, look: Look, x: number, z: number, yaw: number): Ped {
  return {
    id,
    police,
    look,
    x,
    y: 0,
    z,
    yaw,
    vx: 0,
    vz: 0,
    speed: 0,
    mode: 'walk',
    aux: 0,
    hp: police ? POLICE_HP : CIVILIAN_HP,
    alive: true,
    downAt: 0,
    fall: 0,
    fallSpin: 0,
    phase: (id * 1.7) % 6.28,
    time: id * 0.37,
    flinch: 0,
    seen: 0,
    job: 'stroll',
    edge: -1,
    toNode: -1,
    lat: 0,
    pace: 1.35,
    until: 0,
    fromX: 0,
    fromZ: 0,
    target: '',
    car: -1,
    shotAt: 0,
    aimUntil: 0,
    lostAt: 0,
    vy: 0,
    scared: 0,
    next: -1,
    bumpedAt: 0,
    collideAt: 0,
    lag: 0,
    sampleMode: 'walk',
    samples: [],
    unregister: () => undefined,
  };
}

export interface Actor {
  id: string;
  me: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  car: boolean;
  alive: boolean;
  wanted: number;
  hidden: boolean;
  aiming: boolean;
}

export interface LifeWorld {
  seed: number;
  peds: Map<number, Ped>;
  cars: Map<number, LifeCar>;
  byVehicle: Map<string, LifeCar>;
  actors: Actor[];
  nextId: number;
  authority: boolean;
  tops: readonly string[];
  pedTarget: number;
  carTarget: number;
  policeCap: number;
  frame: number;
  now: number;
}
