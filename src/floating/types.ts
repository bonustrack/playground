import type { Participant, ScreenShare } from '../meet/types';

export interface FloatingCall {
  scheme: 'light' | 'dark';
  people: Participant[];
  screens: ScreenShare[];
  speaking: ReadonlySet<string>;
  featuredId: string | null;
  activity: string | null;
  avatarImages: Record<string, string>;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onLeave: () => void;
}

export interface FloatingSession {
  mode: 'window' | 'video';
  update: (call: FloatingCall) => void;
  close: () => void;
}

export interface VideoSession extends FloatingSession {
  mode: 'video';
  audio: boolean;
  enter: () => Promise<void>;
}
