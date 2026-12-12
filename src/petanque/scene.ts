import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  InstancedMesh,
  Object3D,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type WebGLCubeRenderTarget,
  type Material,
} from 'three';
import { CourtEffects, SUN, withCanopy } from './effects';
import { durationMs, gravel, HZ, rng, WALL_X, WALL_Y, type Preview, type SimEvent, type Track } from './physics';
import { BOULE_R, HALF_X, HALF_Y, JACK_EDGE, JACK_R, slotOf, teamOf, type Circle, type Point, type Team } from './rules';
import type { Shot } from './state';

export interface BallView {
  id: number;
  seat: number;
  x: number;
  y: number;
}

export interface View {
  st: number;
  n: number;
  circle: Circle;
  jack: Point | null;
  balls: BallView[];
  counting: number[];
  team: Team | null;
}

export type CamMode = 'aim' | 'head' | 'measure' | 'place';

export interface CourtHooks {
  redraw: () => void;
  measure: () => void;
  settled: (step: number) => void;
  sound: (event: SimEvent, at: number) => void;
  roll: (speed: number) => void;
  idle: (idle: boolean) => void;
}

export interface Textures {
  gravel: Texture;
  height: Texture | null;
  wear: Texture;
  canopy: Texture;
  square: Texture;
  reverse: boolean;
  bark: Texture;
  root: Texture;
  timber: Texture;
  jack: Texture;
}

export const TEXTURE_URLS = {
  gravel: './petanque/court/gravel.webp',
  height: './petanque/court/gravel-height.webp',
  wear: './petanque/court/wear.webp',
  canopy: './petanque/court/canopy.webp',
  bark: './petanque/court/bark.webp',
  root: './petanque/court/root.webp',
  timber: './petanque/court/timber.webp',
  dust: './petanque/court/dust.webp',
  marks: './petanque/court/marks.webp',
  squareA: './petanque/square-a.webp',
  squareB: './petanque/square-b.webp',
  jack: './petanque/jack.webp',
} as const;

async function load(url: string, data = false, repeat = false): Promise<Texture> {
  const texture = await new TextureLoader().loadAsync(url);
  texture.colorSpace = data ? NoColorSpace : SRGBColorSpace;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
  }
  return texture;
}

export function releaseTextures(textures: Textures): void {
  for (const value of Object.values(textures)) if (value instanceof Texture) value.dispose();
}

export async function loadTextures(reverse: boolean, phone: boolean): Promise<Textures> {
  const { gravel, height, wear, canopy, bark, root, timber, squareA, squareB, jack } = TEXTURE_URLS;
  const loaded = await Promise.allSettled([load(gravel, false, true), load(wear, true, true), load(canopy, true, true), load(reverse ? squareB : squareA), load(bark, false, true), load(root), load(timber, false, true), load(jack), ...(phone ? [] : [load(height, true, true)])]);
  const textures = loaded.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : []));
  const [ground, worn, shade, square, trees, roots, boards, wood, relief] = textures;
  if (!ground || !worn || !shade || !square || !trees || !roots || !boards || !wood || textures.length !== loaded.length) {
    for (const texture of textures) texture.dispose();
    throw new Error('Court textures failed to load');
  }
  return { gravel: ground, height: relief ?? null, wear: worn, canopy: shade, square, reverse, bark: trees, root: roots, timber: boards, jack: wood };
}

