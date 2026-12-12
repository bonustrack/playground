import { Body, Box, ContactMaterial, Cylinder, Material, Plane, Vec3, World } from 'cannon-es';
import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ROLL_3D_MS } from '../items';
import type { RollView } from '../rollEngine';
import { PIP_SPOTS } from '../pips';

export interface Roller3D {
  id: string;
  kind: 'die' | 'coin';
  x: number;
  y: number;
  size: number;
  roll: RollView | undefined;
}

interface Pose {
  position: Vector3;
  rotation: Quaternion;
}

interface Actor {
  mesh: Mesh;
  kind: Roller3D['kind'];
  shownRollId: string | null;
  rest: Quaternion;
  flight: { poses: Pose[]; startedAt: number; from: Quaternion } | null;
}

const CAMERA_HEIGHT = 3600;
const UP = new Vector3(0, 0, 1);
const STEP_SECONDS = 1 / 120;
const STEPS_PER_POSE = 2;
const POSE_MS = STEP_SECONDS * STEPS_PER_POSE * 1000;
const LIFT_MS = 200;
const SETTLE_POSES = 9;
const MAX_FLIGHT_POSES = Math.floor((ROLL_3D_MS - LIFT_MS) / POSE_MS) - SETTLE_POSES;
const COIN_THICKNESS = 0.1;
const MAX_TRAVEL = 1.6;
const TEXTURE_SIZE = 512;
const DIE_FACES = [
  { value: 1, normal: new Vector3(1, 0, 0) },
  { value: 4, normal: new Vector3(-1, 0, 0) },
  { value: 2, normal: new Vector3(0, 1, 0) },
  { value: 3, normal: new Vector3(0, -1, 0) },
  { value: 0, normal: new Vector3(0, 0, 1) },
  { value: 5, normal: new Vector3(0, 0, -1) },
];
const COIN_FACES = [
  { value: 0, normal: new Vector3(0, 1, 0) },
  { value: 1, normal: new Vector3(0, -1, 0) },
];
const UNROLLED_REST = {
  die: new Quaternion().setFromUnitVectors(new Vector3(1, 1, 1).normalize(), UP),
  coin: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.6),
};

function seededRandom(text: string): () => number {
  let state = 2166136261;
  for (const character of text) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
}

function facesOf(kind: Roller3D['kind']): typeof DIE_FACES {
  return kind === 'die' ? DIE_FACES : COIN_FACES;
}

export function faceUp(kind: Roller3D['kind'], rotation: Quaternion): { value: number; normal: Vector3 } {
  let best = facesOf(kind)[0] ?? { value: 0, normal: UP };
  let bestHeight = -Infinity;
  for (const face of facesOf(kind)) {
    const height = face.normal.clone().applyQuaternion(rotation).z;
    if (height > bestHeight) {
      best = face;
      bestHeight = height;
    }
  }
  return best;
}

export function restFor(kind: Roller3D['kind'], value: number, rollId: string): Quaternion {
  const normal = facesOf(kind).find((face) => face.value === value)?.normal ?? UP;
  const flat = new Quaternion().setFromUnitVectors(normal, UP);
  const turn = new Quaternion().setFromAxisAngle(UP, seededRandom(rollId)() * Math.PI * 2);
  return turn.multiply(flat);
}

