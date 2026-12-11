import {
  createTopicStrategy,
  type JoinRoom,
  type JoinRoomConfig,
  type MessageAction,
  type Room,
  type TopicPublishContext,
  type TopicSubscriptionContext,
} from '@trystero-p2p/core';
import { peerBudget } from './budget';
import { healthChanged, trackRoom } from './health';
import { MeshTransport, type MeshPacket } from './mesh';
import type { RoomKeys } from './seal';
import { liveSockets, type Transport } from './transport';
import { WsRelay } from './wsrelay';

export const MESH_ACTION = 'signal-mesh';

const FAST_ANNOUNCE_MS = 8000;
const FAST_ANNOUNCE_JITTER_MS = 2000;
const SLOW_ANNOUNCE_MS = 60000;
const CONNECTED_RELAY_ANNOUNCE_MS = 300000;
const ALONE_ANNOUNCE_MS = 30000;
const ALONE_ANNOUNCE_JITTER_MS = 5000;
const FAST_WINDOW_MS = 120000;
const FAST_AFTER_FAILURE_MS = 90000;
const FIRST_ANNOUNCE_AFTER_FAILURE_MS = 2500;
const RECONNECT_DEBOUNCE_MS = 2000;
const LONG_HIDDEN_MS = 20000;
const MESH_MAX_BYTES = 128 * 1024;
const MESH_WINDOW_BYTES = 4 * 1024 * 1024;
const MESH_WINDOW_MS = 10000;

const CONFIGURED_SIGNAL_URL = String(import.meta.env.VITE_SIGNAL_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
const SIGNAL_URL = /^wss?:\/\/\S+$/.test(CONFIGURED_SIGNAL_URL) ? CONFIGURED_SIGNAL_URL : 'wss://relay.meet.metro.box';

const noop = (): void => undefined;
const fastDelay = () => FAST_ANNOUNCE_MS + Math.random() * FAST_ANNOUNCE_JITTER_MS;
const roomKey = (appId: string, roomId: string) => `${appId}\n${roomId}`;

class RoomSession {
  readonly peers = new Set<string>();
  readonly keys: RoomKeys;
  readonly mesh: MeshTransport;
  relay: WsRelay | null = null;
  transports: Transport[] = [];
  rootTopic: string | null = null;
  detachMesh: (() => void) | null = null;
  private readonly key: string;
  private fastUntil = 0;
  private aloneFastUntil = Date.now() + FAST_WINDOW_MS;
  private fastTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly offs: Array<() => void> = [];
  private disposed = false;

  constructor(appId: string, keys: RoomKeys) {
    this.key = roomKey(appId, keys.joinId);
    this.keys = keys;
    this.mesh = new MeshTransport(this.peers, healthChanged);
    this.offs.push(trackRoom(() => this.stats()));
  }

  bind(room: Room): void {
    sessions.set(this.key, this);
    const leave = room.leave.bind(room);
    room.leave = () => {
      this.dispose();
      return leave();
    };
    this.offs.push(
      room.onPeerJoin(({ peerId }) => {
        this.peers.add(peerId);
        this.mesh.peerJoined(peerId);
        healthChanged();
      }),
      room.onPeerLeave(({ peerId }) => {
        this.peers.delete(peerId);
        this.mesh.peerLeft(peerId);
        if (this.peers.size === 0) this.wake();
        healthChanged();
      }),
      room.onError((error) => {
        if (error.code === 'peer-connect-failed') this.connectFailed();
      }),
    );
  }

  announceDelay(transport: Transport): number {
    if (this.peers.size > 0) return transport.kind === 'ws' ? CONNECTED_RELAY_ANNOUNCE_MS : SLOW_ANNOUNCE_MS;
    return Date.now() < this.aloneFastUntil ? fastDelay() : ALONE_ANNOUNCE_MS + Math.random() * ALONE_ANNOUNCE_JITTER_MS;
  }

  wake(): void {
    this.aloneFastUntil = Math.max(this.aloneFastUntil, Date.now() + FAST_WINDOW_MS);
    this.replayAnnounce();
  }

  replayAnnounce(): void {
    if (this.disposed || !this.rootTopic) return;
    for (const transport of this.transports) transport.replay(this.rootTopic);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (sessions.get(this.key) === this) sessions.delete(this.key);
    if (this.fastTimer) clearTimeout(this.fastTimer);
    this.detachMesh?.();
    this.relay?.close();
    this.mesh.clear();
    this.offs.splice(0).forEach((off) => off());
  }

  private isFast(): boolean {
    return Date.now() < (this.peers.size === 0 ? Math.max(this.aloneFastUntil, this.fastUntil) : this.fastUntil);
  }

  private connectFailed(): void {
    this.fastUntil = Date.now() + FAST_AFTER_FAILURE_MS;
    this.aloneFastUntil = Math.max(this.aloneFastUntil, this.fastUntil);
    healthChanged();
    if (!this.fastTimer) this.scheduleFastAnnounce(FIRST_ANNOUNCE_AFTER_FAILURE_MS);
  }

  private scheduleFastAnnounce(delayMs: number): void {
    this.fastTimer = setTimeout(() => {
      this.fastTimer = null;
      if (this.disposed) return;
      if (Date.now() >= this.fastUntil) {
        healthChanged();
        return;
      }
      if (this.peers.size > 0) this.replayAnnounce();
      this.scheduleFastAnnounce(fastDelay());
    }, delayMs);
  }

  private stats() {
    let meshPeers = 0;
    for (const peerId of this.mesh.linked) if (this.peers.has(peerId)) meshPeers += 1;
    return { peers: this.peers.size, meshPeers, fastAnnounce: this.isFast() };
  }
}

const sessions = new Map<string, RoomSession>();
const sessionByConfig = new WeakMap<object, RoomSession>();
const sessionByRoom = new WeakMap<object, RoomSession>();

const sessionOf = (context: TopicSubscriptionContext | TopicPublishContext) => sessions.get(roomKey(context.appId, context.roomId));

const createStrategy = (): JoinRoom =>
  createTopicStrategy<Transport>({
    steadyAnnounceIntervalMs: SLOW_ANNOUNCE_MS,
    init: (config) => {
      const session = sessionByConfig.get(config);
      if (!session) return [];
      const relay = new WsRelay(SIGNAL_URL, session.keys).start();
      session.relay = relay;
      session.transports = [relay, session.mesh];
      return [relay.whenOpen(), session.mesh];
    },
    subscribeTopic: (transport, topic, onMessage, context) => {
      const session = sessionOf(context);
      if (session && context.kind === 'root') session.rootTopic = topic;
      const handler = (incoming: string, payload: string) => {
        try {
          Promise.resolve(onMessage(incoming, payload)).catch(noop);
        } catch {
          noop();
        }
      };
      return transport.subscribe(topic, handler, context.kind === 'self');
    },
    publishTopic: (transport, topic, message, context) => {
      const session = sessionOf(context);
      const announce = context.kind === 'announce';
      const payload = typeof message === 'string' ? message : JSON.stringify(message);
      const alive = transport.publish(topic, payload, announce);
      if (!announce) return undefined;
      if (!alive) return { stopAnnouncing: true };
      return { nextAnnounceMs: session ? session.announceDelay(transport) : SLOW_ANNOUNCE_MS };
    },
  });

let networkWatched = false;
let lastReconnectAt = 0;
let hiddenAt = 0;

const wakeSockets = () => {
  for (const relay of liveSockets) relay.reconnectNow();
};

function watchNetwork(): void {
  if (networkWatched || typeof window === 'undefined') return;
  networkWatched = true;
  window.addEventListener('online', reconnectSignaling);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reconnectSignaling();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (Date.now() - hiddenAt >= LONG_HIDDEN_MS) reconnectSignaling();
    else wakeSockets();
  });
  (navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener('change', reconnectSignaling);
}

