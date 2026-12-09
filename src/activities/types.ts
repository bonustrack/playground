import type { JsonValue } from '../board';
import type { Participant } from '../meet/types';

export type { JsonValue };

export interface ActivityProps {
  ns: string;
  roomId: string;
  me: Participant;
  people: Participant[];
  state: Readonly<Record<string, JsonValue>>;
  setState: (key: string, value: JsonValue) => void;
  send: (body: JsonValue, to?: string) => void;
  subscribe: (listener: (body: JsonValue, from: string) => void) => () => void;
  scheme: 'light' | 'dark';
  compact: boolean;
  onLeave: () => void;
}