export function simulateThrow(kind: Roller3D['kind'], value: number, rollId: string): Pose[] {
  const random = seededRandom(rollId);
  const world = new World({ gravity: new Vec3(0, 0, -30) });
  world.allowSleep = true;
  const table = new Material('table');
  const piece = new Material('piece');
  world.addContactMaterial(
    new ContactMaterial(table, piece, { friction: kind === 'die' ? 0.32 : 0.45, restitution: kind === 'die' ? 0.42 : 0.3 }),
  );
  world.addBody(new Body({ type: Body.STATIC, shape: new Plane(), material: table }));

  const shape = kind === 'die' ? new Box(new Vec3(0.5, 0.5, 0.5)) : new Cylinder(0.5, 0.5, COIN_THICKNESS, 20);
  const body = new Body({ mass: 1, shape, material: piece, allowSleep: true, sleepSpeedLimit: 0.25, sleepTimeLimit: 0.12 });
  body.linearDamping = 0.12;
  body.angularDamping = kind === 'die' ? 0.2 : 0.35;
  const heading = random() * Math.PI * 2;
  const speed = kind === 'die' ? 0.6 + random() * 0.9 : 0.3 + random() * 0.5;
  body.position.set(0, 0, 1.6);
  body.velocity.set(Math.cos(heading) * speed, Math.sin(heading) * speed, kind === 'die' ? 7.5 + random() * 2 : 10 + random() * 2);
  const spin = (): number => (random() - 0.5) * 2;
  if (kind === 'die') body.angularVelocity.set(spin() * 22, spin() * 22, spin() * 12);
  else body.angularVelocity.set(Math.cos(heading + 1.5) * 26, Math.sin(heading + 1.5) * 26, spin() * 3);
  body.quaternion.setFromEuler(random() * 6, random() * 6, random() * 6);
  world.addBody(body);

  const poses: Pose[] = [];
  const record = (): void => {
    const { position, quaternion } = body;
    poses.push({
      position: new Vector3(position.x, position.y, position.z),
      rotation: new Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w),
    });
  };
  record();
  while (poses.length < MAX_FLIGHT_POSES && body.sleepState !== Body.SLEEPING) {
    for (let step = 0; step < STEPS_PER_POSE; step++) world.step(STEP_SECONDS);
    record();
  }

  const last = poses.at(-1);
  if (!last) return poses;
  const landed = faceUp(kind, last.rotation);
  const flat = new Quaternion().setFromUnitVectors(landed.normal.clone().applyQuaternion(last.rotation), UP).multiply(last.rotation);
  const restHeight = kind === 'die' ? 0.5 : COIN_THICKNESS / 2;
  for (let settle = 1; settle <= SETTLE_POSES; settle++) {
    const progress = settle / SETTLE_POSES;
    poses.push({
      position: new Vector3(last.position.x, last.position.y, last.position.z + (restHeight - last.position.z) * progress),
      rotation: last.rotation.clone().slerp(flat, progress),
    });
  }

  const wanted = facesOf(kind).find((face) => face.value === value)?.normal ?? landed.normal;
  const relabel = new Quaternion().setFromUnitVectors(wanted, landed.normal);
  const landedAt = last.position.clone();
  const travelled = Math.max(...poses.map((pose) => Math.hypot(pose.position.x - landedAt.x, pose.position.y - landedAt.y)));
  const shrink = Math.min(1, MAX_TRAVEL / Math.max(travelled, 0.001));
  for (const pose of poses) {
    pose.rotation.multiply(relabel);
    pose.position.x = (pose.position.x - landedAt.x) * shrink;
    pose.position.y = (pose.position.y - landedAt.y) * shrink;
  }
  return poses;
}

function canvasOf(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  return canvas;
}

function textureOf(canvas: HTMLCanvasElement, color: boolean): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

type DieLayer = 'color' | 'bump' | 'rough';

function drawDieFace(context: CanvasRenderingContext2D, value: number, layer: DieLayer): void {
  const size = TEXTURE_SIZE;
  if (layer === 'color') {
    const body = context.createRadialGradient(size * 0.45, size * 0.42, size * 0.05, size / 2, size / 2, size * 0.75);
    body.addColorStop(0, '#f9f7f1');
    body.addColorStop(1, '#ece6d8');
    context.fillStyle = body;
  } else {
    context.fillStyle = layer === 'bump' ? '#ffffff' : gray(0.32);
  }
  context.fillRect(0, 0, size, size);
  for (const [x, y] of PIP_SPOTS[value] ?? []) {
    const cx = (x / 100) * size;
    const cy = (y / 100) * size;
    const radius = size * (value === 0 ? 0.118 : 0.083);
    const pip = context.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.1);
    if (layer === 'bump') {
      pip.addColorStop(0, '#000000');
      pip.addColorStop(0.72, '#000000');
      pip.addColorStop(1, '#ffffff');
    } else if (layer === 'rough') {
      pip.addColorStop(0, gray(0.9));
      pip.addColorStop(0.9, gray(0.9));
      pip.addColorStop(1, gray(0.32));
    } else {
      pip.addColorStop(0, '#2a2a2e');
      pip.addColorStop(0.7, '#141416');
      pip.addColorStop(0.9, '#0a0a0b');
      pip.addColorStop(1, '#8d8678');
    }
    context.fillStyle = pip;
    context.beginPath();
    context.arc(cx, cy, radius * 1.1, 0, Math.PI * 2);
    context.fill();
  }
}

