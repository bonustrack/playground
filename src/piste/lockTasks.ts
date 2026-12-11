import { lockAndShuffle, pickAndLock, rekey, unlock } from './lock';

export type LockTask =
  | { op: 'shuffle'; values: string[]; key: string }
  | { op: 'pick'; values: string[]; keys: string[] }
  | { op: 'rekey'; values: string[]; key: string; keys: string[] }
  | { op: 'open'; items: { value: string; keys: string[] }[] };

export function runLockTask(task: LockTask): string[] {
  if (task.op === 'shuffle') return lockAndShuffle(task.values, task.key);
  if (task.op === 'pick') return pickAndLock(task.values, task.keys);
  if (task.op === 'rekey') return rekey(task.values, task.key, task.keys);
  return task.items.map((item) => unlock(item.value, item.keys));
}
