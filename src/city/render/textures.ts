import {
  CanvasTexture,
  LinearSRGBColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Owned } from '../../race/visuals';

const TEXTURE_BASE = './city/textures/';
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
      const pending = new Promise<Texture | null>((resolve) => {
        const timer = window.setTimeout(() => {
          resolve(null);
        }, LOAD_TIMEOUT_MS);
        loader.load(
          `${TEXTURE_BASE}${file}`,
          (texture) => {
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
            window.clearTimeout(timer);
            resolve(null);
          },
        );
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
