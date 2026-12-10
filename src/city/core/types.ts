import type { ComponentType } from 'react';
import type { Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { FaceInput } from '../../race/faces';
import type { BeanRig, Owned } from '../../race/visuals';
import type { TextureLibrary } from '../render/textures';
import type { CityHitBy, CityHitPart, CityPacket, CityState, CityStateExtras } from '../packets';
import type { Building, CityLayout } from '../world/layout';
import type { Vec3 } from './math';
import type { CitySettings, QualityLevel } from './settings';
import type { Store } from './store';

export type { Vec3 } from './math';

export interface CityPerson {
  id: string;
  name: string;
  color: string;
}

export interface System {
  readonly name: string;
  init: (ctx: GameContext) => void | Promise<void>;
  update?: (dt: number) => void;
  lateUpdate?: (dt: number) => void;
  dispose?: () => void;
}

export type SystemFactory = () => System;

export type Surface =
  'asphalt' | 'concrete' | 'grass' | 'sand' | 'water' | 'wood' | 'tile' | 'carpet' | 'metal' | 'glass' | 'dirt' | 'flesh';

export interface Solid {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind?: 'building' | 'prop' | 'wall' | 'object';
  id?: string;
  surface?: Surface;
}

export interface Floor {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  surface?: Surface;
  indoor?: boolean;
}

export interface RayHit {
  distance: number;
  point: Vector3;
  normal: Vector3;
  kind: 'ground' | 'building' | 'prop' | 'wall' | 'object' | 'vehicle' | 'actor';
  id: string | null;
  part: CityHitPart | null;
  surface: Surface;
  via?: { id: string; point: Vector3 };
  pierced?: boolean;
}

export interface RayOptions {
  actors?: boolean;
  vehicles?: boolean;
  ignore?: string;
  skipNear?: number;
  pierce?: boolean;
}

export interface CollideOptions {
  y?: number;
  height?: number;
  vehicles?: boolean;
  skipVehicle?: string;
}

export interface DynamicCollider {
  collide: (x: number, z: number, radius: number, options: CollideOptions) => { x: number; z: number; hit: boolean } | null;
  raycast: (origin: Vec3, direction: Vec3, maxDistance: number, ignore: string | undefined, options?: RayOptions) => RayHit | null;
}

export interface WorldService {
  readonly layout: CityLayout;
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  raycast: (origin: Vec3, direction: Vec3, maxDistance: number, options?: RayOptions) => RayHit | null;
  collide: (x: number, z: number, radius: number, options?: CollideOptions) => { x: number; z: number; hit: boolean };
  floorAt: (x: number, z: number, y: number) => number;
  surfaceAt: (x: number, z: number, y?: number) => Surface;
  isIndoors: (x: number, z: number, y?: number) => boolean;
  building: (id: string) => Building | undefined;
  buildingAt: (x: number, z: number) => Building | undefined;
  addSolid: (solid: Solid) => () => void;
  addFloor: (floor: Floor) => () => void;
  addCollider: (collider: DynamicCollider) => () => void;
  setBuildingHidden: (id: string, hidden: boolean) => void;
  setBuildingSolid: (id: string, solid: boolean) => void;
}

export type HitPart = CityHitPart;

export interface DamageSource {
  by: string;
  byName?: string;
  weapon: CityHitBy;
  part?: HitPart;
  from?: Vec3;
}

export interface HitSphere {
  x: number;
  y: number;
  z: number;
  r: number;
  part: HitPart;
}

export interface DamageTarget {
  id: string;
  kind: 'me' | 'player' | 'npc' | 'vehicle' | 'object';
  alive: () => boolean;
  spheres: (out: HitSphere[]) => void;
  receive: (amount: number, source: DamageSource) => void;
}

export interface DamageEvent {
  targetId: string;
  kind: DamageTarget['kind'];
  amount: number;
  source: DamageSource;
}

export interface DamageService {
  register: (target: DamageTarget) => () => void;
  target: (id: string) => DamageTarget | undefined;
  targets: () => Iterable<DamageTarget>;
  apply: (targetId: string, amount: number, source: DamageSource) => void;
  explosion: (center: Vec3, radius: number, damage: number, source: DamageSource, local?: boolean) => void;
  onDamage: (listener: (event: DamageEvent) => void) => () => void;
}

export type SoundEvent =
  | 'gunshot'
  | 'reload'
  | 'dryfire'
  | 'switch'
  | 'shell'
  | 'whizz'
  | 'throw'
  | 'bounce'
  | 'explosion'
  | 'impact'
  | 'glass'
  | 'footstep'
  | 'jump'
  | 'land'
  | 'hit'
  | 'kill'
  | 'hurt'
  | 'ko'
  | 'respawn'
  | 'pickup'
  | 'cash'
  | 'door'
  | 'crash'
  | 'bump'
  | 'horn'
  | 'ui'
  | 'cock'
  | 'bolt'
  | 'aim'
  | 'scope'
  | 'breath'
  | 'swing'
  | 'melee'
  | 'pin'
  | 'rocket'
  | 'headshot'
  | 'ricochet'
  | 'punch'
  | 'splash';

export interface SoundParams {
  weapon?: string;
  surface?: Surface;
  position?: Vec3;
  volume?: number;
  pitch?: number;
  intensity?: number;
  variant?: string;
  duration?: number;
}

export type LoopSound = 'engine' | 'siren' | 'ambience' | 'wind' | 'skid' | 'crowd' | 'fire' | 'rain' | 'alarm' | 'rocket';

export interface LoopParams {
  position?: Vec3;
  volume?: number;
  rpm?: number;
  throttle?: number;
  speed?: number;
  variant?: string;
}

export interface AudioService {
  play: (event: SoundEvent, params?: SoundParams) => void;
  loop: (key: string, sound: LoopSound | null, params?: LoopParams) => void;
}

export type HoldPose = 'none' | 'pistol' | 'rifle' | 'heavy' | 'throw' | 'melee';

export interface WeaponView {
  id: string;
  label: string;
  ammo: number;
  clip: number;
  reserve: number;
}

export interface WeaponsService {
  readonly current: string;
  readonly ammo: number;
  isAiming: () => boolean;
  give: (weaponId: string, ammo: number) => void;
  has: (weaponId: string) => boolean;
  select: (weaponId: string) => void;
  reset: () => void;
  label: (weaponId: string) => string;
  holdOf: (weaponId: string) => HoldPose;
  maxDamage: (hitBy: CityHitBy) => number;
  view: () => WeaponView;
  verb?: (hitBy: CityHitBy) => string | undefined;
  inventory?: () => Record<string, number>;
}

export interface InteriorInfo {
  id: string;
  name: string;
  kind: string;
  buildingId: string;
  door: { x: number; z: number; yaw: number };
}

export interface InteriorService {
  readonly current: InteriorInfo | null;
  list: () => readonly InteriorInfo[];
  enter: (id: string) => void;
  exit: () => void;
}

export type CrimeKind = 'gunfire' | 'assault' | 'murder' | 'carjack' | 'vehicle' | 'explosion' | 'cop' | 'robbery' | 'heist';

export interface NpcView {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind: 'pedestrian' | 'police' | 'driver';
  alive: boolean;
}

export interface LifeService {
  readonly wanted: number;
  npcsNear: (x: number, z: number, radius: number) => readonly NpcView[];
  reportCrime: (kind: CrimeKind, at: Vec3, by?: string) => void;
  clearWanted: () => void;
  evasion?: () => number;
}

export interface EconomyService {
  readonly cash: number;
  add: (amount: number, reason?: string) => void;
  spend: (amount: number, reason?: string) => boolean;
  store: Store<{ cash: number }>;
}

export interface NetService {
  send: (packet: CityPacket) => void;
  on: <T extends CityPacket['t']>(type: T, handler: (packet: Extract<CityPacket, { t: T }>) => void) => () => void;
  emit: (channel: string, data: unknown, to?: string) => void;
  onEvent: <T>(channel: string, guard: (data: unknown) => data is T, handler: (data: T, from: string) => void) => () => void;
}

export interface FeedEntry {
  by: string;
  byColor: string;
  name: string;
  color: string;
  weapon: string;
  verb?: string;
  solo?: boolean;
}

export type HudSlot = 'top-left' | 'top-right' | 'top-center' | 'center' | 'bottom-center' | 'bottom-right' | 'overlay';
export type CrosshairKind = 'default' | 'dot' | 'wide' | 'none' | 'scope';

export interface HudSlotProps {
  ctx: GameContext;
  compact: boolean;
}

export interface TouchButton {
  id: string;
  label: string;
  action: string;
  color: string;
  size?: 48 | 56 | 64 | 72 | 88;
  hold?: boolean;
}

export interface HudService {
  toast: (text: string, options?: { tone?: 'info' | 'good' | 'bad'; ms?: number }) => void;
  feed: (entry: FeedEntry) => void;
  hitMarker: (kind?: 'hit' | 'kill' | 'head') => void;
  hurt: (amount: number, from?: Vec3) => void;
  setCrosshair: (owner: string, kind: CrosshairKind | null) => void;
  mount: (slot: HudSlot, id: string, component: ComponentType<HudSlotProps>) => () => void;
  touchButtons: (owner: string, buttons: readonly TouchButton[]) => void;
}

export interface InteractionConfirm {
  title: string;
  detail: string;
  action: string;
}

export interface Interaction {
  id: string;
  label: string;
  touchLabel: string;
  distance: number;
  priority?: number;
  confirm?: InteractionConfirm;
  disabled?: boolean;
  run: () => void;
}

export interface InteractService {
  register: (owner: string, finder: () => Interaction | null) => () => void;
  current: () => Interaction | null;
  trigger: () => void;
}

export type MarkerKind = 'player' | 'car' | 'pickup' | 'door' | 'shop' | 'police' | 'npc' | 'objective' | 'poi';

export interface MapMarker {
  id: string;
  x: number;
  z: number;
  kind: MarkerKind;
  color: string;
  label?: string;
}

export interface MapService {
  set: (owner: string, markers: readonly MapMarker[]) => void;
  markers: () => MapMarker[];
  draw: (context: CanvasRenderingContext2D, mode: 'mini' | 'full', view?: { x: number; z: number; zoom: number; ratio?: number }) => void;
  store: Store<{ open: boolean }>;
}

export interface CameraRig {
  fov?: number;
  distance?: number;
  shoulder?: number;
  height?: number;
  priority?: number;
}

export interface CameraService {
  readonly camera: PerspectiveCamera;
  readonly look: Vector3;
  readonly pivot: Vector3;
  readonly closeUp: boolean;
  aimRay: (origin: Vector3, direction: Vector3) => void;
  setRig: (owner: string, rig: CameraRig | null) => void;
  shake: (amount: number, seconds?: number) => void;
  kick: (pitch: number, yaw?: number) => void;
  place: () => void;
}

export interface EnvOverride {
  sun?: number;
  ambient?: number;
  exposure?: number;
  fog?: number;
}

export interface EnvService {
  readonly hour: number;
  readonly daylight: number;
  readonly night: number;
  readonly sunDirection: Vector3;
  readonly quality: QualityLevel;
  setHour: (hour: number | null) => void;
  setOverride: (owner: string, override: EnvOverride | null) => void;
}

export interface EffectsService {
  tracer: (from: Vec3, to: Vec3, options?: { color?: string; width?: number; life?: number }) => void;
  puff: (at: Vec3, color: string, size: number, life?: number, rise?: number) => void;
  flame: (at: Vec3, size: number) => void;
  sparks: (at: Vec3, normal: Vec3, count?: number) => void;
  explosion: (at: Vec3, radius: number) => void;
}

export type ActionName =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'fire'
  | 'aim'
  | 'reload'
  | 'interact'
  | 'next'
  | 'prev'
  | 'throw'
  | 'horn'
  | 'brake'
  | 'map'
  | 'scores'
  | 'camera'
  | 'slot1'
  | 'slot2'
  | 'slot3'
  | 'slot4'
  | 'slot5'
  | 'slot6'
  | 'slot7'
  | 'slot8'
  | 'slot9';

export interface InputService {
  readonly touch: boolean;
  readonly locked: boolean;
  readonly enabled: boolean;
  held: (action: string) => boolean;
  pressed: (action: string) => boolean;
  on: (action: string, handler: () => void) => () => void;
  bind: (action: string, codes: readonly string[]) => void;
  setTouch: (action: string, down: boolean) => void;
  tap: (action: string) => void;
  move: () => { forward: number; right: number };
  setStick: (forward: number, right: number) => void;
  takeLook: () => { dx: number; dy: number; touch: boolean };
  addLook: (dx: number, dy: number, touch: boolean) => void;
  lock: () => void;
  setEnabled: (owner: string, enabled: boolean) => void;
}

export interface LocalPlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  hp: number;
  armor: number;
  downAt: number;
  fall: number;
  safeUntil: number;
  knockedBy: string;
  car: number;
  kos: number;
  color: string;
}

