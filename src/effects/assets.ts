import { SKULL } from './face';
import type { FilterId, FilterSlot } from './settings';

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export type Surface =
  | { kind: 'shell'; center: Vec3; radius: Vec3; wrap?: number; hug?: number }
  | { kind: 'face'; lift: number }
  | { kind: 'plane'; lift: number; wrap: number }
  | { kind: 'stick'; lift: number; slope: number }
  | { kind: 'body' };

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
  skin?: true;
  detail?: 'hair-long-front' | 'hair-wavy-front' | 'knight-collar-inner' | 'cap-underside' | 'hood-inner' | 'lens-reflection';
  trim?: true;
  ears?: Vec2;
  strip?: 'all' | 'outside';
  under?: FilterId;
  shaved?: number;
  upperLip?: Vec2;
  behindHair?: true;
  shadow?: { offset: number; opacity: number; blur: number; receiver?: 'forehead' | 'face' | 'shoulders' };
  fade?: { top?: number; bottom?: number; left?: number; right?: number };
  body?: { from: number; to: number; drape?: boolean; fit?: readonly Vec2[]; rise?: { from: number; to: number; at: readonly Vec2[] } };
  clip?: { from: number; to: number };
  lining?: { patch: readonly [number, number, number, number]; shade: number };
  ember?: Vec2;
  fingerTone?: Vec3;
}

export const LAYERS: Record<FilterSlot, number> = { costume: 0, hair: 1, headwear: 2, beard: 3, mustache: 4, face: 5, eyewear: 6, mouth: 7 };

export const BEHIND_FACE: readonly FilterSlot[] = ['costume', 'hair', 'headwear'];

const HEAD = [10, 109, 338, 67, 297, 103, 332, 54, 284, 21, 251, 162, 389, 127, 356];
const JAW = [234, 454, 93, 323, 132, 361, 58, 288, 172, 397, 136, 365, 150, 379, 149, 378, 176, 400, 148, 377, 152];
const LIPS = [61, 291, 0, 37, 267, 40, 270, 13, 14, 17, 84, 314, 91, 321];
const NOSE = [2, 98, 327, 168, 6, 4];
const EYES = [168, 6, 33, 263];
const BROWS = [105, 66, 107, 9, 336, 296, 334];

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
  detail: 'lens-reflection',
  reach: 0.45,
  grid: [24, 8],
  shadow: { offset: 0.017, opacity: 0.14, blur: 1.8, receiver: 'face' },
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
  controls: [127, 356, ...JAW, ...LIPS, ...NOSE],
  reach: 0.3,
  grid: [24, 22],
  shadow: { offset: 0.013, opacity: 0.1, blur: 1.6 },
};

const MUSTACHE: Omit<AssetSpec, 'id' | 'size' | 'pins'> = {
  surface: { kind: 'face', lift: 0.06 },
  controls: [...LIPS, ...NOSE],
  reach: 0.22,
  grid: [24, 8],
  shadow: { offset: 0.018, opacity: 0.13, blur: 1.9 },
};

const pins = (...list: (readonly [number, number, number, number])[]): AssetSpec['pins'] => list.map(([x, y, u, v]) => [[x, y], [u, v]] as const);

type Preset = Omit<AssetSpec, 'id' | 'size' | 'pins'>;

const HAIRSTYLE: Pick<AssetSpec, 'controls' | 'reach' | 'strip' | 'under'> = { controls: HEAD, reach: 0.6, strip: 'all', under: 'bald' };

const HAT_SHADOW = { offset: 0.048, opacity: 0.21, blur: 4, receiver: 'forehead' } as const;

const HOODIE_SHELL: Surface = { kind: 'shell', center: [0, -0.2, 0.95], radius: [1.7, 2.2, 1.5] };

const HOOD_SHELL: Surface = { ...HOODIE_SHELL, hug: 0.12 };

const HELMET_SHELL: Surface = { kind: 'shell', center: [0, -0.2, 0.95], radius: [1.45, 2.2, 1.5], wrap: 0.6, hug: 0.08 };

