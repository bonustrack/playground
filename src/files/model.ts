import { translate } from '../language';
import { AVATAR_SEED, CUSTOM_AVATAR_ID, HEX_COLOR, type JsonValue } from '../board';
import { MAX_ASSET_BYTES } from '../items';

export const MAX_FILE_BYTES = 50_000_000;
export const CHUNK_BYTES = 256 * 1024;
export const MAX_FILES_AT_ONCE = 10;
export const MAX_ROOM_FILES = 500;
export const MAX_FILES_PER_OWNER = 200;
export const MAX_FOLDERS = 100;
export const MAX_FOLDER_DEPTH = 8;
export const THUMB_MAX_BYTES = 64 * 1024;
export const MAX_NAME_LENGTH = 120;

const HASH = /^[0-9a-f]{64}$/;
const OWNER = /^[0-9a-f]{32}$/;
const FILE_KEY = /^f-[\w-]{8,48}$/;
const FOLDER_KEY = /^d-[\w-]{8,48}$/;
const ASSET_ID = /^[\w-]{1,64}$/;
const MIME = /^[a-z0-9][\w.+-]{0,62}\/[a-z0-9][\w.+-]{0,62}$/;
const RESERVED_NAME_CHARACTERS = new Set(['/', '\\', ':', '*', '?', '"', '<', '>', '|']);
const INVISIBLE_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2069],
  [0xfeff, 0xfeff],
];
const SOURCES = ['chat', 'playground', 'explorer'] as const;

export type FileSource = (typeof SOURCES)[number];
export type FileKind = 'image' | 'video' | 'audio' | 'document' | 'other';
export type PreviewKind = 'image' | 'video' | 'audio' | 'text' | 'pdf';

export interface Uploader {
  name: string;
  avatar: string;
  color: string;
}

export interface FileRecord {
  key: string;
  name: string;
  size: number;
  mime: string;
  hash: string | null;
  asset: string | null;
  thumb: { hash: string; size: number } | null;
  width: number;
  height: number;
  by: string;
  who: Uploader;
  at: number;
  source: FileSource;
  dir: string;
}

export interface FolderRecord {
  key: string;
  name: string;
  parent: string;
  by: string;
  who: Uploader;
  at: number;
}

const DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/rtf',
  'application/json',
  'application/epub+zip',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.apple.pages',
  'application/vnd.apple.numbers',
  'application/vnd.apple.keynote',
];
const DOCUMENT_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'odp',
  'rtf',
  'txt',
  'md',
  'csv',
  'json',
  'epub',
  'pages',
  'numbers',
  'key',
  'log',
]);
const UNSAFE_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'shtml',
  'mht',
  'mhtml',
  'svg',
  'svgz',
  'xml',
  'xsl',
  'xslt',
  'js',
  'mjs',
  'cjs',
  'hta',
  'wasm',
]);
const UNSAFE_TYPES =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|text\/xsl|text\/(java|ecma)script|application\/(x-)?(java|ecma)script|application\/wasm|text\/x-component|multipart\/x-mixed-replace)$|\+xml$/;
const TEXT_TYPES = new Set(['text/plain', 'text/markdown', 'text/csv', 'text/x-log', 'application/json']);
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'csv', 'json', 'log']);
export const IMAGE_PREVIEW_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp']);
const VIDEO_PREVIEW_TYPES = new Set(['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']);
const AUDIO_PREVIEW_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/flac',
]);

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

export function sanitizeName(raw: string, fallback = 'file'): string {
  const visible = raw.normalize('NFC').replace(/./gsu, (character) => {
    const code = character.codePointAt(0) ?? 0;
    const hidden = INVISIBLE_RANGES.some(([from, to]) => code >= from && code <= to);
    return hidden || RESERVED_NAME_CHARACTERS.has(character) ? ' ' : character;
  });
  const cleaned = visible.replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  if (!cleaned) return fallback;
  if (cleaned.length <= MAX_NAME_LENGTH) return cleaned;
  const extension = extensionOf(cleaned);
  const keep = extension && extension.length < 12 ? `.${extension}` : '';
  return `${cleaned.slice(0, MAX_NAME_LENGTH - keep.length).trimEnd()}${keep}`;
}

export function normalizeMime(raw: string): string {
  const mime = raw.split(';')[0]?.trim().toLowerCase() ?? '';
  return MIME.test(mime) ? mime : '';
}

function isUnsafeType(mime: string, name: string): boolean {
  return UNSAFE_TYPES.test(mime) || UNSAFE_EXTENSIONS.has(extensionOf(name));
}

export function kindOf(mime: string, name: string): FileKind {
  const extension = extensionOf(name);
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('text/') && !isUnsafeType(mime, name)) return 'document';
  if (DOCUMENT_TYPES.includes(mime) || mime.startsWith('application/vnd.openxmlformats') || mime.startsWith('application/vnd.oasis'))
    return 'document';
  if (!mime && DOCUMENT_EXTENSIONS.has(extension)) return 'document';
  return 'other';
}

