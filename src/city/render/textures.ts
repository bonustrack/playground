import {
  CanvasTexture,
  LinearSRGBColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
  type WebGLRenderer,
} from 'three';
import interiorSizes from 'virtual:public-sizes/city/interiors';
import lifeSizes from 'virtual:public-sizes/city/life';
import textureSizes from 'virtual:public-sizes/city/textures';
import weaponSizes from 'virtual:public-sizes/city/weapons';
import { fetchPicture } from '../../loading/progress';
import type { Owned } from '../../race/visuals';

export const CITY_TASK = 'city';
const TEXTURE_BASE = './city/textures/';
const SIZES: Record<string, number> = { ...interiorSizes, ...lifeSizes, ...textureSizes, ...weaponSizes };

const sizeOf = (url: string): number | null => SIZES[new URL(url, 'https://city.invalid/').pathname.slice(1)] ?? null;
const LOAD_TIMEOUT_MS = 15000;

export interface TextureLibrary {
  load: (file: string, options?: { color?: boolean; repeat?: boolean }) => Promise<Texture | null>;
  paint: (width: number, height: number, draw: (context: CanvasRenderingContext2D) => void, repeat?: boolean) => CanvasTexture;
}

export function createTextures(owned: Owned, renderer: WebGLRenderer): TextureLibrary {
  const loader = new TextureLoader();
  const cache = new Map<string, Promise<Texture | null>>();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return {
    load: (file, options) => {
      const color = options?.color ?? true;
      const key = `${file}:${color ? 'c' : 'l'}`;
      const cached = cache.get(key);
      if (cached) return cached;
      const url = `${TEXTURE_BASE}${file}`;
      const pending = new Promise<Texture | null>((resolve) => {
        const timer = window.setTimeout(() => {
          resolve(null);
        }, LOAD_TIMEOUT_MS);
        const fail = (): void => {
          window.clearTimeout(timer);
          resolve(null);
        };
        void fetchPicture(CITY_TASK, url, sizeOf(url)).then((picture) => {
          loader.load(
            picture,
            (texture) => {
              URL.revokeObjectURL(picture);
              window.clearTimeout(timer);
              texture.colorSpace = color ? SRGBColorSpace : LinearSRGBColorSpace;
              texture.anisotropy = anisotropy;
              if (options?.repeat ?? true) {
                texture.wrapS = RepeatWrapping;
                texture.wrapT = RepeatWrapping;
              }
              owned.textures.push(texture);
              resolve(texture);
            },
            undefined,
            () => {
              URL.revokeObjectURL(picture);
              fail();
            },
          );
        }, fail);
      });
      cache.set(key, pending);
      return pending;
    },
    paint: (width, height, draw, repeat = false) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) draw(context);
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = anisotropy;
      if (repeat) {
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
      }
      owned.textures.push(texture);
      return texture;
    },
  };
}
