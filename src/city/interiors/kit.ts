import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Owned } from '../../race/visuals';

export type Facing = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export type Shade = (x: number, y: number, z: number) => number;

export interface PartOptions {
  color?: string;
  uv?: number;
  ao?: boolean;
  shade?: Shade;
}

export interface Kit {
  box: (material: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, options?: PartOptions) => void;
  plane: (
    material: string,
    cx: number,
    cy: number,
    cz: number,
    width: number,
    height: number,
    facing: Facing,
    options?: PartOptions & { segments?: [number, number]; flipU?: boolean },
  ) => void;
  cylinder: (
    material: string,
    x: number,
    z: number,
    y0: number,
    y1: number,
    radius: number,
    options?: PartOptions & { top?: number; segments?: number; open?: boolean },
  ) => void;
  sphere: (
    material: string,
    x: number,
    y: number,
    z: number,
    radius: number,
    options?: PartOptions & { segments?: number; squash?: number; detail?: 'faceted' },
  ) => void;
  geometry: (material: string, geometry: BufferGeometry, options?: PartOptions) => void;
  build: (owned: Owned, material: (key: string) => Material) => Group;
  keys: () => string[];
  count: () => number;
}

const scratch = new Color();

function paint(geometry: BufferGeometry, options: PartOptions | undefined, floorY: number): void {
  const position = geometry.getAttribute('position');
  const count = position.count;
  const colors = new Float32Array(count * 3);
  scratch.set(options?.color ?? '#ffffff');
  for (let index = 0; index < count; index++) {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    let factor = 1;
    if (options?.ao) factor *= 0.62 + 0.38 * Math.min(1, Math.max(0, (y - floorY) / 0.9));
    if (options?.shade) factor *= options.shade(x, y, z);
    colors[index * 3] = scratch.r * factor;
    colors[index * 3 + 1] = scratch.g * factor;
    colors[index * 3 + 2] = scratch.b * factor;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
}

function worldUv(geometry: BufferGeometry, metersPerRepeat: number, flipU = false): void {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const scale = 1 / metersPerRepeat;
  for (let index = 0; index < position.count; index++) {
    const nx = normal.getX(index);
    const ny = normal.getY(index);
    const nz = normal.getZ(index);
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    let u: number;
    let v: number;
    if (Math.abs(ny) > 0.5) {
      u = x;
      v = -z * Math.sign(ny);
    } else if (Math.abs(nx) > 0.5) {
      u = -z * Math.sign(nx);
      v = y;
    } else {
      u = x * Math.sign(nz);
      v = y;
    }
    uv.setXY(index, (flipU ? -u : u) * scale, v * scale);
  }
}

function orient(geometry: BufferGeometry, facing: Facing): void {
  if (facing === '-z') geometry.rotateY(Math.PI);
  else if (facing === '+x') geometry.rotateY(Math.PI / 2);
  else if (facing === '-x') geometry.rotateY(-Math.PI / 2);
  else if (facing === '+y') geometry.rotateX(-Math.PI / 2);
  else if (facing === '-y') geometry.rotateX(Math.PI / 2);
}

export function createKit(floorY = 0): Kit {
  const parts = new Map<string, BufferGeometry[]>();
  let total = 0;
  const push = (material: string, geometry: BufferGeometry): void => {
    const list = parts.get(material);
    if (list) list.push(geometry);
    else parts.set(material, [geometry]);
    total += geometry.getAttribute('position').count;
  };
  return {
    box: (material, x0, x1, y0, y1, z0, z1, options) => {
      const geometry = new BoxGeometry(Math.max(0.001, x1 - x0), Math.max(0.001, y1 - y0), Math.max(0.001, z1 - z0));
      geometry.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      if (options?.uv) worldUv(geometry, options.uv);
      paint(geometry, options, floorY);
      push(material, geometry);
    },
    plane: (material, cx, cy, cz, width, height, facing, options) => {
      const [sx, sy] = options?.segments ?? [1, 1];
      const geometry = new PlaneGeometry(width, height, sx, sy);
      orient(geometry, facing);
      geometry.translate(cx, cy, cz);
      if (options?.uv) worldUv(geometry, options.uv, options.flipU);
      paint(geometry, options, floorY);
      push(material, geometry);
    },
    cylinder: (material, x, z, y0, y1, radius, options) => {
      const geometry = new CylinderGeometry(
        options?.top ?? radius,
        radius,
        Math.max(0.001, y1 - y0),
        options?.segments ?? 16,
        1,
        options?.open,
      );
      geometry.translate(x, (y0 + y1) / 2, z);
      if (options?.uv) worldUv(geometry, options.uv);
      paint(geometry, options, floorY);
      push(material, geometry);
    },
    sphere: (material, x, y, z, radius, options) => {
      const segments = options?.segments ?? 16;
      const geometry = new SphereGeometry(radius, segments, Math.max(6, Math.round(segments * 0.66)));
      if (options?.squash) geometry.scale(1, options.squash, 1);
      geometry.translate(x, y, z);
      paint(geometry, options, floorY);
      push(material, geometry);
    },
    geometry: (material, geometry, options) => {
      if (!geometry.getAttribute('uv'))
        geometry.setAttribute('uv', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2));
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      if (options?.uv) worldUv(geometry, options.uv);
      paint(geometry, options, floorY);
      push(material, geometry);
    },
    build: (owned, material) => {
      const group = new Group();
      for (const [key, list] of parts) {
        const flat = list.map((geometry) => {
          if (geometry.index) return geometry;
          const indices = Array.from({ length: geometry.getAttribute('position').count }, (_, index) => index);
          geometry.setIndex(indices);
          return geometry;
        });
        for (const geometry of flat) {
          for (const name of Object.keys(geometry.attributes)) {
            if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') geometry.deleteAttribute(name);
          }
        }
        const merged = mergeGeometries(flat);
        for (const geometry of flat) geometry.dispose();
        if (!merged) continue;
        merged.computeBoundingSphere();
        owned.geometries.push(merged);
        const mesh = new Mesh(merged, material(key));
        mesh.name = key;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
      parts.clear();
      return group;
    },
    keys: () => [...parts.keys()],
    count: () => total,
  };
}
