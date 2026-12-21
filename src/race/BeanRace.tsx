import { translate, useLanguage } from '../language';
import { Body, Box, ContactMaterial, Cylinder, Material, Sphere, Vec3, World } from 'cannon-es';
import { Button } from '@stage-labs/kit/react-native/button';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { IconMute } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMute';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { memo, useEffect, useRef, useState } from 'react';
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Euler,
  Fog,
  HemisphereLight,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { RaceFinish, RaceRecord } from '../board';
import { ACTIVITY_CLOSE_SIZE, ACTIVITY_CLOSE_SPACE, ICON_SIZE, POINTER_CAN_HOVER } from '../ui';
import { callCache } from '../history';
import type { BeanPacket } from './bean';
import { buildCourse, type Piece, type Pose } from './course';
import { disposeFace, refreshFace, setFaceSource, type FaceInput } from './faces';
import { trackFace, type FaceBox } from './faceTracker';
import { createRaceSounds, type RaceSound } from './sounds';
import {
  animateBean,
  BEAN_COLORS,
  buildConfetti,
  buildEnvironment,
  buildPiece,
  createOwned,
  disposeOwned,
  FOG_COLOR,
  makeBeanRig,
  recolorBean,
  type BeanRig,
} from './visuals';

export const RACE_TIME_LIMIT_S = 360;
const STEP = 1 / 60;
const GRAVITY = -28;
const SPEED = 7.5;
const GROUND_ACCEL = 14;
const AIR_ACCEL = 5;
const JUMP_SPEED = 10.5;
const JUMP_BUFFER = 0.15;
const DIVE_SPEED = 12;
const DIVE_TIME = 0.55;
const KNOCK_SPEED = 12;
const KNOCK_TIME = 0.7;
const BUMP_TIME = 0.25;
const BEAN_RADIUS = 0.5;
const SEND_EVERY_MS = 60;
const REMOTE_TIMEOUT_MS = 5000;
const TILE_FALL_DELAY_MS = 700;
const TILE_RETURN_MS = 6000;
const HUD_REFRESH_MS = 150;
const BUMPER_SPEED = 11;
const MUTE_STORAGE_KEY = 'playground.race.muted';
const SPAWN_SLOTS = 15;
const SPAWN_CLEARANCE = 1.4;
const SPAWN_SETTLE_MS = 3000;
const FACE_REFRESH_MS = 66;
const FRAME_BUDGET_MS = 1000 / 60 - 1.5;
const SLOW_FRAME_MS = 22;
const MEASURE_WINDOW_MS = 2000;
const MIN_PIXEL_RATIO = 0.75;
const MAX_PIXEL_RATIO = 1.5;
const COURSE_GROUP = 1;
const BEAN_GROUP = 2;
const chosenColors = callCache(new Map<string, string>());

export interface RacePerson {
  id: string;
  name: string;
  color: string;
}

export interface BeanRaceProps {
  race: RaceRecord;
  finishes: RaceFinish[];
  me: RacePerson;
  faces: Record<string, FaceInput>;
  subscribeBeans: (listener: (packet: BeanPacket) => void) => () => void;
  onSendBean: (packet: BeanPacket) => void;
  onStart: () => void;
  onFinish: (timeMs: number, color: string) => void;
  onRaceAgain: () => void;
  onLeave: () => void;
}

interface RemoteBean {
  packet: BeanPacket;
  receivedAt: number;
  frame: number;
  position: Vector3;
  world: Vector3;
  yaw: number;
  rig: BeanRig;
  body: Body;
  runningSeen: boolean;
}

interface HudView {
  raceTime: number;
  myColor: string;
  lobby: RacePerson[];
  runners: RacePerson[];
  myTimeMs: number | null;
}

function samePeople(a: RacePerson[], b: RacePerson[]): boolean {
  return a.length === b.length && a.every((person, index) => {
    const other = b[index];
    return other !== undefined && person.id === other.id && person.name === other.name && person.color === other.color;
  });
}

function sameHud(a: HudView, b: HudView): boolean {
  return (
    Object.is(a.raceTime, b.raceTime) &&
    a.myColor === b.myColor &&
    a.myTimeMs === b.myTimeMs &&
    samePeople(a.lobby, b.lobby) &&
    samePeople(a.runners, b.runners)
  );
}

