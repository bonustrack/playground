import { Color, type Object3D } from 'three';
import type { Owned } from '../../race/visuals';
import type { Surface } from '../core/types';
import { createKit, type Kit, type Shade } from './kit';
import type { InteriorMaterials } from './materials';

export interface Area {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface RoomBox extends Area {
  y0: number;
  y1: number;
  surface?: Surface;
}

export interface RoomFloor extends Area {
  y: number;
  surface: Surface;
}

export interface RoomLight {
  x: number;
  y: number;
  z: number;
  color: Color;
  intensity: number;
  distance: number;
}

export interface RoomSpot extends Area {
  id: string;
  action: string;
  label: string;
  touchLabel: string;
  priority?: number;
}

export interface Extra {
  object: Object3D;
  animate?: (time: number, dt: number) => void;
}

export interface RoomDraft {
  kit: Kit;
  W: number;
  D: number;
  H: number;
  solids: RoomBox[];
  floors: RoomFloor[];
  lights: RoomLight[];
  spots: RoomSpot[];
  shadows: (Area & { strength: number })[];
  extras: ((materials: InteriorMaterials, owned: Owned) => Extra)[];
  anchors: { id: string; x: number; z: number }[];
  spawn: { x: number; z: number };
  ambient: { sky: string; ground: string; intensity: number };
  exposure: number;
  door: { width: number; height: number };
}

export function createDraft(W: number, D: number, H: number): RoomDraft {
  return {
    kit: createKit(0),
    W,
    D,
    H,
    solids: [],
    floors: [],
    lights: [],
    spots: [],
    shadows: [],
    extras: [],
    anchors: [],
    spawn: { x: 0, z: 1.5 },
    ambient: { sky: '#fff4e6', ground: '#5c5048', intensity: 0.7 },
    exposure: 1,
    door: { width: 1.9, height: 2.5 },
  };
}

export function solid(draft: RoomDraft, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, surface?: Surface): void {
  draft.solids.push({
    x0: Math.min(x0, x1),
    x1: Math.max(x0, x1),
    y0,
    y1,
    z0: Math.min(z0, z1),
    z1: Math.max(z0, z1),
    ...(surface ? { surface } : {}),
  });
}

export function shadow(draft: RoomDraft, x0: number, x1: number, z0: number, z1: number, strength = 1, grow = 0.35): void {
  draft.shadows.push({ x0: x0 - grow, x1: x1 + grow, z0: z0 - grow, z1: z1 + grow, strength });
}

export function block(
  draft: RoomDraft,
  material: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  color: string,
  options: { collide?: boolean; shade?: boolean; uv?: number; surface?: Surface } = {},
): void {
  draft.kit.box(material, x0, x1, y0, y1, z0, z1, { color, ao: y0 < 0.05, ...(options.uv ? { uv: options.uv } : {}) });
  if (options.collide ?? true) solid(draft, x0, x1, y0, y1, z0, z1, options.surface);
  if ((options.shade ?? true) && y0 < 0.05) shadow(draft, x0, x1, z0, z1);
}

export function light(draft: RoomDraft, x: number, y: number, z: number, color: string, intensity: number, distance: number): void {
  draft.lights.push({ x, y, z, color: new Color(color), intensity, distance });
}

export function spot(draft: RoomDraft, spotSpec: RoomSpot): void {
  draft.spots.push(spotSpec);
}

function pools(draft: RoomDraft): Shade {
  return (x, _y, z) => {
    let sum = 0;
    for (const item of draft.lights) {
      const dx = x - item.x;
      const dz = z - item.z;
      sum += Math.min(1.2, item.intensity / 40) * Math.exp(-(dx * dx + dz * dz) / (2 * 2.2 * 2.2));
    }
    return 0.82 + Math.min(0.45, sum * 0.32);
  };
}

export interface ShellOptions {
  floor: string;
  floorUv: number;
  floorTint?: string;
  floorSurface: Surface;
  walls: string;
  wallsUv?: number;
  wallTint: string;
  ceiling?: string;
  ceilingTint: string;
  base?: string;
  door?: 'glass' | 'shutter' | 'wood';
}

export function shell(draft: RoomDraft, options: ShellOptions): void {
  const { kit, W, D, H } = draft;
  const half = W / 2;
  const doorWidth = draft.door.width;
  const doorHeight = draft.door.height;
  const lightShade = pools(draft);
  const floorShade: Shade = (x, y, z) => {
    const edge = Math.min(x + half, half - x, z, D - z);
    return (0.68 + 0.32 * Math.min(1, edge / 1.1)) * lightShade(x, y, z);
  };
  kit.plane(options.floor, 0, 0, D / 2, W, D, '+y', {
    uv: options.floorUv,
    color: options.floorTint ?? '#ffffff',
    shade: floorShade,
    segments: [Math.ceil(W / 0.6), Math.ceil(D / 0.6)],
  });
  draft.floors.push({ x0: -half, x1: half, z0: 0, z1: D, y: 0, surface: options.floorSurface });
  const ceilingShade: Shade = (x, _y, z) => {
    const edge = Math.min(x + half, half - x, z, D - z);
    return 0.72 + 0.28 * Math.min(1, edge / 1.4);
  };
  kit.plane(options.ceiling ?? 'paint', 0, H, D / 2, W, D, '-y', {
    color: options.ceilingTint,
    shade: ceilingShade,
    segments: [Math.ceil(W / 1.2), Math.ceil(D / 1.2)],
  });
  const vertical = (y: number): number => (0.66 + 0.34 * Math.min(1, y / 1.1)) * (0.86 + 0.14 * Math.min(1, (H - y) / 0.9));
  const alongX: Shade = (x, y) => vertical(y) * (0.78 + 0.22 * Math.min(1, Math.min(x + half, half - x) / 1.2));
  const alongZ: Shade = (_x, y, z) => vertical(y) * (0.78 + 0.22 * Math.min(1, Math.min(z, D - z) / 1.2));
  const wall = { uv: options.wallsUv ?? 2.4, color: options.wallTint };
  const rows = Math.ceil(H / 0.45);
  kit.plane(options.walls, 0, H / 2, D, W, H, '-z', { ...wall, shade: alongX, segments: [Math.ceil(W / 0.9), rows] });
  kit.plane(options.walls, -half, H / 2, D / 2, D, H, '+x', { ...wall, shade: alongZ, segments: [Math.ceil(D / 0.9), rows] });
  kit.plane(options.walls, half, H / 2, D / 2, D, H, '-x', { ...wall, shade: alongZ, segments: [Math.ceil(D / 0.9), rows] });
  const sideWidth = half - doorWidth / 2;
  for (const sign of [-1, 1]) {
    kit.plane(options.walls, sign * (doorWidth / 2 + sideWidth / 2), H / 2, 0, sideWidth, H, '+z', {
      ...wall,
      shade: alongX,
      segments: [Math.ceil(sideWidth / 0.9), rows],
    });
  }
  kit.plane(options.walls, 0, (doorHeight + H) / 2, 0, doorWidth, H - doorHeight, '+z', {
    ...wall,
    shade: alongX,
    segments: [2, Math.max(1, Math.ceil((H - doorHeight) / 0.45))],
  });
  const thick = 0.6;
  solid(draft, -half - thick, half + thick, 0, H + thick, D, D + thick);
  solid(draft, -half - thick, -half, 0, H + thick, -thick, D + thick);
  solid(draft, half, half + thick, 0, H + thick, -thick, D + thick);
  solid(draft, -half - thick, half + thick, 0, H + thick, -thick, 0);
  solid(draft, -half - thick, half + thick, H, H + thick, -thick, D + thick);
  const base = options.base ?? '#2b2725';
  const baseHeight = 0.12;
  kit.box('satin', -half, half, 0, baseHeight, D - 0.03, D, { color: base });
  kit.box('satin', -half, -half + 0.03, 0, baseHeight, 0, D, { color: base });
  kit.box('satin', half - 0.03, half, 0, baseHeight, 0, D, { color: base });
  for (const sign of [-1, 1]) {
    kit.box('satin', sign * (doorWidth / 2 + 0.1), sign * half, 0, baseHeight, 0, 0.03, { color: base });
  }
  const kind = options.door ?? 'glass';
  if (kind === 'shutter') {
    kit.plane('shutter', 0, doorHeight / 2, 0.02, doorWidth, doorHeight, '+z', { uv: 1.6, color: '#d9dde2' });
    kit.box('metal', -doorWidth / 2 - 0.18, -doorWidth / 2, 0, doorHeight + 0.2, 0, 0.18, { color: '#8a8f96' });
    kit.box('metal', doorWidth / 2, doorWidth / 2 + 0.18, 0, doorHeight + 0.2, 0, 0.18, { color: '#8a8f96' });
    kit.box('metal', -doorWidth / 2 - 0.18, doorWidth / 2 + 0.18, doorHeight, doorHeight + 0.45, 0, 0.3, { color: '#6d727a' });
  } else {
    const frame = kind === 'wood' ? '#3b2a20' : '#1d1f22';
    kit.plane('outside', 0, doorHeight / 2, -0.12, doorWidth, doorHeight, '+z', { color: '#ffffff' });
    kit.box(kind === 'wood' ? 'satin' : 'metal', -doorWidth / 2 - 0.12, -doorWidth / 2, 0, doorHeight + 0.12, -0.1, 0.06, { color: frame });
    kit.box(kind === 'wood' ? 'satin' : 'metal', doorWidth / 2, doorWidth / 2 + 0.12, 0, doorHeight + 0.12, -0.1, 0.06, { color: frame });
    kit.box(kind === 'wood' ? 'satin' : 'metal', -doorWidth / 2, doorWidth / 2, doorHeight, doorHeight + 0.12, -0.1, 0.06, {
      color: frame,
    });
    kit.box(kind === 'wood' ? 'satin' : 'metal', -0.03, 0.03, 0, doorHeight, -0.08, 0.02, { color: frame });
    for (const sign of [-1, 1]) {
      kit.box('chrome', sign * 0.12, sign * 0.15, 0.95, 1.35, 0.02, 0.08, { color: '#d8d8d8' });
      if (kind === 'wood') kit.box('satin', sign * 0.03, sign * (doorWidth / 2), 0, doorHeight, -0.06, -0.02, { color: '#5a3d2b' });
    }
    if (kind === 'glass') kit.box('glass', -doorWidth / 2, doorWidth / 2, 0, doorHeight, -0.05, -0.03, { color: '#cfe3ee' });
    kit.box('plastic', -0.32, 0.32, doorHeight + 0.22, doorHeight + 0.44, 0.02, 0.08, { color: '#0d3b1f' });
    kit.box('neon', -0.26, 0.26, doorHeight + 0.26, doorHeight + 0.4, 0.081, 0.09, { color: '#36ff7a' });
  }
  kit.box('rubber', -1.1, 1.1, 0, 0.012, 0.15, 1.45, { color: '#232323' });
}

export function exitSpot(draft: RoomDraft, label = 'Leave'): void {
  const halfDoor = draft.door.width / 2;
  spot(draft, {
    id: 'exit',
    action: 'exit',
    x0: -halfDoor - 0.2,
    x1: halfDoor + 0.2,
    z0: 0,
    z1: 1.3,
    label,
    touchLabel: 'Leave',
    priority: 0.5,
  });
}

export function plant(draft: RoomDraft, x: number, z: number, scale = 1): void {
  const { kit } = draft;
  const pot = 0.32 * scale;
  kit.cylinder('satin', x, z, 0, 0.55 * scale, pot, { top: pot * 1.15, color: '#2d2a28', segments: 14, ao: true });
  kit.cylinder('rubber', x, z, 0.5 * scale, 0.54 * scale, pot * 1.08, { color: '#3b2a1e', segments: 14 });
  const leaves: [number, number, number, number][] = [
    [0, 1.15, 0, 0.42],
    [0.25, 0.95, 0.12, 0.34],
    [-0.22, 1.0, -0.1, 0.36],
    [0.05, 1.45, -0.15, 0.3],
    [-0.12, 1.3, 0.2, 0.28],
  ];
  for (const [dx, y, dz, r] of leaves) {
    kit.sphere('leaf', x + dx * scale, y * scale, z + dz * scale, r * scale, { color: '#3f7d3a', segments: 10, squash: 1.25 });
  }
  solid(draft, x - pot, x + pot, 0, 1.5 * scale, z - pot, z + pot);
  shadow(draft, x - pot, x + pot, z - pot, z + pot, 1, 0.3);
}

export function sofa(
  draft: RoomDraft,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  back: '+x' | '-x' | '+z' | '-z',
  color: string,
): void {
  const { kit } = draft;
  const seat = 0.45;
  kit.box('fabric', x0, x1, 0.08, seat, z0, z1, { color, ao: true });
  kit.box('satin', x0 + 0.05, x1 - 0.05, 0, 0.08, z0 + 0.05, z1 - 0.05, { color: '#1b1714' });
  const depth = 0.22;
  if (back === '+x') kit.box('fabric', x1 - depth, x1, seat, 0.95, z0, z1, { color });
  if (back === '-x') kit.box('fabric', x0, x0 + depth, seat, 0.95, z0, z1, { color });
  if (back === '+z') kit.box('fabric', x0, x1, seat, 0.95, z1 - depth, z1, { color });
  if (back === '-z') kit.box('fabric', x0, x1, seat, 0.95, z0, z0 + depth, { color });
  const alongX = back === '+z' || back === '-z';
  if (alongX) {
    kit.box('fabric', x0, x0 + 0.18, seat, 0.68, z0, z1, { color });
    kit.box('fabric', x1 - 0.18, x1, seat, 0.68, z0, z1, { color });
  } else {
    kit.box('fabric', x0, x1, seat, 0.68, z0, z0 + 0.18, { color });
    kit.box('fabric', x0, x1, seat, 0.68, z1 - 0.18, z1, { color });
  }
  solid(draft, x0, x1, 0, 0.95, z0, z1);
  shadow(draft, x0, x1, z0, z1, 1, 0.25);
}

export function stool(draft: RoomDraft, x: number, z: number, color: string): void {
  const { kit } = draft;
  kit.cylinder('chrome', x, z, 0, 0.02, 0.22, { color: '#cfd3d6', segments: 14 });
  kit.cylinder('chrome', x, z, 0.02, 0.72, 0.035, { color: '#cfd3d6', segments: 8 });
  kit.cylinder('leather', x, z, 0.72, 0.8, 0.2, { color, segments: 16 });
  shadow(draft, x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0.8, 0.15);
}

export function pendant(draft: RoomDraft, x: number, z: number, y: number, color: string, radius = 0.16): void {
  const { kit, H } = draft;
  kit.cylinder('metal', x, z, y + radius, H, 0.008, { color: '#222222', segments: 4 });
  kit.sphere('light', x, y, z, radius, { color, segments: 14 });
}

export function panelLight(draft: RoomDraft, x: number, z: number, width: number, depth: number, color = '#fffaf0'): void {
  const { kit, H } = draft;
  kit.box('metal', x - width / 2 - 0.04, x + width / 2 + 0.04, H - 0.03, H, z - depth / 2 - 0.04, z + depth / 2 + 0.04, {
    color: '#c9cbce',
  });
  kit.box('light', x - width / 2, x + width / 2, H - 0.045, H - 0.03, z - depth / 2, z + depth / 2, { color });
}
