import { Vector3 } from 'three';
import type { Building } from '../world/layout';
import type {
  AudioService,
  CameraService,
  EffectsService,
  EnvService,
  InteriorService,
  LifeService,
  PlayerService,
  PlayersService,
  Services,
  VehicleService,
  WeaponsService,
  WorldService,
} from './types';

const noop = (): void => undefined;

export const NULL_AUDIO: AudioService = { play: noop, loop: noop };

export const NULL_WEAPONS: WeaponsService = {
  current: 'pistol',
  ammo: 0,
  isAiming: () => false,
  give: noop,
  has: (weaponId) => weaponId === 'pistol',
  select: noop,
  reset: noop,
  label: (weaponId) => weaponId,
  holdOf: () => 'pistol',
  maxDamage: () => 100,
  view: () => ({ id: 'pistol', label: 'Pistol', ammo: 0, clip: 0, reserve: 0 }),
};

export const NULL_INTERIORS: InteriorService = { current: null, list: () => [], enter: noop, exit: noop };

export const NULL_LIFE: LifeService = { wanted: 0, npcsNear: () => [], reportCrime: noop, clearWanted: noop };

export function nullServices(): Services {
  const camera = null as unknown as CameraService['camera'];
  const world: WorldService = {
    layout: {
      seed: 0,
      buildings: [],
      parks: [],
      palms: [],
      lamps: [],
      signals: [],
      props: [],
      cars: [],
      pickups: [],
      spawns: [],
      roads: [],
      skyline: [],
    },
    bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
    raycast: () => null,
    collide: (x, z) => ({ x, z, hit: false }),
    floorAt: () => 0,
    surfaceAt: () => 'asphalt',
    isIndoors: () => false,
    building: (): Building | undefined => undefined,
    buildingAt: (): Building | undefined => undefined,
    addSolid: () => noop,
    addFloor: () => noop,
    addCollider: () => noop,
    setBuildingHidden: noop,
    setBuildingSolid: noop,
  };
  const player = null as unknown as PlayerService;
  const players: PlayersService = {
    list: () => [],
    get: () => undefined,
    avatars: () => [],
    nameOf: () => 'Someone',
    colorOf: () => '#8f8a99',
  };
  const vehicles: VehicleService = {
    halfWidth: 1,
    halfLength: 2.2,
    list: () => [],
    get: () => undefined,
    mine: () => null,
    nearest: () => null,
    enter: () => false,
    exit: noop,
    spawn: () => {
      throw new Error('vehicles are not ready');
    },
    despawn: noop,
    drive: () => 0,
    damage: noop,
    wrecked: () => false,
  };
  const cameraService: CameraService = {
    camera,
    look: new Vector3(0, 0, -1),
    pivot: new Vector3(),
    closeUp: false,
    aimRay: noop,
    setRig: noop,
    shake: noop,
    kick: noop,
    place: noop,
  };
  const env: EnvService = {
    hour: 18,
    daylight: 1,
    night: 0,
    sunDirection: new Vector3(1, 1, 0.5).normalize(),
    quality: 'medium',
    setHour: noop,
    setOverride: noop,
  };
  const fx: EffectsService = { tracer: noop, puff: noop, flame: noop, sparks: noop, explosion: noop };
  return {
    audio: NULL_AUDIO,
    weapons: NULL_WEAPONS,
    interiors: NULL_INTERIORS,
    life: NULL_LIFE,
    world,
    player,
    players,
    vehicles,
    camera: cameraService,
    env,
    fx,
  };
}
