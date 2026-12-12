import { canWrite, competingStart, discardLosingStart, priority, type Audience } from './writers';
import type { Proof } from './identity';
import { isKnownEmoji } from './emoji';
import { STROKE_SHAPES, type StrokeShape } from './strokes';

export const MAX_CHAT_TEXT_LENGTH = 500;
export const MAX_STROKE_POINTS = 3000;
export const MAX_TEXT_ITEM_LENGTH = 500;
export const IMAGE_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;
export const AVATAR_SEED = /^0x[0-9a-f]{40}$/;
export const CUSTOM_AVATAR_ID = /^img-[\w-]{8,64}$/;
const MAX_CHAT_MESSAGES = 200;
const MAX_TRANSCRIPT_LINES = 3000;
export const MAX_TRANSCRIPT_TEXT_LENGTH = 1000;
const MAX_STROKES = 3000;
const MAX_ITEMS = 400;
const MAX_RACE_FINISHES = 64;
const MAX_ROLL_PARTICIPANTS = 16;
const MAX_QUEUED_VIDEOS = 50;
const MAX_SPINNER_ENTRIES = 12;
export const MAX_SPINNER_ENTRY_LENGTH = 24;
export const MAX_TIMER_SECONDS = 24 * 60 * 60;
export const MAX_BANNER_LENGTH = 60;
export const ROOM_THEMES = ['default', 'sand', 'mint', 'sky', 'rose', 'lavender', 'lemon'] as const;
const SECRET_HEX = /^[0-9a-f]{64}$/;
const MAX_ITEM_SIZE = 20000;
const MAX_NAME_LENGTH = 28;
const SHORT_ID = /^[\w-]{1,64}$/;
export const MAX_CHAT_FILES = 10;
const MAX_REV_STEP = 2 ** 24;
const MAX_ERASED_STROKE_IDS = 10000;
const MAX_REMOVED_ITEM_IDS = 4000;
const YOUTUBE_VIDEO_ID = /^[\w-]{11}$/;

export interface ChatMessage {
  proof?: Proof;
  id: string;
  authorId: string;
  name: string;
  color: string;
  avatar?: string;
  text: string;
  sentAt: number;
  files?: string[];
  bare?: boolean;
}

export interface TranscriptLine {
  proof?: Proof;
  id: string;
  speakerId: string;
  name: string;
  color: string;
  text: string;
  at: number;
  by: string;
}

export interface TranscriptState {
  on: boolean;
  startedBy: string;
  startedAt: number;
  rev: number;
  editorId: string;
}

export interface Stroke {
  id: string;
  authorId: string;
  color: string;
  width: number;
  points: number[];
  z?: number;
  shape?: StrokeShape;
  rev?: number;
}

interface ItemFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  rev: number;
  editorId: string;
}

export type ImageItem = ItemFrame & { kind: 'image'; assetId: string; mime: string };
export type StickerItem = ItemFrame & { kind: 'sticker'; emoji: string };
export type TextItem = ItemFrame & { kind: 'text'; text: string; color: string };
export type VideoItem = ItemFrame & {
  kind: 'video';
  videoId: string;
  playing: boolean;
  position: number;
  queue: string[];
  playRev: number;
  playEditorId: string;
  positionAt?: number;
  stage?: boolean;
};
export type DieItem = ItemFrame & { kind: 'die' };
export type CoinItem = ItemFrame & { kind: 'coin' };
export type SpinnerItem = ItemFrame & { kind: 'spinner'; entries: string[] };
export type TimerItem = ItemFrame & {
  kind: 'timer';
  running: boolean;
  remaining: number;
  duration: number;
  timeRev: number;
  timeEditorId: string;
  remainingAt?: number;
};
export type CanvasItem = ImageItem | StickerItem | TextItem | VideoItem | DieItem | CoinItem | SpinnerItem | TimerItem;

export type RoomTheme = (typeof ROOM_THEMES)[number];

export interface RoomLook {
  theme: RoomTheme;
  party: boolean;
  banner: string;
  rev: number;
  editorId: string;
}

export type RacePhase = 'lobby' | 'running';

export interface RaceRecord {
  raceId: string;
  seed: number;
  phase: RacePhase;
  hostId: string;
  startsInMs: number;
  rev: number;
  editorId: string;
  startsAt?: number;
}

export interface RaceFinish {
  proof?: Proof;
  raceId: string;
  playerId: string;
  name: string;
  color: string;
  timeMs: number;
}