function dieMaterials(): MeshPhysicalMaterial[] {
  const layer = (value: number, kind: DieLayer): CanvasTexture =>
    textureOf(
      canvasOf(TEXTURE_SIZE, TEXTURE_SIZE, (context) => {
        drawDieFace(context, value, kind);
      }),
      kind === 'color',
    );
  return DIE_FACES.map(({ value }) => {
    const bump = layer(value, 'bump');
    return new MeshPhysicalMaterial({
      map: layer(value, 'color'),
      bumpMap: bump,
      clearcoatMap: bump,
      roughnessMap: layer(value, 'rough'),
      bumpScale: 2.5,
      roughness: 1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.45,
    });
  });
}

const COIN_FONT = 'Calibre-Semibold, system-ui, sans-serif';
const COIN_GOLD = [236, 190, 92] as const;
const HEAD_PROFILE = new Path2D(
  'M62 14C48 12 36 20 34 32C33 36 32 38 30 41L24 50C26 52 29 52 31 52C31 55 30 57 31 58C29 60 30 62 32 62C31 65 32 68 36 69C38 70 40 72 40 76L38 88L70 90C68 82 70 76 74 72C82 64 84 52 82 40C80 24 72 15 62 14Z',
);

function gray(level: number): string {
  const channel = Math.round(level * 255);
  return `rgb(${channel},${channel},${channel})`;
}

