import type { BotLevel } from './engine';
import type { Board, Cube, MatchInfo, Side, Step, Variant } from './rules';

interface Pending {
  resolve: (value: { steps?: Step[]; yes?: boolean }) => void;
  reject: (error: Error) => void;
}

export const BOT_LEVELS: readonly { level: BotLevel; name: string; detail: string; long: string }[] = [
  { level: 1, name: 'Easy', detail: 'Plays loosely and never doubles', long: 'Plays loosely' },
  { level: 2, name: 'Normal', detail: 'Solid moves and sensible with the cube', long: 'Solid moves that block your way' },
  { level: 3, name: 'Hard', detail: 'Weighs every reply you could roll', long: 'Weighs every reply you could roll' },
];

export function botName(level: number): string {
  return `Computer · ${BOT_LEVELS.find((item) => item.level === level)?.name ?? 'Easy'}`;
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
  worker.onmessage = (event: MessageEvent<{ id: number; steps?: Step[]; yes?: boolean; error?: string }>) => {
    const job = pending.get(event.data.id);
    if (!job) return;
    pending.delete(event.data.id);
    if (event.data.error) job.reject(new Error(event.data.error));
    else job.resolve(event.data);
  };
  worker.onerror = () => {
    broken = true;
    worker?.terminate();
    worker = null;
    fail(new Error('The computer stopped'));
  };
  return worker;
}

function ask(job: Record<string, unknown>): Promise<{ steps?: Step[]; yes?: boolean }> {
  const active = start();
  if (!active)
    return import('./engine').then((engine) => {
      const query = job as unknown as {
        board: Board;
        side: Side;
        dice: [number, number];
        cube: Cube;
        match: MatchInfo;
        level: BotLevel;
        variant: Variant;
        kind: string;
      };
      if (query.kind === 'move')
        return { steps: engine.chooseSteps(query.board, query.side, query.dice, query.level, Math.random, query.variant) };
      return { yes: query.kind === 'double' ? engine.shouldDouble(query) : engine.shouldTake(query) };
    });
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    active.postMessage({ ...job, id });
  });
}

export async function askMove(
  board: Board,
  side: Side,
  dice: readonly [number, number],
  level: BotLevel,
  variant: Variant,
): Promise<Step[]> {
  return (await ask({ kind: 'move', board, side, dice: [...dice], level, variant })).steps ?? [];
}

export async function askCube(
  kind: 'double' | 'take',
  board: Board,
  side: Side,
  cube: Cube,
  match: MatchInfo,
  level: BotLevel,
): Promise<boolean> {
  return (await ask({ kind, board, side, cube, match, level })).yes === true;
}

export function releaseBot(): void {
  worker?.terminate();
  worker = null;
  fail(new Error('stopped'));
}
