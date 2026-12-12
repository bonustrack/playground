import { botMove, type Level } from './bots';
import { rng } from './physics';
import type { Game } from './rules';

self.onmessage = ({ data }: MessageEvent<{ game: Game; level: Level; seed: number }>) => {
  self.postMessage(botMove(data.game, data.level, rng(data.seed)));
};
