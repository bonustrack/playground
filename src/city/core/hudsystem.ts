import type { GameContext, HudState, MapMarker, System } from './types';
import { RESPAWN_MS } from '../player/local';
import { pruneFeed, type HudStores } from './hud';

const HUD_REFRESH_MS = 120;
const KEEP_KEYS_WHEN_PAUSED = import.meta.env.DEV && typeof navigator !== 'undefined' && navigator.webdriver;

export function createHudSystem(stores: HudStores, refreshInteract: () => void): System {
  let ctx: GameContext;
  let timer = 0;
  const unsubscribes: (() => void)[] = [];

  const refresh = (): void => {
    const now = ctx.clock.now;
    const state = ctx.player.state;
    const car = ctx.vehicles.mine();
    refreshInteract();
    const interaction = ctx.interact.current();
    const scores: HudState['scores'] = [
      { id: ctx.me().id, name: ctx.me().name, color: state.color, kos: state.kos, me: true },
      ...[...ctx.players.list()].map((remote) => ({
        id: remote.id,
        name: remote.state.name,
        color: remote.state.color,
        kos: remote.state.kos ?? 0,
        me: false,
      })),
    ].sort((a, b) => b.kos - a.kos || a.name.localeCompare(b.name));
    const next: HudState = {
      hp: Math.round(state.hp),
      armor: Math.round(state.armor),
      down: state.downAt > 0,
      respawnIn: state.downAt ? Math.max(1, Math.ceil((RESPAWN_MS - (now - state.downAt)) / 1000)) : 0,
      knockedBy: state.knockedBy,
      inCar: car !== null,
      speed: car ? Math.round(Math.abs(car.speed) * 3.6) : 0,
      prompt:
        interaction && !state.downAt
          ? {
              label: interaction.label,
              touchLabel: interaction.touchLabel,
              ...(interaction.confirm ? { confirm: interaction.confirm } : {}),
              ...(interaction.disabled ? { disabled: true } : {}),
            }
          : null,
      scores,
      weapon: ctx.weapons.view(),
      wanted: ctx.life.wanted,
      evade: ctx.life.wanted > 0 ? Math.round((ctx.life.evasion?.() ?? -1) * 20) / 20 : -1,
      interior: ctx.interiors.current?.name ?? null,
      hour: Math.floor(ctx.env.hour * 4) / 4,
    };
    const previous = ctx.hudState.get();
    if (JSON.stringify(previous) !== JSON.stringify(next)) ctx.hudState.set(next);
    pruneFeed(stores, now);
    const markers: MapMarker[] = [];
    for (const remote of ctx.players.list())
      markers.push({
        id: remote.id,
        x: remote.position.x,
        z: remote.position.z,
        kind: 'player',
        color: remote.state.color,
        label: remote.state.name,
      });
    ctx.map.set('players', markers);
  };

  return {
    name: 'hud',
    init: (context) => {
      ctx = context;
      unsubscribes.push(
        ctx.input.on('map', () => {
          const open = !ctx.map.store.get().open;
          ctx.map.store.set({ open });
          if (!open && !ctx.input.touch) ctx.input.lock();
        }),
        ctx.input.on('interact', () => {
          ctx.interact.trigger();
        }),
        ctx.map.store.subscribe(() => {
          const open = ctx.map.store.get().open;
          ctx.input.setEnabled('map', !open);
          if (open && document.pointerLockElement) document.exitPointerLock();
        }),
        ctx.ui.subscribe(() => {
          const ui = ctx.ui.get();
          ctx.input.setEnabled('settings', !ui.settingsOpen);
          ctx.input.setEnabled('pause', !ui.paused || KEEP_KEYS_WHEN_PAUSED);
          ctx.input.setEnabled('scores', !ui.scoresOpen || KEEP_KEYS_WHEN_PAUSED);
          if (ui.settingsOpen && document.pointerLockElement) document.exitPointerLock();
          if (ui.locked && (ui.scoresOpen || ui.settingsOpen)) ctx.ui.patch({ scoresOpen: false, settingsOpen: false });
        }),
      );
    },
    update: (dt) => {
      const held = ctx.input.held('scores');
      const ui = ctx.ui.get();
      const paused =
        ui.ready &&
        !ctx.input.touch &&
        !ctx.input.locked &&
        !held &&
        !ui.scoresOpen &&
        !ui.settingsOpen &&
        !ctx.map.store.get().open &&
        ctx.player.state.downAt === 0;
      if (held !== ui.tabHeld || paused !== ui.paused) ctx.ui.patch({ tabHeld: held, paused });
      timer -= dt * 1000;
      if (timer > 0) return;
      timer = HUD_REFRESH_MS;
      refresh();
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    },
  };
}
