import { pointInRect, type Point, type WorldRect } from '../camera';
import type { RemotePeer } from '../presence';

export interface LiveCursor {
  world: Point;
  visible: boolean;
}

export interface LivePeers {
  peers: () => RemotePeer[];
  cursor: () => LiveCursor;
  setPeers: (next: RemotePeer[]) => void;
  setCursor: (next: LiveCursor) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createLivePeers(): LivePeers {
  let peers: RemotePeer[] = [];
  let cursor: LiveCursor = { world: { x: 0, y: 0 }, visible: true };
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  return {
    peers: () => peers,
    cursor: () => cursor,
    setPeers: (next) => {
      peers = next;
      notify();
    },
    setCursor: (next) => {
      cursor = next;
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function sameRosterEntry(a: RemotePeer, b: RemotePeer): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.color === b.color &&
    a.avatar === b.avatar &&
    a.note === b.note &&
    a.hand === b.hand &&
    a.activity === b.activity &&
    a.canTranscribe === b.canTranscribe &&
    a.transcribeMe === b.transcribeMe &&
    a.lobby === b.lobby &&
    a.transport === b.transport
  );
}

export function sameRoster(a: readonly RemotePeer[], b: readonly RemotePeer[]): boolean {
  return a.length === b.length && a.every((peer, index) => {
    const other = b[index];
    return other !== undefined && sameRosterEntry(peer, other);
  });
}

export function peersSeeing(peers: readonly RemotePeer[], view: WorldRect): string {
  return peers
    .filter((peer) => peer.visible && pointInRect(peer, view))
    .map((peer) => peer.id)
    .join(' ');
}

export function peersSeeingCursor(peers: readonly RemotePeer[], cursor: LiveCursor): string {
  if (!cursor.visible) return '';
  return peers
    .filter((peer) => pointInRect(cursor.world, peer.viewport))
    .map((peer) => peer.id)
    .join(' ');
}

export function pickPeers(peers: RemotePeer[], ids: string): RemotePeer[] {
  if (!ids) return [];
  const wanted = new Set(ids.split(' '));
  return peers.filter((peer) => wanted.has(peer.id));
}

export function viewOf(peers: readonly RemotePeer[], id: string | null): string {
  const peer = id ? peers.find((candidate) => candidate.id === id) : undefined;
  if (!peer) return '';
  const { x, y, width, height } = peer.viewport;
  return `${x} ${y} ${width} ${height}`;
}

export function parseView(view: string): WorldRect {
  const [x = 0, y = 0, width = 0, height = 0] = view.split(' ').map(Number);
  return { x, y, width, height };
}
