import { BEACH_FROM, BLOCK, BOUNDS, GRID, HALF, ROAD, SEA_FROM, type World } from './world';

const PIXELS_PER_METER = 2;
const VIEW_RADIUS = 80;
const ORIGIN_X = BOUNDS.minX - 40;
const ORIGIN_Z = BOUNDS.minZ - 40;
const LAND = '#e7b9a5';

export interface MapDot {
  x: number;
  z: number;
  color: string;
  kind: 'player' | 'car' | 'pickup';
}

export function drawCityMap(world: World): HTMLCanvasElement {
  const width = (BOUNDS.maxX + 120 - ORIGIN_X) * PIXELS_PER_METER;
  const height = (BOUNDS.maxZ + 40 - ORIGIN_Z) * PIXELS_PER_METER;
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
  context.fillStyle = LAND;
  context.fillRect(0, 0, width, height);
  rect(BEACH_FROM, ORIGIN_Z, SEA_FROM, BOUNDS.maxZ + 40, '#f6d9a8');
  rect(SEA_FROM, ORIGIN_Z, BOUNDS.maxX + 120, BOUNDS.maxZ + 40, '#6f8ee6');
  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) {
      const minX = -HALF + column * BLOCK + ROAD / 2;
      const minZ = -HALF + row * BLOCK + ROAD / 2;
      rect(minX, minZ, minX + BLOCK - ROAD, minZ + BLOCK - ROAD, '#f3dcd4');
    }
  }
  for (const line of world.roads) {
    rect(line - ROAD / 2, -HALF - ROAD / 2, line + ROAD / 2, HALF + ROAD / 2, '#5a5068');
    rect(-HALF - ROAD / 2, line - ROAD / 2, HALF + ROAD / 2, line + ROAD / 2, '#5a5068');
  }
  for (const park of world.parks) rect(park.minX, park.minZ, park.maxX, park.maxZ, '#63c06f');
  for (const building of world.buildings) rect(building.minX, building.minZ, building.maxX, building.maxZ, building.color);
  return canvas;
}

export function drawMinimap(
  context: CanvasRenderingContext2D,
  map: HTMLCanvasElement,
  me: { x: number; z: number; yaw: number; color: string },
  dots: MapDot[],
): void {
  const size = context.canvas.width;
  const half = size / 2;
  const scale = size / (VIEW_RADIUS * 2);
  context.save();
  context.clearRect(0, 0, size, size);
  context.beginPath();
  context.arc(half, half, half, 0, Math.PI * 2);
  context.clip();
  context.fillStyle = LAND;
  context.fillRect(0, 0, size, size);
  context.translate(half, half);
  context.rotate(me.yaw);
  context.scale(scale / PIXELS_PER_METER, scale / PIXELS_PER_METER);
  context.drawImage(map, -(me.x - ORIGIN_X) * PIXELS_PER_METER, -(me.z - ORIGIN_Z) * PIXELS_PER_METER);
  context.restore();

  const cos = Math.cos(me.yaw);
  const sin = Math.sin(me.yaw);
  for (const dot of dots) {
    const dx = dot.x - me.x;
    const dz = dot.z - me.z;
    let px = (dx * cos - dz * sin) * scale;
    let py = (dx * sin + dz * cos) * scale;
    const distance = Math.hypot(px, py);
    const edge = half - 7;
    if (distance > edge) {
      if (dot.kind !== 'player') continue;
      px = (px / distance) * edge;
      py = (py / distance) * edge;
    }
    context.beginPath();
    if (dot.kind === 'car') {
      context.fillStyle = dot.color;
      context.fillRect(half + px - 3, half + py - 3, 6, 6);
      continue;
    }
    context.arc(half + px, half + py, dot.kind === 'player' ? 6 : 4, 0, Math.PI * 2);
    context.fillStyle = dot.color;
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = '#ffffff';
    context.stroke();
  }

  context.beginPath();
  context.moveTo(half, half - 10);
  context.lineTo(half + 7, half + 7);
  context.lineTo(half, half + 3);
  context.lineTo(half - 7, half + 7);
  context.closePath();
  context.fillStyle = me.color;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = '#ffffff';
  context.stroke();
}
