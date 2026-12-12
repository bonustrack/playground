const exits = new Map<string, Map<string, ReturnType<typeof setTimeout>>>();

export function openScope(id: string): () => void {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  exits.set(id, timers);
  return () => {
    exits.delete(id);
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  };
}

export function cancelExit(id: string, game: string): void {
  const timers = exits.get(id);
  clearTimeout(timers?.get(game));
  timers?.delete(game);
}

export function scheduleExit(id: string, game: string, delay: number, run: () => void): void {
  const timers = exits.get(id);
  if (!timers) return;
  cancelExit(id, game);
  timers.set(
    game,
    setTimeout(() => {
      timers.delete(game);
      if (exits.get(id) === timers) run();
    }, delay),
  );
}

export function inCall<T extends { sessionId: string }>(ref: { current: T | null }, id: string | null): T | null {
  return ref.current?.sessionId === id ? ref.current : null;
}
