import type { BotLevel } from './rules';
import { sha256 } from './sha256';

interface Profile {
  name: string;
  detail: string;
  reaction: [number, number];
  flip: [number, number];
  miss: number;
  falseRate: number;
}

export const BOT_PROFILES: Record<BotLevel, Profile> = {
  1: { name: 'Easy', detail: 'Slow hands, misses some doubles', reaction: [450, 900], flip: [750, 1350], miss: 0.22, falseRate: 0.004 },
  2: { name: 'Normal', detail: 'About as quick as most people', reaction: [330, 650], flip: [600, 1100], miss: 0.08, falseRate: 0.0007 },
  3: { name: 'Hard', detail: 'Very fast, rarely misses', reaction: [230, 450], flip: [480, 900], miss: 0.02, falseRate: 0 },
};

export const BOT_LEVELS: readonly BotLevel[] = [1, 2, 3];

const NAMES = ['Marcel', 'Josette', 'Gaston', 'Simone', 'Lucien', 'Odette', 'Raymond', 'Ginette'];
const COLORS = ['#e0703a', '#3a8fe0', '#9a52d6', '#2fa67a', '#d64f8a', '#c79a1c', '#4f6bd6', '#d6453d'];

export function botName(taken: readonly string[]): string {
  return NAMES.find((name) => !taken.includes(name)) ?? `Bot ${taken.length + 1}`;
}

export function botLook(name: string): { color: string; avatar: string } {
  const hash = sha256(`bc:bot:${name}`);
  return { color: COLORS[parseInt(hash.slice(0, 2), 16) % COLORS.length] ?? '#3a8fe0', avatar: `0x${hash.slice(0, 40)}` };
}

function spread(range: [number, number], random: () => number): number {
  const [low, high] = range;
  const bell = (random() + random() + random()) / 3;
  const value = low + (high - low) * bell;
  return random() < 0.08 ? Math.min(high * 1.2, value * 1.25) : value;
}

export function botReaction(level: BotLevel, random: () => number): number {
  return Math.round(spread(BOT_PROFILES[level].reaction, random));
}

export function botFlipDelay(level: BotLevel, random: () => number): number {
  return Math.round(spread(BOT_PROFILES[level].flip, random));
}
