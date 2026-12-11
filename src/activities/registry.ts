import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { ActivityProps } from './types';

export type GenericActivity = 'poker' | 'misterwhite' | 'chess' | 'bataille' | 'president' | 'coinche' | 'croquis' | 'piste' | 'files';

export interface GenericActivityDefinition {
  name: string;
  detail: string;
  action: string;
  players: string;
  tint: string;
  busy?: string;
  Component: LazyExoticComponent<ComponentType<ActivityProps>>;
}

export const GENERIC_ACTIVITIES: Record<GenericActivity, GenericActivityDefinition> = {
  poker: {
    name: 'Poker',
    detail: "Texas hold'em, nobody can peek",
    action: 'Play',
    players: '2–9',
    tint: '#1f8a4c',
    Component: lazy(() => import('../poker/Poker')),
  },
  chess: {
    name: 'Chess',
    detail: 'Play a friend or the computer',
    action: 'Play',
    players: '1–2',
    tint: '#8a5a2b',
    Component: lazy(() => import('../chess/Chess')),
  },
  misterwhite: {
    name: 'Mister White',
    detail: 'Word game: spot who is bluffing',
    action: 'Play',
    players: '3–20',
    tint: '#5b5bd6',
    Component: lazy(() => import('../misterwhite/MisterWhite')),
  },
  bataille: {
    name: 'Bataille corse',
    detail: 'Flip, spot the double, slap first',
    action: 'Play',
    players: '1–8',
    tint: '#c2412d',
    Component: lazy(() => import('../bataille/Bataille')),
  },
  president: {
    name: 'Président',
    detail: 'French card game: get rid of your cards first',
    action: 'Play',
    players: '1–8',
    tint: '#b8860b',
    Component: lazy(() => import('../president/President')),
  },
  coinche: {
    name: 'La Coinche',
    detail: 'French team card game: bid, trump, take tricks',
    action: 'Play',
    players: '1–4',
    tint: '#0f7a5c',
    Component: lazy(() => import('../coinche/Coinche')),
  },
  croquis: {
    name: 'Croquis',
    detail: 'Draw a secret word, everyone guesses',
    action: 'Play',
    players: '2–12',
    tint: '#e8590c',
    Component: lazy(() => import('../croquis/Croquis')),
  },
  piste: {
    name: 'Fausse piste',
    detail: 'Picture cards: spot the bluffer',
    action: 'Play',
    players: '3–8',
    tint: '#0e7490',
    Component: lazy(() => import('../piste/Piste')),
  },
  files: {
    name: 'File explorer',
    detail: "Browse and share the room's files",
    action: 'Open',
    players: '1+',
    tint: '#2f6fde',
    busy: 'browsing',
    Component: lazy(() => import('../files/Explorer')),
  },
};

export const GENERIC_ACTIVITY_IDS = Object.keys(GENERIC_ACTIVITIES) as GenericActivity[];

export function isGenericActivity(activity: string | null): activity is GenericActivity {
  return activity !== null && Object.hasOwn(GENERIC_ACTIVITIES, activity);
}
