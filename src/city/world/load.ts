import { LinearFilter, SRGBColorSpace, Texture } from 'three';
import { fontName } from '@stage-labs/kit/tokens';
import assets from './assets.json';
import { decodeCells } from './cells';

type Entry = typeof assets.geometry;
type Progress = (fraction: number, label: string) => void;

async function download(entry: Entry, signal: AbortSignal, track: (bytes: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch('./city/saltworks/' + entry.file, { signal, mode: 'same-origin', redirect: 'error' });
  if (!response.ok || !response.body) throw new Error('Missing Saltworks asset');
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
  if (offset !== entry.bytes) throw new Error('Incomplete Saltworks download');
  return bytes;
}

async function load(compact: boolean, parent: AbortSignal, progress: Progress) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  parent.addEventListener('abort', abort, { once: true });
  const { signal } = controller;
  const atlas = compact ? assets.compact : assets.desktop;
  const total = assets.geometry.bytes + Object.values(atlas).reduce((sum, entry) => sum + entry.bytes, 0);
  let loaded = 0;
  let percent = -1;
  const read = (entry: Entry) => download(entry, signal, (bytes) => {
    loaded += bytes;
    const fraction = loaded / total;
    if (Math.floor(fraction * 100) !== percent) {
      percent = Math.floor(fraction * 100);
      progress(0.12 + fraction * 0.56, `Loading Saltworks · ${(loaded / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB`);
    }
  });
  const textures: Texture[] = [];
  const bitmap = async (entry: Entry, srgb: boolean) => {
    const bytes = await read(entry);
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (signal.aborted) {
      image.close();
      signal.throwIfAborted();
    }
    const texture = new Texture(image);
    texture.flipY = false;
    texture.generateMipmaps = entry !== atlas.light;
    if (!texture.generateMipmaps) texture.minFilter = LinearFilter;
    if (srgb) texture.colorSpace = SRGBColorSpace;
    texture.addEventListener('dispose', () => image.close());
    texture.needsUpdate = true;
    textures.push(texture);
    return texture;
  };
  try {
    const geometry = read(assets.geometry).then(decodeCells);
    const color = bitmap(atlas.surface, true);
    const detail = compact ? geometry.then(() => bitmap(atlas.relief, false)) : bitmap(atlas.relief, false);
    const lighting = compact ? color.then(() => bitmap(atlas.light, false)) : bitmap(atlas.light, false);
    const panorama = detail.then(() => bitmap(atlas.sky, true));
    const probes = lighting.then(() => bitmap(atlas.reflections, true));
    const [cells, surface, relief, light, sky, reflections] = await Promise.all([geometry, color, detail, lighting, panorama, probes]);
    signal.throwIfAborted();
    return { cells, surface, relief, light, sky, reflections, textures };
  } catch (error) {
    controller.abort();
    for (const texture of textures) texture.dispose();
    throw error;
  } finally {
    parent.removeEventListener('abort', abort);
  }
}

function retry(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<boolean> {
  const panel = document.createElement('div');
  panel.setAttribute('role', 'alert');
  panel.style.cssText = `position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:rgba(9,20,27,.94);font:18px ${fontName.sans};color:white`;
  panel.textContent = 'Saltworks could not load.';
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

export async function loadDepot(canvas: HTMLCanvasElement, compact: boolean, signal: AbortSignal, progress: Progress) {
  for (;;) {
    signal.throwIfAborted();
    try {
      return await load(compact, signal, progress);
    } catch (error) {
      if (signal.aborted || !(await retry(canvas, signal))) throw error;
    }
  }
}