export interface Roll {
  itemId: string;
  rollId: string;
  seq: number;
  by: string;
  sides: number;
  participants: string[];
  commits: Record<string, string>;
  reveals: Record<string, string>;
}

export interface BoardDelta {
  snapshot?: boolean;
  messages?: ChatMessage[];
  strokes?: Stroke[];
  erasedStrokeIds?: string[];
  items?: CanvasItem[];
  removedItemIds?: string[];
  rolls?: Roll[];
  room?: RoomLook;
  race?: RaceRecord;
  raceFinishes?: RaceFinish[];
  transcript?: TranscriptLine[];
  transcriptState?: TranscriptState;
  apps?: AppRecord[];
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface AppRecord {
  proof?: Proof;
  ns: string;
  key: string;
  value: JsonValue;
  rev: number;
  editorId: string;
}

const APP_NAMESPACE = /^[a-z][a-z0-9-]{0,23}$/;
const APP_KEY = /^[\w:.-]{1,64}$/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_APP_RECORDS = 2000;
const MAX_APP_VALUE_CHARS = 64_000;

export const isAppNamespace = (ns: string): boolean => APP_NAMESPACE.test(ns);

export function isAppRecord(value: unknown): value is AppRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  if (typeof r.ns !== 'string' || !APP_NAMESPACE.test(r.ns) || typeof r.key !== 'string' || !APP_KEY.test(r.key)) return false;
  if (RESERVED_KEYS.has(r.key) || RESERVED_KEYS.has(r.ns)) return false;
  if (!Number.isSafeInteger(r.rev) || (r.rev as number) < 0 || typeof r.editorId !== 'string' || r.editorId.length > 64) return false;
  try {
    const size = JSON.stringify(r).length;
    return (
      size <= MAX_APP_VALUE_CHARS ||
      (size <= MAX_APP_VALUE_CHARS + 512 && (JSON.stringify(r.value ?? null)?.length ?? 0) <= MAX_APP_VALUE_CHARS)
    );
  } catch {
    return false;
  }
}

export interface Board {
  apply: (delta: unknown, audience?: Audience, deferApps?: boolean) => (() => void) | undefined;
  snapshot: () => BoardDelta;
  isEmpty: () => boolean;
  lastStrokeIdBy: (authorId: string) => string | null;
  item: (id: string) => CanvasItem | undefined;
  wireItem: (id: string) => CanvasItem | undefined;
  topZ: () => number;
  bottomZ: () => number;
  imageMimeByAssetId: () => Map<string, string>;
  items: () => CanvasItem[];
  rolls: () => Roll[];
  room: () => RoomLook | null;
  race: () => RaceRecord | null;
  raceFinishes: () => RaceFinish[];
  transcriptState: () => TranscriptState | null;
  appRecord: (ns: string, key: string) => AppRecord | undefined;
}

interface BoardListeners {
  onMessagesChange: (messages: ChatMessage[]) => void;
  onStrokesChange: (strokes: Stroke[]) => void;
  onItemsChange: (items: CanvasItem[]) => void;
  onRollsChange: () => void;
  onRoomChange: (room: RoomLook) => void;
  onTranscriptChange: (lines: TranscriptLine[], state: TranscriptState | null) => void;
  onRaceChange: () => void;
  onAppsChange: (records: AppRecord[]) => void;
}

export function timerRemainingNow(item: TimerItem): number {
  if (!item.running || item.remainingAt === undefined) return item.remaining;
  return Math.max(0, item.remaining - (performance.now() - item.remainingAt) / 1000);
}

export function videoPositionNow(item: VideoItem): number {
  if (!item.playing || item.positionAt === undefined) return item.position;
  return item.position + (performance.now() - item.positionAt) / 1000;
}

