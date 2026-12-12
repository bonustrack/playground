import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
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
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { FPS, WALL_X, WALL_Y, type Preview, type SimEvent } from './physics';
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
  sound: (event: SimEvent, jack: boolean) => void;
  roll: (speed: number) => void;
  idle: (idle: boolean) => void;
}

export interface Textures {
  gravel: Texture;
  squareA: Texture;
  squareB: Texture;
  bark: Texture;
  plank: Texture;
  jack: Texture;
}

export const TEXTURE_URLS = {
  gravel: './petanque/gravel.webp',
  squareA: './petanque/square-a.webp',
  squareB: './petanque/square-b.webp',
  bark: './petanque/bark.webp',
  plank: './petanque/plank.webp',
  jack: './petanque/jack.webp',
} as const;

export async function loadTextures(): Promise<Textures> {
  const loader = new TextureLoader();
  const entries = await Promise.all(
    Object.entries(TEXTURE_URLS).map(async ([key, url]) => {
      const texture = await loader.loadAsync(url);
      texture.colorSpace = SRGBColorSpace;
      return [key, texture] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as Textures;
}

const UP = new Vector3(0, 1, 0);
const HOLD_MS = 1300;
const FADE_MS = 420;
const R_BACK = 30;
const EYE = 1.6;
const SUN = new Vector3(0.42, 0.62, -0.66).normalize();
const TRUNKS: [number, number, number][] = [
  [-12.5, 5.2, 0.36],
  [-5.5, 5.8, 0.3],
  [1.5, 5.0, 0.34],
  [8.5, 5.6, 0.32],
  [14.5, 4.9, 0.38],
  [-9, -5.4, 0.33],
  [-2, -6.2, 0.37],
  [5, -5.1, 0.31],
  [12, -5.9, 0.35],
];

const three = (x: number, y: number, z = 0): Vector3 => new Vector3(x, z, -y);

function noiseCanvas(size: number, cells: number, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const hash = (x: number, y: number): number => {
    let n = ((x % cells) + cells) % cells;
    let m = ((y % cells) + cells) % cells;
    n = Math.imul(n * 374761393 + m * 668265263 + seed * 1442695041, 1274126177);
    m = n ^ (n >>> 13);
    return ((Math.imul(m, 1103515245) >>> 0) % 10000) / 10000;
  };
  const image = context.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const a = hash(ix, iy);
      const b = hash(ix + 1, iy);
      const c = hash(ix, iy + 1);
      const d = hash(ix + 1, iy + 1);
      const value = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      const index = (y * size + x) * 4;
      const byte = Math.round(value * 255);
      image.data[index] = byte;
      image.data[index + 1] = byte;
      image.data[index + 2] = byte;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function leafCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size, size);
  let seed = 7;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const blob = (x: number, y: number, radius: number, alpha: number): void => {
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const gradient = context.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius);
        gradient.addColorStop(0, `rgba(40,40,40,${alpha})`);
        gradient.addColorStop(0.55, `rgba(40,40,40,${alpha * 0.85})`);
        gradient.addColorStop(1, 'rgba(40,40,40,0)');
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
        context.fill();
      }
    }
  };
  for (let cluster = 0; cluster < 11; cluster++) {
    const cx = random() * size;
    const cy = random() * size;
    const spread = size * (0.08 + random() * 0.12);
    for (let leaf = 0; leaf < 40; leaf++) blob(cx + (random() - 0.5) * spread * 2, cy + (random() - 0.5) * spread * 2, size * (0.02 + random() * 0.045), 0.5);
  }
  for (let hole = 0; hole < 160; hole++) {
    const x = random() * size;
    const y = random() * size;
    const radius = size * (0.004 + random() * 0.01);
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const gradient = context.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius);
        gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  return canvas;
}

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