export function reconnectSignaling(): void {
  const now = Date.now();
  if (now - lastReconnectAt < RECONNECT_DEBOUNCE_MS) return;
  lastReconnectAt = now;
  wakeSockets();
  for (const session of sessions.values()) session.wake();
}

export function joinRoom(config: JoinRoomConfig, keys: RoomKeys): Room {
  watchNetwork();
  const session = new RoomSession(config.appId, keys);
  const effective = { ...config };
  sessionByConfig.set(effective, session);
  try {
    const room = createStrategy()(effective, keys.joinId);
    session.bind(room);
    sessionByRoom.set(room, session);
    return room;
  } catch (error) {
    session.dispose();
    throw error;
  }
}

export function attachMesh(room: Room, action?: MessageAction<MeshPacket>): () => void {
  const session = sessionByRoom.get(room);
  if (!session) return noop;
  if (session.detachMesh) return session.detachMesh;
  const channel = action ?? room.makeAction<MeshPacket>(MESH_ACTION);
  const budget = peerBudget(MESH_MAX_BYTES, MESH_WINDOW_BYTES, MESH_WINDOW_MS);
  const offGate = channel.onReceive(budget.allow);
  const unlink = session.mesh.link((packet, targets) => {
    channel.send(packet, { target: targets }).catch(noop);
  });
  const off = channel.onMessage((data, context) => session.mesh.receive(data, context.peerId));
  const detach = () => {
    unlink();
    off();
    offGate();
    if (session.detachMesh === detach) session.detachMesh = null;
  };
  session.detachMesh = detach;
  return detach;
}
