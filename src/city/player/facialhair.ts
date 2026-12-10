import {
  BufferGeometry,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector2,
  type Object3D,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BeanRig, Owned } from '../../race/visuals';

export interface HairStyle {
  id: string;
  label: string;
  detail: string;
  price: number;
}

export interface HairColor {
  id: string;
  label: string;
  color: string;
}

interface Piece {
  outline: [number, number][];
  mirror: boolean;
}

interface Build {
  pieces: Piece[];
  depth: number;
  bevel: number;
  sheer?: boolean;
}

export const HAIR_STYLES: readonly HairStyle[] = [
  { id: 'none', label: 'Clean shave', detail: 'Smooth and fresh', price: 10 },
  { id: 'chevron', label: 'Chevron mustache', detail: 'Thick and classic', price: 40 },
  { id: 'pencil', label: 'Pencil mustache', detail: 'Thin and sharp', price: 35 },
  { id: 'handlebar', label: 'Handlebar mustache', detail: 'Waxed tips that sweep up', price: 60 },
  { id: 'walrus', label: 'Walrus mustache', detail: 'Big and bushy over the lip', price: 55 },
  { id: 'horseshoe', label: 'Horseshoe mustache', detail: 'Down to the chin on both sides', price: 60 },
  { id: 'vandyke', label: 'Van Dyke', detail: 'Pointed goatee and a mustache', price: 70 },
  { id: 'circle', label: 'Circle beard', detail: 'Mustache joined to a goatee', price: 65 },
  { id: 'chops', label: 'Mutton chops', detail: 'Big sideburns, clean chin', price: 70 },
  { id: 'stubble', label: 'Stubble', detail: 'A few days of growth', price: 25 },
  { id: 'full', label: 'Full beard', detail: 'Trimmed and even', price: 90 },
  { id: 'lumberjack', label: 'Lumberjack beard', detail: 'Long and thick', price: 110 },
  { id: 'santa', label: 'Big white beard', detail: 'Fluffy and long', price: 120 },
];

export const HAIR_COLORS: readonly HairColor[] = [
  { id: 'dark', label: 'Dark brown', color: '#4b3323' },
  { id: 'black', label: 'Black', color: '#2e2724' },
  { id: 'brown', label: 'Brown', color: '#6f4a2c' },
  { id: 'auburn', label: 'Auburn', color: '#8c401e' },
  { id: 'ginger', label: 'Ginger', color: '#c2763b' },
  { id: 'blonde', label: 'Blonde', color: '#dbb87c' },
  { id: 'grey', label: 'Grey', color: '#a19d98' },
  { id: 'white', label: 'White', color: '#f3f0ea' },
];

export const DYE_PRICE = 15;
const COLOR_STEP = 16;
const MOUTH_Y = 0.322;
const VISOR = { y: 0.42, z: -0.29, rx: 0.35, ry: 0.3, rz: 0.18 };
const BODY = { y0: -0.1, y1: 0.46, r: 0.42, offset: 0.18 };
const LIFT = 0.004;

