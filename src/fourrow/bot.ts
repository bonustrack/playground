import { translate } from '../language';
import type { BotLevel } from './engine';

interface Pending {
  resolve: (col: number) => void;
  reject: (error: Error) => void;
}

export const BOT_LEVELS: readonly { level: BotLevel; name: string; detail: string }[] = [
  { level: 1, get name() { return translate('Easy'); }, get detail() { return translate('Makes plenty of mistakes. Good for kids'); } },
  { level: 2, get name() { return translate('Normal'); }, get detail() { return translate('Sees simple traps and blocks your lines'); } },
  { level: 3, get name() { return translate('Hard'); }, get detail() { return translate('Thinks far ahead and plays the endings perfectly'); } },
];

export function botName(level: number): string {
  return translate('Computer · {0}', BOT_LEVELS.find((item) => item.level === level)?.name ?? translate('Easy'));
}

export const isBotLevel = (value: unknown): value is BotLevel => value === 1 || value === 2 || value === 3;

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
const pending = new Map<number, Pending>();

function fail(error: Error): void {
  for (const job of pending.values()) job.reject(error);
  pending.clear();
}

function start(): Worker | null {
  if (worker || broken) return worker;
  try {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    broken = true;
    return null;
  }
  worker.onmessage = (event: MessageEvent<{ id: number; col?: number; error?: string }>) => {
    const job = pending.get(event.data.id);
    if (!job) return;
    pending.delete(event.data.id);
    if (typeof event.data.col === 'number') job.resolve(event.data.col);
    else job.reject(new Error(event.data.error ?? translate('The computer could not move')));
  };
  worker.onerror = () => {
    broken = true;
    worker?.terminate();
    worker = null;
    fail(new Error(translate('The computer stopped')));
  };
  return worker;
}

export function askBot(moves: readonly number[], level: BotLevel): Promise<number> {
  const active = start();
  if (!active) return import('./engine').then(({ chooseMove }) => chooseMove(moves, level, level === 3 ? { timeMs: 500 } : {}));
  const id = nextId++;
  return new Promise<number>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    active.postMessage({ id, moves: [...moves], level });
  });
}

export function releaseBot(): void {
  worker?.terminate();
  worker = null;
  fail(new Error('stopped'));
}
