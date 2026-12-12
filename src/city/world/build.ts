import { Mesh, RepeatWrapping, type Scene, type WebGLRenderer } from 'three';
import type { Owned } from '../../race/visuals';
import { addHarbor } from '../render/environment';
import { depotMaterial } from '../render/saltworks';
import { loadDepot } from './load';

export async function buildMap(
  owned: Owned,
  scene: Scene,
  renderer: WebGLRenderer,
  compact: boolean,
  signal: AbortSignal,
  progress: (fraction: number, label: string) => void,
): Promise<void> {
  const small = compact || renderer.capabilities.maxTextureSize < 2560;
  const depot = await loadDepot(renderer.domElement, small, signal, progress);
  if (signal.aborted) {
    for (const texture of depot.textures) texture.dispose();
    return;
  }
  owned.textures.push(...depot.textures);
  owned.geometries.push(...depot.cells);
  depot.surface.anisotropy = Math.min(small ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
  depot.reflections.wrapS = RepeatWrapping;
  const material = depotMaterial(depot);
  owned.materials.push(material);
  for (const geometry of depot.cells) {
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }
  addHarbor(owned, scene, depot.sky, depot.relief);
  progress(0.69, 'Preparing the harbor');
  for (const texture of depot.textures) {
    if (signal.aborted) return;
    renderer.initTexture(texture);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}
