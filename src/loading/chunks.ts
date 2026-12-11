import chunks from 'virtual:chunks';
import { lazy } from '../components/lazy';
import { hrefOf, warm } from './progress';

let sizes: Map<string, number> | null = null;

export function builtSize(url: string): number | null {
  if (!chunks) return null;
  const built = chunks;
  sizes ??= new Map(built.files.map((name, index) => [hrefOf(name), built.sizes[index] ?? 0]));
  return sizes.get(hrefOf(url)) ?? null;
}

export function chunkAssets(key: string): string[] {
  return (chunks?.assets[key] ?? []).flatMap((index) => {
    const name = chunks?.files[index];
    return name ? [hrefOf(name)] : [];
  });
}

export function warmChunks(task: string, keys: readonly string[], assets = false): Promise<void> {
  if (!chunks) return Promise.resolve();
  const built = chunks;
  const picked = new Set(keys.flatMap((key) => [...(built.entries[key] ?? []), ...(assets ? (built.assets[key] ?? []) : [])]));
  return Promise.all(
    [...picked].flatMap((index) => {
      const name = built.files[index];
      return name ? [warm(task, name, built.sizes[index] ?? null)] : [];
    }),
  ).then(() => undefined);
}

export function loadChunk<T>(
  task: string,
  keys: readonly string[],
  load: () => Promise<T>,
  art: Readonly<Record<string, number>> = {},
): Promise<T> {
  const pictures = Object.entries(art).map(([path, size]) => warm(task, `./${path}`, size).catch(() => undefined));
  return Promise.all([...pictures, warmChunks(task, keys)]).then(load);
}

type Component = Awaited<ReturnType<Parameters<typeof lazy>[0]>>['default'];

export interface ChunkOptions {
  task?: string;
  keys?: readonly string[];
  art?: Readonly<Record<string, number>>;
}

export function lazyChunk<T extends Component>(key: string, load: () => Promise<{ default: T }>, options: ChunkOptions = {}): T {
  const { task = key, keys = [key], art = {} } = options;
  return lazy(() => loadChunk(task, keys, load, art));
}
