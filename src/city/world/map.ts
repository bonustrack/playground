import { fontName } from '@stage-labs/kit/tokens';
import { createStore } from '../core/store';
import type { GameContext, MapMarker, MapService } from '../core/types';
import { BEACH_FROM, BLOCK, BOUNDS, GRID, HALF, ROAD, SEA_FROM, type CityLayout } from './layout';

const PIXELS_PER_METER = 2;
const MINI_RADIUS = 80;
const ORIGIN_X = BOUNDS.minX - 40;
const ORIGIN_Z = BOUNDS.minZ - 40;
const MAP_MAX_X = BOUNDS.maxX + 120;
const MAP_MAX_Z = BOUNDS.maxZ + 40;
const COLORS = {
  land: '#dcd6cb',
  block: '#ece8e1',
  building: '#cfc7bb',
  tall: '#bdb4a7',
  edge: '#b0a697',
  park: '#a8d39c',
  road: '#ffffff',
  roadEdge: '#c9c2b6',
  sand: '#f0e0b8',
  sea: '#8fc3e6',
  seaDeep: '#6fa9d6',
} as const;

function drawBase(layout: CityLayout): HTMLCanvasElement {
  const width = (MAP_MAX_X - ORIGIN_X) * PIXELS_PER_METER;
  const height = (MAP_MAX_Z - ORIGIN_Z) * PIXELS_PER_METER;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const rect = (minX: number, minZ: number, maxX: number, maxZ: number, color: string): void => {
    context.fillStyle = color;
    context.fillRect(
      (minX - ORIGIN_X) * PIXELS_PER_METER,
      (minZ - ORIGIN_Z) * PIXELS_PER_METER,
      (maxX - minX) * PIXELS_PER_METER,
      (maxZ - minZ) * PIXELS_PER_METER,
    );
  };
  context.fillStyle = COLORS.land;
  context.fillRect(0, 0, width, height);
  rect(BEACH_FROM, ORIGIN_Z, SEA_FROM, MAP_MAX_Z, COLORS.sand);
  const sea = context.createLinearGradient((SEA_FROM - ORIGIN_X) * PIXELS_PER_METER, 0, width, 0);
  sea.addColorStop(0, COLORS.sea);
  sea.addColorStop(1, COLORS.seaDeep);
  context.fillStyle = sea;
  context.fillRect((SEA_FROM - ORIGIN_X) * PIXELS_PER_METER, 0, width, height);
  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) {
      const minX = -HALF + column * BLOCK + ROAD / 2;
      const minZ = -HALF + row * BLOCK + ROAD / 2;
      rect(minX, minZ, minX + BLOCK - ROAD, minZ + BLOCK - ROAD, COLORS.block);
    }
  }
  for (const line of layout.roads) {
    rect(line - ROAD / 2 - 0.6, -HALF - ROAD / 2, line + ROAD / 2 + 0.6, HALF + ROAD / 2, COLORS.roadEdge);
    rect(-HALF - ROAD / 2, line - ROAD / 2 - 0.6, HALF + ROAD / 2, line + ROAD / 2 + 0.6, COLORS.roadEdge);
  }
  for (const line of layout.roads) {
    rect(line - ROAD / 2, -HALF - ROAD / 2, line + ROAD / 2, HALF + ROAD / 2, COLORS.road);
    rect(-HALF - ROAD / 2, line - ROAD / 2, HALF + ROAD / 2, line + ROAD / 2, COLORS.road);
  }
  for (const park of layout.parks) rect(park.minX, park.minZ, park.maxX, park.maxZ, COLORS.park);
  for (const building of layout.buildings) {
    rect(building.minX - 0.5, building.minZ - 0.5, building.maxX + 0.5, building.maxZ + 0.5, COLORS.edge);
    rect(building.minX, building.minZ, building.maxX, building.maxZ, building.height > 40 ? COLORS.tall : COLORS.building);
  }
  return canvas;
}

function drawMarker(context: CanvasRenderingContext2D, marker: MapMarker, px: number, py: number, scale: number): void {
  context.beginPath();
  if (marker.kind === 'car') {
    context.fillStyle = marker.color;
    context.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    context.lineWidth = 1.5 * scale;
    context.roundRect(px - 3.5 * scale, py - 3.5 * scale, 7 * scale, 7 * scale, 2 * scale);
    context.fill();
    context.stroke();
    return;
  }
  if (marker.kind === 'pickup') {
    context.arc(px, py, 4.5 * scale, 0, Math.PI * 2);
    context.strokeStyle = marker.color;
    context.lineWidth = 2.5 * scale;
    context.stroke();
    return;
  }
  if (marker.kind === 'door' || marker.kind === 'shop' || marker.kind === 'poi' || marker.kind === 'objective') {
    context.fillStyle = marker.color;
    context.roundRect(px - 5 * scale, py - 5 * scale, 10 * scale, 10 * scale, 3 * scale);
    context.fill();
    context.lineWidth = 2 * scale;
    context.strokeStyle = '#ffffff';
    context.stroke();
    return;
  }
  const radius = (marker.kind === 'player' ? 6 : marker.kind === 'police' ? 5 : 3.5) * scale;
  context.arc(px, py, radius, 0, Math.PI * 2);
  context.fillStyle = marker.color;
  context.fill();
  context.lineWidth = 2 * scale;
  context.strokeStyle = '#ffffff';
  context.stroke();
}

