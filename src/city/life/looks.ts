import { hashText, seededRandom } from '../core/math';

export type HatKind = 'none' | 'cap' | 'fedora' | 'beanie' | 'sunhat' | 'police';
export type ItemKind = 'none' | 'phone' | 'cup' | 'bag' | 'briefcase';

export interface Look {
  outfit: number;
  face: number;
  hair: string;
  hood: boolean;
  hat: HatKind;
  hatColor: string;
  sleeve: string;
  shoe: string;
  item: ItemKind;
  height: number;
  girth: number;
  pace: number;
}

interface FaceInfo {
  name: string;
  hair: string;
  female: boolean;
}

const FACES: readonly FaceInfo[] = [
  { name: 'walrus', hair: '#8d8a85', female: false },
  { name: 'fullbeard', hair: '#2b1d14', female: false },
  { name: 'bob', hair: '#141210', female: true },
  { name: 'afro', hair: '#1d1510', female: true },
  { name: 'goatee', hair: '#b07a58', female: false },
  { name: 'glasses', hair: '#e7e2da', female: true },
  { name: 'ponytail', hair: '#c9a46a', female: true },
  { name: 'handlebar', hair: '#9a4a24', female: false },
  { name: 'horseshoe', hair: '#16120f', female: false },
  { name: 'trimmed', hair: '#6f6a64', female: false },
  { name: 'undercut', hair: '#151311', female: false },
  { name: 'pixie', hair: '#c4c2be', female: true },
  { name: 'muttonchops', hair: '#a9a6a1', female: false },
  { name: 'waves', hair: '#2e2018', female: true },
  { name: 'manbun', hair: '#4a3222', female: false },
  { name: 'braid', hair: '#120f0d', female: true },
  { name: 'pencil', hair: '#1c1714', female: false },
  { name: 'stubble', hair: '#1a1512', female: false },
  { name: 'silver', hair: '#a7a49f', female: true },
  { name: 'dreads', hair: '#1b1410', female: false },
  { name: 'santa', hair: '#e6c3a5', female: false },
  { name: 'freckles', hair: '#a4482a', female: true },
  { name: 'thinstache', hair: '#55524e', female: false },
  { name: 'bangs', hair: '#110f0d', female: true },
  { name: 'chevron', hair: '#9c6a4b', female: false },
  { name: 'surfer', hair: '#d6b47a', female: false },
  { name: 'chinstrap', hair: '#100d0b', female: false },
  { name: 'office', hair: '#4b3324', female: true },
  { name: 'grandma', hair: '#9e9c98', female: true },
  { name: 'fumanchu', hair: '#8f8c87', female: false },
  { name: 'puff', hair: '#16110d', female: true },
  { name: 'circle', hair: '#e2b28e', female: false },
];

export const FACE_COLUMNS = 8;
export const FACE_ROWS = 4;
export const OUTFIT_COLUMNS = 4;
export const OUTFIT_ROWS = 8;
const OUTFIT_COUNT = OUTFIT_COLUMNS * OUTFIT_ROWS;
const POLICE_OUTFIT = 0;
const CELL_W = 256;
const CELL_H = 128;
const FRONT = 0.75;

type Style =
  | 'tee'
  | 'polo'
  | 'hoodie'
  | 'suit'
  | 'dress'
  | 'stripes'
  | 'plaid'
  | 'hawaii'
  | 'tank'
  | 'jacket'
  | 'vest'
  | 'scrubs'
  | 'blouse'
  | 'sweater';

interface Outfit {
  style: Style;
  top: string;
  accent: string;
  bottom: string;
  belt: string;
}

const DENIM = ['#3b5b84', '#2c4466', '#4f6f98', '#23324a'];
const CHINOS = ['#c2ab84', '#8f8068', '#6f6a5e', '#b9b2a2'];
const DARK = ['#22242a', '#2f3136', '#3a3d44', '#1b1c20'];
const TOPS = [
  '#f3f1ec',
  '#d8463d',
  '#2f5d8c',
  '#3e8e5a',
  '#f0c24b',
  '#7a4fa0',
  '#e98a3c',
  '#1f2933',
  '#c9d7e6',
  '#b23a5d',
  '#6a8f9e',
  '#e5d5bd',
];
const SOFT = ['#f6d6d1', '#cfe3f2', '#dfeacc', '#f5e7c6', '#e3d4ef', '#f2f2f2'];
const STYLES: readonly Style[] = [
  'tee',
  'tee',
  'polo',
  'hoodie',
  'suit',
  'dress',
  'stripes',
  'plaid',
  'hawaii',
  'tank',
  'jacket',
  'vest',
  'scrubs',
  'blouse',
  'sweater',
  'suit',
];

