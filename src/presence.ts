import { tableBeat, TableClock } from './tableClock';
import { GONE_GRACE_MS, type Audience } from './writers';
import { openScope } from './callScope';
import { speakerFor, type Speaker } from './attribution';
import { authenticate, signDelta } from './authenticated';
import { mailbox, verify, type Contact, type PrivateMail, type Identity, type Proof } from './identity';
import { faker } from '@faker-js/faker/locale/en';
import {
  AVATAR_SEED,
  createBoard,
  sidesOf,
  CUSTOM_AVATAR_ID,
  HEX_COLOR,
  isAppNamespace,
  isAppRecord,
  isAvatarRef,
  MAX_CHAT_FILES,
  MAX_CHAT_TEXT_LENGTH,
  MAX_TRANSCRIPT_TEXT_LENGTH,
  type AppRecord,
  type BoardDelta,
  type CanvasItem,
  type ChatMessage,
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
import { isCityPacket, type CityPacket } from './city/packets';
import { isBeanPacket, type BeanPacket } from './race/bean';
import { createRollEngine, type RollView } from './rollEngine';
import { isKnownEmoji } from './emoji';
import { MAX_ASSET_BYTES, type ItemPatch, type PreparedImage } from './items';
import { prepareNetwork, type SessionDetails, type SessionSignals } from './net/connection';
import { describeConnection, getIceState, loadIceServers, netStore, requestIceRetry, trackedPeerConnection } from './net/ice';
import {
  attachMesh,
  joinRoom,
  peerBudget,
  reconnectSignaling,
  roomKeys,
  type MessageAction,
  type RequestAction,
  type Room,
  type RoomError,
  type RoomKeys,
} from './net/signaling';
import { checkSupport, type PeerReport } from './net/support';

export const CURSOR_COLORS = ['#EB6834', '#7F3BF5', '#2E8540', '#1D64E8', '#DB2777', '#D97706', '#0891B2', '#4F46E5'] as const;

const APP_ID = 'playground-v4';
const PROFILE_STORAGE_KEY = 'playground.profile';
const OLD_PROFILE_STORAGE_KEY = 'keta.profile.v4';
const RANDOM_ROOM_ID_LENGTH = 10;
const ROOM_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const BROADCAST_THROTTLE_MS = 28;
const CAMERA_THROTTLE_MS = 32;
const BOARD_BROADCAST_THROTTLE_MS = 60;
const ASSET_REQUEST_TIMEOUT_MS = 30000;
const ASSET_UNAVAILABLE_GRACE_MS = 1500;
const MAX_ASSET_KEY_LENGTH = 128;
const MAX_PROFILE_NAME_LENGTH = 24;
export const MAX_CURSOR_NOTE_LENGTH = 80;
const AVATAR_IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_IMAGE_LENGTH = 80000;
const MAX_KNOWN_AVATAR_IMAGES = 64;
const MAX_ROLL_PARTICIPANTS = 16;
const DUPLICATE_OFFSET = 24;
const ROLL_COMMIT_PATIENCE_MS = 2500;
const RACE_COUNTDOWN_MS = 3500;
const SCREEN_TILE_SUFFIX = '-screen';
const HEARTBEAT_INTERVAL_MS = 3500;
const PEER_STALE_MS = 14000;
const RECONNECT_GRACE_MS = 45000;
const SWEEP_INTERVAL_MS = 3000;
const FAILURE_TTL_MS = 75000;
const MAX_ERROR_LINES = 20;
const STREAM_RETRIES = 4;
const STREAM_RETRY_MS = 1000;
const MAX_VIDEO_BITRATE = 1_500_000;
const MIN_VIDEO_BITRATE = 250_000;
const SESSION_ICE_WAIT_MS = 1500;
const MAX_PREVIOUS_PEER_IDS = 4;
const MAX_ALIAS_PEER_IDS = 256;
const MAX_CLIENT_ID_LENGTH = 64;
const MAX_WIRE_NAME_LENGTH = 64;
const MAX_WIRE_NOTE_LENGTH = 200;
const MAX_RECEIVE_BYTES = 32 * 1024 * 1024;
const SNAPSHOT_GRACE_MS = 15000;
const SNAPSHOT_PART_CHARS = 1_000_000;
const MAX_HELD_PER_PEER = 8;
const KB = 1024;
const MB = 1024 * KB;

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
  proof?: Proof;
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
  activity?: string;
  act?: string;
  stt?: boolean;
  nostt?: boolean;
  lobby?: boolean;
  prev?: string[];
}

export type Activity =
  | 'playground'
  | 'race'
  | 'watch'
  | 'city'
  | 'poker'
  | 'misterwhite'
  | 'chess'
  | 'fourrow'
  | 'backgammon'
  | 'bataille'
  | 'president'
  | 'coinche'
  | 'croquis'
  | 'piste'
  | 'petanque'
  | 'files';

const ACTIVITIES = new Set<string>([
  'playground',
  'race',
  'watch',
  'city',
  'poker',
  'misterwhite',
  'chess',
  'fourrow',
  'backgammon',
  'bataille',
  'president',
  'coinche',
  'croquis',
  'piste',
  'petanque',
  'files',
]);
const WIRE_ACTIVITIES = new Set<string>(['playground', 'race', 'watch', 'city', 'poker', 'misterwhite', 'chess', 'bataille']);

function knownActivity(value: string | undefined): Activity | null {
  return value !== undefined && ACTIVITIES.has(value) ? (value as Activity) : null;
}

export interface AppMessage {
  proof?: Proof;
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
  if (typeof m.from !== 'string' || m.from.length > 64 || (m.to !== undefined && (typeof m.to !== 'string' || m.to.length > 64)))
    return false;
  try {
    return (JSON.stringify(m.body ?? null)?.length ?? 0) <= MAX_APP_MESSAGE_CHARS;
  } catch {
    return false;
  }
}

export interface Caption {
  finalId?: string;
  speakerId: string;
  name: string;
  text: string;
}

