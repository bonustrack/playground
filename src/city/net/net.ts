import { MAX_PACKET_CHARS, type CityEvent, type CityJson, type CityPacket } from '../packets';
import type { NetService } from '../core/types';

const EVENT_RATE = 20;
const EVENT_BURST = 40;

export interface NetDriver extends NetService {
  dispose: () => void;
}

export function createNet(options: {
  myId: () => string;
  send: (packet: CityPacket) => void;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
}): NetDriver {
  const handlers = new Map<string, Set<(packet: never) => void>>();
  const buckets = new Map<string, { tokens: number; at: number }>();

  const dispatch = (packet: CityPacket): void => {
    if (packet.id === options.myId()) return;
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
  const unsubscribe = options.subscribe(dispatch);

  const send = (packet: CityPacket): void => {
    if (import.meta.env.DEV && JSON.stringify(packet).length > MAX_PACKET_CHARS) {
      console.warn(`city packet ${packet.t} is too big`, packet);
      return;
    }
    options.send(packet);
  };

  const on = <T extends CityPacket['t']>(type: T, handler: (packet: Extract<CityPacket, { t: T }>) => void): (() => void) => {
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
  };

  return {
    send,
    on,
    emit: (channel, data, to) => {
      const now = performance.now();
      const bucket = buckets.get(channel) ?? { tokens: EVENT_BURST, at: now };
      bucket.tokens = Math.min(EVENT_BURST, bucket.tokens + ((now - bucket.at) / 1000) * EVENT_RATE);
      bucket.at = now;
      buckets.set(channel, bucket);
      if (bucket.tokens < 1) return;
      bucket.tokens -= 1;
      const packet: CityEvent = { t: 'ev', id: options.myId(), ch: channel, d: (data ?? null) as CityJson, ...(to ? { to } : {}) };
      if (JSON.stringify(packet).length > MAX_PACKET_CHARS) {
        if (import.meta.env.DEV) console.warn(`city event ${channel} is too big`);
        return;
      }
      options.send(packet);
    },
    onEvent: (channel, guard, handler) =>
      on('ev', (packet) => {
        if (packet.ch !== channel || (packet.to !== undefined && packet.to !== options.myId())) return;
        if (guard(packet.d)) handler(packet.d, packet.id);
      }),
    dispose: unsubscribe,
  };
}