function arcText(context: CanvasRenderingContext2D, text: string, radius: number, size: number, top: boolean): void {
  const middle = TEXTURE_SIZE / 2;
  context.font = `${size}px ${COIN_FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const gap = size * 0.14;
  const letters = text.split('');
  const widths = letters.map((letter) => context.measureText(letter).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (text.length - 1);
  const direction = top ? 1 : -1;
  let angle = (top ? -Math.PI / 2 : Math.PI / 2) - (direction * total) / 2 / radius;
  letters.forEach((letter, index) => {
    const width = widths[index] ?? 0;
    const at = angle + (direction * width) / 2 / radius;
    context.save();
    context.translate(middle + Math.cos(at) * radius, middle + Math.sin(at) * radius);
    context.rotate(at + (direction * Math.PI) / 2);
    context.fillText(letter, 0, 0);
    context.restore();
    angle += (direction * (width + gap)) / radius;
  });
}

function laurel(context: CanvasRenderingContext2D, radius: number, from: number, to: number, leaves: number, leafSize: number): void {
  const middle = TEXTURE_SIZE / 2;
  context.lineWidth = leafSize * 0.28;
  context.beginPath();
  context.arc(middle, middle, radius, from, to, to < from);
  context.stroke();
  for (let index = 0; index <= leaves; index++) {
    const angle = from + ((to - from) * index) / leaves;
    for (const side of [-1, 1]) {
      const distance = radius + side * leafSize * 0.55;
      context.save();
      context.translate(middle + Math.cos(angle) * distance, middle + Math.sin(angle) * distance);
      context.rotate(angle + Math.PI / 2 + side * 0.6 * Math.sign(to - from));
      context.beginPath();
      context.ellipse(0, 0, leafSize * 0.32, leafSize * 0.8, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }
}

function drawCoinHeight(context: CanvasRenderingContext2D, side: number): void {
  const size = TEXTURE_SIZE;
  const middle = size / 2;
  context.fillStyle = gray(0.3);
  context.fillRect(0, 0, size, size);
  const rim = context.createRadialGradient(middle, middle, size * 0.43, middle, middle, size * 0.5);
  rim.addColorStop(0, gray(0.3));
  rim.addColorStop(0.18, gray(0.95));
  rim.addColorStop(0.75, gray(1));
  rim.addColorStop(1, gray(0.7));
  context.fillStyle = rim;
  context.beginPath();
  context.arc(middle, middle, size * 0.5, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = gray(0.85);
  for (let index = 0; index < 72; index++) {
    const angle = (index / 72) * Math.PI * 2;
    context.beginPath();
    context.arc(middle + Math.cos(angle) * size * 0.415, middle + Math.sin(angle) * size * 0.415, size * 0.0085, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = gray(0.92);
  context.strokeStyle = gray(0.92);
  if (side === 0) {
    arcText(context, 'HEADS', size * 0.345, size * 0.075, true);
    arcText(context, '2026', size * 0.345, size * 0.06, false);
    const box = size * 0.56;
    context.save();
    context.translate(middle - box * 0.53, middle - box * 0.5);
    context.scale(box / 100, box / 100);
    const relief = context.createRadialGradient(58, 46, 4, 54, 50, 46);
    relief.addColorStop(0, gray(1));
    relief.addColorStop(1, gray(0.62));
    context.fillStyle = relief;
    context.fill(HEAD_PROFILE);
    context.strokeStyle = gray(0.45);
    context.lineWidth = 1.6;
    context.beginPath();
    context.ellipse(62, 50, 3, 5, 0, -1.3, 2.3);
    context.moveTo(36.5, 39.5);
    context.quadraticCurveTo(40, 37.6, 43.5, 39.8);
    context.moveTo(37.5, 42.4);
    context.quadraticCurveTo(40, 41.4, 42.5, 42.2);
    context.moveTo(54, 37);
    context.quadraticCurveTo(66, 31, 78, 40);
    context.moveTo(58, 42);
    context.quadraticCurveTo(70, 38, 80, 48);
    context.moveTo(68, 58);
    context.quadraticCurveTo(76, 57, 80, 52);
    context.stroke();
    context.fillStyle = gray(0.98);
    context.strokeStyle = gray(0.98);
    for (let index = 0; index < 8; index++) {
      const angle = -2.4 + index * 0.24;
      context.save();
      context.translate(60 + Math.cos(angle) * 26, 44 + Math.sin(angle) * 26);
      context.rotate(angle + Math.PI / 2 - 0.5);
      context.beginPath();
      context.ellipse(0, 0, 2.4, 5.6, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    context.restore();
  } else {
    arcText(context, 'PLAYGROUND', size * 0.345, size * 0.062, true);
    laurel(context, size * 0.24, Math.PI * 0.62, Math.PI * 1.32, 7, size * 0.045);
    laurel(context, size * 0.24, Math.PI * 0.38, -Math.PI * 0.32, 7, size * 0.045);
    context.font = `${size * 0.13}px ${COIN_FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('TAILS', middle, middle + size * 0.035);
    context.beginPath();
    for (let point = 0; point < 10; point++) {
      const angle = -Math.PI / 2 + (point * Math.PI) / 5;
      const reach = point % 2 === 0 ? size * 0.045 : size * 0.018;
      context.lineTo(middle + Math.cos(angle) * reach, middle - size * 0.085 + Math.sin(angle) * reach);
    }
    context.fill();
  }
}

function coinColorFrom(height: HTMLCanvasElement): HTMLCanvasElement {
  return canvasOf(height.width, height.height, (context) => {
    context.drawImage(height, 0, 0);
    const image = context.getImageData(0, 0, height.width, height.height);
    const { data } = image;
    for (let index = 0; index < data.length; index += 4) {
      const level = (data[index] ?? 0) / 255;
      const shade = 0.6 + level * 0.4;
      data[index] = COIN_GOLD[0] * shade;
      data[index + 1] = COIN_GOLD[1] * shade;
      data[index + 2] = COIN_GOLD[2] * shade;
    }
    context.putImageData(image, 0, 0);
  });
}

