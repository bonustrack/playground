import { runLockTask, type LockTask } from './lockTasks';

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ id: number; task: LockTask }>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, task } = event.data;
  try {
    scope.postMessage({ id, result: runLockTask(task) });
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
