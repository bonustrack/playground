import {
  BufferAttribute,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Owned } from '../../race/visuals';

const UP = new Vector3(0, 1, 0);

export function keep<T extends Material>(owned: Owned, material: T): T {
  owned.materials.push(material);
  return material;
}

export function keepGeometry<T extends BufferGeometry>(owned: Owned, geometry: T): T {
  owned.geometries.push(geometry);
  return geometry;
}

export function tinted(geometry: BufferGeometry, color: string): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const tint = new Color(color);
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) colors.set([tint.r, tint.g, tint.b], index * 3);
  flat.setAttribute('color', new BufferAttribute(colors, 3));
  return flat;
}

export function merged(owned: Owned, parts: BufferGeometry[]): BufferGeometry {
  const flat = parts.map((part) => {
    const next = part.index ? part.toNonIndexed() : part;
    if (next !== part) part.dispose();
    if (!next.getAttribute('uv'))
      next.setAttribute('uv', new BufferAttribute(new Float32Array(next.getAttribute('position').count * 2), 2));
    return next;
  });
  const keys = flat.map((part) => Object.keys(part.attributes).sort().join(','));
  const common = keys.every((key) => key === keys[0]);
  if (!common) {
    for (const part of flat) {
      for (const name of Object.keys(part.attributes)) {
        if (!flat.every((other) => other.getAttribute(name))) part.deleteAttribute(name);
      }
    }
  }
  const geometry = mergeGeometries(flat);
  for (const part of flat) part.dispose();
  return keepGeometry(owned, geometry);
}

export function placed(geometry: BufferGeometry, x: number, y: number, z: number, rotateX = 0, rotateY = 0, rotateZ = 0): BufferGeometry {
  if (rotateZ) geometry.rotateZ(rotateZ);
  if (rotateX) geometry.rotateX(rotateX);
  if (rotateY) geometry.rotateY(rotateY);
  geometry.translate(x, y, z);
  return geometry;
}

export function at(x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1): Matrix4 {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(sx, sy, sz));
}

export function instanced(
  geometry: BufferGeometry,
  material: Material | Material[],
  spots: readonly Matrix4[],
  shadow: { cast: boolean; receive: boolean },
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, spots.length));
  mesh.count = spots.length;
  for (const [index, matrix] of spots.entries()) mesh.setMatrixAt(index, matrix);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadow.cast;
  mesh.receiveShadow = shadow.receive;
  mesh.computeBoundingSphere();
  mesh.computeBoundingBox();
  return mesh;
}

export interface Chunked {
  group: Group;
  meshes: InstancedMesh[];
  slot: (index: number) => { mesh: InstancedMesh; index: number } | undefined;
  setColor: (index: number, color: Color) => void;
  commitColors: () => void;
}

export function chunked(
  owned: Owned,
  geometry: BufferGeometry,
  material: Material | Material[],
  matrices: readonly Matrix4[],
  shadow: { cast: boolean; receive: boolean },
  options: { size?: number; attribute?: { name: string; itemSize: number; data: Float32Array } } = {},
): Chunked {
  const size = options.size ?? Infinity;
  const buckets = new Map<string, number[]>();
  for (const [index, matrix] of matrices.entries()) {
    const key = Number.isFinite(size)
      ? `${Math.floor((matrix.elements[12] ?? 0) / size)}:${Math.floor((matrix.elements[14] ?? 0) / size)}`
      : 'all';
    const list = buckets.get(key);
    if (list) list.push(index);
    else buckets.set(key, [index]);
  }
  const group = new Group();
  const meshes: InstancedMesh[] = [];
  const lookup: ({ mesh: InstancedMesh; index: number } | undefined)[] = [];
  for (const indices of buckets.values()) {
    let shape = geometry;
    const attribute = options.attribute;
    if (attribute) {
      shape = geometry.clone();
      owned.geometries.push(shape);
      const data = new Float32Array(indices.length * attribute.itemSize);
      for (const [local, global] of indices.entries()) {
        for (let item = 0; item < attribute.itemSize; item++)
          data[local * attribute.itemSize + item] = attribute.data[global * attribute.itemSize + item] ?? 0;
      }
      shape.setAttribute(attribute.name, new InstancedBufferAttribute(data, attribute.itemSize));
    }
    const mesh = instanced(
      shape,
      material,
      indices.map((index) => matrices[index] ?? new Matrix4()),
      shadow,
    );
    for (const [local, global] of indices.entries()) lookup[global] = { mesh, index: local };
    meshes.push(mesh);
    group.add(mesh);
  }
  return {
    group,
    meshes,
    slot: (index) => lookup[index],
    setColor: (index, color) => {
      const found = lookup[index];
      if (found) found.mesh.setColorAt(found.index, color);
    },
    commitColors: () => {
      for (const mesh of meshes) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

export function chunkSize(quality: string): number {
  return quality === 'low' ? Infinity : 132;
}
