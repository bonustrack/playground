import type { GameContext } from '../core/context';
import { createLocalPlayer, type LocalPlayer } from '../player/local';
import type { Remotes } from '../player/remotes';
import { INTERP_TICKS } from '../sim/tick';
import { createBrain } from './brain';
import type { Navigation, Point } from './navigation';
import { distance } from './steering';

export function createBots(ctx: GameContext, nav: Navigation, remotes: Remotes, actors: Map<string, LocalPlayer>) {
  const { config, map, world } = ctx;
  const group = config.bots.map((bot, index) => {
    const player = createLocalPlayer(ctx, remotes, actors, bot.id);
    const brain = createBrain(map, world, nav, config.seed, config.roster.indexOf(bot.id), bot.difficulty);
    const targets = () => player.targets(ctx.tick() - INTERP_TICKS);
    return { bot, index, player, brain, targets };
  });

  function hear(id: string, pos: Point, tick: number): void {
    for (const { bot, player, brain } of group) {
      if (bot.id !== id && player.sim.alive && distance(player.sim, pos) < 38) brain.hear(pos, tick);
    }
  }

  function step(tick: number, live: boolean): void {
    const online = ctx.config.roster.length > group.length + 1;
    for (const { bot, index, player, brain, targets } of group) {
      player.ensureSpawned(tick);
      const frame = brain.frame(player.sim, tick, targets);
      const result = player.step(tick, frame, live);
      if (result.weapon.shots.length) hear(bot.id, player.sim, tick);
      if ((tick + index) % (player.sim.alive ? 3 : 12) !== 0) continue;
      const packet = player.stateFor(tick);
      remotes.onState({ ...packet, id: ctx.myId });
      if (online) ctx.session.net.send(packet);
    }
  }

  return {
    step,
    hear,
    list: () => group.map(({ bot, player, brain }) => {
      const { x, y, z, health, life, alive } = player.sim;
      return { ...bot, x, y, z, health, life, alive, ...brain.status(), ...(!alive ? { state: 'dead', target: null } : {}) };
    }),
  };
}