function coinMaterials(): { materials: MeshStandardMaterial[]; redraw: () => void } {
  const reeding = (color: boolean): CanvasTexture => {
    const texture = textureOf(
      canvasOf(32, 4, (context) => {
        for (let x = 0; x < 32; x++) {
          const level = 0.5 + 0.5 * Math.cos((x / 32) * Math.PI * 2);
          context.fillStyle = color
            ? `rgb(${COIN_GOLD.map((channel) => Math.round(channel * (0.55 + level * 0.45))).join(',')})`
            : gray(level);
          context.fillRect(x, 0, 1, 4);
        }
      }),
      color,
    );
    texture.wrapS = RepeatWrapping;
    texture.repeat.set(110, 1);
    return texture;
  };
  const edge = new MeshStandardMaterial({ map: reeding(true), bumpMap: reeding(false), bumpScale: 2, metalness: 1, roughness: 0.4 });
  const faces = [0, 1].map((side) => {
    const height = canvasOf(TEXTURE_SIZE, TEXTURE_SIZE, (context) => drawCoinHeight(context, side));
    return {
      side,
      height,
      material: new MeshStandardMaterial({
        map: textureOf(coinColorFrom(height), true),
        bumpMap: textureOf(height, false),
        roughnessMap: textureOf(height, false),
        bumpScale: 3,
        metalness: 1,
        roughness: 0.62,
      }),
    };
  });
  const redraw = (): void => {
    for (const face of faces) {
      const context = face.height.getContext('2d');
      if (!context) continue;
      drawCoinHeight(context, face.side);
      const { map, bumpMap, roughnessMap } = face.material;
      if (map) {
        map.image = coinColorFrom(face.height);
        map.needsUpdate = true;
      }
      if (bumpMap) bumpMap.needsUpdate = true;
      if (roughnessMap) roughnessMap.needsUpdate = true;
    }
  };
  return { materials: [edge, ...faces.map((face) => face.material)], redraw };
}

