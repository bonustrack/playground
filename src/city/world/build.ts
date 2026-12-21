import { translate } from '../../language';
import { LOD, Mesh, Object3D, type Scene, type Vector3, type WebGLRenderer } from 'three';
import type { Owned } from '../../race/visuals';
import { addHarbor } from '../render/environment';
import { depotMaterial } from '../render/saltworks';
import type { RenderPipeline } from '../render/renderer';
import { loadDepot, uploadAtlas, type MapTier } from './load';

export async function buildMap(
  owned: Owned,
  scene: Scene,
  renderer: WebGLRenderer,
  compact: boolean,
  signal: AbortSignal,
  progress: (fraction: number, label: string) => void,
  pipeline?: RenderPipeline,
): Promise<void> {
  const limit = renderer.capabilities.maxTextureSize;
  const small = compact || limit < 2048;
  const tierFor = (level: RenderPipeline['level']): MapTier => {
    if (small || level === 'low') return 'compact';
    return level === 'medium' || limit < 2560 ? 'desktop' : 'premium';
  };
  const initial = tierFor(pipeline?.level ?? 'medium');
  const depot = await loadDepot(renderer, initial, signal, progress);
  if (signal.aborted) {
    for (const texture of depot.textures) texture.dispose();
    return;
  }
  owned.textures.push(...depot.textures);
  owned.geometries.push(...depot.cells);
  const material = depotMaterial(depot);
  owned.materials.push(material);
  for (const geometry of depot.cells) {
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    const scale = geometry.userData.scale as number;
    const origin = geometry.userData.transform as Vector3;
    mesh.matrix.makeScale(scale, scale, scale).setPosition(origin);
    if (geometry.userData.nearOnly && geometry.boundingSphere) {
      const lod = new LOD();
      const { center, radius } = geometry.boundingSphere;
      lod.position.copy(center).multiplyScalar(scale).add(origin);
      mesh.matrix.setPosition(-center.x * scale, -center.y * scale, -center.z * scale);
      lod.addLevel(mesh, 0);
      lod.addLevel(new Object3D(), (small ? 18 : 36) + radius * scale, 0.1);
      scene.add(lod);
    } else {
      scene.add(mesh);
    }
  }
  addHarbor(owned, scene, depot.sky, depot.relief, depot.surface, depot.reflections);
  progress(0.69, translate('Preparing the harbor'));
  if (small || !pipeline || signal.aborted) return;
  let pending: AbortController | undefined;
  let requested = initial;
  const unsubscribe = pipeline.onLevel((level) => {
    const next = tierFor(level);
    if (next === requested) return;
    requested = next;
    pending?.abort();
    const request = new AbortController();
    pending = request;
    void uploadAtlas(renderer, depot, next, request.signal).catch((error: unknown) => {
      if (!request.signal.aborted) console.warn('Saltworks texture change interrupted', error);
    });
  });
  signal.addEventListener('abort', () => {
    pending?.abort();
    unsubscribe();
  }, { once: true });
}
