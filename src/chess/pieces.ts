import type { PieceSymbol, Side } from './rules';

interface Ink {
  fillTop: string;
  fillBottom: string;
  stroke: string;
  detail: string;
  shine: string;
}

const INK: Record<Side, Ink> = {
  w: { fillTop: '#ffffff', fillBottom: '#e6e1d8', stroke: '#2b2926', detail: '#2b2926', shine: 'rgba(255,255,255,0.9)' },
  b: { fillTop: '#5b5753', fillBottom: '#1f1d1b', stroke: '#141312', detail: '#d8d2c8', shine: 'rgba(255,255,255,0.22)' },
};

const BASE = 'M24.5 80.5c0-3 2-4.5 5-4.5h41c3 0 5 1.5 5 4.5v4c0 2-1.5 3.5-3.5 3.5h-44c-2 0-3.5-1.5-3.5-3.5z';

function collar(y: number, half: number, height: number): string {
  return `M${50 - half + 3} ${y}h${half * 2 - 6}a3 3 0 0 1 0 ${height}h-${half * 2 - 6}a3 3 0 0 1 0-${height}z`;
}

interface Shape {
  parts: string[];
  details: string[];
  dots: { x: number; y: number; r: number }[];
  shine: string;
}

const SHAPES: Record<PieceSymbol, Shape> = {
  p: {
    parts: ['M41 55c0 9.5-4 16-10.5 21h39c-6.5-5-10.5-11.5-10.5-21z', BASE, collar(49, 12.5, 6.5), 'M50 24a11.5 11.5 0 1 1 0 23a11.5 11.5 0 1 1 0-23z'],
    details: [],
    dots: [],
    shine: 'M44.5 30c1.6-1.8 3.6-2.7 5.8-2.7',
  },
  r: {
    parts: [
      'M37 38h26l2.5 32h-31z',
      BASE,
      'M31 68.5h38a2.5 2.5 0 0 1 2.5 2.5v3a2 2 0 0 1-2 2h-39a2 2 0 0 1-2-2v-3a2.5 2.5 0 0 1 2.5-2.5z',
      'M29 13.5h8.5v6.5h7.5v-6.5h10v6.5h7.5v-6.5h8.5v16a3.5 3.5 0 0 1-3.5 3.5h-35a3.5 3.5 0 0 1-3.5-3.5z',
      'M33.5 33h33v5.5h-33z',
    ],
    details: ['M38.5 45h23', 'M38 62h24'],
    dots: [],
    shine: 'M33 17.5v9',
  },
  n: {
    parts: [
      'M32.5 76c.5-8.5 5-16.5 11-22.5c-4.5 3.5-9.5 5.5-15 5.5c-5 0-9.5-2.5-10.5-6.5c-1-3.5.5-6.5 2.5-9.5c5-8 10.5-15.5 16.5-21.5c3-3 6.5-5 10-6.5l4.5-9.5c2.5 3 4.5 7 5 11c10.5 5 17.5 17.5 17.5 32.5c0 10-1.5 19-2.5 27z',
      BASE,
    ],
    details: ['M59.5 22c7.5 7 11 17 10.5 30', 'M54 24.5c6 6 8.5 14 8.5 23.5', 'M19.5 53.5c3 .5 6 0 8.5-1.5'],
    dots: [
      { x: 39.5, y: 31, r: 2.6 },
      { x: 24, y: 47.5, r: 1.5 },
    ],
    shine: 'M33 28c3-4 6.5-7.5 10.5-10',
  },
  b: {
    parts: [
      'M40.5 55c0 9.5-4 16-10 22h39c-6-6-10-12.5-10-22z',
      BASE,
      collar(48.5, 15, 7),
      'M50 18c-10.5 6.5-16.5 17-12.5 30.5h25c4-13.5-2-24-12.5-30.5z',
      'M50 7.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11z',
    ],
    details: ['M45 38.5l10.5-10.5'],
    dots: [],
    shine: 'M42 33c.5-4 2.5-7.5 5.5-10',
  },
  q: {
    parts: [
      'M38.5 57.5c0 8-3.5 14-9.5 19.5h42c-6-5.5-9.5-11.5-9.5-19.5z',
      BASE,
      'M21.5 26l9.5 25h38l9.5-25l-11.5 13l-2-20.5l-8.5 18.5l-6.5-21.5l-6.5 21.5l-8.5-18.5l-2 20.5z',
      collar(50.5, 20, 7.5),
      'M21.5 21.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z',
      'M34.5 14.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z',
      'M50 10a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z',
      'M65.5 14.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z',
      'M78.5 21.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z',
    ],
    details: [],
    dots: [],
    shine: 'M34 45l-3.5-9',
  },
  k: {
    parts: [
      'M38.5 57.5c0 8-3.5 14-9.5 19.5h42c-6-5.5-9.5-11.5-9.5-19.5z',
      BASE,
      'M33 50.5c-4.5-6-7-12.5-5-18.5c2.5-6.5 9-9 15.5-7c3 1 5.5 2.5 6.5 4.5c1-2 3.5-3.5 6.5-4.5c6.5-2 13 .5 15.5 7c2 6-.5 12.5-5 18.5z',
      collar(50.5, 19, 7.5),
      'M47 5.5h6v6h6v6h-6v9.5h-6v-9.5h-6v-6h6z',
    ],
    details: ['M50 29.5v20'],
    dots: [],
    shine: 'M32 37c.5-3 2-5.5 4.5-7',
  },
};

function pieceSvg(side: Side, type: PieceSymbol, outline: string | null): string {
  const ink = outline ? { ...INK[side], stroke: outline } : INK[side];
  const shape = SHAPES[type];
  const parts = shape.parts
    .map((d) => `<path d="${d}" fill="url(#f)" stroke="${ink.stroke}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`)
    .join('');
  const details = shape.details
    .map((d) => `<path d="${d}" fill="none" stroke="${ink.detail}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
  const dots = shape.dots.map((dot) => `<circle cx="${dot.x}" cy="${dot.y}" r="${dot.r}" fill="${ink.detail}"/>`).join('');
  const shine = `<path d="${shape.shine}" fill="none" stroke="${ink.shine}" stroke-width="2.4" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -6 110 110"><defs><linearGradient id="f" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${ink.fillTop}"/><stop offset="1" stop-color="${ink.fillBottom}"/></linearGradient></defs>${parts}${details}${dots}${shine}</svg>`;
}

const urlCache = new Map<string, string>();

function pieceUrl(side: Side, type: PieceSymbol, outline: string | null): string {
  const key = `${side}${type}${outline ?? ''}`;
  const cached = urlCache.get(key);
  if (cached) return cached;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pieceSvg(side, type, outline))}`;
  urlCache.set(key, url);
  return url;
}

export function classicPieceUrl(side: Side, type: PieceSymbol): string {
  return pieceUrl(side, type, null);
}

export function capturedPieceUrl(side: Side, type: PieceSymbol, dark: boolean): string {
  return pieceUrl(side, type, dark && side === 'b' ? '#bdb6ab' : null);
}

export const PIECE_VIEWBOX = '-5 -6 110 110';

export function pieceOutline(type: PieceSymbol): readonly string[] {
  return SHAPES[type].parts;
}
