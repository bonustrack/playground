import { translate } from '../language';
import type { AppRecord, JsonValue } from '../board';
import type { AssetRequestOptions, ChatFiles } from '../presence';
import { chunkCount, chunkLength, digest, DIGEST_BYTES, hashBlob, sameDigest, toHex } from './hash';
import {
  fileValue,
  folderValue,
  CHUNK_BYTES,
  formatBytes,
  isFileKey,
  isFolderKey,
  isHash,
  kindOf,
  limitText,
  MAX_FILE_BYTES,
  MAX_FILES_AT_ONCE,
  MAX_FILES_PER_OWNER,
  MAX_FOLDER_DEPTH,
  MAX_FOLDERS,
  MAX_ROOM_FILES,
  normalizeMime,
  parseFile,
  parseFolder,
  previewKindOf,
  sanitizeName,
  type FileKind,
  type FileRecord,
  type FileSource,
  type FolderRecord,
  type PreviewKind,
  type Uploader,
} from './model';
import { contentId, openStore, type FileStore, type StoredMeta } from './store';
import { makeThumbnail } from './thumbs';

const PART_KEY = /^f:([0-9a-f]{64}):(m|\d{1,4})$/;
const PREFIX_LENGTH = 24;
const PREFIX = /^[0-9a-f]{24}$/;
const MAX_HAVE_ENTRIES = 2000;
const CACHE_BUDGET_BYTES = 512 * 1024 * 1024;
const REQUESTS_PER_SOURCE = 4;
const MAX_REQUESTS = 16;
const MAX_STRIKES = 2;
const PART_TIMEOUT_MS = 30_000;
const MANIFEST_TIMEOUT_MS = 20_000;
const SETTLE_MS = 2500;
const ANNOUNCE_DEBOUNCE_MS = 400;
const PERSIST_DEBOUNCE_MS = 800;
const EMIT_THROTTLE_MS = 100;
const SERVES_PER_PEER = 8;
const SERVE_BURST = 256;
const SERVE_REFILL_PER_SECOND = 64;
const BUSY_COOLDOWN_MS = 600;
const MESSAGES_PER_WINDOW = 30;
const MESSAGE_WINDOW_MS = 10_000;
const TOUCH_EVERY_MS = 60_000;
const SAVE_SPACING_MS = 350;

export interface EngineDeps {
  ownerId: string;
  roomId: string;
  me: () => Uploader;
  write: (key: string, value: JsonValue) => void;
  restore: (records: AppRecord[]) => void;
  send: (body: JsonValue, to?: string) => void;
  request: (clientId: string, key: string, options: AssetRequestOptions) => Promise<ArrayBuffer | null>;
  postChat: (text: string, files: ChatFiles) => void;
  removeAsset: (assetId: string) => void;
}

export interface PlaygroundImage {
  assetId: string;
  mime: string;
  url: string | null | undefined;
}

export type ContentState =
  | { phase: 'local' }
  | { phase: 'fetching'; progress: number }
  | { phase: 'waiting' }
  | { phase: 'failed'; reason: string }
  | { phase: 'idle' };

export interface FileEntry extends FileRecord {
  kind: FileKind;
  preview: PreviewKind | null;
  mine: boolean;
  recorded: boolean;
  url: string | null | undefined;
}

export interface FolderEntry extends FolderRecord {
  mine: boolean;
}

export interface Upload {
  id: string;
  name: string;
  size: number;
  mime: string;
  kind: FileKind;
  progress: number;
  error: string | null;
  local: File;
}

export interface OutboxItem {
  id: string;
  text: string;
  uploads: Upload[];
  failed: boolean;
}

export interface FilesSnapshot {
  ready: boolean;
  settled: boolean;
  files: readonly FileEntry[];
  folders: readonly FolderEntry[];
  byKey: ReadonlyMap<string, FileEntry>;
  content: ReadonlyMap<string, ContentState>;
  holders: ReadonlyMap<string, number>;
  draft: readonly Upload[];
  outbox: readonly OutboxItem[];
  uploads: readonly Upload[];
}

export interface FilesEngine {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => FilesSnapshot;
  setRecords: (records: readonly AppRecord[]) => void;
  setPeers: (clientIds: readonly string[]) => void;
  setPlayground: (images: readonly PlaygroundImage[]) => void;
  receive: (body: JsonValue, from: string) => void;
  serve: (key: string, from: string | null) => Promise<ArrayBuffer | null> | null;
  want: (hash: string, size: number, again?: boolean) => void;
  cancel: (hash: string) => void;
  blobOf: (hash: string, size: number) => Promise<Blob>;
  download: (keys: readonly string[]) => void;
  addDraft: (files: readonly File[]) => string[];
  removeDraft: (id: string) => void;
  sendDraft: (text: string) => boolean;
  retryOutbox: (id: string) => void;
  removeOutbox: (id: string) => void;
  upload: (files: readonly File[], dir: string) => string[];
  dismissUpload: (id: string) => void;
  notePlaygroundPhoto: (assetId: string, name: string, size: number, mime: string) => void;
  rename: (key: string, name: string) => void;
  move: (keys: readonly string[], dir: string) => void;
  remove: (keys: readonly string[]) => void;
  createFolder: (name: string, parent: string) => string;
  renameFolder: (key: string, name: string) => void;
  removeFolder: (key: string) => void;
  isMine: (by: string) => boolean;
  destroy: () => void;
}

