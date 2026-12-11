import {
  DECK,
  TOP,
  legalOptions,
  sameValue,
  sortHand,
  strength,
  valueOf,
  type BotLevel,
  type RoundState,
  type Settings,
} from './rules';

export interface BotContext {
  round: RoundState;
  seat: number;
  hand: readonly number[];
  seen: readonly number[];
  settings: Pick<Settings, 'ouRien' | 'revolution' | 'noTwoFinish'>;
  level: BotLevel;
  random?: () => number;
}

interface Option {
  cards: number[];
  value: number;
  power: number;
  breaks: number;
  finishes: boolean;
}

const CONTROL = TOP - 1;

function groupsOf(hand: readonly number[]): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  for (const card of sortHand(hand)) groups.set(valueOf(card), [...(groups.get(valueOf(card)) ?? []), card]);
  return groups;
}

function describe(cards: number[], hand: readonly number[], groups: Map<number, number[]>, rev: boolean): Option {
  const value = sameValue(cards) ?? 0;
  return {
    cards,
    value,
    power: strength(value, rev),
    breaks: (groups.get(value)?.length ?? 0) - cards.length,
    finishes: cards.length === hand.length,
  };
}

function badFinish(option: Option, ctx: BotContext): boolean {
  return option.finishes && ctx.settings.noTwoFinish && option.power === TOP;
}

function unseenCounts(ctx: BotContext): Map<number, number> {
  const known = new Set([...ctx.seen, ...ctx.hand]);
  const counts = new Map<number, number>();
  for (let card = 0; card < DECK; card++) if (!known.has(card)) counts.set(valueOf(card), (counts.get(valueOf(card)) ?? 0) + 1);
  return counts;
}

function isMaster(value: number, count: number, ctx: BotContext, unseen: Map<number, number>): boolean {
  const power = strength(value, ctx.round.rev);
  if (power === TOP) return true;
  for (const [other, left] of unseen) {
    const otherPower = strength(other, ctx.round.rev);
    if (left >= count && (otherPower > power || (otherPower === power && !ctx.settings.ouRien))) return false;
  }
  return true;
}

function pickEasy(options: Option[], leading: boolean, ctx: BotContext, random: () => number): number[] {
  const safe = options.filter((option) => !badFinish(option, ctx));
  if (safe.length === 0) return [];
  if (!leading && random() < 0.25) return [];
  const sorted = [...safe].sort((a, b) => a.power - b.power);
  const index = Math.min(sorted.length - 1, Math.floor(random() * random() * sorted.length));
  return sorted[index]?.cards ?? [];
}

function leadChoice(options: Option[], groups: Map<number, number[]>, ctx: BotContext): number[] {
  const hand = ctx.hand;
  const whole = options.filter((option) => option.breaks === 0);
  const finisher = whole.find((option) => option.finishes && !badFinish(option, ctx));
  if (finisher) return finisher.cards;
  const tops = groups.get(ctx.round.rev ? 0 : TOP) ?? [];
  if (ctx.settings.noTwoFinish && tops.length > 0 && groups.size === 2) {
    const two = whole.find((option) => option.power === TOP);
    if (two) return two.cards;
  }
  const cheap = whole.filter((option) => option.power < CONTROL).sort((a, b) => a.power - b.power || b.cards.length - a.cards.length);
  if (cheap[0]) return cheap[0].cards;
  const rest = whole.filter((option) => !badFinish(option, ctx)).sort((a, b) => a.power - b.power);
  return rest[0]?.cards ?? options[0]?.cards ?? sortHand(hand).slice(0, 1);
}

function followCost(option: Option, ctx: BotContext): number {
  if (option.finishes) return badFinish(option, ctx) ? 999 : -100;
  let cost = option.power;
  if (option.breaks > 0) cost += 3 + option.breaks * 3;
  if (option.power >= CONTROL) cost += 9;
  return cost;
}

function passThreshold(ctx: BotContext): number {
  const size = ctx.hand.length;
  if (size <= 3) return 40;
  if (size <= 6) return 20;
  return 16;
}

function pickNormal(options: Option[], leading: boolean, groups: Map<number, number[]>, ctx: BotContext): number[] {
  if (leading) return leadChoice(options, groups, ctx);
  const scored = options.map((option) => ({ option, cost: followCost(option, ctx) })).sort((a, b) => a.cost - b.cost);
  const best = scored[0];
  if (!best || best.cost >= passThreshold(ctx)) return [];
  return best.option.cards;
}

function pickHard(options: Option[], leading: boolean, groups: Map<number, number[]>, ctx: BotContext): number[] {
  const unseen = unseenCounts(ctx);
  const masterGroups = [...groups].filter(([value, cards]) => isMaster(value, cards.length, ctx, unseen));
  const loose = groups.size - masterGroups.length;
  const threat = ctx.round.left.some((count, seat) => seat !== ctx.seat && count > 0 && count <= 2);
  if (leading) {
    if (loose <= 1) {
      const master = options.find(
        (option) => option.breaks === 0 && isMaster(option.value, option.cards.length, ctx, unseen) && !badFinish(option, ctx) && !option.finishes,
      );
      if (master) return master.cards;
    }
    if (threat) {
      const multiple = options
        .filter((option) => option.breaks === 0 && option.cards.length >= 2 && !badFinish(option, ctx))
        .sort((a, b) => a.power - b.power)[0];
      if (multiple) return multiple.cards;
    }
    return leadChoice(options, groups, ctx);
  }
  const scored = options
    .map((option) => {
      let cost = followCost(option, ctx);
      const master = isMaster(option.value, option.cards.length, ctx, unseen);
      if (master && loose <= 2 && !option.finishes) cost -= 30;
      if (threat) cost -= 12;
      return { option, cost };
    })
    .sort((a, b) => a.cost - b.cost);
  const best = scored[0];
  if (!best || best.cost >= passThreshold(ctx)) return [];
  return best.option.cards;
}

export function botMove(ctx: BotContext): number[] {
  const random = ctx.random ?? Math.random;
  const groups = groupsOf(ctx.hand);
  const options = legalOptions(ctx.round, ctx.seat, ctx.hand).map((cards) => describe(cards, ctx.hand, groups, ctx.round.rev));
  const leading = ctx.round.trick.top === null;
  if (options.length === 0) return [];
  if (ctx.level === 'easy') {
    const pick = pickEasy(options, leading, ctx, random);
    return pick.length > 0 || !leading ? pick : (options[0]?.cards ?? []);
  }
  const pick = ctx.level === 'hard' ? pickHard(options, leading, groups, ctx) : pickNormal(options, leading, groups, ctx);
  if (pick.length === 0 && leading) return options[0]?.cards ?? [];
  return pick;
}

export function botReturn(hand: readonly number[], count: number): number[] {
  const groups = groupsOf(hand);
  return [...hand]
    .sort((a, b) => {
      const sizeA = groups.get(valueOf(a))?.length ?? 0;
      const sizeB = groups.get(valueOf(b))?.length ?? 0;
      return (sizeA === 1 ? 0 : 1) - (sizeB === 1 ? 0 : 1) || valueOf(a) - valueOf(b) || a - b;
    })
    .slice(0, count);
}