export function isAvatarRef(value: unknown): value is string {
  return typeof value === 'string' && (AVATAR_SEED.test(value) || CUSTOM_AVATAR_ID.test(value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isShortId(value: unknown): value is string {
  return typeof value === 'string' && SHORT_ID.test(value);
}

function revAllowed(rev: number, known: number | undefined): boolean {
  return Number.isSafeInteger(rev) && rev >= 0 && rev <= (known ?? 0) + MAX_REV_STEP;
}

function forgetOldest(set: Set<string>, limit: number): void {
  for (const id of set) {
    if (set.size <= limit) return;
    set.delete(id);
  }
}

function parseSecrets(value: unknown, participants: readonly string[]): Record<string, string> | null {
  if (typeof value !== 'object' || value === null) return null;
  const secrets: Record<string, string> = {};
  for (const [participant, secret] of Object.entries(value)) {
    if (!participants.includes(participant) || typeof secret !== 'string' || !SECRET_HEX.test(secret)) return null;
    secrets[participant] = secret;
  }
  return secrets;
}

export function sidesOf(item: CanvasItem | undefined): number {
  return item?.kind === 'die' ? 6 : item?.kind === 'coin' ? 2 : item?.kind === 'spinner' ? item.entries.length : 0;
}

function parseRoll(value: unknown): Roll | null {
  if (typeof value !== 'object' || value === null) return null;
  const { itemId, rollId, seq, by, sides, participants } = value as Record<string, unknown>;
  if (!isShortId(itemId) || !isShortId(rollId) || !isShortId(by) || !isFiniteNumber(seq)) return null;
  if (!isIndexBelow(sides, 65) || sides < 2 || !Array.isArray(participants)) return null;
  if (participants.length === 0 || participants.length > MAX_ROLL_PARTICIPANTS || !participants.every(isShortId)) return null;
  const commits = parseSecrets((value as Record<string, unknown>).commits, participants);
  const reveals = parseSecrets((value as Record<string, unknown>).reveals, participants);
  if (
    !commits ||
    !reveals ||
    new Set(participants).size !== participants.length ||
    !participants.includes(by) ||
    participants.some((id) => RESERVED_KEYS.has(id))
  )
    return null;
  return { itemId, rollId, seq, by, sides, participants, commits, reveals };
}

const MAX_RACE_COUNTDOWN_MS = 60_000;
const MAX_RACE_AGE_MS = 60 * 60 * 1000;

function parseRace(value: unknown): RaceRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const { raceId, seed, phase, hostId, startsInMs, rev, editorId } = value as Record<string, unknown>;
  if (!isShortId(raceId) || !isShortId(hostId) || !isShortId(editorId) || (phase !== 'lobby' && phase !== 'running')) return null;
  if (!Number.isSafeInteger(seed) || !isFiniteNumber(startsInMs) || !isFiniteNumber(rev)) return null;
  if (startsInMs > MAX_RACE_COUNTDOWN_MS || startsInMs < -MAX_RACE_AGE_MS) return null;
  return { raceId, seed: seed as number, phase, hostId, startsInMs, rev, editorId };
}

function parseRaceFinish(value: unknown): RaceFinish | null {
  if (typeof value !== 'object' || value === null) return null;
  const { raceId, playerId, name, color, timeMs } = value as Record<string, unknown>;
  if (!isShortId(raceId) || !isShortId(playerId) || typeof name !== 'string' || name.length > MAX_NAME_LENGTH) return null;
  if (typeof color !== 'string' || !HEX_COLOR.test(color) || !isFiniteNumber(timeMs) || timeMs <= 0 || timeMs > MAX_RACE_AGE_MS)
    return null;
  return value as RaceFinish;
}

function parseRoomLook(value: unknown): RoomLook | null {
  if (typeof value !== 'object' || value === null) return null;
  const { theme, party, banner, rev, editorId } = value as Record<string, unknown>;
  const knownTheme = ROOM_THEMES.find((candidate) => candidate === theme);
  if (!knownTheme || typeof party !== 'boolean' || typeof banner !== 'string' || banner.length > MAX_BANNER_LENGTH) return null;
  if (!isFiniteNumber(rev) || !isShortId(editorId)) return null;
  return { theme: knownTheme, party, banner, rev, editorId };
}

function isIndexBelow(value: unknown, limit: number): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < limit;
}

function isValidChatMessage(value: unknown): value is ChatMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    isShortId(m.id) &&
    isShortId(m.authorId) &&
    typeof m.name === 'string' &&
    m.name.length <= MAX_NAME_LENGTH &&
    typeof m.color === 'string' &&
    HEX_COLOR.test(m.color) &&
    (m.avatar === undefined || isAvatarRef(m.avatar)) &&
    typeof m.text === 'string' &&
    m.text.length > 0 &&
    m.text.length <= MAX_CHAT_TEXT_LENGTH &&
    isFiniteNumber(m.sentAt) &&
    m.sentAt >= 0 &&
    (m.files === undefined || (Array.isArray(m.files) && m.files.length <= MAX_CHAT_FILES && m.files.every(isShortId))) &&
    (m.bare === undefined || (m.bare === true && Array.isArray(m.files) && m.files.length > 0))
  );
}