export interface PlayerService {
  readonly id: string;
  readonly state: LocalPlayerState;
  readonly rig: BeanRig;
  readonly extras: CityStateExtras;
  alive: () => boolean;
  heal: (amount: number) => void;
  addArmor: (amount: number) => void;
  teleport: (x: number, z: number, yaw?: number, y?: number) => void;
  setSpeedFactor: (owner: string, factor: number | null) => void;
  setFrozen: (owner: string, frozen: boolean) => void;
}

export interface Avatar {
  id: string;
  isMe: boolean;
  rig: BeanRig;
  weapon: string;
  mode: 'aim' | 'drive' | 'none';
  aiming: boolean;
  pitch: number;
  visible: boolean;
}

export interface RemotePlayer {
  readonly id: string;
  readonly state: CityState;
  readonly position: Vector3;
  readonly yaw: number;
  readonly rig: BeanRig;
  readonly vehicle: number;
}

export interface PlayersService {
  list: () => Iterable<RemotePlayer>;
  get: (id: string) => RemotePlayer | undefined;
  avatars: () => Iterable<Avatar>;
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
}

export type VehicleModel = 'sedan' | 'coupe' | 'suv' | 'taxi' | 'police' | 'van';

export interface Vehicle {
  readonly id: string;
  readonly index: number;
  readonly model: VehicleModel;
  readonly networked: boolean;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  lean: number;
  driver: string | null;
  health: number;
  siren: boolean;
  headlights: boolean;
}

