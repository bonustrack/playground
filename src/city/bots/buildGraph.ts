import { hullBlocked, type CollisionWorld } from '../sim/collision';
import { CROUCH_HEIGHT, HULL_HALF, STAND_HEIGHT } from '../sim/movement';
import { DIRECTIONS, GRID, type Graph } from './navigation';

export function buildGraph(world: CollisionWorld): Graph {
  const x0 = Math.floor(world.minX);
  const z0 = Math.floor(world.minZ);
  const width = Math.ceil((world.maxX - x0) / GRID) + 1;
  const height = Math.ceil((world.maxZ - z0) / GRID) + 1;
  const offsets = new Uint32Array(width * height + 1);
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const duck: number[] = [];
  const half = HULL_HALF + 0.01;
  const tops = new Set<number>();
  for (let i = 0; i < width * height; i++) {
    offsets[i] = xs.length;
    const x = x0 + (i % width) * GRID;
    const z = z0 + Math.floor(i / width) * GRID;
    tops.clear();
    for (const box of world.boxes) {
      if (x - half < box.maxX && x + half > box.minX && z - half < box.maxZ && z + half > box.minZ) tops.add(box.maxY);
    }
    for (const y of tops) {
      const hull = { x, y: y + 0.003, z, half, height: CROUCH_HEIGHT };
      if (hullBlocked(world, hull)) continue;
      xs.push(x);
      ys.push(y);
      zs.push(z);
      hull.height = STAND_HEIGHT;
      duck.push(Number(hullBlocked(world, hull)));
    }
  }
  offsets[width * height] = xs.length;
  const edges = new Int32Array(xs.length * 8).fill(-1);
  for (let c = 0; c < width * height; c++) {
    for (let i = offsets[c]!; i < offsets[c + 1]!; i++) {
      for (const [d, [dx, dz]] of DIRECTIONS.entries()) {
        const n = c + dz * width + dx;
        if (n < 0 || n >= width * height || (c % width) + dx < 0 || (c % width) + dx >= width) continue;
        let best = Infinity;
        for (let j = offsets[n]!; j < offsets[n + 1]!; j++) {
          const rise = ys[j]! - ys[i]!;
          if (rise > 1.34 || rise < -1.35 || Math.abs(rise) >= best) continue;
          if (d >= 4) {
            const a = edges[i * 8 + (dx === 1 ? 0 : 2)]!;
            const b = edges[i * 8 + (dz === 1 ? 1 : 3)]!;
            if (a < 0 || b < 0 || Math.abs(rise) > 0.32 || Math.abs(ys[a]! - ys[j]!) > 0.32 || Math.abs(ys[b]! - ys[j]!) > 0.32) continue;
          }
          if (Math.abs(rise) > 0.32) {
            const lower = rise > 0 ? i : j;
            const top = Math.max(ys[i]!, ys[j]!);
            if (hullBlocked(world, { x: xs[lower]!, z: zs[lower]!, y: ys[lower]! + 0.003, half, height: top - ys[lower]! + CROUCH_HEIGHT })) continue;
          }
          edges[i * 8 + d] = j;
          best = Math.abs(rise);
        }
      }
    }
  }
  return { x0, z0, width, offsets, edges, x: new Float32Array(xs), y: new Float32Array(ys), z: new Float32Array(zs), crouch: new Uint8Array(duck) };
}
