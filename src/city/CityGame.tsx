import { IconMute } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMute';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { disposeFace, refreshFace, setFaceSource, type FaceInput } from '../race/faces';
import { trackFace, type FaceBox } from '../race/faceTracker';
import { animateBean, BEAN_COLORS, createOwned, disposeOwned, makeBeanRig, recolorBean, type BeanRig } from '../race/visuals';
import { ICON_SIZE, POINTER_CAN_HOVER } from '../ui';
import { drawCityMap, drawMinimap, type MapDot } from './minimap';
import type { CityHitBy, CityKnockout, CityPacket, CityShot, CityState, CityWeapon } from './packets';
import {
  buildBuildings,
  buildCars,
  buildEffects,
  buildGround,
  buildGunAssets,
  buildLamps,
  buildPalms,
  buildPickups,
  buildSky,
  CAR_HALF_LENGTH,
  CAR_HALF_WIDTH,
  dressBean,
  FOG_COLOR,
  LIGHT_DIRECTION,
  PISTOL_TIP,
  RIFLE_TIP,
  showHealth,
  type Gear,
} from './scenery';
import { createCitySounds, type CitySounds } from './sounds';
import { BOUNDS, buildWorld, hashText, pushOutOfBox, rayBox, SEA_FROM, type Box } from './world';

export interface CityPerson {
  id: string;
  name: string;
  color: string;
}

export interface CityGameProps {
  roomId: string;
  me: CityPerson;
  faces: Record<string, FaceInput>;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
  onSend: (packet: CityPacket) => void;
  onLeave: () => void;
}

const STEP = 1 / 30;
const FIRE_BUFFER_MS = 250;
const WALK_SPEED = 6.5;
const SPRINT_SPEED = 10.5;
const GROUND_ACCEL = 45;
const AIR_ACCEL = 10;
const GRAVITY = -26;
const JUMP_SPEED = 9;
const PLAYER_RADIUS = 0.45;
const FEET_TO_ROOT = 0.52;
const MAX_HP = 100;
const RESPAWN_MS = 3000;
const SAFE_MS = 1500;
const SEND_EVERY_MS = 66;
const REMOTE_TIMEOUT_MS = 5000;
const HUD_REFRESH_MS = 120;
const FEED_LIFE_MS = 7000;
const PICKUP_RESPAWN_MS = 20000;
const PICKUP_RADIUS = 1.6;
const RIFLE_AMMO = 90;
const SHOT_RANGE = 160;
const CAR_ENTER_DISTANCE = 3.6;
const CAR_MAX_SPEED = 26;
const CAR_REVERSE_SPEED = 9;
const CAR_ACCEL = 13;
const CAR_BRAKE = 32;
const CAR_ROLL = 4;
const CAR_TURN = 2.1;
const CAR_RADIUS = 1.0;
const RUN_OVER_SPEED = 6;
const MOUSE_SENSITIVITY = 0.0022;
const TOUCH_SENSITIVITY = 0.006;
const PITCH_MIN = -0.85;
const PITCH_MAX = 0.75;
const FACE_REFRESH_MS = 66;
const FRAME_BUDGET_MS = 1000 / 60 - 1.5;
const SLOW_FRAME_MS = 22;
const MEASURE_WINDOW_MS = 2000;
const MIN_PIXEL_RATIO = 0.75;
const MAX_PIXEL_RATIO = 1.5;
const MUTE_STORAGE_KEY = 'playground.city.muted';
const WEAPONS: Record<CityWeapon, { damage: number; every: number; spread: number; label: string }> = {
  pistol: { damage: 25, every: 0.32, spread: 0.003, label: 'Pistol' },
  rifle: { damage: 12, every: 0.1, spread: 0.012, label: 'Rifle' },
};
const DAMAGE_CAP: Record<CityHitBy, number> = { pistol: 25, rifle: 12, car: 100 };
const CAR_BOX: Box = { minX: -CAR_HALF_WIDTH, maxX: CAR_HALF_WIDTH, minZ: -CAR_HALF_LENGTH, maxZ: CAR_HALF_LENGTH, height: 1.2, color: '' };
const CAR_CIRCLES = [-1.25, 0, 1.25];
const chosenColors = new Map<string, string>();

interface CarState {
  id: string;
  color: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  lean: number;
  driver: string | null;
  heardAt: number;
  goalX: number;
  goalZ: number;
  goalYaw: number;
  goalSpeed: number;
}

interface Remote {
  packet: CityState;
  receivedAt: number;
  rig: BeanRig;
  gear: Gear;
  position: Vector3;
  yaw: number;
  fall: number;
  flashUntil: number;
  car: number;
}

interface ScoreRow {
  id: string;
  name: string;
  color: string;
  kos: number;
  me: boolean;
}

interface HudView {
  hp: number;
  weapon: CityWeapon;
  ammo: number;
  down: boolean;
  respawnIn: number;
  knockedBy: string;
  inCar: boolean;
  nearCar: boolean;
  speed: number;
  scores: ScoreRow[];
}

interface FeedEntry {
  key: number;
  by: string;
  byColor: string;
  name: string;
  color: string;
  weapon: CityHitBy;
  at: number;
}

interface TouchControls {
  forward: number;
  right: number;
  fire: boolean;
  jump: boolean;
  brake: boolean;
  car: boolean;
  swap: boolean;
}

function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function round(value: number, places: number): number {
  return Math.round(value * places) / places;
}

function pickColor(taken: Set<string>): string {
  const free = BEAN_COLORS.filter((color) => !taken.has(color));
  const pool = free.length > 0 ? free : BEAN_COLORS;
  return pool[Math.floor(Math.random() * pool.length)] ?? BEAN_COLORS[0];
}

function raySphere(origin: Vector3, direction: Vector3, cx: number, cy: number, cz: number, radius: number): number | null {
  const ox = origin.x - cx;
  const oy = origin.y - cy;
  const oz = origin.z - cz;
  const b = ox * direction.x + oy * direction.y + oz * direction.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return null;
  const t = -b - Math.sqrt(discriminant);
  return t >= 0 ? t : null;
}

function toCar(car: CarState, x: number, z: number): { a: number; b: number } {
  const dx = x - car.x;
  const dz = z - car.z;
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  return { a: dx * cos - dz * sin, b: dx * sin + dz * cos };
}

function fromCar(car: CarState, a: number, b: number): { x: number; z: number } {
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  return { x: car.x + a * cos + b * sin, z: car.z - a * sin + b * cos };
}

function poseArms(rig: BeanRig, weapon: CityWeapon, pitch: number, mode: 'aim' | 'drive' | 'none'): void {
  const [left, right] = rig.arms;
  if (mode === 'drive') {
    left.rotation.set(Math.PI / 2 - 0.35, 0, 0.35);
    right.rotation.set(Math.PI / 2 - 0.35, 0, -0.35);
    return;
  }
  if (mode === 'none') return;
  right.rotation.set(Math.PI / 2 + pitch, 0, 0.1);
  if (weapon === 'rifle') left.rotation.set(Math.PI / 2 + pitch - 0.08, 0, 0.62);
}

function hpColor(hp: number): string {
  return hp > 60 ? '#34c759' : hp > 30 ? '#ffb000' : '#e5484d';
}

function pulse(element: HTMLElement | null, peak = '1'): void {
  if (!element) return;
  element.style.transition = 'none';
  element.style.opacity = peak;
  void element.offsetWidth;
  element.style.transition = 'opacity 320ms ease-out';
  element.style.opacity = '0';
}

