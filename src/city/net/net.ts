import { isCityPacket, MAX_PACKET_CHARS, PROTOCOL, type CityPacket, type CityPacketType, type Outgoing } from '../packets';

interface Bucket {
  tokens: number;
  at: number;
}

const LIMITS: Record<CityPacketType, readonly [number, number]> = {
  lobby: [4, 8],
  cfg: [2, 4],
  go: [2, 4],
  sync: [8, 12],
  st: [30, 40],
  hit: [20, 30],
  die: [3, 6],
  spawn: [3, 6],
  bye: [2, 4],
};

export interface NetStats {
  sent: number;
  received: number;
  dropped: number;
  bytesOut: number;
  bytesIn: number;
}

export interface Net {
  readonly myId: string;
  readonly epoch: number;
  send: (packet: Outgoing) => boolean;
  on: <T extends CityPacketType>(type: T, handler: (packet: Extract<CityPacket, { t: T }>) => void) => () => void;
  onEpoch: (handler: (id: string) => void) => () => void;
  forget: (id: string) => void;
  stats: () => NetStats;
  dispose: () => void;
}

export function createNet(options: {
  myId: string;
  ownsBot: (sender: string, bot: string, match: string) => boolean;
  send: (packet: CityPacket) => void;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
}): Net {
  const epoch = (Math.random() * 4_294_967_295) >>> 0;
  const handlers = new Map<string, Set<(packet: never) => void>>();
  const epochHandlers = new Set<(id: string) => void>();
  const seen = new Map<string, { e: number; n: number }>();
  const inbound = new Map<string, Bucket>();
  const outbound = new Map<string, Bucket>();
  const stats: NetStats = { sent: 0, received: 0, dropped: 0, bytesOut: 0, bytesIn: 0 };
  let sequence = 0;
  let disposed = false;

  const take = (buckets: Map<string, Bucket>, key: string, type: CityPacketType): boolean => {
    const [rate, burst] = LIMITS[type];
    const now = performance.now();
    const bucket = buckets.get(key) ?? { tokens: burst, at: now };
    bucket.tokens = Math.min(burst, bucket.tokens + ((now - bucket.at) / 1000) * rate);
    bucket.at = now;
    buckets.set(key, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  };

  const receive = (packet: CityPacket): void => {
    if (disposed || packet.id === options.myId) return;
    if (!isCityPacket(packet)) {
      stats.dropped += 1;
      return;
    }
    const bot = 'bot' in packet ? packet.bot : undefined;
    if (bot && (!('m' in packet) || !options.ownsBot(packet.id, bot, packet.m))) {
      stats.dropped += 1;
      return;
    }
    const last = seen.get(packet.id);
    if (last && last.e === packet.e && packet.n <= last.n) {
      stats.dropped += 1;
      return;
    }
    if (!take(inbound, `${packet.id}:${bot ?? ''}:${packet.t}`, packet.t)) {
      stats.dropped += 1;
      return;
    }
    const fresh = last !== undefined && last.e !== packet.e;
    seen.set(packet.id, { e: packet.e, n: packet.n });
    stats.received += 1;
    if (import.meta.env.DEV) stats.bytesIn += JSON.stringify(packet).length;
    if (fresh) for (const handler of [...epochHandlers]) handler(packet.id);
    const set = handlers.get(packet.t);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        (handler as (value: CityPacket) => void)(packet);
      } catch (error) {
        console.error(`city packet ${packet.t} failed`, error);
      }
    }
  };
  const unsubscribe = options.subscribe(receive);

  return {
    myId: options.myId,
    epoch,
    send: (packet) => {
      const actor = 'bot' in packet ? packet.bot : undefined;
      if (disposed || !take(outbound, `${actor ?? ''}:${packet.t}`, packet.t)) return false;
      sequence += 1;
      const full = { ...packet, v: PROTOCOL, id: options.myId, e: epoch, n: sequence } as CityPacket;
      const size = JSON.stringify(full).length;
      if (size > MAX_PACKET_CHARS) {
        if (import.meta.env.DEV) console.warn(`city packet ${packet.t} is too big`, size);
        return false;
      }
      stats.sent += 1;
      stats.bytesOut += size;
      options.send(full);
      return true;
    },
    on: (type, handler) => {
      let set = handlers.get(type);
      if (!set) {
        set = new Set();
        handlers.set(type, set);
      }
      const entry = handler as (packet: never) => void;
      set.add(entry);
      return () => {
        set.delete(entry);
      };
    },
    onEpoch: (handler) => {
      epochHandlers.add(handler);
      return () => {
        epochHandlers.delete(handler);
      };
    },
    forget: (id) => {
      seen.delete(id);
      for (const key of [...inbound.keys()]) if (key.startsWith(`${id}:`)) inbound.delete(key);
    },
    stats: () => ({ ...stats }),
    dispose: () => {
      disposed = true;
      unsubscribe();
      handlers.clear();
      epochHandlers.clear();
    },
  };
}
