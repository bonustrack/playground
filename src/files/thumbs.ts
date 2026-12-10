import { IMAGE_PREVIEW_TYPES, THUMB_MAX_BYTES } from './model';

const THUMB_SIDES = [320, 240, 160];
const THUMB_QUALITY = 0.8;

interface Thumbnail {
  blob: Blob;
  width: number;
  height: number;
}

export function sniffImage(bytes: Uint8Array): string | null {
  const at = (offset: number, ...values: number[]): boolean => values.every((value, index) => bytes[offset + index] === value);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (at(4, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69)) return 'image/avif';
  if (at(0, 0x42, 0x4d)) return 'image/bmp';
  return null;
}

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, THUMB_QUALITY);
  });
}

export async function makeThumbnail(file: Blob, mime: string): Promise<Thumbnail | null> {
  if (!IMAGE_PREVIEW_TYPES.has(mime) || typeof createImageBitmap !== 'function') return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    const { width, height } = bitmap;
    if (width === 0 || height === 0) return null;
    for (const side of THUMB_SIDES) {
      const scale = Math.min(1, side / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const type of ['image/webp', 'image/jpeg']) {
        const blob = await encode(canvas, type);
        if (blob && blob.size <= THUMB_MAX_BYTES && blob.type === type) return { blob, width, height };
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}
