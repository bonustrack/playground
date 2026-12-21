import { translate } from '../../language';
import { LinearFilter, RepeatWrapping, SRGBColorSpace, Texture, type WebGLRenderer } from 'three';
import { fontName } from '@stage-labs/kit/tokens';
import assets from './assets.json';
import { decodeCells } from './cells';

type Entry = typeof assets.geometry;
type Progress = (fraction: number, label: string) => void;

async function download(entry: Entry, signal: AbortSignal, track: (bytes: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch('./city/saltworks/' + entry.file, { signal, mode: 'same-origin', redirect: 'error' });
  if (!response.ok || !response.body) throw new Error(translate('Missing Saltworks asset'));
  const reader = response.body.getReader();
  const bytes = new Uint8Array(entry.bytes);
  let offset = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes.set(chunk.value, offset);
    offset += chunk.value.length;
    track(chunk.value.length);
  }
  if (offset !== entry.bytes) throw new Error(translate('Incomplete Saltworks download'));
  return bytes;
}

export type MapTier = Exclude<keyof typeof assets, 'geometry'>;
type Atlas = Record<keyof typeof assets.desktop, Texture>;

async function upload(
  renderer: WebGLRenderer,
  texture: Texture,
  entry: Entry,
  signal: AbortSignal,
  track: (bytes: number) => void,
): Promise<void> {
  if (texture.name === entry.file) return;
  const bytes = await download(entry, signal, track);
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    imageOrientation: 'flipY',
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  try {
    signal.throwIfAborted();
    if (texture.name) texture.dispose();
    texture.image = image;
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    texture.name = entry.file;
  } finally {
    image.close();
  }
}

export async function uploadAtlas(
  renderer: WebGLRenderer,
  maps: Atlas,
  tier: MapTier,
  signal: AbortSignal,
  track: (bytes: number) => void = () => undefined,
): Promise<void> {
  const atlas = assets[tier];
  for (const key of Object.keys(atlas) as (keyof Atlas)[]) {
    signal.throwIfAborted();
    const texture = maps[key];
    if (texture.name === atlas[key].file) continue;
    if (key === 'surface') texture.anisotropy = Math.min(tier === 'compact' ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    await upload(renderer, texture, atlas[key], signal, track);
  }
}

async function load(renderer: WebGLRenderer, tier: MapTier, signal: AbortSignal, progress: Progress) {
  const atlas = assets[tier];
  const total = assets.geometry.bytes + Object.values(atlas).reduce((sum, entry) => sum + entry.bytes, 0);
  let loaded = 0;
  let percent = -1;
  const track = (bytes: number) => {
    loaded += bytes;
    const fraction = loaded / total;
    if (Math.floor(fraction * 100) !== percent) {
      percent = Math.floor(fraction * 100);
      progress(0.12 + fraction * 0.56, translate('Loading Saltworks · {0} / {1} MB', (loaded / 1e6).toFixed(1), (total / 1e6).toFixed(1)));
    }
  };
  const cells = await decodeCells(await download(assets.geometry, signal, track));
  const maps = {} as Atlas;
  for (const key of Object.keys(atlas) as (keyof Atlas)[]) {
    const texture = new Texture();
    texture.flipY = false;
    if (key === 'light' || key === 'sky') {
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
    }
    if (key === 'sky' || key === 'reflections') texture.wrapS = RepeatWrapping;
    if (key !== 'relief' && key !== 'micro' && key !== 'light') texture.colorSpace = SRGBColorSpace;
    maps[key] = texture;
  }
  const textures = Object.values(maps);
  try {
    await uploadAtlas(renderer, maps, tier, signal, track);
    signal.throwIfAborted();
    return { ...maps, textures, cells };
  } catch (error) {
    for (const texture of textures) texture.dispose();
    for (const cell of cells) cell.dispose();
    throw error;
  }
}

function retry(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<boolean> {
  const panel = document.createElement('div');
  panel.setAttribute('role', 'alert');
  panel.style.cssText = `position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:rgba(9,20,27,.94);font:18px ${fontName.sans};color:white`;
  panel.textContent = translate('Saltworks could not load.');
  canvas.after(panel);
  return new Promise((resolve) => {
    const cancel = () => finish(false);
    function finish(again: boolean) {
      signal.removeEventListener('abort', cancel);
      panel.remove();
      resolve(again);
    }
    signal.addEventListener('abort', cancel, { once: true });
    for (const label of ['Retry', 'Back to lobby']) {
      const button = document.createElement('button');
      button.style.cssText = 'background:white;color:#182731;border:0;border-radius:24px;min-width:160px;padding:12px 20px;font:inherit;cursor:pointer';
      button.textContent = label;
      button.onclick = () => finish(label === 'Retry');
      panel.append(button);
      if (label === 'Retry') button.focus();
    }
  });
}

export async function loadDepot(renderer: WebGLRenderer, tier: MapTier, signal: AbortSignal, progress: Progress) {
  for (;;) {
    signal.throwIfAborted();
    try {
      return await load(renderer, tier, signal, progress);
    } catch (error) {
      if (signal.aborted || !(await retry(renderer.domElement, signal))) throw error;
    }
  }
}
