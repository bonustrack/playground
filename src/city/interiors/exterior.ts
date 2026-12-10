import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import type { GameContext } from '../core/types';
import { CURB_HEIGHT, FLOOR_HEIGHT, type Rect } from '../world/layout';
import { createKit } from './kit';
import type { InteriorKind } from './catalog';
import type { Place } from './placement';
import { paintSignAtlas, SIGN_ROW, SIGN_ROWS, SIGN_WIDTH } from './signs';

export interface RoofPart {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface Rooftop {
  place: Place;
  floor: Rect & { y: number };
  solids: RoofPart[];
  exit: { x: number; z: number; yaw: number };
  door: { x: number; z: number };
  lights: { x: number; y: number; z: number }[];
}

export interface Exterior {
  open: (id: string) => void;
  update: (dt: number) => void;
  rooftop: Rooftop | null;
}

const UP = new Vector3(0, 1, 0);

function leafTexture(kind: 'glass' | 'wood'): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (context) {
    if (kind === 'wood') {
      const grain = context.createLinearGradient(0, 0, 128, 0);
      grain.addColorStop(0, '#4a2f20');
      grain.addColorStop(0.5, '#5d3b28');
      grain.addColorStop(1, '#46291b');
      context.fillStyle = grain;
      context.fillRect(0, 0, 128, 256);
      context.strokeStyle = 'rgba(20,10,5,0.55)';
      context.lineWidth = 5;
      context.strokeRect(18, 18, 92, 98);
      context.strokeRect(18, 140, 92, 98);
      context.fillStyle = '#c9a46a';
      context.fillRect(100, 118, 10, 22);
    } else {
      context.fillStyle = 'rgba(160, 190, 205, 0.3)';
      context.fillRect(0, 0, 128, 256);
      context.fillStyle = '#1d1f22';
      context.fillRect(0, 0, 128, 12);
      context.fillRect(0, 244, 128, 12);
      context.fillRect(0, 0, 12, 256);
      context.fillRect(116, 0, 12, 256);
      context.fillRect(0, 196, 128, 22);
      context.fillStyle = '#d7d9dc';
      context.fillRect(20, 120, 88, 8);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.6, '#d8d2ca');
    gradient.addColorStop(1, '#6e6863');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 8, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const FRONT_MARGIN = 0.35;

function storefronts(
  places: readonly Place[],
  fronts: Partial<Record<InteriorKind, Texture | null>>,
): { kind: InteriorKind; texture: Texture; geometry: BufferGeometry }[] {
  const result: { kind: InteriorKind; texture: Texture; geometry: BufferGeometry }[] = [];
  for (const item of places) {
    const texture = fronts[item.kind];
    if (!texture) continue;
    const building = item.building;
    const tier = building.tiers[0] ?? building;
    const angle = item.yaw + Math.PI;
    const axisX = Math.cos(angle);
    const axisZ = -Math.sin(angle);
    const corners = [
      (tier.minX - item.facadeX) * axisX + (tier.minZ - item.facadeZ) * axisZ,
      (tier.maxX - item.facadeX) * axisX + (tier.maxZ - item.facadeZ) * axisZ,
      (tier.minX - item.facadeX) * axisX + (tier.maxZ - item.facadeZ) * axisZ,
      (tier.maxX - item.facadeX) * axisX + (tier.minZ - item.facadeZ) * axisZ,
    ];
    const start = Math.min(...corners) + FRONT_MARGIN;
    const end = Math.max(...corners) - FRONT_MARGIN;
    const doorHalf = (item.kind === 'garage' ? 5.4 : 1.9) / 2 + 0.17;
    const floor = FLOOR_HEIGHT[building.style];
    const height = Math.max(2.6, floor - CURB_HEIGHT - 0.05);
    const bay = floor * (building.style === 'glass' ? 0.9 : 1);
    const frame = new Matrix4().compose(
      new Vector3(item.facadeX, CURB_HEIGHT, item.facadeZ),
      new Quaternion().setFromAxisAngle(UP, angle),
      new Vector3(1, 1, 1),
    );
    for (const [from, to] of [
      [start, -doorHalf],
      [doorHalf, end],
    ] as const) {
      const length = to - from;
      if (length < 1.2) continue;
      const bays = Math.max(1, Math.round(length / bay));
      const pane = new PlaneGeometry(length, height).translate((from + to) / 2, height / 2, 0.035);
      const uv = pane.getAttribute('uv');
      for (let index = 0; index < uv.count; index++) uv.setX(index, uv.getX(index) * bays);
      pane.applyMatrix4(frame);
      result.push({ kind: item.kind, texture, geometry: pane });
    }
  }
  return result;
}

export function buildExterior(
  ctx: GameContext,
  places: readonly Place[],
  textures: { shutter: Texture | null; elevator: Texture | null; fronts: Partial<Record<InteriorKind, Texture | null>> },
): Exterior {
  const { owned } = ctx;
  const kit = createKit(CURB_HEIGHT);
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = SIGN_WIDTH;
  atlasCanvas.height = SIGN_ROW * SIGN_ROWS.length;
  const atlasContext = atlasCanvas.getContext('2d');
  if (atlasContext) paintSignAtlas(atlasContext);
  const atlas = new CanvasTexture(atlasCanvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  const glassLeaf = leafTexture('glass');
  const woodLeaf = leafTexture('wood');
  const glow = glowTexture();
  owned.textures.push(atlas, glassLeaf, woodLeaf, glow);
  const signMaterial = new MeshStandardMaterial({
    map: atlas,
    emissive: '#ffffff',
    emissiveMap: atlas,
    emissiveIntensity: 0.3,
    roughness: 0.6,
    transparent: true,
  });
  const glowMaterial = new MeshBasicMaterial({ map: glow, vertexColors: true });
  const lampMaterial = new MeshBasicMaterial({ color: new Color('#ffffff'), vertexColors: true });
  const shutterMaterial = new MeshStandardMaterial({ map: textures.shutter, color: '#c9ced4', roughness: 0.5, metalness: 0.45 });
  const elevatorMaterial = new MeshStandardMaterial({ map: textures.elevator, roughness: 0.3, metalness: 0.5 });
  const materials: Record<string, Material> = {
    frame: new MeshStandardMaterial({ roughness: 0.4, metalness: 0.7, vertexColors: true }),
    stone: new MeshStandardMaterial({ roughness: 0.8, vertexColors: true }),
    lamp: lampMaterial,
    glow: glowMaterial,
    sign: signMaterial,
    shutter: shutterMaterial,
    elevator: elevatorMaterial,
    rail: new MeshStandardMaterial({
      color: '#b9c6cc',
      transparent: true,
      opacity: 0.28,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
      side: DoubleSide,
    }),
    wood: new MeshStandardMaterial({ roughness: 0.6, vertexColors: true }),
    cushion: new MeshStandardMaterial({ roughness: 0.95, vertexColors: true }),
    leaf: new MeshStandardMaterial({ roughness: 0.7, vertexColors: true, side: DoubleSide }),
  };
  for (const material of Object.values(materials)) owned.materials.push(material);

  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const place = (geometry: BufferGeometry, key: string, color: string, frame: Matrix4): void => {
    geometry.applyMatrix4(frame);
    kit.geometry(key, geometry, { color });
  };
  const leaves: { place: Place; frame: Matrix4; hinge: number; side: number; width: number; height: number; wood: boolean }[] = [];
  const shutters: { place: Place; frame: Matrix4; width: number; height: number }[] = [];
  for (const item of places) {
    const frame = new Matrix4().compose(
      new Vector3(item.facadeX, CURB_HEIGHT, item.facadeZ),
      quaternion.setFromAxisAngle(UP, item.yaw + Math.PI),
      new Vector3(1, 1, 1),
    );
    const garage = item.kind === 'garage';
    const width = garage ? 5.4 : 1.9;
    const height = garage ? 3.4 : 2.5;
    const trim = item.kind === 'bank' ? '#c9a46a' : item.kind === 'lobby' ? '#b8925c' : '#1c1e21';
    place(new PlaneGeometry(width, height).translate(0, height / 2, 0.02), 'glow', item.spec.glow, frame);
    for (const sign of [-1, 1]) {
      place(
        new BoxGeometry(0.16, height + 0.18, 0.22).translate(sign * (width / 2 + 0.08), (height + 0.18) / 2, 0.11),
        'frame',
        trim,
        frame,
      );
    }
    place(new BoxGeometry(width + 0.32, 0.2, 0.22).translate(0, height + 0.1, 0.11), 'frame', trim, frame);
    place(new BoxGeometry(width + 0.7, 0.05, 0.7).translate(0, 0.025, 0.35), 'stone', '#5d5a56', frame);
    for (const sign of [-1, 1]) {
      const x = sign * (width / 2 + 0.5);
      place(new BoxGeometry(0.18, 0.34, 0.12).translate(x, 2.15, 0.06), 'frame', '#26282b', frame);
      place(new BoxGeometry(0.12, 0.26, 0.02).translate(x, 2.15, 0.125), 'lamp', '#ffd59c', frame);
    }
    const signY = Math.max(FLOOR_HEIGHT[item.building.style] * 0.95 + 0.12, height + 0.55);
    const signWidth = garage ? 5.2 : 4.0;
    const row = SIGN_ROWS.indexOf(item.kind);
    place(
      new BoxGeometry(signWidth + 0.16, signWidth / 6 + 0.16, 0.1).translate(0, signY + signWidth / 12, 0.05),
      'frame',
      '#141414',
      frame,
    );
    const signGeometry = new PlaneGeometry(signWidth, signWidth / 6).translate(0, signY + signWidth / 12, 0.105);
    const uv = signGeometry.getAttribute('uv');
    const top = 1 - (row * SIGN_ROW) / atlasCanvas.height;
    const bottom = 1 - ((row + 1) * SIGN_ROW) / atlasCanvas.height;
    for (let index = 0; index < uv.count; index++) uv.setY(index, uv.getY(index) > 0.5 ? top : bottom);
    place(signGeometry, 'sign', '#ffffff', frame);
    if (garage) shutters.push({ place: item, frame, width, height });
    else {
      const wood = item.kind === 'bank';
      for (const side of [-1, 1])
        leaves.push({ place: item, frame, hinge: (side * width) / 2, side, width: width / 2 - 0.01, height: height - 0.02, wood });
    }
  }

  let rooftop: Rooftop | null = null;
  const roofKits: ReturnType<typeof createKit>[] = [];
  const lobby = places.find((item) => item.kind === 'lobby' && item.roof);
  if (lobby?.roof) {
    const { tier, y, crown } = lobby.roof;
    const roofKit = createKit(y);
    roofKits.push(roofKit);
    const solids: RoofPart[] = [];
    const inset = 0.25;
    const x0 = tier.minX + inset;
    const x1 = tier.maxX - inset;
    const z0 = tier.minZ + inset;
    const z1 = tier.maxZ - inset;
    const railHeight = 1.1;
    const edges: [number, number, number, number][] = [
      [x0, x1, z0, z0],
      [x0, x1, z1, z1],
      [x0, x0, z0, z1],
      [x1, x1, z0, z1],
    ];
    for (const [ax, bx, az, bz] of edges) {
      const alongX = az === bz;
      const length = alongX ? bx - ax : bz - az;
      const cx = (ax + bx) / 2;
      const cz = (az + bz) / 2;
      const pane = new PlaneGeometry(length, railHeight - 0.1);
      if (!alongX) pane.rotateY(Math.PI / 2);
      pane.translate(cx, y + (railHeight - 0.1) / 2, cz);
      roofKit.geometry('rail', pane, { color: '#ffffff' });
      roofKit.box(
        'frame',
        alongX ? ax : cx - 0.04,
        alongX ? bx : cx + 0.04,
        y + railHeight - 0.06,
        y + railHeight,
        alongX ? cz - 0.04 : az,
        alongX ? cz + 0.04 : bz,
        { color: '#2b2d30' },
      );
      for (let along = 0; along <= length + 0.01; along += Math.max(1.2, length / Math.ceil(length / 2))) {
        const px = alongX ? ax + along : cx;
        const pz = alongX ? cz : az + along;
        roofKit.box('frame', px - 0.03, px + 0.03, y, y + railHeight, pz - 0.03, pz + 0.03, { color: '#2b2d30' });
      }
      solids.push({
        minX: alongX ? ax : cx - 0.1,
        maxX: alongX ? bx : cx + 0.1,
        minY: y,
        maxY: y + railHeight,
        minZ: alongX ? cz - 0.1 : az,
        maxZ: alongX ? cz + 0.1 : bz,
      });
    }
    const frame = { originX: (tier.minX + tier.maxX) / 2, originZ: (tier.minZ + tier.maxZ) / 2, yaw: lobby.yaw };
    const swap = Math.abs(Math.sin(lobby.yaw)) > 0.5;
    const tw = swap ? tier.maxZ - tier.minZ : tier.maxX - tier.minX;
    const td = swap ? tier.maxX - tier.minX : tier.maxZ - tier.minZ;
    const toWorld = (lx: number, lz: number): { x: number; z: number } => {
      const cos = Math.cos(frame.yaw);
      const sin = Math.sin(frame.yaw);
      return { x: frame.originX + lx * cos + lz * sin, z: frame.originZ - lx * sin + lz * cos };
    };
    const localBox = (lx0: number, lx1: number, lz0: number, lz1: number): { minX: number; maxX: number; minZ: number; maxZ: number } => {
      const a = toWorld(lx0, lz0);
      const b = toWorld(lx1, lz1);
      return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
    };
    const housing = localBox(-tw / 2 + 0.6, -tw / 2 + 3.4, td / 2 - 3.2, td / 2 - 0.6);
    roofKit.box('stone', housing.minX, housing.maxX, y, y + 3.1, housing.minZ, housing.maxZ, { color: '#d9d4cc', ao: true });
    roofKit.box('frame', housing.minX - 0.1, housing.maxX + 0.1, y + 3.1, y + 3.25, housing.minZ - 0.1, housing.maxZ + 0.1, {
      color: '#2b2d30',
    });
    const doorCenter = toWorld(-tw / 2 + 2.0, td / 2 - 3.2);
    const doorFrame = new Matrix4().compose(
      new Vector3(doorCenter.x, y, doorCenter.z),
      quaternion.setFromAxisAngle(UP, lobby.yaw + Math.PI),
      new Vector3(1, 1, 1),
    );
    const doorPlane = new PlaneGeometry(1.5, 2.3).translate(0, 1.15, 0.015).applyMatrix4(doorFrame);
    roofKit.geometry('elevator', doorPlane, { color: '#ffffff' });
    const lampPlane = new BoxGeometry(0.5, 0.14, 0.06).translate(0, 2.55, 0.04).applyMatrix4(doorFrame);
    roofKit.geometry('lamp', lampPlane, { color: '#ffd59c' });
    solids.push({ minX: housing.minX, maxX: housing.maxX, minY: y, maxY: y + 3.2, minZ: housing.minZ, maxZ: housing.maxZ });
    const exitPoint = toWorld(-tw / 2 + 2.0, td / 2 - 5.6);
    const lights: { x: number; y: number; z: number }[] = [];
    const lounge = toWorld(tw / 2 - 3.0, -td / 2 + 3.0);
    for (let index = 0; index < 3; index++) {
      const spotAt = toWorld(-tw / 2 + 1.6 + index * 1.5, -td / 2 + 1.6);
      if (Math.abs(spotAt.x - lounge.x) < 2.6 && Math.abs(spotAt.z - lounge.z) < 2.6) continue;
      const lounger = localBox(-tw / 2 + 1.2 + index * 1.5, -tw / 2 + 2.0 + index * 1.5, -td / 2 + 0.7, -td / 2 + 2.7);
      roofKit.box('wood', lounger.minX, lounger.maxX, y + 0.15, y + 0.3, lounger.minZ, lounger.maxZ, { color: '#8a6a4a', ao: true });
      roofKit.box('cushion', lounger.minX + 0.04, lounger.maxX - 0.04, y + 0.3, y + 0.38, lounger.minZ + 0.04, lounger.maxZ - 0.04, {
        color: '#f2efe8',
      });
      roofKit.box('frame', lounger.minX + 0.05, lounger.maxX - 0.05, y, y + 0.15, lounger.minZ + 0.1, lounger.maxZ - 0.1, {
        color: '#3a3a3a',
      });
    }
    if (tw > 10 && td > 10) {
      const pit = localBox(tw / 2 - 3.6, tw / 2 - 2.4, -td / 2 + 2.4, -td / 2 + 3.6);
      roofKit.box('stone', pit.minX, pit.maxX, y, y + 0.42, pit.minZ, pit.maxZ, { color: '#4a4744', ao: true });
      roofKit.box('lamp', pit.minX + 0.12, pit.maxX - 0.12, y + 0.42, y + 0.44, pit.minZ + 0.12, pit.maxZ - 0.12, { color: '#ff8a3d' });
      solids.push({ minX: pit.minX, maxX: pit.maxX, minY: y, maxY: y + 0.45, minZ: pit.minZ, maxZ: pit.maxZ });
      for (const [lx0, lx1, lz0, lz1] of [
        [tw / 2 - 4.9, tw / 2 - 4.1, -td / 2 + 1.9, -td / 2 + 4.1],
        [tw / 2 - 3.9, tw / 2 - 2.1, -td / 2 + 4.3, -td / 2 + 5.1],
      ] as const) {
        const seat = localBox(lx0, lx1, lz0, lz1);
        roofKit.box('cushion', seat.minX, seat.maxX, y, y + 0.42, seat.minZ, seat.maxZ, { color: '#e9e2d6', ao: true });
        solids.push({ minX: seat.minX, maxX: seat.maxX, minY: y, maxY: y + 0.42, minZ: seat.minZ, maxZ: seat.maxZ });
      }
      lights.push({ x: (pit.minX + pit.maxX) / 2, y: y + 1.2, z: (pit.minZ + pit.maxZ) / 2 });
    }
    for (const [lx, lz] of [
      [tw / 2 - 0.9, td / 2 - 0.9],
      [-tw / 2 + 0.9, -td / 2 + 0.9],
      [tw / 2 - 0.9, -td / 2 + 0.9],
    ] as const) {
      const at = toWorld(lx, lz);
      roofKit.cylinder('stone', at.x, at.z, y, y + 0.6, 0.38, { top: 0.44, color: '#3d3a37', ao: true });
      for (const [dx, dy, dz, r] of [
        [0, 1.0, 0, 0.45],
        [0.2, 0.85, 0.15, 0.35],
        [-0.18, 1.25, -0.1, 0.32],
      ] as const) {
        roofKit.sphere('leaf', at.x + dx, y + dy, at.z + dz, r, { color: '#3f7d3a', segments: 10, squash: 1.2 });
      }
      solids.push({ minX: at.x - 0.44, maxX: at.x + 0.44, minY: y, maxY: y + 1.4, minZ: at.z - 0.44, maxZ: at.z + 0.44 });
    }
    const corners = [toWorld(-tw / 2 + 0.4, -td / 2 + 0.4), toWorld(tw / 2 - 0.4, -td / 2 + 0.4), toWorld(tw / 2 - 0.4, td / 2 - 0.4)];
    for (let index = 0; index < corners.length - 1; index++) {
      const a = corners[index];
      const b = corners[index + 1];
      if (!a || !b) continue;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const count = Math.max(4, Math.round(length / 0.6));
      for (let step = 0; step <= count; step++) {
        const t = step / count;
        const sag = Math.sin(t * Math.PI) * 0.5;
        roofKit.sphere('lamp', a.x + (b.x - a.x) * t, y + 2.4 - sag, a.z + (b.z - a.z) * t, 0.045, { color: '#ffd59c', segments: 6 });
      }
      roofKit.cylinder('frame', a.x, a.z, y, y + 2.5, 0.04, { color: '#2b2d30', segments: 6 });
    }
    const last = corners.at(-1);
    if (last) roofKit.cylinder('frame', last.x, last.z, y, y + 2.5, 0.04, { color: '#2b2d30', segments: 6 });
    lights.push({ x: lounge.x, y: y + 2.2, z: lounge.z });
    if (crown) solids.push({ minX: crown.minX, maxX: crown.maxX, minY: y, maxY: y + 3.2, minZ: crown.minZ, maxZ: crown.maxZ });
    rooftop = {
      place: lobby,
      floor: { minX: tier.minX, maxX: tier.maxX, minZ: tier.minZ, maxZ: tier.maxZ, y },
      solids,
      exit: { x: exitPoint.x, z: exitPoint.z, yaw: lobby.yaw },
      door: { x: doorCenter.x, z: doorCenter.z },
      lights,
    };
  }

  const pick = (key: string): Material => materials[key] ?? materials.stone ?? signMaterial;
  const group = kit.build(owned, pick);
  for (const roofKit of roofKits) group.add(...roofKit.build(owned, pick).children);
  for (const child of group.children) {
    const mesh = child as Mesh;
    mesh.castShadow = mesh.name === 'frame' || mesh.name === 'stone' || mesh.name === 'wood';
    mesh.receiveShadow = mesh.name !== 'lamp' && mesh.name !== 'glow';
  }

  const leafGeometry = new BoxGeometry(1, 1, 0.05);
  owned.geometries.push(leafGeometry);
  const glassLeafMaterial = new MeshStandardMaterial({
    map: glassLeaf,
    transparent: true,
    roughness: 0.08,
    metalness: 0.2,
    depthWrite: false,
  });
  const woodLeafMaterial = new MeshStandardMaterial({ map: woodLeaf, roughness: 0.55 });
  owned.materials.push(glassLeafMaterial, woodLeafMaterial);
  const glassLeaves = leaves.filter((leaf) => !leaf.wood);
  const woodLeaves = leaves.filter((leaf) => leaf.wood);
  const glassMesh = new InstancedMesh(leafGeometry, glassLeafMaterial, Math.max(1, glassLeaves.length));
  const woodMesh = new InstancedMesh(leafGeometry, woodLeafMaterial, Math.max(1, woodLeaves.length));
  glassMesh.count = glassLeaves.length;
  woodMesh.count = woodLeaves.length;
  for (const mesh of [glassMesh, woodMesh]) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  woodMesh.castShadow = true;
  const shutterGeometry = new PlaneGeometry(1, 1);
  owned.geometries.push(shutterGeometry);
  const shutterMeshes = shutters.map((item) => {
    const mesh = new Mesh(shutterGeometry, shutterMaterial);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return { ...item, mesh };
  });
  const frontMaterials = new Map<Texture, MeshStandardMaterial>();
  for (const front of storefronts(places, textures.fronts)) {
    let material = frontMaterials.get(front.texture);
    if (!material) {
      material = new MeshStandardMaterial({
        map: front.texture,
        emissive: '#ffffff',
        emissiveMap: front.texture,
        emissiveIntensity: 0.1,
        roughness: 0.18,
        metalness: 0.05,
      });
      owned.materials.push(material);
      frontMaterials.set(front.texture, material);
    }
    owned.geometries.push(front.geometry);
    const mesh = new Mesh(front.geometry, material);
    mesh.name = `front-${front.kind}`;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  ctx.three.scene.add(group);

  const openness = new Map<string, { value: number; until: number }>();
  const local = new Matrix4();
  const hingeQuaternion = new Quaternion();
  const scale = new Vector3();
  const position = new Vector3();
  const placeLeaves = (): void => {
    for (const [list, mesh] of [
      [glassLeaves, glassMesh],
      [woodLeaves, woodMesh],
    ] as const) {
      for (const [index, leaf] of list.entries()) {
        const open = openness.get(leaf.place.id)?.value ?? 0;
        hingeQuaternion.setFromAxisAngle(UP, -leaf.side * open * 1.45);
        local.compose(position.set(leaf.hinge, 0, 0.13), hingeQuaternion, scale.set(1, 1, 1));
        matrix.makeTranslation((-leaf.side * leaf.width) / 2, leaf.height / 2 + 0.01, 0);
        matrix.scale(scale.set(leaf.width, leaf.height, 1));
        local.multiply(matrix);
        mesh.setMatrixAt(index, matrix.multiplyMatrices(leaf.frame, local));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const item of shutterMeshes) {
      const open = openness.get(item.place.id)?.value ?? 0;
      const height = item.height * (1 - open * 0.85);
      local.makeTranslation(0, item.height - height / 2, 0.06);
      local.scale(scale.set(item.width, height, 1));
      item.mesh.matrix.multiplyMatrices(item.frame, local);
      item.mesh.matrixWorldNeedsUpdate = true;
    }
  };
  placeLeaves();
  let lastNight = -1;
  const glowColor = new Color();
  return {
    rooftop,
    open: (id) => {
      const state = openness.get(id) ?? { value: 0, until: 0 };
      state.until = performance.now() + 1400;
      openness.set(id, state);
    },
    update: (dt) => {
      const night = ctx.env.night;
      if (Math.abs(night - lastNight) > 0.01) {
        lastNight = night;
        signMaterial.emissiveIntensity = 0.22 + night * 1.25;
        for (const material of frontMaterials.values()) material.emissiveIntensity = 0.06 + night * 0.75;
        glowMaterial.color.copy(glowColor.setScalar(0.55 + night * 1.1));
        lampMaterial.color.setScalar(0.75 + night * 1.9);
      }
      if (openness.size === 0) return;
      const now = performance.now();
      for (const [id, state] of openness) {
        const target = now < state.until ? 1 : 0;
        state.value += (target - state.value) * Math.min(1, dt * 6);
        if (target === 0 && state.value < 0.01) openness.delete(id);
      }
      placeLeaves();
    },
  };
}