function ease(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

const UP = new Vector3(0, 1, 0);
const HOLD_MS = 1650;
const FADE_MS = 420;
const R_BACK = 30;
const EYE = 1.6;
const QUALITY = [
  { ratio: 0.9, segments: 20, rows: 14, dust: 2 },
  { ratio: 1.15, segments: 28, rows: 20, dust: 3 },
  { ratio: 1.5, segments: 40, rows: 28, dust: 4 },
] as const;
type Tier = 0 | 1 | 2;
const HORIZON = 0.72;
const SKY_TOP = EYE + R_BACK * (HORIZON / 3) * Math.PI;
const LOB_SLOPE = 0.3;
const GRAVEL_TILE = 1.5;
const BARK_TILE = 2;
const TIMBER_TILE = 1.2;
const BOARD_H = 0.13;
const BOARD_T = 0.05;
const TAU = Math.PI * 2;

interface Tree {
  x: number;
  y: number;
  r: number;
  seed: number;
}

const TREES: readonly Tree[] = [
  { x: -12, y: 5.4, r: 0.38, seed: 11 },
  { x: -3.6, y: 5.9, r: 0.31, seed: 23 },
  { x: 5.4, y: 5.2, r: 0.35, seed: 37 },
  { x: 13.6, y: 5.7, r: 0.4, seed: 41 },
  { x: -8.2, y: -5.5, r: 0.34, seed: 53 },
  { x: 1.2, y: -6.1, r: 0.39, seed: 67 },
  { x: 10.2, y: -5.3, r: 0.3, seed: 79 },
];
const TRUNK_RINGS = [-0.06, 0, 0.04, 0.1, 0.18, 0.3, 0.46, 0.7, 1.05, 1.6, 2.4, 3.5, 5, 7, 9.5];

const three = (x: number, y: number, z = 0): Vector3 => new Vector3(x, z, -y);

function radialCanvas(size: number, stops: [number, string][]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

function grooveCanvas(slot: number): HTMLCanvasElement {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const image = context.createImageData(width, height);
  let seed = 11 + slot;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let index = 0; index < width * height; index++) {
    const value = 150 + random() * 40;
    image.data[index * 4] = value;
    image.data[index * 4 + 1] = value;
    image.data[index * 4 + 2] = value;
    image.data[index * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 3;
  const lats = slot === 0 ? [0.485, 0.515] : slot === 1 ? [0.36, 0.5, 0.64] : [0.5];
  for (const v of lats) {
    context.beginPath();
    context.moveTo(0, v * height);
    context.lineTo(width, v * height);
    context.stroke();
  }
  if (slot === 2) {
    for (const u of [0.125, 0.625]) {
      context.beginPath();
      context.moveTo(u * width, 0);
      context.lineTo(u * width, height);
      context.stroke();
    }
  }
  return canvas;
}

function arcGeometry(radius: number, bottom: number, top: number, from: number, to: number, segments: number): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= segments; index++) {
    const u = index / segments;
    const angle = from + (to - from) * u;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    positions.push(x, bottom, -y, x, top, -y);
    uvs.push(u, 0, u, 1);
    if (index < segments) {
      const a = index * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

interface Ring {
  center: Vector3;
  axis: Vector3;
  radius: (angle: number) => number;
  v: number;
}

function trunkGeometry(trees: readonly Tree[], segments: number): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const seams: number[] = [];
  const row = segments + 1;
  const side = new Vector3();
  const front = new Vector3();
  const tube = (rings: Ring[], around: number): void => {
    const first = positions.length / 3;
    for (const ring of rings) {
      front.set(0, 0, 1).addScaledVector(ring.axis, -ring.axis.z).normalize();
      side.crossVectors(ring.axis, front);
      for (let index = 0; index <= segments; index++) {
        const angle = (index / segments) * TAU;
        const radius = ring.radius(angle);
        const point = ring.center.clone().addScaledVector(side, Math.sin(angle) * radius).addScaledVector(front, Math.cos(angle) * radius);
        positions.push(point.x, point.y, point.z);
        uvs.push((index / segments) * around, ring.v / BARK_TILE);
      }
    }
    rings.forEach((_, ring) => {
      seams.push(first + ring * row, first + ring * row + segments);
      if (ring === rings.length - 1) return;
      for (let index = 0; index < segments; index++) {
        const b = first + ring * row + index;
        const a = b + row;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    });
  };
  for (const tree of trees) {
    const random = rng(tree.seed);
    const lobes = Array.from({ length: 5 }, () => ({ at: random() * TAU, width: 0.22 + random() * 0.3, size: 0.35 + random() * 0.75 }));
    const waves = [2, 3, 5].map((k) => ({ k, phase: random() * TAU, amp: 0.012 + random() * 0.022 }));
    const lean = new Vector3((random() - 0.5) * 0.05, 1, (random() - 0.5) * 0.05);
    const fork = 3 + random() * 1.3;
    const base = three(tree.x, tree.y);
    const around = Math.max(1, Math.round((TAU * tree.r) / BARK_TILE));
    const girth = (h: number, angle: number): number => {
      let lobe = 0;
      for (const item of lobes) {
        const d = Math.atan2(Math.sin(angle - item.at), Math.cos(angle - item.at));
        lobe += item.size * Math.exp(-(d * d) / (2 * item.width * item.width));
      }
      let wave = 0;
      for (const item of waves) wave += item.amp * Math.sin(item.k * angle + item.phase + h * 0.3);
      return tree.r * (1 - 0.026 * Math.max(0, h) + wave + Math.exp(-Math.max(0, h) / 0.24) * (0.16 + 0.7 * lobe));
    };
    const heights = [...TRUNK_RINGS.filter((h) => h < fork - 0.2), fork];
    tube(
      heights.map((h) => ({ center: base.clone().addScaledVector(lean, h), axis: UP, radius: (angle) => girth(h, angle), v: h })),
      around,
    );
    const top = base.clone().addScaledVector(lean, fork);
    const cap = positions.length / 3;
    positions.push(top.x, top.y, top.z, ...positions.slice((cap - row) * 3, cap * 3));
    uvs.push(0, 0, ...uvs.slice((cap - row) * 2, cap * 2));
    for (let index = 1; index <= segments; index++) indices.push(cap, cap + index, cap + index + 1);
    const limbs = 2 + Math.floor(random() * 2);
    const turn = random() * TAU;
    for (let limb = 0; limb < limbs; limb++) {
      const heading = turn + (limb * TAU) / limbs + (random() - 0.5) * 0.8;
      const tilt = 0.28 + random() * 0.32;
      const start = base.clone().addScaledVector(lean, fork - 0.75);
      const direction = new Vector3(Math.sin(heading) * Math.sin(tilt), Math.cos(tilt), Math.cos(heading) * Math.sin(tilt));
      const thick = girth(fork, heading) * (0.56 + random() * 0.12);
      const phase = random() * TAU;
      tube(
        [0, 0.3, 0.7, 1.2, 1.9, 2.8, 3.9, 5.2, 6.6].map((along) => {
          const center = start.clone().addScaledVector(direction, along);
          center.y += 0.035 * along * along;
          const axis = direction.clone().setY(direction.y + 0.07 * along).normalize();
          return { center, axis, radius: (angle) => thick * (1 - 0.06 * along) * (1 + 0.04 * Math.sin(3 * angle + phase + along)), v: fork + along };
        }),
        Math.max(1, Math.round((TAU * thick) / BARK_TILE)),
      );
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let index = 0; index < seams.length; index += 2) {
    const a = seams[index] ?? 0;
    const b = seams[index + 1] ?? 0;
    const n = new Vector3(normals.getX(a) + normals.getX(b), normals.getY(a) + normals.getY(b), normals.getZ(a) + normals.getZ(b)).normalize();
    normals.setXYZ(a, n.x, n.y, n.z);
    normals.setXYZ(b, n.x, n.y, n.z);
  }
  return geometry;
}

function boardGeometry(): BufferGeometry {
  const bevel = 0.004;
  const half = BOARD_T / 2;
  const profile: [number, number][] = [
    [-0.012, half],
    [BOARD_H - bevel, half],
    [BOARD_H, half - bevel],
    [BOARD_H, bevel - half],
    [BOARD_H - bevel, -half],
    [-0.012, -half],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const boards = [
    { x: 0, z: -(WALL_Y + half), length: 2 * WALL_X + 2 * BOARD_T, turn: false },
    { x: 0, z: WALL_Y + half, length: 2 * WALL_X + 2 * BOARD_T, turn: false },
    { x: WALL_X + half, z: 0, length: 2 * WALL_Y, turn: true },
    { x: -(WALL_X + half), z: 0, length: 2 * WALL_Y, turn: true },
  ];
  boards.forEach((board, index) => {
    const put = (u: number, y: number, w: number, nu: number, ny: number, nw: number, tu: number, tv: number): void => {
      positions.push(board.turn ? board.x + w : board.x + u, y, board.turn ? board.z - u : board.z + w);
      normals.push(board.turn ? nw : nu, ny, board.turn ? -nu : nw);
      uvs.push(tu, tv);
    };
    const end = board.length / 2;
    const shift = index * 0.37;
    let v = 0;
    for (let side = 0; side + 1 < profile.length; side++) {
      const [y0, w0] = profile[side] ?? [0, 0];
      const [y1, w1] = profile[side + 1] ?? [0, 0];
      const span = Math.hypot(y1 - y0, w1 - w0);
      const ny = (w0 - w1) / span;
      const nw = (y1 - y0) / span;
      const v0 = v / BOARD_H;
      const v1 = (v + span) / BOARD_H;
      v += span;
      const u0 = -end / TIMBER_TILE + shift;
      const u1 = end / TIMBER_TILE + shift;
      put(-end, y0, w0, 0, ny, nw, u0, v0);
      put(end, y0, w0, 0, ny, nw, u1, v0);
      put(end, y1, w1, 0, ny, nw, u1, v1);
      put(-end, y0, w0, 0, ny, nw, u0, v0);
      put(end, y1, w1, 0, ny, nw, u1, v1);
      put(-end, y1, w1, 0, ny, nw, u0, v1);
    }
    for (const sign of [-1, 1]) {
      const [y0, w0] = profile[0] ?? [0, 0];
      for (let corner = 1; corner + 1 < profile.length; corner++) {
        const pair = sign > 0 ? [corner + 1, corner] : [corner, corner + 1];
        put(sign * end, y0, w0, sign, 0, 0, w0 / BOARD_H + shift, y0 / BOARD_H);
        for (const at of pair) {
          const [y, w] = profile[at] ?? [0, 0];
          put(sign * end, y, w, sign, 0, 0, w / BOARD_H + shift, y / BOARD_H);
        }
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

interface Actor {
  id: number;
  jack: boolean;
  seat: number;
  mesh: Object3D;
  quat: Quaternion;
  x: number;
  y: number;
  z: number;
  gone: number;
  born: number;
}

interface Anim {
  shot: Shot;
  start: number;
  fired: number;
  end: number;
  scheduled: number;
  tracked: Map<number, Track>;
  contact: number;
  destination: Point;
  flightFov: number;
  crane: number;
  release: Pose;
  previous: number;
}

interface Pose {
  pos: Vector3;
  look: Vector3;
  fov: number;
}

export class CourtScene {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  private readonly scene = new Scene();
  private readonly hooks: CourtHooks;
  private readonly sun: DirectionalLight;
  private readonly circleMesh: Mesh;
  private readonly actors = new Map<number, Actor>();
  private environment: WebGLCubeRenderTarget;
  private readonly world: Set<Object3D>;
  private readonly extraTextures: Texture[];
  private readonly alternate: MeshBasicMaterial;
  private readonly alternateUrl: string;
  private readonly batches: InstancedMesh[] = [];
  private readonly jackMesh: Mesh;
  private readonly effects: CourtEffects;
  private readonly maxTier: Tier;
  private readonly anisotropy: number;
  private tier: Tier;
  private slow = 0;
  private fast = 0;
  private frameAverage = 16;
  private continuous = false;
  private lastThrow: Shot | null = null;
  private readonly aimDots: Points;
  private readonly aimRing: Mesh;
  private readonly landRing: Mesh;
  private readonly zone: Mesh;
  private readonly countRings: InstancedMesh<RingGeometry, MeshBasicMaterial>;
  private readonly jackMark: Mesh;
  private view: View | null = null;
  private latest: View | null = null;
  private latestShot: Shot | null = null;
  private anim: Anim | null = null;
  private readonly animated = new Set<string>();
  private holdUntil = 0;
  private mode: CamMode = 'aim';
  private pose: Pose = { pos: new Vector3(-9, 1.6, 0), look: new Vector3(2, 0, 0), fov: 24 };
  private target: Pose = { pos: new Vector3(-9, 1.6, 0), look: new Vector3(2, 0, 0), fov: 24 };
  private last = performance.now();
  private wasIdle = false;
  private settledStep = -1;
  private measureDirty = true;
  private aimFacing: Point | null = null;
  private width = 1;
  private height = 1;
  private disposed = false;
  private pace = 1;
  private placeAt: Point | null = null;

  constructor(canvas: HTMLCanvasElement, textures: Textures, hooks: CourtHooks, phone: boolean) {
    this.hooks = hooks;
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.maxTier = this.tier = phone ? 1 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[this.tier].ratio));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = false;
    renderer.localClippingEnabled = true;
    this.renderer = renderer;
    const anisotropy = Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    this.anisotropy = anisotropy;

    const scene = this.scene;
    scene.background = new Color('#8cbbe9');
    scene.fog = new Fog('#a8927a', 20, 40);
    this.camera = new PerspectiveCamera(24, 1, 0.05, 140);

    const hemi = new HemisphereLight('#c4dcff', '#9c8262', 0.42);
    scene.add(hemi);
    scene.add(new AmbientLight('#fff1dc', 0.08));
    const sun = new DirectionalLight('#ffe6c2', 3.4);
    sun.position.copy(SUN).multiplyScalar(25);
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    const canopy = textures.canopy;
    this.extraTextures = [canopy, textures.wear];
    const gravel = textures.gravel;
    const height = textures.height;
    const groundSize = 2 * R_BACK + 8;
    for (const texture of height ? [gravel, height] : [gravel]) {
      texture.anisotropy = anisotropy;
      texture.repeat.set(groundSize / GRAVEL_TILE, groundSize / GRAVEL_TILE);
    }
    const groundMaterial = new MeshStandardMaterial({ map: gravel, normalMap: height, normalScale: new Vector2(1.5, 1.5), color: '#f4e6d2', roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
    const texel = (1 / ((height?.image as { width?: number } | undefined)?.width ?? 512)).toFixed(6);
    withCanopy(groundMaterial, canopy, 'pq-ground', (shader) => {
      shader.uniforms.wearMap = { value: textures.wear };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D wearMap;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float wear = texture2D(wearMap, vLeafPos.xz / 9.0 + vec2(0.37, 0.11)).r;
          diffuseColor.rgb *= mix(0.86, 1.1, wear);
          float lane = 1.0 - smoothstep(0.0, 2.2, abs(vLeafPos.z));
          diffuseColor.rgb *= 1.0 - 0.06 * lane * (1.0 - smoothstep(6.0, 9.0, abs(vLeafPos.x)));`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_TANGENTSPACE
          float hC = texture2D(normalMap, vNormalMapUv).r;
          float hX = texture2D(normalMap, vNormalMapUv + vec2(${texel}, 0.0)).r;
          float hY = texture2D(normalMap, vNormalMapUv + vec2(0.0, ${texel})).r;
          vec3 mapN = vec3((hC - hX) * normalScale.x, (hC - hY) * normalScale.y, 1.0);
          mapN.xy *= 1.0 - smoothstep(3.0, 8.0, length(vViewPosition));
          normal = normalize(tbn * mapN);
          #endif`,
        );
    });
    const ground = new Mesh(new PlaneGeometry(groundSize, groundSize), groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const lineMaterial = new MeshStandardMaterial({ color: '#efe9dc', roughness: 0.85 });
    const lines = new InstancedMesh(new BoxGeometry(), lineMaterial, 4);
    const item = new Object3D();
    const lineW = 0.014;
    for (const sign of [-1, 1]) {
      item.position.set(0, 0.002, sign * HALF_Y);
      item.scale.set(2 * HALF_X + lineW, 0.004, lineW);
      item.updateMatrix();
      lines.setMatrixAt(sign + 1, item.matrix);
      item.position.set(sign * HALF_X, 0.002, 0);
      item.scale.set(lineW, 0.004, 2 * HALF_Y + lineW);
      item.updateMatrix();
      lines.setMatrixAt(sign + 2, item.matrix);
    }
    scene.add(lines);

    const timber = textures.timber;
    timber.anisotropy = anisotropy;
    const boardMaterial = new MeshStandardMaterial({ map: timber, roughness: 0.88 });
    withCanopy(boardMaterial, canopy, 'pq-board', (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(0.58, 1.0, smoothstep(-0.004, 0.05, vLeafPos.y));');
    });
    scene.add(new Mesh(boardGeometry(), boardMaterial));

    const bark = textures.bark;
    bark.anisotropy = anisotropy;
    const barkMaterial = new MeshStandardMaterial({ map: bark, roughness: 0.93 });
    withCanopy(barkMaterial, canopy, 'pq-bark', (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(0.62, 1.0, smoothstep(-0.05, 0.45, vLeafPos.y));');
    });
    scene.add(new Mesh(trunkGeometry(TREES, phone ? 12 : 18), barkMaterial));
    const rootMaterial = new MeshStandardMaterial({ map: textures.root, color: '#f4e6d2', roughness: 0.96, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    withCanopy(rootMaterial, canopy, 'pq-root');
    const roots = new InstancedMesh(new PlaneGeometry(), rootMaterial, TREES.length);
    TREES.forEach((tree, index) => {
      item.position.copy(three(tree.x, tree.y, 0.0015));
      item.rotation.set(-Math.PI / 2, 0, tree.seed * 1.7);
      item.scale.set(tree.r * 4.8, tree.r * 4.8, 1);
      item.updateMatrix();
      roots.setMatrixAt(index, item.matrix);
    });
    roots.renderOrder = 0;
    scene.add(roots);

    const pano = (texture: Texture, from: number, horizon: number): MeshBasicMaterial => {
      texture.anisotropy = anisotropy;
      const f = 1 / Math.PI;
      const top = EYE + (R_BACK * (horizon / 3)) / f;
      const bottom = EYE - R_BACK * ((1 - horizon) / 3) / f;
      const material = new MeshBasicMaterial({ map: texture, fog: false, toneMapped: false, side: DoubleSide });
      const mesh = new Mesh(arcGeometry(R_BACK, bottom, top, from, from - Math.PI, 72), material);
      scene.add(mesh);
      return material;
    };
    const east = pano(textures.square, Math.PI / 2, HORIZON);
    const west = pano(textures.square, (3 * Math.PI) / 2, HORIZON);
    this.alternate = textures.reverse ? east : west;
    this.alternateUrl = textures.reverse ? TEXTURE_URLS.squareA : TEXTURE_URLS.squareB;

    this.world = new Set(scene.children);
    this.environment = this.capture();
    canvas.addEventListener('webglcontextrestored', this.restore);

    const circle = new Mesh(new TorusGeometry(0.25, 0.008, 10, 72), new MeshStandardMaterial({ color: '#c8361f', roughness: 0.45 }));
    circle.rotation.x = -Math.PI / 2;
    scene.add(circle);
    this.circleMesh = circle;

    const quality = QUALITY[this.tier];
    const sphere = new SphereGeometry(BOULE_R, quality.segments, quality.rows);
    for (let seat = 0; seat < 6; seat++) {
      const grooves = new CanvasTexture(grooveCanvas(slotOf(seat)));
      grooves.anisotropy = anisotropy;
      const dark = teamOf(seat) === 1;
      const material = new MeshPhysicalMaterial({
        color: dark ? '#9298a0' : '#d4d7dc',
        metalness: 1,
        roughness: dark ? 0.46 : 0.36,
        roughnessMap: grooves,
        bumpMap: grooves,
        bumpScale: -0.6,
        envMapIntensity: 1.15,
        clearcoat: dark ? 0 : 0.25,
        clearcoatRoughness: 0.2,
      });
      withCanopy(material, canopy, 'pq-steel');
      const batch = new InstancedMesh(sphere, material, 6);
      batch.count = 0;
      batch.frustumCulled = false;
      this.batches.push(batch);
      scene.add(batch);
    }
    const jackTexture = textures.jack;
    jackTexture.anisotropy = anisotropy;
    const jackMaterial = new MeshStandardMaterial({ map: jackTexture, color: '#ffd9a0', roughness: 0.42, envMapIntensity: 0.6 });
    withCanopy(jackMaterial, canopy, 'pq-jack');
    this.jackMesh = new Mesh(new SphereGeometry(JACK_R, 24, 16), jackMaterial);
    this.jackMesh.visible = false;
    scene.add(this.jackMesh);
    this.effects = new CourtEffects(scene, canopy);

    const dotTexture = new CanvasTexture(
      radialCanvas(32, [
        [0, 'rgba(255,255,255,1)'],
        [0.5, 'rgba(255,255,255,0.9)'],
        [1, 'rgba(255,255,255,0)'],
      ]),
    );
    const dotGeometry = new BufferGeometry();
    dotGeometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * 160), 3));
    dotGeometry.setAttribute('color', new BufferAttribute(new Float32Array(4 * 160), 4));
    this.aimDots = new Points(dotGeometry, new PointsMaterial({ size: 4, sizeAttenuation: false, map: dotTexture, transparent: true, depthWrite: false, opacity: 0.9, vertexColors: true }));
    this.aimDots.visible = false;
    this.aimDots.frustumCulled = false;
    scene.add(this.aimDots);
    const ringMaterial = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false, side: DoubleSide, forceSinglePass: true });
    this.aimRing = new Mesh(new RingGeometry(0.085, 0.11, 64), ringMaterial);
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.visible = false;
    scene.add(this.aimRing);
    this.landRing = new Mesh(new RingGeometry(0.028, 0.04, 40), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide, forceSinglePass: true }));
    this.landRing.rotation.x = -Math.PI / 2;
    this.landRing.visible = false;
    scene.add(this.landRing);
    const zoneMaterial = new MeshBasicMaterial({
      color: '#fff6e0',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      clippingPlanes: [new Plane(new Vector3(0, 0, 1), HALF_Y - JACK_EDGE), new Plane(new Vector3(0, 0, -1), HALF_Y - JACK_EDGE), new Plane(new Vector3(-1, 0, 0), HALF_X - JACK_EDGE), new Plane(new Vector3(1, 0, 0), HALF_X - JACK_EDGE)],
    });
    this.zone = new Mesh(new RingGeometry(6.25, 10.25, 96, 1, -0.5, 1), zoneMaterial);
    this.zone.rotation.x = -Math.PI / 2;
    this.zone.visible = false;
    scene.add(this.zone);
    this.jackMark = new Mesh(new RingGeometry(0.055, 0.078, 48), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide, forceSinglePass: true }));
    this.jackMark.rotation.x = -Math.PI / 2;
    this.jackMark.visible = false;
    scene.add(this.jackMark);
    this.countRings = new InstancedMesh(
      new RingGeometry(0.052, 0.062, 48),
      new MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.95, depthWrite: false }),
      14,
    );
    this.countRings.count = 0;
    this.countRings.frustumCulled = false;
    scene.add(this.countRings);
  }

  private capture(): WebGLCubeRenderTarget {
    const hidden = this.scene.children.filter((child) => child.visible && !this.world.has(child));
    for (const child of hidden) child.visible = false;
    this.scene.environment = null;
    const pmrem = new PMREMGenerator(this.renderer);
    const target = pmrem.fromScene(this.scene, 0.015, 0.1, 120, { position: new Vector3(0, 0.35, 0), size: 128 });
    pmrem.dispose();
    for (const child of hidden) child.visible = true;
    this.scene.environment = target.texture;
    return target;
  }

  private readonly restore = (): void => {
    if (this.disposed) return;
    this.environment.dispose();
    this.environment = this.capture();
    this.hooks.redraw();
  };

  async prepare(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
  }

  async loadDeferred(): Promise<void> {
    const [square, dust, marks] = await Promise.all([load(this.alternateUrl).catch(() => null), load(TEXTURE_URLS.dust).catch(() => null), load(TEXTURE_URLS.marks).catch(() => null)]);
    if (this.disposed || !dust || !marks) {
      dust?.dispose();
      marks?.dispose();
    } else {
      dust.anisotropy = marks.anisotropy = this.anisotropy;
      this.effects.attach(dust, marks);
    }
    if (this.disposed) {
      square?.dispose();
      return;
    }
    if (square) {
      square.anisotropy = this.alternate.map?.anisotropy ?? 1;
      this.alternate.map = square;
    }
    this.hooks.redraw();
  }

  setPace(pace: number): void {
    this.pace = Math.max(1, pace);
  }

  resize(width: number, height: number): void {
    this.hooks.redraw();
    this.measureDirty = true;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  private actorFor(id: number, seat: number): Actor {
    const known = this.actors.get(id);
    if (known && known.gone === 0) return known;
    if (known) this.removeActor(known);
    const jack = id === 0;
    const mesh = new Object3D();
    const quat = new Quaternion().setFromAxisAngle(new Vector3(Math.sin(id * 2.3), Math.cos(id * 1.7), Math.sin(id * 0.9)).normalize(), id * 1.3);
    const actor: Actor = { id, jack, seat, mesh, quat, x: 0, y: 0, z: jack ? JACK_R : BOULE_R, gone: 0, born: performance.now() };
    this.actors.set(id, actor);
    return actor;
  }

  private removeActor(actor: Actor): void {
    if (this.actors.get(actor.id) === actor) this.actors.delete(actor.id);
  }

  private place(actor: Actor, x: number, y: number, z: number, roll: boolean): void {
    const dx = x - actor.x;
    const dy = y - actor.y;
    const moved = Math.hypot(dx, dy);
    const r = actor.jack ? JACK_R : BOULE_R;
    if (roll && moved > 1e-5 && moved < 1.5) {
      const axis = new Vector3(-dy / moved, 0, -dx / moved);
      const spin = new Quaternion().setFromAxisAngle(axis, moved / r);
      actor.quat.premultiply(spin);
    }
    actor.x = x;
    actor.y = y;
    actor.z = z;
    actor.mesh.position.copy(three(x, y, z));
    actor.mesh.quaternion.copy(actor.quat);
  }

  private show(view: View, fade: boolean): void {
    const previous = this.view;
    const reset = previous !== null && previous.n !== view.n;
    if (reset) {
      this.effects.clearMarks();
      this.lastThrow = null;
    }
    const wanted = new Map<number, { seat: number; x: number; y: number }>();
    if (view.jack) wanted.set(0, { seat: -1, x: view.jack.x, y: view.jack.y });
    for (const ball of view.balls) wanted.set(ball.id, { seat: ball.seat, x: ball.x, y: ball.y });
    const now = performance.now();
    for (const actor of [...this.actors.values()]) {
      const want = wanted.get(actor.id);
      if (!want || reset || (!actor.jack && want.seat !== actor.seat)) {
        if (fade && actor.gone === 0) actor.gone = now;
        else if (!fade) this.removeActor(actor);
      }
    }
    for (const [id, want] of wanted) {
      const known = this.actors.get(id);
      const actor = known && known.gone === 0 ? known : this.actorFor(id, want.seat);
      if (!known || known.gone !== 0) actor.born = fade ? now : 0;
      this.place(actor, want.x, want.y, id === 0 ? JACK_R : BOULE_R, false);
    }
    this.measureDirty = true;
    this.view = view;
    const circle = view.circle;
    this.circleMesh.position.copy(three(circle.x, circle.y, 0.006));
    this.showCounting(view);
  }

  private showCounting(view: View): void {
    const color = view.team === null ? '#ffffff' : view.team === 0 ? '#f2c14e' : '#6cb6ff';
    const ring = new Object3D();
    ring.rotation.x = -Math.PI / 2;
    this.countRings.material.color.set(color);
    this.countRings.count = 0;
    for (const id of view.counting) {
      const ball = view.balls.find((item) => item.id === id);
      if (!ball) continue;
      ring.position.copy(three(ball.x, ball.y, 0.004));
      ring.updateMatrix();
      this.countRings.setMatrixAt(this.countRings.count++, ring.matrix);
    }
    this.countRings.instanceMatrix.needsUpdate = true;
  }

  sync(view: View, shot: Shot | null): void {
    this.hooks.redraw();
    this.latest = view;
    this.latestShot = shot;
    if (this.anim) return;
    this.advance();
  }

  offer(shot: Shot): void {
    if (this.anim || !this.view || shot.st !== this.view.st || this.animated.has(shot.tid) || shot.act === 'place') return;
    this.begin(shot);
  }

  private advance(): void {
    const latest = this.latest;
    if (!latest) return;
    const current = this.view;
    if (!current) {
      this.show(latest, false);
      this.snapCamera();
      return;
    }
    if (latest.st === current.st) {
      this.show(latest, false);
      return;
    }
    const shot = this.latestShot;
    if (latest.st === current.st + 1 && shot && shot.st === current.st && shot.act !== 'place' && !this.animated.has(shot.tid)) {
      this.begin(shot);
      return;
    }
    this.show(latest, true);
  }

  private begin(shot: Shot): void {
    this.animated.add(shot.tid);
    const tracked = new Map(shot.tracks.map((track) => [track.id, track]));
    for (const track of shot.tracks) {
      const known = this.actors.get(track.id);
      if (!known || known.gone !== 0) {
        const seat = track.id === shot.bid ? shot.seat : (this.view?.balls.find((ball) => ball.id === track.id)?.seat ?? shot.seat);
        const actor = this.actorFor(track.id, track.id === 0 ? -1 : seat);
        actor.born = 0;
        const [x = 0, y = 0, z = 0] = track.pts;
        this.place(actor, x / 1000, y / 1000, z / 1000, false);
      }
    }
    const first = shot.events.find((event) => event.id === shot.bid && (event.k === 'land' || event.k === 'hit' || event.k === 'wood'));
    const contact = first ? (first.tick * 1000) / HZ : durationMs(shot);
    const destination = first ? { x: first.x / 1000, y: first.y / 1000 } : this.aimFacing ?? { x: 0, y: 0 };
    const circle = this.view?.circle;
    const aiming = this.mode === 'aim' && performance.now() >= this.holdUntil;
    const reach = circle ? Math.hypot(destination.x - circle.x, destination.y - circle.y) : 0;
    const origin = aiming || !circle ? this.pose : this.aimPose(circle, destination, reach > 0.01 ? { x: (destination.x - circle.x) / reach, y: (destination.y - circle.y) / reach } : { x: circle.dir, y: 0 });
    const release = { pos: origin.pos.clone(), look: origin.look.clone(), fov: origin.fov };
    const ground = three(destination.x, destination.y).sub(release.pos);
    const path = tracked.get(shot.bid)?.pts ?? [];
    let spread = 0;
    let crane = 0;
    for (let index = 0; index < path.length; index += 3) {
      const z = (path[index + 2] ?? 0) / 1000;
      if (z < 0.1) break;
      const point = three((path[index] ?? 0) / 1000, (path[index + 1] ?? 0) / 1000, z);
      const ray = point.clone().sub(release.pos);
      spread = Math.max(spread, ray.angleTo(ground));
      if (shot.kind === 'high') crane = Math.max(crane, (point.y - release.pos.y - 0.4) / LOB_SLOPE - Math.hypot(ray.x, ray.z) + 0.07 * ground.length());
    }
    const flightFov = Math.min(58, Math.max(this.fitFov(32, 28), (spread * 234) / Math.PI + 6));
    if (shot.kind === 'high') release.fov = flightFov;
    this.lastThrow = shot;
    this.anim = { shot, start: performance.now(), fired: 0, scheduled: 0, end: durationMs(shot), tracked, contact, destination, release, flightFov, crane: Math.max(0.6, crane), previous: 0 };
    this.setAim(null, false);
    this.hooks.idle(false);
    this.wasIdle = false;
  }

  private finish(): void {
    const anim = this.anim;
    this.anim = null;
    this.hooks.roll(0);
    this.holdUntil = performance.now() + HOLD_MS / this.pace;
    if (!anim) return;
    const latest = this.latest;
    if (latest && this.view && latest.st > this.view.st) {
      this.show(latest, true);
    } else if (this.view) {
      const balls = this.view.balls.map((ball) => ({ ...ball }));
      let jack = this.view.jack;
      for (const [id, track] of anim.tracked) {
        const size = track.pts.length;
        const x = (track.pts[size - 3] ?? 0) / 1000;
        const y = (track.pts[size - 2] ?? 0) / 1000;
        if (id === 0) jack = { x, y };
        else {
          const known = balls.find((ball) => ball.id === id);
          if (known) {
            known.x = x;
            known.y = y;
          } else balls.push({ id, seat: anim.shot.seat, x, y });
        }
      }
      this.view = { ...this.view, jack, balls };
    }
  }

  private stepAnim(now: number): void {
    const anim = this.anim;
    if (!anim) return;
    const elapsed = (now - anim.start) * this.pace;
    const tick = (elapsed * HZ) / 1000;
    const { events, bid, seed, kind } = anim.shot;
    const at = (event: SimEvent): number => anim.start + (event.tick * 1000) / (HZ * this.pace);
    while (anim.scheduled < events.length) {
      const event = events[anim.scheduled];
      if (!event || at(event) > now + 95) break;
      if (at(event) >= now - 45 && event.s >= 25) this.hooks.sound(event, at(event));
      anim.scheduled++;
    }
    while (anim.fired < events.length) {
      const event = events[anim.fired];
      if (!event || event.tick > tick) break;
      this.effects.impact(event, seed, at(event), QUALITY[this.tier].dust);
      anim.fired++;
    }
    let rollSpeed = 0;
    for (const [id, track] of anim.tracked) {
      const actor = this.actors.get(id);
      if (!actor || tick < (track.ticks[0] ?? 0)) continue;
      let low = 0;
      let high = track.ticks.length;
      while (high - low > 1) {
        const mid = (low + high) >> 1;
        if ((track.ticks[mid] ?? 0) <= tick) low = mid;
        else high = mid;
      }
      const next = Math.min(track.ticks.length - 1, high);
      const from = track.ticks[low] ?? 0;
      const span = Math.max(1, (track.ticks[next] ?? from) - from);
      const t = Math.min(1, (tick - from) / span);
      const coord = (index: number, axis: number): number => (track.pts[index * 3 + axis] ?? 0) / 1000;
      const dx = coord(next, 0) - coord(low, 0);
      const dy = coord(next, 1) - coord(low, 1);
      const x = coord(low, 0) + dx * t;
      const y = coord(low, 1) + dy * t;
      const r = actor.jack ? JACK_R : BOULE_R;
      const z0 = Math.max(r, coord(low, 2));
      const z1 = Math.max(r, coord(next, 2));
      const rolling = Math.max(z0, z1) <= r + 0.0006;
      const grit = rolling ? gravel(x, y) : 0;
      const speed = (Math.hypot(dx, dy) * HZ) / span;
      const z = rolling ? r + 0.0012 * grit * Math.min(1, speed) : z0 + (z1 - z0) * t;
      if (id === bid && !rolling && anim.shot.launch) {
        const [vx, vy] = anim.shot.launch.v;
        const axis = new Vector3(-vy, 0, -vx).normalize();
        const rate = elapsed > anim.contact ? 8 : kind === 'roll' ? 23 : kind === 'high' ? -21 : -11;
        const angle = (rate * (elapsed - anim.previous)) / 1000;
        actor.quat.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
      }
      this.place(actor, x, y, z, rolling);
      if (rolling) rollSpeed = Math.max(rollSpeed, speed * (1 + 0.22 * grit) * (actor.jack ? 0.45 : 1));
    }
    anim.previous = elapsed;
    this.hooks.roll(rollSpeed);
    if (elapsed >= anim.end) this.finish();
  }

  setAim(preview: Preview | null, shoot: boolean): void {
    this.hooks.redraw();
    if (!preview || this.anim) {
      this.aimDots.visible = false;
      this.aimRing.visible = false;
      this.landRing.visible = false;
      return;
    }
    const positions = this.aimDots.geometry.getAttribute('position') as BufferAttribute;
    const colors = this.aimDots.geometry.getAttribute('color') as BufferAttribute;
    const array = positions.array as Float32Array;
    const tint = colors.array as Float32Array;
    const pts = preview.pts;
    let apex = 0;
    pts.forEach((point, index) => {
      if (point[2] > (pts[apex]?.[2] ?? 0)) apex = index;
    });
    const from = Math.max(0, Math.floor(apex * 0.75));
    const stride = Math.max(1, Math.ceil((pts.length - from) / 120));
    const total = Math.max(1, pts.length - from);
    let used = 0;
    let lastX = Infinity;
    let lastY = Infinity;
    for (let index = from; index < pts.length && used < 160; index += stride) {
      const point = pts[index];
      if (!point) continue;
      const v = three(point[0], point[1], Math.max(0.012, point[2]));
      const screen = v.clone().project(this.camera);
      if (Math.hypot((screen.x - lastX) * this.width, (screen.y - lastY) * this.height) < 28) continue;
      lastX = screen.x;
      lastY = screen.y;
      array[used * 3] = v.x;
      array[used * 3 + 1] = v.y;
      array[used * 3 + 2] = v.z;
      const fade = Math.min(1, (index - from) / (total * 0.35));
      tint[used * 4] = 1;
      tint[used * 4 + 1] = 1;
      tint[used * 4 + 2] = 1;
      tint[used * 4 + 3] = 0.15 + (point[2] < 0.05 ? 0.35 : 0.75) * fade;
      used++;
    }
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    this.aimDots.geometry.setDrawRange(0, used);
    this.aimDots.visible = used > 0;
    const ringAt = shoot ? preview.land : preview.stop;
    this.aimRing.position.copy(three(ringAt.x, ringAt.y, 0.006));
    this.aimRing.visible = true;
    this.landRing.position.copy(three(preview.land.x, preview.land.y, 0.005));
    this.landRing.visible = !shoot;
  }

  setPlace(point: Point | null, valid: boolean): void {
    this.hooks.redraw();
    this.placeAt = point;
    this.aimDots.visible = false;
    this.landRing.visible = false;
    this.aimRing.visible = point !== null;
    if (point) {
      this.aimRing.position.copy(three(point.x, point.y, 0.006));
      (this.aimRing.material as MeshBasicMaterial).color.set(valid ? '#ffffff' : '#ff8a80');
    } else {
      (this.aimRing.material as MeshBasicMaterial).color.set('#ffffff');
    }
  }

  setZone(circle: Circle | null, far: number): void {
    this.hooks.redraw();
    this.zone.visible = circle !== null;
    if (!circle) return;
    this.zone.geometry.dispose();
    const angle = Math.asin(Math.min(1, (HALF_Y - JACK_EDGE + Math.abs(circle.y)) / 6.25));
    const start = circle.dir === 1 ? -angle : Math.PI - angle;
    this.zone.geometry = new RingGeometry(6.25, Math.max(6.3, far), 96, 1, start, angle * 2);
    this.zone.position.copy(three(circle.x, circle.y, 0.003));
  }

  setMode(mode: CamMode, facing: Point | null): void {
    this.hooks.redraw();
    this.mode = mode;
    this.aimFacing = facing;
  }

  isIdle(): boolean {
    return this.anim === null && performance.now() >= this.holdUntil && this.view !== null && this.latest !== null && this.view.st === this.latest.st;
  }

  groundAt(clientX: number, clientY: number, rect: DOMRect): Point | null {
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    const origin = this.camera.position.clone();
    const direction = new Vector3(nx, ny, 0.5).unproject(this.camera).sub(origin).normalize();
    if (direction.y >= -1e-4) return null;
    const t = -origin.y / direction.y;
    const hit = origin.addScaledVector(direction, t);
    return { x: hit.x, y: -hit.z };
  }

  project(x: number, y: number, z: number): { x: number; y: number; front: boolean } {
    const v = three(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height, front: v.z < 1 };
  }

  displayed(): View | null {
    return this.view;
  }

  positions(): { id: number; x: number; y: number; z: number; animating: boolean }[] {
    return [...this.actors.values()].filter((actor) => actor.gone === 0).map((actor) => ({ id: actor.id, x: actor.x, y: actor.y, z: actor.z, animating: this.anim !== null }));
  }

  private fitFov(landscape: number, portraitWidth: number): number {
    const aspect = this.width / this.height;
    const fromWidth = (2 * Math.atan(Math.tan((portraitWidth * Math.PI) / 360) / aspect) * 180) / Math.PI;
    return Math.max(landscape, Math.min(62, fromWidth));
  }

  private headCenter(view: View): Point {
    if (view.jack) return view.jack;
    return { x: view.circle.x + view.circle.dir * 8, y: view.circle.y };
  }

  private poseFor(now: number): { pose: Pose; rate: number } {
    const view = this.view;
    if (!view) return { pose: this.target, rate: 3 };
    const circle = view.circle;
    const head = this.headCenter(view);
    const facing = this.anim?.destination ?? this.aimFacing ?? head;
    const fx = facing.x - circle.x;
    const fy = facing.y - circle.y;
    const length = Math.hypot(fx, fy);
    const fwd = length > 0.01 ? { x: fx / length, y: fy / length } : { x: circle.dir, y: 0 };
    const anim = this.anim;
    if (anim) {
      const actor = this.actors.get(anim.shot.bid);
      const elapsed = (now - anim.start) * this.pace;
      const lob = anim.shot.kind === 'high';
      if (elapsed < (lob ? 0 : 150)) return { pose: anim.release, rate: 8 };
      if (actor && elapsed < anim.contact + 160) {
        const progress = ease((elapsed - 150) / Math.max(150, anim.contact - 230));
        const approach = ease((elapsed - anim.contact + 350) / 300);
        const rise = lob ? Math.sin(Math.PI * Math.min(1, Math.max(0, (elapsed - 150) / Math.max(150, anim.contact - 150)))) : 0;
        const advance = length * (0.32 * (lob ? progress * progress : progress) + 0.24 * approach) - anim.crane * rise;
        const pos = anim.release.pos.clone().add(three(fwd.x * advance, fwd.y * advance, 0.4 * rise));
        const ground = three(facing.x, facing.y, 0.04);
        const ball = three(actor.x, actor.y, actor.z);
        const direction = ground.clone().sub(pos).normalize().lerp(ball.sub(pos).normalize(), (lob ? 0.62 : 0.5) * (1 - approach * approach));
        const flat = Math.hypot(direction.x, direction.z);
        const reach = (pos.x * direction.x + pos.z * direction.z) / flat;
        const wall = Math.sqrt(Math.max(0, reach * reach - (pos.x * pos.x + pos.z * pos.z - R_BACK * R_BACK))) - reach;
        const ceiling = Math.atan2(SKY_TOP - pos.y, wall) - ((anim.flightFov / 2 + 1.5) * Math.PI) / 180;
        if (Math.atan2(direction.y, flat) > ceiling) direction.set((direction.x / flat) * Math.cos(ceiling), Math.sin(ceiling), (direction.z / flat) * Math.cos(ceiling));
        const look = pos.clone().addScaledVector(direction, pos.distanceTo(ground));
        return { pose: { pos, look, fov: anim.flightFov }, rate: lob && elapsed < anim.contact / 2 ? 16 : 9 };
      }
      return { pose: this.headPose(view, fwd), rate: 4 };
    }
    if (now < this.holdUntil || this.mode === 'head') return { pose: this.headPose(view, fwd), rate: 5 };
    if (this.mode === 'measure') {
      let spread = 0.35;
      for (const ball of view.balls) {
        const d = Math.hypot(ball.x - head.x, ball.y - head.y);
        if (d < 2.2) spread = Math.max(spread, d);
      }
      const fov = this.fitFov(42, 46);
      const span = spread + 0.3;
      const vertical = Math.tan((fov * Math.PI) / 360);
      const horizontal = vertical * (this.width / this.height);
      const height = Math.max(0.8, span / Math.min(vertical, horizontal));
      return { pose: { pos: three(head.x - fwd.x * height * 0.08, head.y - fwd.y * height * 0.08, height), look: three(head.x, head.y, 0), fov }, rate: 3 };
    }
    if (this.mode === 'place') {
      const center = { x: circle.x + circle.dir * 8.2, y: circle.y * 0.5 };
      return { pose: { pos: three(circle.x - circle.dir * 1.2, circle.y * 0.6, 5.4), look: three(center.x, center.y, 0), fov: this.fitFov(40, 44) }, rate: 3 };
    }
    return { pose: this.aimPose(circle, facing, fwd), rate: 3 };
  }

  private aimPose(circle: Circle, facing: Point, fwd: Point): Pose {
    const right = { x: fwd.y, y: -fwd.x };
    const tall = this.width / this.height < 0.85;
    const short = !tall && this.height < 470;
    const camHeight = tall ? 2.35 : short ? 1.95 : 1.62;
    const back = tall ? 2.1 : 1.6;
    const lead = tall ? -0.9 : short ? -1.1 : 1.2;
    return {
      pos: three(circle.x - fwd.x * back + right.x * 0.42, circle.y - fwd.y * back + right.y * 0.42, camHeight),
      look: three(facing.x + fwd.x * lead, facing.y + fwd.y * lead, tall || short ? 0 : 0.32),
      fov: this.fitFov(short ? 26 : 30, tall ? 21 : 28),
    };
  }

  private headPose(view: View, fwd: Point): Pose {
    const shot = this.lastThrow;
    const jack = this.actors.get(0);
    const thrown = shot && this.actors.get(shot.bid);
    const focus = jack && !jack.gone ? jack : thrown && !thrown.gone ? thrown : this.headCenter(view);
    const points: Point[] = [focus];
    if (thrown && !thrown.gone && thrown !== focus) points.push(thrown);
    let nearest: Actor | undefined;
    let best = 2.5;
    for (const actor of this.actors.values()) {
      if (actor.jack || actor.gone || actor === thrown || (shot && teamOf(actor.seat) === teamOf(shot.seat))) continue;
      const end = this.anim?.tracked.get(actor.id)?.pts;
      const x = end ? (end.at(-3) ?? 0) / 1000 : actor.x;
      const y = end ? (end.at(-2) ?? 0) / 1000 : actor.y;
      const d = Math.hypot(x - focus.x, y - focus.y);
      if (d < best) {
        nearest = actor;
        best = d;
      }
    }
    if (nearest) points.push(nearest);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const look = three((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0.035);
    const offset = three(-1.4 * fwd.x - 0.32 * fwd.y, -1.4 * fwd.y + 0.32 * fwd.x, 0.72);
    let distance = offset.length();
    const back = offset.normalize();
    const right = UP.clone().cross(back).normalize();
    const up = back.clone().cross(right);
    const fov = 31;
    const vertical = Math.tan((fov * Math.PI) / 360);
    const horizontal = vertical * this.camera.aspect;
    for (const point of points) {
      const delta = three(point.x, point.y, 0.035).sub(look);
      const across = (Math.abs(delta.dot(right)) + 0.06) / (horizontal * 0.8);
      const above = (Math.abs(delta.dot(up)) + 0.06) / (vertical * 0.58);
      distance = Math.max(distance, delta.dot(back) + Math.max(across, above) + 0.04);
    }
    return { pos: look.clone().addScaledVector(back, distance), look, fov };
  }

  private snapCamera(): void {
    const { pose } = this.poseFor(performance.now());
    this.pose = { pos: pose.pos.clone(), look: pose.look.clone(), fov: pose.fov };
  }

  private adapt(interval: number): void {
    if (!this.continuous || interval > 200 || interval <= 0) return;
    this.frameAverage += (interval - this.frameAverage) * 0.08;
    const phone = this.maxTier === 1;
    this.slow = this.frameAverage > (phone ? 36 : 22) ? this.slow + 1 : 0;
    this.fast = this.frameAverage < (phone ? 26 : 18) ? this.fast + 1 : 0;
    const next = this.slow >= 24 ? Math.max(0, this.tier - 1) : this.fast >= 180 ? Math.min(this.maxTier, this.tier + 1) : this.tier;
    if (next === this.tier) return;
    this.tier = next as Tier;
    this.slow = this.fast = 0;
    const quality = QUALITY[this.tier];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.ratio));
    this.batches[0]?.geometry.dispose();
    const sphere = new SphereGeometry(BOULE_R, quality.segments, quality.rows);
    for (const batch of this.batches) batch.geometry = sphere;
  }

  render(): number | null {
    if (this.disposed) return null;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.adapt(now - this.last);
    this.last = now;
    this.stepAnim(now);
    if (!this.anim && this.latest && this.view && this.latest.st !== this.view.st) this.advance();
    const { pose, rate } = this.poseFor(now);
    const moving = this.pose.pos.distanceToSquared(pose.pos) > 1e-7 || this.pose.look.distanceToSquared(pose.look) > 1e-7 || Math.abs(this.pose.fov - pose.fov) > 0.01;
    const k = moving ? 1 - Math.exp(-rate * dt * this.pace) : 1;
    this.pose.pos.lerp(pose.pos, k);
    this.pose.look.lerp(pose.look, k);
    this.pose.fov += (pose.fov - this.pose.fov) * k;
    this.camera.position.copy(this.pose.pos);
    this.camera.up.copy(UP);
    this.camera.lookAt(this.pose.look);
    if (Math.abs(this.camera.fov - this.pose.fov) > 0.01) {
      this.camera.fov = this.pose.fov;
      this.camera.updateProjectionMatrix();
    }
    let fading = false;
    for (const batch of this.batches) batch.count = 0;
    this.jackMesh.visible = false;
    for (const actor of this.actors.values()) {
      if (actor.gone > 0) {
        const t = (now - actor.gone) / FADE_MS;
        if (t >= 1) {
          this.removeActor(actor);
          continue;
        }
        const s = 1 - t;
        actor.mesh.scale.setScalar(s);
        actor.mesh.position.y = (actor.jack ? JACK_R : BOULE_R) + t * 0.25;
      } else if (actor.born > 0) {
        const t = Math.min(1, (now - actor.born) / FADE_MS);
        actor.mesh.scale.setScalar(0.4 + 0.6 * t);
        if (t >= 1) actor.born = 0;
      } else if (actor.mesh.scale.x !== 1) {
        actor.mesh.scale.setScalar(1);
      }
      fading ||= actor.gone > 0 || actor.born > 0;
      if (actor.jack) {
        this.jackMesh.visible = true;
        this.jackMesh.position.copy(actor.mesh.position);
        this.jackMesh.quaternion.copy(actor.mesh.quaternion);
        this.jackMesh.scale.copy(actor.mesh.scale);
      } else {
        const batch = this.batches[actor.seat];
        if (!batch || batch.count >= batch.instanceMatrix.count) continue;
        actor.mesh.updateMatrix();
        batch.setMatrixAt(batch.count++, actor.mesh.matrix);
        batch.instanceMatrix.needsUpdate = true;
      }
    }
    this.effects.project(this.actors.values());
    const jack = this.actors.get(0);
    const markOn = jack !== undefined && jack.gone === 0 && !this.anim && now >= this.holdUntil && this.mode !== 'head';
    this.jackMark.visible = markOn;
    if (markOn) {
      this.jackMark.position.copy(three(jack.x, jack.y, 0.004));
    }
    this.aimRing.scale.setScalar(this.placeAt ? 1.4 : 1);
    const dust = this.effects.update(now, this.camera, QUALITY[this.tier].dust);
    this.renderer.render(this.scene, this.camera);
    if (moving || this.measureDirty) this.hooks.measure();
    this.measureDirty = moving;
    if (!this.anim && this.view && this.settledStep !== this.view.st) {
      this.settledStep = this.view.st;
      this.hooks.settled(this.view.st);
    }
    const idle = this.isIdle();
    if (idle !== this.wasIdle) {
      this.wasIdle = idle;
      this.hooks.idle(idle);
    }
    this.continuous = Boolean(this.anim || moving || fading || dust);
    if (this.continuous) return 0;
    return now < this.holdUntil ? this.holdUntil - now : null;
  }

  dispose(): void {
    this.disposed = true;
    const textures = new Set<Texture>(this.extraTextures);
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points) {
        if (object instanceof InstancedMesh) object.dispose();
        object.geometry.dispose();
        const material = object.material as Material | Material[];
        for (const item of Array.isArray(material) ? material : [material]) {
          for (const value of Object.values(item)) if (value instanceof Texture) textures.add(value);
          item.dispose();
        }
      }
    });
    for (const texture of textures) texture.dispose();
    this.scene.environment = null;
    this.environment.dispose();
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.restore);
    this.sun.shadow.dispose();
    const renderer = this.renderer;
    const canvas = renderer.domElement;
    renderer.dispose();
    queueMicrotask(() => {
      if (!canvas.isConnected) renderer.forceContextLoss();
    });
  }
}
