import { faker } from '@faker-js/faker/locale/en';
import { getRelaySockets, joinRoom, type MessageAction, type RequestAction, type Room } from 'trystero';
import {
  AVATAR_SEED,
  createBoard,
  CUSTOM_AVATAR_ID,
  HEX_COLOR,
  isAppNamespace,
  isAppRecord,
  isAvatarRef,
  MAX_CHAT_TEXT_LENGTH,
  MAX_TRANSCRIPT_TEXT_LENGTH,
  type AppRecord,
  type BoardDelta,
  type CanvasItem,
  type CardItem,
  type ChatMessage,
  type Deal,
  type RaceFinish,
  type RaceRecord,
  type RoomLook,
  type Stroke,
  type TranscriptLine,
  type TranscriptState,
  type JsonValue,
  timerRemainingNow,
  videoPositionNow,
} from './board';
import type { WorldRect } from './camera';
import { CARD_COUNT } from './cardCrypto';
import { cardsOfDeck, createDeckEngine, type DeckView } from './deckEngine';
import { isCityPacket, type CityPacket } from './city/packets';
import { isBeanPacket, type BeanPacket } from './race/bean';
import { createRollEngine, type RollView } from './rollEngine';
import { isKnownEmoji } from './emoji';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  DECK_SLOT_HEIGHT,
  DECK_SLOT_MARGIN,
  DECK_SLOT_WIDTH,
  isOnPile,
  MAX_ASSET_BYTES,
  type ItemPatch,
  type PreparedImage,
} from './items';

export const CURSOR_COLORS = ['#EB6834', '#7F3BF5', '#2E8540', '#1D64E8', '#DB2777', '#D97706', '#0891B2', '#4F46E5'] as const;

const APP_ID = 'playground-v3';
const PROFILE_STORAGE_KEY = 'playground.profile';
const OLD_PROFILE_STORAGE_KEY = 'keta.profile.v4';
const RANDOM_ROOM_ID_LENGTH = 10;
const ROOM_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const BROADCAST_THROTTLE_MS = 28;
const CAMERA_THROTTLE_MS = 32;
const BOARD_BROADCAST_THROTTLE_MS = 60;
const ASSET_REQUEST_TIMEOUT_MS = 30000;
const ASSET_UNAVAILABLE_GRACE_MS = 1500;
const MAX_PROFILE_NAME_LENGTH = 24;
export const MAX_CURSOR_NOTE_LENGTH = 80;
const AVATAR_IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_IMAGE_LENGTH = 80000;
const MAX_KNOWN_AVATAR_IMAGES = 64;
const MAX_LOCKERS = 16;
const DUPLICATE_OFFSET = 24;
const ROLL_COMMIT_PATIENCE_MS = 2500;
const RACE_COUNTDOWN_MS = 3500;
const SCREEN_TILE_SUFFIX = '-screen';
const PILE_SPREAD = 0.25;
const HEARTBEAT_INTERVAL_MS = 3500;
const PEER_STALE_MS = 14000;
const SWEEP_INTERVAL_MS = 3000;

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface UserProfile {
  id: string;
  name: string;
  color: string;
  avatar: string;
  avatarImage?: string;
}

export interface AvatarImage {
  id: string;
  image: string;
}

export interface CursorPacket {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
  pressed: boolean;
  viewport: WorldRect;
  seq: number;
  sessionAgeMs?: number;
  avatar?: string;
  note?: string;
  hand?: boolean;
  activity?: Activity;
  stt?: boolean;
  nostt?: boolean;
  lobby?: boolean;
}

export type Activity = 'playground' | 'race' | 'watch' | 'city' | 'poker' | 'misterwhite' | 'chess';

const ACTIVITIES = new Set<string>(['playground', 'race', 'watch', 'city', 'poker', 'misterwhite', 'chess']);

export interface AppMessage {
  ns: string;
  mid: string;
  from: string;
  to?: string;
  body: JsonValue;
}

const MAX_APP_MESSAGE_CHARS = 64_000;
const SEEN_APP_MESSAGES = 1000;

function isAppMessage(value: unknown): value is AppMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  if (typeof m.ns !== 'string' || !isAppNamespace(m.ns) || typeof m.mid !== 'string' || m.mid.length > 64) return false;
  if (typeof m.from !== 'string' || m.from.length > 64 || (m.to !== undefined && (typeof m.to !== 'string' || m.to.length > 64))) return false;
  try {
    return (JSON.stringify(m.body ?? null)?.length ?? 0) <= MAX_APP_MESSAGE_CHARS;
  } catch {
    return false;
  }
}

export interface Caption {
  speakerId: string;
  name: string;
  text: string;
}

function isCaption(value: unknown): value is Caption {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.speakerId === 'string' &&
    c.speakerId.length <= 64 &&
    typeof c.name === 'string' &&
    c.name.length <= 28 &&
    typeof c.text === 'string' &&
    c.text.length <= MAX_TRANSCRIPT_TEXT_LENGTH
  );
}

export type ReactionKind = 'wave' | 'confetti';

export interface Reaction {
  emoji: string;
  x: number;
  y: number;
  kind?: ReactionKind;
  name?: string;
}

export type ItemContent =
  | { kind: 'sticker'; emoji: string }
  | { kind: 'text'; text: string; color: string }
  | { kind: 'video'; videoId: string; position: number; stage?: boolean }
  | { kind: 'die' }
  | { kind: 'coin' }
  | { kind: 'spinner'; entries: string[] }
  | { kind: 'timer'; duration: number };

export interface ItemPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CameraTileState {
  id: string;
  name: string;
  color: string;
  avatar?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  micEnabled: boolean;
  camEnabled: boolean;
  active: boolean;
  seq: number;
  screen?: boolean;
}

export interface RemotePeer {
  id: string;
  name: string;
  color: string;
  avatar: string;
  note: string;
  hand: boolean;
  activity: Activity | null;
  canTranscribe: boolean;
  transcribeMe: boolean;
  lobby: boolean;
  x: number;
  y: number;
  visible: boolean;
  pressed: boolean;
  viewport: WorldRect;
  lastSeq: number;
  lastSeen: number;
  transport: 'webrtc' | 'local';
}

export interface RemoteCameraTile extends CameraTileState {
  lastSeen: number;
}

export interface PresenceStatus {
  phase: 'connecting' | 'ready';
  webrtcPeers: number;
  openRelays: number;
}

interface LocalChannelMessage {
  type: 'cursor' | 'camera' | 'board' | 'reaction' | 'avatar' | 'bean' | 'city' | 'app' | 'caption' | 'assetRequest' | 'asset' | 'bye' | 'hello';
  app?: AppMessage;
  bean?: BeanPacket;
  city?: CityPacket;
  caption?: Caption;
  avatarImage?: AvatarImage;
  packet?: CursorPacket;
  camera?: CameraTileState;
  board?: BoardDelta;
  reaction?: Reaction;
  assetId?: string;
  bytes?: ArrayBuffer;
  to?: string;
  id?: string;
}

interface StoredAsset {
  bytes: ArrayBuffer;
  url: string;
}

interface StreamMetadata {
  sessionId?: string;
  screen?: boolean;
}

function randomColor(): string {
  const index = Math.floor(Math.random() * CURSOR_COLORS.length);
  return CURSOR_COLORS[index] ?? CURSOR_COLORS[0];
}

export function generateRandomName(): string {
  return faker.person.firstName();
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `peer-${Math.random().toString(36).slice(2, 11)}-${Date.now().toString(36)}`;
}