function puffCanvas(size: number): HTMLCanvasElement {
  const canvas = radialCanvas(size, [
    [0, 'rgba(255,255,255,0.9)'],
    [0.45, 'rgba(255,255,255,0.45)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  let seed = 3;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  context.globalCompositeOperation = 'destination-out';
  for (let index = 0; index < 90; index++) {
    context.fillStyle = `rgba(0,0,0,${0.15 + random() * 0.3})`;
    context.beginPath();
    context.arc(random() * size, random() * size, size * (0.02 + random() * 0.06), 0, Math.PI * 2);
    context.fill();
  }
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

const LEAF_GLSL = `
uniform sampler2D leafMap;
varying vec3 vLeafPos;
float leafShade() {
  float edge = smoothstep(1.6, 5.0, abs(vLeafPos.z));
  float a = texture2D(leafMap, vLeafPos.xz / 9.0 + vec2(0.13, 0.41)).r;
  float b = texture2D(leafMap, vLeafPos.xz / 23.0 + vec2(0.6, 0.2)).r;
  float leaf = min(a, mix(1.0, b, 0.7));
  return mix(1.0, leaf, 0.75 + 0.25 * edge);
}
`;

function withLeaves(material: MeshStandardMaterial, leafMap: Texture, extra?: (shader: WebGLProgramParametersWithUniforms) => void): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.leafMap = { value: leafMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLeafPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LEAF_GLSL}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat leafLight = leafShade();\nreflectedLight.directDiffuse *= leafLight;\nreflectedLight.directSpecular *= leafLight;');
    extra?.(shader);
  };
  material.customProgramCacheKey = () => (extra ? 'leaf-ground' : 'leaf');
}

interface Actor {
  id: number;
  jack: boolean;
  seat: number;
  mesh: Mesh;
  blob: Mesh;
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
  tracked: Map<number, { from: number; pts: number[] }>;
}

interface Puff {
  sprite: Sprite;
  start: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  grow: number;
  alpha: number;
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
  private readonly materials: { boule: MeshPhysicalMaterial[]; jack: MeshStandardMaterial; blob: MeshBasicMaterial };
  private readonly sphere = new SphereGeometry(BOULE_R, 48, 32);
  private readonly smallSphere = new SphereGeometry(JACK_R, 32, 20);
  private readonly blobGeometry = new PlaneGeometry(1, 1);
  private readonly puffs: Puff[] = [];
  private readonly marks: Mesh[] = [];
  private markIndex = 0;
  private readonly aimDots: Points;
  private readonly aimRing: Mesh;
  private readonly landRing: Mesh;
  private readonly zone: Mesh;
  private readonly countRings: Mesh[] = [];
  private readonly jackMark: Mesh;
  private readonly ringGeometry = new RingGeometry(0.052, 0.062, 48);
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
  private frame = 0;
  private wasIdle = false;
  private aimFacing: Point | null = null;
  private width = 1;
  private height = 1;
  private disposed = false;
  private pace = 1;
  private placeAt: Point | null = null;

  constructor(canvas: HTMLCanvasElement, textures: Textures, hooks: CourtHooks, phone: boolean) {
    this.hooks = hooks;
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 1.75));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    this.renderer = renderer;
    const anisotropy = Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

    const scene = this.scene;
    scene.background = new Color('#8cbbe9');
    scene.fog = new Fog('#a8927a', 20, 40);
    this.camera = new PerspectiveCamera(24, 1, 0.05, 140);

    const hemi = new HemisphereLight('#c4dcff', '#9c8262', 0.42);
    scene.add(hemi);
    scene.add(new AmbientLight('#fff1dc', 0.08));
    const sun = new DirectionalLight('#ffe6c2', 3.4);
    sun.castShadow = true;
    const mapSize = phone ? 1024 : 2048;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.camera.left = -6.5;
    sun.shadow.camera.right = 6.5;
    sun.shadow.camera.top = 6.5;
    sun.shadow.camera.bottom = -6.5;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.012;
    sun.shadow.radius = 3;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    const leafTexture = new CanvasTexture(leafCanvas(512));
    leafTexture.wrapS = RepeatWrapping;
    leafTexture.wrapT = RepeatWrapping;
    const macro = new CanvasTexture(noiseCanvas(256, 8, 4));
    macro.wrapS = RepeatWrapping;
    macro.wrapT = RepeatWrapping;

    const gravel = textures.gravel;
    gravel.wrapS = RepeatWrapping;
    gravel.wrapT = RepeatWrapping;
    gravel.anisotropy = anisotropy;
    const groundSize = 2 * R_BACK + 8;
    gravel.repeat.set(groundSize / 0.55, groundSize / 0.55);
    const groundMaterial = new MeshStandardMaterial({ map: gravel, bumpMap: gravel, bumpScale: 3.2, color: '#ece0cf', roughness: 0.97, metalness: 0, envMapIntensity: 0.4 });
    withLeaves(groundMaterial, leafTexture, (shader) => {
      shader.uniforms.macroMap = { value: macro };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D macroMap;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 farGravel = texture2D(map, vLeafPos.xz * 0.47 + vec2(0.31, 0.77)).rgb;
          float macroA = texture2D(macroMap, vLeafPos.xz * 0.045).r;
          float macroB = texture2D(macroMap, vLeafPos.xz * 0.19 + vec2(0.5)).r;
          diffuseColor.rgb = mix(diffuseColor.rgb, farGravel, 0.35 + 0.3 * macroB);
          diffuseColor.rgb *= mix(0.82, 1.1, macroA) * mix(0.93, 1.05, macroB);
          float worn = 1.0 - smoothstep(0.0, 2.2, abs(vLeafPos.z));
          diffuseColor.rgb *= mix(1.0, 0.93, worn * smoothstep(9.0, 6.0, abs(vLeafPos.x)));`,
        );
    });
    const ground = new Mesh(new PlaneGeometry(groundSize, groundSize), groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const lineMaterial = new MeshStandardMaterial({ color: '#efe9dc', roughness: 0.85 });
    const lines = new Group();
    const lineW = 0.014;
    for (const sign of [-1, 1]) {
      const long = new Mesh(new BoxGeometry(2 * HALF_X + lineW, 0.004, lineW), lineMaterial);
      long.position.set(0, 0.002, sign * HALF_Y);
      lines.add(long);
      const short = new Mesh(new BoxGeometry(lineW, 0.004, 2 * HALF_Y + lineW), lineMaterial);
      short.position.set(sign * HALF_X, 0.002, 0);
      lines.add(short);
    }
    for (const line of lines.children) line.receiveShadow = true;
    scene.add(lines);

    const plank = textures.plank;
    plank.wrapS = RepeatWrapping;
    plank.wrapT = RepeatWrapping;
    plank.anisotropy = anisotropy;
    const longPlank = plank.clone();
    longPlank.repeat.set((2 * WALL_X) / 1.4, 1);
    const shortPlank = plank.clone();
    shortPlank.repeat.set((2 * WALL_Y) / 1.4, 1);
    longPlank.needsUpdate = true;
    shortPlank.needsUpdate = true;
    const longMaterial = new MeshStandardMaterial({ map: longPlank, roughness: 0.88 });
    const shortMaterial = new MeshStandardMaterial({ map: shortPlank, roughness: 0.88 });
    withLeaves(longMaterial, leafTexture);
    withLeaves(shortMaterial, leafTexture);
    const boardH = 0.13;
    const boardT = 0.05;
    for (const sign of [-1, 1]) {
      const side = new Mesh(new BoxGeometry(2 * WALL_X + 2 * boardT, boardH, boardT), longMaterial);
      side.position.set(0, boardH / 2, sign * (WALL_Y + boardT / 2));
      const end = new Mesh(new BoxGeometry(boardT, boardH, 2 * WALL_Y), shortMaterial);
      end.position.set(sign * (WALL_X + boardT / 2), boardH / 2, 0);
      for (const mesh of [side, end]) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
      }
    }

    const bark = textures.bark;
    bark.wrapS = RepeatWrapping;
    bark.wrapT = RepeatWrapping;
    bark.repeat.set(2, 5);
    bark.anisotropy = anisotropy;
    const barkMaterial = new MeshStandardMaterial({ map: bark, roughness: 0.92 });
    withLeaves(barkMaterial, leafTexture);
    for (const [x, y, radius] of TRUNKS) {
      const trunk = new Mesh(new CylinderGeometry(radius * 0.7, radius * 1.12, 9, 28, 1, true), barkMaterial);
      trunk.position.copy(three(x, y, 4.5));
      trunk.rotation.y = x * 1.7;
      trunk.rotation.z = Math.sin(x * 3.1) * 0.05;
      trunk.receiveShadow = true;
      scene.add(trunk);
    }

    const pano = (texture: Texture, from: number, horizon: number): void => {
      texture.anisotropy = anisotropy;
      const f = 1 / Math.PI;
      const top = EYE + R_BACK * (horizon / 3) / f;
      const bottom = EYE - R_BACK * ((1 - horizon) / 3) / f;
      const material = new MeshBasicMaterial({ map: texture, fog: false, toneMapped: false, side: DoubleSide });
      const mesh = new Mesh(arcGeometry(R_BACK, bottom, top, from, from - Math.PI, 72), material);
      scene.add(mesh);
    };
    pano(textures.squareA, Math.PI / 2, 0.72);
    pano(textures.squareB, (3 * Math.PI) / 2, 0.72);

    const circle = new Mesh(new TorusGeometry(0.25, 0.008, 10, 72), new MeshStandardMaterial({ color: '#c8361f', roughness: 0.45 }));
    circle.rotation.x = -Math.PI / 2;
    circle.castShadow = true;
    circle.receiveShadow = true;
    scene.add(circle);
    this.circleMesh = circle;

    const boules: MeshPhysicalMaterial[] = [];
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
      withLeaves(material, leafTexture);
      boules.push(material);
    }
    const jackTexture = textures.jack;
    jackTexture.anisotropy = anisotropy;
    const jackMaterial = new MeshStandardMaterial({ map: jackTexture, color: '#ffd9a0', roughness: 0.42, envMapIntensity: 0.6 });
    withLeaves(jackMaterial, leafTexture);
    const blobMaterial = new MeshBasicMaterial({
      map: new CanvasTexture(
        radialCanvas(128, [
          [0, 'rgba(0,0,0,0.55)'],
          [0.35, 'rgba(0,0,0,0.38)'],
          [1, 'rgba(0,0,0,0)'],
        ]),
      ),
      transparent: true,
      depthWrite: false,
    });
    this.materials = { boule: boules, jack: jackMaterial, blob: blobMaterial };

    const puffTexture = new CanvasTexture(puffCanvas(128));
    for (let index = 0; index < 48; index++) {
      const sprite = new Sprite(new SpriteMaterial({ map: puffTexture, color: '#f3e6cb', transparent: true, depthWrite: false, opacity: 0, fog: false }));
      sprite.visible = false;
      scene.add(sprite);
      this.puffs.push({ sprite, start: -1, life: 1, vx: 0, vy: 0, vz: 0, grow: 1, alpha: 0 });
    }
    const markTexture = new CanvasTexture(
      radialCanvas(64, [
        [0, 'rgba(70,50,30,0.55)'],
        [0.6, 'rgba(70,50,30,0.35)'],
        [0.8, 'rgba(255,240,210,0.25)'],
        [1, 'rgba(255,240,210,0)'],
      ]),
    );
    for (let index = 0; index < 24; index++) {
      const mark = new Mesh(new CircleGeometry(1, 20), new MeshBasicMaterial({ map: markTexture, transparent: true, depthWrite: false, opacity: 0.8 }));
      mark.rotation.x = -Math.PI / 2;
      mark.visible = false;
      scene.add(mark);
      this.marks.push(mark);
    }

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
    this.aimDots = new Points(dotGeometry, new PointsMaterial({ size: 7, sizeAttenuation: false, map: dotTexture, transparent: true, depthWrite: false, opacity: 0.9, vertexColors: true }));
    this.aimDots.visible = false;
    this.aimDots.frustumCulled = false;
    scene.add(this.aimDots);
    const ringMaterial = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false, side: DoubleSide });
    this.aimRing = new Mesh(new RingGeometry(0.085, 0.11, 64), ringMaterial);
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.visible = false;
    scene.add(this.aimRing);
    this.landRing = new Mesh(new RingGeometry(0.028, 0.04, 40), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide }));
    this.landRing.rotation.x = -Math.PI / 2;
    this.landRing.visible = false;
    scene.add(this.landRing);
    const zoneMaterial = new MeshBasicMaterial({
      color: '#fff6e0',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: DoubleSide,
      clippingPlanes: [new Plane(new Vector3(0, 0, 1), HALF_Y - JACK_EDGE), new Plane(new Vector3(0, 0, -1), HALF_Y - JACK_EDGE), new Plane(new Vector3(-1, 0, 0), HALF_X - JACK_EDGE), new Plane(new Vector3(1, 0, 0), HALF_X - JACK_EDGE)],
    });
    this.zone = new Mesh(new RingGeometry(6.25, 10.25, 96, 1, -0.5, 1), zoneMaterial);
    this.zone.rotation.x = -Math.PI / 2;
    this.zone.visible = false;
    scene.add(this.zone);
    this.jackMark = new Mesh(new RingGeometry(0.055, 0.078, 48), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide }));
    this.jackMark.rotation.x = -Math.PI / 2;
    this.jackMark.visible = false;
    scene.add(this.jackMark);
    for (let index = 0; index < 14; index++) {
      const ring = new Mesh(this.ringGeometry, new MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.95, depthWrite: false, side: DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      scene.add(ring);
      this.countRings.push(ring);
    }

    const pmrem = new PMREMGenerator(renderer);
    const env = pmrem.fromScene(scene, 0.015, 0.1, 120, { position: new Vector3(0, 0.35, 0), size: phone ? 128 : 256 });
    scene.environment = env.texture;
    pmrem.dispose();
    this.placeSun(new Vector3(0, 0, 0));
  }

  setPace(pace: number): void {
    this.pace = Math.max(1, pace);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  private placeSun(focus: Vector3): void {
    const step = 0.5;
    const center = new Vector3(Math.round(focus.x / step) * step, 0, Math.round(focus.z / step) * step);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(SUN, 25);
    this.sun.target.updateMatrixWorld();
  }

  private actorFor(id: number, seat: number): Actor {
    const known = this.actors.get(id);
    if (known && known.gone === 0) return known;
    if (known) this.removeActor(known);
    const jack = id === 0;
    const material: Material = jack ? this.materials.jack : (this.materials.boule[seat] ?? this.materials.boule[0] ?? this.materials.jack);
    const mesh = new Mesh(jack ? this.smallSphere : this.sphere, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const blob = new Mesh(this.blobGeometry, this.materials.blob);
    blob.rotation.x = -Math.PI / 2;
    blob.renderOrder = 1;
    this.scene.add(mesh);
    this.scene.add(blob);
    const quat = new Quaternion().setFromAxisAngle(new Vector3(Math.sin(id * 2.3), Math.cos(id * 1.7), Math.sin(id * 0.9)).normalize(), id * 1.3);
    const actor: Actor = { id, jack, seat, mesh, blob, quat, x: 0, y: 0, z: jack ? JACK_R : BOULE_R, gone: 0, born: performance.now() };
    this.actors.set(id, actor);
    return actor;
  }

  private removeActor(actor: Actor): void {
    this.scene.remove(actor.mesh);
    this.scene.remove(actor.blob);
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
    const lift = Math.max(0, z - r);
    const size = r * (3.2 + lift * 6);
    actor.blob.position.copy(three(x, y, 0.0015));
    actor.blob.scale.set(size, size, 1);
    actor.blob.visible = lift < 0.6;
  }

  private show(view: View, fade: boolean): void {
    const previous = this.view;
    const reset = previous !== null && previous.n !== view.n;
    if (reset) for (const mark of this.marks) mark.visible = false;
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
    this.view = view;
    const circle = view.circle;
    this.circleMesh.position.copy(three(circle.x, circle.y, 0.006));
    this.showCounting(view);
    const focus = view.jack ?? { x: circle.x + circle.dir * 8, y: circle.y };
    this.placeSun(three((focus.x + circle.x) / 2 + circle.dir * 1.5, (focus.y + circle.y) / 2));
  }

  private showCounting(view: View): void {
    const color = view.team === null ? '#ffffff' : view.team === 0 ? '#f2c14e' : '#6cb6ff';
    this.countRings.forEach((ring, index) => {
      const id = view.counting[index];
      const ball = id === undefined ? undefined : view.balls.find((item) => item.id === id);
      ring.visible = ball !== undefined;
      if (!ball) return;
      ring.position.copy(three(ball.x, ball.y, 0.004));
      (ring.material as MeshBasicMaterial).color.set(color);
    });
  }

  sync(view: View, shot: Shot | null): void {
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
    const tracked = new Map<number, { from: number; pts: number[] }>();
    for (const track of shot.tracks) tracked.set(track.id, { from: track.from, pts: track.pts });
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
    this.anim = { shot, start: performance.now(), fired: 0, end: (shot.frames * 1000) / FPS, tracked };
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
    const frame = (elapsed * FPS) / 1000;
    const events = anim.shot.events;
    while (anim.fired < events.length && (events[anim.fired]?.f ?? 0) <= frame) {
      const event = events[anim.fired];
      anim.fired++;
      if (!event) continue;
      this.effect(event);
    }
    let rollSpeed = 0;
    for (const [id, track] of anim.tracked) {
      const actor = this.actors.get(id);
      if (!actor) continue;
      const count = track.pts.length / 3;
      const local = Math.max(0, Math.min(count - 1, frame - track.from));
      const index = Math.min(count - 1, Math.floor(local));
      const next = Math.min(count - 1, index + 1);
      const t = local - index;
      const at = (k: number, c: number): number => (track.pts[k * 3 + c] ?? 0) / 1000;
      const x = at(index, 0) + (at(next, 0) - at(index, 0)) * t;
      const y = at(index, 1) + (at(next, 1) - at(index, 1)) * t;
      const z = at(index, 2) + (at(next, 2) - at(index, 2)) * t;
      const r = actor.jack ? JACK_R : BOULE_R;
      const before = { x: actor.x, y: actor.y };
      this.place(actor, x, y, z, z < r + 0.02);
      if (id === anim.shot.bid && z < r + 0.01) {
        const dt = Math.max(1e-3, (this.frameMs * this.pace) / 1000);
        rollSpeed = Math.hypot(x - before.x, y - before.y) / dt;
      }
    }
    this.hooks.roll(rollSpeed);
    if (elapsed >= anim.end + 120) this.finish();
  }

  private frameMs = 16;

  private effect(event: SimEvent): void {
    const x = event.x / 1000;
    const y = event.y / 1000;
    const strength = event.s / 100;
    const jack = event.id === 0;
    if (event.k === 'land') {
      this.dust(x, y, Math.min(1.4, 0.25 + strength / 6), jack ? 0.5 : 1);
      if (strength > 2.2 && !jack) {
        const mark = this.marks[this.markIndex % this.marks.length];
        this.markIndex++;
        if (mark) {
          mark.position.copy(three(x, y, 0.0012));
          const size = 0.03 + Math.min(0.04, strength * 0.004);
          mark.scale.set(size, size, 1);
          (mark.material as MeshBasicMaterial).opacity = Math.min(0.85, 0.3 + strength * 0.06);
          mark.visible = true;
        }
      }
    } else if (event.k === 'hit' || event.k === 'wood') {
      this.dust(x, y, 0.3 + Math.min(0.6, strength / 10), 0.4);
    } else if (event.k === 'wall') {
      this.dust(x, y, 0.4, 0.5);
    }
    this.hooks.sound(event, jack);
  }

  private dust(x: number, y: number, size: number, amount: number): void {
    const now = performance.now();
    const count = Math.round(4 + 8 * amount);
    let used = 0;
    for (const puff of this.puffs) {
      if (used >= count) break;
      if (puff.start >= 0) continue;
      used++;
      const angle = (used / count) * Math.PI * 2 + Math.random() * 0.6;
      const speed = (0.12 + Math.random() * 0.25) * size;
      puff.start = now;
      puff.life = 900 + Math.random() * 900;
      puff.vx = Math.cos(angle) * speed;
      puff.vy = Math.sin(angle) * speed;
      puff.vz = 0.05 + Math.random() * 0.12 * size;
      puff.grow = (0.08 + Math.random() * 0.1) * size;
      puff.alpha = (0.4 + Math.random() * 0.25) * Math.min(1, 0.5 + size * 0.5);
      puff.sprite.position.copy(three(x + puff.vx * 0.1, y + puff.vy * 0.1, 0.02));
      puff.sprite.scale.set(puff.grow, puff.grow, 1);
      puff.sprite.visible = true;
    }
  }

  private stepDust(now: number, dt: number): boolean {
    let active = false;
    for (const puff of this.puffs) {
      if (puff.start < 0) continue;
      const t = (now - puff.start) / puff.life;
      if (t >= 1) {
        puff.start = -1;
        puff.sprite.visible = false;
        continue;
      }
      active = true;
      const position = puff.sprite.position;
      position.x += puff.vx * dt * (1 - t);
      position.z -= puff.vy * dt * (1 - t);
      position.y += puff.vz * dt;
      const scale = puff.grow * (1 + t * 2.4);
      puff.sprite.scale.set(scale, scale, 1);
      (puff.sprite.material as SpriteMaterial).opacity = puff.alpha * (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88);
    }
    return active;
  }

  setAim(preview: Preview | null, shoot: boolean): void {
    if (!preview) {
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
    for (let index = from; index < pts.length && used < 160; index += stride) {
      const point = pts[index];
      if (!point) continue;
      const v = three(point[0], point[1], Math.max(0.012, point[2]));
      array[used * 3] = v.x;
      array[used * 3 + 1] = v.y;
      array[used * 3 + 2] = v.z;
      const fade = Math.min(1, (index - from) / (total * 0.35));
      tint[used * 4] = 1;
      tint[used * 4 + 1] = 1;
      tint[used * 4 + 2] = 1;
      tint[used * 4 + 3] = 0.15 + 0.75 * fade;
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
    this.zone.visible = circle !== null;
    if (!circle) return;
    this.zone.geometry.dispose();
    const angle = Math.asin(Math.min(1, (HALF_Y - JACK_EDGE + Math.abs(circle.y)) / 6.25));
    const start = circle.dir === 1 ? -angle : Math.PI - angle;
    this.zone.geometry = new RingGeometry(6.25, Math.max(6.3, far), 96, 1, start, angle * 2);
    this.zone.position.copy(three(circle.x, circle.y, 0.003));
  }

  setMode(mode: CamMode, facing: Point | null): void {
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
    const facing = this.aimFacing ?? head;
    const fx = facing.x - circle.x;
    const fy = facing.y - circle.y;
    const length = Math.hypot(fx, fy) || 1;
    const fwd = { x: fx / length, y: fy / length };
    const anim = this.anim;
    if (anim) {
      const actor = this.actors.get(anim.shot.bid);
      const elapsed = (now - anim.start) * this.pace;
      const late = elapsed > anim.end - 1100;
      if (actor && !late) {
        const total = Math.max(2, Math.hypot(head.x - circle.x, head.y - circle.y));
        const toHead = Math.hypot(head.x - actor.x, head.y - actor.y);
        const progress = Math.max(0, Math.min(1, 1 - toHead / total));
        const right = { x: fwd.y, y: -fwd.x };
        const along = -1.5 + progress * total * 0.5;
        const pos = three(circle.x + fwd.x * along + right.x * 0.5, circle.y + fwd.y * along + right.y * 0.5, 1.7 + progress * 0.5 + Math.max(0, actor.z - 2) * 0.25);
        const ball = three(actor.x, actor.y, actor.z);
        const ground = three(head.x, head.y, 0);
        const look = ball.clone().multiplyScalar(0.55).add(ground.clone().multiplyScalar(0.45));
        const toBall = ball.clone().sub(pos).normalize();
        const toGround = ground.clone().sub(pos).normalize();
        const spread = (Math.acos(Math.max(-1, Math.min(1, toBall.dot(toGround)))) * 180) / Math.PI;
        const aspect = Math.min(1, this.width / this.height);
        const fov = Math.min(64, Math.max(this.fitFov(30, 28), (spread * 1.35 + 8) / Math.max(0.55, aspect)));
        return { pose: { pos, look, fov }, rate: 5 };
      }
      return { pose: this.headPose(view, fwd), rate: 2.4 };
    }
    if (now < this.holdUntil) return { pose: this.headPose(view, fwd), rate: 2.4 };
    if (this.mode === 'head') return { pose: this.headPose(view, fwd), rate: 2 };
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
    const right = { x: fwd.y, y: -fwd.x };
    const tall = this.width / this.height < 0.85;
    const short = !tall && this.height < 470;
    const camHeight = tall ? 2.35 : short ? 1.95 : 1.62;
    const back = tall ? 2.1 : 1.6;
    const lead = tall ? -0.9 : short ? -1.1 : 1.2;
    return {
      pose: {
        pos: three(circle.x - fwd.x * back + right.x * 0.42, circle.y - fwd.y * back + right.y * 0.42, camHeight),
        look: three(facing.x + fwd.x * lead, facing.y + fwd.y * lead, tall || short ? 0 : 0.32),
        fov: this.fitFov(short ? 26 : 30, tall ? 21 : 28),
      },
      rate: 3,
    };
  }

  private headPose(view: View, fwd: Point): Pose {
    const head = this.headCenter(view);
    const side = { x: -fwd.y, y: fwd.x };
    let spread = 0.4;
    for (const ball of view.balls) {
      const d = Math.hypot(ball.x - head.x, ball.y - head.y);
      if (d < 2.5) spread = Math.max(spread, d);
    }
    const back = 2.3 + spread * 1.2;
    return {
      pos: three(head.x - fwd.x * back + side.x * 0.7, head.y - fwd.y * back + side.y * 0.7, 1.15 + spread * 0.55),
      look: three(head.x + fwd.x * 0.2, head.y + fwd.y * 0.2, 0),
      fov: this.fitFov(36, 40),
    };
  }

  private snapCamera(): void {
    const { pose } = this.poseFor(performance.now());
    this.pose = { pos: pose.pos.clone(), look: pose.look.clone(), fov: pose.fov };
  }

  render(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.frameMs = Math.max(1, now - this.last);
    this.last = now;
    this.frame++;
    this.stepAnim(now);
    if (!this.anim && this.latest && this.view && this.latest.st !== this.view.st) this.advance();
    const { pose, rate } = this.poseFor(now);
    const k = 1 - Math.exp(-rate * dt);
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
    for (const actor of [...this.actors.values()]) {
      if (actor.gone > 0) {
        const t = (now - actor.gone) / FADE_MS;
        if (t >= 1) {
          this.removeActor(actor);
          continue;
        }
        const s = 1 - t;
        actor.mesh.scale.setScalar(s);
        actor.blob.scale.setScalar(s * (actor.jack ? JACK_R : BOULE_R) * 3.2);
        actor.mesh.position.y = (actor.jack ? JACK_R : BOULE_R) + t * 0.25;
      } else if (actor.born > 0) {
        const t = Math.min(1, (now - actor.born) / FADE_MS);
        actor.mesh.scale.setScalar(0.4 + 0.6 * t);
        if (t >= 1) actor.born = 0;
      } else if (actor.mesh.scale.x !== 1) {
        actor.mesh.scale.setScalar(1);
      }
    }
    const jack = this.actors.get(0);
    const markOn = jack !== undefined && jack.gone === 0 && !this.anim && now >= this.holdUntil && this.mode !== 'head';
    this.jackMark.visible = markOn;
    if (markOn) {
      this.jackMark.position.copy(three(jack.x, jack.y, 0.004));
      this.jackMark.scale.setScalar(1 + Math.max(0, Math.sin(now / 420)) * 0.25);
    }
    const pulse = 1 + Math.sin(now / 260) * 0.06;
    if (this.aimRing.visible) this.aimRing.scale.setScalar(this.placeAt ? 1.4 * pulse : pulse);
    this.stepDust(now, dt);
    this.renderer.render(this.scene, this.camera);
    const idle = this.isIdle();
    if (idle !== this.wasIdle) {
      this.wasIdle = idle;
      this.hooks.idle(idle);
    }
  }

  dispose(): void {
    this.disposed = true;
    const textures = new Set<Texture>();
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points || object instanceof Sprite) {
        object.geometry.dispose();
        const material = object.material as Material | Material[];
        for (const item of Array.isArray(material) ? material : [material]) {
          for (const value of Object.values(item)) if (value instanceof Texture) textures.add(value);
          item.dispose();
        }
      }
    });
    for (const texture of textures) texture.dispose();
    this.scene.environment?.dispose();
    const renderer = this.renderer;
    const canvas = renderer.domElement;
    renderer.dispose();
    queueMicrotask(() => {
      if (!canvas.isConnected) renderer.forceContextLoss();
    });
  }
}