export default function DiceLayer({ rollers, onReady }: { rollers: Roller3D[]; onReady: () => void }): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rollersRef = useRef(rollers);
  const wakeRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    rollersRef.current = rollers;
    wakeRef.current();
  }, [rollers]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.toneMapping = NeutralToneMapping;

    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    scene.environment = environment;
    scene.environmentRotation.set(0, 0, 0);
    const camera = new PerspectiveCamera(30, 1, 10, CAMERA_HEIGHT * 2);
    const sun = new DirectionalLight('#ffffff', 1.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    scene.add(new AmbientLight('#ffffff', 0.35), sun, sun.target);
    const table = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.24 }));
    table.receiveShadow = true;
    scene.add(table);

    const geometries: Record<Roller3D['kind'], BufferGeometry> = {
      die: new RoundedBoxGeometry(1, 1, 1, 6, 0.14),
      coin: new CylinderGeometry(0.5, 0.5, COIN_THICKNESS, 96),
    };
    const coin = coinMaterials();
    const materials = { die: dieMaterials(), coin: coin.materials };
    void document.fonts.load(`40px ${COIN_FONT}`).then(
      () => {
        coin.redraw();
        wakeRef.current();
      },
      () => undefined,
    );
    const actors = new Map<string, Actor>();
    let frame = 0;
    let width = 0;
    let height = 0;

    const fitToCanvas = (): void => {
      if (canvas.clientWidth === width && canvas.clientHeight === height) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.fov = (Math.atan(height / 2 / CAMERA_HEIGHT) * 360) / Math.PI;
      camera.position.set(width / 2, -height / 2, CAMERA_HEIGHT);
      camera.lookAt(width / 2, -height / 2, 0);
      camera.updateProjectionMatrix();
      const reach = Math.max(width, height);
      sun.position.set(width / 2 - reach * 0.25, -height / 2 + reach * 0.35, reach * 1.4);
      sun.target.position.set(width / 2, -height / 2, 0);
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 });
      sun.shadow.camera.updateProjectionMatrix();
      table.scale.set(reach * 4, reach * 4, 1);
      table.position.set(width / 2, -height / 2, 0);
    };

    const draw = (): void => {
      frame = 0;
      const now = performance.now();
      fitToCanvas();
      let moving = false;
      const present = new Set<string>();

      for (const roller of rollersRef.current) {
        present.add(roller.id);
        const rollId = roller.roll?.rollId ?? null;
        const value = roller.roll?.value ?? null;
        let actor = actors.get(roller.id);
        if (!actor) {
          const mesh = new Mesh(geometries[roller.kind], materials[roller.kind]);
          mesh.castShadow = true;
          scene.add(mesh);
          const rest = rollId !== null && value !== null ? restFor(roller.kind, value, rollId) : UNROLLED_REST[roller.kind].clone();
          actor = { mesh, kind: roller.kind, shownRollId: value === null ? null : rollId, rest, flight: null };
          actors.set(roller.id, actor);
        } else if (rollId !== null && rollId !== actor.shownRollId && value !== null) {
          actor.shownRollId = rollId;
          actor.flight = { poses: simulateThrow(roller.kind, value, rollId), startedAt: now, from: actor.mesh.quaternion.clone() };
        }

        const restHeight = roller.kind === 'die' ? 0.5 : COIN_THICKNESS / 2;
        const waiting = rollId !== null && rollId !== actor.shownRollId && roller.roll?.invalid !== true;
        const offset = new Vector3(0, 0, restHeight);
        actor.mesh.quaternion.copy(actor.rest);

        if (actor.flight) {
          const { poses, startedAt, from } = actor.flight;
          const elapsed = now - startedAt;
          const first = poses[0];
          const at = (elapsed - LIFT_MS) / POSE_MS;
          const before = poses[Math.min(poses.length - 1, Math.max(0, Math.floor(at)))];
          const after = poses[Math.min(poses.length - 1, Math.max(0, Math.floor(at) + 1))];
          if (elapsed < LIFT_MS && first) {
            const lift = elapsed / LIFT_MS;
            offset.lerp(first.position, lift);
            actor.mesh.quaternion.copy(from).slerp(first.rotation, lift);
            moving = true;
          } else if (before && after && at < poses.length - 1) {
            const blend = at - Math.floor(at);
            offset.copy(before.position).lerp(after.position, blend);
            actor.mesh.quaternion.copy(before.rotation).slerp(after.rotation, blend);
            moving = true;
          } else {
            actor.rest = (poses.at(-1)?.rotation ?? actor.rest).clone();
            actor.mesh.quaternion.copy(actor.rest);
            actor.flight = null;
          }
        } else if (waiting) {
          offset.z += 0.12 + Math.abs(Math.sin(now / 70)) * 0.1;
          actor.mesh.quaternion.multiply(new Quaternion().setFromAxisAngle(UP, Math.sin(now / 45) * 0.12));
          moving = true;
        }

        actor.mesh.scale.setScalar(roller.size);
        actor.mesh.position.set(roller.x + offset.x * roller.size, -roller.y + offset.y * roller.size, offset.z * roller.size);
      }

      for (const [id, actor] of actors) {
        if (present.has(id)) continue;
        scene.remove(actor.mesh);
        actors.delete(id);
      }
      renderer.render(scene, camera);
      if (moving) frame = requestAnimationFrame(draw);
    };

    wakeRef.current = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    wakeRef.current();
    window.addEventListener('resize', wakeRef.current);
    onReady();

    return () => {
      window.removeEventListener('resize', wakeRef.current);
      wakeRef.current = () => undefined;
      cancelAnimationFrame(frame);
      for (const geometry of Object.values(geometries)) geometry.dispose();
      for (const material of [...materials.die, ...materials.coin]) {
        material.map?.dispose();
        material.bumpMap?.dispose();
        material.roughnessMap?.dispose();
        material.dispose();
      }
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    };
  }, [onReady]);

  return (
    <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 12 }} />
  );
}