const BUILDS: Record<string, Build> = {
  chevron: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.054],
          [0.05, 0.052],
          [0.095, 0.042],
          [0.124, 0.016],
          [0.12, -0.013],
          [0.08, -0.004],
          [0.04, 0.004],
          [0, 0.009],
        ],
      },
    ],
    depth: 0.02,
    bevel: 0.012,
  },
  pencil: {
    pieces: [
      {
        mirror: false,
        outline: [
          [0.012, 0.03],
          [0.06, 0.032],
          [0.104, 0.024],
          [0.114, 0.017],
          [0.102, 0.013],
          [0.06, 0.018],
          [0.012, 0.018],
        ],
      },
      {
        mirror: false,
        outline: [
          [-0.012, 0.018],
          [-0.06, 0.018],
          [-0.102, 0.013],
          [-0.114, 0.017],
          [-0.104, 0.024],
          [-0.06, 0.032],
          [-0.012, 0.03],
        ],
      },
    ],
    depth: 0.004,
    bevel: 0.005,
  },
  handlebar: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.052],
          [0.06, 0.05],
          [0.115, 0.044],
          [0.158, 0.056],
          [0.186, 0.084],
          [0.194, 0.104],
          [0.18, 0.098],
          [0.162, 0.07],
          [0.136, 0.032],
          [0.095, 0.009],
          [0.045, 0.004],
          [0, 0.011],
        ],
      },
    ],
    depth: 0.016,
    bevel: 0.01,
  },
  walrus: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.064],
          [0.06, 0.066],
          [0.112, 0.054],
          [0.146, 0.022],
          [0.152, -0.022],
          [0.142, -0.06],
          [0.118, -0.052],
          [0.096, -0.062],
          [0.072, -0.044],
          [0.048, -0.056],
          [0.024, -0.04],
          [0, -0.05],
        ],
      },
    ],
    depth: 0.03,
    bevel: 0.014,
  },
  horseshoe: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.052],
          [0.06, 0.05],
          [0.104, 0.042],
          [0.128, 0.018],
          [0.134, -0.05],
          [0.13, -0.13],
          [0.114, -0.152],
          [0.097, -0.13],
          [0.096, -0.03],
          [0.084, -0.002],
          [0.04, 0.006],
          [0, 0.011],
        ],
      },
    ],
    depth: 0.02,
    bevel: 0.011,
  },
  vandyke: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.046],
          [0.05, 0.046],
          [0.098, 0.038],
          [0.134, 0.05],
          [0.152, 0.068],
          [0.138, 0.066],
          [0.112, 0.03],
          [0.064, 0.012],
          [0, 0.016],
        ],
      },
      {
        mirror: true,
        outline: [
          [0, -0.042],
          [0.036, -0.046],
          [0.058, -0.072],
          [0.04, -0.118],
          [0.014, -0.162],
          [0, -0.174],
        ],
      },
    ],
    depth: 0.018,
    bevel: 0.01,
  },
  circle: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.05],
          [0.07, 0.048],
          [0.108, 0.034],
          [0.124, 0.006],
          [0.1, -0.006],
          [0.06, 0.0],
          [0, 0.006],
        ],
      },
      {
        mirror: true,
        outline: [
          [0, -0.046],
          [0.05, -0.044],
          [0.082, -0.03],
          [0.1, -0.004],
          [0.124, 0.006],
          [0.122, -0.05],
          [0.096, -0.1],
          [0.054, -0.128],
          [0, -0.136],
        ],
      },
    ],
    depth: 0.022,
    bevel: 0.012,
  },
  chops: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.046],
          [0.08, 0.046],
          [0.13, 0.034],
          [0.19, 0.072],
          [0.236, 0.15],
          [0.282, 0.162],
          [0.302, 0.06],
          [0.288, -0.05],
          [0.244, -0.112],
          [0.194, -0.104],
          [0.162, -0.052],
          [0.122, 0.0],
          [0.062, 0.012],
          [0, 0.016],
        ],
      },
    ],
    depth: 0.024,
    bevel: 0.012,
  },
  stubble: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.05],
          [0.07, 0.05],
          [0.12, 0.038],
          [0.13, 0.008],
          [0.1, -0.004],
          [0.06, 0.002],
          [0, 0.006],
        ],
      },
      {
        mirror: true,
        outline: [
          [0, -0.046],
          [0.05, -0.044],
          [0.084, -0.03],
          [0.104, -0.004],
          [0.13, 0.008],
          [0.19, 0.07],
          [0.25, 0.09],
          [0.27, 0.02],
          [0.235, -0.06],
          [0.17, -0.115],
          [0.1, -0.145],
          [0.045, -0.155],
          [0, -0.158],
        ],
      },
    ],
    depth: 0,
    bevel: 0,
    sheer: true,
  },
  full: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.054],
          [0.07, 0.054],
          [0.118, 0.044],
          [0.136, 0.012],
          [0.11, -0.006],
          [0.066, 0.0],
          [0, 0.006],
        ],
      },
      {
        mirror: true,
        outline: [
          [0, -0.048],
          [0.05, -0.046],
          [0.086, -0.032],
          [0.108, -0.006],
          [0.134, 0.016],
          [0.2, 0.084],
          [0.29, 0.12],
          [0.316, 0.034],
          [0.296, -0.064],
          [0.246, -0.158],
          [0.156, -0.226],
          [0.072, -0.256],
          [0, -0.264],
        ],
      },
    ],
    depth: 0.028,
    bevel: 0.016,
  },
  lumberjack: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.058],
          [0.07, 0.058],
          [0.122, 0.048],
          [0.142, 0.014],
          [0.114, -0.008],
          [0.066, -0.002],
          [0, 0.004],
        ],
      },
      {
        mirror: true,
        outline: [
          [0, -0.05],
          [0.05, -0.048],
          [0.088, -0.034],
          [0.112, -0.008],
          [0.14, 0.018],
          [0.204, 0.09],
          [0.3, 0.128],
          [0.33, 0.03],
          [0.318, -0.09],
          [0.27, -0.21],
          [0.196, -0.31],
          [0.11, -0.37],
          [0.05, -0.392],
          [0, -0.4],
        ],
      },
    ],
    depth: 0.04,
    bevel: 0.02,
  },
  santa: {
    pieces: [
      {
        mirror: true,
        outline: [
          [0, 0.066],
          [0.08, 0.068],
          [0.14, 0.058],
          [0.166, 0.016],
          [0.13, -0.01],
          [0.07, -0.004],
          [0, 0.004],
        ],
      },
      {
        mirror: true,
        outline: [
          [0, -0.052],
          [0.05, -0.05],
          [0.09, -0.036],
          [0.116, -0.008],
          [0.16, 0.02],
          [0.236, 0.118],
          [0.32, 0.14],
          [0.352, 0.0],
          [0.342, -0.16],
          [0.29, -0.32],
          [0.2, -0.44],
          [0.12, -0.49],
          [0.06, -0.47],
          [0, -0.52],
        ],
      },
    ],
    depth: 0.05,
    bevel: 0.026,
  },
};

