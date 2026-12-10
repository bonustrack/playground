import { lockAndShuffle, openCard, pickAndLock, rekey } from './crypto';

export type DeckTask =
  | { op: 'shuffle'; values: string[]; key: string }
  | { op: 'pick'; values: string[]; keys: string[] }
  | { op: 'rekey'; values: string[]; key: string; keys: string[] }
  | { op: 'open'; items: { value: string; keys: string[] }[] };

export type DeckResult = string[] | (number | null)[];

export function runDeckTask(task: DeckTask): DeckResult {
  if (task.op === 'shuffle') return lockAndShuffle(task.values, task.key);
  if (task.op === 'pick') return pickAndLock(task.values, task.keys);
  if (task.op === 'rekey') return rekey(task.values, task.key, task.keys);
  return task.items.map((item) => openCard(item.value, item.keys));
}