export const KINDS = {
  'short-hair': { ...HAIRSTYLE, surface: { kind: 'shell', center: [0, -0.3, 0.95], radius: [1.15, 1.8, 1.3], wrap: 0.6 }, grid: [16, 14] },
  'long-hair': { ...HAIRSTYLE, surface: { kind: 'shell', center: [0, -0.2, 0.95], radius: [1.45, 2, 1.4] }, grid: [14, 22], shadow: { offset: 0.035, opacity: 0.12, blur: 3, receiver: 'shoulders' }, body: { from: 1.3, to: 3.2, drape: true } },
  hat: { surface: SHELL, controls: HEAD, reach: 0.6, grid: [16, 16] },
  hood: {
    surface: HOOD_SHELL,
    controls: [...HEAD, 234, 454, 152],
    reach: 0.6,
    grid: [18, 26],
    shadow: { ...HAT_SHADOW, opacity: 0.24 },
    fade: { bottom: 0.04, left: 0.03, right: 0.03 },
    body: { from: 1.9, to: 3.2 },
    clip: { from: 2.3, to: 3 },
  },
  helmet: {
    surface: HELMET_SHELL,
    controls: [...HEAD, 234, 454, 152],
    reach: 0.6,
    grid: [18, 26],
    shadow: { ...HAT_SHADOW, opacity: 0.24 },
    fade: { bottom: 0.04 },
    body: { from: 1.9, to: 3 },
    clip: { from: 2.3, to: 3 },
    strip: 'outside',
  },
  costume: { surface: { kind: 'body' }, controls: [], reach: 1, grid: [28, 18], fade: { bottom: 0.05 }, behindHair: true },
} satisfies Record<string, Preset>;

export type Kind = keyof typeof KINDS;

const item = (id: FilterId, kind: Kind, size: Vec2, at: AssetSpec['pins'], extra: Partial<Preset> = {}): AssetSpec => ({ id, size, pins: at, ...KINDS[kind], ...extra });

const OPENING_INSET = 0.1;
const HOOD_INSET = 0.17;

const inset = (spec: AssetSpec, amount = OPENING_INSET): AssetSpec => {
  const sides = [...spec.pins].sort((p, q) => p[0][0] - q[0][0]);
  const [[[left], [from]] = [[0, 0], [0, 0]]] = sides;
  const [[[right], [to]] = [[1, 0], [1, 0]]] = sides.slice(-1);
  const scale = (to - from) / (right - left || 1);
  const width = spec.size[0];
  return {
    ...spec,
    columns: [
      [0, from - left * scale],
      [left, from + amount],
      [right, to - amount],
      [width, to + (width - right) * scale],
    ],
  };
};