export interface VehicleControls {
  throttle: number;
  steer: number;
  brake: boolean;
}

export interface VehicleSpawn {
  model: VehicleModel;
  color?: string;
  x: number;
  z: number;
  yaw: number;
  driver?: string;
}

export interface VehicleService {
  readonly halfWidth: number;
  readonly halfLength: number;
  list: () => readonly Vehicle[];
  get: (id: string) => Vehicle | undefined;
  mine: () => Vehicle | null;
  nearest: (x: number, z: number, maxDistance: number) => Vehicle | null;
  enter: (id: string) => boolean;
  exit: () => void;
  spawn: (spec: VehicleSpawn) => Vehicle;
  despawn: (id: string) => void;
  drive: (vehicle: Vehicle, controls: VehicleControls, dt: number) => number;
  damage: (id: string, amount: number, by: string) => void;
  wrecked: (id: string) => boolean;
}

export interface CityEvents {
  'player:spawn': { x: number; z: number };
  'player:down': { by: string; weapon: CityHitBy };
  'player:hurt': { amount: number; source: DamageSource };
  'remote:join': { id: string };
  'remote:leave': { id: string };
  'vehicle:enter': { id: string; by: string };
  'vehicle:exit': { id: string; by: string };
  shot: { by: string; weapon: string; from: Vec3; to: Vec3; target?: string };
  explosion: { center: Vec3; radius: number; by: string };
  crime: { kind: CrimeKind; at: Vec3; by?: string };
  'interior:enter': { id: string };
  'interior:exit': { id: string };
  knockout: { victim: string; by: string; weapon: CityHitBy };
}