interface Job {
  upload: Upload;
  file: File;
  source: FileSource;
  dir: string;
  result: { hash: string; thumb: { hash: string; size: number } | null; width: number; height: number } | null;
  promise: Promise<void>;
}

interface Outgoing {
  id: string;
  text: string;
  jobs: Job[];
  failed: boolean;
}

interface Transfer {
  hash: string;
  size: number;
  count: number;
  manifest: Uint8Array<ArrayBuffer> | null;
  manifestFrom: string | null;
  manifestAbort: AbortController | null;
  cooldown: Map<string, number>;
  parts: (ArrayBuffer | undefined)[];
  received: number;
  inflight: Map<number, { peer: string; loaded: number; controller: AbortController }>;
  strikes: Map<string, number>;
  waiting: boolean;
  finishing: boolean;
  waiters: { resolve: (blob: Blob) => void; reject: (error: Error) => void }[];
}

class PartError extends Error {
  constructor(readonly bytes: ArrayBuffer | null) {
    super('Bad part');
  }
}

function createId(): string {
  return crypto.randomUUID();
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeName(name);
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

function summarize(jobs: readonly Job[]): string {
  const names = jobs.map((job) => job.upload.name);
  if (names.length === 1) return translate('Shared {0}', names[0] ?? translate('a file'));
  const noun = jobs.every((job) => job.upload.kind === 'image') ? 'photos' : 'files';
  return `Shared ${names.length} ${noun}: ${names.join(', ')}`.slice(0, 480);
}

export function createFilesEngine(deps: EngineDeps): FilesEngine {
  const { roomId } = deps;
  const listeners = new Set<() => void>();
  let destroyed = false;
  let ready = false;
  let settled = false;
  const ownerId = deps.ownerId;
  const itemKey = (kind: 'd' | 'f', id: string): string => kind + '-' + ownerId + id.replaceAll('-', '').slice(0, 16);
  let store: FileStore | null = null;
  const raw = new Map<string, AppRecord>();
  let files = new Map<string, FileRecord>();
  let folders = new Map<string, FolderRecord>();
  const lastLive = new Map<string, string[]>();
  let referenced = new Set<string>();
  const local = new Map<string, StoredMeta>();
  const memory = new Map<string, Blob>();
  const transfers = new Map<string, Transfer>();
  const failures = new Map<string, string>();
  const holders = new Map<string, Set<string>>();
  let online = new Set<string>();
  let playground: readonly PlaygroundImage[] = [];
  const assetSizes = new Map<string, number>();
  const draft: Job[] = [];
  const outbox: Outgoing[] = [];
  const uploads: Job[] = [];
  const storedKeys = new Set<string>();
  const serving = new Map<string, { active: number; tokens: number; at: number }>();
  const heard = new Map<string, number[]>();
  const touchedAt = new Map<string, number>();
  const pendingSaves = new Map<string, string>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  let announceTimer: ReturnType<typeof setTimeout> | null = null;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  let lastAnnounced = '';
  let saveChain: Promise<void> = Promise.resolve();
  let snapshot: FilesSnapshot = {
    ready: false,
    settled: false,
    files: [],
    folders: [],
    byKey: new Map(),
    content: new Map(),
    holders: new Map(),
    draft: [],
    outbox: [],
    uploads: [],
  };

  const later = (ms: number, run: () => void): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!destroyed) run();
    }, ms);
    timers.add(timer);
    return timer;
  };

  const prefixOf = (hash: string): string => hash.slice(0, PREFIX_LENGTH);

  const onlineHolders = (hash: string): string[] => {
    const prefix = prefixOf(hash);
    return [...holders].filter(([peer, set]) => online.has(peer) && set.has(prefix)).map(([peer]) => peer);
  };

  const contentState = (hash: string): ContentState => {
    if (local.has(hash)) return { phase: 'local' };
    const transfer = transfers.get(hash);
    if (transfer) {
      if (transfer.waiting && transfer.inflight.size === 0) return { phase: 'waiting' };
      let loaded = transfer.received;
      for (const part of transfer.inflight.values()) loaded += part.loaded;
      return { phase: 'fetching', progress: transfer.size > 0 ? Math.min(0.99, loaded / transfer.size) : 0 };
    }
    const reason = failures.get(hash);
    return reason ? { phase: 'failed', reason } : { phase: 'idle' };
  };

  const toUpload = (job: Job): Upload => ({ ...job.upload });

  const build = (): FilesSnapshot => {
    const entries: FileEntry[] = [];
    const byAsset = new Map<string, FileRecord>();
    for (const file of files.values()) {
      if (file.asset) {
        byAsset.set(file.asset, file);
        continue;
      }
      entries.push({
        ...file,
        kind: kindOf(file.mime, file.name),
        preview: previewKindOf(file.mime, file.name),
        mine: file.by === ownerId,
        recorded: true,
        url: undefined,
      });
    }
    for (const image of playground) {
      const known = byAsset.get(image.assetId);
      const extension = image.mime.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';
      const base: FileRecord = known ?? {
        key: `p-${image.assetId}`,
        name: `Playground photo.${extension}`,
        size: assetSizes.get(image.assetId) ?? 0,
        mime: image.mime,
        hash: null,
        asset: image.assetId,
        thumb: null,
        width: 0,
        height: 0,
        by: '',
        who: { name: 'Playground', avatar: '', color: '#7b5cff' },
        at: 0,
        source: 'playground',
        dir: '',
      };
      entries.push({
        ...base,
        mime: image.mime,
        kind: 'image',
        preview: 'image',
        mine: known !== undefined && known.by === ownerId,
        recorded: known !== undefined,
        url: image.url,
      });
    }
    const content = new Map<string, ContentState>();
    const counts = new Map<string, number>();
    for (const hash of referenced) {
      content.set(hash, contentState(hash));
      counts.set(hash, onlineHolders(hash).length);
    }
    for (const hash of transfers.keys()) if (!content.has(hash)) content.set(hash, contentState(hash));
    return {
      ready,
      settled,
      files: entries,
      folders: [...folders.values()].map((folder) => ({ ...folder, mine: folder.by === ownerId })),
      byKey: new Map(entries.map((entry) => [entry.key, entry])),
      content,
      holders: counts,
      draft: draft.map(toUpload),
      outbox: outbox.map((item) => ({ id: item.id, text: item.text, failed: item.failed, uploads: item.jobs.map(toUpload) })),
      uploads: uploads.map(toUpload),
    };
  };

  const emit = (): void => {
    emitTimer = null;
    if (destroyed) return;
    snapshot = build();
    for (const listener of listeners) listener();
  };

  const changed = (): void => {
    if (destroyed || emitTimer !== null) return;
    emitTimer = setTimeout(emit, EMIT_THROTTLE_MS);
  };

  const haveList = (): string[] =>
    [...local.keys()]
      .filter((hash) => referenced.has(hash))
      .map(prefixOf)
      .sort();

  const announce = (ask = false, to?: string): void => {
    if (destroyed || !ready) return;
    const list = haveList().slice(0, MAX_HAVE_ENTRIES);
    if (to === undefined) lastAnnounced = list.join();
    deps.send({ t: 'have', h: list, ...(ask ? { ask: true } : {}) }, to);
  };

  const scheduleAnnounce = (): void => {
    if (announceTimer !== null || !ready) return;
    announceTimer = later(ANNOUNCE_DEBOUNCE_MS, () => {
      announceTimer = null;
      if (haveList().join() !== lastAnnounced) announce();
    });
  };

  const persist = (): void => {
    if (persistTimer !== null || !store || !ready) return;
    persistTimer = later(PERSIST_DEBOUNCE_MS, () => {
      persistTimer = null;
      const put: AppRecord[] = [];
      const keep = new Set<string>();
      for (const [key, file] of files) {
        const record = raw.get(key);
        if (!record || !file.hash || !local.has(file.hash)) continue;
        keep.add(key);
        put.push(record);
      }
      for (const key of folders.keys()) {
        const record = raw.get(key);
        if (!record) continue;
        keep.add(key);
        put.push(record);
      }
      for (const entry of raw.values()) {
        if (!entry.key.startsWith('move:') || !keep.has(entry.key.slice(5))) continue;
        keep.add(entry.key);
        put.push(entry);
      }
      const remove = [...storedKeys].filter((key) => !keep.has(key));
      for (const key of remove) storedKeys.delete(key);
      for (const key of keep) storedKeys.add(key);
      void store?.writeRecords(roomId, put, remove).catch(() => undefined);
    });
  };

  const forget = async (hashes: readonly string[]): Promise<void> => {
    const pending = [...draft, ...uploads, ...outbox.flatMap((item) => item.jobs)].flatMap((job) => [
      job.result?.hash,
      job.result?.thumb?.hash,
    ]);
    const live = new Set([...lastLive.values()].flat().concat(pending.filter(isHash)));
    const gone = hashes.filter((hash) => !referenced.has(hash) && !live.has(hash));
    for (const hash of gone) {
      const transfer = transfers.get(hash);
      if (transfer) stopTransfer(transfer, translate('This file was deleted.'));
      local.delete(hash);
      memory.delete(hash);
      failures.delete(hash);
    }
    if (gone.length > 0) {
      await store?.removeContent(gone.map((hash) => contentId(roomId, hash))).catch(() => undefined);
      scheduleAnnounce();
      changed();
    }
  };

  const reconcile = (): void => {
    const validFiles: FileRecord[] = [];
    const validFolders: FolderRecord[] = [];
    const tombstoned: string[] = [];
    for (const [key, record] of raw) {
      if (record.value === null) {
        if (ready) tombstoned.push(...(lastLive.get(key) ?? []));
        if (ready) lastLive.delete(key);
        continue;
      }
      const destination = raw.get('move:' + key)?.value;
      const moved = typeof destination === 'string' ? destination : undefined;
      if (isFileKey(key)) {
        const file = parseFile(key, record.value);
        if (file) validFiles.push({ ...file, dir: moved ?? file.dir });
      } else if (isFolderKey(key)) {
        const folder = parseFolder(key, record.value);
        if (folder) validFolders.push({ ...folder, parent: moved ?? folder.parent });
      }
    }
    validFolders.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
    const nextFolders = new Map(validFolders.slice(0, MAX_FOLDERS).map((folder) => [folder.key, folder]));
    for (const folder of nextFolders.values()) {
      let depth = 0;
      let parent = folder.parent;
      const seen = new Set([folder.key]);
      while (parent && depth <= MAX_FOLDER_DEPTH) {
        if (seen.has(parent) || !nextFolders.has(parent)) break;
        seen.add(parent);
        parent = nextFolders.get(parent)?.parent ?? '';
        depth += 1;
      }
      if (folder.parent && (parent !== '' || !nextFolders.has(folder.parent) || depth > MAX_FOLDER_DEPTH)) {
        nextFolders.set(folder.key, { ...folder, parent: '' });
      }
    }
    validFiles.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
    const perOwner = new Map<string, number>();
    const nextFiles = new Map<string, FileRecord>();
    for (const file of validFiles) {
      const count = perOwner.get(file.by) ?? 0;
      if (count >= MAX_FILES_PER_OWNER || nextFiles.size >= MAX_ROOM_FILES) continue;
      perOwner.set(file.by, count + 1);
      nextFiles.set(file.key, file.dir && !nextFolders.has(file.dir) ? { ...file, dir: '' } : file);
    }
    const nextReferenced = new Set<string>();
    for (const file of nextFiles.values()) {
      const hashes = [file.hash, file.thumb?.hash].filter(isHash);
      for (const hash of hashes) nextReferenced.add(hash);
      lastLive.set(file.key, hashes);
    }
    files = nextFiles;
    folders = nextFolders;
    referenced = nextReferenced;
    if (tombstoned.length > 0) void forget(tombstoned);
    for (const hash of [...pendingSaves.keys()]) if (!referenced.has(hash)) pendingSaves.delete(hash);
    scheduleAnnounce();
    persist();
    pumpAll();
    changed();
  };

  const evict = async (keepHash: string): Promise<void> => {
    if (!store) return;
    const all = await store.listMeta(null);
    let total = all.reduce((sum, meta) => sum + meta.size, 0);
    if (total <= CACHE_BUDGET_BYTES) return;
    const mine = new Set([...files.values()].filter((file) => file.by === ownerId).flatMap((file) => [file.hash, file.thumb?.hash]));
    const candidates = all
      .filter((meta) => meta.hash !== keepHash && !(meta.room === roomId && mine.has(meta.hash)))
      .sort((a, b) => (a.room === roomId ? 1 : 0) - (b.room === roomId ? 1 : 0) || a.used - b.used);
    const removed: StoredMeta[] = [];
    for (const meta of candidates) {
      if (total <= CACHE_BUDGET_BYTES) break;
      removed.push(meta);
      total -= meta.size;
    }
    await store.removeContent(removed.map((meta) => meta.id));
    for (const meta of removed) {
      if (meta.room !== roomId) continue;
      local.delete(meta.hash);
      memory.delete(meta.hash);
    }
    scheduleAnnounce();
    changed();
  };

  const keep = async (hash: string, blob: Blob, manifest: Uint8Array<ArrayBuffer>): Promise<void> => {
    const meta: StoredMeta = { id: contentId(roomId, hash), room: roomId, hash, size: blob.size, used: Date.now(), manifest };
    local.set(hash, meta);
    memory.set(hash, blob);
    failures.delete(hash);
    scheduleAnnounce();
    persist();
    changed();
    if (!store) return;
    try {
      await store.writeContent(meta, blob);
      if (!(blob instanceof File)) {
        const stored = await store.readContent(roomId, hash);
        if (stored && local.has(hash)) memory.set(hash, stored);
      }
      await evict(hash);
    } catch {
      return;
    }
  };

  const readLocal = async (hash: string): Promise<Blob | null> => {
    const held = memory.get(hash);
    if (held) return held;
    const meta = local.get(hash);
    if (!meta || !store) return null;
    const stored = await store.readContent(roomId, hash).catch(() => null);
    if (!stored || stored.size !== meta.size) {
      local.delete(hash);
      scheduleAnnounce();
      changed();
      return null;
    }
    memory.set(hash, stored);
    return stored;
  };

  const touch = (hash: string): void => {
    const meta = local.get(hash);
    const now = Date.now();
    if (!meta || !store || now - (touchedAt.get(hash) ?? 0) < TOUCH_EVERY_MS) return;
    touchedAt.set(hash, now);
    meta.used = now;
    void store.touch(meta).catch(() => undefined);
  };

  function stopTransfer(transfer: Transfer, reason: string | null): void {
    transfer.manifestAbort?.abort();
    for (const part of transfer.inflight.values()) part.controller.abort();
    transfer.inflight.clear();
    transfer.parts = [];
    transfers.delete(transfer.hash);
    if (reason) failures.set(transfer.hash, reason);
    for (const waiter of transfer.waiters.splice(0)) waiter.reject(new Error(reason ?? translate('Cancelled')));
    pendingSaves.delete(transfer.hash);
    changed();
  }

  const totalInflight = (): number => {
    let count = 0;
    for (const transfer of transfers.values()) count += transfer.inflight.size + (transfer.manifestFrom ? 1 : 0);
    return count;
  };

  const loadOf = (peer: string): number => {
    let count = 0;
    for (const transfer of transfers.values()) {
      for (const part of transfer.inflight.values()) if (part.peer === peer) count += 1;
      if (transfer.manifestFrom === peer) count += 1;
    }
    return count;
  };

  const strike = (transfer: Transfer, peer: string, bytes: ArrayBuffer | null | undefined): void => {
    if (bytes?.byteLength === 0) {
      transfer.cooldown.set(peer, Date.now() + BUSY_COOLDOWN_MS);
      later(BUSY_COOLDOWN_MS, () => {
        pump(transfer);
      });
      return;
    }
    transfer.strikes.set(peer, (transfer.strikes.get(peer) ?? 0) + 1);
  };

  const finish = async (transfer: Transfer): Promise<void> => {
    if (transfer.finishing || !transfer.manifest) return;
    transfer.finishing = true;
    const blob = new Blob(transfer.parts.filter((part): part is ArrayBuffer => part !== undefined));
    transfer.parts = [];
    if (blob.size !== transfer.size) {
      stopTransfer(transfer, translate('Could not get this file.'));
      return;
    }
    await keep(transfer.hash, blob, transfer.manifest);
    transfers.delete(transfer.hash);
    const held = memory.get(transfer.hash) ?? blob;
    for (const waiter of transfer.waiters.splice(0)) waiter.resolve(held);
    const saveAs = pendingSaves.get(transfer.hash);
    if (saveAs !== undefined) {
      pendingSaves.delete(transfer.hash);
      queueSave(held, saveAs);
    }
    pumpAll();
    changed();
  };

  const requestManifest = (transfer: Transfer, peer: string): void => {
    const controller = new AbortController();
    transfer.manifestFrom = peer;
    transfer.manifestAbort = controller;
    transfer.waiting = false;
    deps
      .request(peer, `f:${transfer.hash}:m`, { timeoutMs: MANIFEST_TIMEOUT_MS, signal: controller.signal })
      .then(async (bytes) => {
        if (!bytes || bytes.byteLength !== transfer.count * DIGEST_BYTES) throw new PartError(bytes);
        const manifest = new Uint8Array(bytes.slice(0));
        if (toHex(await digest(manifest)) !== transfer.hash) throw new PartError(null);
        transfer.manifest = manifest;
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) strike(transfer, peer, error instanceof PartError ? error.bytes : null);
      })
      .finally(() => {
        transfer.manifestFrom = null;
        transfer.manifestAbort = null;
        pump(transfer);
      });
  };

  const requestPart = (transfer: Transfer, peer: string, index: number): void => {
    const length = chunkLength(transfer.size, index);
    const part = { peer, loaded: 0, controller: new AbortController() };
    transfer.inflight.set(index, part);
    transfer.waiting = false;
    deps
      .request(peer, `f:${transfer.hash}:${index}`, {
        timeoutMs: PART_TIMEOUT_MS,
        signal: part.controller.signal,
        onProgress: (progress) => {
          part.loaded = Math.max(0, Math.min(1, progress)) * length;
          changed();
        },
      })
      .then(async (bytes) => {
        if (!bytes || bytes.byteLength !== length || !transfer.manifest) throw new PartError(bytes);
        if (!sameDigest(await digest(bytes), transfer.manifest, index)) throw new PartError(null);
        if (transfer.parts[index] === undefined && transfers.get(transfer.hash) === transfer) {
          transfer.parts[index] = bytes;
          transfer.received += length;
        }
      })
      .catch((error: unknown) => {
        if (!part.controller.signal.aborted) strike(transfer, peer, error instanceof PartError ? error.bytes : null);
      })
      .finally(() => {
        if (transfer.inflight.get(index) === part) transfer.inflight.delete(index);
        if (transfers.get(transfer.hash) !== transfer) return;
        if (transfer.received === transfer.size) void finish(transfer);
        else pumpAll();
        changed();
      });
  };

  function pump(transfer: Transfer): void {
    if (destroyed || transfers.get(transfer.hash) !== transfer || transfer.finishing) return;
    const holding = onlineHolders(transfer.hash);
    const now = Date.now();
    const usable = holding.filter((peer) => (transfer.strikes.get(peer) ?? 0) < MAX_STRIKES);
    const sources = usable.filter((peer) => (transfer.cooldown.get(peer) ?? 0) <= now).sort((a, b) => loadOf(a) - loadOf(b));
    if (!transfer.manifest) {
      if (transfer.manifestFrom) return;
      const peer = sources[0];
      if (peer && totalInflight() < MAX_REQUESTS) requestManifest(transfer, peer);
      else if (usable.length === 0) settleIdle(transfer, holding.length > 0);
      changed();
      return;
    }
    const missing: number[] = [];
    for (let index = 0; index < transfer.count; index += 1) {
      if (transfer.parts[index] === undefined && !transfer.inflight.has(index)) missing.push(index);
    }
    let assigned = true;
    while (missing.length > 0 && assigned && totalInflight() < MAX_REQUESTS) {
      assigned = false;
      for (const peer of sources) {
        if (missing.length === 0 || totalInflight() >= MAX_REQUESTS) break;
        if (loadOf(peer) >= REQUESTS_PER_SOURCE) continue;
        const index = missing.shift();
        if (index === undefined) break;
        requestPart(transfer, peer, index);
        assigned = true;
      }
    }
    if (transfer.inflight.size === 0 && missing.length > 0 && usable.length === 0) settleIdle(transfer, holding.length > 0);
    changed();
  }

  function settleIdle(transfer: Transfer, triedEveryone: boolean): void {
    if (triedEveryone) {
      stopTransfer(transfer, translate('Could not get this file from the people who have it.'));
      return;
    }
    transfer.waiting = true;
  }

  function pumpAll(): void {
    for (const transfer of [...transfers.values()]) pump(transfer);
  }

  const startTransfer = (hash: string, size: number): Transfer => {
    const existing = transfers.get(hash);
    if (existing) return existing;
    failures.delete(hash);
    const transfer: Transfer = {
      hash,
      size,
      count: chunkCount(size),
      manifest: null,
      manifestFrom: null,
      manifestAbort: null,
      cooldown: new Map(),
      parts: [],
      received: 0,
      inflight: new Map(),
      strikes: new Map(),
      waiting: true,
      finishing: false,
      waiters: [],
    };
    transfers.set(hash, transfer);
    void readLocalFromOtherTab(transfer);
    return transfer;
  };

  const readLocalFromOtherTab = async (transfer: Transfer): Promise<void> => {
    if (!store) {
      pump(transfer);
      return;
    }
    const [meta] = (await store.listMeta(roomId).catch(() => [])).filter((candidate) => candidate.hash === transfer.hash);
    const stored = meta ? await store.readContent(roomId, transfer.hash).catch(() => null) : null;
    if (meta && stored && stored.size === transfer.size && transfers.get(transfer.hash) === transfer && transfer.inflight.size === 0) {
      local.set(meta.hash, meta);
      memory.set(meta.hash, stored);
      transfers.delete(transfer.hash);
      for (const waiter of transfer.waiters.splice(0)) waiter.resolve(stored);
      const saveAs = pendingSaves.get(transfer.hash);
      if (saveAs !== undefined) {
        pendingSaves.delete(transfer.hash);
        queueSave(stored, saveAs);
      }
      scheduleAnnounce();
      changed();
      return;
    }
    pump(transfer);
  };

  const queueSave = (blob: Blob, name: string): void => {
    saveChain = saveChain.then(async () => {
      if (destroyed) return;
      saveBlob(blob, name);
      await wait(SAVE_SPACING_MS);
    });
  };

  const isMine = (by: string): boolean => by !== '' && by === ownerId;

  const fileFor = (key: string): FileRecord | undefined => files.get(key);

  const writeFile = (file: FileRecord): void => {
    deps.write(file.key, fileValue(file));
  };

  const prepare = (file: File, source: FileSource, dir: string): Job | string => {
    const name = sanitizeName(file.name, 'Pasted file');
    if (file.size === 0) return translate('{0} is empty.', name);
    if (file.size > MAX_FILE_BYTES) return translate('{0} is {1}. {2}', name, formatBytes(file.size), limitText());
    const mime = normalizeMime(file.type);
    const job: Job = {
      upload: { id: createId(), name, size: file.size, mime, kind: kindOf(mime, name), progress: 0, error: null, local: file },
      file,
      source,
      dir,
      result: null,
      promise: Promise.resolve(),
    };
    job.promise = run(job);
    return job;
  };

  const run = async (job: Job): Promise<void> => {
    job.upload.error = null;
    job.upload.progress = 0;
    changed();
    try {
      const { hash, manifest } = await hashBlob(job.file, (fraction) => {
        job.upload.progress = fraction * 0.8;
        changed();
      });
      const thumbnail = await makeThumbnail(job.file, job.upload.mime);
      let thumb: { hash: string; size: number } | null = null;
      if (thumbnail) {
        const hashed = await hashBlob(thumbnail.blob);
        await keep(hashed.hash, thumbnail.blob, hashed.manifest);
        thumb = { hash: hashed.hash, size: thumbnail.blob.size };
      }
      await keep(hash, job.file, manifest);
      job.result = { hash, thumb, width: thumbnail?.width ?? 0, height: thumbnail?.height ?? 0 };
      job.upload.progress = 1;
    } catch {
      job.upload.error = `Could not read ${job.upload.name}.`;
    }
    changed();
  };

  const discard = (jobs: readonly Job[]): void => {
    for (const job of jobs) {
      void job.promise.then(() => {
        if (job.result) void forget([job.result.hash, job.result.thumb?.hash].filter(isHash));
      });
    }
  };

  const roomFull = (count: number): string | null => {
    const mine = [...files.values()].filter((file) => file.by === ownerId).length;
    if (mine + count > MAX_FILES_PER_OWNER) return translate('You can share up to {0} files in a room.', MAX_FILES_PER_OWNER);
    if (files.size + count > MAX_ROOM_FILES) return translate('This room already has {0} files.', MAX_ROOM_FILES);
    return null;
  };

  const publish = (jobs: readonly Job[]): string[] => {
    const records = jobs.flatMap((job) => {
      const record = recordFor(job);
      return record ? [record] : [];
    });
    for (const record of records) {
      for (const hash of [record.hash, record.thumb?.hash]) if (hash) referenced.add(hash);
      files.set(record.key, record);
    }
    announce();
    for (const record of records) writeFile(record);
    return records.map((record) => record.key);
  };

  const recordFor = (job: Job): FileRecord | null => {
    if (!job.result) return null;
    const key = itemKey('f', job.upload.id);
    const record: FileRecord = {
      key,
      name: job.upload.name,
      size: job.file.size,
      mime: job.upload.mime,
      hash: job.result.hash,
      asset: null,
      thumb: job.result.thumb,
      width: job.result.width,
      height: job.result.height,
      by: ownerId,
      who: deps.me(),
      at: Date.now(),
      source: job.source,
      dir: job.dir && folders.has(job.dir) ? job.dir : '',
    };
    return record;
  };

  const deliver = async (item: Outgoing): Promise<void> => {
    item.failed = false;
    changed();
    await Promise.all(item.jobs.map((job) => job.promise));
    if (destroyed || !outbox.includes(item)) return;
    const full = roomFull(item.jobs.length);
    if (item.jobs.some((job) => job.upload.error || !job.result) || full) {
      if (full) for (const job of item.jobs) job.upload.error ??= full;
      item.failed = true;
      changed();
      return;
    }
    const keys = publish(item.jobs);
    deps.postChat(item.text, { keys, summary: summarize(item.jobs) });
    outbox.splice(outbox.indexOf(item), 1);
    changed();
  };

  const finishUpload = async (job: Job): Promise<void> => {
    await job.promise;
    if (destroyed || !uploads.includes(job)) return;
    const full = roomFull(1);
    if (job.upload.error || !job.result || full) {
      job.upload.error ??= full ?? translate('Could not read {0}.', job.upload.name);
      changed();
      return;
    }
    publish([job]);
    uploads.splice(uploads.indexOf(job), 1);
    changed();
  };

  const start = async (): Promise<void> => {
    store = await openStore();
    let restored: AppRecord[] = [];
    if (store) {
      const metas = await store.listMeta(roomId).catch(() => []);
      for (const meta of metas) local.set(meta.hash, meta);
      restored = await store.listRecords(roomId).catch(() => []);
      for (const record of restored) {
        storedKeys.add(record.key);
        const file = record.value === null ? null : parseFile(record.key, record.value);
        if (file) lastLive.set(record.key, [file.hash, file.thumb?.hash].filter(isHash));
      }
    }
    if (destroyed) return;
    ready = true;
    if (restored.length > 0) deps.restore(restored);
    reconcile();
    announce(true);
    later(SETTLE_MS, () => {
      settled = true;
      changed();
    });
    emit();
  };

  void start();

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    setRecords(records) {
      raw.clear();
      for (const record of records) raw.set(record.key, record);
      reconcile();
    },
    setPeers(clientIds) {
      const next = new Set(clientIds);
      const arrived = clientIds.filter((id) => !online.has(id));
      for (const id of holders.keys()) if (!next.has(id)) holders.delete(id);
      online = next;
      for (const transfer of transfers.values()) {
        for (const part of transfer.inflight.values()) if (!next.has(part.peer)) part.controller.abort();
        if (transfer.manifestFrom && !next.has(transfer.manifestFrom)) transfer.manifestAbort?.abort();
      }
      if (next.size === 0 && ready && !settled) settled = true;
      for (const id of arrived) announce(false, id);
      pumpAll();
      changed();
    },
    setPlayground(images) {
      playground = images;
      for (const image of images) {
        if (!image.url || assetSizes.has(image.assetId)) continue;
        assetSizes.set(image.assetId, 0);
        void fetch(image.url)
          .then((response) => response.blob())
          .then((blob) => {
            assetSizes.set(image.assetId, blob.size);
            changed();
          })
          .catch(() => {
            assetSizes.delete(image.assetId);
          });
      }
      changed();
    },
    receive(body, from) {
      if (typeof body !== 'object' || body === null || Array.isArray(body) || body.t !== 'have') return;
      const list = body.h;
      if (!Array.isArray(list) || list.length > MAX_HAVE_ENTRIES || !list.every((entry) => typeof entry === 'string' && PREFIX.test(entry)))
        return;
      const now = Date.now();
      const recent = (heard.get(from) ?? []).filter((at) => now - at < MESSAGE_WINDOW_MS);
      if (recent.length >= MESSAGES_PER_WINDOW) return;
      recent.push(now);
      heard.set(from, recent);
      const prefixes = new Set(list as string[]);
      holders.set(from, prefixes);
      for (const hash of [...failures.keys()]) if (prefixes.has(prefixOf(hash))) failures.delete(hash);
      if (body.ask === true) announce(false, from);
      if (!settled && [...online].every((peer) => holders.has(peer))) settled = ready;
      pumpAll();
      changed();
    },
    serve(key, from) {
      const match = PART_KEY.exec(key);
      if (!match || !ready) return null;
      const [, hash = '', part = ''] = match;
      const meta = local.get(hash);
      if (!meta || !referenced.has(hash)) return null;
      const who = from ?? 'unknown';
      const now = Date.now();
      const budget = serving.get(who) ?? { active: 0, tokens: SERVE_BURST, at: now };
      budget.tokens = Math.min(SERVE_BURST, budget.tokens + ((now - budget.at) / 1000) * SERVE_REFILL_PER_SECOND);
      budget.at = now;
      serving.set(who, budget);
      if (budget.active >= SERVES_PER_PEER || budget.tokens < 1) return Promise.resolve(new ArrayBuffer(0));
      if (part === 'm') return Promise.resolve(meta.manifest.slice().buffer);
      const index = Number(part);
      if (index >= chunkCount(meta.size)) return null;
      budget.active += 1;
      budget.tokens -= 1;
      touch(hash);
      return (async () => {
        try {
          const blob = await readLocal(hash);
          if (!blob) return null;
          const start = index * CHUNK_BYTES;
          return await blob.slice(start, start + chunkLength(meta.size, index)).arrayBuffer();
        } catch {
          return null;
        } finally {
          budget.active -= 1;
        }
      })();
    },
    want(hash, size, again = false) {
      if (!isHash(hash) || local.has(hash) || transfers.has(hash) || size <= 0 || size > MAX_FILE_BYTES) return;
      if (failures.has(hash) && !again) return;
      startTransfer(hash, size);
      changed();
    },
    cancel(hash) {
      const transfer = transfers.get(hash);
      if (transfer) stopTransfer(transfer, null);
    },
    blobOf(hash, size) {
      return (async () => {
        const held = local.has(hash) ? await readLocal(hash) : null;
        if (held) {
          touch(hash);
          return held;
        }
        if (!isHash(hash) || size <= 0 || size > MAX_FILE_BYTES) throw new Error(translate('Not available'));
        failures.delete(hash);
        const transfer = startTransfer(hash, size);
        changed();
        return new Promise<Blob>((resolve, reject) => {
          transfer.waiters.push({ resolve, reject });
        });
      })();
    },
    download(keys) {
      for (const key of keys) {
        const entry = snapshot.byKey.get(key);
        if (!entry) continue;
        if (entry.asset) {
          const url = entry.url;
          if (url)
            void fetch(url)
              .then((response) => response.blob())
              .then((blob) => {
                queueSave(blob, entry.name);
              });
          continue;
        }
        const hash = entry.hash;
        if (!hash) continue;
        if (local.has(hash)) {
          void readLocal(hash).then((blob) => {
            if (blob) queueSave(blob, entry.name);
          });
          continue;
        }
        pendingSaves.set(hash, entry.name);
        failures.delete(hash);
        startTransfer(hash, entry.size);
      }
      changed();
    },
    addDraft(list) {
      const errors: string[] = [];
      for (const file of list) {
        if (draft.length >= MAX_FILES_AT_ONCE) {
          errors.push(translate('You can send up to {0} files at once.', MAX_FILES_AT_ONCE));
          break;
        }
        const job = prepare(file, 'chat', '');
        if (typeof job === 'string') errors.push(job);
        else draft.push(job);
      }
      changed();
      return errors;
    },
    removeDraft(id) {
      const index = draft.findIndex((job) => job.upload.id === id);
      if (index >= 0) discard(draft.splice(index, 1));
      changed();
    },
    sendDraft(text) {
      if (draft.length === 0) return false;
      const item: Outgoing = { id: createId(), text, jobs: draft.splice(0), failed: false };
      outbox.push(item);
      void deliver(item);
      changed();
      return true;
    },
    retryOutbox(id) {
      const item = outbox.find((candidate) => candidate.id === id);
      if (!item) return;
      for (const job of item.jobs) {
        if (job.upload.error || !job.result) job.promise = run(job);
        else job.upload.error = null;
      }
      void deliver(item);
    },
    removeOutbox(id) {
      const index = outbox.findIndex((candidate) => candidate.id === id);
      if (index >= 0) discard(outbox.splice(index, 1).flatMap((item) => item.jobs));
      changed();
    },
    upload(list, dir) {
      const errors: string[] = [];
      for (const file of list.slice(0, MAX_FILES_AT_ONCE * 5)) {
        const job = prepare(file, 'explorer', dir);
        if (typeof job === 'string') errors.push(job);
        else {
          uploads.push(job);
          void finishUpload(job);
        }
      }
      if (list.length > MAX_FILES_AT_ONCE * 5) errors.push(translate('You can upload up to {0} files at once.', MAX_FILES_AT_ONCE * 5));
      changed();
      return errors;
    },
    dismissUpload(id) {
      const index = uploads.findIndex((job) => job.upload.id === id);
      if (index >= 0) discard(uploads.splice(index, 1));
      changed();
    },
    notePlaygroundPhoto(assetId, name, size, mime) {
      if (!ready || size <= 0) return;
      const record: FileRecord = {
        key: itemKey('f', createId()),
        name: sanitizeName(name, 'Playground photo'),
        size,
        mime: normalizeMime(mime),
        hash: null,
        asset: assetId,
        thumb: null,
        width: 0,
        height: 0,
        by: ownerId,
        who: deps.me(),
        at: Date.now(),
        source: 'playground',
        dir: '',
      };
      writeFile(record);
    },
    rename(key, name) {
      const file = fileFor(key);
      const clean = sanitizeName(name, '');
      if (!file || !isMine(file.by) || !clean || clean === file.name) return;
      writeFile({ ...file, name: clean });
    },
    move(keys, dir) {
      const target = dir && folders.has(dir) ? dir : '';
      for (const key of keys) {
        const file = fileFor(key);
        if (file && file.dir !== target) deps.write('move:' + key, target);
        const folder = folders.get(key);
        if (!folder || folder.parent === target || key === target) continue;
        let cursor = target;
        let cycle = false;
        while (cursor) {
          if (cursor === key) cycle = true;
          cursor = folders.get(cursor)?.parent ?? '';
          if (cycle) break;
        }
        if (!cycle) deps.write('move:' + key, target);
      }
    },
    remove(keys) {
      for (const key of keys) {
        const file = fileFor(key);
        if (!file || !isMine(file.by)) continue;
        deps.write(key, null);
        if (file.asset) deps.removeAsset(file.asset);
      }
    },
    createFolder(name, parent) {
      const key = itemKey('d', createId());
      const folder: FolderRecord = {
        key,
        name: sanitizeName(name, 'New folder'),
        parent: parent && folders.has(parent) ? parent : '',
        by: ownerId,
        who: deps.me(),
        at: Date.now(),
      };
      if (folders.size >= MAX_FOLDERS) return '';
      deps.write(key, folderValue(folder));
      return key;
    },
    renameFolder(key, name) {
      const folder = folders.get(key);
      const clean = sanitizeName(name, '');
      if (!folder || !isMine(folder.by) || !clean || clean === folder.name) return;
      deps.write(key, folderValue({ ...folder, name: clean }));
    },
    removeFolder(key) {
      const folder = folders.get(key);
      if (!folder || !isMine(folder.by)) return;
      for (const file of files.values()) if (file.dir === key) deps.write('move:' + file.key, folder.parent);
      for (const child of folders.values()) if (child.parent === key) deps.write('move:' + child.key, folder.parent);
      deps.write(key, null);
    },
    isMine,
    destroy() {
      destroyed = true;
      for (const transfer of [...transfers.values()]) stopTransfer(transfer, null);
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      if (emitTimer !== null) clearTimeout(emitTimer);
      listeners.clear();
    },
  };
}