export function encodeHair(style: number, color: number): number {
  return style + color * COLOR_STEP;
}

export function decodeHair(code: number): { style: number; color: number } {
  const value = Number.isInteger(code) && code > 0 ? code : 0;
  const style = value % COLOR_STEP;
  const color = Math.floor(value / COLOR_STEP);
  return { style: style < HAIR_STYLES.length ? style : 0, color: color < HAIR_COLORS.length ? color : 0 };
}

function surfaceZ(x: number, y: number): number {
  const u = x / VISOR.rx;
  const v = (y - VISOR.y) / VISOR.ry;
  const inside = 1 - u * u - v * v;
  const visor = inside > 0 ? VISOR.z - VISOR.rz * Math.sqrt(inside) : 0;
  const along = Math.min(BODY.y1, Math.max(BODY.y0, y - 0));
  const dy = y - along;
  const body = -Math.sqrt(Math.max(0, BODY.r * BODY.r - x * x - dy * dy));
  return Math.min(visor, body);
}

function outlineShape(piece: Piece): Shape {
  const points = piece.outline.map(([x, y]) => new Vector2(x, y));
  const full = piece.mirror
    ? [
        ...points,
        ...points
          .slice(1, -1)
          .reverse()
          .map((point) => new Vector2(-point.x, point.y)),
      ]
    : points;
  const shape = new Shape();
  const first = full[0] ?? new Vector2();
  shape.moveTo(first.x, first.y);
  shape.splineThru([...full.slice(1), first.clone()]);
  return shape;
}

const MAX_EDGE = 0.018;

function refine(source: BufferGeometry): BufferGeometry {
  let positions = Array.from(source.getAttribute('position').array);
  let uvs = Array.from(source.getAttribute('uv').array);
  for (let pass = 0; pass < 10; pass++) {
    const nextPositions: number[] = [];
    const nextUvs: number[] = [];
    let changed = false;
    const point = (index: number): number[] => [
      positions[index * 3] ?? 0,
      positions[index * 3 + 1] ?? 0,
      positions[index * 3 + 2] ?? 0,
      uvs[index * 2] ?? 0,
      uvs[index * 2 + 1] ?? 0,
    ];
    const middle = (a: number[], b: number[]): number[] => a.map((value, item) => (value + (b[item] ?? 0)) / 2);
    const long = (a: number[], b: number[]): boolean =>
      Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0)) > MAX_EDGE;
    const emit = (...corners: number[][]): void => {
      for (const corner of corners) {
        nextPositions.push(corner[0] ?? 0, corner[1] ?? 0, corner[2] ?? 0);
        nextUvs.push(corner[3] ?? 0, corner[4] ?? 0);
      }
    };
    for (let triangle = 0; triangle < positions.length / 9; triangle++) {
      const a = point(triangle * 3);
      const b = point(triangle * 3 + 1);
      const c = point(triangle * 3 + 2);
      const ab = long(a, b);
      const bc = long(b, c);
      const ca = long(c, a);
      if (!ab && !bc && !ca) {
        emit(a, b, c);
        continue;
      }
      changed = true;
      const mab = middle(a, b);
      const mbc = middle(b, c);
      const mca = middle(c, a);
      if (ab && bc && ca) emit(a, mab, mca, mab, b, mbc, mca, mbc, c, mab, mbc, mca);
      else if (ab && bc) emit(mab, b, mbc, a, mab, mbc, a, mbc, c);
      else if (bc && ca) emit(mbc, c, mca, a, b, mbc, a, mbc, mca);
      else if (ca && ab) emit(a, mab, mca, mab, b, c, mab, c, mca);
      else if (ab) emit(a, mab, c, mab, b, c);
      else if (bc) emit(a, b, mbc, a, mbc, c);
      else emit(a, b, mca, mca, b, c);
    }
    positions = nextPositions;
    uvs = nextUvs;
    if (!changed) break;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