function isCaption(value: unknown): value is Caption {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    (c.finalId === undefined || (typeof c.finalId === 'string' && /^[\w-]{1,64}$/.test(c.finalId))) &&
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

export type PresenceStatus = SessionSignals;

interface LocalChannelMessage {
  type:
    | 'cursor'
    | 'camera'
    | 'board'
    | 'reaction'
    | 'avatar'
    | 'bean'
    | 'city'
    | 'app'
    | 'caption'
    | 'assetRequest'
    | 'asset'
    | 'bye'
    | 'hello';
  proof?: Proof;
  app?: AppMessage;
  mail?: PrivateMail;
  contact?: Contact;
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

type StreamMetadata = { sessionId?: string; screen?: boolean };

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

const ASSET_DIGEST = /^[a-z0-9]{12}-([\w-]{43})$/;

async function digestOf(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return btoa(String.fromCharCode(...digest))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function createAssetId(bytes: ArrayBuffer): Promise<string> {
  const salt = [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => ROOM_ID_ALPHABET[byte % ROOM_ID_ALPHABET.length]).join('');
  return `${salt}-${await digestOf(bytes)}`;
}

async function assetMatches(assetId: string, bytes: ArrayBuffer): Promise<boolean> {
  const digest = ASSET_DIGEST.exec(assetId)?.[1];
  return digest === undefined || digest === (await digestOf(bytes));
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
  sendChatMessage: (text: string, files?: ChatFiles) => void;
  requestAsset: (clientId: string, key: string, options?: AssetRequestOptions) => Promise<ArrayBuffer | null>;
  restoreAppRecords: (records: AppRecord[]) => void;
  addItem: (content: ItemContent, placement: ItemPlacement) => string;
  addImage: (image: PreparedImage, placement: ItemPlacement, assetId?: string) => string;
  updateItem: (itemId: string, patch: ItemPatch) => void;
  raiseItem: (itemId: string) => void;
  setVideoPlayback: (itemId: string, playing: boolean, position: number) => void;
  removeItem: (itemId: string) => void;
  duplicateItem: (itemId: string) => string | null;
  sendItemToBack: (itemId: string) => void;
  drawStroke: (stroke: Omit<Stroke, 'authorId'>) => void;
  eraseStrokes: (strokeIds: string[]) => void;
  undoMyLastStroke: () => void;
  describe: () => SessionDetails;
  destroy: () => void;
}

export interface ChatFiles {
  keys: string[];
  summary: string;
}

export interface AssetRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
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
  onAssetRequest?: (key: string, from: string | null) => Promise<ArrayBuffer | null> | null;
  onReaction: (reaction: Reaction) => void;
  onAvatarImagesChange: (images: Record<string, string>) => void;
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

function sameRect(a: WorldRect, b: WorldRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function samePeer(a: RemotePeer, b: RemotePeer): boolean {
  return (
    a.name === b.name &&
    a.color === b.color &&
    a.avatar === b.avatar &&
    a.note === b.note &&
    a.hand === b.hand &&
    a.activity === b.activity &&
    a.canTranscribe === b.canTranscribe &&
    a.transcribeMe === b.transcribeMe &&
    a.lobby === b.lobby &&
    a.x === b.x &&
    a.y === b.y &&
    a.visible === b.visible &&
    a.pressed === b.pressed &&
    sameRect(a.viewport, b.viewport) &&
    a.transport === b.transport
  );
}

function sameCamera(a: RemoteCameraTile, b: RemoteCameraTile): boolean {
  return (
    a.name === b.name &&
    a.color === b.color &&
    a.avatar === b.avatar &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.micEnabled === b.micEnabled &&
    a.camEnabled === b.camEnabled &&
    a.active === b.active &&
    a.screen === b.screen
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isClientId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_CLIENT_ID_LENGTH;
}

function isValidWorldRect(value: unknown): value is WorldRect {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return isFiniteNumber(r.x) && isFiniteNumber(r.y) && isFiniteNumber(r.width) && isFiniteNumber(r.height) && r.width > 0 && r.height > 0;
}

function isValidCursorPacket(value: unknown): value is CursorPacket {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    isClientId(p.id) &&
    typeof p.name === 'string' &&
    p.name.length <= MAX_WIRE_NAME_LENGTH &&
    typeof p.color === 'string' &&
    HEX_COLOR.test(p.color) &&
    isFiniteNumber(p.x) &&
    isFiniteNumber(p.y) &&
    typeof p.visible === 'boolean' &&
    typeof p.pressed === 'boolean' &&
    isValidWorldRect(p.viewport) &&
    isFiniteNumber(p.seq) &&
    (p.sessionAgeMs === undefined || isFiniteNumber(p.sessionAgeMs)) &&
    (p.avatar === undefined || isAvatarRef(p.avatar)) &&
    (p.note === undefined || (typeof p.note === 'string' && p.note.length <= MAX_WIRE_NOTE_LENGTH)) &&
    (p.hand === undefined || typeof p.hand === 'boolean') &&
    (p.activity === undefined || (typeof p.activity === 'string' && p.activity.length <= 24)) &&
    (p.act === undefined || (typeof p.act === 'string' && p.act.length <= 24)) &&
    (p.stt === undefined || typeof p.stt === 'boolean') &&
    (p.nostt === undefined || typeof p.nostt === 'boolean') &&
    (p.lobby === undefined || typeof p.lobby === 'boolean') &&
    (p.prev === undefined ||
      (Array.isArray(p.prev) && p.prev.length <= MAX_PREVIOUS_PEER_IDS && p.prev.every((id) => typeof id === 'string' && id.length <= 64)))
  );
}

function isValidReaction(value: unknown): value is Reaction {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  const kindIsKnown = r.kind === undefined || r.kind === 'wave' || r.kind === 'confetti';
  return (
    isKnownEmoji(r.emoji) &&
    isFiniteNumber(r.x) &&
    isFiniteNumber(r.y) &&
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
    c.id.length > 0 &&
    c.id.length <= MAX_CLIENT_ID_LENGTH + SCREEN_TILE_SUFFIX.length &&
    typeof c.name === 'string' &&
    c.name.length <= MAX_WIRE_NAME_LENGTH &&
    typeof c.color === 'string' &&
    HEX_COLOR.test(c.color) &&
    (c.avatar === undefined || isAvatarRef(c.avatar)) &&
    isFiniteNumber(c.x) &&
    isFiniteNumber(c.y) &&
    isFiniteNumber(c.width) &&
    isFiniteNumber(c.height) &&
    typeof c.micEnabled === 'boolean' &&
    typeof c.camEnabled === 'boolean' &&
    typeof c.active === 'boolean' &&
    isFiniteNumber(c.seq) &&
    (c.screen === undefined || typeof c.screen === 'boolean')
  );
}

function errorLine(error: RoomError): string {
  const peer = 'peerId' in error && typeof error.peerId === 'string' ? ` peer=${error.peerId.slice(0, 8)}` : '';
  const turn = error.code === 'peer-connect-failed' ? ` turn=${error.turnConfigured ? 'on' : 'off'}` : '';
  return `${error.code}${turn}${peer}`;
}

function firstLiveTracks(stream: MediaStream | null): MediaStreamTrack[] {
  if (!stream) return [];
  return (['audio', 'video'] as const).flatMap((kind) => {
    const track = stream.getTracks().find((candidate) => candidate.kind === kind && candidate.readyState === 'live');
    return track ? [track] : [];
  });
}

function routeOf(pc: RTCPeerConnection | null): string | undefined {
  const pair = describeConnection(pc)?.pair;
  if (!pair) return undefined;
  const local = `${pair.local}/${pair.relayProtocol ?? pair.protocol ?? '?'}`;
  return pair.remote ? `${local} to ${pair.remote}` : local;
}

function snapshotParts(snapshot: BoardDelta): BoardDelta[] {
  const { items = [], rolls = [], messages = [], transcript = [], strokes = [], apps = [], ...rest } = snapshot;
  const parts: BoardDelta[] = [rest];
  const split = <T>(list: readonly T[], wrap: (batch: T[]) => BoardDelta): void => {
    let batch: T[] = [];
    let size = 0;
    for (const entry of list) {
      const length = JSON.stringify(entry).length;
      if (batch.length > 0 && size + length > SNAPSHOT_PART_CHARS) {
        parts.push(wrap(batch));
        batch = [];
        size = 0;
      }
      batch.push(entry);
      size += length;
    }
    if (batch.length > 0) parts.push(wrap(batch));
  };
  split(items, (batch) => ({ items: batch }));
  split(rolls, (batch) => ({ rolls: batch }));
  split(messages, (batch) => ({ messages: batch }));
  split(transcript, (batch) => ({ transcript: batch }));
  split(strokes, (batch) => ({ strokes: batch }));
  split(apps, (batch) => ({ apps: batch }));
  return parts;
}

function screenDelta(delta: unknown, from: string | undefined, history: boolean): unknown {
  if (typeof delta !== 'object' || delta === null) return delta;
  const d = delta as Record<string, unknown>;
  const field = (entry: unknown, key: string): unknown =>
    typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>)[key] : undefined;
  const strokes = Array.isArray(d.strokes)
    ? d.strokes.filter((stroke: unknown) => history || field(stroke, 'authorId') === from)
    : d.strokes;
  const keysOf = (part: unknown): string[] => (typeof part === 'object' && part !== null ? Object.keys(part) : []);
  const ownRollPart = (roll: unknown): boolean => {
    const keys = [...keysOf(field(roll, 'commits')), ...keysOf(field(roll, 'reveals'))];
    return keys.length === 0 ? field(roll, 'by') === from : keys.every((key) => key === from);
  };
  const rolls = Array.isArray(d.rolls) ? d.rolls.filter((roll: unknown) => history || ownRollPart(roll)) : d.rolls;
  return { ...d, strokes, rolls };
}

export function createPresenceSession(identity: Identity, options: PresenceOptions): PresenceSession {
  const sessionId = identity.id;
  const closeScope = openScope(sessionId);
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
  const since = Date.now();
  let joinedAt = 0;
  const errorLog: string[] = [];
  const failures = new Map<string, number>();
  const previousPeerIds: string[] = [];
  const aliasPeerIds = new Set<string>();
  let selfPeerId = '';
  let turnAtJoin = false;
  const joinedPeersAt = new Map<string, number>();
  const reconnecting = new Map<string, number>();
  const peerWatchers = new Map<string, { pc: RTCPeerConnection; off: () => void }>();
  let lastStatus: PresenceStatus | null = null;
  let outgoing: MediaStream | null = null;
  let outgoingShared = false;
  const watchedStreams = new WeakSet<MediaStream>();

  const mail = mailbox(options.roomId, identity);
  let contact: Contact | undefined;
  const contacts = new Map<string, Contact>();
  const peers = new Map<string, RemotePeer>();
  const clock = new TableClock();
  const lastGameBeat = new Map<string, number>();
  const leftBackgammon = new Map<string, number>();
  const absentFor = (sid: string): number => performance.now() - (leftBackgammon.get(sid) ?? startedAt);
  const noteDeparture = (sid: string): void => {
    leftBackgammon.set(sid, performance.now());
    if (leftBackgammon.size > 2000) leftBackgammon.delete(leftBackgammon.keys().next().value ?? '');
  };
  let takeover: Audience['takeover'];
  const remoteCameras = new Map<string, RemoteCameraTile>();
  const remoteStreams = new Map<string, MediaStream>();
  const webrtcPeerToClient = new Map<string, string>();
  const clientToWebrtcPeer = new Map<string, string>();
  const webrtcPeerIds = new Set<string>();
  const memberPeerIds = new Set<string>();
  const memberSince = new Map<string, number>();
  const heldBoards = new Map<string, unknown[]>();
  const heldStreams = new Map<string, Array<{ stream: MediaStream; meta: StreamMetadata | undefined }>>();
  const heldAvatars = new Map<string, AvatarImage>();
  const avatarOwners = new Map<string, string>();
  const introducedPeerIds = (): string[] => [...webrtcPeerToClient.keys()].filter((peerId) => webrtcPeerIds.has(peerId));
  const bindPeer = (peerId: string, clientId: string): boolean => {
    if (clientId === sessionId || clientId === screenTileId) return false;
    const known = webrtcPeerToClient.get(peerId);
    if (known !== undefined) return known === clientId;
    const holder = clientToWebrtcPeer.get(clientId);
    if (holder !== undefined && holder !== peerId && webrtcPeerToClient.has(holder)) return false;
    webrtcPeerToClient.set(peerId, clientId);
    clientToWebrtcPeer.set(clientId, peerId);
    return true;
  };
  const unbindPeer = (peerId: string): string | undefined => {
    const clientId = webrtcPeerToClient.get(peerId);
    webrtcPeerToClient.delete(peerId);
    if (clientId !== undefined && clientToWebrtcPeer.get(clientId) === peerId) clientToWebrtcPeer.delete(clientId);
    memberSince.delete(peerId);
    heldBoards.delete(peerId);
    heldStreams.delete(peerId);
    heldAvatars.delete(peerId);
    return clientId;
  };
  const hold = <T>(held: Map<string, T[]>, peerId: string, entry: T): void => {
    const list = held.get(peerId) ?? [];
    list.push(entry);
    held.set(peerId, list.slice(-MAX_HELD_PER_PEER));
  };
  const memberTarget = (): string[] | null => (inLobby || memberPeerIds.size === 0 ? null : [...memberPeerIds]);
  const sendToMembers = <T>(action: MessageAction<T> | null, data: T): void => {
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

  const activeFailures = (): number => {
    const now = Date.now();
    for (const [peerId, at] of failures) if (now - at > FAILURE_TTL_MS || webrtcPeerIds.has(peerId)) failures.delete(peerId);
    return failures.size;
  };

  const reconnectingPeople = (): PresenceStatus['reconnecting'] =>
    [...reconnecting.keys()].flatMap((id) => {
      const peer = peers.get(id);
      return peer ? [{ id, name: peer.name, color: peer.color, avatar: peer.avatar }] : [];
    });

  const emitStatus = (): void => {
    if (destroyed) return;
    const next: PresenceStatus = {
      phase,
      since,
      joinedAt,
      webrtcPeers: webrtcPeerIds.size,
      failedPeers: activeFailures(),
      reconnecting: reconnectingPeople(),
      errors: errorLog,
    };
    if (
      lastStatus &&
      lastStatus.phase === next.phase &&
      lastStatus.joinedAt === next.joinedAt &&
      lastStatus.webrtcPeers === next.webrtcPeers &&
      lastStatus.failedPeers === next.failedPeers &&
      lastStatus.reconnecting.map((person) => `${person.id} ${person.name}`).join() ===
        next.reconnecting.map((person) => `${person.id} ${person.name}`).join() &&
      lastStatus.errors.length === next.errors.length &&
      lastStatus.errors.at(-1) === next.errors.at(-1)
    ) {
      return;
    }
    lastStatus = { ...next, errors: [...errorLog] };
    options.onStatusChange(lastStatus);
  };

  const recordError = (line: string): void => {
    console.warn(`[playground] ${line}`);
    errorLog.push(line);
    if (errorLog.length > MAX_ERROR_LINES) errorLog.splice(0, errorLog.length - MAX_ERROR_LINES);
  };

  let introduction: Proof | undefined;
  const makePacket = (introduce = false): CursorPacket => {
    seq += 1;
    return {
      id: sessionId,
      proof: introduction,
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
      activity: activity !== null && WIRE_ACTIVITIES.has(activity) ? activity : undefined,
      act: activity !== null && !WIRE_ACTIVITIES.has(activity) ? activity : undefined,
      stt: canTranscribe || undefined,
      nostt: !transcribeMe || undefined,
      lobby: inLobby || undefined,
      prev: introduce && previousPeerIds.length > 0 ? [...previousPeerIds] : undefined,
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
    const next: RemotePeer = {
      id: packet.id,
      name: packet.name.slice(0, 28) || 'Guest',
      color: packet.color,
      avatar: isAvatarRef(packet.avatar) ? packet.avatar : '',
      note: (packet.note ?? '').slice(0, MAX_CURSOR_NOTE_LENGTH),
      hand: packet.hand === true,
      activity: knownActivity(packet.act) ?? knownActivity(packet.activity),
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
    };
    if (existing?.activity === 'backgammon' && next.activity !== 'backgammon') noteDeparture(packet.id);
    if (existing?.activity !== next.activity) lastGameBeat.set(packet.id, Date.now());
    peers.set(packet.id, next);
    if (!existing || !samePeer(existing, next)) emitPeers();
  };

  const dropPeer = (clientId: string): boolean => {
    const peer = peers.get(clientId);
    if (!peer) return false;
    if (peer.activity === 'backgammon') noteDeparture(clientId);
    peers.delete(clientId);
    contacts.delete(clientId);
    lastGameBeat.delete(clientId);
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
    const next: RemoteCameraTile = { ...packet, name: packet.name.slice(0, 28) || 'Guest', lastSeen: Date.now() };
    remoteCameras.set(packet.id, next);
    if (!existing || !sameCamera(existing, next)) emitCameras();
  };

  const localChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`${APP_ID}:${options.roomId}`) : null;

  let room: Room | null = null;
  const currentRoom = (): Room | null => room;
  function shareStream(stream: MediaStream, peerId: string, metadata: StreamMetadata, attempt = 0): void {
    if (destroyed || inLobby || !room || !memberPeerIds.has(peerId)) return;
    room.addStream(stream, { target: peerId, metadata }).catch(() => {
      if (attempt >= STREAM_RETRIES) {
        recordError(`share-stream-failed peer=${peerId.slice(0, 8)}`);
        return;
      }
      const retryTimer = setTimeout(
        () => {
          peerTimers.delete(retryTimer);
          if (stream === outgoing || stream === screenStream) shareStream(stream, peerId, metadata, attempt + 1);
        },
        STREAM_RETRY_MS * 2 ** attempt,
      );
      peerTimers.add(retryTimer);
    });
  }
  function shareOutgoing(peerIds: Iterable<string>): void {
    if (!outgoing || outgoing.getTracks().length === 0) return;
    outgoingShared = true;
    for (const peerId of peerIds) shareStream(outgoing, peerId, { sessionId });
  }
  function syncOutgoing(): void {
    const next = firstLiveTracks(localStream);
    if (next.length === 0) {
      if (outgoing && outgoingShared && room) room.removeStream(outgoing);
      outgoing = null;
      outgoingShared = false;
      return;
    }
    if (!outgoing) {
      outgoing = new MediaStream(next);
      if (!inLobby) shareOutgoing(memberPeerIds);
      return;
    }
    let renegotiate = false;
    for (const kind of ['audio', 'video'] as const) {
      const before = outgoing.getTracks().find((track) => track.kind === kind);
      const after = next.find((track) => track.kind === kind);
      if (before === after) continue;
      if (before) outgoing.removeTrack(before);
      if (after) outgoing.addTrack(after);
      if (before && after && outgoingShared && room) void room.replaceTrack(before, after).catch(() => undefined);
      else renegotiate = true;
    }
    if (renegotiate && !inLobby) shareOutgoing(memberPeerIds);
  }
  function capVideoBitrate(): void {
    if (destroyed || inLobby || !room || memberPeerIds.size === 0) return;
    const cap = Math.max(MIN_VIDEO_BITRATE, Math.round(MAX_VIDEO_BITRATE / Math.sqrt(memberPeerIds.size)));
    const screenTracks = new Set(screenStream?.getTracks() ?? []);
    const roomPeers = room.getPeers();
    for (const peerId of memberPeerIds) {
      for (const sender of roomPeers[peerId]?.connection?.getSenders() ?? []) {
        if (sender.track?.kind !== 'video' || screenTracks.has(sender.track)) continue;
        try {
          const params = sender.getParameters();
          const [encoding] = params.encodings;
          if (!encoding || encoding.maxBitrate === cap) continue;
          encoding.maxBitrate = cap;
          void sender.setParameters(params).catch(() => undefined);
        } catch {
          continue;
        }
      }
    }
  }
  function welcome(peerId: string): void {
    if (destroyed || inLobby || !room) return;
    if (localCamera?.active) sendCameraNow(peerId);
    if (!board.isEmpty()) for (const part of snapshotParts(board.snapshot())) broadcastBoard({ ...part, snapshot: true }, peerId);
    syncAssets();
    if (outgoing) shareOutgoing([peerId]);
    sendScreenNow(peerId);
    if (screenStream) shareStream(screenStream, peerId, { sessionId, screen: true });
    capVideoBitrate();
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
    const body = message.body;
    const beat = tableBeat(message.ns, body);
    if (beat) clock.beat(message.ns, beat, message.from);
    if (body && typeof body === 'object' && !Array.isArray(body) && peers.get(message.from)?.activity === message.ns) {
      if (message.ns === 'croquis') lastGameBeat.set(message.from, body.t === 'bye' ? 0 : Date.now());
      if (message.ns === 'piste' && body.t === 'beat') lastGameBeat.set(message.from, Date.now());
    }
    options.onApp(message);
  };
  let captionAction: MessageAction<Caption> | null = null;
  const avatarImages = new Map<string, string>();

  const receiveAvatarImage = (value: unknown, owner?: string): void => {
    if (destroyed || !isValidAvatarImage(value)) return;
    if (owner !== undefined) {
      const current = avatarOwners.get(value.id);
      if (current !== undefined && current !== owner && peers.get(current)?.avatar === value.id) return;
      avatarOwners.set(value.id, owner);
      if (avatarOwners.size > MAX_KNOWN_AVATAR_IMAGES * 2) {
        const oldest = avatarOwners.keys().next().value;
        if (oldest !== undefined) avatarOwners.delete(oldest);
      }
    }
    if (avatarImages.get(value.id) === value.image) return;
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
    const introduced = introducedPeerIds();
    if (avatarAction && introduced.length > 0) void avatarAction.send(packet, { target: introduced }).catch(() => undefined);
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

  const members = (): string[] => [sessionId, ...[...peers.values()].filter((peer) => !peer.lobby).map((peer) => peer.id)];
  const active = (ns: string): string[] => [
    ...(activity === ns ? [sessionId] : []),
    ...[...peers.values()]
      .filter(
        (peer) =>
          !peer.lobby &&
          peer.activity === ns &&
          ((ns !== 'piste' && ns !== 'croquis') || Date.now() - (lastGameBeat.get(peer.id) ?? 0) <= 6000),
      )
      .map((peer) => peer.id),
  ];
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
    const sides = sidesOf(item);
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
        if (bytes && (await assetMatches(assetId, bytes))) storeAsset(assetId, bytes);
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
    localChannel?.postMessage({ type: 'board', id: sessionId, board: delta } satisfies LocalChannelMessage);
  };

  const transferFrom = (record: AppRecord): string | undefined => {
    if (record.ns !== 'backgammon' || !record.value || typeof record.value !== 'object' || Array.isArray(record.value) || !record.value.tk)
      return;
    const prior = board.appRecord(record.ns, record.key);
    return prior && prior.editorId !== record.editorId ? prior.editorId : undefined;
  };
  let publishing = Promise.resolve();
  function changeBoard(delta: BoardDelta): void {
    if (destroyed) return;
    const signed = delta.apps || delta.transcript || delta.messages || delta.raceFinishes ? signDelta(identity, delta) : null;
    const move = delta.apps?.some(({ ns }) => ns === 'backgammon' || ns === 'fourrow' || ns === 'bataille');
    const notify = board.apply(delta, { active, members, clock, absentFor, takeover, snapshot: false }, move);
    if (!signed) {
      broadcastBoard(delta);
      return;
    }
    if (delta.apps) {
      delta.apps = delta.apps.filter((record) => board.appRecord(record.ns, record.key) === record);
      if (delta.apps.length === 0) {
        void signed.catch(() => undefined);
        return;
      }
    }
    publishing = Promise.all([publishing, signed])
      .then(() => broadcastBoard(delta))
      .catch(() => undefined)
      .then(notify);
  }

  const speakers = (): Speaker[] => [
    { ...profile, id: sessionId, canTranscribe, transcribeMe, micOn: localCamera?.micEnabled === true && localCamera.active },
    ...[...peers.values()]
      .filter((peer) => !peer.lobby)
      .map((peer) => ({ ...peer, micOn: remoteCameras.get(peer.id)?.micEnabled === true })),
  ];
  const transcribing = (from: string, speaker: string): Speaker | undefined =>
    speakerFor(speakers(), from, speaker, board.transcriptState()?.on === true);
  const finals = new Set<string>();
  const receiveCaption = (caption: Caption, from: string): void => {
    const speaker = transcribing(from, caption.speakerId);
    if (!speaker || destroyed || inLobby) return;
    if (!caption.finalId) {
      options.onCaption({ ...caption, name: speaker.name });
      return;
    }
    if (speaker.id !== sessionId || finals.has(caption.finalId)) return;
    finals.add(caption.finalId);
    if (finals.size > 3000) finals.delete(finals.values().next().value ?? '');
    changeBoard({
      transcript: [
        {
          id: caption.finalId,
          by: sessionId,
          speakerId: sessionId,
          name: profile.name,
          color: profile.color,
          text: caption.text,
          at: Date.now(),
        },
      ],
    });
  };
  const broadcastCaption = (caption: Caption): void => {
    sendToMembers(captionAction, caption);
    if (localChannel)
      void identity
        .sign('caption', caption)
        .then((proof) => {
          if (!destroyed && !inLobby)
            localChannel.postMessage({ type: 'caption', caption, proof, id: sessionId } satisfies LocalChannelMessage);
        })
        .catch(() => undefined);
  };
  let queued = 0;
  let backlog = 0;
  const wireLength = (value: unknown): number => {
    try {
      return JSON.stringify(value).length;
    } catch {
      return 0;
    }
  };
  const pending = new Map<string, Promise<void>>();
  const receiveBoard = (data: unknown, from: string, history: boolean): void => {
    if (!data || typeof data !== 'object' || inLobby || destroyed) return;
    const snapshot = history && (data as BoardDelta).snapshot === true;
    const filtered = screenDelta(data, from, snapshot) as BoardDelta;
    const size = wireLength(filtered);
    if (!size || queued + size > 16 * 1024 * 1024 || backlog >= 512) return;
    queued += size;
    backlog++;
    const apply = async (): Promise<void> => {
      const delta = await authenticate(options.roomId, filtered, from, snapshot);
      if (destroyed || inLobby) return;
      const peer = peers.get(from);
      if (!peer || peer.lobby) return;
      if (delta.messages)
        delta.messages = delta.messages.filter(
          (m) => (snapshot && m.authorId !== from) || (m.name === peer.name && m.color === peer.color && (m.avatar ?? '') === peer.avatar),
        );
      if (!snapshot) {
        if (delta.transcript)
          delta.transcript = delta.transcript.filter(
            (line) => line.name === peer.name && line.color === peer.color && transcribing(from, line.speakerId),
          );
      }
      const departed = delta.apps?.map(transferFrom).find((sid) => sid !== undefined);
      if (departed) {
        takeover ??= (await import('./backgammon/protocol')).validTakeover;
        const remaining = GONE_GRACE_MS - absentFor(departed);
        if (remaining > 0 && remaining < 1000) await wait(Math.ceil(remaining));
        if (destroyed || inLobby || !peers.has(from)) return;
      }
      const election = !snapshot && delta.apps?.find((entry) => entry.key === 'rf');
      if (election) {
        const current = board.appRecord(election.ns, 'rf')?.value;
        if (
          current &&
          typeof current === 'object' &&
          !Array.isArray(current) &&
          typeof current.seat === 'number' &&
          typeof current.g === 'string'
        ) {
          const seat = board.appRecord(election.ns, 's.' + current.seat);
          if (seat && seat.editorId !== from && active(election.ns).includes(seat.editorId)) {
            const remaining = clock.remaining(seat, current.g);
            if (remaining > 0 && remaining < 1000) await wait(Math.ceil(remaining));
            if (destroyed || inLobby || !peers.has(from)) return;
          }
        }
      }
      board.apply(delta, { active, members, clock, absentFor, takeover, snapshot });
    };
    const previous = pending.get(from);
    const work = (previous ? previous.then(apply) : apply()).catch(() => undefined);
    pending.set(from, work);
    void work.then(() => {
      queued -= size;
      backlog--;
      if (pending.get(from) === work) pending.delete(from);
    });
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
    const packet = makePacket(targetPeerId !== undefined || everyone);
    lastBroadcastAt = performance.now();
    if (targetPeerId) {
      if (cursorAction) {
        void cursorAction.send(packet, { target: targetPeerId }).catch(() => undefined);
      }
      return;
    }
    if (everyone || inLobby) {
      const introduced = introducedPeerIds();
      if (cursorAction && introduced.length > 0) void cursorAction.send(packet, { target: introduced }).catch(() => undefined);
    } else {
      sendToMembers(cursorAction, packet);
    }
    localChannel?.postMessage({ type: 'cursor', contact, packet } satisfies LocalChannelMessage);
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
    void mail
      .then((box) => {
        if (destroyed) return;
        contact = box.contact;
        localChannel.postMessage({ type: 'cursor', contact, packet: makePacket() } satisfies LocalChannelMessage);
      })
      .catch(() => undefined);
    localChannel.onmessage = (event: MessageEvent<LocalChannelMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (inLobby && msg.type !== 'hello' && msg.type !== 'cursor' && msg.type !== 'avatar' && msg.type !== 'bye') return;
      if (msg.type === 'hello' && msg.id !== sessionId) {
        localChannel.postMessage({ type: 'cursor', contact, packet: makePacket() } satisfies LocalChannelMessage);
        if (inLobby) {
          sendAvatarImageNow();
          return;
        }
        if (localCamera?.active) {
          localChannel.postMessage({ type: 'camera', camera: makeCameraPacket(localCamera) } satisfies LocalChannelMessage);
        }
        sendScreenNow();
        if (!board.isEmpty()) {
          localChannel.postMessage({
            type: 'board',
            id: sessionId,
            to: msg.id,
            board: { ...board.snapshot(), snapshot: true },
          } satisfies LocalChannelMessage);
        }
        sendAvatarImageNow();
      } else if (msg.type === 'board') {
        if (msg.id && (!msg.to || msg.to === sessionId)) receiveBoard(msg.board, msg.id, msg.to === sessionId);
      } else if (msg.type === 'reaction' && isValidReaction(msg.reaction)) {
        options.onReaction(msg.reaction);
      } else if (msg.type === 'avatar') {
        receiveAvatarImage(msg.avatarImage);
      } else if (msg.type === 'bean' && isBeanPacket(msg.bean)) {
        options.onBean(msg.bean);
      } else if (msg.type === 'app' && msg.mail?.to === sessionId) {
        const packet = msg.mail;
        void mail
          .then((box) => box.read(packet))
          .then((value) => {
            if (isAppMessage(value) && value.to === sessionId && value.from === packet.sender.id && peers.get(value.from)?.lobby === false)
              receiveApp(value);
          })
          .catch(() => undefined);
      } else if (msg.type === 'app' && isAppMessage(msg.app) && !msg.app.to && peers.get(msg.app.from)?.lobby === false) {
        const app = msg.app;
        void verify(options.roomId, 'app', app.from, app, msg.proof)
          .then((ok) => {
            if (ok && peers.get(app.from)?.lobby === false) receiveApp(app);
          })
          .catch(() => undefined);
      } else if (msg.type === 'city' && isCityPacket(msg.city) && msg.city.id !== sessionId) {
        options.onCity(msg.city);
      } else if (msg.type === 'caption' && isCaption(msg.caption)) {
        const { id, caption, proof } = msg;
        if (id)
          void verify(options.roomId, 'caption', id, caption, proof)
            .then((ok) => {
              if (ok) receiveCaption(caption, id);
            })
            .catch(() => undefined);
      } else if (msg.type === 'assetRequest' && typeof msg.assetId === 'string' && typeof msg.id === 'string') {
        const asset = assets.get(msg.assetId);
        if (asset) {
          localChannel.postMessage({ type: 'asset', assetId: msg.assetId, bytes: asset.bytes, to: msg.id } satisfies LocalChannelMessage);
        }
      } else if (msg.type === 'asset' && msg.to === sessionId && typeof msg.assetId === 'string' && msg.bytes instanceof ArrayBuffer) {
        const { assetId, bytes } = msg;
        void assetMatches(assetId, bytes).then((matches) => {
          if (matches) storeAsset(assetId, bytes);
        });
      } else if (msg.type === 'cursor' && isValidCursorPacket(msg.packet)) {
        if (msg.contact?.id === msg.packet.id) contacts.set(msg.packet.id, msg.contact);
        upsertPeer(msg.packet, 'local');
      } else if (msg.type === 'camera' && isValidCameraPacket(msg.camera)) {
        upsertCamera(msg.camera);
      } else if (msg.type === 'bye' && typeof msg.id === 'string') {
        if (dropPeer(msg.id)) emitPeers();
        forgetTilesOf(msg.id);
      }
    };
    localChannel.postMessage({ type: 'hello', id: sessionId } satisfies LocalChannelMessage);
    localChannel.postMessage({ type: 'cursor', contact, packet: makePacket() } satisfies LocalChannelMessage);
  }

  let keys: RoomKeys | null = null;
  const connect = (): void => {
    if (destroyed) return;
    if (checkSupport().details.webrtc !== 'ok') {
      phase = 'failed';
      recordError(`join-skipped peer-connections=${checkSupport().details.webrtc}`);
      emitStatus();
      return;
    }
    if (!keys) {
      phase = 'failed';
      recordError('join-failed room-key');
      emitStatus();
      return;
    }
    turnAtJoin = getIceState().turn;
    let joined: Room;
    try {
      const config = {
        appId: APP_ID,
        identity: 'none' as const,
        maxReceiveBytes: MAX_RECEIVE_BYTES,
        rtcConfig: { iceServers: getIceState().iceServers },
        rtcPolyfill: trackedPeerConnection(),
      };
      joined = joinRoom(config, keys);
    } catch (error) {
      phase = 'failed';
      recordError(`join-failed ${error instanceof Error ? error.message.slice(0, 120) : 'unknown'}`);
      emitStatus();
      return;
    }
    room = joined;
    setUpRoom(joined);
    phase = 'ready';
    joinedAt = Date.now();
    sendCursorNow();
    emitStatus();
  };

  const detachRoom = (): Room | null => {
    for (const off of unsubscribes.splice(0)) off();
    const previous = room;
    room = null;
    cursorAction = null;
    cameraAction = null;
    boardAction = null;
    reactionAction = null;
    captionAction = null;
    appAction = null;
    cityAction = null;
    beanAction = null;
    avatarAction = null;
    assetAction = null;
    for (const peerId of [...peerWatchers.keys()]) unwatchPeer(peerId);
    webrtcPeerIds.clear();
    memberPeerIds.clear();
    webrtcPeerToClient.clear();
    clientToWebrtcPeer.clear();
    memberSince.clear();
    heldBoards.clear();
    heldStreams.clear();
    heldAvatars.clear();
    joinedPeersAt.clear();
    failures.clear();
    outgoingShared = false;
    if (selfPeerId) previousPeerIds.push(selfPeerId);
    previousPeerIds.splice(0, Math.max(0, previousPeerIds.length - MAX_PREVIOUS_PEER_IDS));
    selfPeerId = '';
    introduction = undefined;
    return previous;
  };

  const connectedClientIds = (): Set<string> => {
    const ids = new Set<string>();
    for (const [peerId, clientId] of webrtcPeerToClient) if (webrtcPeerIds.has(peerId)) ids.add(clientId);
    return ids;
  };

  const interrupted = (pc: RTCPeerConnection): boolean =>
    pc.connectionState === 'disconnected' ||
    pc.connectionState === 'failed' ||
    pc.iceConnectionState === 'disconnected' ||
    pc.iceConnectionState === 'failed';

  const setReconnecting = (clientId: string, on: boolean): void => {
    if (on === reconnecting.has(clientId)) return;
    if (on) reconnecting.set(clientId, Date.now());
    else reconnecting.delete(clientId);
    emitStatus();
  };

  const unwatchPeer = (peerId: string): RTCPeerConnection | undefined => {
    const watcher = peerWatchers.get(peerId);
    watcher?.off();
    peerWatchers.delete(peerId);
    return watcher?.pc;
  };

  const watchPeer = (peerId: string, pc: RTCPeerConnection | null | undefined): void => {
    unwatchPeer(peerId);
    if (!pc) return;
    const onState = (): void => {
      const clientId = webrtcPeerToClient.get(peerId);
      if (!clientId || !memberPeerIds.has(peerId)) return;
      if (interrupted(pc)) setReconnecting(clientId, true);
      else if (pc.connectionState === 'connected') setReconnecting(clientId, false);
    };
    pc.addEventListener('connectionstatechange', onState);
    pc.addEventListener('iceconnectionstatechange', onState);
    peerWatchers.set(peerId, {
      pc,
      off: () => {
        pc.removeEventListener('connectionstatechange', onState);
        pc.removeEventListener('iceconnectionstatechange', onState);
      },
    });
  };

  const rememberAliases = (ids: readonly string[] | undefined): void => {
    if (!ids) return;
    let cleared = false;
    for (const id of ids) {
      aliasPeerIds.add(id);
      if (failures.delete(id)) cleared = true;
    }
    for (const id of aliasPeerIds) {
      if (aliasPeerIds.size <= MAX_ALIAS_PEER_IDS) break;
      aliasPeerIds.delete(id);
    }
    if (cleared) emitStatus();
  };

  const setUpRoom = (room: Room): void => {
    unsubscribes.push(attachMesh(room));
    void room
      .getSelf()
      .then((self) => {
        if (destroyed || currentRoom() !== room) return;
        selfPeerId = self.peerId;
        return identity.sign('peer', selfPeerId).then((proof) => {
          if (destroyed || currentRoom() !== room) return;
          introduction = proof;
          for (const peer of webrtcPeerIds) sendCursorNow(peer);
        });
      })
      .catch(() => undefined);

    const budgets: Array<{ forget: (peerId: string) => void }> = [];
    const limit = <T extends { onReceive: (gate: (context: { peerId: string; byteLength: number }) => boolean) => () => void }>(
      action: T,
      perMessage: number,
      perWindow: number,
      windowMs: number,
    ): T => {
      const budget = peerBudget(perMessage, perWindow, windowMs);
      budgets.push(budget);
      unsubscribes.push(action.onReceive(budget.allow));
      return action;
    };
    const fromMember = (peerId: string): string | undefined => (memberPeerIds.has(peerId) ? webrtcPeerToClient.get(peerId) : undefined);

    const cAction = limit(room.makeAction<CursorPacket>('cursor'), 8 * KB, 2 * MB, 10000);
    cursorAction = cAction;

    const camAction = limit(room.makeAction<CameraTileState>('camera'), 8 * KB, 2 * MB, 10000);
    cameraAction = camAction;

    const applyRemoteBoard = (peerId: string, data: unknown): void => {
      const history = Date.now() - (memberSince.get(peerId) ?? 0) <= SNAPSHOT_GRACE_MS;
      const from = fromMember(peerId);
      if (from) receiveBoard(data, from, history);
    };
    const bAction = limit(room.makeAction<BoardDelta>('board'), 4 * MB, 64 * MB, 30000);
    boardAction = bAction;
    unsubscribes.push(
      bAction.onMessage((data, context) => {
        if (fromMember(context.peerId) === undefined) hold(heldBoards, context.peerId, data);
        else applyRemoteBoard(context.peerId, data);
      }),
    );

    const rAction = limit(room.makeAction<Reaction>('reaction'), 4 * KB, 256 * KB, 10000);
    reactionAction = rAction;
    unsubscribes.push(
      rAction.onMessage((data, context) => {
        const from = fromMember(context.peerId);
        if (from === undefined || !isValidReaction(data)) return;
        const name = peers.get(from)?.name;
        options.onReaction(name === undefined ? data : { ...data, name });
      }),
    );

    const ccAction = limit(room.makeAction<Caption>('caption'), 8 * KB, 1 * MB, 10000);
    captionAction = ccAction;
    unsubscribes.push(
      ccAction.onMessage(async (data, context) => {
        const from = fromMember(context.peerId);
        if (from && isCaption(data)) receiveCaption(data, from);
      }),
    );

    const apAction = limit(room.makeAction<AppMessage>('app'), 256 * KB, 16 * MB, 10000);
    appAction = apAction;
    unsubscribes.push(
      apAction.onMessage(async (data, context) => {
        const from = fromMember(context.peerId);
        if (from === undefined || !isAppMessage(data)) return;
        if (tableBeat(data.ns, data.body)) {
          const { proof, ...message } = data;
          if (message.from !== from || !(await verify(options.roomId, 'app', from, message, proof))) return;
          if (fromMember(context.peerId) !== from || currentRoom() !== room) return;
        }
        receiveApp({ ...data, from });
      }),
    );

    const ctAction = limit(room.makeAction<CityPacket>('city'), 64 * KB, 8 * MB, 10000);
    cityAction = ctAction;
    unsubscribes.push(
      ctAction.onMessage((data, context) => {
        const from = fromMember(context.peerId);
        if (from !== undefined && isCityPacket(data) && data.id === from) options.onCity(data);
      }),
    );

    const bnAction = limit(room.makeAction<BeanPacket>('bean'), 64 * KB, 8 * MB, 10000);
    beanAction = bnAction;
    unsubscribes.push(
      bnAction.onMessage((data, context) => {
        const from = fromMember(context.peerId);
        if (from !== undefined && isBeanPacket(data) && data.id === from) options.onBean(data);
      }),
    );

    const avAction = limit(room.makeAction<AvatarImage>('avatar'), 128 * KB, 2 * MB, 10000);
    avatarAction = avAction;
    unsubscribes.push(
      avAction.onMessage((data, context) => {
        const owner = webrtcPeerToClient.get(context.peerId);
        if (owner === undefined || !isValidAvatarImage(data)) return;
        if (peers.get(owner)?.avatar === data.id) receiveAvatarImage(data, owner);
        else heldAvatars.set(context.peerId, data);
      }),
    );

    const aAction = room.makeAction<string, ArrayBuffer | null>('asset', { kind: 'request' });
    assetAction = aAction;
    unsubscribes.push(
      aAction.onRequest((assetId, context) => {
        const from = fromMember(context.peerId);
        if (from === undefined || typeof assetId !== 'string' || assetId.length > MAX_ASSET_KEY_LENGTH) return null;
        const legacy = assets.get(assetId)?.bytes;
        if (legacy) return legacy;
        return options.onAssetRequest?.(assetId, from) ?? null;
      }),
      aAction.onReceive(({ byteLength }) => byteLength <= MAX_ASSET_BYTES),
    );

    const attachStream = (ownerId: string, stream: MediaStream, meta: StreamMetadata | undefined): void => {
      remoteStreams.set(meta?.screen === true ? `${ownerId}${SCREEN_TILE_SUFFIX}` : ownerId, stream);
      if (!watchedStreams.has(stream)) {
        watchedStreams.add(stream);
        stream.addEventListener('addtrack', emitStreams);
        stream.addEventListener('removetrack', emitStreams);
      }
      emitStreams();
    };
    const acceptStream = (peerId: string, stream: MediaStream, meta: StreamMetadata | undefined): void => {
      const ownerId = fromMember(peerId);
      if (ownerId === undefined) {
        hold(heldStreams, peerId, { stream, meta });
        return;
      }
      if (meta?.sessionId === undefined || meta.sessionId === ownerId) attachStream(ownerId, stream, meta);
    };

    unsubscribes.push(
      cAction.onMessage(async (data, context) => {
        const { peerId } = context;
        if (!isValidCursorPacket(data)) return;
        if (!webrtcPeerToClient.has(peerId) && !(await verify(options.roomId, 'peer', data.id, peerId, data.proof))) return;
        if (destroyed || currentRoom() !== room || !webrtcPeerIds.has(peerId)) return;
        const fresh = !webrtcPeerToClient.has(peerId);
        if (!isValidCursorPacket(data) || !bindPeer(peerId, data.id)) return;
        rememberAliases(data.prev);
        const member = memberPeerIds.has(peerId);
        upsertPeer(member && data.lobby === true ? { ...data, lobby: undefined } : data, 'webrtc');
        const heldAvatar = heldAvatars.get(peerId);
        if (heldAvatar && heldAvatar.id === data.avatar) {
          heldAvatars.delete(peerId);
          receiveAvatarImage(heldAvatar, data.id);
        }
        if (fresh) {
          sendCursorNow(peerId);
          sendAvatarImageNow(peerId);
        }
        if (webrtcPeerIds.has(peerId)) setReconnecting(data.id, false);
        if (data.lobby === true || member) return;
        memberPeerIds.add(peerId);
        memberSince.set(peerId, Date.now());
        welcome(peerId);
        const boards = heldBoards.get(peerId) ?? [];
        heldBoards.delete(peerId);
        for (const held of boards) applyRemoteBoard(peerId, held);
        const streams = heldStreams.get(peerId) ?? [];
        heldStreams.delete(peerId);
        for (const held of streams) acceptStream(peerId, held.stream, held.meta);
      }),
    );

    unsubscribes.push(
      camAction.onMessage((data, context) => {
        const owner = fromMember(context.peerId);
        if (owner === undefined || !isValidCameraPacket(data)) return;
        if (data.id !== owner && data.id !== `${owner}${SCREEN_TILE_SUFFIX}`) return;
        upsertCamera(data);
      }),
    );

    unsubscribes.push(
      room.onPeerStream((stream, context) => {
        const meta = context.metadata as StreamMetadata | undefined;
        acceptStream(context.peerId, stream, {
          sessionId: typeof meta?.sessionId === 'string' ? meta.sessionId : undefined,
          screen: meta?.screen === true,
        });
      }),
    );

    unsubscribes.push(
      room.onPeerJoin(({ peerId }) => {
        webrtcPeerIds.add(peerId);
        watchPeer(peerId, room.getPeers()[peerId]?.connection);
        joinedPeersAt.set(peerId, Date.now());
        failures.delete(peerId);
        emitStatus();
        sendCursorNow(peerId);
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
        const wasMember = memberPeerIds.has(peerId);
        const pc = unwatchPeer(peerId);
        webrtcPeerIds.delete(peerId);
        joinedPeersAt.delete(peerId);
        const clientId = unbindPeer(peerId);
        memberPeerIds.delete(peerId);
        for (const budget of budgets) budget.forget(peerId);
        if (clientId && !connectedClientIds().has(clientId)) {
          if (wasMember && (reconnecting.has(clientId) || (pc && interrupted(pc)))) {
            setReconnecting(clientId, true);
          } else {
            reconnecting.delete(clientId);
            if (dropPeer(clientId)) emitPeers();
            forgetTilesOf(clientId);
          }
        }
        emitStatus();
      }),
    );

    unsubscribes.push(
      room.onError((error) => {
        recordError(errorLine(error));
        if (error.code === 'peer-connect-failed' && !error.turnConfigured) requestIceRetry();
        if (
          (error.code === 'peer-connect-failed' || error.code === 'handshake-failed') &&
          !webrtcPeerIds.has(error.peerId) &&
          !aliasPeerIds.has(error.peerId)
        ) {
          failures.set(error.peerId, Date.now());
        }
        emitStatus();
      }),
    );
  };

  void Promise.all([
    prepareNetwork()
      .then(() => loadIceServers({ timeoutMs: SESSION_ICE_WAIT_MS }))
      .catch(() => undefined),
    roomKeys(options.roomId).then(
      (derived) => {
        keys = derived;
      },
      () => undefined,
    ),
  ]).then(connect);

  const offNet = netStore.subscribe(() => {
    if (destroyed || !room || turnAtJoin || !netStore.getSnapshot().turn) return;
    turnAtJoin = true;
    if (webrtcPeerIds.size > 0) return;
    recordError('rejoin turn=on');
    const previous = detachRoom();
    connect();
    void previous?.leave().catch(() => undefined);
  });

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

  const heartbeat = (): void => {
    sendCursorNow(undefined, true);
    if (localCamera?.active) sendCameraNow();
    sendScreenNow();
    emitStatus();
    syncAssets();
    capVideoBitrate();
  };
  const heartbeatTimer = setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);

  const handleWake = (): void => {
    if (destroyed || document.visibilityState === 'hidden') return;
    heartbeat();
    requestIceRetry();
    if (room && (webrtcPeerIds.size === 0 || failures.size > 0)) reconnectSignaling();
  };
  const networkInfo = (navigator as Navigator & { connection?: EventTarget }).connection;
  document.addEventListener('visibilitychange', handleWake);
  window.addEventListener('pageshow', handleWake);
  window.addEventListener('online', handleWake);
  networkInfo?.addEventListener('change', handleWake);

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    const connected = connectedClientIds();
    for (const [id, at] of reconnecting) {
      if (connected.has(id) || !peers.has(id) || now - at < RECONNECT_GRACE_MS) continue;
      reconnecting.delete(id);
      forgetTilesOf(id);
      emitStatus();
    }
    const kept = (id: string): boolean => connected.has(id) || reconnecting.has(id);
    let peersChanged = false;
    let camerasChanged = false;
    for (const [id, peer] of peers) {
      if (!kept(id) && now - peer.lastSeen > PEER_STALE_MS && dropPeer(id)) peersChanged = true;
    }
    for (const [id, cam] of remoteCameras) {
      if (!kept(id.endsWith(SCREEN_TILE_SUFFIX) ? id.slice(0, -SCREEN_TILE_SUFFIX.length) : id) && now - cam.lastSeen > PEER_STALE_MS) {
        remoteCameras.delete(id);
        camerasChanged = true;
      }
    }
    if (peersChanged) {
      emitPeers();
      emitStatus();
    }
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
      for (const peerId of memberPeerIds) {
        memberSince.set(peerId, Date.now());
        welcome(peerId);
      }
      localChannel?.postMessage({ type: 'hello', id: sessionId } satisfies LocalChannelMessage);
      if (localCamera?.active)
        localChannel?.postMessage({ type: 'camera', camera: makeCameraPacket(localCamera) } satisfies LocalChannelMessage);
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
      localStream = stream;
      syncOutgoing();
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
      if (activity === 'backgammon') noteDeparture(sessionId);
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
      if (!text || destroyed || inLobby || !transcribing(sessionId, line.speakerId)) return;
      const caption = { speakerId: line.speakerId, name: line.name.slice(0, 28), text, finalId: createId() };
      if (line.speakerId === sessionId) receiveCaption(caption, sessionId);
      else broadcastCaption(caption);
    },
    sendCaption(caption) {
      if (!destroyed && !inLobby && isCaption(caption) && transcribing(sessionId, caption.speakerId)) broadcastCaption(caption);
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
      if (screenStream && !inLobby) for (const peerId of memberPeerIds) shareStream(screenStream, peerId, { sessionId, screen: true });
    },
    rollItem(itemId) {
      const members = [...peers.values()].filter((peer) => !peer.lobby).map((peer) => peer.id);
      startRoll(itemId, [sessionId, ...members.slice(0, MAX_ROLL_PARTICIPANTS - 1)].sort());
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
      const beat = tableBeat(ns, body);
      if (beat && to === undefined) {
        clock.beat(ns, beat, sessionId);
        void identity
          .sign('app', message)
          .then((proof) => {
            if (destroyed || inLobby) return;
            sendToMembers(appAction, { ...message, proof });
            localChannel?.postMessage({ type: 'app', app: message, proof } satisfies LocalChannelMessage);
          })
          .catch(() => undefined);
        return;
      }
      if (to === undefined) {
        sendToMembers(appAction, message);
      } else {
        for (const [peerId, clientId] of webrtcPeerToClient) {
          if (clientId === to && memberPeerIds.has(peerId)) void appAction?.send(message, { target: peerId }).catch(() => undefined);
        }
      }
      if (to === undefined) {
        if (localChannel)
          void identity
            .sign('app', message)
            .then((proof) => {
              if (!destroyed && !inLobby) localChannel.postMessage({ type: 'app', app: message, proof } satisfies LocalChannelMessage);
            })
            .catch(() => undefined);
      } else {
        const target = contacts.get(to);
        if (target)
          void mail
            .then((box) => box.send(target, message))
            .then((packet) => {
              if (!destroyed && !inLobby) localChannel?.postMessage({ type: 'app', mail: packet } satisfies LocalChannelMessage);
            })
            .catch(() => undefined);
      }
    },
    setAppState(ns, key, value) {
      if (destroyed || inLobby) return;
      const record: AppRecord = { ns, key, value, rev: (board.appRecord(ns, key)?.rev ?? 0) + 1, editorId: sessionId };
      if (!isAppRecord(record)) return;
      if (!takeover && transferFrom(record)) {
        void import('./backgammon/protocol')
          .then((protocol) => {
            takeover = protocol.validTakeover;
            changeBoard({ apps: [record] });
          })
          .catch(() => undefined);
      } else changeBoard({ apps: [record] });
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
    sendChatMessage(text, files) {
      const trimmed = text.trim().slice(0, MAX_CHAT_TEXT_LENGTH);
      const keys = files?.keys.slice(0, MAX_CHAT_FILES) ?? [];
      const summary = files?.summary.trim().slice(0, MAX_CHAT_TEXT_LENGTH) ?? '';
      if (!trimmed && (keys.length === 0 || !summary)) return;
      changeBoard({
        messages: [
          {
            id: createId(),
            authorId: sessionId,
            name: profile.name,
            color: profile.color,
            avatar: profile.avatar,
            text: trimmed || summary,
            sentAt: Date.now(),
            ...(keys.length > 0 ? { files: keys } : {}),
            ...(keys.length > 0 && !trimmed ? { bare: true } : {}),
          },
        ],
      });
    },
    async requestAsset(clientId, key, request = {}) {
      const peerId = [...memberPeerIds].find((id) => webrtcPeerToClient.get(id) === clientId);
      if (destroyed || inLobby || !assetAction || !peerId) return null;
      const bytes = await assetAction.request(key, {
        target: peerId,
        timeoutMs: request.timeoutMs ?? ASSET_REQUEST_TIMEOUT_MS,
        signal: request.signal,
        onProgress: request.onProgress,
      });
      return toArrayBuffer(bytes);
    },
    restoreAppRecords(records) {
      const valid = records.filter((record) => isAppRecord(record) && record.ns === 'files');
      void authenticate(options.roomId, { apps: valid }, sessionId, true)
        .then((delta) => {
          if (destroyed || inLobby) return;
          board.apply(delta, { active, members, snapshot: true });
          broadcastBoard({ ...delta, snapshot: true });
        })
        .catch(() => undefined);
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
    addImage(image, placement, requestedAssetId) {
      const assetId = requestedAssetId ?? createId();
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
        const { text, color, entries, ...frame } = patch;
        const moved = { ...item, ...frame, rev: item.rev + 1, editorId: sessionId };
        if (moved.kind === 'text') return { ...moved, text: text ?? moved.text, color: color ?? moved.color };
        if (moved.kind === 'spinner') return { ...moved, entries: entries ?? moved.entries };
        return moved;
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
      if (!original) return null;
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
    describe() {
      const now = Date.now();
      const roomPeers = room?.getPeers() ?? {};
      const list: PeerReport[] = Object.entries(roomPeers).map(([peerId, info]) => {
        const clientId = webrtcPeerToClient.get(peerId);
        const peer = clientId ? peers.get(clientId) : undefined;
        const at = joinedPeersAt.get(peerId);
        return {
          id: clientId ?? peerId,
          name: peer?.name,
          state: `${info.connection?.connectionState ?? 'unknown'}${peer?.lobby ? ', in the lobby' : ''}`,
          route: routeOf(info.connection),
          seconds: at === undefined ? undefined : (now - at) / 1000,
        };
      });
      activeFailures();
      for (const [peerId, at] of failures) list.push({ id: peerId, state: 'could not connect', seconds: (now - at) / 1000 });
      return { peers: list, errors: [...errorLog] };
    },
    destroy() {
      closeScope();
      destroyed = true;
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
      for (const peerId of [...peerWatchers.keys()]) unwatchPeer(peerId);
      offNet();
      window.removeEventListener('pagehide', handlePageHide);
      if (outgoing && room) room.removeStream(outgoing);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('pageshow', handleWake);
      window.removeEventListener('online', handleWake);
      networkInfo?.removeEventListener('change', handleWake);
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
