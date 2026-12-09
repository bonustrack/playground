import { IMAGE_MIME_TYPES, type CanvasItem } from './board';

export const MAX_ASSET_BYTES = 3_000_000;
export const STICKER_SIZE = 128;
export const TEXT_LINE_HEIGHT = 32;
export const VIDEO_WIDTH = 480;
export const VIDEO_HEIGHT = 270;
export const CARD_WIDTH = 72;
export const CARD_HEIGHT = 100;
export const ROLLER_SIZE = 64;
export const ROLL_3D_MS = 2400;
export const SPINNER_SIZE = 240;
export const TIMER_WIDTH = 200;
export const TIMER_HEIGHT = 128;
export const RADIO_VIDEO_WIDTH = 356;
export const DECK_SLOT_MARGIN = 8;
export const DECK_SLOT_WIDTH = CARD_WIDTH + DECK_SLOT_MARGIN * 2;
export const DECK_SLOT_HEIGHT = CARD_HEIGHT + DECK_SLOT_MARGIN * 2;
const PILE_REACH = 32;
const IMAGE_INITIAL_MAX_SIDE = 320;
const IMAGE_MAX_PIXELS_PER_SIDE = 1600;
const KEEP_ORIGINAL_FILE_BELOW_BYTES = 600_000;
const REENCODE_QUALITY = 0.85;
const AVATAR_IMAGE_SIDE = 128;
const YOUTUBE_VIDEO_ID = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com']);
const YOUTUBE_PATH_PREFIXES = new Set(['shorts', 'embed', 'live', 'v']);

const SIZE_LIMITS: Record<CanvasItem['kind'], { min: number; max: number }> = {
  image: { min: 32, max: 2400 },
  sticker: { min: 24, max: 512 },
  text: { min: 12, max: 400 },
  video: { min: 240, max: 1600 },
  deck: { min: DECK_SLOT_WIDTH, max: DECK_SLOT_WIDTH },
  die: { min: 32, max: 256 },
  coin: { min: 32, max: 256 },
  spinner: { min: 128, max: 640 },
  timer: { min: TIMER_WIDTH, max: TIMER_WIDTH },
  card: { min: CARD_WIDTH, max: CARD_WIDTH },
};

export function isOnPile(card: { x: number; y: number }, deck: { x: number; y: number }): boolean {
  return Math.abs(card.x - deck.x - DECK_SLOT_MARGIN) <= PILE_REACH && Math.abs(card.y - deck.y - DECK_SLOT_MARGIN) <= PILE_REACH;
}

export interface ItemPatch {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  color?: string;
  entries?: string[];
  holder?: string;
  opener?: string;
  faceUp?: boolean;
}

export interface PreparedImage {
  bytes: ArrayBuffer;
  mime: string;
  width: number;
  height: number;
}

export interface YouTubeLink {
  videoId: string;
  startSeconds: number;
}

export function scaledItemSize(item: CanvasItem, factor: number): { width: number; height: number } {
  const limits = SIZE_LIMITS[item.kind];
  const measured = item.kind === 'text' ? item.height : item.width;
  const clampedFactor = Math.min(limits.max, Math.max(limits.min, measured * factor)) / measured;
  return { width: Math.round(item.width * clampedFactor * 2) / 2, height: Math.round(item.height * clampedFactor * 2) / 2 };
}

export function initialImageSize(image: PreparedImage): { width: number; height: number } {
  const scale = Math.min(1, IMAGE_INITIAL_MAX_SIDE / Math.max(image.width, image.height));
  return { width: Math.round(image.width * scale), height: Math.round(image.height * scale) };
}

function parseStartSeconds(raw: string | null): number {
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw);
  if (!parts) return 0;
  return Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0);
}

export function parseYouTubeLink(input: string): YouTubeLink | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  const segments = url.pathname.split('/').filter(Boolean);
  let videoId: string | null | undefined = null;
  if (host === 'youtu.be') videoId = segments[0];
  else if (YOUTUBE_HOSTS.has(host)) {
    videoId = segments[0] === 'watch' ? url.searchParams.get('v') : YOUTUBE_PATH_PREFIXES.has(segments[0] ?? '') ? segments[1] : null;
  }
  if (!videoId || !YOUTUBE_VIDEO_ID.test(videoId)) return null;
  return { videoId, startSeconds: parseStartSeconds(url.searchParams.get('t') ?? url.searchParams.get('start')) };
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      reject(new Error('This browser cannot read that image.'));
    };
    image.src = url;
  });
}

function encodeCanvas(canvas: HTMLCanvasElement, mime: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, mime, REENCODE_QUALITY);
  });
}

export async function prepareAvatarImage(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImageElement(url);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_IMAGE_SIDE;
    canvas.height = AVATAR_IMAGE_SIDE;
    const context = canvas.getContext('2d');
    if (!context || side === 0) throw new Error('This browser cannot read that image.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, AVATAR_IMAGE_SIDE, AVATAR_IMAGE_SIDE);
    const left = (image.naturalWidth - side) / 2;
    const top = (image.naturalHeight - side) / 2;
    context.drawImage(image, left, top, side, side, 0, 0, AVATAR_IMAGE_SIDE, AVATAR_IMAGE_SIDE);
    const webp = canvas.toDataURL('image/webp', REENCODE_QUALITY);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', REENCODE_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImageElement(url);
    const { naturalWidth, naturalHeight } = image;
    if (naturalWidth === 0 || naturalHeight === 0) throw new Error('This browser cannot read that image.');
    const scale = Math.min(1, IMAGE_MAX_PIXELS_PER_SIDE / Math.max(naturalWidth, naturalHeight));
    if (scale === 1 && file.size <= KEEP_ORIGINAL_FILE_BELOW_BYTES && IMAGE_MIME_TYPES.includes(file.type)) {
      return { bytes: await file.arrayBuffer(), mime: file.type, width: naturalWidth, height: naturalHeight };
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot resize that image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    let encoded = await encodeCanvas(canvas, 'image/webp');
    if (encoded?.type !== 'image/webp') {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      encoded = await encodeCanvas(canvas, 'image/jpeg');
    }
    if (!encoded || encoded.size > MAX_ASSET_BYTES) throw new Error('That image is too large to share.');
    return { bytes: await encoded.arrayBuffer(), mime: encoded.type, width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
