import { AUDIO_SYSTEMS } from './audio';
import { createCameraSystem } from './core/camera';
import { createProgressSystem } from './core/progress';
import type { SystemFactory } from './core/types';
import { INTERIOR_SYSTEMS } from './interiors';
import { LIFE_SYSTEMS } from './life';
import { createFacesSystem } from './player/faces';
import { createLocalPlayerSystem } from './player/local';
import { createRemotePlayersSystem } from './player/remotes';
import { createEnvironmentSystem } from './render/environment';
import { createVehiclesSystem } from './vehicles/vehicles';
import { WEAPON_SYSTEMS } from './weapons';
import { createWorldSystem } from './world';

export const SYSTEMS: readonly SystemFactory[] = [
  createEnvironmentSystem,
  createWorldSystem,
  ...AUDIO_SYSTEMS,
  createLocalPlayerSystem,
  createRemotePlayersSystem,
  createVehiclesSystem,
  createCameraSystem,
  ...WEAPON_SYSTEMS,
  ...LIFE_SYSTEMS,
  ...INTERIOR_SYSTEMS,
  createFacesSystem,
  createProgressSystem,
];
