import { getClockOffset, onClockOffsetChange } from './clock';

export type RelayKind = 'nostr' | 'ws';

export type RelayState = 'connecting' | 'open' | 'waiting' | 'retired';

export interface RelayHealth {
  readonly url: string;
  readonly kind: RelayKind;
  readonly state: RelayState;
  readonly subscribed: boolean;
  readonly lastError: string | null;
  readonly lastErrorAt: number | null;
}

export interface RoomHealth {
  readonly peers: number;
  readonly meshPeers: number;
  readonly fastAnnounce: boolean;
}

export interface SignalingHealth {
  readonly relays: readonly RelayHealth[];
  readonly openRelays: number;
  readonly subscribedRelays: number;
  readonly rooms: number;
  readonly peers: number;
  readonly meshPeers: number;
  readonly fastAnnounce: boolean;
  readonly clockOffsetMs: number;
}

export type RelayRecord = { -readonly [K in keyof RelayHealth]: RelayHealth[K] };

const relays = new Set<RelayRecord>();
const rooms = new Set<() => RoomHealth>();
const listeners = new Set<(health: SignalingHealth) => void>();
let snapshot: SignalingHealth | null = null;
let scheduled = false;

export function healthChanged(): void {
  snapshot = null;
  if (scheduled || listeners.size === 0) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    const current = getSignalingHealth();
    listeners.forEach((listener) => listener(current));
  });
}

export function trackRelay(url: string, kind: RelayKind): RelayRecord {
  const record: RelayRecord = { url, kind, state: 'connecting', subscribed: false, lastError: null, lastErrorAt: null };
  relays.add(record);
  healthChanged();
  return record;
}

export function untrackRelay(record: RelayRecord): void {
  if (relays.delete(record)) healthChanged();
}

export function trackRoom(read: () => RoomHealth): () => void {
  rooms.add(read);
  healthChanged();
  return () => {
    if (rooms.delete(read)) healthChanged();
  };
}

export function getSignalingHealth(): SignalingHealth {
  if (snapshot) return snapshot;
  const list = [...relays].map((record) => ({ ...record }));
  const stats = [...rooms].map((read) => read());
  snapshot = {
    relays: list,
    openRelays: list.filter((relay) => relay.state === 'open').length,
    subscribedRelays: list.filter((relay) => relay.state === 'open' && relay.subscribed).length,
    rooms: stats.length,
    peers: stats.reduce((sum, room) => sum + room.peers, 0),
    meshPeers: stats.reduce((sum, room) => sum + room.meshPeers, 0),
    fastAnnounce: stats.some((room) => room.fastAnnounce),
    clockOffsetMs: getClockOffset(),
  };
  return snapshot;
}

export function subscribeSignalingHealth(listener: (health: SignalingHealth) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

onClockOffsetChange(healthChanged);
