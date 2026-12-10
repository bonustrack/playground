import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { ActivityProps } from './types';

export type GenericActivity = 'poker' | 'misterwhite' | 'chess' | 'bataille';

export interface GenericActivityDefinition {
  name: string;
  detail: string;
  action: string;
  tint: string;
  Component: LazyExoticComponent<ComponentType<ActivityProps>>;
}

export const GENERIC_ACTIVITIES: Record<GenericActivity, GenericActivityDefinition> = {
  poker: {
    name: 'Poker',
    detail: "Texas hold'em, nobody can peek",
    action: 'Play',
    tint: '#1f8a4c',
    Component: lazy(() => import('../poker/Poker')),
  },
  chess: {
    name: 'Chess',
    detail: 'Play a friend or the computer',
    action: 'Play',
    tint: '#8a5a2b',
    Component: lazy(() => import('../chess/Chess')),
  },
  misterwhite: {
    name: 'Mister White',
    detail: 'Word game: spot who is bluffing',
    action: 'Play',
    tint: '#5b5bd6',
    Component: lazy(() => import('../misterwhite/MisterWhite')),
  },
  bataille: {
    name: 'Bataille corse',
    detail: 'Flip, spot the double, slap first',
    action: 'Play',
    tint: '#c2412d',
    Component: lazy(() => import('../bataille/Bataille')),
  },
};

export const GENERIC_ACTIVITY_IDS = Object.keys(GENERIC_ACTIVITIES) as GenericActivity[];

export function isGenericActivity(activity: string | null): activity is GenericActivity {
  return activity !== null && Object.hasOwn(GENERIC_ACTIVITIES, activity);
}