export function previewKindOf(mime: string, name: string): PreviewKind | null {
  if (isUnsafeType(mime, name)) return null;
  if (IMAGE_PREVIEW_TYPES.has(mime)) return 'image';
  if (VIDEO_PREVIEW_TYPES.has(mime)) return 'video';
  if (AUDIO_PREVIEW_TYPES.has(mime)) return 'audio';
  if (mime === 'application/pdf' || (!mime && extensionOf(name) === 'pdf')) return 'pdf';
  if (TEXT_TYPES.has(mime) || ((!mime || mime === 'application/octet-stream') && TEXT_EXTENSIONS.has(extensionOf(name)))) return 'text';
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return translate('{0} KB', Math.round(bytes / 1000));
  const megabytes = bytes / 1_000_000;
  return translate('{0} MB', megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes));
}

export const limitText = () => translate('Files can be up to {0}.', formatBytes(MAX_FILE_BYTES));

function record(value: JsonValue | undefined): Record<string, JsonValue> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}

function int(value: JsonValue | undefined, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function parseUploader(value: JsonValue | undefined): Uploader | null {
  const who = record(value);
  if (!who) return null;
  const { name, avatar, color } = who;
  if (typeof name !== 'string' || name.length > 28 || typeof color !== 'string' || !HEX_COLOR.test(color)) return null;
  if (typeof avatar !== 'string' || (avatar !== '' && !AVATAR_SEED.test(avatar) && !CUSTOM_AVATAR_ID.test(avatar))) return null;
  return { name: name.trim() || 'Guest', avatar, color };
}

function parseTime(value: JsonValue | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1e13 ? value : null;
}

export function parseFile(key: string, value: JsonValue): FileRecord | null {
  const v = record(value);
  if (!v || v.t !== 'file' || !FILE_KEY.test(key)) return null;
  const who = parseUploader(v.who);
  const at = parseTime(v.at);
  const source = SOURCES.find((candidate) => candidate === v.src);
  const asset = typeof v.asset === 'string' && ASSET_ID.test(v.asset) ? v.asset : null;
  const hash = typeof v.hash === 'string' && HASH.test(v.hash) ? v.hash : null;
  const size = int(v.size, 1, asset ? MAX_ASSET_BYTES : MAX_FILE_BYTES);
  if (!who || at === null || !source || size === null || typeof v.name !== 'string' || v.name.length > 400) return null;
  if (typeof v.by !== 'string' || !OWNER.test(v.by) || typeof v.mime !== 'string' || (hash === null) === (asset === null)) return null;
  const dir = typeof v.dir === 'string' && FOLDER_KEY.test(v.dir) ? v.dir : '';
  const thumbHash = typeof v.thumb === 'string' && HASH.test(v.thumb) ? v.thumb : null;
  const thumbSize = int(v.tsize, 1, THUMB_MAX_BYTES);
  return {
    key,
    name: sanitizeName(v.name),
    size,
    mime: normalizeMime(v.mime),
    hash,
    asset,
    thumb: thumbHash && thumbSize !== null ? { hash: thumbHash, size: thumbSize } : null,
    width: int(v.w, 1, 20000) ?? 0,
    height: int(v.h, 1, 20000) ?? 0,
    by: v.by,
    who,
    at,
    source,
    dir,
  };
}

export function parseFolder(key: string, value: JsonValue): FolderRecord | null {
  const v = record(value);
  if (!v || v.t !== 'dir' || !FOLDER_KEY.test(key)) return null;
  const who = parseUploader(v.who);
  const at = parseTime(v.at);
  if (!who || at === null || typeof v.name !== 'string' || v.name.length > 400 || typeof v.by !== 'string' || !OWNER.test(v.by))
    return null;
  const parent = typeof v.parent === 'string' && FOLDER_KEY.test(v.parent) && v.parent !== key ? v.parent : '';
  return { key, name: sanitizeName(v.name, 'Folder'), parent, by: v.by, who, at };
}

export function fileValue(file: FileRecord): JsonValue {
  return {
    t: 'file',
    name: file.name,
    size: file.size,
    mime: file.mime,
    by: file.by,
    who: { ...file.who },
    at: file.at,
    src: file.source,
    ...(file.dir ? { dir: file.dir } : {}),
    ...(file.hash ? { hash: file.hash } : {}),
    ...(file.asset ? { asset: file.asset } : {}),
    ...(file.thumb ? { thumb: file.thumb.hash, tsize: file.thumb.size } : {}),
    ...(file.width > 0 && file.height > 0 ? { w: file.width, h: file.height } : {}),
  };
}

export function folderValue(folder: FolderRecord): JsonValue {
  return {
    t: 'dir',
    name: folder.name,
    by: folder.by,
    who: { ...folder.who },
    at: folder.at,
    ...(folder.parent ? { parent: folder.parent } : {}),
  };
}

export function isFileKey(key: string): boolean {
  return FILE_KEY.test(key);
}

export function isFolderKey(key: string): boolean {
  return FOLDER_KEY.test(key);
}

export function isHash(value: unknown): value is string {
  return typeof value === 'string' && HASH.test(value);
}
