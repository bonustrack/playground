import { chooseSteps, shouldDouble, shouldTake, type BotLevel } from './engine';
import type { Board, Cube, MatchInfo, Side, Variant } from './rules';

type Job =
  | { id: number; kind: 'move'; board: Board; side: Side; dice: [number, number]; level: BotLevel; variant: Variant }
  | { id: number; kind: 'double' | 'take'; board: Board; side: Side; cube: Cube; match: MatchInfo; level: BotLevel };

interface WorkerScope {
  onmessage: ((event: MessageEvent<Job>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  const job = event.data;
  try {
    if (job.kind === 'move')
      scope.postMessage({ id: job.id, steps: chooseSteps(job.board, job.side, job.dice, job.level, Math.random, job.variant) });
    else {
      const query = { board: job.board, side: job.side, cube: job.cube, match: job.match, level: job.level };
      scope.postMessage({ id: job.id, yes: job.kind === 'double' ? shouldDouble(query) : shouldTake(query) });
    }
  } catch (error) {
    scope.postMessage({ id: job.id, error: String(error) });
  }
};