function drawArrow(context: CanvasRenderingContext2D, x: number, y: number, rotation: number, color: string, scale: number): void {
  context.save();
  context.translate(x, y);
  context.rotate(rotation);
  context.beginPath();
  context.moveTo(0, -11 * scale);
  context.lineTo(8 * scale, 8 * scale);
  context.lineTo(0, 3.5 * scale);
  context.lineTo(-8 * scale, 8 * scale);
  context.closePath();
  context.fillStyle = color;
  context.fill();
  context.lineWidth = 2.5 * scale;
  context.strokeStyle = '#ffffff';
  context.stroke();
  context.restore();
}

export function createMap(context: () => GameContext): MapService {
  const owners = new Map<string, readonly MapMarker[]>();
  let base: HTMLCanvasElement | null = null;
  const store = createStore({ open: false });
  const markers = (): MapMarker[] => [...owners.values()].flat();

  const drawMini = (target: CanvasRenderingContext2D): void => {
    const ctx = context();
    base ??= drawBase(ctx.world.layout);
    const me = ctx.player.state;
    const size = target.canvas.width;
    const half = size / 2;
    const scale = size / (MINI_RADIUS * 2);
    const yaw = me.car >= 0 ? (ctx.vehicles.mine()?.yaw ?? me.yaw) : me.yaw;
    target.save();
    target.clearRect(0, 0, size, size);
    target.beginPath();
    target.arc(half, half, half, 0, Math.PI * 2);
    target.clip();
    target.fillStyle = COLORS.land;
    target.fillRect(0, 0, size, size);
    target.translate(half, half);
    target.rotate(yaw);
    target.scale(scale / PIXELS_PER_METER, scale / PIXELS_PER_METER);
    target.drawImage(base, -(me.x - ORIGIN_X) * PIXELS_PER_METER, -(me.z - ORIGIN_Z) * PIXELS_PER_METER);
    target.restore();
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const dot = size / 176;
    for (const marker of markers()) {
      const dx = marker.x - me.x;
      const dz = marker.z - me.z;
      let px = (dx * cos - dz * sin) * scale;
      let py = (dx * sin + dz * cos) * scale;
      const distance = Math.hypot(px, py);
      const edge = half - 8 * dot;
      if (distance > edge) {
        if (marker.kind !== 'player' && marker.kind !== 'objective' && marker.kind !== 'police') continue;
        px = (px / distance) * edge;
        py = (py / distance) * edge;
      }
      drawMarker(target, marker, half + px, half + py, dot);
    }
    drawArrow(target, half, half, 0, me.color, dot);
  };

  const drawFull = (target: CanvasRenderingContext2D, view: { x: number; z: number; zoom: number; ratio?: number }): void => {
    const ctx = context();
    base ??= drawBase(ctx.world.layout);
    const me = ctx.player.state;
    const width = target.canvas.width;
    const height = target.canvas.height;
    const fit = Math.min(width / (BOUNDS.maxX + 60 - (BOUNDS.minX - 20)), height / (BOUNDS.maxZ - BOUNDS.minZ + 40));
    const scale = fit * view.zoom;
    const toX = (x: number): number => width / 2 + (x - view.x) * scale;
    const toY = (z: number): number => height / 2 + (z - view.z) * scale;
    target.save();
    target.fillStyle = COLORS.seaDeep;
    target.fillRect(0, 0, width, height);
    target.translate(toX(ORIGIN_X), toY(ORIGIN_Z));
    target.scale(scale / PIXELS_PER_METER, scale / PIXELS_PER_METER);
    target.drawImage(base, 0, 0);
    target.restore();
    const ratio = view.ratio ?? 1;
    const dot = ratio * Math.max(1, Math.min(1.6, width / ratio / 700));
    const list = markers();
    for (const marker of list) drawMarker(target, marker, toX(marker.x), toY(marker.z), dot);
    target.save();
    target.font = `${Math.round((width / ratio < 600 ? 13 : 12.5) * ratio)}px ${fontName.head}`;
    target.textBaseline = 'middle';
    target.lineJoin = 'round';
    target.lineWidth = 3.5 * ratio;
    target.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    target.fillStyle = '#1f2126';
    for (const marker of list) {
      if (!marker.label || (marker.kind !== 'shop' && marker.kind !== 'door' && marker.kind !== 'objective')) continue;
      const px = toX(marker.x) + 9 * dot;
      const py = toY(marker.z);
      target.strokeText(marker.label, px, py);
      target.fillText(marker.label, px, py);
    }
    target.restore();
    const yaw = me.car >= 0 ? (ctx.vehicles.mine()?.yaw ?? me.yaw) : me.yaw;
    drawArrow(target, toX(me.x), toY(me.z), -yaw, me.color, dot * 1.2);
  };

  return {
    set: (owner, list) => {
      if (list.length === 0) owners.delete(owner);
      else owners.set(owner, list);
    },
    markers,
    draw: (target, mode, view) => {
      if (mode === 'mini') drawMini(target);
      else drawFull(target, view ?? { x: (BOUNDS.minX + BOUNDS.maxX) / 2, z: 0, zoom: 1 });
    },
    store,
  };
}