function hairGeometry(build: Build): BufferGeometry {
  const parts = build.pieces.map((piece) => {
    const geometry =
      build.depth > 0
        ? new ExtrudeGeometry(outlineShape(piece), {
            depth: build.depth,
            bevelEnabled: build.bevel > 0,
            bevelThickness: build.bevel,
            bevelSize: build.bevel * 0.8,
            bevelSegments: 3,
            curveSegments: 10,
          })
        : new ShapeGeometry(outlineShape(piece), 10).toNonIndexed();
    geometry.deleteAttribute('normal');
    return geometry;
  });
  const joined = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const geometry = refine(joined);
  joined.dispose();
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const y = position.getY(index) + MOUTH_Y;
    const lift = position.getZ(index) + build.bevel;
    position.setXYZ(index, x, y - BODY.offset, surfaceZ(x, y) - lift - LIFT);
  }
  const uv = geometry.getAttribute('uv');
  for (let index = 0; index < position.count; index += 3) {
    for (const attribute of [position, uv]) {
      const size = attribute.itemSize;
      const array = attribute.array as Float32Array;
      for (let item = 0; item < size; item++) {
        const a = (index + 1) * size + item;
        const b = (index + 2) * size + item;
        const swap = array[a] ?? 0;
        array[a] = array[b] ?? 0;
        array[b] = swap;
      }
    }
  }
  const smooth = mergeVertices(geometry, 1e-4);
  geometry.dispose();
  smooth.computeVertexNormals();
  return smooth;
}

function hairTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#b4b4b4';
    context.fillRect(0, 0, 256, 256);
    for (let stroke = 0; stroke < 3600; stroke++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const length = 6 + Math.random() * 12;
      const angle = Math.PI / 2 + (Math.random() - 0.5) * 0.7;
      const shade = Math.random() < 0.55 ? 70 + Math.random() * 60 : 200 + Math.random() * 55;
      context.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.3 + Math.random() * 0.45})`;
      context.lineWidth = 0.8 + Math.random() * 0.9;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      context.stroke();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(7, 7);
  return texture;
}

interface HairKit {
  texture: CanvasTexture;
  geometries: Map<string, BufferGeometry>;
  materials: Map<string, MeshStandardMaterial>;
}

const kits = new WeakMap<Owned, HairKit>();
const worn = new WeakMap<BeanRig, { code: number; mesh: Mesh | null }>();

function kitOf(owned: Owned): HairKit {
  let kit = kits.get(owned);
  if (!kit) {
    const texture = hairTexture();
    owned.textures.push(texture);
    kit = { texture, geometries: new Map(), materials: new Map() };
    kits.set(owned, kit);
  }
  return kit;
}

function geometryOf(owned: Owned, kit: HairKit, id: string): BufferGeometry | null {
  const build = BUILDS[id];
  if (!build) return null;
  let geometry = kit.geometries.get(id);
  if (!geometry) {
    geometry = hairGeometry(build);
    owned.geometries.push(geometry);
    kit.geometries.set(id, geometry);
  }
  return geometry;
}

function materialOf(owned: Owned, kit: HairKit, color: string, sheer: boolean): MeshStandardMaterial {
  const key = `${color}:${sheer ? 's' : 'o'}`;
  let material = kit.materials.get(key);
  if (!material) {
    const tint = new Color(color);
    material = new MeshStandardMaterial({
      color: sheer ? tint.clone().lerp(new Color('#3d4350'), 0.5).multiplyScalar(0.7) : tint.clone().multiplyScalar(1.2),
      map: kit.texture,
      emissive: tint.clone().multiplyScalar(sheer ? 0 : 0.22),
      emissiveMap: kit.texture,
      roughness: sheer ? 0.95 : 0.58,
      metalness: 0,
      ...(sheer ? { transparent: true, opacity: 0.42, depthWrite: false } : {}),
    });
    owned.materials.push(material);
    kit.materials.set(key, material);
  }
  return material;
}

export function wearHair(owned: Owned, rig: BeanRig, code: number): void {
  const current = worn.get(rig);
  if (current && current.code === code) return;
  current?.mesh?.removeFromParent();
  const { style, color } = decodeHair(code);
  const id = HAIR_STYLES[style]?.id ?? 'none';
  const build = BUILDS[id];
  const body: Object3D | undefined = rig.torso.children[0];
  if (!build || !body) {
    worn.set(rig, { code, mesh: null });
    return;
  }
  const kit = kitOf(owned);
  const geometry = geometryOf(owned, kit, id);
  if (!geometry) {
    worn.set(rig, { code, mesh: null });
    return;
  }
  const mesh = new Mesh(geometry, materialOf(owned, kit, HAIR_COLORS[color]?.color ?? '#1d1815', build.sheer === true));
  mesh.castShadow = !build.sheer;
  mesh.receiveShadow = true;
  mesh.renderOrder = build.sheer ? 1 : 0;
  body.add(mesh);
  worn.set(rig, { code, mesh });
}
