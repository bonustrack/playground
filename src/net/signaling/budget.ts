export interface PeerBudget {
  allow: (context: { peerId: string; byteLength: number }) => boolean;
  forget: (peerId: string) => void;
}

const MAX_TRACKED_PEERS = 512;

export function peerBudget(perMessage: number, perWindow: number, windowMs: number): PeerBudget {
  const spent = new Map<string, { start: number; bytes: number }>();
  return {
    allow: ({ peerId, byteLength }) => {
      if (byteLength > perMessage) return false;
      const now = Date.now();
      const entry = spent.get(peerId);
      if (!entry || now - entry.start > windowMs) {
        spent.delete(peerId);
        spent.set(peerId, { start: now, bytes: byteLength });
        if (spent.size > MAX_TRACKED_PEERS) {
          const oldest = spent.keys().next().value;
          if (oldest !== undefined) spent.delete(oldest);
        }
        return true;
      }
      entry.bytes += byteLength;
      return entry.bytes <= perWindow;
    },
    forget: (peerId) => {
      spent.delete(peerId);
    },
  };
}
