import { chooseMove, HARD_TIME_MS, type BotLevel } from './engine';

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ id: number; moves: number[]; level: BotLevel }>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, moves, level } = event.data;
  try {
    scope.postMessage({ id, col: chooseMove(moves, level, level === 3 ? { timeMs: HARD_TIME_MS } : {}) });
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
