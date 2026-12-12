import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Object3D,
} from 'three';
import { fontName } from '@stage-labs/kit/tokens';
import type { Owned } from '../../race/visuals';
import type { Kind, MapData, MapBox } from './saltworks';

const COLORS: Record<Kind, string> = {
  ground: '#b7b1a6',
  trench: '#8e8a82',
  limestone: '#e2d4bb',
  plaster: '#e6c49c',
  copper: '#5f9e8c',
  turquoise: '#2aa1a6',
  metal: '#8f9aa3',
  rust: '#b45a40',
  steel: '#6f7f8c',
  crate: '#a8845a',
  salt: '#f3f1ec',
  clip: '#000000',
};

const METAL: ReadonlySet<Kind> = new Set(['copper', 'turquoise', 'metal', 'rust', 'steel']);

function gridTexture(owned: Owned, anisotropy: number): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    let seed = 7;
    for (let index = 0; index < 900; index++) {
      seed = (seed * 16807) % 2147483647;
      const x = seed % size;
      seed = (seed * 16807) % 2147483647;
      const y = seed % size;
      context.fillStyle = `rgba(0, 0, 0, ${0.018 + (index % 5) * 0.006})`;
      context.fillRect(x, y, 3, 3);
    }
    context.fillStyle = 'rgba(40, 40, 50, 0.16)';
    context.fillRect(0, size / 2 - 1, size, 2);
    context.fillRect(size / 2 - 1, 0, 2, size);
    context.fillStyle = 'rgba(40, 40, 50, 0.34)';
    context.fillRect(0, 0, size, 3);
    context.fillRect(0, 0, 3, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = anisotropy;
  owned.textures.push(texture);
  return texture;
}

function letterTexture(owned: Owned, label: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    context.strokeStyle = 'rgba(240, 138, 60, 0.9)';
    context.lineWidth = 8;
    context.beginPath();
    context.arc(64, 64, 56, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = 'rgba(240, 138, 60, 0.92)';
    context.font = `600 84px ${fontName.head}, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, 64, 68);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.textures.push(texture);
  return texture;
}

interface Buffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
}

function addFace(out: Buffers, corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number], color: Color): void {
  const axis = Math.abs(normal[0]) > 0.5 ? 0 : Math.abs(normal[1]) > 0.5 ? 1 : 2;
  const order = [0, 1, 2, 0, 2, 3];
  for (const index of order) {
    const corner = corners[index];
    if (!corner) continue;
    const [x, y, z] = corner;
    out.positions.push(x, y, z);
    out.normals.push(normal[0], normal[1], normal[2]);
    if (axis === 0) out.uvs.push(z * 0.5, y * 0.5);
    else if (axis === 1) out.uvs.push(x * 0.5, z * 0.5);
    else out.uvs.push(x * 0.5, y * 0.5);
    const shade = axis === 1 ? (normal[1] > 0 ? 1 : 0.7) : 0.78 + 0.22 * Math.min(1, Math.max(0, (y + 0.2) / 2.6));
    out.colors.push(color.r * shade, color.g * shade, color.b * shade);
  }
}

function addBox(out: Buffers, box: MapBox): void {
  const color = new Color(COLORS[box.kind]).convertSRGBToLinear();
  const { minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1 } = box;
  addFace(out, [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], color);
  if (y0 > -1.9) addFace(out, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], color);
  addFace(out, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], color);
  addFace(out, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], color);
  addFace(out, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], color);
  addFace(out, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], color);
}

function geometryOf(owned: Owned, boxes: readonly MapBox[]): BufferGeometry {
  const out: Buffers = { positions: [], normals: [], uvs: [], colors: [] };
  for (const box of boxes) addBox(out, box);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(out.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(out.normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(out.uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(out.colors, 3));
  geometry.computeBoundingSphere();
  owned.geometries.push(geometry);
  return geometry;
}

export function buildMap(owned: Owned, map: MapData, anisotropy: number): Object3D[] {
  const grid = gridTexture(owned, anisotropy);
  const visible = map.boxes.filter((box) => box.kind !== 'clip');
  const matte = new MeshStandardMaterial({ map: grid, vertexColors: true, roughness: 0.92, metalness: 0 });
  const metal = new MeshStandardMaterial({ map: grid, vertexColors: true, roughness: 0.6, metalness: 0.05 });
  owned.materials.push(matte, metal);
  const objects: Object3D[] = [];
  for (const [boxes, material] of [
    [visible.filter((box) => !METAL.has(box.kind)), matte],
    [visible.filter((box) => METAL.has(box.kind)), metal],
  ] as const) {
    const mesh = new Mesh(geometryOf(owned, boxes), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    objects.push(mesh);
  }
  const plane = new PlaneGeometry(4, 4);
  owned.geometries.push(plane);
  for (const marker of map.markers) {
    const material = new MeshStandardMaterial({ map: letterTexture(owned, marker.label), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
    owned.materials.push(material);
    const decal = new Mesh(plane, material);
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(marker.x, marker.y + 0.01, marker.z);
    decal.receiveShadow = true;
    decal.matrixAutoUpdate = false;
    decal.updateMatrix();
    objects.push(decal);
  }
  return objects;
}
