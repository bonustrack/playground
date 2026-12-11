import { useEffect, useReducer, useRef } from 'react';
import { callCache } from '../history';
import type { Odds, OddsInput } from './odds';

const MAX_CACHE = 64;
const SLICE_MS = 8;
const cache = callCache(new Map<string, Odds>());

function oddsKey(input: OddsInput): string {
  const sorted = (cards: readonly number[]): string => [...cards].sort((a, b) => a - b).join('.');
  return `${input.hands.map(sorted).join('|')}/${input.unknown}/${sorted(input.board)}`;
}

function seedOf(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

function remember(key: string, odds: Odds): void {
  cache.delete(key);
  cache.set(key, odds);
  for (const old of cache.keys()) {
    if (cache.size <= MAX_CACHE) break;
    cache.delete(old);
  }
}

interface Solver {
  solve: (key: string, input: OddsInput | null) => void;
  stop: () => void;
}

function createSolver(onDone: () => void): Solver {
  let worker: Worker | null = null;
  let current: { id: number; key: string; input: OddsInput } | null = null;
  let nextId = 1;
  const finish = (id: number, odds: Odds): void => {
    if (current?.id !== id) return;
    const { key } = current;
    current = null;
    remember(key, odds);
    onDone();
  };
  const runHere = (id: number, input: OddsInput, seed: number): void => {
    void import('./odds').then(({ oddsJob }) => {
      const job = oddsJob(input, seed);
      const slice = (): void => {
        if (current?.id !== id) return;
        if (job.run(performance.now() + SLICE_MS)) finish(id, job.result());
        else setTimeout(slice, 0);
      };
      slice();
    });
  };
  try {
    worker = new Worker(new URL('./odds.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; odds: Odds }>) => {
      finish(event.data.id, event.data.odds);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      if (current) runHere(current.id, current.input, seedOf(current.key));
    };
  } catch {
    worker = null;
  }
  return {
    solve(key, input) {
      if ((current?.key ?? '') === key) return;
      const id = nextId++;
      current = input ? { id, key, input } : null;
      if (worker) worker.postMessage({ id, input, seed: seedOf(key) });
      else if (input) runHere(id, input, seedOf(key));
    },
    stop() {
      worker?.terminate();
      worker = null;
      current = null;
    },
  };
}

export function useOdds(input: OddsInput | null): Odds | 'loading' | null {
  const key = input ? oddsKey(input) : '';
  const known = key ? cache.get(key) : undefined;
  const solver = useRef<Solver | null>(null);
  const [, solved] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!input || known) {
      solver.current?.solve('', null);
      return;
    }
    solver.current ??= createSolver(solved);
    solver.current.solve(key, input);
  }, [input, key, known]);
  useEffect(
    () => () => {
      solver.current?.stop();
      solver.current = null;
    },
    [],
  );
  if (!input) return null;
  return known ?? 'loading';
}