const POLICE: Outfit = { style: 'suit', top: '#26354f', accent: '#c9a93b', bottom: '#1a2234', belt: '#111317' };

function outfitsFor(seed: number): Outfit[] {
  const random = seededRandom(seed ^ 0x2c1b3c6d);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] ?? (list[0] as T);
  const outfits: Outfit[] = [POLICE];
  for (let index = 1; index < OUTFIT_COUNT; index++) {
    const style = STYLES[index % STYLES.length] ?? 'tee';
    const bottom = style === 'suit' ? pick(DARK) : random() < 0.5 ? pick(DENIM) : random() < 0.6 ? pick(CHINOS) : pick(DARK);
    const top =
      style === 'suit'
        ? pick(['#2a2d33', '#1f2a3a', '#4a4f57', '#3b3127'])
        : style === 'scrubs'
          ? pick(['#3f8f8b', '#4a6fa5', '#6b4f8f'])
          : style === 'vest'
            ? '#ff7a1a'
            : style === 'blouse' || style === 'dress'
              ? pick([...SOFT, ...TOPS])
              : pick(TOPS);
    outfits.push({
      style,
      top,
      accent: style === 'suit' ? pick(['#b8262f', '#2a4d8f', '#1d1d1f', '#3f6b3a']) : pick(TOPS),
      bottom: style === 'dress' ? top : style === 'scrubs' ? top : bottom,
      belt: pick(['#2a1d14', '#121212', '#5b3a22']),
    });
  }
  return outfits;
}

function noise(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  amount: number,
  random: () => number,
): void {
  const image = context.getImageData(x, y, width, height);
  const data = image.data;
  for (let index = 0; index < data.length; index += 4) {
    const grain = (random() - 0.5) * amount;
    data[index] = Math.max(0, Math.min(255, (data[index] ?? 0) + grain));
    data[index + 1] = Math.max(0, Math.min(255, (data[index + 1] ?? 0) + grain));
    data[index + 2] = Math.max(0, Math.min(255, (data[index + 2] ?? 0) + grain));
  }
  context.putImageData(image, x, y);
}

function shade(color: string, amount: number): string {
  const value = Number.parseInt(color.slice(1), 16);
  const channel = (shift: number): number => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * amount)));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

const WAIST = 0.3;
const NECK = 0.56;

