import { runDeckTask, type DeckTask } from './deckTasks';

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ id: number; task: DeckTask }>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, task } = event.data;
  try {
    scope.postMessage({ id, result: runDeckTask(task) });
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
