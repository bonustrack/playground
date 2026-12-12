import type { ComponentType } from 'react';
import backgammonArt from 'virtual:public-sizes/backgammon';
import woodArt from 'virtual:public-sizes/chess/wood';
import coincheArt from 'virtual:public-sizes/coinche/hero.webp';
import croquisArt from 'virtual:public-sizes/croquis/hero.webp';
import fourrowArt from 'virtual:public-sizes/fourrow/hero.webp';
import misterWhiteArt from 'virtual:public-sizes/misterwhite/hero.webp';
import petanqueArt from 'virtual:public-sizes/petanque/hero.webp';
import pisteArt from 'virtual:public-sizes/piste/hero.webp';
import pokerArt from 'virtual:public-sizes/poker/table.webp';
import presidentArt from 'virtual:public-sizes/president/hero.webp';
import { lazyChunk } from '../loading/chunks';
import type { ActivityProps } from './types';

export type GenericActivity = 'poker' | 'misterwhite' | 'chess' | 'fourrow' | 'backgammon' | 'bataille' | 'president' | 'coinche' | 'croquis' | 'piste' | 'petanque' | 'files';

export interface GenericActivityDefinition {
  name: string;
  detail: string;
  action: string;
  players: string;
  tint: string;
  busy?: string;
  chunk: string;
  Component: ComponentType<ActivityProps>;
}

const code = (
  chunk: string,
  load: () => Promise<{ default: ComponentType<ActivityProps> }>,
  art: Readonly<Record<string, number>> = {},
): Pick<GenericActivityDefinition, 'chunk' | 'Component'> => ({ chunk, Component: lazyChunk(chunk, load, { art }) });

export const GENERIC_ACTIVITIES: Record<GenericActivity, GenericActivityDefinition> = {
  poker: {
    name: 'Poker',
    detail: "Texas hold'em, nobody can peek",
    action: 'Play',
    players: '1–9',
    tint: '#1f8a4c',
    ...code('poker/Poker', () => import('../poker/Poker'), pokerArt),
  },
  chess: {
    name: 'Chess',
    detail: 'Play a friend or the computer',
    action: 'Play',
    players: '1–2',
    tint: '#8a5a2b',
    ...code('chess/Chess', () => import('../chess/Chess')),
  },
  fourrow: {
    name: 'Four in a Row',
    detail: 'Drop discs, line up four to win',
    action: 'Play',
    players: '1–2',
    tint: '#a8642a',
    ...code('fourrow/FourRow', () => import('../fourrow/FourRow'), { ...fourrowArt, ...woodArt }),
  },
  backgammon: {
    name: 'Backgammon',
    detail: 'Race home, hit, double the stakes',
    action: 'Play',
    players: '1–2',
    tint: '#7c2420',
    ...code('backgammon/Backgammon', () => import('../backgammon/Backgammon'), backgammonArt),
  },
  misterwhite: {
    name: 'Mister White',
    detail: 'Word game: spot who is bluffing',
    action: 'Play',
    players: '3–20',
    tint: '#5b5bd6',
    ...code('misterwhite/MisterWhite', () => import('../misterwhite/MisterWhite'), misterWhiteArt),
  },
  bataille: {
    name: 'Bataille corse',
    detail: 'Flip, spot the double, slap first',
    action: 'Play',
    players: '1–8',
    tint: '#c2412d',
    ...code('bataille/Bataille', () => import('../bataille/Bataille'), pokerArt),
  },
  president: {
    name: 'Président',
    detail: 'French card game: get rid of your cards first',
    action: 'Play',
    players: '1–8',
    tint: '#b8860b',
    ...code('president/President', () => import('../president/President'), presidentArt),
  },
  coinche: {
    name: 'La Coinche',
    detail: 'French team card game: bid, trump, take tricks',
    action: 'Play',
    players: '1–4',
    tint: '#0f7a5c',
    ...code('coinche/Coinche', () => import('../coinche/Coinche'), coincheArt),
  },
  croquis: {
    name: 'Croquis',
    detail: 'Draw a secret word, everyone guesses',
    action: 'Play',
    players: '2–12',
    tint: '#e8590c',
    ...code('croquis/Croquis', () => import('../croquis/Croquis'), croquisArt),
  },
  piste: {
    name: 'Fausse piste',
    detail: 'Picture cards: spot the bluffer',
    action: 'Play',
    players: '3–8',
    tint: '#0e7490',
    ...code('piste/Piste', () => import('../piste/Piste'), pisteArt),
  },
  petanque: {
    name: 'La Pétanque',
    detail: 'Point or shoot on a sunny gravel court',
    action: 'Play',
    players: '1–6',
    tint: '#b7792f',
    ...code('petanque/Petanque', () => import('../petanque/Petanque'), petanqueArt),
  },
  files: {
    name: 'File explorer',
    detail: "Browse and share the room's files",
    action: 'Open',
    players: '1+',
    tint: '#2f6fde',
    busy: 'browsing',
    ...code('files/Explorer', () => import('../files/Explorer')),
  },
};

export const GENERIC_ACTIVITY_IDS = Object.keys(GENERIC_ACTIVITIES) as GenericActivity[];

export function isGenericActivity(activity: string | null): activity is GenericActivity {
  return activity !== null && Object.hasOwn(GENERIC_ACTIVITIES, activity);
}