function paintOutfit(context: CanvasRenderingContext2D, outfit: Outfit, left: number, top: number, random: () => number): void {
  const width = CELL_W;
  const height = CELL_H;
  const rowOf = (v: number): number => top + (1 - v) * height;
  const front = left + FRONT * width;
  const waist = rowOf(WAIST);
  const neck = rowOf(NECK);
  context.save();
  context.beginPath();
  context.rect(left, top, width, height);
  context.clip();
  context.fillStyle = outfit.top;
  context.fillRect(left, top, width, waist - top);
  context.fillStyle = outfit.bottom;
  context.fillRect(left, waist, width, top + height - waist);
  if (outfit.style === 'dress') {
    context.fillStyle = outfit.top;
    context.fillRect(left, waist, width, rowOf(0.12) - waist);
    context.fillStyle = shade(outfit.top, 0.82);
    for (let fold = 0; fold < 10; fold++) context.fillRect(left + fold * (width / 10), waist + 4, 3, rowOf(0.12) - waist - 4);
    context.fillStyle = '#2a2a2e';
    context.fillRect(left, rowOf(0.12), width, top + height - rowOf(0.12));
    context.fillStyle = shade(outfit.top, 0.7);
    context.fillRect(left, waist - 3, width, 4);
  } else {
    context.fillStyle = outfit.belt;
    context.fillRect(left, waist - 3, width, 6);
    context.fillStyle = '#c8b27a';
    context.fillRect(front - 5, waist - 3, 10, 6);
    context.fillStyle = shade(outfit.bottom, 0.78);
    context.fillRect(front - 1, waist + 3, 2, rowOf(0.18) - waist);
    context.fillRect(left + width * 0.25 - 1, waist + 3, 2, rowOf(0.08) - waist);
  }
  const torso = waist - neck;
  if (outfit.style === 'stripes') {
    context.fillStyle = outfit.accent;
    for (let row = neck; row < waist - 2; row += 9) context.fillRect(left, row, width, 4);
  }
  if (outfit.style === 'plaid') {
    context.globalAlpha = 0.35;
    context.fillStyle = outfit.accent;
    for (let column = left; column < left + width; column += 22) context.fillRect(column, neck - 40, 7, waist - neck + 40);
    for (let row = neck - 40; row < waist; row += 22) context.fillRect(left, row, width, 7);
    context.globalAlpha = 0.25;
    context.fillStyle = '#111111';
    for (let column = left + 11; column < left + width; column += 22) context.fillRect(column, neck - 40, 2, waist - neck + 40);
    context.globalAlpha = 1;
  }
  if (outfit.style === 'hawaii') {
    for (let flower = 0; flower < 46; flower++) {
      const fx = left + random() * width;
      const fy = neck - 40 + random() * (waist - neck + 40);
      context.fillStyle = flower % 3 === 0 ? '#ffffff' : flower % 3 === 1 ? outfit.accent : '#f4d35e';
      for (let petal = 0; petal < 5; petal++) {
        const angle = (petal / 5) * Math.PI * 2;
        context.beginPath();
        context.ellipse(fx + Math.cos(angle) * 4, fy + Math.sin(angle) * 4, 3.4, 2.2, angle, 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  if (outfit.style === 'suit' || outfit.style === 'jacket') {
    context.fillStyle = outfit.style === 'suit' ? '#f4f4f2' : '#eae6df';
    context.beginPath();
    context.moveTo(front - 22, neck - 30);
    context.lineTo(front + 22, neck - 30);
    context.lineTo(front, waist - torso * 0.2);
    context.closePath();
    context.fill();
    if (outfit.style === 'suit') {
      context.fillStyle = outfit.accent;
      context.beginPath();
      context.moveTo(front - 4, neck - 6);
      context.lineTo(front + 4, neck - 6);
      context.lineTo(front + 6, waist - torso * 0.32);
      context.lineTo(front, waist - torso * 0.24);
      context.lineTo(front - 6, waist - torso * 0.32);
      context.closePath();
      context.fill();
    }
    context.strokeStyle = shade(outfit.top, 0.6);
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(front - 24, neck - 30);
    context.lineTo(front - 2, waist - torso * 0.18);
    context.moveTo(front + 24, neck - 30);
    context.lineTo(front + 2, waist - torso * 0.18);
    context.stroke();
    context.fillStyle = shade(outfit.top, 0.55);
    context.fillRect(front + 10, waist - torso * 0.42, 3, 3);
    context.fillRect(front + 10, waist - torso * 0.2, 3, 3);
  }
  if (outfit.style === 'polo' || outfit.style === 'blouse') {
    context.fillStyle = shade(outfit.top, 0.85);
    context.beginPath();
    context.moveTo(front - 16, neck - 12);
    context.lineTo(front, neck + 10);
    context.lineTo(front + 16, neck - 12);
    context.closePath();
    context.fill();
    context.fillStyle = '#ffffff';
    for (let button = 0; button < (outfit.style === 'blouse' ? 4 : 2); button++) context.fillRect(front - 1, neck + 6 + button * 9, 3, 3);
  }
  if (outfit.style === 'hoodie' || outfit.style === 'sweater') {
    context.fillStyle = shade(outfit.top, 0.82);
    context.fillRect(left, waist - 10, width, 7);
    if (outfit.style === 'hoodie') {
      context.fillRect(front - 26, waist - torso * 0.5, 52, torso * 0.42);
      context.strokeStyle = '#efefef';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(front - 7, neck - 4);
      context.lineTo(front - 8, neck + 22);
      context.moveTo(front + 7, neck - 4);
      context.lineTo(front + 8, neck + 22);
      context.stroke();
    }
  }
  if (outfit.style === 'vest') {
    context.fillStyle = '#d9dcd8';
    context.fillRect(left, neck + torso * 0.45, width, 7);
    context.fillRect(left, neck + torso * 0.75, width, 7);
    context.fillStyle = '#5a6168';
    context.fillRect(front - 4, neck - 30, 8, torso + 30);
  }
  if (outfit.style === 'tank') {
    context.fillStyle = shade(outfit.top, 0.75);
    context.fillRect(left + width * 0.5 - 14, neck - 30, 28, torso + 30);
    context.fillRect(left, neck - 30, 14, torso + 30);
  }
  if (outfit.style === 'scrubs') {
    context.fillStyle = shade(outfit.top, 0.8);
    context.beginPath();
    context.moveTo(front - 18, neck - 14);
    context.lineTo(front, neck + 16);
    context.lineTo(front + 18, neck - 14);
    context.closePath();
    context.fill();
    context.fillRect(front + 14, neck + torso * 0.3, 20, 16);
  }
  if (outfit === POLICE) paintPolice(context, left, width, front, neck, waist, torso);
  noise(context, left, top, width, height, outfit.style === 'tee' || outfit.style === 'tank' ? 10 : 16, random);
  const shadeBand = context.createLinearGradient(0, rowOf(0.16), 0, rowOf(0));
  shadeBand.addColorStop(0, 'rgba(0,0,0,0)');
  shadeBand.addColorStop(1, 'rgba(0,0,0,0.28)');
  context.fillStyle = shadeBand;
  context.fillRect(left, rowOf(0.16), width, rowOf(0) - rowOf(0.16));
  context.restore();
}

function paintPolice(
  context: CanvasRenderingContext2D,
  left: number,
  width: number,
  front: number,
  neck: number,
  waist: number,
  torso: number,
): void {
  context.fillStyle = '#26354f';
  context.fillRect(left, neck - 40, width, torso + 40);
  context.fillStyle = '#1b263a';
  context.fillRect(front - 2, neck - 30, 4, torso + 30);
  context.fillStyle = '#d8b54a';
  context.beginPath();
  context.moveTo(front - 20, neck + torso * 0.18);
  context.lineTo(front - 10, neck + torso * 0.12);
  context.lineTo(front - 10, neck + torso * 0.36);
  context.lineTo(front - 20, neck + torso * 0.42);
  context.lineTo(front - 30, neck + torso * 0.36);
  context.lineTo(front - 30, neck + torso * 0.12);
  context.closePath();
  context.fill();
  context.fillStyle = '#e9e9e9';
  context.fillRect(front + 10, neck + torso * 0.16, 18, 4);
  context.fillStyle = '#111317';
  context.fillRect(left, waist - 5, width, 10);
  context.fillStyle = '#2b2b2b';
  context.fillRect(front + 30, waist - 8, 16, 20);
  context.fillRect(front - 60, waist - 6, 12, 16);
}

interface OutfitAtlas {
  width: number;
  height: number;
  draw: (context: CanvasRenderingContext2D) => void;
  tops: string[];
}

export function outfitAtlas(seed: number): OutfitAtlas {
  const outfits = outfitsFor(seed);
  return {
    width: CELL_W * OUTFIT_COLUMNS,
    height: CELL_H * OUTFIT_ROWS,
    tops: outfits.map((outfit) => (outfit.style === 'vest' ? '#5f6a74' : outfit.top)),
    draw: (context) => {
      const random = seededRandom(seed ^ 0x51ed270b);
      for (const [index, outfit] of outfits.entries()) {
        const column = index % OUTFIT_COLUMNS;
        const row = Math.floor(index / OUTFIT_COLUMNS);
        paintOutfit(context, outfit, column * CELL_W, row * CELL_H, random);
      }
    },
  };
}

const SHOES = ['#1b1b1d', '#f2f0ea', '#5a3b26', '#2b2f3a', '#8a2a2a', '#e8e2d6', '#3b3b3b'];
const HAT_COLORS = ['#1f2a44', '#b3262e', '#2b2b2b', '#e8e0cf', '#3e5f3a', '#c48a3a', '#6b7a8c'];

export function lookFor(seed: number, id: number, police: boolean, tops: readonly string[]): Look {
  const random = seededRandom(hashText(`${seed}:${id}:${police ? 'p' : 'c'}`));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] ?? (list[0] as T);
  const face = Math.floor(random() * FACES.length);
  const outfit = police ? POLICE_OUTFIT : 1 + Math.floor(random() * (OUTFIT_COUNT - 1));
  const female = FACES[face]?.female ?? false;
  const roll = random();
  const hat: HatKind = police
    ? 'police'
    : roll < 0.13
      ? 'cap'
      : roll < 0.19
        ? 'fedora'
        : roll < 0.25
          ? 'beanie'
          : roll < (female ? 0.33 : 0.27)
            ? 'sunhat'
            : 'none';
  const itemRoll = random();
  const item: ItemKind = police
    ? 'none'
    : itemRoll < 0.16
      ? 'phone'
      : itemRoll < 0.26
        ? 'cup'
        : itemRoll < 0.36
          ? 'bag'
          : itemRoll < 0.42
            ? 'briefcase'
            : 'none';
  const style = STYLES[outfit % STYLES.length];
  return {
    outfit,
    face,
    hair: FACES[face]?.hair ?? '#2a1d14',
    hood: !police && outfit !== POLICE_OUTFIT && style === 'hoodie' && hat === 'none' && random() < 0.5,
    hat,
    hatColor: police ? '#1b2436' : pick(HAT_COLORS),
    sleeve: tops[outfit] ?? '#888888',
    shoe: police ? '#0f0f10' : pick(SHOES),
    item,
    height: police ? 1.03 : 0.92 + random() * 0.14,
    girth: 0.94 + random() * 0.14,
    pace: 1.15 + random() * 0.45,
  };
}
