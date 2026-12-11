import { aimAt, launchFor, simulate, type Aim, type Kind, type SimBody } from './physics';
import {
  counting,
  distance,
  jackRange,
  jackValid,
  other,
  teamOf,
  turnOf,
  HALF_Y,
  JACK_EDGE,
  type Ball,
  type Game,
  type Mene,
  type Point,
  type Team,
} from './rules';

export type Level = 'easy' | 'normal' | 'hard';

export type BotMove = { act: 'jack' | 'boule'; aim: Aim } | { act: 'place'; spot: Point };

interface Skill {
  yaw: number;
  dist: number;
  per: number;
  kinds: Kind[];
  samples: number;
  shoot: boolean;
}

const SKILL: Record<Level, Skill> = {
  easy: { yaw: 0.03, dist: 0.24, per: 0.02, kinds: ['roll', 'half'], samples: 0, shoot: false },
  normal: { yaw: 0.014, dist: 0.1, per: 0.01, kinds: ['roll', 'half', 'high'], samples: 3, shoot: true },
  hard: { yaw: 0.0055, dist: 0.04, per: 0.005, kinds: ['roll', 'half', 'high'], samples: 5, shoot: true },
};

const gauss = (random: () => number): number => {
  let sum = 0;
  for (let index = 0; index < 4; index++) sum += random();
  return (sum - 2) * 1.732;
};

function shake(aim: Aim, level: Level, random: () => number): Aim {
  const skill = SKILL[level];
  const sigma = skill.dist + skill.per * aim.dist;
  return { kind: aim.kind, yaw: aim.yaw + gauss(random) * skill.yaw, dist: Math.max(0.8, aim.dist + gauss(random) * sigma) };
}

export function bodiesOf(mene: Mene): SimBody[] {
  const list: SimBody[] = mene.jack ? [{ id: 0, jack: true, x: mene.jack.x, y: mene.jack.y }] : [];
  for (const ball of mene.balls) list.push({ id: ball.id, jack: false, x: ball.x, y: ball.y });
  return list;
}

interface After {
  balls: Ball[];
  jack: Point;
  jackOut: boolean;
}

export function outcomeOf(mene: Mene, seat: number, aim: Aim, seed: number, noise: boolean): After {
  const id = mene.thrown + 1;
  const result = simulate(bodiesOf(mene), launchFor(aim, mene.circle), seed, id, { noise, sample: false });
  const seats = new Map(mene.balls.map((ball) => [ball.id, ball.seat]));
  seats.set(id, seat);
  const jack = result.final.find((item) => item.id === 0);
  const balls: Ball[] = result.final.filter((item) => item.id !== 0 && !item.dead).map((item) => ({ id: item.id, seat: seats.get(item.id) ?? seat, x: item.x, y: item.y }));
  return { balls, jack: jack ? { x: jack.x, y: jack.y } : (mene.jack ?? { x: 0, y: 0 }), jackOut: jack?.dead ?? false };
}

function valueFor(mene: Mene, after: After, team: Team, seat: number): number {
  const left = mene.left.map((count, index) => (index === seat ? count - 1 : count));
  const mine = left.reduce((sum, count, index) => (teamOf(index) === team ? sum + count : sum), 0);
  const theirs = left.reduce((sum, count, index) => (teamOf(index) !== team ? sum + count : sum), 0);
  if (after.jackOut) {
    if (mine > 0 && theirs === 0) return mine;
    if (theirs > 0 && mine === 0) return -theirs;
    return -0.2;
  }
  const jack = after.jack;
  const ours = after.balls.filter((ball) => teamOf(ball.seat) === team).map((ball) => distance(ball, jack));
  const rival = after.balls.filter((ball) => teamOf(ball.seat) !== team).map((ball) => distance(ball, jack));
  const ourBest = ours.length > 0 ? Math.min(...ours) : 3;
  const theirBest = rival.length > 0 ? Math.min(...rival) : 3;
  const count = counting({ ...mene, balls: after.balls, jack });
  let value = count.team === team ? count.points : count.team === other(team) ? -count.points : 0;
  value += 1.6 * Math.max(-0.5, Math.min(0.5, theirBest - ourBest));
  if (count.team === team) value -= 0.15 * Math.max(0, theirs - mine);
  else value += 0.12 * (mine - theirs);
  const inFront = after.balls.filter((ball) => teamOf(ball.seat) === team && (ball.x - jack.x) * mene.circle.dir < 0 && distance(ball, jack) < 0.6).length;
  return value + 0.05 * inFront;
}

