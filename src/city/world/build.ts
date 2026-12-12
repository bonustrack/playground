import { LOD, Mesh, Object3D, RepeatWrapping, type Scene, type WebGLRenderer } from 'three';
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
  const small = compact || renderer.capabilities.maxTextureSize < 3584;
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
    if (small && geometry.userData.nearOnly && geometry.boundingSphere) {
      const lod = new LOD();
      const { center, radius } = geometry.boundingSphere;
      lod.position.copy(center);
      mesh.matrix.makeTranslation(-center.x, -center.y, -center.z);
      lod.addLevel(mesh, 0);
      lod.addLevel(new Object3D(), 18 + radius, 0.1);
      scene.add(lod);
    } else {
      scene.add(mesh);
    }
  }
  addHarbor(owned, scene, depot.sky, depot.relief, depot.surface, depot.reflections);
  progress(0.69, 'Preparing the harbor');
  for (const texture of depot.textures) {
    if (signal.aborted) return;
    renderer.initTexture(texture);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}