export function generateAvatar(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return `0x${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function readStoredProfile(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(PROFILE_STORAGE_KEY) ?? localStorage.getItem(OLD_PROFILE_STORAGE_KEY) ?? 'null',
    );
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function isAvatarImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_AVATAR_IMAGE_LENGTH && AVATAR_IMAGE_DATA_URL.test(value);
}

function isValidAvatarImage(value: unknown): value is AvatarImage {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  return typeof a.id === 'string' && CUSTOM_AVATAR_ID.test(a.id) && isAvatarImageDataUrl(a.image);
}

export function loadOrCreateProfile(): UserProfile {
  const stored = readStoredProfile();
  const storedName = typeof stored.name === 'string' ? stored.name.trim().slice(0, MAX_PROFILE_NAME_LENGTH) : '';
  const storedUpload = isValidAvatarImage({ id: stored.avatar, image: stored.avatarImage });
  const profile: UserProfile = {
    id: createId(),
    name: storedName || generateRandomName(),
    color: typeof stored.color === 'string' && HEX_COLOR.test(stored.color) ? stored.color : randomColor(),
    avatar: typeof stored.avatar === 'string' && (storedUpload || AVATAR_SEED.test(stored.avatar)) ? stored.avatar : generateAvatar(),
    avatarImage: storedUpload && typeof stored.avatarImage === 'string' ? stored.avatarImage : undefined,
  };
  saveProfile(profile);
  return profile;
}

export function saveProfile(profile: UserProfile): void {
  try {
    const { name, color, avatar, avatarImage } = profile;
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ name, color, avatar, avatarImage }));
  } catch {
    return;
  }
}

function createRandomRoomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_ROOM_ID_LENGTH));
  return [...bytes].map((byte) => ROOM_ID_ALPHABET[byte % ROOM_ID_ALPHABET.length]).join('');
}

export function normalizeRoomId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || createRandomRoomId();
}

function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function readRoomFromUrl(): string {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash.startsWith('/')) return normalizeRoomId(decodeSegment(hash.split('/')[1] ?? ''));
  if (hash) {
    const hashParams = new URLSearchParams(hash);
    const fromHashParam = hashParams.get('room');
    if (fromHashParam) return normalizeRoomId(fromHashParam);
    if (!hash.includes('=')) return normalizeRoomId(decodeSegment(hash));
  }
  const searchParams = new URLSearchParams(window.location.search);
  const fromQuery = searchParams.get('room');
  if (fromQuery) return normalizeRoomId(fromQuery);
  return createRandomRoomId();
}

export function buildRoomUrl(roomId: string): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  url.hash = `/${normalizeRoomId(roomId)}`;
  return url.toString();
}

export function writeRoomToUrl(roomId: string, mode: 'push' | 'replace'): void {
  const nextUrl = buildRoomUrl(roomId);
  if (nextUrl === window.location.href) return;
  if (mode === 'push') window.history.pushState(null, '', nextUrl);
  else window.history.replaceState(null, '', nextUrl);
}

export interface LocalCameraInput {
  x: number;
  y: number;
  width: number;
  height: number;
  micEnabled: boolean;
  camEnabled: boolean;
  active: boolean;
}

export interface PresenceSession {
  sessionId: string;
  join: () => void;
  sendApp: (ns: string, body: JsonValue, to?: string) => void;
  setAppState: (ns: string, key: string, value: JsonValue) => void;
  updateCursor: (x: number, y: number, visible: boolean, pressed: boolean) => void;
  updateViewport: (viewport: WorldRect) => void;
  updateProfile: (profile: UserProfile) => void;
  updateCameraTile: (tile: LocalCameraInput | null) => void;
  setLocalStream: (stream: MediaStream | null) => void;
  updateCursorNote: (note: string) => void;
  setHandRaised: (raised: boolean) => void;
  setActivity: (next: Activity | null) => void;
  setCanTranscribe: (able: boolean) => void;
  setTranscribeMe: (allowed: boolean) => void;
  setTranscriptOn: (on: boolean) => void;
  addTranscriptLine: (line: { speakerId: string; name: string; color: string; text: string; at: number }) => void;
  sendCaption: (caption: Caption) => void;
  updateScreenTile: (tile: LocalCameraInput | null) => void;
  setScreenStream: (stream: MediaStream | null) => void;
  sendReaction: (emoji: string, x: number, y: number, kind?: ReactionKind) => void;
  rollItem: (itemId: string) => void;
  setTimer: (itemId: string, time: { running?: boolean; remaining?: number; duration?: number }) => void;
  queueVideo: (itemId: string, videoId: string) => void;
  unqueueVideo: (itemId: string, index: number) => void;
  playNextVideo: (itemId: string, afterVideoId: string) => void;
  setRoomLook: (look: Partial<Pick<RoomLook, 'theme' | 'party' | 'banner'>>) => void;
  openRace: () => void;
  startRace: () => void;
  finishRace: (timeMs: number, color: string) => void;
  sendBean: (packet: BeanPacket) => void;
  sendCity: (packet: CityPacket) => void;
  sendChatMessage: (text: string) => void;
  addItem: (content: ItemContent, placement: ItemPlacement) => string;
  addImage: (image: PreparedImage, placement: ItemPlacement) => string;
  updateItem: (itemId: string, patch: ItemPatch) => void;
  raiseItem: (itemId: string) => void;
  setVideoPlayback: (itemId: string, playing: boolean, position: number) => void;
  removeItem: (itemId: string) => void;
  duplicateItem: (itemId: string) => string | null;
  sendItemToBack: (itemId: string) => void;
  addDeck: (x: number, y: number) => string;
  shuffleDeck: (deckId: string) => void;
  dealRound: (deckId: string) => void;
  removeDeck: (deckId: string) => void;
  moveDeck: (deckId: string, x: number, y: number) => void;
  drawStroke: (stroke: Omit<Stroke, 'authorId'>) => void;
  eraseStrokes: (strokeIds: string[]) => void;
  undoMyLastStroke: () => void;
  destroy: () => void;
}

interface PresenceOptions {
  roomId: string;
  lobby: boolean;
  profile: UserProfile;
  initialViewport: WorldRect;
  onPeersChange: (peers: RemotePeer[]) => void;
  onPeerJoinedAfterMe: () => void;
  onPeerLeft: () => void;
  onCamerasChange: (cameras: RemoteCameraTile[]) => void;
  onRemoteStreamsChange: (streams: Record<string, MediaStream>) => void;
  onStatusChange: (status: PresenceStatus) => void;
  onMessagesChange: (messages: ChatMessage[]) => void;
  onStrokesChange: (strokes: Stroke[]) => void;
  onItemsChange: (items: CanvasItem[]) => void;
  onAssetsChange: (assetUrls: Record<string, string | null>) => void;
  onReaction: (reaction: Reaction) => void;
  onAvatarImagesChange: (images: Record<string, string>) => void;
  onDeckChange: (view: DeckView | null) => void;
  onRollsChange: (views: Record<string, RollView>) => void;
  onRoomLookChange: (look: RoomLook) => void;
  onRaceChange: (race: RaceRecord | null, finishes: RaceFinish[]) => void;
  onBean: (packet: BeanPacket) => void;
  onCity: (packet: CityPacket) => void;
  onApp: (message: AppMessage) => void;
  onAppsChange: (records: AppRecord[]) => void;
  onTranscriptChange: (lines: TranscriptLine[], state: TranscriptState | null) => void;
  onCaption: (caption: Caption) => void;
}

function roundCoord(value: number): number {
  return Math.round(value * 2) / 2;
}

function roundRect(rect: WorldRect): WorldRect {
  return {
    x: roundCoord(rect.x),
    y: roundCoord(rect.y),
    width: Math.max(1, roundCoord(rect.width)),
    height: Math.max(1, roundCoord(rect.height)),
  };
}

function isValidWorldRect(value: unknown): value is WorldRect {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.x === 'number' &&
    typeof r.y === 'number' &&
    typeof r.width === 'number' &&
    typeof r.height === 'number' &&
    r.width > 0 &&
    r.height > 0
  );
}

function isValidCursorPacket(value: unknown): value is CursorPacket {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.color === 'string' &&
    typeof p.x === 'number' &&
    typeof p.y === 'number' &&
    typeof p.visible === 'boolean' &&
    typeof p.pressed === 'boolean' &&
    isValidWorldRect(p.viewport) &&
    typeof p.seq === 'number' &&
    (p.sessionAgeMs === undefined || typeof p.sessionAgeMs === 'number') &&
    (p.avatar === undefined || typeof p.avatar === 'string') &&
    (p.note === undefined || typeof p.note === 'string') &&
    (p.hand === undefined || typeof p.hand === 'boolean') &&
    (p.activity === undefined || (typeof p.activity === 'string' && ACTIVITIES.has(p.activity))) &&
    (p.stt === undefined || typeof p.stt === 'boolean') &&
    (p.nostt === undefined || typeof p.nostt === 'boolean') &&
    (p.lobby === undefined || typeof p.lobby === 'boolean')
  );
}

function isValidReaction(value: unknown): value is Reaction {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  const kindIsKnown = r.kind === undefined || r.kind === 'wave' || r.kind === 'confetti';
  return (
    isKnownEmoji(r.emoji) &&
    typeof r.x === 'number' &&
    typeof r.y === 'number' &&
    Number.isFinite(r.x) &&
    Number.isFinite(r.y) &&
    kindIsKnown &&
    (r.name === undefined || (typeof r.name === 'string' && r.name.length <= 28))
  );
}

function toArrayBuffer(value: unknown): ArrayBuffer | null {
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice().buffer;
  return null;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function isValidCameraPacket(value: unknown): value is CameraTileState {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    typeof c.color === 'string' &&
    (c.avatar === undefined || typeof c.avatar === 'string') &&
    typeof c.x === 'number' &&
    typeof c.y === 'number' &&
    typeof c.width === 'number' &&
    typeof c.height === 'number' &&
    typeof c.micEnabled === 'boolean' &&
    typeof c.camEnabled === 'boolean' &&
    typeof c.active === 'boolean' &&
    typeof c.seq === 'number' &&
    (c.screen === undefined || typeof c.screen === 'boolean')
  );
}

function countOpenRelays(): number {
  try {
    const sockets = getRelaySockets();
    return Object.values(sockets).filter((socket) => socket.readyState === WebSocket.OPEN).length;
  } catch {
    return 0;
  }
}

export function createPresenceSession(options: PresenceOptions): PresenceSession {
  const sessionId = createId();
  let startedAt = performance.now();
  let inLobby = options.lobby;
  const knownPeerIds = new Set<string>();
  let profile = options.profile;
  let seq = 0;
  let cameraSeq = 0;
  let viewportState: WorldRect = roundRect(options.initialViewport);
  let cursorState = {
    x: Math.round((Math.random() - 0.5) * 180),
    y: Math.round((Math.random() - 0.5) * 120),
    visible: true,
    pressed: false,
  };
  let cursorNote = '';
  let handRaised = false;
  let activity: Activity | null = null;
  let canTranscribe = false;
  let transcribeMe = true;
  let localCamera: LocalCameraInput | null = null;
  let localStream: MediaStream | null = null;
  let localScreen: LocalCameraInput | null = null;
  let screenStream: MediaStream | null = null;
  let lastScreenBroadcastAt = 0;
  let pendingScreenTimer: ReturnType<typeof setTimeout> | null = null;
  const screenTileId = `${sessionId}${SCREEN_TILE_SUFFIX}`;
  let destroyed = false;
  let lastBroadcastAt = 0;
  let lastCameraBroadcastAt = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingCameraTimer: ReturnType<typeof setTimeout> | null = null;
  let phase: PresenceStatus['phase'] = 'connecting';

  const peers = new Map<string, RemotePeer>();
  const remoteCameras = new Map<string, RemoteCameraTile>();
  const remoteStreams = new Map<string, MediaStream>();
  const webrtcPeerToClient = new Map<string, string>();
  const webrtcPeerIds = new Set<string>();
  const memberPeerIds = new Set<string>();
  const memberTarget = (): string[] | null => (inLobby || memberPeerIds.size === 0 ? null : [...memberPeerIds]);
  const sendToMembers = <T,>(action: MessageAction<T> | null, data: T): void => {
    const target = memberTarget();
    if (action && target) void action.send(data, { target }).catch(() => undefined);
  };
  const peerTimers = new Set<ReturnType<typeof setTimeout>>();

  const emitPeers = (): void => {
    if (destroyed) return;
    const list = [...peers.values()].sort((a, b) => a.name.localeCompare(b.name));
    options.onPeersChange(list);
  };

  const emitCameras = (): void => {
    if (destroyed) return;
    const list = [...remoteCameras.values()].sort((a, b) => a.name.localeCompare(b.name));
    options.onCamerasChange(list);
  };

  const emitStreams = (): void => {
    if (destroyed) return;
    const next: Record<string, MediaStream> = {};
    for (const [id, stream] of remoteStreams) {
      next[id] = stream;
    }
    options.onRemoteStreamsChange(next);
  };

  const emitStatus = (): void => {
    if (destroyed) return;
    options.onStatusChange({ phase, webrtcPeers: webrtcPeerIds.size, openRelays: countOpenRelays() });
  };

  const makePacket = (): CursorPacket => {
    seq += 1;
    return {
      id: sessionId,
      name: profile.name,
      color: profile.color,
      x: roundCoord(cursorState.x),
      y: roundCoord(cursorState.y),
      visible: cursorState.visible,
      pressed: cursorState.pressed,
      viewport: viewportState,
      seq,
      sessionAgeMs: Math.round(performance.now() - startedAt),
      avatar: profile.avatar,
      note: cursorNote || undefined,
      hand: handRaised || undefined,
      activity: activity ?? undefined,
      stt: canTranscribe || undefined,
      nostt: !transcribeMe || undefined,
      lobby: inLobby || undefined,
    };
  };

  const makeCameraPacket = (camera: LocalCameraInput, screen = false): CameraTileState => {
    cameraSeq += 1;
    return {
      screen: screen || undefined,
      id: screen ? screenTileId : sessionId,
      name: profile.name,
      color: profile.color,
      avatar: profile.avatar,
      x: roundCoord(camera.x),
      y: roundCoord(camera.y),
      width: Math.round(camera.width),
      height: Math.round(camera.height),
      micEnabled: camera.micEnabled,
      camEnabled: camera.camEnabled,
      active: camera.active,
      seq: cameraSeq,
    };
  };

  const upsertPeer = (packet: CursorPacket, transport: 'webrtc' | 'local'): void => {
    if (packet.id === sessionId) return;
    const existing = peers.get(packet.id);
    if (existing && packet.seq < existing.lastSeq) return;
    if (!destroyed && packet.lobby !== true && !knownPeerIds.has(packet.id)) {
      knownPeerIds.add(packet.id);
      const mySessionAgeMs = performance.now() - startedAt;
      if (!inLobby && packet.sessionAgeMs !== undefined && packet.sessionAgeMs < mySessionAgeMs) options.onPeerJoinedAfterMe();
    }
    peers.set(packet.id, {
      id: packet.id,
      name: packet.name.slice(0, 28) || 'Guest',
      color: packet.color,
      avatar: isAvatarRef(packet.avatar) ? packet.avatar : '',
      note: (packet.note ?? '').slice(0, MAX_CURSOR_NOTE_LENGTH),
      hand: packet.hand === true,
      activity: packet.activity ?? null,
      canTranscribe: packet.stt === true,
      transcribeMe: packet.nostt !== true,
      lobby: packet.lobby === true,
      x: packet.x,
      y: packet.y,
      visible: packet.visible,
      pressed: packet.pressed,
      viewport: packet.viewport,
      lastSeq: packet.seq,
      lastSeen: Date.now(),
      transport: existing?.transport === 'webrtc' || transport === 'webrtc' ? 'webrtc' : 'local',
    });
    emitPeers();
  };

  const dropPeer = (clientId: string): boolean => {
    const peer = peers.get(clientId);
    if (!peer) return false;
    peers.delete(clientId);
    if (!destroyed && !inLobby && !peer.lobby) options.onPeerLeft();
    return true;
  };

  const forgetTilesOf = (clientId: string): void => {
    const tileIds = [clientId, `${clientId}${SCREEN_TILE_SUFFIX}`];
    if (tileIds.filter((tileId) => remoteCameras.delete(tileId)).length > 0) emitCameras();
    if (tileIds.filter((tileId) => remoteStreams.delete(tileId)).length > 0) emitStreams();
  };

  const upsertCamera = (packet: CameraTileState): void => {
    if (packet.id === sessionId || packet.id === screenTileId) return;
    const existing = remoteCameras.get(packet.id);
    if (existing && packet.seq < existing.seq) return;
    if (!packet.active) {
      if (remoteCameras.delete(packet.id)) emitCameras();
      if (remoteStreams.delete(packet.id)) emitStreams();
      return;
    }
    remoteCameras.set(packet.id, { ...packet, name: packet.name.slice(0, 28) || 'Guest', lastSeen: Date.now() });
    emitCameras();
  };

  const localChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`${APP_ID}:${options.roomId}`) : null;

  let room: Room | null = null;
  function welcome(peerId: string): void {
    if (destroyed || inLobby || !room) return;
    if (localCamera?.active) sendCameraNow(peerId);
    if (!board.isEmpty()) broadcastBoard(board.snapshot(), peerId);
    syncAssets();
    if (localStream) void room.addStream(localStream, { target: peerId, metadata: { sessionId } }).catch(() => undefined);
    sendScreenNow(peerId);
    if (screenStream) void room.addStream(screenStream, { target: peerId, metadata: { sessionId, screen: true } }).catch(() => undefined);
  }
  let cursorAction: MessageAction<CursorPacket> | null = null;
  let cameraAction: MessageAction<CameraTileState> | null = null;
  let boardAction: MessageAction<BoardDelta> | null = null;
  let reactionAction: MessageAction<Reaction> | null = null;
  let avatarAction: MessageAction<AvatarImage> | null = null;
  let beanAction: MessageAction<BeanPacket> | null = null;
  let cityAction: MessageAction<CityPacket> | null = null;
  let appAction: MessageAction<AppMessage> | null = null;
  const seenAppMessages = new Set<string>();
  const receiveApp = (message: AppMessage): void => {
    if (destroyed || inLobby || message.from === sessionId || seenAppMessages.has(message.mid)) return;
    if (message.to !== undefined && message.to !== sessionId) return;
    seenAppMessages.add(message.mid);
    if (seenAppMessages.size > SEEN_APP_MESSAGES) {
      const oldest = seenAppMessages.values().next().value;
      if (oldest !== undefined) seenAppMessages.delete(oldest);
    }
    options.onApp(message);
  };
  let captionAction: MessageAction<Caption> | null = null;
  const avatarImages = new Map<string, string>();

  const receiveAvatarImage = (value: unknown): void => {
    if (destroyed || !isValidAvatarImage(value) || avatarImages.get(value.id) === value.image) return;
    const oldestId = avatarImages.keys().next().value;
    if (avatarImages.size >= MAX_KNOWN_AVATAR_IMAGES && oldestId !== undefined) avatarImages.delete(oldestId);
    avatarImages.set(value.id, value.image);
    options.onAvatarImagesChange(Object.fromEntries(avatarImages));
  };

  const sendAvatarImageNow = (targetPeerId?: string): void => {
    if (destroyed || !profile.avatarImage) return;
    const packet: AvatarImage = { id: profile.avatar, image: profile.avatarImage };
    if (targetPeerId) {
      void avatarAction?.send(packet, { target: targetPeerId }).catch(() => undefined);
      return;
    }
    if (avatarAction && webrtcPeerIds.size > 0) void avatarAction.send(packet).catch(() => undefined);
    localChannel?.postMessage({ type: 'avatar', avatarImage: packet } satisfies LocalChannelMessage);
  };
  let assetAction: RequestAction<string, ArrayBuffer | null> | null = null;
  const unsubscribes: Array<() => void> = [];

  const assets = new Map<string, StoredAsset>();
  const unavailableAssetIds = new Set<string>();
  const assetIdsBeingFetched = new Set<string>();

  const emitAssets = (): void => {
    if (destroyed) return;
    const assetUrls: Record<string, string | null> = {};
    for (const assetId of unavailableAssetIds) assetUrls[assetId] = null;
    for (const [assetId, asset] of assets) assetUrls[assetId] = asset.url;
    options.onAssetsChange(assetUrls);
  };

  const board = createBoard({
    onMessagesChange: (messages) => {
      if (!destroyed) options.onMessagesChange(messages);
    },
    onStrokesChange: (strokes) => {
      if (!destroyed) options.onStrokesChange(strokes);
    },
    onItemsChange: (items) => {
      if (destroyed) return;
      options.onItemsChange(items);
      syncAssets();
    },
    onDeckRecordsChange: () => {
      deckEngine.poke();
    },
    onRollsChange: () => {
      rollEngine.poke();
    },
    onRoomChange: (look) => {
      if (!destroyed) options.onRoomLookChange(look);
    },
    onTranscriptChange: (lines, state) => {
      if (!destroyed) options.onTranscriptChange(lines, state);
    },
    onRaceChange: () => {
      if (!destroyed) options.onRaceChange(board.race(), board.raceFinishes());
    },
    onAppsChange: (records) => {
      if (!destroyed) options.onAppsChange(records);
    },
  });
  const rollEngine = createRollEngine({
    sessionId,
    rolls: () => board.rolls(),
    publish: (delta) => {
      changeBoard(delta);
    },
    onViewsChange: (views) => {
      if (!destroyed) options.onRollsChange(views);
    },
  });

  const startRoll = (itemId: string, participants: string[]): void => {
    const item = board.item(itemId);
    const sides = item?.kind === 'die' ? 6 : item?.kind === 'coin' ? 2 : item?.kind === 'spinner' ? item.entries.length : 0;
    if (sides < 2) return;
    const previous = board.rolls().find((roll) => roll.itemId === itemId);
    const rollId = createId();
    const seq = (previous?.seq ?? 0) + 1;
    changeBoard({ rolls: [{ itemId, rollId, seq, by: sessionId, sides, participants, commits: {}, reveals: {} }] });
    const retryTimer = setTimeout(() => {
      peerTimers.delete(retryTimer);
      const current = board.rolls().find((roll) => roll.rollId === rollId);
      if (destroyed || !current) return;
      const committed = current.participants.filter((participant) => current.commits[participant]);
      if (committed.length < current.participants.length) startRoll(itemId, [...new Set([sessionId, ...committed])].sort());
    }, ROLL_COMMIT_PATIENCE_MS);
    peerTimers.add(retryTimer);
  };
  const deckEngine = createDeckEngine({
    sessionId,
    records: () => board.deckRecords(),
    items: () => board.items(),
    publish: (delta) => {
      changeBoard(delta);
    },
    onViewChange: (view) => {
      if (!destroyed) options.onDeckChange(view);
    },
  });
  const strokesAwaitingBroadcast = new Map<string, Stroke>();
  const itemIdsAwaitingBroadcast = new Set<string>();
  let boardBroadcastTimer: ReturnType<typeof setTimeout> | null = null;

  const storeAsset = (assetId: string, bytes: ArrayBuffer): void => {
    const mime = board.imageMimeByAssetId().get(assetId);
    if (destroyed || !mime || assets.has(assetId) || bytes.byteLength === 0 || bytes.byteLength > MAX_ASSET_BYTES) return;
    assets.set(assetId, { bytes, url: URL.createObjectURL(new Blob([bytes], { type: mime })) });
    unavailableAssetIds.delete(assetId);
    emitAssets();
  };

  const fetchAsset = async (assetId: string): Promise<void> => {
    if (assetIdsBeingFetched.has(assetId)) return;
    assetIdsBeingFetched.add(assetId);
    localChannel?.postMessage({ type: 'assetRequest', assetId, id: sessionId } satisfies LocalChannelMessage);
    let everyPeerAnswered = true;
    for (const peerId of memberPeerIds) {
      if (destroyed || assets.has(assetId)) break;
      try {
        const bytes = toArrayBuffer(await assetAction?.request(assetId, { target: peerId, timeoutMs: ASSET_REQUEST_TIMEOUT_MS }));
        if (bytes) storeAsset(assetId, bytes);
      } catch {
        everyPeerAnswered = false;
      }
    }
    if (everyPeerAnswered && !unavailableAssetIds.has(assetId)) {
      await wait(ASSET_UNAVAILABLE_GRACE_MS);
      if (!destroyed && !assets.has(assetId) && board.imageMimeByAssetId().has(assetId)) {
        unavailableAssetIds.add(assetId);
        emitAssets();
      }
    }
    assetIdsBeingFetched.delete(assetId);
  };

  function syncAssets(): void {
    if (destroyed || inLobby) return;
    const mimeByAssetId = board.imageMimeByAssetId();
    let changed = false;
    for (const [assetId, asset] of assets) {
      if (mimeByAssetId.has(assetId)) continue;
      URL.revokeObjectURL(asset.url);
      assets.delete(assetId);
      changed = true;
    }
    for (const assetId of unavailableAssetIds) {
      if (!mimeByAssetId.has(assetId) && unavailableAssetIds.delete(assetId)) changed = true;
    }
    if (changed) emitAssets();
    for (const assetId of mimeByAssetId.keys()) {
      if (!assets.has(assetId)) void fetchAsset(assetId);
    }
  }

  const broadcastBoard = (delta: BoardDelta, targetPeerId?: string): void => {
    if (destroyed) return;
    if (inLobby) return;
    if (targetPeerId) {
      void boardAction?.send(delta, { target: targetPeerId }).catch(() => undefined);
      return;
    }
    sendToMembers(boardAction, delta);
    localChannel?.postMessage({ type: 'board', board: delta } satisfies LocalChannelMessage);
  };

  function changeBoard(delta: BoardDelta): void {
    board.apply(delta);
    broadcastBoard(delta);
  }

  const pileCards = (deckId: string, deal: Deal): CardItem[] => {
    const deck = board.item(deckId);
    if (!deck) return [];
    const topZ = board.topZ();
    return cardsOfDeck(board.items(), deckId, deal.dealId)
      .sort((a, b) => a.card - b.card)
      .map((card, index) => ({
        ...card,
        x: deck.x + DECK_SLOT_MARGIN + index * PILE_SPREAD,
        y: deck.y + DECK_SLOT_MARGIN - index * PILE_SPREAD,
        z: topZ + 1 + index,
        rev: card.rev + 1,
        editorId: sessionId,
        holder: '',
        opener: '',
        faceUp: false,
      }));
  };

  const broadcastAwaitingChanges = (): void => {
    boardBroadcastTimer = null;
    const items = [...itemIdsAwaitingBroadcast].map((id) => board.wireItem(id)).filter((item) => item !== undefined);
    if (strokesAwaitingBroadcast.size + items.length === 0) return;
    broadcastBoard({ strokes: [...strokesAwaitingBroadcast.values()], items });
    strokesAwaitingBroadcast.clear();
    itemIdsAwaitingBroadcast.clear();
  };

  const editItem = (itemId: string, edit: (item: CanvasItem) => CanvasItem): void => {
    const current = board.item(itemId);
    if (!current) return;
    board.apply({ items: [edit(current)] });
    itemIdsAwaitingBroadcast.add(itemId);
    boardBroadcastTimer ??= setTimeout(broadcastAwaitingChanges, BOARD_BROADCAST_THROTTLE_MS);
  };

  const broadcastReaction = (reaction: Reaction): void => {
    if (inLobby) return;
    sendToMembers(reactionAction, reaction);
    localChannel?.postMessage({ type: 'reaction', reaction } satisfies LocalChannelMessage);
  };

  const sendCursorNow = (targetPeerId?: string, everyone = false): void => {
    if (destroyed) return;
    const packet = makePacket();
    lastBroadcastAt = performance.now();
    if (targetPeerId) {
      if (cursorAction) {
        void cursorAction.send(packet, { target: targetPeerId }).catch(() => undefined);
      }
      return;
    }
    if (everyone || inLobby) {
      if (cursorAction && webrtcPeerIds.size > 0) void cursorAction.send(packet).catch(() => undefined);
    } else {
      sendToMembers(cursorAction, packet);
    }
    localChannel?.postMessage({ type: 'cursor', packet } satisfies LocalChannelMessage);
  };

  const sendCameraNow = (targetPeerId?: string, override?: LocalCameraInput): void => {
    if (destroyed || inLobby) return;
    const source = override ?? localCamera;
    if (!source) return;
    const packet = makeCameraPacket(source);
    lastCameraBroadcastAt = performance.now();
    if (targetPeerId) {
      if (cameraAction) {
        void cameraAction.send(packet, { target: targetPeerId }).catch(() => undefined);
      }
      return;
    }
    sendToMembers(cameraAction, packet);
    localChannel?.postMessage({ type: 'camera', camera: packet } satisfies LocalChannelMessage);
  };

  const scheduleSend = (immediate: boolean): void => {
    if (destroyed) return;
    const elapsed = performance.now() - lastBroadcastAt;
    if (immediate || elapsed >= BROADCAST_THROTTLE_MS) {
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      sendCursorNow();
      return;
    }
    if (pendingTimer === null) {
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        sendCursorNow();
      }, BROADCAST_THROTTLE_MS - elapsed);
    }
  };

  const sendScreenNow = (targetPeerId?: string, override?: LocalCameraInput): void => {
    const source = override ?? localScreen;
    if (destroyed || inLobby || !source) return;
    const packet = makeCameraPacket(source, true);
    lastScreenBroadcastAt = performance.now();
    if (targetPeerId) {
      void cameraAction?.send(packet, { target: targetPeerId }).catch(() => undefined);
      return;
    }
    sendToMembers(cameraAction, packet);
    localChannel?.postMessage({ type: 'camera', camera: packet } satisfies LocalChannelMessage);
  };

  const scheduleScreenSend = (immediate: boolean): void => {
    if (pendingScreenTimer !== null) clearTimeout(pendingScreenTimer);
    pendingScreenTimer = null;
    const wait = CAMERA_THROTTLE_MS - (performance.now() - lastScreenBroadcastAt);
    if (immediate || wait <= 0) sendScreenNow();
    else pendingScreenTimer = setTimeout(sendScreenNow, wait);
  };

  const scheduleCameraSend = (immediate: boolean): void => {
    if (destroyed) return;
    const elapsed = performance.now() - lastCameraBroadcastAt;
    if (immediate || elapsed >= CAMERA_THROTTLE_MS) {
      if (pendingCameraTimer !== null) {
        clearTimeout(pendingCameraTimer);
        pendingCameraTimer = null;
      }
      sendCameraNow();
      return;
    }
    if (pendingCameraTimer === null) {
      pendingCameraTimer = setTimeout(() => {
        pendingCameraTimer = null;
        sendCameraNow();
      }, CAMERA_THROTTLE_MS - elapsed);
    }
  };

  if (localChannel) {
    localChannel.onmessage = (event: MessageEvent<LocalChannelMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (inLobby && msg.type !== 'hello' && msg.type !== 'cursor' && msg.type !== 'avatar' && msg.type !== 'bye') return;
      if (msg.type === 'hello' && msg.id !== sessionId) {
        localChannel.postMessage({ type: 'cursor', packet: makePacket() } satisfies LocalChannelMessage);
        if (inLobby) {
          sendAvatarImageNow();
          return;
        }
        if (localCamera?.active) {
          localChannel.postMessage({ type: 'camera', camera: makeCameraPacket(localCamera) } satisfies LocalChannelMessage);
        }
        sendScreenNow();
        if (!board.isEmpty()) {
          localChannel.postMessage({ type: 'board', board: board.snapshot() } satisfies LocalChannelMessage);
        }
        sendAvatarImageNow();
      } else if (msg.type === 'board') {
        board.apply(msg.board);
      } else if (msg.type === 'reaction' && isValidReaction(msg.reaction)) {
        options.onReaction(msg.reaction);
      } else if (msg.type === 'avatar') {
        receiveAvatarImage(msg.avatarImage);
      } else if (msg.type === 'bean' && isBeanPacket(msg.bean)) {
        options.onBean(msg.bean);
      } else if (msg.type === 'app' && isAppMessage(msg.app)) {
        receiveApp(msg.app);
      } else if (msg.type === 'city' && isCityPacket(msg.city) && msg.city.id !== sessionId) {
        options.onCity(msg.city);
      } else if (msg.type === 'caption' && isCaption(msg.caption)) {
        options.onCaption(msg.caption);
      } else if (msg.type === 'assetRequest' && typeof msg.assetId === 'string' && typeof msg.id === 'string') {
        const asset = assets.get(msg.assetId);
        if (asset) {
          localChannel.postMessage({ type: 'asset', assetId: msg.assetId, bytes: asset.bytes, to: msg.id } satisfies LocalChannelMessage);
        }
      } else if (msg.type === 'asset' && msg.to === sessionId && typeof msg.assetId === 'string' && msg.bytes instanceof ArrayBuffer) {
        storeAsset(msg.assetId, msg.bytes);
      } else if (msg.type === 'cursor' && isValidCursorPacket(msg.packet)) {
        upsertPeer(msg.packet, 'local');
      } else if (msg.type === 'camera' && isValidCameraPacket(msg.camera)) {
        upsertCamera(msg.camera);
      } else if (msg.type === 'bye' && typeof msg.id === 'string') {
        if (dropPeer(msg.id)) emitPeers();
        forgetTilesOf(msg.id);
      }
    };
    localChannel.postMessage({ type: 'hello', id: sessionId } satisfies LocalChannelMessage);
    localChannel.postMessage({ type: 'cursor', packet: makePacket() } satisfies LocalChannelMessage);
  }

  try {
    room = joinRoom(
      {
        appId: APP_ID,
        identity: 'none',
        relayConfig: { redundancy: 8, warnOnRelayFailure: false },
        rtcConfig: { iceServers: ICE_SERVERS },
      },
      options.roomId,
    );

    const cAction = room.makeAction<CursorPacket>('cursor');
    cursorAction = cAction;

    const camAction = room.makeAction<CameraTileState>('camera');
    cameraAction = camAction;

    const bAction = room.makeAction<BoardDelta>('board');
    boardAction = bAction;
    unsubscribes.push(
      bAction.onMessage((data) => {
        board.apply(data);
      }),
    );

    const rAction = room.makeAction<Reaction>('reaction');
    reactionAction = rAction;
    unsubscribes.push(
      rAction.onMessage((data) => {
        if (isValidReaction(data)) options.onReaction(data);
      }),
    );

    const ccAction = room.makeAction<Caption>('caption');
    captionAction = ccAction;
    unsubscribes.push(
      ccAction.onMessage((data) => {
        if (isCaption(data)) options.onCaption(data);
      }),
    );

    const apAction = room.makeAction<AppMessage>('app');
    appAction = apAction;
    unsubscribes.push(
      apAction.onMessage((data, context) => {
        const from = webrtcPeerToClient.get(context.peerId);
        if (from && isAppMessage(data)) receiveApp({ ...data, from });
      }),
    );

    const ctAction = room.makeAction<CityPacket>('city');
    cityAction = ctAction;
    unsubscribes.push(
      ctAction.onMessage((data) => {
        if (isCityPacket(data) && data.id !== sessionId) options.onCity(data);
      }),
    );

    const bnAction = room.makeAction<BeanPacket>('bean');
    beanAction = bnAction;
    unsubscribes.push(
      bnAction.onMessage((data) => {
        if (isBeanPacket(data) && data.id !== sessionId) options.onBean(data);
      }),
    );

    const avAction = room.makeAction<AvatarImage>('avatar');
    avatarAction = avAction;
    unsubscribes.push(avAction.onMessage(receiveAvatarImage));

    const aAction = room.makeAction<string, ArrayBuffer | null>('asset', { kind: 'request' });
    assetAction = aAction;
    unsubscribes.push(
      aAction.onRequest((assetId) => (typeof assetId === 'string' ? (assets.get(assetId)?.bytes ?? null) : null)),
      aAction.onReceive(({ byteLength }) => byteLength <= MAX_ASSET_BYTES),
    );

    unsubscribes.push(
      cAction.onMessage((data, context) => {
        if (!isValidCursorPacket(data)) return;
        webrtcPeerToClient.set(context.peerId, data.id);
        upsertPeer(data, 'webrtc');
        if (data.lobby === true || memberPeerIds.has(context.peerId)) return;
        memberPeerIds.add(context.peerId);
        welcome(context.peerId);
      }),
    );

    unsubscribes.push(
      camAction.onMessage((data, context) => {
        if (!isValidCameraPacket(data)) return;
        webrtcPeerToClient.set(context.peerId, data.id);
        upsertCamera(data);
      }),
    );

    unsubscribes.push(
      room.onPeerStream((stream, context) => {
        const meta = context.metadata as StreamMetadata | undefined;
        const ownerId =
          typeof meta?.sessionId === 'string' && meta.sessionId
            ? meta.sessionId
            : (webrtcPeerToClient.get(context.peerId) ?? context.peerId);
        if (ownerId === sessionId) return;
        webrtcPeerToClient.set(context.peerId, ownerId);
        remoteStreams.set(meta?.screen === true ? `${ownerId}${SCREEN_TILE_SUFFIX}` : ownerId, stream);
        emitStreams();
      }),
    );

    unsubscribes.push(
      room.onPeerJoin(({ peerId }) => {
        webrtcPeerIds.add(peerId);
        phase = 'ready';
        emitStatus();
        sendCursorNow(peerId);
        sendAvatarImageNow(peerId);
        const retryTimer = setTimeout(() => {
          peerTimers.delete(retryTimer);
          if (!destroyed && webrtcPeerIds.has(peerId)) {
            sendCursorNow(peerId);
            if (memberPeerIds.has(peerId) && localCamera?.active) sendCameraNow(peerId);
          }
        }, 350);
        peerTimers.add(retryTimer);
      }),
    );

    unsubscribes.push(
      room.onPeerLeave(({ peerId }) => {
        webrtcPeerIds.delete(peerId);
        const clientId = webrtcPeerToClient.get(peerId);
        webrtcPeerToClient.delete(peerId);
        memberPeerIds.delete(peerId);
        if (clientId) {
          if (dropPeer(clientId)) emitPeers();
          forgetTilesOf(clientId);
        }
        emitStatus();
      }),
    );

    unsubscribes.push(
      room.onError(() => {
        emitStatus();
      }),
    );

    void room.ready
      .then(() => {
        phase = 'ready';
        emitStatus();
      })
      .catch(() => {
        phase = 'ready';
        emitStatus();
      });
  } catch {
    phase = 'ready';
    emitStatus();
  }

  const announceTimer = setTimeout(() => {
    if (destroyed) return;
    localChannel?.postMessage({ type: 'hello', id: sessionId } satisfies LocalChannelMessage);
    sendCursorNow();
    if (localCamera?.active) sendCameraNow();
    sendAvatarImageNow();
  }, 250);

  const handlePageHide = (): void => {
    localChannel?.postMessage({ type: 'bye', id: sessionId } satisfies LocalChannelMessage);
  };
  window.addEventListener('pagehide', handlePageHide);

  const heartbeatTimer = setInterval(() => {
    sendCursorNow(undefined, true);
    if (localCamera?.active) sendCameraNow();
    sendScreenNow();
    emitStatus();
    syncAssets();
  }, HEARTBEAT_INTERVAL_MS);

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    let peersChanged = false;
    let camerasChanged = false;
    for (const [id, peer] of peers) {
      if (now - peer.lastSeen > PEER_STALE_MS && dropPeer(id)) peersChanged = true;
    }
    for (const [id, cam] of remoteCameras) {
      if (now - cam.lastSeen > PEER_STALE_MS) {
        remoteCameras.delete(id);
        camerasChanged = true;
      }
    }
    if (peersChanged) emitPeers();
    if (camerasChanged) emitCameras();
  }, SWEEP_INTERVAL_MS);

  emitStatus();

  return {
    sessionId,
    join() {
      if (!inLobby || destroyed) return;
      inLobby = false;
      startedAt = performance.now();
      sendCursorNow(undefined, true);
      for (const peerId of memberPeerIds) welcome(peerId);
      localChannel?.postMessage({ type: 'hello', id: sessionId } satisfies LocalChannelMessage);
      if (localCamera?.active) localChannel?.postMessage({ type: 'camera', camera: makeCameraPacket(localCamera) } satisfies LocalChannelMessage);
      sendScreenNow();
    },
    updateCursor(x, y, visible, pressed) {
      const visibilityChanged = cursorState.visible !== visible;
      const pressChanged = cursorState.pressed !== pressed;
      cursorState = { x, y, visible, pressed };
      scheduleSend(visibilityChanged || pressChanged);
    },
    updateViewport(viewport) {
      const rounded = roundRect(viewport);
      if (
        rounded.x === viewportState.x &&
        rounded.y === viewportState.y &&
        rounded.width === viewportState.width &&
        rounded.height === viewportState.height
      ) {
        return;
      }
      viewportState = rounded;
      scheduleSend(false);
    },
    updateProfile(nextProfile) {
      const avatarChanged = nextProfile.avatar !== profile.avatar;
      profile = nextProfile;
      if (avatarChanged) sendAvatarImageNow();
      sendCursorNow(undefined, true);
      if (localCamera?.active) scheduleCameraSend(true);
    },
    updateCameraTile(tile) {
      if (!tile || !tile.active) {
        const closing: LocalCameraInput = localCamera
          ? { ...localCamera, active: false }
          : { x: 0, y: 0, width: 320, height: 200, micEnabled: false, camEnabled: false, active: false };
        localCamera = null;
        if (pendingCameraTimer !== null) {
          clearTimeout(pendingCameraTimer);
          pendingCameraTimer = null;
        }
        sendCameraNow(undefined, closing);
        return;
      }
      const stateChanged =
        !localCamera ||
        localCamera.micEnabled !== tile.micEnabled ||
        localCamera.camEnabled !== tile.camEnabled ||
        localCamera.active !== tile.active;
      localCamera = tile;
      scheduleCameraSend(stateChanged);
    },
    setLocalStream(stream) {
      if (localStream === stream) return;
      if (localStream && room) {
        room.removeStream(localStream);
      }
      localStream = stream;
      const target = memberTarget();
      if (localStream && room && target) {
        void room.addStream(localStream, { target, metadata: { sessionId } }).catch(() => undefined);
      }
    },
    updateCursorNote(note) {
      const nextNote = note.slice(0, MAX_CURSOR_NOTE_LENGTH);
      if (nextNote === cursorNote) return;
      cursorNote = nextNote;
      scheduleSend(false);
    },
    setHandRaised(raised) {
      if (handRaised === raised) return;
      handRaised = raised;
      scheduleSend(true);
    },
    setActivity(next) {
      if (activity === next) return;
      activity = next;
      scheduleSend(true);
    },
    setCanTranscribe(able) {
      if (canTranscribe === able) return;
      canTranscribe = able;
      scheduleSend(true);
    },
    setTranscribeMe(allowed) {
      if (transcribeMe === allowed) return;
      transcribeMe = allowed;
      scheduleSend(true);
    },
    setTranscriptOn(on) {
      const current = board.transcriptState();
      changeBoard({
        transcriptState: {
          on,
          startedBy: on ? profile.name : (current?.startedBy ?? profile.name),
          startedAt: on ? Date.now() : (current?.startedAt ?? Date.now()),
          rev: (current?.rev ?? 0) + 1,
          editorId: sessionId,
        },
      });
    },
    addTranscriptLine(line) {
      const text = line.text.trim().slice(0, MAX_TRANSCRIPT_TEXT_LENGTH);
      if (!text) return;
      changeBoard({ transcript: [{ ...line, text, name: line.name.slice(0, 28), id: createId(), by: sessionId }] });
    },
    sendCaption(caption) {
      if (destroyed || !isCaption(caption)) return;
      if (inLobby) return;
      sendToMembers(captionAction, caption);
      localChannel?.postMessage({ type: 'caption', caption } satisfies LocalChannelMessage);
    },
    updateScreenTile(tile) {
      if (!tile) {
        if (localScreen) sendScreenNow(undefined, { ...localScreen, active: false });
        localScreen = null;
        return;
      }
      const isNew = !localScreen;
      localScreen = tile;
      scheduleScreenSend(isNew);
    },
    setScreenStream(stream) {
      if (screenStream === stream) return;
      if (screenStream && room) room.removeStream(screenStream);
      screenStream = stream;
      const target = memberTarget();
      if (screenStream && room && target) {
        void room.addStream(screenStream, { target, metadata: { sessionId, screen: true } }).catch(() => undefined);
      }
    },
    rollItem(itemId) {
      const members = [...peers.values()].filter((peer) => !peer.lobby).map((peer) => peer.id);
      startRoll(itemId, [sessionId, ...members.slice(0, MAX_LOCKERS - 1)].sort());
    },
    setTimer(itemId, time) {
      editItem(itemId, (item) => {
        if (item.kind !== 'timer') return item;
        const duration = time.duration ?? item.duration;
        const remaining = time.remaining ?? timerRemainingNow(item);
        return { ...item, running: time.running ?? item.running, remaining, duration, timeRev: item.timeRev + 1, timeEditorId: sessionId };
      });
    },
    queueVideo(itemId, videoId) {
      editItem(itemId, (item) =>
        item.kind === 'video'
          ? {
              ...item,
              queue: [...item.queue, videoId],
              position: videoPositionNow(item),
              playRev: item.playRev + 1,
              playEditorId: sessionId,
            }
          : item,
      );
    },
    unqueueVideo(itemId, index) {
      editItem(itemId, (item) =>
        item.kind === 'video'
          ? {
              ...item,
              queue: item.queue.filter((_, position) => position !== index),
              position: videoPositionNow(item),
              playRev: item.playRev + 1,
              playEditorId: sessionId,
            }
          : item,
      );
    },
    playNextVideo(itemId, afterVideoId) {
      editItem(itemId, (item) => {
        const [next, ...queue] = item.kind === 'video' ? item.queue : [];
        if (item.kind !== 'video' || item.videoId !== afterVideoId || !next) return item;
        return { ...item, videoId: next, queue, playing: true, position: 0, playRev: item.playRev + 1, playEditorId: sessionId };
      });
    },
    openRace() {
      const current = board.race();
      const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
      const race: RaceRecord = {
        raceId: createId(),
        seed,
        phase: 'lobby',
        hostId: sessionId,
        startsInMs: 0,
        rev: (current?.rev ?? 0) + 1,
        editorId: sessionId,
      };
      changeBoard({ race });
    },
    startRace() {
      const current = board.race();
      if (!current || current.phase !== 'lobby') return;
      const { startsAt: _local, ...wire } = current;
      changeBoard({ race: { ...wire, phase: 'running', startsInMs: RACE_COUNTDOWN_MS, rev: current.rev + 1, editorId: sessionId } });
    },
    finishRace(timeMs, color) {
      const current = board.race();
      if (!current) return;
      changeBoard({
        raceFinishes: [{ raceId: current.raceId, playerId: sessionId, name: profile.name, color, timeMs: Math.round(timeMs) }],
      });
    },
    sendApp(ns, body, to) {
      if (destroyed || inLobby) return;
      const message: AppMessage = { ns, mid: createId(), from: sessionId, body, ...(to === undefined ? {} : { to }) };
      if (!isAppMessage(message)) return;
      if (to === undefined) {
        sendToMembers(appAction, message);
      } else {
        for (const [peerId, clientId] of webrtcPeerToClient) {
          if (clientId === to && memberPeerIds.has(peerId)) void appAction?.send(message, { target: peerId }).catch(() => undefined);
        }
      }
      localChannel?.postMessage({ type: 'app', app: message } satisfies LocalChannelMessage);
    },
    setAppState(ns, key, value) {
      if (destroyed || inLobby) return;
      const record: AppRecord = { ns, key, value, rev: (board.appRecord(ns, key)?.rev ?? 0) + 1, editorId: sessionId };
      if (isAppRecord(record)) changeBoard({ apps: [record] });
    },
    sendCity(packet) {
      if (destroyed || inLobby) return;
      const mine = { ...packet, id: sessionId };
      sendToMembers(cityAction, mine);
      localChannel?.postMessage({ type: 'city', city: mine } satisfies LocalChannelMessage);
    },
    sendBean(packet) {
      if (destroyed || inLobby) return;
      const mine = { ...packet, id: sessionId };
      sendToMembers(beanAction, mine);
      localChannel?.postMessage({ type: 'bean', bean: mine } satisfies LocalChannelMessage);
    },
    setRoomLook(look) {
      const current = board.room();
      const next: RoomLook = {
        theme: look.theme ?? current?.theme ?? 'default',
        party: look.party ?? current?.party ?? false,
        banner: look.banner ?? current?.banner ?? '',
        rev: (current?.rev ?? 0) + 1,
        editorId: sessionId,
      };
      changeBoard({ room: next });
    },
    sendReaction(emoji, x, y, kind) {
      const reaction: Reaction = { emoji, x: roundCoord(x), y: roundCoord(y), kind, name: profile.name.slice(0, 28) };
      if (!isValidReaction(reaction)) return;
      options.onReaction(reaction);
      broadcastReaction(reaction);
    },
    sendChatMessage(text) {
      const trimmed = text.trim().slice(0, MAX_CHAT_TEXT_LENGTH);
      if (!trimmed) return;
      changeBoard({
        messages: [
          {
            id: createId(),
            authorId: sessionId,
            name: profile.name,
            color: profile.color,
            avatar: profile.avatar,
            text: trimmed,
            sentAt: Date.now(),
          },
        ],
      });
    },
    addItem(content, placement) {
      const frame = { id: createId(), ...placement, z: board.topZ() + 1, rev: 1, editorId: sessionId };
      let item: CanvasItem;
      if (content.kind === 'video') {
        item = { ...frame, ...content, queue: [], playing: content.stage === true, playRev: 1, playEditorId: sessionId };
      } else if (content.kind === 'timer') {
        item = { ...frame, ...content, running: false, remaining: content.duration, timeRev: 1, timeEditorId: sessionId };
      } else item = { ...frame, ...content };
      changeBoard({ items: [item] });
      return item.id;
    },
    addImage(image, placement) {
      const assetId = createId();
      assets.set(assetId, { bytes: image.bytes, url: URL.createObjectURL(new Blob([image.bytes], { type: image.mime })) });
      emitAssets();
      const item: CanvasItem = {
        id: createId(),
        ...placement,
        z: board.topZ() + 1,
        rev: 1,
        editorId: sessionId,
        kind: 'image',
        assetId,
        mime: image.mime,
      };
      changeBoard({ items: [item] });
      return item.id;
    },
    updateItem(itemId, patch) {
      editItem(itemId, (item) => {
        const { text, color, entries, holder, opener, faceUp, ...frame } = patch;
        const moved = { ...item, ...frame, rev: item.rev + 1, editorId: sessionId };
        if (moved.kind === 'text') return { ...moved, text: text ?? moved.text, color: color ?? moved.color };
        if (moved.kind === 'spinner') return { ...moved, entries: entries ?? moved.entries };
        if (moved.kind !== 'card') return moved;
        const dealId = board.deckRecords().deal?.dealId ?? '';
        const card = moved.dealId === dealId ? moved : { ...moved, dealId, holder: '', opener: '', faceUp: false };
        return { ...card, holder: holder ?? card.holder, opener: opener ?? card.opener, faceUp: faceUp ?? card.faceUp };
      });
    },
    raiseItem(itemId) {
      const topZ = board.topZ();
      editItem(itemId, (item) => (item.z === topZ ? item : { ...item, z: topZ + 1, rev: item.rev + 1, editorId: sessionId }));
    },
    setVideoPlayback(itemId, playing, position) {
      editItem(itemId, (item) =>
        item.kind === 'video'
          ? { ...item, playing, position: Math.max(0, position), playRev: item.playRev + 1, playEditorId: sessionId }
          : item,
      );
    },
    removeItem(itemId) {
      itemIdsAwaitingBroadcast.delete(itemId);
      changeBoard({ removedItemIds: [itemId] });
    },
    duplicateItem(itemId) {
      const original = board.wireItem(itemId);
      if (!original || original.kind === 'card' || original.kind === 'deck') return null;
      const copy: CanvasItem = {
        ...original,
        id: createId(),
        x: original.x + DUPLICATE_OFFSET,
        y: original.y + DUPLICATE_OFFSET,
        z: board.topZ() + 1,
        rev: 1,
        editorId: sessionId,
      };
      changeBoard({ items: [copy] });
      return copy.id;
    },
    sendItemToBack(itemId) {
      const bottomZ = board.bottomZ();
      editItem(itemId, (item) => (item.z === bottomZ ? item : { ...item, z: bottomZ - 1, rev: item.rev + 1, editorId: sessionId }));
    },
    addDeck(x, y) {
      const frame = { x, y, z: board.topZ() + 1, rev: 1, editorId: sessionId };
      const deckId = createId();
      const cards: CanvasItem[] = Array.from({ length: CARD_COUNT }, (_, card) => ({
        ...frame,
        id: `${deckId}-c${card}`,
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        kind: 'card',
        deckId,
        card,
        dealId: '',
        holder: '',
        opener: '',
        faceUp: false,
      }));
      changeBoard({ items: [{ ...frame, id: deckId, width: DECK_SLOT_WIDTH, height: DECK_SLOT_HEIGHT, kind: 'deck' }, ...cards] });
      this.shuffleDeck(deckId);
      return deckId;
    },
    shuffleDeck(deckId) {
      const lockers = [sessionId, ...peers.keys()].sort().slice(0, MAX_LOCKERS);
      const deal: Deal = { dealId: createId(), deckId, epoch: (board.deckRecords().deal?.epoch ?? 0) + 1, lockers };
      changeBoard({ deal, items: pileCards(deckId, deal) });
    },
    dealRound(deckId) {
      const deal = board.deckRecords().deal;
      if (deal?.deckId !== deckId) return;
      const pile = cardsOfDeck(board.items(), deckId, deal.dealId)
        .filter((card) => !card.holder && !card.faceUp)
        .sort((a, b) => b.z - a.z);
      const players = deal.lockers.filter((locker) => locker === sessionId || peers.has(locker));
      const dealt = players.flatMap((player, index) => {
        const card = pile[index];
        return card ? [{ ...card, holder: player, opener: player, rev: card.rev + 1, editorId: sessionId }] : [];
      });
      if (dealt.length > 0) changeBoard({ items: dealt });
    },
    moveDeck(deckId, x, y) {
      const deck = board.item(deckId);
      if (!deck) return;
      const moved: CanvasItem[] = board
        .items()
        .filter((item) => item.kind === 'card' && item.deckId === deckId)
        .filter((card) => isOnPile(card, deck))
        .map((card) => ({ ...card, x: card.x + x - deck.x, y: card.y + y - deck.y, rev: card.rev + 1, editorId: sessionId }));
      moved.push({ ...deck, x, y, rev: deck.rev + 1, editorId: sessionId });
      board.apply({ items: moved });
      for (const item of moved) itemIdsAwaitingBroadcast.add(item.id);
      boardBroadcastTimer ??= setTimeout(broadcastAwaitingChanges, BOARD_BROADCAST_THROTTLE_MS);
    },
    removeDeck(deckId) {
      const cardIds = board
        .items()
        .filter((item) => item.kind === 'card' && item.deckId === deckId)
        .map((item) => item.id);
      changeBoard({ removedItemIds: [deckId, ...cardIds] });
    },
    drawStroke(stroke) {
      const mine: Stroke = { ...stroke, authorId: sessionId };
      board.apply({ strokes: [mine] });
      strokesAwaitingBroadcast.set(mine.id, mine);
      boardBroadcastTimer ??= setTimeout(broadcastAwaitingChanges, BOARD_BROADCAST_THROTTLE_MS);
    },
    eraseStrokes(strokeIds) {
      for (const id of strokeIds) strokesAwaitingBroadcast.delete(id);
      changeBoard({ erasedStrokeIds: strokeIds });
    },
    undoMyLastStroke() {
      const lastId = board.lastStrokeIdBy(sessionId);
      if (lastId === null) return;
      strokesAwaitingBroadcast.delete(lastId);
      changeBoard({ erasedStrokeIds: [lastId] });
    },
    destroy() {
      destroyed = true;
      deckEngine.stop();
      rollEngine.stop();
      if (pendingScreenTimer !== null) clearTimeout(pendingScreenTimer);
      if (screenStream && room) room.removeStream(screenStream);
      clearTimeout(announceTimer);
      if (boardBroadcastTimer !== null) clearTimeout(boardBroadcastTimer);
      for (const asset of assets.values()) URL.revokeObjectURL(asset.url);
      for (const timer of peerTimers) clearTimeout(timer);
      peerTimers.clear();
      if (pendingTimer !== null) clearTimeout(pendingTimer);
      if (pendingCameraTimer !== null) clearTimeout(pendingCameraTimer);
      clearInterval(heartbeatTimer);
      clearInterval(sweepTimer);
      window.removeEventListener('pagehide', handlePageHide);
      if (localStream && room) {
        room.removeStream(localStream);
      }
      localChannel?.postMessage({ type: 'bye', id: sessionId } satisfies LocalChannelMessage);
      localChannel?.close();
      for (const off of unsubscribes) off();
      void room?.leave().catch(() => undefined);
    },
  };
}

if (import.meta.hot) {
  import.meta.hot.accept(() => {
    window.location.reload();
  });
}
