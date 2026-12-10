import type { FilterId, FilterSlot } from './settings';

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export type Surface =
  | { kind: 'shell'; center: Vec3; radius: Vec3 }
  | { kind: 'face'; lift: number }
  | { kind: 'plane'; lift: number; wrap: number }
  | { kind: 'stick'; lift: number; slope: number };

export interface AssetSpec {
  id: FilterId;
  size: Vec2;
  pins: readonly (readonly [Vec2, Vec2])[];
  rows?: readonly Vec2[];
  columns?: readonly Vec2[];
  bend?: number;
  surface: Surface;
  controls: readonly number[];
  reach: number;
  grid: Vec2;
  tint?: 'hair' | 'beard';
  shadow?: { offset: number; opacity: number; blur: number };
  fade?: { top?: number; bottom?: number; left?: number; right?: number };
  body?: { from: number; to: number; drape?: boolean; fit?: readonly Vec2[]; rise?: { from: number; to: number; at: readonly Vec2[] } };
  clip?: { from: number; to: number };
  lining?: { patch: readonly [number, number, number, number]; shade: number };
  ember?: Vec2;
}

export const LAYERS: Record<FilterSlot, number> = { hair: 0, headwear: 1, beard: 2, mustache: 3, face: 4, eyewear: 5, mouth: 6 };

export const BEHIND_FACE: readonly FilterSlot[] = ['hair', 'headwear'];

const HEAD = [10, 109, 338, 67, 297, 103, 332, 54, 284, 21, 251, 162, 389, 127, 356];
const JAW = [234, 454, 93, 323, 132, 361, 58, 288, 172, 397, 136, 365, 150, 379, 149, 378, 176, 400, 148, 377, 152];
const LIPS = [61, 291, 0, 37, 267, 40, 270, 13, 14, 17, 84, 314, 91, 321];
const NOSE = [2, 98, 327, 168, 6, 4];
const EYES = [33, 133, 362, 263, 168];

const SHELL: Surface = { kind: 'shell', center: [0, -0.3, 1.65], radius: [1.25, 1.8, 2] };

const lens = (left: Vec2, right: Vec2, size: Vec2, spread: number, drop: number): Pick<AssetSpec, 'size' | 'pins'> => ({
  size,
  pins: [
    [left, [-spread, drop]],
    [right, [spread, drop]],
  ],
});

const GLASSES: Omit<AssetSpec, 'id' | 'size' | 'pins'> = {
  surface: { kind: 'plane', lift: 0.32, wrap: 0.1 },
  controls: EYES,
  reach: 0.45,
  grid: [16, 6],
  shadow: { offset: 0.06, opacity: 0.22, blur: 3 },
};

const stick = (contact: Vec2, tip: Vec2, top: Vec2, length: number, angle: number, thickness: number): AssetSpec['pins'] => {
  const from: Vec2 = [0.22, 1.08];
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  return [
    [contact, from],
    [tip, [from[0] + dx * length, from[1] + dy * length]],
    [top, [from[0] + dy * thickness, from[1] - dx * thickness]],
  ];
};

const BEARD: Omit<AssetSpec, 'id' | 'size' | 'pins'> = {
  surface: { kind: 'face', lift: 0.08 },
  controls: [...JAW, ...LIPS, ...NOSE],
  reach: 0.3,
  grid: [18, 18],
  tint: 'beard',
  shadow: { offset: 0.05, opacity: 0.22, blur: 4 },
};

const MUSTACHE: Omit<AssetSpec, 'id' | 'size' | 'pins'> = {
  surface: { kind: 'face', lift: 0.06 },
  controls: [...LIPS, ...NOSE],
  reach: 0.22,
  grid: [16, 6],
  tint: 'beard',
  shadow: { offset: 0.025, opacity: 0.18, blur: 2 },
};

const pins = (...list: (readonly [number, number, number, number])[]): AssetSpec['pins'] => list.map(([x, y, u, v]) => [[x, y], [u, v]] as const);