function isValidTranscriptLine(value: unknown): value is TranscriptLine {
  if (typeof value !== 'object' || value === null) return false;
  const l = value as Record<string, unknown>;
  return (
    isShortId(l.id) &&
    isShortId(l.speakerId) &&
    isShortId(l.by) &&
    typeof l.name === 'string' &&
    l.name.length <= MAX_NAME_LENGTH &&
    typeof l.color === 'string' &&
    HEX_COLOR.test(l.color) &&
    typeof l.text === 'string' &&
    l.text.length > 0 &&
    l.text.length <= MAX_TRANSCRIPT_TEXT_LENGTH &&
    isFiniteNumber(l.at) &&
    l.at >= 0
  );
}

function parseTranscriptState(value: unknown): TranscriptState | null {
  if (typeof value !== 'object' || value === null) return null;
  const { on, startedBy, startedAt, rev, editorId } = value as Record<string, unknown>;
  if (typeof on !== 'boolean' || typeof startedBy !== 'string' || startedBy.length > MAX_NAME_LENGTH || !isFiniteNumber(startedAt))
    return null;
  if (!isFiniteNumber(rev) || !isShortId(editorId)) return null;
  return { on, startedBy, startedAt, rev, editorId };
}

function isValidStroke(value: unknown): value is Stroke {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    isShortId(s.id) &&
    isShortId(s.authorId) &&
    typeof s.color === 'string' &&
    HEX_COLOR.test(s.color) &&
    typeof s.width === 'number' &&
    s.width > 0 &&
    s.width <= 64 &&
    Array.isArray(s.points) &&
    s.points.length >= 2 &&
    s.points.length % 2 === 0 &&
    s.points.length <= MAX_STROKE_POINTS * 2 &&
    (s.z === undefined || isFiniteNumber(s.z)) &&
    (s.rev === undefined || isFiniteNumber(s.rev)) &&
    (s.shape === undefined || (typeof s.shape === 'string' && STROKE_SHAPES.includes(s.shape) && s.points.length === 4)) &&
    s.points.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
  );
}

function parseItem(value: unknown): CanvasItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const { id, x, y, width, height, z, rev, editorId } = v;
  if (!isShortId(id) || !isShortId(editorId)) return null;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z) || !isFiniteNumber(rev)) return null;
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  if (width <= 0 || height <= 0 || width > MAX_ITEM_SIZE || height > MAX_ITEM_SIZE) return null;
  const frame = { id, x, y, width, height, z, rev, editorId };

  if (v.kind === 'image') {
    if (!isShortId(v.assetId) || typeof v.mime !== 'string' || !IMAGE_MIME_TYPES.includes(v.mime)) return null;
    return { ...frame, kind: 'image', assetId: v.assetId, mime: v.mime };
  }
  if (v.kind === 'sticker') {
    return isKnownEmoji(v.emoji) ? { ...frame, kind: 'sticker', emoji: v.emoji } : null;
  }
  if (v.kind === 'text') {
    if (typeof v.text !== 'string' || v.text.length > MAX_TEXT_ITEM_LENGTH) return null;
    if (typeof v.color !== 'string' || !HEX_COLOR.test(v.color)) return null;
    return { ...frame, kind: 'text', text: v.text, color: v.color };
  }
  if (v.kind === 'video') {
    if (typeof v.videoId !== 'string' || !YOUTUBE_VIDEO_ID.test(v.videoId) || typeof v.playing !== 'boolean') return null;
    if (!isFiniteNumber(v.position) || v.position < 0 || !isFiniteNumber(v.playRev) || !isShortId(v.playEditorId)) return null;
    const queue = v.queue === undefined ? [] : v.queue;
    if (!Array.isArray(queue) || queue.length > MAX_QUEUED_VIDEOS) return null;
    if (!queue.every((queued): queued is string => typeof queued === 'string' && YOUTUBE_VIDEO_ID.test(queued))) return null;
    return {
      ...frame,
      kind: 'video',
      videoId: v.videoId,
      playing: v.playing,
      position: v.position,
      queue,
      playRev: v.playRev,
      playEditorId: v.playEditorId,
      ...(v.stage === true ? { stage: true } : {}),
    };
  }
  if (v.kind === 'die' || v.kind === 'coin') return { ...frame, kind: v.kind };
  if (v.kind === 'spinner') {
    const { entries } = v;
    if (!Array.isArray(entries) || entries.length < 2 || entries.length > MAX_SPINNER_ENTRIES) return null;
    const valid = entries.every(
      (entry): entry is string => typeof entry === 'string' && entry.length > 0 && entry.length <= MAX_SPINNER_ENTRY_LENGTH,
    );
    return valid ? { ...frame, kind: 'spinner', entries } : null;
  }
  if (v.kind === 'timer') {
    const { running, remaining, duration, timeRev, timeEditorId } = v;
    if (typeof running !== 'boolean' || !isFiniteNumber(remaining) || !isFiniteNumber(duration) || !isFiniteNumber(timeRev)) return null;
    if (remaining < 0 || remaining > MAX_TIMER_SECONDS || duration < 0 || duration > MAX_TIMER_SECONDS || !isShortId(timeEditorId))
      return null;
    return { ...frame, kind: 'timer', running, remaining, duration, timeRev, timeEditorId };
  }
  return null;
}

