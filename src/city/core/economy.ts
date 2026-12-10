import { createStore } from './store';
import type { EconomyService, GameContext } from './types';

const START_CASH = 500;

export function createEconomy(context: () => GameContext): EconomyService {
  const store = createStore({ cash: START_CASH });
  return {
    get cash() {
      return store.get().cash;
    },
    add: (amount) => {
      if (!Number.isFinite(amount) || amount === 0) return;
      store.set({ cash: Math.max(0, Math.round(store.get().cash + amount)) });
      if (amount > 0) context().audio.play('cash', { volume: 0.7 });
    },
    spend: (amount) => {
      if (!Number.isFinite(amount) || amount < 0 || store.get().cash < amount) return false;
      store.set({ cash: Math.round(store.get().cash - amount) });
      return true;
    },
    store,
  };
}
