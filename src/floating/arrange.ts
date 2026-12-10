import type { Participant, ScreenShare } from '../meet/types';
import type { FloatingCall } from './types';

const SMALL_TILES = 3;

export type MainView = { kind: 'person'; person: Participant } | { kind: 'screen'; screen: ScreenShare };

export interface Arrangement {
  main: MainView | null;
  small: Participant[];
  more: number;
}

export function arrange(call: FloatingCall): Arrangement {
  const others = call.people.filter((person) => !person.isMe);
  const me = call.people.find((person) => person.isMe) ?? null;
  const screen = call.screens.find((candidate) => !candidate.isMe && candidate.stream !== null) ?? null;
  const person = screen
    ? null
    : (others.find((candidate) => candidate.id === call.featuredId) ??
      others.find((candidate) => candidate.camOn) ??
      others[0] ??
      me);
  const rank = (candidate: Participant): number => (call.speaking.has(candidate.id) ? 2 : 0) + (candidate.camOn ? 1 : 0);
  const rest = others.filter((candidate) => candidate !== person).sort((a, b) => rank(b) - rank(a));
  const candidates = me && me !== person ? [me, ...rest] : rest;
  const fits = candidates.length <= SMALL_TILES;
  return {
    main: screen ? { kind: 'screen', screen } : person ? { kind: 'person', person } : null,
    small: candidates.slice(0, fits ? SMALL_TILES : SMALL_TILES - 1),
    more: fits ? 0 : candidates.length - (SMALL_TILES - 1),
  };
}

export function showsVideo(person: Participant): boolean {
  const track = person.stream?.getVideoTracks()[0];
  return person.camOn && track !== undefined && track.readyState === 'live' && !track.muted;
}