function isNewer(rev: number, editorId: string, knownRev: number, knownEditorId: string): boolean {
  return rev > knownRev || (rev === knownRev && editorId > knownEditorId);
}

function stampLocalClock(item: CanvasItem): CanvasItem {
  if (item.kind === 'video') return { ...item, positionAt: performance.now() };
  if (item.kind === 'timer') return { ...item, remainingAt: performance.now() };
  return item;
}

function itemRevsAllowed(incoming: CanvasItem, known: CanvasItem | undefined): boolean {
  if (!revAllowed(incoming.rev, known?.rev)) return false;
  if (incoming.kind === 'video') return revAllowed(incoming.playRev, known?.kind === 'video' ? known.playRev : undefined);
  if (incoming.kind === 'timer') return revAllowed(incoming.timeRev, known?.kind === 'timer' ? known.timeRev : undefined);
  return true;
}

function mergeItem(incoming: CanvasItem, known: CanvasItem | undefined): CanvasItem | null {
  if (!itemRevsAllowed(incoming, known)) return null;
  if (!known) return stampLocalClock(incoming);
  const frameIsNewer = isNewer(incoming.rev, incoming.editorId, known.rev, known.editorId);
  if (incoming.kind === 'video' && known.kind === 'video') {
    const playbackIsNewer = isNewer(incoming.playRev, incoming.playEditorId, known.playRev, known.playEditorId);
    if (!frameIsNewer && !playbackIsNewer) return null;
    const frame = frameIsNewer ? incoming : known;
    const playback = playbackIsNewer ? { ...incoming, positionAt: performance.now() } : known;
    const { videoId, playing, position, queue, playRev, playEditorId, positionAt } = playback;
    return { ...frame, videoId, playing, position, queue, playRev, playEditorId, positionAt };
  }
  if (incoming.kind === 'timer' && known.kind === 'timer') {
    const timeIsNewer = isNewer(incoming.timeRev, incoming.timeEditorId, known.timeRev, known.timeEditorId);
    if (!frameIsNewer && !timeIsNewer) return null;
    const frame = frameIsNewer ? incoming : known;
    const time = timeIsNewer ? { ...incoming, remainingAt: performance.now() } : known;
    const { running, remaining, duration, timeRev, timeEditorId, remainingAt } = time;
    return { ...frame, running, remaining, duration, timeRev, timeEditorId, remainingAt };
  }
  return frameIsNewer && incoming.kind === known.kind ? incoming : null;
}

function toWireItem(item: CanvasItem): CanvasItem {
  if (item.kind === 'video') {
    const { positionAt: _localClock, ...wire } = item;
    return { ...wire, position: videoPositionNow(item) };
  }
  if (item.kind === 'timer') {
    const { remainingAt: _localClock, ...wire } = item;
    return { ...wire, remaining: timerRemainingNow(item) };
  }
  return item;
}

