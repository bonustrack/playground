import { translate } from '../language';
import { useSyncExternalStore } from 'react';
import { warm } from '../loading/progress';
import { classicPieceUrl } from './pieces';
import type { PieceSymbol, Side } from './rules';

export type BoardThemeId = 'green' | 'brown' | 'blue' | 'wood';
export type PieceSetId = 'classic' | 'real';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  highlight: string;
  texture: { light: string; dark: string } | null;
}

export const BOARD_THEMES: readonly BoardTheme[] = [
  { id: 'green', get name() { return translate('Green'); }, light: '#ebecd0', dark: '#739552', highlight: 'rgba(255, 255, 51, 0.5)', texture: null },
  { id: 'brown', get name() { return translate('Brown'); }, light: '#f0d9b5', dark: '#b58863', highlight: 'rgba(255, 238, 40, 0.42)', texture: null },
  { id: 'blue', get name() { return translate('Blue'); }, light: '#dee3e6', dark: '#8ca2ad', highlight: 'rgba(160, 220, 60, 0.5)', texture: null },
  {
    id: 'wood',
    get name() { return translate('Wood'); },
    light: '#e8c99b',
    dark: '#6e3d22',
    highlight: 'rgba(255, 190, 70, 0.5)',
    texture: { light: './chess/wood/maple.jpg', dark: './chess/wood/walnut.jpg' },
  },
];

export interface PieceSet {
  id: PieceSetId;
  name: string;
  tall: boolean;
  scale: number;
  overhang: number;
  url: (side: Side, type: PieceSymbol) => string;
}

export const PIECE_SETS: readonly PieceSet[] = [
  { id: 'classic', get name() { return translate('Classic'); }, tall: false, scale: 1, overhang: 0, url: classicPieceUrl },
  { id: 'real', get name() { return translate('Boxwood'); }, tall: true, scale: 0.88, overhang: 0.34, url: (side, type) => `./chess/real/${side}${type}.webp` },
];

export interface ChessSettings {
  board: BoardThemeId;
  pieces: PieceSetId;
  sound: boolean;
  coords: boolean;
  legal: boolean;
  premoves: boolean;
  autoQueen: boolean;
}

const STORAGE_KEY = 'playground.chess.settings';
const DEFAULT_SETTINGS: ChessSettings = {
  board: 'green',
  pieces: 'classic',
  sound: true,
  coords: true,
  legal: true,
  premoves: true,
  autoQueen: false,
};

function load(): ChessSettings {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
    const stored = raw as Record<string, unknown>;
    const flag = (key: keyof ChessSettings): boolean =>
      typeof stored[key] === 'boolean' ? (stored[key] as boolean) : (DEFAULT_SETTINGS[key] as boolean);
    return {
      board: BOARD_THEMES.some((theme) => theme.id === stored.board) ? (stored.board as BoardThemeId) : DEFAULT_SETTINGS.board,
      pieces: PIECE_SETS.some((set) => set.id === stored.pieces) ? (stored.pieces as PieceSetId) : DEFAULT_SETTINGS.pieces,
      sound: flag('sound'),
      coords: flag('coords'),
      legal: flag('legal'),
      premoves: flag('premoves'),
      autoQueen: flag('autoQueen'),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let settings = load();
const listeners = new Set<() => void>();

export function updateSettings(patch: Partial<ChessSettings>): void {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    return;
  } finally {
    for (const listener of listeners) listener();
  }
}

export function currentSettings(): ChessSettings {
  return settings;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChessSettings(): ChessSettings {
  return useSyncExternalStore(subscribe, () => settings);
}

export function boardTheme(id: BoardThemeId): BoardTheme {
  return BOARD_THEMES.find((theme) => theme.id === id) ?? (BOARD_THEMES[0] as BoardTheme);
}

export function pieceSet(id: PieceSetId): PieceSet {
  return PIECE_SETS.find((set) => set.id === id) ?? (PIECE_SETS[0] as PieceSet);
}

const loaded = new Map<string, Promise<void>>();

export const ART_TASK = 'chess-art';

export function preloadImages(urls: readonly string[]): Promise<void> {
  const key = urls.join('|');
  const known = loaded.get(key);
  if (known) return known;
  const promise = Promise.all(
    urls.map((url) =>
      warm(ART_TASK, url)
        .catch(() => undefined)
        .then(
          () =>
            new Promise<void>((resolve) => {
              const image = new Image();
              image.onload = () => {
                resolve();
              };
              image.onerror = () => {
                resolve();
              };
              image.src = url;
            }),
        ),
    ),
  ).then(() => undefined);
  loaded.set(key, promise);
  return promise;
}

const ALL_PIECES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

export function assetsFor(board: BoardTheme, set: PieceSet): string[] {
  const urls: string[] = [];
  if (board.texture) urls.push(board.texture.light, board.texture.dark);
  if (set.id !== 'classic') for (const side of ['w', 'b'] as const) for (const type of ALL_PIECES) urls.push(set.url(side, type));
  return urls;
}
