import type { CharacterId } from '../packets';

export const DIFFICULTIES = ['Easy', 'Normal', 'Hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface Bot {
  id: string;
  owner: string;
  name: string;
  look: CharacterId;
  difficulty: Difficulty;
}

const NAMES = ['Milo', 'Zuri', 'Ivo', 'Mina', 'Teo', 'Leni', 'Ari'];
export const PHONE_LIMIT = 3;

export function isBotId(id: unknown): id is string {
  return typeof id === 'string' && /^~bot[1-7]$/.test(id);
}

export function newBot(owner: string, bots: readonly Bot[], difficulty: Difficulty): Bot | null {
  const index = NAMES.findIndex((_, i) => !bots.some((bot) => bot.id === `~bot${i + 1}`));
  const name = NAMES[index];
  if (!name || !DIFFICULTIES.includes(difficulty)) return null;
  return { id: `~bot${index + 1}`, owner, name, look: index % 2 ? 'solstice' : 'breakwater', difficulty };
}

export function validBots(value: unknown, owner: string, compact: boolean): value is Bot[] {
  if (!Array.isArray(value) || value.length > (compact ? PHONE_LIMIT : NAMES.length)) return false;
  const ids = new Set<string>();
  for (const bot of value) {
    if (!bot || typeof bot !== 'object' || Object.keys(bot).length !== 5 || bot.owner !== owner || !isBotId(bot.id) || ids.has(bot.id)) return false;
    if (bot.name !== NAMES[Number(bot.id.slice(4)) - 1] || !DIFFICULTIES.includes(bot.difficulty) || (bot.look !== 'breakwater' && bot.look !== 'solstice')) return false;
    ids.add(bot.id);
  }
  return true;
}