export const ASSETS: Record<FilterId, AssetSpec> = {
  hood: inset(item('hood', 'hood', [760, 1075], pins([263, 256, -1.32, 0.49], [498, 256, 1.32, 0.49], [380, 113, 0, -1.12]), {
    surface: HOODIE_SHELL,
    detail: 'hood-inner',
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
  }), HOOD_INSET),
  cap: {
    id: 'cap',
    detail: 'cap-underside',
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
  'hair-long': item('hair-long', 'long-hair', [560, 972], pins([280, 114, 0, -0.95], [183, 246, -1.05, 0.35], [373, 246, 1.05, 0.35]), { detail: 'hair-long-front' }),
  'hair-short': item('hair-short', 'short-hair', [600, 520], pins([300, 265, 0, -0.86], [62, 400, -1.07, -0.25], [537, 400, 1.07, -0.25])),
  bald: {
    id: 'bald',
    size: [600, 557],
    pins: pins([310.8, 201.9, 0, -0.79], [70.9, 437.3, -1.08, 0.34], [540, 432.1, 1.08, 0.34]),
    surface: { kind: 'shell', center: [0, SKULL.y, SKULL.depth], radius: [SKULL.wide, SKULL.tall, SKULL.radiusZ] },
    controls: [...HEAD, 234, 454, ...BROWS],
    reach: 0.6,
    grid: [28, 24],
    skin: true,
    strip: 'all',
    ears: [0.14, 0.55],
  },
  'hair-buzz': item('hair-buzz', 'short-hair', [600, 465], pins([301, 153, 0, -0.82], [37, 437, -1.1, 0.3], [558, 439, 1.1, 0.3]), {
    rows: [
      [10, -1.85],
      [153, -0.82],
      [438, 0.3],
    ],
    columns: [
      [0, -1.42],
      [37, -1.24],
      [558, 1.24],
      [600, 1.42],
    ],
    fade: { bottom: 0.18 },
    trim: true,
  }),
  'hair-afro': item('hair-afro', 'short-hair', [640, 608], pins([317, 231, 0, -0.9], [217.5, 305, -1.1, -0.1], [416.5, 305, 1.1, -0.1]), {
    surface: { kind: 'shell', center: [0, -0.3, 0.95], radius: [1.9, 2.3, 1.6] },
    grid: [18, 18],
    rows: [
      [0, -2.75],
      [231, -0.9],
      [305, -0.1],
      [608, 1.75],
    ],
    columns: [
      [0, -2.6],
      [217.5, -1.02],
      [416.5, 1.02],
      [640, 2.6],
    ],
  }),
  'hair-curly': inset(item('hair-curly', 'long-hair', [560, 560], pins([279, 120, 0, -0.95], [167.5, 239, -1.05, 0.171], [390.5, 239, 1.05, 0.171]), { body: { from: 1.5, to: 3.2, drape: true }, grid: [14, 16] })),
  'hair-bun': item('hair-bun', 'short-hair', [600, 628], pins([297, 408, 0, -0.86], [59.5, 544, -1.07, -0.25], [533.5, 544, 1.07, -0.25]), { surface: { kind: 'shell', center: [0, -0.3, 0.95], radius: [1.15, 2.3, 1.3], wrap: 0.6 }, grid: [16, 16] }),
  'hair-ponytail': item('hair-ponytail', 'long-hair', [560, 1075], pins([343, 208, 0, -0.86], [190.5, 295, -1.07, -0.25], [494.5, 295, 1.07, -0.25]), { body: { from: 1.2, to: 3.2, drape: true }, grid: [14, 26] }),
  'hair-mohawk': item('hair-mohawk', 'short-hair', [400, 769], pins([56, 752, -0.6, -0.78], [340, 752, 0.6, -0.78]), { grid: [10, 20], fade: { left: 0.14, right: 0.14, bottom: 0.2 }, under: 'hair-buzz', shaved: 0.5 }),
  'hair-pompadour': inset(
    item('hair-pompadour', 'short-hair', [600, 526], pins([296, 234, 0, -0.86], [97.5, 347, -1.07, -0.25], [493.5, 347, 1.07, -0.25]), { surface: { kind: 'shell', center: [0, -0.3, 0.95], radius: [1.15, 2.1, 1.3], wrap: 0.6 } }),
    0.2,
  ),
  'hair-mullet': inset(item('hair-mullet', 'short-hair', [560, 833], pins([280, 244, 0, -0.86], [109.5, 341, -1.07, -0.25], [449.5, 341, 1.07, -0.25]), { body: { from: 1.4, to: 3, drape: true }, grid: [16, 22] })),
  'hair-braids': inset(item('hair-braids', 'long-hair', [560, 987], pins([282, 93, 0, -0.95], [162.5, 213, -1.05, 0.109], [400.5, 213, 1.05, 0.109]), { grid: [14, 26], rows: [[6, -1.92], [93, -0.95], [213, 0.109]] })),
  'hair-dreads': item('hair-dreads', 'long-hair', [560, 851], pins([279, 74, 0, -0.95], [186.5, 197, -1.05, 0.454], [370.5, 197, 1.05, 0.454]), {
    grid: [14, 24],
    rows: [
      [6, -1.92],
      [74, -0.95],
      [197, 0.454],
    ],
    columns: [
      [0, -2.55],
      [186.5, -0.88],
      [370.5, 0.88],
      [560, 2.55],
    ],
    shadow: { offset: 0.05, opacity: 0.34, blur: 5 },
  }),
  'hair-pixie': item('hair-pixie', 'short-hair', [600, 580], pins([297, 338, 0, -0.6], [87.5, 407, -1.07, -0.25], [505.5, 407, 1.07, -0.25]), { grid: [16, 16] }),
  'hair-wavy': inset(item('hair-wavy', 'long-hair', [560, 898], pins([279, 142, 0, -0.95], [171.5, 285, -1.05, 0.4], [386.5, 285, 1.05, 0.4]), { grid: [16, 24], detail: 'hair-wavy-front' })),
  'hair-bob': inset(item('hair-bob', 'long-hair', [600, 626], pins([324, 149, 0, -0.95], [177.5, 328, -1.05, 0.337], [469.5, 328, 1.05, 0.337]), { body: { from: 1.9, to: 3.2, drape: true }, grid: [16, 18] })),
  'hair-slick': item('hair-slick', 'short-hair', [600, 588], pins([299, 235, 0, -0.9], [86.5, 365, -1.07, -0.25], [511.5, 365, 1.07, -0.25]), { grid: [16, 16] }),
  beanie: item('beanie', 'hat', [640, 628], pins([6, 612, -1.38, -0.4], [633, 612, 1.38, -0.4]), { shadow: HAT_SHADOW }),
  fedora: item('fedora', 'hat', [760, 421], pins([121, 332, -1.34, -0.78], [644, 332, 1.34, -0.78]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [2.4, 1.8, 1.7] }, shadow: HAT_SHADOW }),
  'cowboy-hat': item('cowboy-hat', 'hat', [800, 404], pins([180, 330, -1.36, -0.78], [620, 330, 1.36, -0.78]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [2.8, 1.8, 1.7] }, shadow: HAT_SHADOW }),
  'top-hat': item('top-hat', 'hat', [640, 508], pins([101, 440, -1.28, -0.85], [534, 440, 1.28, -0.85]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [1.8, 8, 1.7] }, shadow: HAT_SHADOW }),
  beret: item('beret', 'hat', [640, 337], pins([90, 318, -1.25, -0.85], [560, 316, 1.25, -0.85]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [1.95, 1.8, 1.7] } }),
  'flat-cap': item('flat-cap', 'hat', [640, 416], pins([21, 339, -1.38, -0.5], [621, 339, 1.38, -0.5]), { shadow: HAT_SHADOW }),
  'straw-hat': item('straw-hat', 'hat', [800, 289], pins([156, 236, -1.45, -0.78], [647, 236, 1.45, -0.78]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [2.8, 1.8, 1.7] }, shadow: HAT_SHADOW }),
  'wizard-hat': item('wizard-hat', 'hat', [760, 302], pins([200, 272, -1.32, -0.8], [560, 272, 1.32, -0.8]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [2.8, 2.4, 1.7] }, shadow: HAT_SHADOW, grid: [18, 10] }),
  'santa-hat': item('santa-hat', 'hat', [640, 526], pins([16, 498, -1.4, -0.45], [498, 498, 1.4, -0.45])),
  crown: item('crown', 'hat', [640, 698], pins([40, 672, -1.4, -0.72], [600, 672, 1.4, -0.72]), { shadow: HAT_SHADOW, grid: [16, 18] }),
  tiara: item('tiara', 'hat', [640, 334], pins([3, 318, -1.02, -1.16], [637, 318, 1.02, -1.16]), { bend: 0.2, fade: { left: 0.08, right: 0.08, bottom: 0.04 } }),
  'knight-helmet': item('knight-helmet', 'helmet', [720, 1084], pins([182, 444, -1.38, -0.03], [535, 444, 1.38, -0.03], [364, 352, 0.04, -0.75])),
  'viking-helmet': item('viking-helmet', 'hat', [760, 436], pins([158, 424, -1.35, -0.6], [600, 424, 1.35, -0.6]), { shadow: HAT_SHADOW }),
  'chainmail-coif': item('chainmail-coif', 'helmet', [700, 910], pins([227, 323, -1.22, 0.66], [471, 323, 1.22, 0.66], [360, 162, 0.11, -0.95])),
  'monk-hood': item('monk-hood', 'hood', [760, 1140], pins([251, 411, -1.34, 0.89], [508, 411, 1.34, 0.89], [379, 218, 0, -1.12])),
  'cloak-hood': inset(item('cloak-hood', 'hood', [760, 1140], pins([255, 287, -1.3, 0.3], [504, 287, 1.3, 0.3], [385, 151, 0.05, -1.12]), { lining: { patch: [90, 780, 120, 160], shade: 0.55 } }), HOOD_INSET),
  'parka-hood': inset(item('parka-hood', 'hood', [760, 1129], pins([206, 398, -1.4, 0.38], [550, 398, 1.4, 0.38], [370, 213, -0.07, -1.12]), { lining: { patch: [500, 840, 120, 150], shade: 0.5 } }), HOOD_INSET + 0.06),
  'jester-hat': item('jester-hat', 'hat', [760, 506], pins([180, 500, -1.35, -0.5], [578, 500, 1.35, -0.5])),
  'pirate-hat': item('pirate-hat', 'hat', [640, 333], pins([62, 292, -1.45, -0.7], [578, 292, 1.45, -0.7]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [2, 1.8, 1.7] }, shadow: HAT_SHADOW }),
  'musketeer-hat': item('musketeer-hat', 'hat', [760, 465], pins([178, 402, -1.3, -0.85], [588, 388, 1.3, -0.85]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [2.6, 1.8, 1.7] }, shadow: HAT_SHADOW }),
  'chef-hat': item('chef-hat', 'hat', [640, 286], pins([81, 282, -1.3, -0.75], [550, 282, 1.3, -0.75]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [1.8, 2.2, 1.6] }, shadow: HAT_SHADOW, grid: [16, 10] }),
  'samurai-helmet': item('samurai-helmet', 'hat', [760, 640], pins([235, 340, -1.3, -0.6], [525, 340, 1.3, -0.6]), { surface: { kind: 'shell', center: [0, -0.3, 1.35], radius: [1.9, 1.9, 1.7] }, body: { from: 0.6, to: 2 }, strip: 'outside' }),
  'banana-hood': item('banana-hood', 'helmet', [760, 594], pins([277.6, 382.2, -1.3, 0.35], [471.3, 382.2, 1.3, 0.35], [374.4, 259.8, 0, -1.25], [374.4, 524, 0, 2.05]), {
    surface: { kind: 'shell', center: [0, -0.2, 0.95], radius: [1.8, 2.4, 1.5], wrap: 0.6, hug: 0.1 },
    fade: { bottom: 0.15 },
    body: { from: 2.2, to: 3.2 },
    clip: { from: 2.5, to: 3.2 },
    lining: { patch: [495, 330, 30, 100], shade: 0.55 },
  }),
  'space-helmet': item('space-helmet', 'hat', [760, 812], pins([5.1, 380.4, -2.5, 0.05], [752.4, 380.4, 2.5, 0.05], [378.7, 6.8, 0, -2.45]), { grid: [18, 18], body: { from: -3, to: -2.6 } }),
  'costume-knight': item('costume-knight', 'costume', [768, 814], pins([156.3, 167, -0.5, 0], [611.7, 167, 0.5, 0]), { detail: 'knight-collar-inner' }),
  'costume-king': item('costume-king', 'costume', [768, 880], pins([147.8, 158.1, -0.5, 0], [615.7, 158.1, 0.5, 0])),
  'costume-queen': item('costume-queen', 'costume', [768, 735], pins([124.9, 187.9, -0.5, 0], [643.1, 187.9, 0.5, 0])),
  'costume-monk': item('costume-monk', 'costume', [768, 1013], pins([167.5, 189.3, -0.5, 0], [595.3, 189.3, 0.5, 0])),
  'costume-peasant': item('costume-peasant', 'costume', [768, 802], pins([168.1, 170.4, -0.5, 0], [598.4, 170.4, 0.5, 0])),
  'costume-jester': item('costume-jester', 'costume', [768, 1030], pins([153.6, 173.5, -0.5, 0], [614.4, 173.5, 0.5, 0])),
  'costume-pirate': item('costume-pirate', 'costume', [768, 1017], pins([171.8, 210, -0.5, 0], [592.4, 210, 0.5, 0])),
  'costume-musketeer': item('costume-musketeer', 'costume', [768, 882], pins([177.9, 164.6, -0.5, 0], [587, 164.6, 0.5, 0])),
  'costume-viking': item('costume-viking', 'costume', [768, 993], pins([131.1, 238.6, -0.5, 0], [629.3, 238.6, 0.5, 0])),
  'costume-samurai': item('costume-samurai', 'costume', [768, 884], pins([174.9, 148.6, -0.5, 0], [593.1, 148.6, 0.5, 0])),
  'costume-astronaut': item('costume-astronaut', 'costume', [768, 780], pins([158.8, 134.8, -0.5, 0], [603.1, 134.8, 0.5, 0])),
  'costume-tuxedo': item('costume-tuxedo', 'costume', [768, 1025], pins([164.4, 167.4, -0.5, 0], [599, 167.4, 0.5, 0])),
  'costume-suit': item('costume-suit', 'costume', [768, 1000], pins([164.5, 175.8, -0.5, 0], [604.3, 175.8, 0.5, 0])),
  'costume-chef': item('costume-chef', 'costume', [768, 945], pins([160.8, 204.5, -0.5, 0], [605.7, 204.5, 0.5, 0])),
  'costume-lab-coat': item('costume-lab-coat', 'costume', [768, 1051], pins([169.9, 183.9, -0.5, 0], [597.3, 183.9, 0.5, 0])),
  'costume-santa': item('costume-santa', 'costume', [768, 917], pins([178.2, 155.6, -0.5, 0], [586.8, 155.6, 0.5, 0])),
  'costume-elf': item('costume-elf', 'costume', [768, 937], pins([156.6, 186.5, -0.5, 0], [603, 186.5, 0.5, 0])),
  'costume-firefighter': item('costume-firefighter', 'costume', [768, 903], pins([179.6, 138.8, -0.5, 0], [586.9, 138.8, 0.5, 0])),
  'costume-scrubs': item('costume-scrubs', 'costume', [768, 957], pins([152.6, 204.8, -0.5, 0], [614, 204.8, 0.5, 0])),
  'costume-toga': item('costume-toga', 'costume', [768, 1083], pins([157.3, 169.5, -0.5, 0], [604.6, 169.5, 0.5, 0])),
  'costume-pharaoh': item('costume-pharaoh', 'costume', [768, 956], pins([150.5, 201.8, -0.5, 0], [613, 201.8, 0.5, 0])),
  'costume-officer': item('costume-officer', 'costume', [768, 926], pins([128.9, 198.5, -0.5, 0], [637.6, 198.5, 0.5, 0])),
  'costume-sailor': item('costume-sailor', 'costume', [768, 981], pins([163.9, 183.8, -0.5, 0], [602.6, 183.8, 0.5, 0])),
  'costume-vampire': item('costume-vampire', 'costume', [768, 999], pins([160.4, 189, -0.5, 0], [606.1, 189, 0.5, 0])),
  'costume-wizard': item('costume-wizard', 'costume', [768, 823], pins([185.1, 171.9, -0.5, 0], [584.4, 171.9, 0.5, 0])),
  'costume-victorian': item('costume-victorian', 'costume', [768, 1070], pins([160, 201.5, -0.5, 0], [604.3, 201.5, 0.5, 0])),
  'costume-flapper': item('costume-flapper', 'costume', [768, 1015], pins([145.7, 148, -0.5, 0], [622.3, 148, 0.5, 0])),
  'costume-cowboy': item('costume-cowboy', 'costume', [768, 856], pins([160.4, 199.5, -0.5, 0], [606.8, 199.5, 0.5, 0])),
  'costume-detective': item('costume-detective', 'costume', [768, 966], pins([185.8, 158.4, -0.5, 0], [581.5, 158.4, 0.5, 0])),
  'costume-ninja': item('costume-ninja', 'costume', [768, 1027], pins([151.6, 208, -0.5, 0], [611.9, 208, 0.5, 0])),
  'costume-superhero': item('costume-superhero', 'costume', [768, 779], pins([144.1, 175.1, -0.5, 0], [619.4, 175.1, 0.5, 0])),
  'costume-princess': item('costume-princess', 'costume', [768, 1010], pins([160.1, 177.4, -0.5, 0], [603.3, 177.4, 0.5, 0])),
  'costume-archer': item('costume-archer', 'costume', [768, 1067], pins([151.4, 367.8, -0.5, 0], [615.9, 367.8, 0.5, 0])),
  'costume-blacksmith': item('costume-blacksmith', 'costume', [768, 1025], pins([157.6, 193.7, -0.5, 0], [606.6, 193.7, 0.5, 0])),
  'costume-banana': item('costume-banana', 'costume', [768, 702], pins([150, 168.8, -0.5, 0], [618, 168.8, 0.5, 0])),
  'costume-prison-orange': item('costume-prison-orange', 'costume', [768, 944], pins([160.8, 144.8, -0.5, 0], [599, 144.8, 0.5, 0])),
  'costume-prison-stripes': item('costume-prison-stripes', 'costume', [768, 941], pins([153.5, 162, -0.5, 0], [610.6, 162, 0.5, 0])),
  'clothes-tee-white': item('clothes-tee-white', 'costume', [768, 933], pins([153.1, 171.5, -0.5, 0], [608.6, 171.5, 0.5, 0])),
  'clothes-tee-black': item('clothes-tee-black', 'costume', [768, 937], pins([162.2, 154.2, -0.5, 0], [606.5, 154.2, 0.5, 0])),
  'clothes-breton': item('clothes-breton', 'costume', [768, 826], pins([155.6, 157.3, -0.5, 0], [611.6, 157.3, 0.5, 0])),
  'clothes-polo-green': item('clothes-polo-green', 'costume', [768, 930], pins([167.7, 174.1, -0.5, 0], [599.5, 174.1, 0.5, 0])),
  'clothes-jersey': item('clothes-jersey', 'costume', [768, 969], pins([149.7, 180.3, -0.5, 0], [616.1, 180.3, 0.5, 0])),
  'clothes-shirt-white': item('clothes-shirt-white', 'costume', [768, 1035], pins([179.3, 184, -0.5, 0], [588, 184, 0.5, 0])),
  'clothes-denim-shirt': item('clothes-denim-shirt', 'costume', [768, 1014], pins([171.2, 188.8, -0.5, 0], [596, 188.8, 0.5, 0])),
  'clothes-flannel': item('clothes-flannel', 'costume', [768, 978], pins([195.6, 152.6, -0.5, 0], [570.8, 152.6, 0.5, 0])),
  'clothes-hawaiian': item('clothes-hawaiian', 'costume', [768, 907], pins([192.9, 129.8, -0.5, 0], [574.3, 129.8, 0.5, 0])),
  'clothes-silk-blouse': item('clothes-silk-blouse', 'costume', [768, 933], pins([169.9, 168, -0.5, 0], [598.9, 168, 0.5, 0])),
  'clothes-sweater-navy': item('clothes-sweater-navy', 'costume', [768, 885], pins([160.5, 162.4, -0.5, 0], [606, 162.4, 0.5, 0])),
  'clothes-cable-knit': item('clothes-cable-knit', 'costume', [768, 895], pins([156.9, 169.2, -0.5, 0], [602.8, 169.2, 0.5, 0])),
  'clothes-turtleneck': item('clothes-turtleneck', 'costume', [768, 1035], pins([169.7, 202.8, -0.5, 0], [592.1, 202.8, 0.5, 0])),
  'clothes-cardigan': item('clothes-cardigan', 'costume', [768, 882], pins([156.2, 177.1, -0.5, 0], [605.7, 177.1, 0.5, 0])),
  'clothes-hoodie-grey': item('clothes-hoodie-grey', 'costume', [768, 921], pins([154.3, 216.8, -0.5, 0], [609.9, 216.8, 0.5, 0])),
  'clothes-hoodie-black': item('clothes-hoodie-black', 'costume', [768, 916], pins([167.7, 180.7, -0.5, 0], [598, 180.7, 0.5, 0])),
  'clothes-denim-jacket': item('clothes-denim-jacket', 'costume', [768, 867], pins([167.2, 186.4, -0.5, 0], [601.6, 186.4, 0.5, 0])),
  'clothes-biker-jacket': item('clothes-biker-jacket', 'costume', [768, 887], pins([147.4, 207.4, -0.5, 0], [619.1, 207.4, 0.5, 0])),
  'clothes-blazer-navy': item('clothes-blazer-navy', 'costume', [768, 1007], pins([163.1, 187, -0.5, 0], [604.9, 187, 0.5, 0])),
  'clothes-varsity': item('clothes-varsity', 'costume', [768, 929], pins([172.2, 213.5, -0.5, 0], [594.3, 213.5, 0.5, 0])),
  'clothes-trench': item('clothes-trench', 'costume', [768, 913], pins([168, 185.2, -0.5, 0], [603, 185.2, 0.5, 0])),
  'clothes-raincoat': item('clothes-raincoat', 'costume', [768, 911], pins([171, 196.6, -0.5, 0], [598.5, 196.6, 0.5, 0])),
  'clothes-puffer': item('clothes-puffer', 'costume', [768, 949], pins([186.7, 191.6, -0.5, 0], [581.3, 191.6, 0.5, 0])),
  'clothes-little-black-dress': item('clothes-little-black-dress', 'costume', [768, 880], pins([124.6, 173.7, -0.5, 0], [641.1, 173.7, 0.5, 0])),
  'clothes-summer-dress': item('clothes-summer-dress', 'costume', [768, 777], pins([145.4, 181.2, -0.5, 0], [621.2, 181.2, 0.5, 0])),
  'clothes-dungarees': item('clothes-dungarees', 'costume', [768, 960], pins([151.9, 171.8, -0.5, 0], [610.1, 171.8, 0.5, 0])),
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
  'finger-mouth': {
    id: 'finger-mouth',
    size: [364, 764],
    pins: pins([25, 22, 0.268, 1.061], [88, 219, 0.4976, 1.7789]),
    rows: [
      [0, 0.981],
      [521, 2.8797],
      [764, 9],
    ],
    surface: { kind: 'plane', lift: 0, wrap: 0 },
    controls: [310],
    reach: 0.15,
    grid: [10, 22],
    shadow: { offset: 0.06, opacity: 0.28, blur: 4 },
    fingerTone: [0.775, 0.56, 0.416],
  },
  'beard-full': { id: 'beard-full', size: [600, 597], upperLip: [0.42, 0.23], pins: pins([72, 18, -1.1, -0.08], [528, 20, 1.1, -0.08], [299, 246, 0, 1.08]), ...BEARD },
  'beard-boxed': { id: 'beard-boxed', size: [560, 434], upperLip: [0.55, 0.25], pins: pins([10, 8, -1.1, 0.14], [550, 8, 1.1, 0.14], [280, 239, 0, 1.08]), ...BEARD },
  'beard-circle': {
    id: 'beard-circle',
    size: [560, 555],
    upperLip: [0.41, 0.45],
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
  },
  'beard-vandyke': { id: 'beard-vandyke', size: [560, 563], upperLip: [0.35, 0.36], pins: pins([280, 30, 0, 0.72], [280, 195, 0, 1.08]), ...BEARD },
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
    upperLip: [0.21, 0.26],
    pins: pins([40, 25, -1.08, 0.28], [472, 22, 1.08, 0.28], [260, 185, 0, 1.08]),
    ...BEARD,
    grid: [16, 26],
    body: { from: 1.9, to: 3.4, drape: true },
  },
  'beard-ducktail': {
    id: 'beard-ducktail',
    size: [560, 617],
    upperLip: [0.43, 0.23],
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

export function underneath(spec: AssetSpec): AssetSpec[] {
  const chain: AssetSpec[] = [];
  for (let id = spec.under; id !== undefined && chain.length < 3; id = ASSETS[id].under) chain.unshift(ASSETS[id]);
  return chain;
}
