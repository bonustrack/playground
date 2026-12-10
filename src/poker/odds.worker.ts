import { oddsJob, type OddsInput } from './odds';

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ id: number; input: OddsInput | null; seed: number }>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = globalThis as unknown as WorkerScope;
let latest = 0;

scope.onmessage = (event) => {
  const { id, input, seed } = event.data;
  latest = id;
  if (!input) return;
  const job = oddsJob(input, seed);
  const slice = (): void => {
    if (latest !== id) return;
    if (job.run(performance.now() + 40)) scope.postMessage({ id, odds: job.result() });
    else setTimeout(slice, 0);
  };
  slice();
};
