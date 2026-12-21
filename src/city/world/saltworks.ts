import { translate } from '../../language';
import type { Box, Surface } from '../sim/collision';

export type Kind =
  | 'ground'
  | 'trench'
  | 'limestone'
  | 'plaster'
  | 'copper'
  | 'turquoise'
  | 'metal'
  | 'rust'
  | 'steel'
  | 'crate'
  | 'salt'
  | 'clip';

export interface MapBox extends Box {
  kind: Kind;
}

export interface Spawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Marker {
  label: string;
  x: number;
  z: number;
  y: number;
}

export interface MapRegion {
  name: string;
  x: number;
  z: number;
}

export interface MapData {
  id: 'saltworks';
  name: string;
  boxes: readonly MapBox[];
  spawns: readonly Spawn[];
  markers: readonly Marker[];
  regions: readonly MapRegion[];
  floor: number;
  sea: number;
}

interface Hole {
  from: number;
  to: number;
  bottom: number;
  top: number;
}

const SURFACES: Record<Kind, Surface> = {
  ground: 'concrete',
  trench: 'concrete',
  limestone: 'concrete',
  plaster: 'concrete',
  copper: 'metal',
  turquoise: 'metal',
  metal: 'metal',
  rust: 'metal',
  steel: 'metal',
  crate: 'wood',
  salt: 'sand',
  clip: 'concrete',
};

export const DEPOT_LOADS = [
  ['lift', 23.7, -24.9, 2.52, 1.39, 1.14],
  ['cab', 24.05, -24.9, 1.53, 1.32, 2.38],
  ['mast', 25.11, -24.9, 0.3, 1.24, 2.72],
  ['sacks', 25.91, -24.9, 1.3, 1.22, 1.02],
  ['ibc', 43.1, -26.88, 1.2, 1.08, 1.28],
  ['drums', 32.86, -34.5, 1.4, 1.4, 1.1],
  ['ibc', -29.4, -34.8, 1.2, 1.08, 1.28],
  ['pallets', -30.8, -34.8, 1.4, 1.08, 0.8],
  ['net', 4.95, -44.6, 1.6, 1.18, 1.02],
  ['sacks', -40.18, -9.6, 1.36, 1.2, 1.02],
  ['cart', -28, 5.9, 1.65, 0.93, 1.06],
  ['ibc', -49.5, -37.8, 1.2, 1.08, 1.28],
  ['drums', -48.12, -37.8, 1.4, 1.4, 1.1],
  ['pallets', -24.95, 4.92, 1.4, 1.08, 0.96],
  ['drums', -21.7, 8.82, 1.4, 1.4, 1.1],
  ['cart', 9.65, -18.64, 1.65, 0.93, 1.06],
  ['ibc', 42.78, 2.98, 1.2, 1.08, 1.28],
  ['ibc', 42.78, 1.84, 1.2, 1.08, 1.28],
  ['pallets', 1.92, 24.77, 1.4, 1.08, 0.8],
  ['drums', 3.4, 24.77, 1.4, 1.4, 1.1],
  ['cart', 37.17, 21.37, 1.65, 0.93, 1.06],
  ['drums', 41.1, 17.85, 1.4, 1.4, 1.1],
  ['sacks', 27.14, 26.69, 1.36, 1.2, 1.02],
  ['pallets', -44.02, 26.62, 1.4, 1.08, 0.8],
  ['cart', -35.18, 29.33, 1.65, 0.93, 1.06],
  ['net', -47.12, 10.2, 1.6, 1.18, 1.02],
  ['ibc', 40.77, 41.5, 1.2, 1.08, 1.28],
] as const;

const RISE = 0.27;
const RUN = 0.5;
const UPPER = 12 * RISE;

