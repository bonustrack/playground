import type { GameContext, System } from './types';

const STORAGE_KEY = 'playground.city.progress';
const SAVE_EVERY_MS = 4000;
const KEEP_MS = 1000 * 60 * 60 * 24 * 7;
const MAX_ROOMS = 12;

interface Saved {
  cash: number;
  armor: number;
  weapon: string;
  weapons: Record<string, number>;
  beard?: number;
  at: number;
}

function readAll(): Record<string, Saved> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, Saved>) : {};
  } catch {
    return {};
  }
}

function valid(value: unknown): value is Saved {
  if (typeof value !== 'object' || value === null) return false;
  const saved = value as Partial<Saved>;
  return (
    typeof saved.cash === 'number' &&
    Number.isFinite(saved.cash) &&
    saved.cash >= 0 &&
    saved.cash < 10_000_000 &&
    typeof saved.armor === 'number' &&
    typeof saved.at === 'number' &&
    typeof saved.weapon === 'string' &&
    typeof saved.weapons === 'object' &&
    saved.weapons !== null &&
    Object.values(saved.weapons).every((rounds) => typeof rounds === 'number' && Number.isFinite(rounds) && rounds >= 0)
  );
}

export function createProgressSystem(): System {
  let ctx: GameContext;
  let restored = false;
  let timer = SAVE_EVERY_MS;
  let last = '';

  const snapshot = (): Saved => ({
    cash: ctx.economy.cash,
    armor: Math.round(ctx.player.state.armor),
    weapon: ctx.weapons.current,
    weapons: ctx.weapons.inventory?.() ?? {},
    ...(ctx.player.extras.beard ? { beard: ctx.player.extras.beard } : {}),
    at: Date.now(),
  });

  const save = (): void => {
    if (!restored) return;
    const next = snapshot();
    const key = JSON.stringify({ ...next, at: 0 });
    if (key === last) return;
    last = key;
    const all = readAll();
    all[ctx.roomId] = next;
    const kept = Object.entries(all)
      .filter(([, value]) => valid(value) && Date.now() - value.at < KEEP_MS)
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, MAX_ROOMS);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
    } catch {
      return;
    }
  };

  const restore = (): void => {
    restored = true;
    const saved = readAll()[ctx.roomId];
    if (!valid(saved) || Date.now() - saved.at > KEEP_MS) return;
    ctx.economy.store.set({ cash: Math.round(saved.cash) });
    if (saved.armor > 0) ctx.player.addArmor(Math.min(100, saved.armor));
    for (const [id, rounds] of Object.entries(saved.weapons)) ctx.weapons.give(id, rounds);
    if (ctx.weapons.has(saved.weapon)) ctx.weapons.select(saved.weapon);
    if (typeof saved.beard === 'number' && Number.isInteger(saved.beard) && saved.beard > 0 && saved.beard < 256)
      ctx.player.extras.beard = saved.beard;
    last = JSON.stringify({ ...snapshot(), at: 0 });
  };

  return {
    name: 'progress',
    init: (context) => {
      ctx = context;
      ctx.expose('progress', () => readAll()[ctx.roomId] ?? null);
    },
    update: (dt) => {
      if (!restored) {
        if (ctx.player.state.downAt === 0) restore();
        return;
      }
      timer -= dt * 1000;
      if (timer > 0) return;
      timer = SAVE_EVERY_MS;
      save();
    },
    dispose: () => {
      save();
    },
  };
}