function candidates(mene: Mene, skill: Skill): Aim[] {
  const jack = mene.jack;
  if (!jack) return [];
  const circle = mene.circle;
  const base = aimAt(jack, circle, 'roll');
  const list: Aim[] = [];
  for (const kind of skill.kinds) {
    for (const side of [-0.14, -0.06, 0, 0.06, 0.14]) {
      for (const reach of [-0.12, -0.04, 0.04]) {
        list.push({ kind, yaw: base.yaw + side / Math.max(1, base.dist), dist: base.dist + reach });
      }
    }
  }
  return list;
}

function shots(mene: Mene, team: Team, level: Level): Aim[] {
  const jack = mene.jack;
  if (!jack) return [];
  const circle = mene.circle;
  const ours = mene.balls.filter((ball) => teamOf(ball.seat) === team).map((ball) => distance(ball, jack));
  const ourBest = ours.length > 0 ? Math.min(...ours) : Number.POSITIVE_INFINITY;
  const targets = mene.balls
    .filter((ball) => teamOf(ball.seat) !== team && distance(ball, jack) < Math.min(ourBest, 1.2))
    .sort((a, b) => distance(a, jack) - distance(b, jack))
    .slice(0, 2);
  const list = targets.map((ball) => aimAt(ball, circle, 'shoot'));
  if (level === 'hard' && targets.length >= 2) list.push(aimAt(jack, circle, 'shoot'));
  return list;
}

function expected(mene: Mene, seat: number, aim: Aim, level: Level, samples: number, random: () => number): number {
  const team = teamOf(seat);
  let total = 0;
  for (let index = 0; index < samples; index++) {
    const shaken = shake(aim, level, random);
    total += valueFor(mene, outcomeOf(mene, seat, shaken, Math.floor(random() * 2 ** 31), true), team, seat);
  }
  return total / samples;
}

function choosePoint(game: Game, seat: number, level: Level, random: () => number): Aim {
  const mene = game.mene;
  const team = teamOf(seat);
  const skill = SKILL[level];
  const scored = candidates(mene, skill)
    .map((aim) => ({ aim, value: valueFor(mene, outcomeOf(mene, seat, aim, 1, false), team, seat) }))
    .sort((a, b) => b.value - a.value);
  if (scored.length === 0) return { kind: 'roll', yaw: 0, dist: 7 };
  if (skill.samples === 0) return (scored[Math.floor(random() * Math.min(3, scored.length))] ?? scored[0])?.aim ?? { kind: 'roll', yaw: 0, dist: 7 };
  const pool = scored.slice(0, level === 'hard' ? 5 : 3).map((item) => item.aim);
  if (skill.shoot) pool.push(...shots(mene, team, level));
  let best = pool[0] ?? { kind: 'roll', yaw: 0, dist: 7 };
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const aim of pool) {
    const value = expected(mene, seat, aim, level, skill.samples, random) + (aim.kind === 'shoot' && level === 'normal' ? -0.25 : 0);
    if (value > bestValue) {
      bestValue = value;
      best = aim;
    }
  }
  return best;
}

function chooseJack(game: Game, level: Level, random: () => number): Aim {
  const circle = game.mene.circle;
  const range = jackRange(circle);
  const near = range.near + 0.4;
  const far = Math.max(near, range.far - 0.5);
  const reach = near + random() * (far - near);
  const side = (random() * 2 - 1) * (HALF_Y - JACK_EDGE - 0.5);
  const spot = { x: circle.x + circle.dir * reach, y: side };
  return shake(aimAt(spot, circle, 'jack'), level, random);
}

function choosePlace(game: Game, random: () => number): Point {
  const circle = game.mene.circle;
  const range = jackRange(circle);
  for (let tries = 0; tries < 40; tries++) {
    const reach = range.near + 0.3 + random() * Math.max(0, Math.min(2, range.far - range.near - 0.6));
    const spot = { x: Math.round((circle.x + circle.dir * reach) * 1000) / 1000, y: Math.round((random() * 2 - 1) * 0.6 * 1000) / 1000 };
    if (jackValid(spot, circle)) return spot;
  }
  return { x: circle.x + circle.dir * (range.near + 0.5), y: 0 };
}

export function botMove(game: Game, level: Level, random: () => number): BotMove | null {
  const turn = turnOf(game);
  if (!turn) return null;
  if (turn.act === 'place') return { act: 'place', spot: choosePlace(game, random) };
  if (turn.act === 'jack') return { act: 'jack', aim: chooseJack(game, level, random) };
  return { act: 'boule', aim: shake(choosePoint(game, turn.seat, level, random), level, random) };
}