function build(): MapData {
  const boxes: MapBox[] = [];
  const add = (kind: Kind, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): void => {
    boxes.push({
      kind,
      surface: SURFACES[kind],
      minX: Math.min(x0, x1),
      maxX: Math.max(x0, x1),
      minZ: Math.min(z0, z1),
      maxZ: Math.max(z0, z1),
      minY: Math.min(y0, y1),
      maxY: Math.max(y0, y1),
    });
  };
  const wall = (kind: Kind, along: 'x' | 'z', a0: number, a1: number, t0: number, t1: number, y0: number, y1: number, holes: Hole[] = []): void => {
    const piece = (from: number, to: number, bottom: number, top: number): void => {
      if (to - from < 1e-3 || top - bottom < 1e-3) return;
      if (along === 'x') add(kind, from, t0, to, t1, bottom, top);
      else add(kind, t0, from, t1, to, bottom, top);
    };
    let cursor = a0;
    for (const hole of [...holes].sort((a, b) => a.from - b.from)) {
      piece(cursor, hole.from, y0, y1);
      piece(hole.from, hole.to, y0, hole.bottom);
      piece(hole.from, hole.to, hole.top, y1);
      cursor = hole.to;
    }
    piece(cursor, a1, y0, y1);
  };
  const door = (from: number, to: number, top = 3.2): Hole => ({ from, to, bottom: 0, top });
  const stairs = (kind: Kind, along: 'x' | 'z', start: number, direction: 1 | -1, c0: number, c1: number, base: number, steps: number): void => {
    for (let step = 1; step <= steps; step++) {
      const near = start + direction * RUN * (step - 1);
      const far = start + direction * RUN * step;
      const top = base + RISE * step;
      if (along === 'x') add(kind, near, c0, far, c1, base - 0.3, top);
      else add(kind, c0, near, c1, far, base - 0.3, top);
    }
  };
  const rail = (along: 'x' | 'z', a0: number, a1: number, at: number, y: number): void => {
    if (along === 'x') add('turquoise', a0, at - 0.05, a1, at + 0.05, y, y + 1.05);
    else add('turquoise', at - 0.05, a0, at + 0.05, a1, y, y + 1.05);
  };

  const trenchTop = -6 * RISE;
  add('ground', -52.5, -40, 52.5, 15.5, -2, 0);
  add('ground', -20.6, 15.5, 52.5, 19.5, -2, 0);
  add('ground', -52.5, 19.5, 52.5, 42.5, -2, 0);
  add('ground', -52.5, 15.5, -50.6, 19.5, -2, 0);
  add('trench', -48.1, 15.5, -23.1, 19.5, -2, trenchTop);
  for (let step = 1; step <= 5; step++) {
    add('trench', -50.6 + RUN * (step - 1), 15.5, -50.6 + RUN * step, 19.5, -2, -RISE * step);
    add('trench', -20.6 - RUN * step, 15.5, -20.6 - RUN * (step - 1), 19.5, -2, -RISE * step);
  }
  add('limestone', -37, 15.5, -33, 19.5, -0.3, 0);
  rail('z', 15.5, 19.5, -37.05, 0);
  rail('z', 15.5, 19.5, -32.95, 0);
  add('ground', -6, -50, 6, -40, -2, 0);

  add('clip', -54.5, -52, -52.5, 44.5, -2, 14);
  add('clip', 52.5, -52, 54.5, 44.5, -2, 14);
  add('clip', -54.5, 42.5, 54.5, 44.5, -2, 14);
  add('clip', -52.5, -41, -6, -40.3, 0, 14);
  add('clip', 6, -41, 52.5, -40.3, 0, 14);
  add('clip', -6.3, -52, 6.3, -50.3, 0, 14);
  add('clip', -7, -50.3, -6.3, -40.3, 0, 14);
  add('clip', 6.3, -50.3, 7, -40.3, 0, 14);

  add('limestone', -53, -42.5, -52.5, 42.5, 0, 7);
  add('limestone', 52.5, -42.5, 53, 42.5, 0, 7);
  add('limestone', -53, 42.5, 53, 43, 0, 7);
  add('copper', -32, -40.3, -6, -40, 0, 1);
  add('copper', 6, -40.3, 52.5, -40, 0, 1);
  add('copper', -6.3, -50.3, -6, -40, 0, 1);
  add('copper', 6, -50.3, 6.3, -40, 0, 1);
  add('copper', -6.3, -50.3, 6.3, -50, 0, 1);
  add('steel', -4.6, -47.6, -4, -47, 0, 0.7);
  add('steel', 4, -47.6, 4.6, -47, 0, 0.7);
  add('steel', -4.6, -42.6, -4, -42, 0, 0.7);
  add('steel', 4, -42.6, 4.6, -42, 0, 0.7);
  add('plaster', -2.5, -49.5, 2.5, -46.5, 0, 2.6);
  add('copper', -2.8, -49.8, 2.8, -46.2, 2.6, 2.85);
  add('crate', 1.5, -44.5, 2.7, -43.3, 0, 1.2);
  add('crate', -3, -42.8, -1.8, -41.6, 0, 1.2);

  const hall = { x0: -52.5, x1: -26, z0: -18, z1: 8 };
  wall('limestone', 'z', -20, hall.z1, -26.5, -26, 0, 9, [door(-14, -10), { from: -8, to: -6, bottom: UPPER, top: UPPER + 2.4 }, door(0, 4)]);
  wall('limestone', 'x', hall.x0, -26, 7.5, 8, 0, 9, [door(-40, -36)]);
  wall('limestone', 'x', hall.x0, -26, -18, -17.5, 0, 9, [door(-44, -40)]);
  add('copper', hall.x0, hall.z0, -26, hall.z1, 9, 9.4);
  add('steel', -30, -17.5, -26.5, 7.5, UPPER - 0.3, UPPER);
  rail('z', -17.5, -4.2, -30.05, UPPER);
  rail('z', -1.8, 7.5, -30.05, UPPER);
  for (const z of [-15, -9, 3]) add('steel', -30, z, -29.6, z + 0.4, 0, UPPER - 0.3);
  stairs('steel', 'x', -36, 1, -4, -2, 0, 12);
  add('salt', -47, -14, -41, -8, 0, 1.4);
  add('salt', -46, -2, -42, 3, 0, 2.2);
  add('salt', -50, -16, -47.5, -11, 0, 2.8);
  add('metal', -40, -15, -37, -12, 0, 2.6);
  add('metal', -39.5, -14.5, -37.5, -12.5, 2.6, 4.4);
  add('crate', -36, 3, -34.8, 4.2, 0, 1.2);
  add('crate', -34.8, 3, -33.6, 4.2, 0, 1.2);
  add('crate', -36, 3, -34.8, 4.2, 1.2, 2.4);
  add('metal', -48, 4, -44, 6.5, 0, 1.1);

  add('steel', -26, -8, -12, -6, UPPER - 0.3, UPPER);
  rail('x', -26, -12, -8.05, UPPER);
  rail('x', -26, -14, -5.95, UPPER);
  rail('z', -8, -6, -11.95, UPPER);
  stairs('steel', 'z', 0, -1, -14, -12, 0, 12);
  for (const x of [-22, -17]) add('steel', x, -7.2, x + 0.4, -6.8, 0, UPPER - 0.3);

  const pump = { x0: -52.5, x1: -32, z0: -40, z1: -24 };
  wall('plaster', 'x', pump.x0, pump.x1, -24.5, -24, 0, 6.5, [door(-44, -40, 2.9)]);
  wall('plaster', 'z', pump.z0, pump.z1, -32.5, -32, 0, 6.5, [door(-34, -30), { from: -29, to: -26, bottom: 4.2, top: 5.6 }]);
  wall('plaster', 'x', pump.x0, pump.x1, -40, -39.5, 0, 6.5, [{ from: -46, to: -36, bottom: 4.4, top: 5.6 }]);
  add('copper', pump.x0, pump.z0, pump.x1, pump.z1, 6.5, 6.8);
  add('limestone', pump.x0, -39.5, -40, -24.5, UPPER - 0.3, UPPER);
  rail('z', -39.5, -27, -39.95, UPPER);
  stairs('limestone', 'x', -34, -1, -26.5, -24.5, 0, 12);
  add('metal', -38, -37, -35, -34, 0, 1.8);
  add('metal', -37.6, -36.6, -35.4, -34.4, 1.8, 3);
  add('metal', -47, -30, -44, -28, UPPER, UPPER + 1.1);
  add('crate', -38.5, -29, -37.3, -27.8, 0, 1.2);

  wall('limestone', 'x', -26, 18.6, -20, -19.4, 0, 3.5, [{ from: -6, to: 6, bottom: 0, top: 3.5 }]);
  wall('limestone', 'x', -26, 18.6, 10, 10.6, 0, 3.5, [{ from: -6, to: 6, bottom: 0, top: 3.5 }]);
  wall('limestone', 'z', -20, 10.6, 18, 18.6, 0, 4, [door(-14, -10, 4), door(0, 4, 4)]);
  add('limestone', -2.5, -6.5, 2.5, -1.5, 0, 0.9);
  add('copper', -0.8, -4.8, 0.8, -3.2, 0.9, 3.2);
  add('limestone', -12, -12, -8, -11.4, 0, 1.1);
  add('limestone', 8, 2, 12, 2.6, 0, 1.1);
  add('limestone', 6, -14, 6.6, -10, 0, 1.1);
  add('limestone', -7, 2, -6.4, 6, 0, 1.1);
  add('crate', 12, -16, 13.2, -14.8, 0, 1.2);
  add('crate', 13.2, -16, 14.4, -14.8, 0, 1.2);
  add('crate', -20, 5, -18.8, 6.2, 0, 1.2);

  add('plaster', -14, -30, -10, -26, 0, 2.8);
  add('copper', -14.3, -30.3, -9.7, -25.7, 2.8, 3);
  add('crate', -24, -36, -22.8, -34.8, 0, 1.2);
  add('crate', -22.8, -36, -21.6, -34.8, 0, 1.2);
  add('limestone', 10, -33, 16, -32.4, 0, 1.1);
  add('steel', -30, -26, -26, -25, 0, 0.9);
  add('crate', 14, -27, 15.2, -25.8, 0, 1.2);

  add('rust', 26, -36, 32, -33.6, 0, 2.6);
  add('steel', 26, -36, 32, -33.6, 2.6, 5.2);
  add('steel', 36, -38, 38.4, -32, 0, 2.6);
  add('rust', 42, -30, 48, -27.6, 0, 2.6);
  add('steel', 30, -26, 36, -23.6, 0, 2.6);
  add('rust', 44, -38, 46.4, -32, 0, 2.6);
  add('crate', 38, -26, 39.2, -24.8, 0, 1.2);
  add('crate', 39.2, -26, 40.4, -24.8, 0, 1.2);
  add('crate', 38, -26, 39.2, -24.8, 1.2, 2.4);
  add('crate', 24, -30, 25.2, -28.8, 0, 1.2);

  for (const [x, z] of [
    [27, -13],
    [37, -13],
    [27, -1],
    [37, -1],
  ] as const) {
    add('metal', x, z, x + 5, z + 5, 0, 7);
    add('copper', x + 0.5, z + 0.5, x + 4.5, z + 4.5, 7, 7.6);
  }
  add('steel', 32, -10.8, 37, -10.2, 0, 0.6);
  add('steel', 32, 1.2, 37, 1.8, 0, 0.6);
  add('steel', 29.2, -8, 29.8, -1, 0, 0.6);
  add('metal', 46, -14, 49, -10, 0, 2.2);
  add('crate', 47, 3, 48.2, 4.2, 0, 1.2);

  wall('limestone', 'x', 18, 52.5, 10, 10.6, 0, 3.5, [{ from: 30, to: 34, bottom: 0, top: 3.5 }, { from: 44, to: 48, bottom: 0, top: 3.5 }]);

  wall('plaster', 'x', -12, 12, 14, 14.4, 0, 5, [door(-2, 2, 3)]);
  wall('plaster', 'x', -12, 12, 25.6, 26, 0, 5, [door(-8, -5, 3)]);
  wall('plaster', 'z', 14.4, 25.6, -12, -11.6, 0, 5, [door(18, 22, 3)]);
  wall('plaster', 'z', 14.4, 25.6, 11.6, 12, 0, 5, [door(18, 22, 3)]);
  add('copper', -12.2, 13.8, 12.2, 26.2, 5, 5.3);
  add('crate', -8, 16, -3, 17.5, 0, 1);
  add('metal', 4, 21, 8, 24, 0, 2.2);
  add('crate', -11.6, 15, -10.8, 17, 0, 2.4);
  add('metal', 6, 15.4, 9, 16.6, 0, 1);

  add('limestone', 28, 16, 31, 19, 0, 1.4);
  add('limestone', 36, 22, 40, 23, 0, 2.4);
  add('crate', 24, 26, 25.2, 27.2, 0, 1.2);
  add('crate', 25.2, 26, 26.4, 27.2, 0, 1.2);
  add('plaster', 40, 12, 46, 17, 0, 3);
  add('copper', 39.8, 11.8, 46.2, 17.2, 3, 3.2);
  add('steel', 48, 22, 49.2, 25, 0, 1.1);

  add('crate', -46, 26, -44.8, 27.2, 0, 1.2);
  add('limestone', -40, 30, -34, 30.6, 0, 1.1);
  add('crate', -26, 33, -24.8, 34.2, 0, 1.2);
  add('limestone', -16, 28, -15.4, 32, 0, 1.1);
  add('crate', -30, 22, -28.8, 23.2, 0, 1.2);
  add('steel', -44, 11, -40, 12.2, 0, 0.9);

  add('limestone', 30, 40, 31, 42.5, 0, 5);
  add('limestone', 39, 40, 40, 42.5, 0, 5);
  add('copper', 30, 40, 40, 42.5, 5, 5.4);
  add('crate', 44, 30, 45.2, 31.2, 0, 1.2);
  add('limestone', 22, 34, 22.6, 38, 0, 1.1);
  add('crate', 2, 30, 3.2, 31.2, 0, 1.2);
  add('limestone', 10, 32, 14, 32.6, 0, 1.1);

  for (const [load, x, z, width, depth, top] of DEPOT_LOADS) {
    const surface = load === 'pallets' || load === 'net' ? 'crate' : load === 'sacks' ? 'salt' : 'metal';
    add(surface, x - width / 2, z - depth / 2, x + width / 2, z + depth / 2, load === 'cab' ? 1.14 : 0, top);
  }

  return {
    id: 'saltworks',
    name: 'Saltworks',
    boxes,
    spawns: [
      { x: -44, y: 0, z: 36, yaw: 57344 },
      { x: -30, y: 0, z: 38, yaw: 60000 },
      { x: -6, y: 0, z: 36, yaw: 0 },
      { x: 8, y: 0, z: 38, yaw: 2000 },
      { x: 34, y: 0, z: 36, yaw: 8192 },
      { x: 47, y: 0, z: 34, yaw: 8192 },
      { x: 48, y: 0, z: -22, yaw: 20400 },
      { x: 34, y: 0, z: -30, yaw: 23100 },
      { x: -46, y: UPPER, z: -32, yaw: 43690 },
      { x: -36, y: 0, z: -7, yaw: 49152 },
      { x: 47, y: 0, z: -4, yaw: 16384 },
      { x: -20, y: 0, z: -34, yaw: 39200 },
    ],
    markers: [
      { label: 'A', x: -36.5, y: 0, z: -31 },
      { label: 'B', x: 33, y: 0, z: 22 },
    ],
    regions: [
      { name: translate('Pump House'), x: -40, z: -32 },
      { name: translate('Pier'), x: 0, z: -44 },
      { name: translate('Yard'), x: 40, z: -30 },
      { name: translate('Salt Hall'), x: -40, z: -5 },
      { name: translate('Courtyard'), x: -4, z: -9 },
      { name: translate('Tanks'), x: 34, z: -6 },
      { name: translate('Canal Walk'), x: -36, z: 12 },
      { name: translate('Workshop'), x: 0, z: 20 },
      { name: 'B', x: 33, z: 22 },
      { name: translate('West Entry'), x: -40, z: 36 },
      { name: translate('East Gate'), x: 40, z: 36 },
    ],
    floor: -8,
    sea: -1.2,
  };
}

export const SALTWORKS: MapData = build();