export interface EventBus {
  on: <K extends keyof CityEvents>(type: K, listener: (event: CityEvents[K]) => void) => () => void;
  emit: <K extends keyof CityEvents>(type: K, event: CityEvents[K]) => void;
}

export interface FeatureServices {
  audio: AudioService;
  weapons: WeaponsService;
  interiors: InteriorService;
  life: LifeService;
}

export interface CoreServices {
  world: WorldService;
  player: PlayerService;
  players: PlayersService;
  vehicles: VehicleService;
  camera: CameraService;
  env: EnvService;
  fx: EffectsService;
}

export type ServiceName = keyof FeatureServices | keyof CoreServices;
export type Services = FeatureServices & CoreServices;

export interface Clock {
  now: number;
  elapsed: number;
  dt: number;
  frame: number;
}

export interface Three {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  onQuality: (listener: (level: QualityLevel) => void) => () => void;
}

export interface UiState {
  ready: boolean;
  locked: boolean;
  paused: boolean;
  settingsOpen: boolean;
  scoresOpen: boolean;
  tabHeld: boolean;
}

export interface HudState {
  hp: number;
  armor: number;
  down: boolean;
  respawnIn: number;
  knockedBy: string;
  inCar: boolean;
  speed: number;
  prompt: { label: string; touchLabel: string; confirm?: InteractionConfirm; disabled?: boolean } | null;
  scores: { id: string; name: string; color: string; kos: number; me: boolean }[];
  weapon: WeaponView;
  wanted: number;
  evade: number;
  interior: string | null;
  hour: number;
}

export interface GameContext extends Services {
  readonly roomId: string;
  readonly me: () => CityPerson;
  readonly faces: () => Record<string, FaceInput>;
  readonly three: Three;
  readonly owned: Owned;
  readonly textures: TextureLibrary;
  readonly root: HTMLElement;
  readonly clock: Clock;
  readonly settings: Store<CitySettings>;
  readonly ui: Store<UiState>;
  readonly hudState: Store<HudState>;
  readonly events: EventBus;
  readonly input: InputService;
  readonly net: NetService;
  readonly damage: DamageService;
  readonly hud: HudService;
  readonly interact: InteractService;
  readonly map: MapService;
  readonly economy: EconomyService;
  readonly compact: boolean;
  provide: <K extends ServiceName>(name: K, service: Services[K]) => void;
  onDispose: (cleanup: () => void) => void;
  expose: (name: string, value: unknown) => void;
  attach: (object: Object3D) => void;
}
