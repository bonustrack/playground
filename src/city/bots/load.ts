import type { CollisionWorld } from '../sim/collision';
import { navigation, type Graph, type Navigation } from './navigation';

const cache = new WeakMap<CollisionWorld['boxes'], Promise<Navigation>>();

export function loadNavigation(world: CollisionWorld): Promise<Navigation> {
  const saved = cache.get(world.boxes);
  if (saved) return saved;
  const pending = new Promise<Navigation>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Graph>) => {
      worker.terminate();
      resolve(navigation(data));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage(world);
  });
  cache.set(world.boxes, pending);
  void pending.catch(() => cache.delete(world.boxes));
  return pending;
}