export function createBoard(listeners: BoardListeners): Board {
  const displayedAt = new WeakMap<object, number>();
  const messages = new Map<string, ChatMessage>();
  const strokes = new Map<string, Stroke>();
  const erasedStrokeIds = new Set<string>();
  const items = new Map<string, CanvasItem>();
  const removedItemIds = new Set<string>();
  const rolls = new Map<string, Roll>();
  let room: RoomLook | null = null;
  const transcript = new Map<string, TranscriptLine>();
  let transcriptState: TranscriptState | null = null;

  const mergeTranscript = (incoming: unknown[]): boolean => {
    let changed = false;
    for (const line of incoming) {
      if (!isValidTranscriptLine(line) || transcript.has(line.id)) continue;
      displayedAt.set(line, Math.min(line.at, Date.now()));
      transcript.set(line.id, line);
      changed = true;
    }
    return changed;
  };

  const adoptTranscriptState = (value: unknown): boolean => {
    const incoming = parseTranscriptState(value);
    if (!incoming || !revAllowed(incoming.rev, transcriptState?.rev)) return false;
    if (transcriptState && !isNewer(incoming.rev, incoming.editorId, transcriptState.rev, transcriptState.editorId)) return false;
    transcriptState = incoming;
    return true;
  };

  const emitTranscript = (): void => {
    const sorted = [...transcript.values()]
      .map((l) => ({ ...l, at: displayedAt.get(l) ?? l.at }))
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
    for (const dropped of sorted.splice(0, Math.max(0, sorted.length - MAX_TRANSCRIPT_LINES))) transcript.delete(dropped.id);
    listeners.onTranscriptChange(sorted, transcriptState);
  };

  const mergeRolls = (incoming: unknown[]): boolean => {
    let changed = false;
    for (const raw of incoming) {
      const roll = parseRoll(raw);
      if (!roll || roll.sides !== sidesOf(items.get(roll.itemId))) continue;
      const known = rolls.get(roll.itemId);
      if (!revAllowed(roll.seq, known?.seq)) continue;
      if (!known || roll.seq > known.seq || (roll.seq === known.seq && roll.rollId > known.rollId)) {
        rolls.set(roll.itemId, roll);
        changed = true;
      } else if (
        roll.rollId === known.rollId &&
        roll.seq === known.seq &&
        roll.by === known.by &&
        roll.participants.join(',') === known.participants.join(',')
      ) {
        const merged = { ...known, commits: { ...roll.commits, ...known.commits }, reveals: { ...roll.reveals, ...known.reveals } };
        const grew =
          Object.keys(merged.commits).length > Object.keys(known.commits).length ||
          Object.keys(merged.reveals).length > Object.keys(known.reveals).length;
        if (!grew) continue;
        rolls.set(roll.itemId, merged);
        changed = true;
      }
    }
    return changed;
  };

  const apps = new Map<string, AppRecord>();
  let appVersion = 0;

  const waiting = new Map<string, AppRecord>();
  const mergeApps = (incoming: AppRecord[], audience: Audience): boolean => {
    let changed = false;
    const seen = new Set<string>();
    for (const raw of incoming) {
      const id = `${raw.ns}/${raw.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const known = apps.get(id);
      if (!revAllowed(raw.rev, known?.rev)) continue;
      if (known && !isNewer(raw.rev, raw.editorId, known.rev, known.editorId)) continue;
      if (!known && apps.size >= MAX_APP_RECORDS) continue;
      if (!canWrite(raw, apps, audience)) {
        if (
          !audience.snapshot &&
          raw.key === 'flow' &&
          (raw.ns === 'misterwhite' || raw.ns === 'piste') &&
          audience.active(raw.ns).sort()[0] === raw.editorId
        ) {
          waiting.set(id + '/' + raw.rev, raw);
          if (waiting.size > 8) waiting.delete(waiting.keys().next().value ?? '');
        }
        continue;
      }
      if (known && competingStart(raw, known)) {
        discardLosingStart(known, apps);
        for (const [token, candidate] of waiting) if (candidate.ns === raw.ns) waiting.delete(token);
      }
      apps.set(id, raw);
      audience.clock?.observe(raw);
      changed = true;
      for (const [token, candidate] of waiting) {
        if (candidate.ns !== raw.ns) continue;
        const key = candidate.ns + '/flow';
        if ((apps.get(key)?.rev ?? 0) >= candidate.rev) waiting.delete(token);
        else if (canWrite(candidate, apps, { ...audience, snapshot: false })) {
          apps.set(key, candidate);
          waiting.delete(token);
        }
      }
    }
    return changed;
  };

  let race: RaceRecord | null = null;
  const raceFinishes = new Map<string, RaceFinish>();

  const adoptRace = (value: unknown): boolean => {
    const incoming = parseRace(value);
    if (!incoming || !revAllowed(incoming.rev, race?.rev)) return false;
    if (race && !isNewer(incoming.rev, incoming.editorId, race.rev, race.editorId)) return false;
    if (race?.raceId !== incoming.raceId) raceFinishes.clear();
    race = { ...incoming, startsAt: performance.now() + incoming.startsInMs };
    return true;
  };

  const mergeRaceFinishes = (incoming: unknown[], audience: Audience): boolean => {
    if (race?.phase !== 'running') return false;
    const participants = new Set(audience.active('race'));
    let changed = false;
    for (const raw of incoming) {
      const finish = parseRaceFinish(raw);
      if (!finish || finish.raceId !== race?.raceId || !participants.has(finish.playerId)) continue;
      const known = raceFinishes.get(finish.playerId);
      if (!known && raceFinishes.size >= MAX_RACE_FINISHES) continue;
      if (known && known.timeMs <= finish.timeMs) continue;
      raceFinishes.set(finish.playerId, finish);
      changed = true;
    }
    return changed;
  };

  const adoptRoom = (value: unknown): boolean => {
    const incoming = parseRoomLook(value);
    if (!incoming || !revAllowed(incoming.rev, room?.rev)) return false;
    if (room && !isNewer(incoming.rev, incoming.editorId, room.rev, room.editorId)) return false;
    room = incoming;
    return true;
  };

  const emitMessages = (): void => {
    const sorted = [...messages.values()]
      .map((m) => ({ ...m, sentAt: displayedAt.get(m) ?? m.sentAt }))
      .sort((a, b) => a.sentAt - b.sentAt);
    for (const dropped of sorted.splice(0, Math.max(0, sorted.length - MAX_CHAT_MESSAGES))) messages.delete(dropped.id);
    listeners.onMessagesChange(sorted);
  };

  const eraseStrokes = (ids: unknown[]): boolean => {
    let changed = false;
    for (const id of ids) {
      if (!isShortId(id)) continue;
      erasedStrokeIds.delete(id);
      erasedStrokeIds.add(id);
      if (strokes.delete(id)) changed = true;
    }
    forgetOldest(erasedStrokeIds, MAX_ERASED_STROKE_IDS);
    return changed;
  };

  const mergeStrokes = (incoming: unknown[]): boolean => {
    let changed = false;
    const seen = new Set<string>();
    for (const stroke of incoming) {
      if (!isValidStroke(stroke) || erasedStrokeIds.has(stroke.id) || seen.has(stroke.id)) continue;
      seen.add(stroke.id);
      const known = strokes.get(stroke.id);
      if (stroke.rev !== undefined && !revAllowed(stroke.rev, known?.rev)) continue;
      const isLongerVersion = known !== undefined && stroke.points.length > known.points.length;
      const isLaterVersion = known !== undefined && (stroke.rev ?? 0) > (known.rev ?? 0);
      const isNew = known === undefined && strokes.size < MAX_STROKES;
      if (!isLongerVersion && !isLaterVersion && !isNew) continue;
      strokes.set(stroke.id, stroke);
      changed = true;
    }
    return changed;
  };

  const mergeMessages = (incoming: unknown[]): boolean => {
    let changed = false;
    for (const message of incoming) {
      if (!isValidChatMessage(message) || messages.has(message.id)) continue;
      displayedAt.set(message, Math.min(message.sentAt, Date.now()));
      messages.set(message.id, message);
      changed = true;
    }
    return changed;
  };

  const removeItems = (ids: unknown[]): boolean => {
    let changed = false;
    for (const id of ids) {
      if (!isShortId(id)) continue;
      removedItemIds.delete(id);
      removedItemIds.add(id);
      rolls.delete(id);
      if (items.delete(id)) changed = true;
    }
    forgetOldest(removedItemIds, MAX_REMOVED_ITEM_IDS);
    return changed;
  };

  const mergeItems = (incoming: unknown[]): boolean => {
    let changed = false;
    const seen = new Set<string>();
    for (const raw of incoming) {
      const parsed = parseItem(raw);
      if (!parsed || removedItemIds.has(parsed.id) || seen.has(parsed.id)) continue;
      seen.add(parsed.id);
      const known = items.get(parsed.id);
      if (!known && items.size >= MAX_ITEMS) continue;
      const merged = mergeItem(parsed, known);
      if (!merged) continue;
      if (sidesOf(known) !== sidesOf(merged)) rolls.delete(merged.id);
      items.set(merged.id, merged);
      changed = true;
    }
    return changed;
  };

  return {
    apply(delta, audience, deferApps) {
      if (typeof delta !== 'object' || delta === null) return;
      const d = delta as Record<string, unknown>;
      const erased = Array.isArray(d.erasedStrokeIds) && eraseStrokes(d.erasedStrokeIds);
      const drawn = Array.isArray(d.strokes) && mergeStrokes(d.strokes);
      const priorRolls = rolls.size;
      const removed = Array.isArray(d.removedItemIds) && removeItems(d.removedItemIds);
      const placed = Array.isArray(d.items) && mergeItems(d.items);
      if (Array.isArray(d.messages) && mergeMessages(d.messages)) emitMessages();
      if (erased || drawn) listeners.onStrokesChange([...strokes.values()]);
      if (removed || placed) listeners.onItemsChange([...items.values()].sort((a, b) => a.z - b.z || a.id.localeCompare(b.id)));
      if ((Array.isArray(d.rolls) && mergeRolls(d.rolls)) || priorRolls !== rolls.size) listeners.onRollsChange();
      if (adoptRoom(d.room) && room) listeners.onRoomChange(room);
      const raceChanged = adoptRace(d.race);
      const finished = audience && Array.isArray(d.raceFinishes) && mergeRaceFinishes(d.raceFinishes, audience);
      if (raceChanged || finished) listeners.onRaceChange();
      const heard = Array.isArray(d.transcript) && mergeTranscript(d.transcript);
      if (adoptTranscriptState(d.transcriptState) || heard) emitTranscript();
      if (
        audience &&
        Array.isArray(d.apps) &&
        mergeApps(
          d.apps.filter(isAppRecord).sort((a, b) => priority(a) - priority(b)),
          audience,
        )
      ) {
        const version = ++appVersion;
        const notify = (): void => {
          if (version === appVersion) listeners.onAppsChange([...apps.values()]);
        };
        if (deferApps) return notify;
        notify();
      }
      return undefined;
    },
    snapshot: () => ({
      messages: [...messages.values()],
      strokes: [...strokes.values()],
      erasedStrokeIds: [...erasedStrokeIds],
      items: [...items.values()].map(toWireItem),
      removedItemIds: [...removedItemIds],
      rolls: [...rolls.values()].filter((roll) => items.has(roll.itemId)),
      ...(room ? { room } : {}),
      ...(race ? { race: { ...race, startsAt: undefined, startsInMs: Math.round((race.startsAt ?? 0) - performance.now()) } } : {}),
      raceFinishes: [...raceFinishes.values()],
      transcript: [...transcript.values()],
      ...(transcriptState ? { transcriptState } : {}),
      apps: [...apps.values()].sort((a, b) => priority(a) - priority(b)),
    }),
    isEmpty: () =>
      messages.size + strokes.size + erasedStrokeIds.size + items.size + removedItemIds.size + transcript.size + apps.size === 0 &&
      room === null &&
      race === null &&
      transcriptState === null,
    lastStrokeIdBy(authorId) {
      let lastId: string | null = null;
      for (const stroke of strokes.values()) {
        if (stroke.authorId === authorId) lastId = stroke.id;
      }
      return lastId;
    },
    item: (id) => items.get(id),
    wireItem(id) {
      const item = items.get(id);
      return item ? toWireItem(item) : undefined;
    },
    topZ: () => Math.max(0, ...[...items.values()].map((item) => item.z), ...[...strokes.values()].map((stroke) => stroke.z ?? 0)),
    bottomZ: () => Math.min(0, ...[...items.values()].map((item) => item.z), ...[...strokes.values()].map((stroke) => stroke.z ?? 0)),
    items: () => [...items.values()],
    rolls: () => [...rolls.values()],
    room: () => room,
    race: () => race,
    transcriptState: () => transcriptState,
    appRecord: (ns, key) => apps.get(`${ns}/${key}`),
    raceFinishes: () => [...raceFinishes.values()].sort((a, b) => a.timeMs - b.timeMs),
    imageMimeByAssetId() {
      const mimeByAssetId = new Map<string, string>();
      for (const item of items.values()) {
        if (item.kind === 'image') mimeByAssetId.set(item.assetId, item.mime);
      }
      return mimeByAssetId;
    },
  };
}
