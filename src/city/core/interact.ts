import type { InteractService, Interaction } from './types';

export function createInteract(): InteractService & { refresh: () => Interaction | null } {
  const finders = new Map<string, () => Interaction | null>();
  let best: Interaction | null = null;

  const refresh = (): Interaction | null => {
    best = null;
    let bestScore = Infinity;
    for (const finder of finders.values()) {
      let found: Interaction | null = null;
      try {
        found = finder();
      } catch (error) {
        console.error('city interaction failed', error);
      }
      if (!found) continue;
      const score = found.distance - (found.priority ?? 0) * 100;
      if (score < bestScore) {
        bestScore = score;
        best = found;
      }
    }
    return best;
  };

  return {
    register: (owner, finder) => {
      finders.set(owner, finder);
      return () => {
        if (finders.get(owner) === finder) finders.delete(owner);
      };
    },
    current: () => best,
    trigger: () => {
      const chosen = refresh();
      chosen?.run();
      refresh();
    },
    refresh,
  };
}