export const ASSETS: Record<FilterId, AssetSpec> = {
  hood: {
    id: 'hood',
    size: [760, 1075],
    pins: pins([263, 256, -1.32, 0.49], [498, 256, 1.32, 0.49], [380, 113, 0, -1.12]),
    surface: { kind: 'shell', center: [0, -0.2, 0.95], radius: [1.7, 2.2, 1.5] },
    controls: [...HEAD, 234, 454, 152],
    reach: 0.6,
    grid: [18, 26],
    fade: { bottom: 0.04 },
    body: {
      from: 1.9,
      to: 3.2,
      fit: [
        [3.25, 3.13],
        [3.5, 3.5],
        [4, 3.87],
        [4.5, 4.04],
        [5, 4.15],
        [6, 4.21],
      ],
      rise: {
        from: 1.3,
        to: 3,
        at: [
          [2.15, 2.75],
          [2.65, 3],
        ],
      },
    },
    clip: { from: 6, to: 6.5 },
    lining: { patch: [430, 700, 130, 180], shade: 0.45 },
  },
  cap: {
    id: 'cap',
    size: [640, 433],
    pins: pins([2, 425, -1.26, -0.43], [637, 425, 1.26, -0.43], [320, 22, 0, -1.92]),
    surface: SHELL,
    controls: HEAD,
    reach: 0.6,
    grid: [16, 16],
    shadow: { offset: 0.05, opacity: 0.25, blur: 4 },
  },
  'cap-back': {
    id: 'cap-back',
    size: [640, 491],
    pins: pins([2, 430, -1.25, -0.84], [637, 430, 1.25, -0.84]),
    rows: [
      [22, -1.95],
      [265, -1.35],
      [483, -0.68],
    ],
    bend: 0.26,
    surface: SHELL,
    controls: HEAD,
    reach: 0.6,
    grid: [16, 16],
    shadow: { offset: 0.04, opacity: 0.2, blur: 3 },
  },
  bob: {
    id: 'bob',
    size: [640, 420],
    pins: pins([79, 255, -1.25, -1.06], [558, 255, 1.25, -1.06], [320, 3, 0, -2]),
    bend: 0.1,
    surface: SHELL,
    controls: HEAD,
    reach: 0.6,
    grid: [16, 16],
    shadow: { offset: 0.04, opacity: 0.25, blur: 4 },
  },
  'hair-long': {
    id: 'hair-long',
    size: [560, 972],
    pins: pins([280, 112, 0, -0.95], [183, 246, -1.05, 0.35], [373, 246, 1.05, 0.35]),
    surface: { kind: 'shell', center: [0, -0.2, 0.95], radius: [1.45, 2, 1.4] },
    controls: HEAD,
    reach: 0.6,
    grid: [14, 22],
    tint: 'hair',
    body: { from: 1.3, to: 3.2, drape: true },
  },
  'hair-short': {
    id: 'hair-short',
    size: [600, 520],
    pins: pins([300, 265, 0, -0.86], [62, 400, -1.07, -0.25], [537, 400, 1.07, -0.25]),
    surface: { kind: 'shell', center: [0, -0.3, 0.95], radius: [1.3, 1.8, 1.3] },
    controls: HEAD,
    reach: 0.6,
    grid: [16, 14],
    tint: 'hair',
  },
  'glasses-black': { id: 'glasses-black', ...lens([159, 102], [480, 102], [640, 200], 0.52, 0.02), ...GLASSES },
  'glasses-round': { id: 'glasses-round', ...lens([152, 120], [485, 120], [640, 243], 0.53, 0.02), ...GLASSES },
  aviators: { id: 'aviators', ...lens([152, 112], [488, 112], [640, 240], 0.55, 0.0), ...GLASSES },
  wayfarers: { id: 'wayfarers', ...lens([155, 112], [485, 112], [640, 222], 0.53, 0.02), ...GLASSES },
  mask: {
    id: 'mask',
    size: [600, 483],
    pins: pins([300, 2, 0, 0.18], [300, 480, 0, 1.9], [62, 150, -1.12, 0.55], [538, 150, 1.12, 0.55]),
    surface: { kind: 'face', lift: 0.12 },
    controls: [...JAW, ...NOSE, 50, 280, 205, 425],
    reach: 0.35,
    grid: [16, 14],
    shadow: { offset: 0.03, opacity: 0.2, blur: 3 },
  },
  cigarette: {
    id: 'cigarette',
    size: [560, 55],
    pins: stick([4, 28], [556, 28], [4, 2], 1.0, 0.5, 0.062),
    surface: { kind: 'stick', lift: 0.04, slope: 0.7 },
    controls: [291, 13, 14],
    reach: 0.15,
    grid: [12, 2],
    fade: { left: 0.035 },
    ember: [548, 28],
  },
  joint: {
    id: 'joint',
    size: [560, 74],
    pins: stick([4, 44], [554, 36], [4, 31], 1.15, 0.45, 0.055),
    surface: { kind: 'stick', lift: 0.04, slope: 0.7 },
    controls: [291, 13, 14],
    reach: 0.15,
    grid: [12, 2],
    fade: { left: 0.03 },
    ember: [546, 36],
  },
  'beard-full': { id: 'beard-full', size: [600, 597], pins: pins([72, 18, -1.1, -0.08], [528, 20, 1.1, -0.08], [299, 246, 0, 1.08]), ...BEARD },
  'beard-boxed': { id: 'beard-boxed', size: [560, 434], pins: pins([10, 8, -1.1, 0.14], [550, 8, 1.1, 0.14], [280, 239, 0, 1.08]), ...BEARD },
  'beard-circle': {
    id: 'beard-circle',
    size: [560, 555],
    pins: pins([280, 12, 0, 0.7], [280, 546, 0, 1.9], [57, 229, -0.5, 1.1], [501, 229, 0.5, 1.1]),
    ...BEARD,
  },
  'beard-goatee': {
    id: 'beard-goatee',
    size: [560, 368],
    pins: pins([20, 45, -0.47, 1.22], [540, 45, 0.47, 1.22], [280, 356, 0, 1.75]),
    ...BEARD,
    reach: 0.25,
  },
  'beard-balbo': {
    id: 'beard-balbo',
    size: [560, 516],
    pins: pins([4, 250, -0.74, 1.3], [553, 250, 0.74, 1.3]),
    rows: [
      [15, 0.77],
      [100, 1],
      [197, 1.24],
      [501, 1.84],
    ],
    ...BEARD,
  },
  'beard-muttonchops': {
    id: 'beard-muttonchops',
    size: [600, 433],
    pins: pins([14, 19, -1.03, 0], [585, 19, 1.03, 0]),
    columns: [
      [14, -1.03],
      [209, -0.54],
      [390, 0.54],
      [585, 1.03],
    ],
    rows: [
      [19, 0],
      [419, 1.24],
    ],
    ...BEARD,
  },
  'beard-soulpatch': {
    id: 'beard-soulpatch',
    size: [320, 321],
    pins: pins([30, 27, -0.2, 1.26], [285, 27, 0.2, 1.26]),
    rows: [
      [27, 1.26],
      [300, 1.6],
    ],
    ...BEARD,
    grid: [8, 8],
    reach: 0.2,
  },
  'beard-stubble': {
    id: 'beard-stubble',
    size: [560, 469],
    pins: pins([10, 28, -1.08, 0.16], [550, 28, 1.08, 0.16], [280, 258, 0, 1.08]),
    surface: { kind: 'face', lift: 0.02 },
    controls: BEARD.controls,
    reach: BEARD.reach,
    grid: BEARD.grid,
    tint: 'beard',
  },
  'beard-vandyke': { id: 'beard-vandyke', size: [560, 563], pins: pins([280, 30, 0, 0.72], [280, 195, 0, 1.08]), ...BEARD },
  'beard-chinstrap': {
    id: 'beard-chinstrap',
    size: [560, 382],
    pins: pins([14, 14, -1.1, 0.2], [546, 14, 1.1, 0.2], [280, 345, 0, 1.8]),
    ...BEARD,
    reach: 0.22,
  },
  'beard-viking': {
    id: 'beard-viking',
    size: [520, 914],
    pins: pins([40, 25, -1.08, 0.28], [472, 22, 1.08, 0.28], [260, 185, 0, 1.08]),
    ...BEARD,
    grid: [16, 26],
    body: { from: 1.9, to: 3.4, drape: true },
  },
  'beard-ducktail': {
    id: 'beard-ducktail',
    size: [560, 617],
    pins: pins([20, 12, -1.08, 0.05], [540, 12, 1.08, 0.05], [279, 261, 0, 1.08]),
    ...BEARD,
    body: { from: 1.9, to: 3.2, drape: true },
  },
  'mustache-handlebar': { id: 'mustache-handlebar', size: [520, 170], pins: pins([260, 29, 0, 0.68], [150, 158, -0.4, 1.12], [370, 158, 0.4, 1.12]), ...MUSTACHE },
  'mustache-chevron': { id: 'mustache-chevron', size: [520, 192], pins: pins([260, 12, 0, 0.7], [30, 182, -0.5, 1.1], [490, 182, 0.5, 1.1]), ...MUSTACHE },
  'mustache-pencil': {
    id: 'mustache-pencil',
    size: [520, 36],
    pins: pins([12, 30, -0.45, 0.97], [508, 30, 0.45, 0.97], [260, 6, 0, 0.9]),
    ...MUSTACHE,
    grid: [16, 2],
  },
  'mustache-walrus': { id: 'mustache-walrus', size: [520, 284], pins: pins([260, 20, 0, 0.68], [55, 262, -0.55, 1.32], [450, 257, 0.55, 1.32]), ...MUSTACHE },
  'mustache-dali': { id: 'mustache-dali', size: [520, 141], pins: pins([150, 136, -0.4, 1.02], [370, 136, 0.4, 1.02]), ...MUSTACHE },
  'mustache-imperial': {
    id: 'mustache-imperial',
    size: [560, 173],
    pins: pins([2, 60, -0.9, 0.9], [557, 60, 0.9, 0.9]),
    rows: [
      [25, 0.78],
      [140, 1.07],
    ],
    ...MUSTACHE,
    grid: [18, 6],
  },
  'mustache-fumanchu': {
    id: 'mustache-fumanchu',
    size: [480, 734],
    pins: pins([240, 8, 0, 0.76], [28, 700, -0.52, 2.46], [450, 700, 0.52, 2.46]),
    ...MUSTACHE,
    controls: [...LIPS, ...NOSE, ...JAW],
    grid: [12, 20],
    body: { from: 1.25, to: 2, drape: true },
  },
  'mustache-english': { id: 'mustache-english', size: [520, 77], pins: pins([12, 54, -0.82, 1.0], [508, 54, 0.82, 1.0]), ...MUSTACHE, grid: [16, 3] },
  'mustache-horseshoe': {
    id: 'mustache-horseshoe',
    size: [520, 461],
    pins: pins([260, 14, 0, 0.72], [51, 448, -0.62, 1.66], [469, 448, 0.62, 1.66]),
    ...MUSTACHE,
    controls: [...LIPS, ...NOSE, ...JAW],
    grid: [14, 14],
  },
};