export default function CityGame({ roomId, me, faces, subscribe, onSend, onLeave }: CityGameProps): React.ReactElement {
  const palette = useKitPalette();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<HTMLCanvasElement | null>(null);
  const hurtRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<HTMLDivElement | null>(null);
  const meRef = useRef(me);
  const facesRef = useRef(faces);
  const sendRef = useRef(onSend);
  const soundsRef = useRef<CitySounds | null>(null);
  const touchRef = useRef<TouchControls>({ forward: 0, right: 0, fire: false, jump: false, brake: false, car: false, swap: false });
  const lookRef = useRef({ dx: 0, dy: 0 });
  const stickRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const lookPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const lockRef = useRef<() => void>(() => undefined);
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [tabHeld, setTabHeld] = useState(false);
  const [scoresOpen, setScoresOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_STORAGE_KEY) === '1');
  const [hud, setHud] = useState<HudView>({
    hp: MAX_HP,
    weapon: 'pistol',
    ammo: 0,
    down: false,
    respawnIn: 0,
    knockedBy: '',
    inCar: false,
    nearCar: false,
    speed: 0,
    scores: [],
  });

  useEffect(() => {
    meRef.current = me;
    facesRef.current = faces;
    sendRef.current = onSend;
  }, [faces, me, onSend]);

  useEffect(() => {
    const sounds = createCitySounds();
    soundsRef.current = sounds;
    return () => {
      sounds.stop();
      soundsRef.current = null;
    };
  }, []);

  useEffect(() => {
    soundsRef.current?.setMuted(muted);
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  }, [muted]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast(null);
    }, 2200);
    return () => {
      clearTimeout(timer);
    };
  }, [toast]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    let pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;

    const owned = createOwned();
    const play = (...args: Parameters<CitySounds['play']>): void => {
      soundsRef.current?.play(...args);
    };
    const world = buildWorld(hashText(roomId));
    const scene = new Scene();
    scene.fog = new Fog(FOG_COLOR, 90, 520);
    const camera = new PerspectiveCamera(62, 1, 0.25, 1400);
    const sun = new DirectionalLight('#ffc596', 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(POINTER_CAN_HOVER ? 2048 : 1024);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 380 });
    scene.add(new HemisphereLight('#ffd9ec', '#b88aa8', 1.7), sun, sun.target);

    const sky = buildSky(owned, scene);
    const ground = buildGround(owned, scene, world);
    buildBuildings(owned, scene, world);
    buildPalms(owned, scene, world.palms);
    buildLamps(owned, scene, world.lamps);
    const gunAssets = buildGunAssets(owned);
    const carMeshes = buildCars(owned, scene, world.cars);
    const pickups = buildPickups(owned, scene, world.pickups, gunAssets);
    const effects = buildEffects(owned, scene, gunAssets);
    const cityMap = drawCityMap(world);
    const posts = [
      ...world.palms.map((palm) => ({ x: palm.x, z: palm.z, r: 0.35 })),
      ...world.lamps.map((lamp) => ({ x: lamp.x, z: lamp.z, r: 0.2 })),
    ];
    const cars: CarState[] = world.cars.map((spawn) => ({
      id: spawn.id,
      color: spawn.color,
      x: spawn.x,
      z: spawn.z,
      yaw: spawn.yaw,
      speed: 0,
      lean: 0,
      driver: null,
      heardAt: 0,
      goalX: spawn.x,
      goalZ: spawn.z,
      goalYaw: spawn.yaw,
      goalSpeed: 0,
    }));
    const carIndex = new Map(cars.map((car, index) => [car.id, index]));
    const pickupReadyAt = world.pickups.map(() => 0);

    let myColor = chosenColors.get(roomId) ?? pickColor(new Set());
    chosenColors.set(roomId, myColor);
    const myRig = makeBeanRig(owned, meRef.current.id, myColor, null);
    const myGear = dressBean(owned, gunAssets, myRig, false);
    scene.add(myRig.root, myGear.stars);
    const remotes = new Map<string, Remote>();

    const firstSpawn = world.spawns[Math.floor(Math.random() * world.spawns.length)] ?? { x: 0, z: 0, yaw: 0 };
    const player = {
      x: firstSpawn.x,
      y: 0,
      z: firstSpawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: firstSpawn.yaw,
      pitch: -0.08,
      grounded: true,
      hp: MAX_HP,
      weapon: 'pistol' as CityWeapon,
      ammo: 0,
      downAt: 0,
      fall: 0,
      safeUntil: 0,
      knockedBy: '',
      car: -1,
      kos: 0,
      nextShotAt: 0,
      flashUntil: 0,
    };
    const keys = new Set<string>();
    let jumpQueued = false;
    let fireHeld = false;
    let fireQueuedAt = -Infinity;
    let frames = 0;
    let lookedAt = 0;
    let feedKey = 0;
    const runOverAt = new Map<string, number>();
    const look = new Vector3();
    const pivot = new Vector3();
    const desired = new Vector3();
    const direction = new Vector3();
    const muzzle = new Vector3();
    const impact = new Vector3();
    const scratch = new Vector3();

    const colorOf = (id: string): string => (id === meRef.current.id ? myColor : (remotes.get(id)?.packet.color ?? '#8f8a99'));
    const addFeed = (packet: CityKnockout): void => {
      feedKey += 1;
      const entry: FeedEntry = {
        key: feedKey,
        by: packet.byName,
        byColor: colorOf(packet.by),
        name: packet.name,
        color: colorOf(packet.id),
        weapon: packet.weapon ?? 'pistol',
        at: performance.now(),
      };
      setFeed((current) => [...current.slice(-4), entry]);
    };

    const collide = (x: number, z: number, radius: number, skipCar: number): { x: number; z: number; hit: boolean } => {
      let hit = false;
      for (const box of world.buildings) {
        if (x + radius < box.minX || x - radius > box.maxX || z + radius < box.minZ || z - radius > box.maxZ) continue;
        const pushed = pushOutOfBox(x, z, radius, box);
        if (pushed.hit) {
          x = pushed.x;
          z = pushed.z;
          hit = true;
        }
      }
      for (const post of posts) {
        const dx = x - post.x;
        const dz = z - post.z;
        const distance = Math.hypot(dx, dz);
        const reach = radius + post.r;
        if (distance < reach && distance > 1e-4) {
          x = post.x + (dx / distance) * reach;
          z = post.z + (dz / distance) * reach;
          hit = true;
        }
      }
      if (skipCar !== -2) {
        for (const [index, car] of cars.entries()) {
          if (index === skipCar || Math.abs(car.x - x) > 4 || Math.abs(car.z - z) > 4) continue;
          const local = toCar(car, x, z);
          const pushed = pushOutOfBox(local.a, local.b, radius, CAR_BOX);
          if (!pushed.hit) continue;
          const back = fromCar(car, pushed.x, pushed.z);
          x = back.x;
          z = back.z;
        }
      }
      x = Math.min(SEA_FROM + 2, Math.max(BOUNDS.minX, x));
      z = Math.min(BOUNDS.maxZ, Math.max(BOUNDS.minZ, z));
      return { x, z, hit };
    };

    const nearestCar = (): number => {
      let best = -1;
      let bestDistance = CAR_ENTER_DISTANCE;
      for (const [index, car] of cars.entries()) {
        if (car.driver !== null) continue;
        const local = toCar(car, player.x, player.z);
        const outside = Math.hypot(Math.max(0, Math.abs(local.a) - CAR_HALF_WIDTH), Math.max(0, Math.abs(local.b) - CAR_HALF_LENGTH));
        if (outside < bestDistance - 2) {
          bestDistance = outside + 2;
          best = index;
        }
      }
      return best;
    };

    const seatOf = (car: CarState): { x: number; z: number } => fromCar(car, -0.45, 0.2);

    const exitCar = (): void => {
      const car = cars[player.car];
      player.car = -1;
      if (!car) return;
      car.driver = null;
      car.speed = 0;
      car.lean = 0;
      const door = fromCar(car, -(CAR_HALF_WIDTH + PLAYER_RADIUS + 0.3), 0.2);
      const placed = collide(door.x, door.z, PLAYER_RADIUS, -1);
      player.x = placed.x;
      player.z = placed.z;
      player.y = 0;
      player.vx = 0;
      player.vz = 0;
      play('door');
    };

    const toggleCar = (): void => {
      if (player.downAt) return;
      if (player.car >= 0) {
        exitCar();
        return;
      }
      const index = nearestCar();
      const car = cars[index];
      if (!car) return;
      player.car = index;
      car.driver = meRef.current.id;
      car.speed = 0;
      player.vx = 0;
      player.vz = 0;
      player.yaw = car.yaw;
      player.pitch = -0.12;
      play('door');
    };

    const setWeapon = (weapon: CityWeapon): void => {
      if (weapon === player.weapon || (weapon === 'rifle' && player.ammo <= 0)) return;
      player.weapon = weapon;
      player.nextShotAt = Math.max(player.nextShotAt, performance.now() + 180);
      play('switch');
    };

    const sendKnockout = (by: string, byName: string, weapon: CityHitBy): void => {
      const packet: CityKnockout = {
        t: 'ko',
        id: meRef.current.id,
        name: meRef.current.name.slice(0, 28),
        by,
        byName: byName.slice(0, 28),
        weapon,
      };
      sendRef.current(packet);
      addFeed(packet);
    };

    const takeHit = (shot: CityShot, now: number): void => {
      if (player.downAt || now < player.safeUntil) return;
      const damage = Math.min(DAMAGE_CAP[shot.weapon], Math.max(0, shot.damage));
      if (damage <= 0) return;
      player.hp = Math.max(0, player.hp - damage);
      pulse(hurtRef.current);
      play('hurt');
      if (shot.weapon === 'car') {
        const dx = player.x - shot.fx;
        const dz = player.z - shot.fz;
        const length = Math.max(0.01, Math.hypot(dx, dz));
        player.vx = (dx / length) * 11;
        player.vz = (dz / length) * 11;
        player.vy = 7;
        player.grounded = false;
      }
      if (player.hp > 0) return;
      const shooter = remotes.get(shot.id);
      const byName = shooter?.packet.name ?? 'Someone';
      if (player.car >= 0) exitCar();
      player.downAt = now;
      player.knockedBy = byName;
      fireHeld = false;
      play('ko');
      effects.puff(scratch.set(player.x, player.y + 0.8, player.z), '#ffffff', 2.4);
      sendKnockout(shot.id, byName, shot.weapon);
    };

    const respawn = (now: number): void => {
      let best = world.spawns[0] ?? { x: 0, z: 0, yaw: 0 };
      let bestScore = -1;
      for (const spot of world.spawns) {
        let nearest = 400;
        for (const remote of remotes.values())
          nearest = Math.min(nearest, Math.hypot(remote.position.x - spot.x, remote.position.z - spot.z));
        const score = nearest + Math.random() * 25;
        if (score > bestScore) {
          bestScore = score;
          best = spot;
        }
      }
      Object.assign(player, {
        x: best.x,
        y: 0,
        z: best.z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: best.yaw,
        pitch: -0.08,
        hp: MAX_HP,
        weapon: 'pistol',
        ammo: 0,
        downAt: 0,
        fall: 0,
        safeUntil: now + SAFE_MS,
        knockedBy: '',
        nextShotAt: now + 300,
      });
      play('respawn');
    };

    const releaseCarOf = (remote: Remote): void => {
      const car = cars[remote.car];
      if (car && car.driver === remote.packet.id) {
        car.driver = null;
        car.speed = 0;
        car.lean = 0;
      }
      remote.car = -1;
    };

    const receiveState = (packet: CityState, now: number): void => {
      let remote = remotes.get(packet.id);
      if (!remote) {
        const rig = makeBeanRig(owned, packet.id, packet.color, packet.name);
        const gear = dressBean(owned, gunAssets, rig, true);
        scene.add(rig.root, gear.stars);
        remote = {
          packet,
          receivedAt: now,
          rig,
          gear,
          position: new Vector3(packet.x, packet.y, packet.z),
          yaw: packet.yaw,
          fall: 0,
          flashUntil: 0,
          car: -1,
        };
        remotes.set(packet.id, remote);
      }
      if (packet.color !== remote.packet.color) recolorBean(remote.rig, packet.color);
      remote.packet = packet;
      remote.receivedAt = now;
      const index = packet.car === undefined ? -1 : (carIndex.get(packet.car) ?? -1);
      if (index !== remote.car) releaseCarOf(remote);
      const car = cars[index];
      const contested = player.car === index && packet.id > meRef.current.id;
      if (car && !contested && packet.carX !== undefined && packet.carZ !== undefined && packet.carYaw !== undefined) {
        if (player.car === index) exitCar();
        if (car.driver !== packet.id) {
          car.x = packet.carX;
          car.z = packet.carZ;
          car.yaw = packet.carYaw;
        }
        car.driver = packet.id;
        car.heardAt = now;
        car.goalX = packet.carX;
        car.goalZ = packet.carZ;
        car.goalYaw = packet.carYaw;
        car.goalSpeed = packet.carSpeed ?? 0;
        remote.car = index;
      }
      if (packet.color === myColor && packet.id < meRef.current.id) {
        myColor = pickColor(new Set([...remotes.values()].map((known) => known.packet.color)));
        chosenColors.set(roomId, myColor);
        recolorBean(myRig, myColor);
      }
    };

    const flash = (gear: Gear, weapon: CityWeapon): void => {
      gear.flash.position.copy(weapon === 'pistol' ? PISTOL_TIP : RIFLE_TIP);
      gear.flash.material.rotation = Math.random() * Math.PI;
      gear.flash.visible = true;
    };

    const receive = (packet: CityPacket): void => {
      if (packet.id === meRef.current.id) return;
      const now = performance.now();
      if (packet.t === 'state') {
        receiveState(packet, now);
        return;
      }
      if (packet.t === 'shot') {
        const shooter = remotes.get(packet.id);
        const distance = Math.hypot(packet.fx - player.x, packet.fz - player.z);
        if (packet.weapon !== 'car') {
          effects.tracer(scratch.set(packet.fx, packet.fy, packet.fz), impact.set(packet.tx, packet.ty, packet.tz));
          effects.puff(impact, packet.target ? colorOf(packet.target) : '#ffffff', packet.target ? 0.9 : 0.6);
          if (shooter) {
            flash(shooter.gear, packet.weapon);
            shooter.flashUntil = now + 60;
          }
          play(packet.weapon, Math.max(0, 1 - distance / 110) ** 1.5);
        } else play('bump', Math.max(0, 1 - distance / 60));
        if (packet.target === meRef.current.id) takeHit(packet, now);
        return;
      }
      if (packet.by === meRef.current.id) {
        player.kos += 1;
        setToast(packet.weapon === 'car' ? `You ran over ${packet.name}` : `You knocked out ${packet.name}`);
        play('ko', 0.6);
      }
      const victim = remotes.get(packet.id);
      if (victim) effects.puff(scratch.copy(victim.position).setY(victim.position.y + 0.8), '#ffffff', 2.4);
      addFeed(packet);
    };
    const unsubscribe = subscribe(receive);

    const isTyping = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    const keyName = (code: string): string | null => {
      if (code === 'KeyW' || code === 'ArrowUp') return 'forward';
      if (code === 'KeyS' || code === 'ArrowDown') return 'back';
      if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
      if (code === 'KeyD' || code === 'ArrowRight') return 'right';
      if (code === 'ShiftLeft' || code === 'ShiftRight') return 'sprint';
      if (code === 'Space') return 'jump';
      return null;
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (isTyping(event.target) || event.code === 'Escape') return;
      event.stopPropagation();
      const name = keyName(event.code);
      if (name) {
        keys.add(name);
        if (name === 'jump' && !event.repeat) jumpQueued = true;
        event.preventDefault();
      }
      if (event.repeat) return;
      if (event.code === 'KeyE' || event.code === 'KeyF') toggleCar();
      else if (event.code === 'Digit1') setWeapon('pistol');
      else if (event.code === 'Digit2') setWeapon('rifle');
      else if (event.code === 'KeyQ') setWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
      else if (event.code === 'Tab') {
        event.preventDefault();
        setTabHeld(true);
      }
    };
    const handleKeyUp = (event: KeyboardEvent): void => {
      const name = keyName(event.code);
      if (name) keys.delete(name);
      if (event.code === 'Tab') setTabHeld(false);
    };
    const handleBlur = (): void => {
      keys.clear();
      fireHeld = false;
      setTabHeld(false);
    };
    const handleLockChange = (): void => {
      const on = document.pointerLockElement === canvas;
      setLocked(on);
      if (!on) fireHeld = false;
    };
    const handleMouseMove = (event: MouseEvent): void => {
      if (document.pointerLockElement !== canvas) return;
      player.yaw -= event.movementX * MOUSE_SENSITIVITY;
      player.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, player.pitch - event.movementY * MOUSE_SENSITIVITY));
      lookedAt = performance.now();
    };
    const handleMouseDown = (event: MouseEvent): void => {
      if (event.button !== 0 || document.pointerLockElement !== canvas) return;
      fireHeld = true;
      fireQueuedAt = performance.now();
    };
    const handleMouseUp = (event: MouseEvent): void => {
      if (event.button === 0) fireHeld = false;
    };
    const handleWheel = (event: WheelEvent): void => {
      if (document.pointerLockElement !== canvas || Math.abs(event.deltaY) < 4) return;
      setWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
    };
    lockRef.current = () => {
      if (!POINTER_CAN_HOVER || document.pointerLockElement === canvas) return;
      try {
        const request = canvas.requestPointerLock() as unknown;
        if (request instanceof Promise) request.catch(() => undefined);
      } catch {
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleBlur);
    document.addEventListener('pointerlockchange', handleLockChange);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('wheel', handleWheel, { passive: true });

    const fit = (): void => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    fit();
    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(canvas);

    const walk = (dt: number, forward: number, right: number, sprint: boolean): void => {
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw);
      const rz = -Math.sin(player.yaw);
      let wx = fx * forward + rx * right;
      let wz = fz * forward + rz * right;
      const length = Math.hypot(wx, wz);
      if (length > 1) {
        wx /= length;
        wz /= length;
      }
      const speed = player.downAt ? 0 : sprint ? SPRINT_SPEED : WALK_SPEED;
      const dvx = wx * speed - player.vx;
      const dvz = wz * speed - player.vz;
      const change = Math.hypot(dvx, dvz);
      const step = (player.grounded ? GROUND_ACCEL : AIR_ACCEL) * dt;
      const scale = change > step ? step / change : 1;
      player.vx += dvx * scale;
      player.vz += dvz * scale;
      if (jumpQueued && player.grounded && !player.downAt) {
        player.vy = JUMP_SPEED;
        player.grounded = false;
        play('jump', 0.7);
      }
      player.vy += GRAVITY * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) {
        player.y = 0;
        player.vy = 0;
        player.grounded = true;
      }
      const moved = collide(player.x + player.vx * dt, player.z + player.vz * dt, PLAYER_RADIUS, -1);
      player.x = moved.x;
      player.z = moved.z;
    };

    const drive = (dt: number, now: number, throttle: number, steer: number, brake: boolean): void => {
      const car = cars[player.car];
      if (!car) {
        player.car = -1;
        return;
      }
      if (throttle > 0) car.speed += (car.speed < 0 ? CAR_BRAKE : CAR_ACCEL) * dt * throttle;
      else if (throttle < 0) car.speed += (car.speed > 0 ? CAR_BRAKE : CAR_ACCEL * 0.7) * dt * throttle;
      else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), CAR_ROLL * dt);
      if (brake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), CAR_BRAKE * dt);
      car.speed = Math.min(CAR_MAX_SPEED, Math.max(-CAR_REVERSE_SPEED, car.speed));
      const grip = Math.min(1, Math.abs(car.speed) / 7) * Math.sign(car.speed);
      car.yaw -= steer * CAR_TURN * grip * dt * (1 - Math.min(0.35, Math.abs(car.speed) / 80));
      car.lean += (-steer * Math.min(1, Math.abs(car.speed) / 18) * 0.07 - car.lean) * Math.min(1, dt * 6);
      const steps = 2;
      let crashed = 0;
      for (let step = 0; step < steps; step++) {
        car.x += -Math.sin(car.yaw) * car.speed * (dt / steps);
        car.z += -Math.cos(car.yaw) * car.speed * (dt / steps);
        for (const offset of CAR_CIRCLES) {
          const center = fromCar(car, 0, offset);
          const pushed = collide(center.x, center.z, CAR_RADIUS, -2);
          if (!pushed.hit) continue;
          car.x += pushed.x - center.x;
          car.z += pushed.z - center.z;
          crashed = Math.max(crashed, Math.abs(car.speed));
        }
        for (const [index, other] of cars.entries()) {
          if (index === player.car || Math.abs(other.x - car.x) > 6 || Math.abs(other.z - car.z) > 6) continue;
          for (const mine of CAR_CIRCLES) {
            for (const theirs of CAR_CIRCLES) {
              const a = fromCar(car, 0, mine);
              const b = fromCar(other, 0, theirs);
              const dx = a.x - b.x;
              const dz = a.z - b.z;
              const distance = Math.hypot(dx, dz);
              if (distance >= CAR_RADIUS * 2 || distance < 1e-4) continue;
              const push = CAR_RADIUS * 2 - distance;
              car.x += (dx / distance) * push;
              car.z += (dz / distance) * push;
              crashed = Math.max(crashed, Math.abs(car.speed) * 0.6);
            }
          }
        }
      }
      car.x = Math.min(SEA_FROM - 2, Math.max(BOUNDS.minX + 2, car.x));
      car.z = Math.min(BOUNDS.maxZ - 2, Math.max(BOUNDS.minZ + 2, car.z));
      if (crashed > 0) {
        if (crashed > 7) play('crash', Math.min(1, crashed / 20));
        car.speed *= crashed > 4 ? -0.3 : 0.5;
      }
      const seat = seatOf(car);
      player.x = seat.x;
      player.z = seat.z;
      player.y = 0.43;
      player.vx = -Math.sin(car.yaw) * car.speed;
      player.vz = -Math.cos(car.yaw) * car.speed;
      if (now - lookedAt > 1000) {
        player.yaw += angleDelta(player.yaw, car.yaw) * Math.min(1, dt * 2.5);
        player.pitch += (-0.12 - player.pitch) * Math.min(1, dt * 2);
      }
      if (Math.abs(car.speed) < RUN_OVER_SPEED) return;
      for (const [id, remote] of remotes) {
        const anim = remote.packet.anim;
        if (anim === 'down' || anim === 'drive' || now < (runOverAt.get(id) ?? 0)) continue;
        const local = toCar(car, remote.position.x, remote.position.z);
        if (Math.abs(local.a) > CAR_HALF_WIDTH + 0.5 || Math.abs(local.b) > CAR_HALF_LENGTH + 0.5 || remote.position.y > 1.6) continue;
        runOverAt.set(id, now + 900);
        play('bump');
        sendRef.current({
          t: 'shot',
          id: meRef.current.id,
          weapon: 'car',
          fx: round(car.x, 100),
          fy: 0.6,
          fz: round(car.z, 100),
          tx: round(remote.position.x, 100),
          ty: round(remote.position.y + 0.8, 100),
          tz: round(remote.position.z, 100),
          target: id,
          damage: Math.round(Math.min(100, 30 + Math.abs(car.speed) * 3)),
        });
      }
    };

    const placeCamera = (): void => {
      const car = cars[player.car];
      const cosPitch = Math.cos(player.pitch);
      look.set(-Math.sin(player.yaw) * cosPitch, Math.sin(player.pitch), -Math.cos(player.yaw) * cosPitch);
      let distance = 4.4;
      let shoulder = 1.05;
      if (car) {
        pivot.set(car.x, 2.3, car.z);
        distance = 8.5;
        shoulder = 0;
      } else if (player.downAt) {
        pivot.set(player.x, player.y + 2.4, player.z);
        distance = 6.5;
        shoulder = 0;
      } else pivot.set(player.x, player.y + 1.85, player.z);
      desired.copy(pivot).addScaledVector(look, -distance);
      desired.x += Math.cos(player.yaw) * shoulder;
      desired.z -= Math.sin(player.yaw) * shoulder;
      direction.subVectors(desired, pivot);
      const length = direction.length();
      direction.divideScalar(length);
      let reach = length;
      for (const box of world.buildings) {
        const t = rayBox(pivot.x, pivot.y, pivot.z, direction.x, direction.y, direction.z, box, reach);
        if (t !== null && t < reach) reach = t;
      }
      camera.position.copy(pivot).addScaledVector(direction, Math.max(0.3, reach - 0.3));
      camera.position.y = Math.max(0.35, camera.position.y);
      camera.lookAt(scratch.copy(camera.position).add(look));
    };

    const shoot = (now: number): void => {
      const spec = WEAPONS[player.weapon];
      player.nextShotAt = now + spec.every * 1000;
      direction
        .copy(look)
        .add(
          scratch.set(
            (Math.random() - 0.5) * 2 * spec.spread,
            (Math.random() - 0.5) * 2 * spec.spread,
            (Math.random() - 0.5) * 2 * spec.spread,
          ),
        )
        .normalize();
      const origin = camera.position;
      const skip = origin.distanceTo(pivot) * 0.9;
      let best = SHOT_RANGE;
      let target: string | undefined;
      for (const box of world.buildings) {
        const t = rayBox(origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, box, best);
        if (t !== null && t < best) best = t;
      }
      if (direction.y < -1e-4) best = Math.min(best, -origin.y / direction.y);
      for (const [id, remote] of remotes) {
        if (remote.packet.anim === 'down') continue;
        const root = remote.rig.root.position;
        for (const lift of [-0.25, 0.15, 0.55]) {
          const t = raySphere(origin, direction, root.x, root.y + lift, root.z, 0.5);
          if (t !== null && t > skip && t < best) {
            best = t;
            target = id;
          }
        }
      }
      impact.copy(origin).addScaledVector(direction, best);
      myRig.root.updateMatrixWorld(true);
      muzzle.copy(player.weapon === 'pistol' ? PISTOL_TIP : RIFLE_TIP);
      myRig.arms[1].localToWorld(muzzle);
      scratch.subVectors(impact, muzzle);
      const span = scratch.length();
      scratch.divideScalar(Math.max(1e-4, span));
      for (const box of world.buildings) {
        const t = rayBox(muzzle.x, muzzle.y, muzzle.z, scratch.x, scratch.y, scratch.z, box, span);
        if (t !== null && t < span - 0.05) {
          impact.copy(muzzle).addScaledVector(scratch, t);
          target = undefined;
          break;
        }
      }
      effects.tracer(muzzle, impact);
      flash(myGear, player.weapon);
      player.flashUntil = now + 60;
      play(player.weapon, 0.9);
      const hitSomething = best < SHOT_RANGE;
      if (hitSomething) effects.puff(impact, target ? colorOf(target) : '#ffffff', target ? 0.9 : 0.6);
      if (target) {
        pulse(markerRef.current);
        play('hit');
      }
      sendRef.current({
        t: 'shot',
        id: meRef.current.id,
        weapon: player.weapon,
        fx: round(muzzle.x, 100),
        fy: round(muzzle.y, 100),
        fz: round(muzzle.z, 100),
        tx: round(impact.x, 100),
        ty: round(impact.y, 100),
        tz: round(impact.z, 100),
        target,
        damage: spec.damage,
      });
      if (player.weapon === 'rifle') {
        player.ammo -= 1;
        if (player.ammo <= 0) {
          player.ammo = 0;
          player.weapon = 'pistol';
        }
      }
    };

    const placeBean = (
      rig: BeanRig,
      gear: Gear,
      x: number,
      y: number,
      z: number,
      yaw: number,
      fall: number,
      motion: { speed: number; airborne: boolean; dt: number },
      weapon: CityWeapon,
      pitch: number,
      mode: 'aim' | 'drive' | 'none',
      flashing: boolean,
    ): void => {
      rig.root.position.set(x, y + FEET_TO_ROOT - fall * 0.08, z);
      rig.root.rotation.set(fall * (Math.PI / 2), yaw, 0, 'YXZ');
      animateBean(rig, { speed: motion.speed, airborne: motion.airborne, diving: false, stunned: false, dt: motion.dt });
      poseArms(rig, weapon, pitch, mode);
      gear.pistol.visible = mode === 'aim' && weapon === 'pistol';
      gear.rifle.visible = mode === 'aim' && weapon === 'rifle';
      gear.flash.visible = flashing && mode === 'aim';
      if (rig.tag) rig.tag.sprite.visible = fall < 0.5;
      gear.stars.visible = fall > 0.9;
      if (gear.stars.visible) {
        gear.stars.position.set(x + Math.sin(yaw) * 0.75, y + 0.7, z + Math.cos(yaw) * 0.75);
        gear.stars.rotation.y += motion.dt * 4;
      }
    };

    const updateRemotes = (dt: number, now: number): void => {
      for (const [id, remote] of remotes) {
        if (now - remote.receivedAt > REMOTE_TIMEOUT_MS) {
          releaseCarOf(remote);
          disposeFace(remote.rig.face);
          scene.remove(remote.rig.root, remote.gear.stars);
          remotes.delete(id);
          continue;
        }
        const { packet } = remote;
        const car = cars[remote.car];
        if (packet.anim === 'drive' && car) {
          const seat = seatOf(car);
          remote.position.set(seat.x, 0.43, seat.z);
          remote.yaw = car.yaw;
        } else {
          const ahead = Math.min(0.2, (now - remote.receivedAt) / 1000);
          scratch.set(packet.x + packet.vx * ahead, packet.y, packet.z + packet.vz * ahead);
          if (remote.position.distanceTo(scratch) > 12) remote.position.copy(scratch);
          else remote.position.lerp(scratch, Math.min(1, dt * 12));
          remote.yaw += angleDelta(remote.yaw, packet.yaw) * Math.min(1, dt * 14);
        }
        remote.fall += ((packet.anim === 'down' ? 1 : 0) - remote.fall) * Math.min(1, dt * 9);
        placeBean(
          remote.rig,
          remote.gear,
          remote.position.x,
          remote.position.y,
          remote.position.z,
          remote.yaw,
          remote.fall,
          { speed: packet.anim === 'run' ? Math.hypot(packet.vx, packet.vz) : 0, airborne: packet.anim === 'jump', dt },
          packet.weapon,
          packet.pitch,
          packet.anim === 'drive' ? 'drive' : packet.anim === 'down' ? 'none' : 'aim',
          now < remote.flashUntil,
        );
        showHealth(remote.gear, packet.anim === 'down' ? 0 : packet.hp);
      }
    };

    const updateCars = (dt: number, now: number): void => {
      for (const [index, car] of cars.entries()) {
        if (car.driver && car.driver !== meRef.current.id) {
          if (now - car.heardAt > 1500) {
            car.driver = null;
            car.speed = 0;
          } else {
            const ahead = Math.min(0.2, (now - car.heardAt) / 1000);
            const goalX = car.goalX - Math.sin(car.goalYaw) * car.goalSpeed * ahead;
            const goalZ = car.goalZ - Math.cos(car.goalYaw) * car.goalSpeed * ahead;
            const follow = Math.min(1, dt * 10);
            car.x += (goalX - car.x) * follow;
            car.z += (goalZ - car.z) * follow;
            const turn = angleDelta(car.yaw, car.goalYaw);
            car.yaw += turn * follow;
            car.speed = car.goalSpeed;
            car.lean += (Math.max(-0.07, Math.min(0.07, turn * 0.5)) - car.lean) * follow;
          }
        }
        carMeshes.place(index, car.x, car.z, car.yaw, car.lean);
      }
      carMeshes.commit();
    };

    let trackedStream: MediaStream | null = null;
    let stopTracking: (() => void) | null = null;
    let myFaceBox: FaceBox | null = null;
    const refreshFaces = (): void => {
      const inputs = facesRef.current;
      const mine = inputs[meRef.current.id];
      const myStream = mine?.stream ?? null;
      if (myStream !== trackedStream) {
        stopTracking?.();
        stopTracking = null;
        trackedStream = myStream;
        myFaceBox = null;
        myRig.face.target = null;
        if (myStream) {
          stopTracking = trackFace(myStream, (box) => {
            if (box) myFaceBox = box;
            myRig.face.target = myFaceBox;
          });
        }
      }
      setFaceSource(myRig.face, mine, meRef.current.name, myColor);
      refreshFace(myRig.face);
      for (const [id, remote] of remotes) {
        const [x = 0.5, y = 0.5, size = 1] = remote.packet.face ?? [];
        remote.rig.face.target = remote.packet.face ? { x, y, size } : null;
        setFaceSource(remote.rig.face, inputs[id], remote.packet.name, remote.packet.color);
        refreshFace(remote.rig.face);
      }
    };

    const sendState = (): void => {
      const car = cars[player.car];
      const moving = Math.hypot(player.vx, player.vz) > 0.8;
      const anim = player.downAt ? 'down' : car ? 'drive' : !player.grounded ? 'jump' : moving ? 'run' : 'idle';
      sendRef.current({
        t: 'state',
        id: meRef.current.id,
        name: meRef.current.name.slice(0, 28),
        color: myColor,
        x: round(player.x, 100),
        y: round(player.y, 100),
        z: round(player.z, 100),
        yaw: round(player.yaw, 1000),
        pitch: round(player.pitch, 1000),
        vx: round(player.vx, 100),
        vz: round(player.vz, 100),
        hp: Math.round(player.hp),
        weapon: player.weapon,
        anim,
        ...(car
          ? { car: car.id, carX: round(car.x, 100), carZ: round(car.z, 100), carYaw: round(car.yaw, 1000), carSpeed: round(car.speed, 100) }
          : {}),
        face: trackedStream && myFaceBox ? [round(myFaceBox.x, 1000), round(myFaceBox.y, 1000), round(myFaceBox.size, 1000)] : undefined,
        kos: player.kos,
      });
    };

    const mapContext = (): CanvasRenderingContext2D | null => mapRef.current?.getContext('2d') ?? null;
    const refreshHud = (): void => {
      const now = performance.now();
      const car = cars[player.car];
      soundsRef.current?.engine(car ? car.speed : null);
      const scores: ScoreRow[] = [
        { id: meRef.current.id, name: meRef.current.name, color: myColor, kos: player.kos, me: true },
        ...[...remotes.values()].map((remote) => ({
          id: remote.packet.id,
          name: remote.packet.name,
          color: remote.packet.color,
          kos: remote.packet.kos ?? 0,
          me: false,
        })),
      ].sort((a, b) => b.kos - a.kos || a.name.localeCompare(b.name));
      setHud({
        hp: player.hp,
        weapon: player.weapon,
        ammo: player.ammo,
        down: player.downAt > 0,
        respawnIn: player.downAt ? Math.max(1, Math.ceil((RESPAWN_MS - (now - player.downAt)) / 1000)) : 0,
        knockedBy: player.knockedBy,
        inCar: player.car >= 0,
        nearCar: player.car < 0 && !player.downAt && nearestCar() >= 0,
        speed: car ? Math.round(Math.abs(car.speed) * 3.6) : 0,
        scores,
      });
      setFeed((current) =>
        current.some((entry) => now - entry.at > FEED_LIFE_MS) ? current.filter((entry) => now - entry.at <= FEED_LIFE_MS) : current,
      );
      const context = mapContext();
      if (context) {
        const dots: MapDot[] = [];
        for (const [index, spot] of world.pickups.entries()) {
          if ((pickupReadyAt[index] ?? 0) <= now) dots.push({ x: spot.x, z: spot.z, color: '#3ff2ff', kind: 'pickup' });
        }
        for (const [index, item] of cars.entries()) {
          if (index !== player.car) dots.push({ x: item.x, z: item.z, color: item.color, kind: 'car' });
        }
        for (const remote of remotes.values())
          dots.push({ x: remote.position.x, z: remote.position.z, color: remote.packet.color, kind: 'player' });
        drawMinimap(context, cityMap, { x: player.x, z: player.z, yaw: player.yaw, color: myColor }, dots);
      }
    };

    let measureStart = 0;
    let measureFrames = 0;
    const startedAt = performance.now();
    const adaptQuality = (now: number, interval: number): void => {
      if (interval > 250 || now - startedAt < 3000) {
        measureStart = now;
        measureFrames = 0;
        return;
      }
      measureFrames += 1;
      if (now - measureStart < MEASURE_WINDOW_MS) return;
      const average = (now - measureStart) / measureFrames;
      measureStart = now;
      measureFrames = 0;
      if (average > SLOW_FRAME_MS && pixelRatio > MIN_PIXEL_RATIO) {
        pixelRatio = Math.max(MIN_PIXEL_RATIO, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio);
        fit();
      }
    };

    let frame = 0;
    let last = performance.now();
    let time = 0;
    let shown = false;
    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw);
      if (now - last < FRAME_BUDGET_MS) return;
      adaptQuality(now, now - last);
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      time += dt;
      frames += 1;
      const touch = touchRef.current;
      if (touch.car) {
        touch.car = false;
        toggleCar();
      }
      if (touch.swap) {
        touch.swap = false;
        setWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
      }
      if (touch.jump) {
        touch.jump = false;
        jumpQueued = true;
      }
      const lookDelta = lookRef.current;
      if (lookDelta.dx !== 0 || lookDelta.dy !== 0) {
        player.yaw -= lookDelta.dx * TOUCH_SENSITIVITY;
        player.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, player.pitch - lookDelta.dy * TOUCH_SENSITIVITY));
        lookDelta.dx = 0;
        lookDelta.dy = 0;
        lookedAt = now;
      }
      const forward = Math.max(-1, Math.min(1, (keys.has('forward') ? 1 : 0) - (keys.has('back') ? 1 : 0) - touch.forward));
      const right = Math.max(-1, Math.min(1, (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + touch.right));

      if (player.downAt && now - player.downAt > RESPAWN_MS) respawn(now);
      player.fall += ((player.downAt ? 1 : 0) - player.fall) * Math.min(1, dt * 9);
      const steps = Math.ceil(dt / STEP);
      for (let step = 0; step < steps; step++) {
        if (player.car >= 0) drive(dt / steps, now, forward, right, keys.has('jump') || touch.brake);
        else walk(dt / steps, player.downAt ? 0 : forward, player.downAt ? 0 : right, keys.has('sprint'));
        jumpQueued = false;
        if (player.car >= 0 || player.downAt) continue;
        for (const [index, spot] of world.pickups.entries()) {
          if ((pickupReadyAt[index] ?? 0) > now || Math.hypot(spot.x - player.x, spot.z - player.z) > PICKUP_RADIUS) continue;
          pickupReadyAt[index] = now + PICKUP_RESPAWN_MS;
          player.ammo = RIFLE_AMMO;
          player.weapon = 'rifle';
          play('pickup');
        }
      }

      updateCars(dt, now);
      updateRemotes(dt, now);
      const myCar = cars[player.car];
      placeBean(
        myRig,
        myGear,
        player.x,
        player.y,
        player.z,
        myCar ? myCar.yaw : player.yaw,
        player.fall,
        { speed: myCar ? 0 : Math.hypot(player.vx, player.vz), airborne: !player.grounded && !myCar, dt },
        player.weapon,
        player.pitch,
        myCar ? 'drive' : player.downAt ? 'none' : 'aim',
        now < player.flashUntil,
      );
      placeCamera();

      const wantsFire = now - fireQueuedAt < FIRE_BUFFER_MS || fireHeld || touch.fire;
      if (wantsFire && now >= player.nextShotAt && !player.downAt && player.car < 0) {
        shoot(now);
        fireQueuedAt = -Infinity;
      }

      effects.update(dt);
      ground.update(time);
      pickups.update(time, (index) => (pickupReadyAt[index] ?? 0) <= now);
      sky.follow(camera.position);
      sun.position.set(player.x, 0, player.z).addScaledVector(LIGHT_DIRECTION, 170);
      sun.target.position.set(player.x, 0, player.z);
      renderer.render(scene, camera);
      if (!shown) {
        shown = true;
        setReady(true);
      }
    };

    if (import.meta.env.DEV) {
      (window as unknown as { __city?: unknown }).__city = {
        me: () => ({ ...player, color: myColor }),
        remotes: () =>
          [...remotes.values()].map((remote) => ({
            id: remote.packet.id,
            x: remote.position.x,
            z: remote.position.z,
            hp: remote.packet.hp,
            anim: remote.packet.anim,
            weapon: remote.packet.weapon,
            car: remote.packet.car ?? null,
            face: remote.rig.face.shown,
            hasFaceBox: remote.packet.face !== undefined,
          })),
        cars: () => cars.map((car) => ({ id: car.id, x: car.x, z: car.z, yaw: car.yaw, driver: car.driver })),
        myFace: () => myRig.face.shown,
        pickups: () => world.pickups,
        teleport: (x: number, z: number, yaw = player.yaw) => {
          if (player.car >= 0) exitCar();
          Object.assign(player, { x, z, y: 0, vx: 0, vz: 0, yaw });
        },
        aimAt: (x: number, y: number, z: number) => {
          for (let pass = 0; pass < 6; pass++) {
            placeCamera();
            const dx = x - camera.position.x;
            const dy = y - camera.position.y;
            const dz = z - camera.position.z;
            player.yaw = Math.atan2(-dx, -dz);
            player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
          }
          lookedAt = performance.now();
        },
        fire: () => {
          fireQueuedAt = performance.now();
        },
        frames: () => frames,
        info: () => ({ ...renderer.info.render, pixelRatio }),
        enterCar: (id: string) => {
          const index = carIndex.get(id) ?? -1;
          const car = cars[index];
          if (!car) return false;
          const door = fromCar(car, -(CAR_HALF_WIDTH + 0.8), 0);
          Object.assign(player, { x: door.x, z: door.z });
          toggleCar();
          return player.car === index;
        },
      };
    }

    const faceTimer = setInterval(refreshFaces, FACE_REFRESH_MS);
    refreshFaces();
    const sendTimer = setInterval(sendState, SEND_EVERY_MS);
    const hudTimer = setInterval(refreshHud, HUD_REFRESH_MS);
    sendState();
    let stopped = false;
    placeCamera();
    void renderer
      .compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => {
        if (stopped) return;
        last = performance.now();
        frame = requestAnimationFrame(draw);
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      clearInterval(faceTimer);
      clearInterval(sendTimer);
      clearInterval(hudTimer);
      stopTracking?.();
      soundsRef.current?.engine(null);
      disposeFace(myRig.face);
      for (const remote of remotes.values()) disposeFace(remote.rig.face);
      unsubscribe();
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('pointerlockchange', handleLockChange);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('wheel', handleWheel);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      lockRef.current = () => undefined;
      if (import.meta.env.DEV) delete (window as unknown as { __city?: unknown }).__city;
      resizeObserver.disconnect();
      disposeOwned(owned);
      renderer.dispose();
    };
  }, [roomId, subscribe]);

  const showScores = tabHeld || scoresOpen;
  const pill = {
    padding: '6px 14px',
    borderRadius: 999,
    backgroundColor: palette.bg,
    border: `1px solid ${palette.border}`,
    fontFamily: fontName.sans,
    fontSize: 14,
    color: palette.link,
    whiteSpace: 'nowrap',
  } as const;
  const panel = {
    pointerEvents: 'auto',
    padding: 20,
    borderRadius: 20,
    backgroundColor: palette.bg,
    border: `1px solid ${palette.border}`,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    width: 340,
    maxWidth: 'calc(100% - 32px)',
  } as const;
  const releaseStick = (): void => {
    stickRef.current = null;
    touchRef.current.forward = 0;
    touchRef.current.right = 0;
    setStick({ x: 0, y: 0 });
  };
  const scoreboard = (
    <div role="dialog" aria-label="Scores" style={panel}>
      <span style={{ fontFamily: fontName.head, fontSize: 20, color: palette.link }}>Scores</span>
      {hud.scores.map((row) => (
        <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: row.color, flex: 'none' }} />
          <span
            style={{
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontFamily: fontName.sans,
              fontSize: 15,
              color: palette.link,
            }}
          >
            {row.me ? `${row.name} (you)` : row.name}
          </span>
          <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link }}>{`${row.kos} KO`}</span>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        {POINTER_CAN_HOVER ? null : (
          <Button
            size="md"
            variant="outline"
            color="secondary"
            pill
            label="Close"
            onPress={() => {
              setScoresOpen(false);
            }}
          />
        )}
        <Button size="md" variant="outline" color="secondary" pill label="Leave Sunset City" onPress={onLeave} />
      </div>
    </div>
  );

  return (
    <div
      role="application"
      aria-label="Sunset City"
      data-city-player={me.id}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' || event.target !== canvasRef.current) return;
        lookPointerRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      }}
      onPointerMove={(event) => {
        const lookPointer = lookPointerRef.current;
        if (lookPointer?.pointerId !== event.pointerId) return;
        lookRef.current.dx += event.clientX - lookPointer.x;
        lookRef.current.dy += event.clientY - lookPointer.y;
        lookPointer.x = event.clientX;
        lookPointer.y = event.clientY;
      }}
      onPointerUp={(event) => {
        if (lookPointerRef.current?.pointerId === event.pointerId) lookPointerRef.current = null;
      }}
      onPointerCancel={(event) => {
        if (lookPointerRef.current?.pointerId === event.pointerId) lookPointerRef.current = null;
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 27, userSelect: 'none', touchAction: 'none', overflow: 'hidden' }}
    >
      <canvas
        ref={canvasRef}
        onClick={() => {
          lockRef.current();
        }}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: locked ? 'none' : 'pointer' }}
      />

      {ready ? null : (
        <div
          role="status"
          aria-label="Loading Sunset City"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: palette.bg,
          }}
        >
          <div className="pg-skeleton" style={{ width: 160, height: 16, borderRadius: 8, backgroundColor: palette.border }} />
        </div>
      )}

      <div
        ref={hurtRef}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          opacity: 0,
          boxShadow: 'inset 0 0 140px 30px rgba(229, 72, 77, 0.7)',
        }}
      />

      {ready ? (
        <>
          {!hud.inCar && !hud.down ? (
            <div aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
              {[
                { left: -1, top: -11, width: 2, height: 7 },
                { left: -1, top: 4, width: 2, height: 7 },
                { left: -11, top: -1, width: 7, height: 2 },
                { left: 4, top: -1, width: 7, height: 2 },
              ].map((bar) => (
                <div
                  key={`${bar.left}:${bar.top}`}
                  style={{ position: 'absolute', ...bar, backgroundColor: '#ffffff', boxShadow: '0 0 0 1px rgba(40, 20, 60, 0.55)' }}
                />
              ))}
              <div
                ref={markerRef}
                style={{
                  position: 'absolute',
                  left: -11,
                  top: -11,
                  width: 22,
                  height: 22,
                  opacity: 0,
                  backgroundImage:
                    'linear-gradient(45deg, transparent 45%, #ff4f8b 45%, #ff4f8b 55%, transparent 55%), linear-gradient(-45deg, transparent 45%, #ff4f8b 45%, #ff4f8b 55%, transparent 55%)',
                }}
              />
            </div>
          ) : null}

          <div
            style={{
              position: 'absolute',
              top: 16,
              right: 16,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 8,
              pointerEvents: 'none',
            }}
          >
            <div style={{ display: 'flex', gap: 8, pointerEvents: 'auto' }}>
              {POINTER_CAN_HOVER ? null : (
                <Button
                  size="sm"
                  variant="outline"
                  color="secondary"
                  pill
                  label="Scores"
                  onPress={() => {
                    setScoresOpen((open) => !open);
                  }}
                  style={{ backgroundColor: palette.bg }}
                />
              )}
              <Button
                size="sm"
                variant="outline"
                color="secondary"
                uniform
                pill
                accessibility={{ label: muted ? 'Turn the game sound on' : 'Mute the game' }}
                onPress={() => {
                  setMuted((current) => !current);
                }}
                style={{ backgroundColor: palette.bg }}
              >
                <Glyph icon={muted ? IconMute : IconVolumeFull} size={ICON_SIZE} color={palette.link} />
              </Button>
            </div>
            <div role="log" aria-label="Knockouts" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
              {feed.map((entry) => (
                <div key={entry.key} style={{ ...pill, fontSize: 13, padding: '4px 12px' }}>
                  <span style={{ fontFamily: fontName.head, color: entry.byColor }}>{entry.by}</span>
                  <span style={{ color: palette.sub }}>{entry.weapon === 'car' ? '  ran over  ' : '  knocked out  '}</span>
                  <span style={{ fontFamily: fontName.head, color: entry.color }}>{entry.name}</span>
                </div>
              ))}
            </div>
          </div>

          <canvas
            ref={mapRef}
            width={352}
            height={352}
            aria-label="Map"
            style={{
              position: 'absolute',
              left: 16,
              ...(POINTER_CAN_HOVER ? { bottom: 16, width: 176, height: 176 } : { top: 72, width: 128, height: 128 }),
              borderRadius: 999,
              border: `3px solid ${palette.bg}`,
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: POINTER_CAN_HOVER ? 20 : 200,
              transform: 'translateX(-50%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              pointerEvents: 'none',
            }}
          >
            {hud.nearCar ? <div style={pill}>{POINTER_CAN_HOVER ? 'Press E to drive' : 'Tap Car to drive'}</div> : null}
            <div style={{ ...pill, display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 15 }}>
                {hud.inCar ? `${hud.speed} km/h` : hud.weapon === 'rifle' ? `Rifle  ${hud.ammo}` : 'Pistol'}
              </span>
              <div
                role="meter"
                aria-label="Health"
                aria-valuemin={0}
                aria-valuemax={MAX_HP}
                aria-valuenow={Math.round(hud.hp)}
                style={{ width: 150, height: 10, borderRadius: 999, backgroundColor: palette.border, overflow: 'hidden' }}
              >
                <div
                  style={{
                    width: `${hud.hp}%`,
                    height: '100%',
                    borderRadius: 999,
                    backgroundColor: hpColor(hud.hp),
                    transition: 'width 120ms',
                  }}
                />
              </div>
              <span style={{ fontFamily: fontName.head, fontSize: 15, minWidth: 28, textAlign: 'right' }}>{Math.round(hud.hp)}</span>
            </div>
          </div>

          {POINTER_CAN_HOVER && locked ? (
            <div style={{ ...pill, position: 'absolute', right: 16, bottom: 20, fontSize: 13, color: palette.sub, pointerEvents: 'none' }}>
              {hud.inCar
                ? 'W S drive · A D steer · Space brake · E get out'
                : 'WASD move · Shift sprint · Space jump · 1 2 weapons · E car · Tab scores'}
            </div>
          ) : null}

          {hud.down ? (
            <div
              role="status"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                pointerEvents: 'none',
              }}
            >
              <span style={{ fontFamily: fontName.head, fontSize: 44, color: '#ffffff', textShadow: '0 3px 0 #7b5cff' }}>Knocked out</span>
              <span style={pill}>{`by ${hud.knockedBy} · back in ${hud.respawnIn}`}</span>
            </div>
          ) : null}

          {toast ? (
            <div
              role="status"
              style={{
                ...pill,
                position: 'absolute',
                top: 76,
                left: '50%',
                transform: 'translateX(-50%)',
                fontFamily: fontName.head,
                fontSize: 16,
              }}
            >
              {toast}
            </div>
          ) : null}

          {POINTER_CAN_HOVER && !locked && !showScores && !hud.down ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <div role="dialog" aria-label="Sunset City" style={panel}>
                <span style={{ fontFamily: fontName.head, fontSize: 22, color: palette.link }}>Sunset City</span>
                <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '22px', color: palette.sub }}>
                  Knock out the other beans with toy blasters, grab rifles at the glowing rings and borrow any car. Your mouse comes back
                  with Esc.
                </span>
                <span style={{ fontFamily: fontName.sans, fontSize: 13, lineHeight: '20px', color: palette.sub }}>
                  WASD move · Shift sprint · Space jump · Click shoot · 1 2 or wheel weapons · E car · Tab scores
                </span>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <Button
                    size="md"
                    variant="outline"
                    color="secondary"
                    pill
                    label="Leave"
                    accessibility={{ label: 'Leave Sunset City' }}
                    onPress={onLeave}
                  />
                  <Button
                    size="md"
                    variant="primary"
                    pill
                    label="Play"
                    onPress={() => {
                      lockRef.current();
                    }}
                  />
                </div>
              </div>
            </div>
          ) : null}

          {showScores ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              {scoreboard}
            </div>
          ) : null}

          {POINTER_CAN_HOVER ? null : (
            <>
              <div
                aria-label="Move"
                onPointerDown={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  stickRef.current = { pointerId: event.pointerId, x: box.left + box.width / 2, y: box.top + box.height / 2 };
                }}
                onPointerMove={(event) => {
                  const origin = stickRef.current;
                  if (origin?.pointerId !== event.pointerId) return;
                  const dx = (event.clientX - origin.x) / 48;
                  const dy = (event.clientY - origin.y) / 48;
                  const length = Math.max(1, Math.hypot(dx, dy));
                  touchRef.current.right = dx / length;
                  touchRef.current.forward = dy / length;
                  setStick({ x: (dx / length) * 36, y: (dy / length) * 36 });
                }}
                onPointerUp={releaseStick}
                onPointerCancel={releaseStick}
                style={{
                  position: 'absolute',
                  left: 24,
                  bottom: 24,
                  width: 128,
                  height: 128,
                  borderRadius: 999,
                  backgroundColor: 'rgba(255, 255, 255, 0.45)',
                  border: '2px solid rgba(255, 255, 255, 0.8)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 40 + stick.x,
                    top: 40 + stick.y,
                    width: 48,
                    height: 48,
                    borderRadius: 999,
                    backgroundColor: '#ffffff',
                  }}
                />
              </div>
              <div
                style={{
                  position: 'absolute',
                  right: 20,
                  bottom: 24,
                  display: 'grid',
                  gridTemplateColumns: 'auto auto',
                  gap: 12,
                  alignItems: 'end',
                }}
              >
                {(
                  [
                    {
                      key: 'swap',
                      label: hud.weapon === 'rifle' ? 'Pistol' : 'Rifle',
                      size: 56,
                      color: '#7b5cff',
                      shown: hud.ammo > 0 && !hud.inCar,
                    },
                    { key: 'car', label: hud.inCar ? 'Exit' : 'Car', size: 56, color: '#14c3b0', shown: true },
                    { key: 'jump', label: hud.inCar ? 'Brake' : 'Jump', size: 72, color: '#ffb000', shown: true },
                    { key: 'fire', label: 'Fire', size: 88, color: '#ff4f8b', shown: !hud.inCar },
                  ] as const
                ).map((button) => (
                  <button
                    key={button.key}
                    type="button"
                    aria-label={button.label}
                    aria-hidden={!button.shown}
                    tabIndex={button.shown ? 0 : -1}
                    onPointerDown={(event) => {
                      if (button.key === 'fire') touchRef.current.fire = true;
                      else if (button.key === 'jump') {
                        touchRef.current.jump = true;
                        touchRef.current.brake = true;
                      } else touchRef.current[button.key] = true;
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) return;
                      try {
                        event.currentTarget.setPointerCapture(event.pointerId);
                      } catch {
                        return;
                      }
                    }}
                    onPointerUp={() => {
                      touchRef.current.fire = false;
                      touchRef.current.brake = false;
                    }}
                    onPointerCancel={() => {
                      touchRef.current.fire = false;
                      touchRef.current.brake = false;
                    }}
                    style={{
                      width: button.size,
                      height: button.size,
                      borderRadius: 999,
                      border: 'none',
                      backgroundColor: button.color,
                      color: '#ffffff',
                      fontFamily: fontName.head,
                      fontSize: 15,
                      justifySelf: 'center',
                      visibility: button.shown ? 'visible' : 'hidden',
                    }}
                  >
                    {button.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