function faceToward(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function pickColor(taken: Set<string>): string {
  const free = BEAN_COLORS.filter((color) => !taken.has(color));
  const pool = free.length > 0 ? free : BEAN_COLORS;
  return pool[Math.floor(Math.random() * pool.length)] ?? BEAN_COLORS[0];
}

function spawnPoint(checkpoint: { distance: number; height: number }, slot: number): Vec3 {
  const column = (slot % 5) - 2;
  const row = Math.floor(slot / 5) % 3;
  return new Vec3(column * 2.2, checkpoint.height + 1.2, -(checkpoint.distance + row * 1.8));
}

function poseQuaternion(pose: Pose, pitch = 0): Quaternion {
  return new Quaternion().setFromEuler(new Euler(pitch, pose.yaw, pose.roll ?? 0, 'YXZ'));
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${(safe % 60).toFixed(1).padStart(4, '0')}`;
}

function placeLabel(place: number): string {
  return ['🥇', '🥈', '🥉'][place] ?? `${place + 1}.`;
}

function BeanRace({
  race,
  finishes,
  me,
  faces,
  subscribeBeans,
  onSendBean,
  onStart,
  onFinish,
  onRaceAgain,
  onLeave,
}: BeanRaceProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const raceRef = useRef(race);
  const meRef = useRef(me);
  const facesRef = useRef(faces);
  const callbacksRef = useRef({ onSendBean, onFinish });
  const touchRef = useRef({ x: 0, z: 0, jump: false, dive: false });
  const stickRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const [hud, setHud] = useState<HudView>(() => ({
    raceTime: -Infinity,
    myColor: chosenColors.get(race.raceId) ?? '',
    lobby: [],
    runners: [],
    myTimeMs: null,
  }));
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_STORAGE_KEY) === '1');
  const soundsRef = useRef<ReturnType<typeof createRaceSounds> | null>(null);

  useEffect(() => {
    const sounds = createRaceSounds();
    soundsRef.current = sounds;
    return () => {
      sounds.stop();
      soundsRef.current = null;
    };
  }, []);

  useEffect(() => {
    soundsRef.current?.setMuted(muted);
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      return;
    }
  }, [muted]);

  useEffect(() => {
    raceRef.current = race;
    meRef.current = me;
    facesRef.current = faces;
    callbacksRef.current = { onSendBean, onFinish };
  }, [faces, me, onFinish, onSendBean, race]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: POINTER_CAN_HOVER, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    let pixelRatio = Math.min(window.devicePixelRatio || 1, POINTER_CAN_HOVER ? MAX_PIXEL_RATIO : 1.25);
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;

    const owned = createOwned();
    const play = (sound: RaceSound): void => {
      soundsRef.current?.play(sound);
    };
    const course = buildCourse(race.seed);
    const scene = new Scene();
    scene.fog = new Fog(FOG_COLOR, 90, 240);
    const environment = buildEnvironment(owned, scene, course.length);
    const confetti = buildConfetti(owned, scene);
    const camera = new PerspectiveCamera(55, 1, 0.1, 320);
    const sun = new DirectionalLight('#fff6e8', 2.9);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(POINTER_CAN_HOVER ? 2048 : 1024);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 140 });
    scene.add(new HemisphereLight('#ffffff', '#ffb3d9', 1.2), sun, sun.target);

    const world = new World({ gravity: new Vec3(0, GRAVITY, 0) });
    const groundMaterial = new Material('ground');
    const beanMaterial = new Material('bean');
    world.addContactMaterial(new ContactMaterial(groundMaterial, beanMaterial, { friction: 0, restitution: 0 }));
    world.addContactMaterial(new ContactMaterial(beanMaterial, beanMaterial, { friction: 0, restitution: 0.2 }));

    const roleOf = new Map<Body, Piece['role'] | 'bean'>();
    const centerOf = new Map<Body, Piece>();
    const moving: { piece: Piece; body: Body | null; object: Object3D; position: Vector3; rotation: Quaternion }[] = [];
    const tiles: { piece: Piece; body: Body; object: Object3D; triggeredAt: number | null; gone: boolean }[] = [];
    const fakeDoors: { piece: Piece; object: Object3D }[] = [];
    let gate: Body | null = null;
    let gateObject: Object3D | null = null;

    for (const piece of course.pieces) {
      const [width, height, depth] = piece.size;
      const object = buildPiece(owned, piece);
      const turn = poseQuaternion(piece.pose, piece.pitch);
      object.position.set(piece.pose.x, piece.pose.y, piece.pose.z);
      object.quaternion.copy(turn);
      scene.add(object);
      let body: Body | null = null;
      if (piece.role === 'fakeDoor') fakeDoors.push({ piece, object });
      else if (piece.role !== 'deco') {
        const shape = piece.shape === 'box' ? new Box(new Vec3(width / 2, height / 2, depth / 2)) : new Cylinder(width, width, height, 20);
        body = new Body({
          type: piece.motion ? Body.KINEMATIC : Body.STATIC,
          shape,
          material: groundMaterial,
          collisionFilterGroup: COURSE_GROUP,
          collisionFilterMask: BEAN_GROUP,
        });
        body.position.set(piece.pose.x, piece.pose.y, piece.pose.z);
        body.quaternion.set(turn.x, turn.y, turn.z, turn.w);
        world.addBody(body);
        roleOf.set(body, piece.role);
        centerOf.set(body, piece);
        if (piece.role === 'tile') tiles.push({ piece, body, object, triggeredAt: null, gone: false });
        if (piece.role === 'gate') {
          gate = body;
          gateObject = object;
        }
      }
      if (piece.motion) moving.push({ piece, body, object, position: object.position.clone(), rotation: turn.clone() });
    }

    const player = new Body({
      mass: 1,
      shape: new Sphere(BEAN_RADIUS),
      material: beanMaterial,
      fixedRotation: true,
      linearDamping: 0,
      collisionFilterGroup: BEAN_GROUP,
      collisionFilterMask: COURSE_GROUP | BEAN_GROUP,
    });
    world.addBody(player);
    roleOf.set(player, 'bean');
    let myColor = chosenColors.get(race.raceId) ?? pickColor(new Set());
    chosenColors.set(race.raceId, myColor);
    const myRig = makeBeanRig(owned, meRef.current.id, myColor, null);
    scene.add(myRig.root);

    const remotes = new Map<string, RemoteBean>();
    const keys = new Set<string>();
    let checkpoint = 0;
    let slot = hashOf(meRef.current.id) % SPAWN_SLOTS;
    let spawnedAt = performance.now();
    let yaw = 0;
    let stunnedFor = 0;
    let divingFor = 0;
    let bumpCooldown = 0;
    let grounded = false;
    let groundBody: Body | null = null;
    let jumpWanted = 0;
    let diveQueued = false;
    let finishedAt: number | null = null;
    let lastPhaseKey = '';
    let lastBeep = Number.NaN;
    let wasGrounded = true;
    let falling = false;
    let finishersHeard = 0;
    let frame = 0;
    let last = performance.now();
    let accumulator = 0;

    const spawnTaken = (point: Vec3): boolean =>
      [...remotes.values()].some(
        (remote) =>
          Math.hypot(remote.world.x - point.x, remote.world.z - point.z) < SPAWN_CLEARANCE && Math.abs(remote.world.y - point.y) < 2,
      );
    const respawn = (avoidOthers: boolean): void => {
      const target = course.checkpoints[checkpoint] ?? { distance: 3, height: 0 };
      if (avoidOthers) {
        for (let step = 0; step < SPAWN_SLOTS; step++) {
          const candidate = (slot + step) % SPAWN_SLOTS;
          if (!spawnTaken(spawnPoint(target, candidate))) {
            slot = candidate;
            break;
          }
        }
      }
      player.position.copy(spawnPoint(target, slot));
      player.velocity.set(0, 0, 0);
      const current = raceRef.current;
      yaw = current.phase === 'running' && performance.now() >= (current.startsAt ?? Infinity) ? 0 : Math.PI;
      stunnedFor = 0.3;
      divingFor = 0;
      spawnedAt = performance.now();
    };
    respawn(false);

    const raceTime = (now: number): number => {
      const current = raceRef.current;
      return current.phase === 'running' ? (now - (current.startsAt ?? now)) / 1000 : -Infinity;
    };
    const obstacleTime = (now: number): number => (now - (raceRef.current.startsAt ?? now)) / 1000;

    const frameOf = (index: number): { position: Vector3; rotation: Quaternion } | null => {
      const piece = moving[index];
      return piece ? { position: piece.position.clone(), rotation: piece.rotation.clone() } : null;
    };
    const toWorld = (index: number, local: Vector3): Vector3 => {
      const frameNow = frameOf(index);
      return frameNow ? local.clone().applyQuaternion(frameNow.rotation).add(frameNow.position) : local.clone();
    };
    const toFrame = (index: number, world: Vector3): Vector3 => {
      const frameNow = frameOf(index);
      return frameNow ? world.clone().sub(frameNow.position).applyQuaternion(frameNow.rotation.invert()) : world.clone();
    };

    const surfaceVelocity = (body: Body, point: Vec3): Vec3 => {
      const offset = point.vsub(body.position);
      return body.velocity.vadd(body.angularVelocity.cross(offset));
    };

    const placeMoving = (t: number): void => {
      for (const entry of moving) {
        const motion = entry.piece.motion;
        if (!motion) continue;
        const now = motion(t);
        const next = motion(t + STEP);
        const turn = poseQuaternion(now, entry.piece.pitch);
        entry.position.set(now.x, now.y, now.z);
        entry.rotation.copy(turn);
        entry.object.position.copy(entry.position);
        entry.object.quaternion.copy(turn);
        const { body } = entry;
        if (!body) continue;
        body.position.set(now.x, now.y, now.z);
        body.quaternion.set(turn.x, turn.y, turn.z, turn.w);
        body.velocity.set((next.x - now.x) / STEP, (next.y - now.y) / STEP, (next.z - now.z) / STEP);
        body.angularVelocity.set(0, (next.yaw - now.yaw) / STEP, 0);
      }
    };

    const control = (dt: number): void => {
      const touch = touchRef.current;
      if (touch.jump) jumpWanted = JUMP_BUFFER;
      if (touch.dive) diveQueued = true;
      let ix = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + touch.x;
      let iz = (keys.has('back') ? 1 : 0) - (keys.has('forward') ? 1 : 0) + touch.z;
      const length = Math.hypot(ix, iz);
      if (length > 1) {
        ix /= length;
        iz /= length;
      }
      const elapsed = raceTime(performance.now());
      const frozen = raceRef.current.phase === 'running' && elapsed < 0;
      if (frozen) {
        ix = 0;
        iz = 0;
      }
      stunnedFor = Math.max(0, stunnedFor - dt);
      divingFor = Math.max(0, divingFor - dt);
      bumpCooldown = Math.max(0, bumpCooldown - dt);
      if (Math.hypot(ix, iz) > 0.1 && stunnedFor === 0 && divingFor === 0) {
        const target = faceToward(ix, iz);
        const turn = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
        yaw += turn * Math.min(1, dt * 14);
      }
      if (stunnedFor === 0 && divingFor === 0) {
        const carry = groundBody && grounded ? surfaceVelocity(groundBody, player.position) : new Vec3(0, 0, 0);
        const accel = grounded ? GROUND_ACCEL : AIR_ACCEL;
        const blend = Math.min(1, accel * dt);
        player.velocity.x += (ix * SPEED + carry.x - player.velocity.x) * blend;
        player.velocity.z += (iz * SPEED + carry.z - player.velocity.z) * blend;
      }
      jumpWanted = Math.max(0, jumpWanted - dt);
      if (jumpWanted > 0 && grounded && stunnedFor === 0 && !frozen) {
        player.velocity.y = JUMP_SPEED;
        jumpWanted = 0;
        play('jump');
      }
      if (diveQueued && divingFor === 0 && stunnedFor === 0 && !frozen) {
        divingFor = DIVE_TIME;
        player.velocity.x = -Math.sin(yaw) * DIVE_SPEED;
        player.velocity.z = -Math.cos(yaw) * DIVE_SPEED;
        player.velocity.y = Math.max(player.velocity.y, 4);
        play('dive');
      }
      diveQueued = false;
      touch.jump = false;
      touch.dive = false;
    };

    const readContacts = (now: number): void => {
      grounded = false;
      groundBody = null;
      for (const contact of world.contacts) {
        if (contact.bi !== player && contact.bj !== player) continue;
        const other = contact.bi === player ? contact.bj : contact.bi;
        const upward = contact.bi === player ? -contact.ni.y : contact.ni.y;
        const role = roleOf.get(other);
        if (upward > 0.5 && role !== 'bean') {
          grounded = true;
          groundBody = other;
          if (role === 'tile') {
            const tile = tiles.find((candidate) => candidate.body === other);
            if (tile && tile.triggeredAt === null) {
              tile.triggeredAt = now;
              play('crack');
            }
          }
        }
        if (role === 'hitter' && stunnedFor === 0) {
          const push = surfaceVelocity(other, player.position);
          push.y = 0;
          if (push.length() > 1) {
            push.normalize();
            player.velocity.set(push.x * KNOCK_SPEED, 6, push.z * KNOCK_SPEED);
            stunnedFor = KNOCK_TIME;
            divingFor = 0;
            play('bonk');
          }
        }
        const bumper = role === 'bumper' ? centerOf.get(other) : undefined;
        if (bumper && bumpCooldown === 0) {
          const away = new Vec3(player.position.x - bumper.pose.x, 0, player.position.z - bumper.pose.z);
          if (away.length() > 0.01) {
            away.normalize();
            player.velocity.set(away.x * BUMPER_SPEED, 5, away.z * BUMPER_SPEED);
            stunnedFor = 0.45;
            divingFor = 0;
            bumpCooldown = 0.3;
            play('boing');
          }
        }
        if (role === 'bean' && bumpCooldown === 0) {
          const away = player.position.vsub(other.position);
          away.y = 0;
          if (away.length() < 0.15) {
            const angle = (hashOf(meRef.current.id) % 360) * (Math.PI / 180);
            away.set(Math.cos(angle), 0, Math.sin(angle));
          }
          away.normalize();
          const onTop = upward > 0.5;
          player.velocity.x += away.x * (onTop ? 6 : 5);
          player.velocity.z += away.z * (onTop ? 6 : 5);
          stunnedFor = Math.max(stunnedFor, BUMP_TIME);
          bumpCooldown = onTop ? 0.2 : 0.6;
        }
      }
    };

    const updateTiles = (now: number): void => {
      for (const remote of remotes.values()) {
        for (const tile of tiles) {
          if (tile.triggeredAt !== null || tile.gone) continue;
          const [width, height, depth] = tile.piece.size;
          const top = tile.piece.pose.y + height / 2;
          const over =
            Math.abs(remote.world.x - tile.piece.pose.x) < width / 2 &&
            Math.abs(remote.world.z - tile.piece.pose.z) < depth / 2 &&
            remote.world.y > top &&
            remote.world.y < top + 1.2;
          if (over) tile.triggeredAt = now;
        }
      }
      for (const tile of tiles) {
        if (tile.triggeredAt === null) continue;
        const age = now - tile.triggeredAt;
        if (!tile.gone && age > TILE_FALL_DELAY_MS) {
          tile.gone = true;
          world.removeBody(tile.body);
        }
        if (tile.gone && age > TILE_FALL_DELAY_MS + TILE_RETURN_MS) {
          tile.gone = false;
          tile.triggeredAt = null;
          world.addBody(tile.body);
          tile.object.position.set(tile.piece.pose.x, tile.piece.pose.y, tile.piece.pose.z);
          tile.object.visible = true;
          continue;
        }
        if (!tile.gone) {
          const shake = Math.sin(age / 18) * 0.06;
          tile.object.position.set(tile.piece.pose.x + shake, tile.piece.pose.y, tile.piece.pose.z);
        } else {
          const falling = (age - TILE_FALL_DELAY_MS) / 1000;
          tile.object.position.y = tile.piece.pose.y - 0.5 * 20 * falling * falling;
          tile.object.visible = falling < 1.2;
        }
      }
    };

    const breakDoors = (): void => {
      const beans = [player.position, ...[...remotes.values()].map((remote) => remote.world)];
      for (const door of fakeDoors) {
        if (!door.object.visible) continue;
        const [width] = door.piece.size;
        const hit = beans.some(
          (position) =>
            Math.abs(position.x - door.piece.pose.x) < width / 2 + 0.3 &&
            Math.abs(position.z - door.piece.pose.z) < 0.9 &&
            Math.abs(position.y - door.piece.pose.y) < 2,
        );
        if (!hit) continue;
        door.object.visible = false;
        play('smash');
        confetti.burst(new Vector3(door.piece.pose.x, door.piece.pose.y, door.piece.pose.z), 30);
      }
    };

    const receive = (packet: BeanPacket): void => {
      if (packet.raceId !== raceRef.current.raceId || packet.id === meRef.current.id) return;
      const now = performance.now();
      let remote = remotes.get(packet.id);
      if (!remote) {
        const rig = makeBeanRig(owned, packet.id, packet.color, packet.name);
        scene.add(rig.root);
        const body = new Body({
          type: Body.KINEMATIC,
          shape: new Sphere(BEAN_RADIUS),
          material: beanMaterial,
          collisionFilterGroup: BEAN_GROUP,
          collisionFilterMask: BEAN_GROUP,
        });
        world.addBody(body);
        roleOf.set(body, 'bean');
        remote = {
          packet,
          receivedAt: now,
          frame: -1,
          position: new Vector3(packet.x, packet.y, packet.z),
          world: new Vector3(packet.x, packet.y, packet.z),
          yaw: packet.yaw,
          rig,
          body,
          runningSeen: false,
        };
        remotes.set(packet.id, remote);
      }
      if (packet.color !== remote.packet.color) recolorBean(remote.rig, packet.color);
      remote.packet = packet;
      remote.receivedAt = now;
      if (raceRef.current.phase === 'running') remote.runningSeen = true;
      if (packet.color === myColor && packet.id < meRef.current.id) {
        myColor = pickColor(new Set([...remotes.values()].map((known) => known.packet.color)));
        chosenColors.set(raceRef.current.raceId, myColor);
        recolorBean(myRig, myColor);
      }
    };
    const unsubscribe = subscribeBeans(receive);

    const isTyping = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    const keyName = (code: string): string | null => {
      if (code === 'KeyW' || code === 'ArrowUp') return 'forward';
      if (code === 'KeyS' || code === 'ArrowDown') return 'back';
      if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
      if (code === 'KeyD' || code === 'ArrowRight') return 'right';
      return null;
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (isTyping(event.target)) return;
      event.stopPropagation();
      const name = keyName(event.code);
      if (name) keys.add(name);
      if (event.code === 'Space') jumpWanted = JUMP_BUFFER;
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') diveQueued = true;
      if (name || event.code === 'Space') event.preventDefault();
    };
    const handleKeyUp = (event: KeyboardEvent): void => {
      const name = keyName(event.code);
      if (name) keys.delete(name);
    };
    const handleBlur = (): void => {
      keys.clear();
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleBlur);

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

    const cameraTarget = new Vector3();
    let measureStart = 0;
    let measureFrames = 0;
    const adaptQuality = (now: number, interval: number): void => {
      if (interval > 250 || now - spawnedAt < SPAWN_SETTLE_MS) {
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
    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw);
      const budget = !POINTER_CAN_HOVER && raceRef.current.phase === 'lobby' ? 1000 / 30 : FRAME_BUDGET_MS;
      if (now - last < budget) return;
      if (budget === FRAME_BUDGET_MS) adaptQuality(now, now - last);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const current = raceRef.current;
      const elapsed = raceTime(now);
      const phaseKey = `${current.raceId}:${current.phase}`;
      if (phaseKey !== lastPhaseKey) {
        lastPhaseKey = phaseKey;
        if (current.phase === 'running') {
          const known = [meRef.current.id, ...remotes.keys()].sort();
          slot = Math.max(0, known.indexOf(meRef.current.id));
          checkpoint = 0;
          finishedAt = null;
          respawn(false);
        }
      }
      if (gate && gateObject) {
        const open = current.phase === 'running' && elapsed >= 0;
        if (open && gateObject.visible) {
          world.removeBody(gate);
          gateObject.visible = false;
        } else if (!open && !gateObject.visible) {
          world.addBody(gate);
          gateObject.visible = true;
        }
      }
      if (current.phase === 'running' && elapsed > -3.2 && elapsed < 0.4) {
        const second = Math.ceil(-elapsed);
        if (second !== lastBeep) {
          lastBeep = second;
          play(second <= 0 ? 'go' : 'beep');
          if (second <= 0) confetti.burst(new Vector3(0, 4, -14), 80);
        }
      }

      placeMoving(obstacleTime(now));
      for (const [id, remote] of remotes) {
        if (now - remote.receivedAt > REMOTE_TIMEOUT_MS) {
          disposeFace(remote.rig.face);
          scene.remove(remote.rig.root);
          world.removeBody(remote.body);
          remotes.delete(id);
          continue;
        }
        const ahead = Math.min(0.2, (now - remote.receivedAt) / 1000);
        const { packet } = remote;
        const frame = packet.on !== undefined && moving[packet.on] ? packet.on : -1;
        if (frame !== remote.frame) {
          remote.position = frame >= 0 ? toFrame(frame, remote.world) : remote.world.clone();
          remote.frame = frame;
        }
        const predicted = new Vector3(packet.x + packet.vx * ahead, packet.y + packet.vy * ahead, packet.z + packet.vz * ahead);
        remote.position.lerp(predicted, Math.min(1, dt * 12));
        remote.world = frame >= 0 ? toWorld(frame, remote.position) : remote.position.clone();
        remote.yaw += Math.atan2(Math.sin(packet.yaw - remote.yaw), Math.cos(packet.yaw - remote.yaw)) * Math.min(1, dt * 12);
        remote.body.position.set(remote.world.x, remote.world.y, remote.world.z);
        remote.body.velocity.set(packet.vx, packet.vy, packet.vz);
        remote.rig.root.position.copy(remote.world);
        const remoteYaw = remote.yaw + (frame >= 0 ? (moving[frame]?.piece.motion?.(obstacleTime(now)).yaw ?? 0) : 0);
        remote.rig.root.rotation.set(packet.dive === true ? -1.25 : 0, remoteYaw, 0, 'YXZ');
        animateBean(remote.rig, {
          speed: Math.hypot(packet.vx, packet.vz),
          airborne: Math.abs(packet.vy) > 1.5,
          diving: packet.dive === true,
          stunned: packet.stun === true,
          dt,
        });
      }

      if (current.phase === 'lobby' && now - spawnedAt < SPAWN_SETTLE_MS && spawnTaken(player.position)) respawn(true);

      accumulator += dt;
      while (accumulator >= STEP) {
        control(STEP);
        world.step(STEP);
        readContacts(now);
        accumulator -= STEP;
      }
      updateTiles(now);
      breakDoors();

      const distance = -player.position.z;
      const reached = course.checkpoints.findLastIndex((point) => distance >= point.distance && player.position.y > point.height - 0.5);
      if (reached > checkpoint) {
        checkpoint = reached;
        if (current.phase === 'running' && elapsed > 0) play('checkpoint');
      }
      if (!falling && player.position.y < course.checkpoints[checkpoint]!.height - 4) {
        falling = true;
        play('fall');
      }
      if (player.position.y < course.fallHeight) {
        respawn(true);
        falling = false;
        play('respawn');
      }
      if (grounded && !wasGrounded && player.velocity.y > -2) play('land');
      wasGrounded = grounded;
      if (
        current.phase === 'running' &&
        elapsed > 0 &&
        finishedAt === null &&
        distance >= course.finishDistance &&
        player.position.y > course.finishHeight - 1
      ) {
        finishedAt = elapsed;
        callbacksRef.current.onFinish(elapsed * 1000, myColor);
        play('finish');
        confetti.burst(new Vector3(player.position.x, player.position.y + 1, player.position.z), 120);
      }
      const othersFinished = [...remotes.values()].filter((remote) => remote.packet.finished).length;
      if (othersFinished > finishersHeard) {
        finishersHeard = othersFinished;
        play('cheer');
        confetti.burst(new Vector3(0, course.finishHeight + 6, -course.finishDistance), 50);
      }

      myRig.root.position.set(player.position.x, player.position.y, player.position.z);
      myRig.root.rotation.set(divingFor > 0 ? -1.25 : 0, yaw, 0, 'YXZ');
      animateBean(myRig, {
        speed: Math.hypot(player.velocity.x, player.velocity.z),
        airborne: !grounded,
        diving: divingFor > 0,
        stunned: stunnedFor > 0 && divingFor === 0,
        dt,
      });

      cameraTarget.set(player.position.x * 0.55, player.position.y + 5.8, player.position.z + 10.5);
      camera.position.lerp(cameraTarget, Math.min(1, dt * 5));
      camera.lookAt(player.position.x * 0.75, player.position.y + 0.6, player.position.z - 7);
      environment.update(dt, camera.position);
      confetti.update(dt);
      sun.position.set(player.position.x + 12, player.position.y + 30, player.position.z + 10);
      sun.target.position.set(player.position.x, player.position.y, player.position.z - 8);
      renderer.render(scene, camera);
    };
    const sendState = (): void => {
      const now = performance.now();
      const current = raceRef.current;
      const riding = grounded && groundBody ? moving.findIndex((piece) => piece.body === groundBody) : -1;
      const here = new Vector3(player.position.x, player.position.y, player.position.z);
      const local = riding >= 0 ? toFrame(riding, here) : here;
      const carried = riding >= 0 && groundBody ? surfaceVelocity(groundBody, player.position) : new Vec3(0, 0, 0);
      const relative = new Vector3(player.velocity.x - carried.x, player.velocity.y - carried.y, player.velocity.z - carried.z);
      const frameNow = riding >= 0 ? frameOf(riding) : null;
      if (frameNow) relative.applyQuaternion(frameNow.rotation.invert());
      const pieceYaw = riding >= 0 ? (moving[riding]?.piece.motion?.(obstacleTime(now)).yaw ?? 0) : 0;
      const round = (value: number, places: number): number => Math.round(value * places) / places;
      callbacksRef.current.onSendBean({
        raceId: current.raceId,
        id: meRef.current.id,
        name: meRef.current.name,
        color: myColor,
        x: round(local.x, 100),
        y: round(local.y, 100),
        z: round(local.z, 100),
        vx: round(relative.x, 100),
        vy: round(relative.y, 100),
        vz: round(relative.z, 100),
        yaw: round(yaw - pieceYaw, 1000),
        finished: finishedAt !== null,
        on: riding,
        dive: divingFor > 0,
        stun: stunnedFor > 0.3,
        face: trackedStream && myFaceBox ? [round(myFaceBox.x, 1000), round(myFaceBox.y, 1000), round(myFaceBox.size, 1000)] : undefined,
      });
    };
    const refreshHud = (): void => {
      const now = performance.now();
      const elapsed = raceTime(now);
      const person = (remote: RemoteBean): RacePerson => ({ id: remote.packet.id, name: remote.packet.name, color: remote.packet.color });
      const next: HudView = {
        raceTime: elapsed,
        myColor,
        lobby: [...remotes.values()].map(person),
        runners: [...remotes.values()].filter((remote) => remote.runningSeen).map(person),
        myTimeMs: finishedAt === null ? null : finishedAt * 1000,
      };
      setHud((current) => (sameHud(current, next) ? current : next));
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
    const faceTimer = setInterval(refreshFaces, FACE_REFRESH_MS);
    refreshFaces();
    const sendTimer = setInterval(sendState, SEND_EVERY_MS);
    const hudTimer = setInterval(refreshHud, HUD_REFRESH_MS);
    sendState();
    refreshHud();
    let stopped = false;
    fit();
    camera.position.set(0, 6, 12);
    camera.lookAt(0, 0.6, -7);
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
      clearInterval(sendTimer);
      clearInterval(hudTimer);
      clearInterval(faceTimer);
      stopTracking?.();
      disposeFace(myRig.face);
      for (const remote of remotes.values()) disposeFace(remote.rig.face);
      unsubscribe();
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleBlur);
      resizeObserver.disconnect();
      disposeOwned(owned);
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    };
  }, [race.raceId, race.seed, subscribeBeans]);

  const running = race.phase === 'running';
  const countdown = running && hud.raceTime < 0.6;
  const finishedIds = new Set(finishes.map((finish) => finish.playerId));
  const meInRace = { ...me, color: hud.myColor || me.color };
  const everyoneIn = [meInRace, ...hud.runners];
  const allFinished = running && hud.raceTime > 0 && everyoneIn.every((person) => finishedIds.has(person.id));
  const over = running && (hud.raceTime > RACE_TIME_LIMIT_S || allFinished);
  const myPlace = finishes.findIndex((finish) => finish.playerId === me.id);
  const unfinished = everyoneIn.filter((person) => !finishedIds.has(person.id));
  const lobbyPeople = [meInRace, ...hud.lobby];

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
    maxWidth: 'calc(100% - 24px)',
    maxHeight: 'calc(100% - 84px)',
    overflowY: 'auto',
  } as const;

  return (
    <div
      role="application"
      aria-label={translate('Obstacle race')}
      style={{ position: 'absolute', inset: 0, zIndex: 27, userSelect: 'none' }}
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />

      <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, height: ACTIVITY_CLOSE_SIZE, pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Button
          size="sm"
          variant="outline"
          color="secondary"
          uniform
          pill
          accessibility={{ label: muted ? translate('Turn the game sound on') : translate('Mute the game') }}
          onPress={() => {
            setMuted((current) => !current);
          }}
          style={{ backgroundColor: palette.bg }}
        >
          <Glyph icon={muted ? IconMute : IconVolumeFull} size={ICON_SIZE} color={palette.link} />
        </Button>
      </div>

      {running && !countdown && !over ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 16px',
            borderRadius: 999,
            backgroundColor: palette.bg,
            border: `1px solid ${palette.border}`,
            fontFamily: fontName.head,
            fontSize: 20,
            color: palette.link,
            whiteSpace: 'nowrap',
          }}
        >
          {translate('{0}  ·  {1}/{2} finished', formatTime(hud.raceTime), finishes.length, everyoneIn.length)}
        </div>
      ) : null}

      {countdown ? (
        <div
          aria-live="assertive"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            fontFamily: fontName.head,
            fontSize: 140,
            color: '#ffffff',
            textShadow: '0 4px 0 #7b5cff',
          }}
        >
          {!Number.isFinite(hud.raceTime) ? '' : hud.raceTime < 0 ? String(Math.ceil(-hud.raceTime)) : translate('GO!')}
        </div>
      ) : null}

      {hud.myTimeMs !== null && !over ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: '22%',
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            fontFamily: fontName.head,
            fontSize: 56,
            color: '#ffffff',
            textShadow: '0 3px 0 #ff4f8b',
            whiteSpace: 'nowrap',
          }}
        >
          {myPlace >= 0 ? translate('Finished {0}', placeLabel(myPlace)) : translate('Finished!')}
        </div>
      ) : null}

      {!running ? (
        <div
          style={{
            ...panel,
            position: 'absolute',
            left: '50%',
            bottom: 12,
            transform: 'translateX(-50%)',
            width: 600,
            padding: 14,
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>
            <Text
              text={translate('Obstacle race · {0}', lobbyPeople.map((person) => person.name).join(', '))}
              size="sm"
              fontWeight="semibold"
              color="link"
            />
            <Text
              text={
                POINTER_CAN_HOVER
                  ? translate('WASD or arrows to move, Space to jump, Shift to dive. A new course every race.')
                  : translate('Stick to move, buttons to jump and dive. A new course every race.')
              }
              size="2xs"
              color="secondary"
            />
          </div>
          <Button size="md" variant="primary" pill label={translate('Start the race')} onPress={onStart} />
        </div>
      ) : null}

      {over ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(20, 21, 23, 0.35)',
          }}
        >
          <div role="dialog" aria-label={translate('Race results')} style={panel}>
            <Text text={translate('Results')} size="lg" fontWeight="semibold" color="link" />
            {finishes.map((finish, index) => (
              <div key={finish.playerId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 32, fontSize: 22, textAlign: 'center' }}>{placeLabel(index)}</span>
                <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: finish.color, flex: 'none' }} />
                <Text
                  text={finish.playerId === me.id ? translate('{0} (you)', finish.name) : finish.name}
                  size="sm"
                  color="link"
                  style={{ flexGrow: 1 }}
                />
                <Text text={formatTime(finish.timeMs / 1000)} size="sm" color="secondary" />
              </div>
            ))}
            {unfinished.map((person) => (
              <div key={person.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 32, textAlign: 'center' }}>–</span>
                <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: person.color, flex: 'none' }} />
                <Text
                  text={person.id === me.id ? translate('{0} (you)', person.name) : person.name}
                  size="sm"
                  color="secondary"
                  style={{ flexGrow: 1 }}
                />
                <Text text={translate('Did not finish')} size="sm" color="secondary" />
              </div>
            ))}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
              <Button size="md" variant="outline" color="secondary" pill label={translate('Leave the race')} onPress={onLeave} />
              <Button size="md" variant="primary" pill label={translate('Race again')} onPress={onRaceAgain} />
            </div>
          </div>
        </div>
      ) : null}

      {POINTER_CAN_HOVER || !running || over ? null : (
        <>
          <div
            aria-label={translate('Move')}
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
              touchRef.current.x = dx / length;
              touchRef.current.z = dy / length;
              setStick({ x: (dx / length) * 36, y: (dy / length) * 36 });
            }}
            onPointerUp={() => {
              stickRef.current = null;
              touchRef.current.x = 0;
              touchRef.current.z = 0;
              setStick({ x: 0, y: 0 });
            }}
            onPointerCancel={() => {
              stickRef.current = null;
              touchRef.current.x = 0;
              touchRef.current.z = 0;
              setStick({ x: 0, y: 0 });
            }}
            style={{
              position: 'absolute',
              left: 10,
              bottom: 16,
              touchAction: 'none',
              width: 128,
              height: 128,
              borderRadius: 999,
              backgroundColor: 'rgba(255, 255, 255, 0.45)',
              border: '2px solid rgba(255, 255, 255, 0.8)',
              pointerEvents: 'auto',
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
          <div style={{ position: 'absolute', right: 10, bottom: 16, display: 'flex', gap: 8, pointerEvents: 'auto', touchAction: 'none' }}>
            {(['dive', 'jump'] as const).map((action) => (
              <button
                key={action}
                type="button"
                aria-label={action === 'jump' ? translate('Jump') : translate('Dive')}
                onPointerDown={() => {
                  touchRef.current[action] = true;
                }}
                style={{
                  width: action === 'jump' ? 88 : 64,
                  height: action === 'jump' ? 88 : 64,
                  borderRadius: 999,
                  border: 'none',
                  backgroundColor: action === 'jump' ? '#ff4f8b' : '#7b5cff',
                  color: '#ffffff',
                  fontFamily: fontName.head,
                  fontSize: 16,
                }}
              >
                {action === 'jump' ? translate('Jump') : translate('Dive')}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default memo(BeanRace);
