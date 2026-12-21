import { translate } from '../language';
import type { Activity } from '../presence';

export interface Participant {
  id: string;
  name: string;
  color: string;
  avatar: string;
  isMe: boolean;
  stream: MediaStream | null;
  camOn: boolean;
  micOn: boolean;
  hand: boolean;
  activity: Activity | null;
}

export interface ScreenShare {
  id: string;
  ownerName: string;
  isMe: boolean;
  stream: MediaStream | null;
}

export type SidePanelView = 'activities' | 'chat' | 'effects' | 'people' | 'transcript';

export const ACTIVITY_NAMES: Record<Activity, string> = {
  playground: 'Playground',
  get race() { return translate('Obstacle race'); },
  get watch() { return translate('Watch together'); },
  city: 'Sunset City',
  poker: 'Poker',
  get chess() { return translate('Chess'); },
  get fourrow() { return translate('Four in a Row'); },
  backgammon: 'Backgammon',
  misterwhite: 'Mister White',
  bataille: 'Bataille corse',
  president: 'Président',
  coinche: 'La Coinche',
  croquis: 'Croquis',
  piste: 'Fausse piste',
  petanque: 'La Pétanque',
  get files() { return translate('File explorer'); },
};
