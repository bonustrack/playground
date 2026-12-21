import { translate } from '../language';
export type Team = 0 | 1;
export type Format = 'single' | 'double' | 'triple';
export type Target = 11 | 13;

export interface FormatInfo {
  players: number;
  boules: number;
  name: string;
  short: string;
}

export const FORMATS: Record<Format, FormatInfo> = {
  single: { players: 1, boules: 3, get name() { return translate('Tête-à-tête'); }, short: '1 v 1' },
  double: { players: 2, boules: 3, get name() { return translate('Doublette'); }, short: '2 v 2' },
  triple: { players: 3, boules: 2, get name() { return translate('Triplette'); }, short: '3 v 3' },
};
export const FORMAT_IDS: readonly Format[] = ['single', 'double', 'triple'];
export const TARGETS: readonly Target[] = [13, 11];

export const SEATS = 6;
export const HALF_X = 7.5;
export const HALF_Y = 2;
export const CIRCLE_R = 0.25;
export const JACK_MIN = 6;
export const JACK_MAX = 10;
export const JACK_EDGE = 0.5;
const CIRCLE_EDGE_X = 1;
const CIRCLE_EDGE_Y = 1;
export const BOULE_R = 0.0375;
export const JACK_R = 0.015;
const TIE = 0.0005;

export interface Point {
  x: number;
  y: number;
}

export interface Circle extends Point {
  dir: 1 | -1;
}

export interface Ball extends Point {
  id: number;
  seat: number;
}

export type MenePhase = 'jack' | 'place' | 'play' | 'done';
export type Why = 'point' | 'jack' | 'tie' | 'empty';

export interface MeneResult {
  team: Team | null;
  points: number;
  why: Why;
}

export interface Mene {
  n: number;
  circle: Circle;
  jackTeam: Team;
  jackSeat: number;
  jack: Point | null;
  jackOut: boolean;
  phase: MenePhase;
  balls: Ball[];
  left: number[];
  thrown: number;
  last: Team | null;
  next: Team | null;
  alt: boolean;
  result: MeneResult | null;
}

export interface Settings {
  format: Format;
  target: Target;
}

export interface Played {
  n: number;
  team: Team | null;
  points: number;
  why: Why;
}

export interface Game {
  cfg: Settings;
  scores: [number, number];
  history: Played[];
  mene: Mene;
  winner: Team | null;
}

export type Act = 'jack' | 'place' | 'boule';

export interface Turn {
  team: Team;
  seat: number;
  act: Act;
}

export const DEFAULT_SETTINGS: Settings = { format: 'single', target: 13 };

export const teamOf = (seat: number): Team => (seat < 3 ? 0 : 1);
export const slotOf = (seat: number): number => seat % 3;
export const other = (team: Team): Team => (team === 0 ? 1 : 0);

export function activeSeats(format: Format): number[] {
  const count = FORMATS[format].players;
  return [0, 1, 2, 3, 4, 5].filter((seat) => slotOf(seat) < count);
}

export function teamSeats(format: Format, team: Team): number[] {
  return activeSeats(format).filter((seat) => teamOf(seat) === team);
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function gap(ball: Point, jack: Point): number {
  return Math.max(0, distance(ball, jack) - BOULE_R - JACK_R);
}

function circleGap(point: Point, circle: Circle): number {
  return distance(point, circle) - CIRCLE_R;
}

export function jackValid(point: Point, circle: Circle): boolean {
  const reach = circleGap(point, circle);
  if (reach < JACK_MIN || reach > JACK_MAX) return false;
  if (Math.abs(point.x) > HALF_X - JACK_EDGE || Math.abs(point.y) > HALF_Y - JACK_EDGE) return false;
  return (point.x - circle.x) * circle.dir > 0;
}

export function jackRange(circle: Circle): { near: number; far: number } {
  const room = HALF_X - JACK_EDGE - circle.x * circle.dir;
  return { near: JACK_MIN + CIRCLE_R, far: Math.min(JACK_MAX + CIRCLE_R, room) };
}

export function circleAt(point: Point): Circle {
  const x = Math.max(-(HALF_X - CIRCLE_EDGE_X), Math.min(HALF_X - CIRCLE_EDGE_X, point.x));
  const y = Math.max(-(HALF_Y - CIRCLE_EDGE_Y), Math.min(HALF_Y - CIRCLE_EDGE_Y, point.y));
  const round = (value: number): number => Math.round(value * 1000) / 1000;
  return { x: round(x), y: round(y), dir: x > 0 ? -1 : 1 };
}

export const FIRST_CIRCLE: Circle = { x: -(HALF_X - CIRCLE_EDGE_X - 0.5), y: 0, dir: 1 };

export function teamLeft(mene: Mene, team: Team): number {
  return mene.left.reduce((sum, count, seat) => (teamOf(seat) === team ? sum + count : sum), 0);
}

export function rankBalls(mene: Mene): { ball: Ball; d: number }[] {
  const jack = mene.jack;
  if (!jack) return [];
  return mene.balls.map((ball) => ({ ball, d: distance(ball, jack) })).sort((a, b) => a.d - b.d || a.ball.id - b.ball.id);
}

export type Holder = Team | 'tie' | null;

export function holder(mene: Mene): Holder {
  const ranked = rankBalls(mene);
  const best = ranked[0];
  if (!best) return null;
  const team = teamOf(best.ball.seat);
  const rival = ranked.find((item) => teamOf(item.ball.seat) !== team);
  if (rival && rival.d - best.d < TIE) return 'tie';
  return team;
}

export function counting(mene: Mene): { team: Team | null; points: number; ids: number[] } {
  const ranked = rankBalls(mene);
  const best = ranked[0];
  if (!best) return { team: null, points: 0, ids: [] };
  const team = teamOf(best.ball.seat);
  const rival = ranked.find((item) => teamOf(item.ball.seat) !== team);
  if (rival && rival.d - best.d < TIE) return { team: null, points: 0, ids: [] };
  const limit = rival ? rival.d - TIE : Number.POSITIVE_INFINITY;
  const ids = ranked.filter((item) => teamOf(item.ball.seat) === team && item.d < limit).map((item) => item.ball.id);
  return { team, points: ids.length, ids };
}

function rotation(format: Format, team: Team, start: number): number[] {
  const seats = teamSeats(format, team);
  const index = Math.max(0, seats.indexOf(start));
  return [...seats.slice(index), ...seats.slice(0, index)];
}

export function thrower(game: Game, team: Team): number {
  const { mene, cfg } = game;
  const seats = teamSeats(cfg.format, team);
  const start = teamOf(mene.jackSeat) === team ? mene.jackSeat : (seats[(mene.n - 1) % seats.length] ?? seats[0] ?? 0);
  const order = rotation(cfg.format, team, start);
  let best = -1;
  let most = 0;
  for (const seat of order) {
    const left = mene.left[seat] ?? 0;
    if (left > most) {
      most = left;
      best = seat;
    }
  }
  return best >= 0 ? best : (order[0] ?? 0);
}

export function turnOf(game: Game): Turn | null {
  if (game.winner !== null) return null;
  const { mene } = game;
  if (mene.phase === 'jack') return { team: mene.jackTeam, seat: mene.jackSeat, act: 'jack' };
  if (mene.phase === 'place') {
    const team = other(mene.jackTeam);
    const seats = teamSeats(game.cfg.format, team);
    return { team, seat: seats[(mene.n - 1) % seats.length] ?? seats[0] ?? 0, act: 'place' };
  }
  if (mene.phase !== 'play' || mene.next === null) return null;
  return { team: mene.next, seat: thrower(game, mene.next), act: 'boule' };
}

function jackSeatFor(format: Format, team: Team, n: number): number {
  const seats = teamSeats(format, team);
  return seats[(n - 1) % seats.length] ?? seats[0] ?? 0;
}

export function newMene(cfg: Settings, n: number, circle: Circle, jackTeam: Team): Mene {
  const per = FORMATS[cfg.format].boules;
  const left = Array.from({ length: SEATS }, (_, seat) => (activeSeats(cfg.format).includes(seat) ? per : 0));
  return {
    n,
    circle,
    jackTeam,
    jackSeat: jackSeatFor(cfg.format, jackTeam, n),
    jack: null,
    jackOut: false,
    phase: 'jack',
    balls: [],
    left,
    thrown: 0,
    last: null,
    next: null,
    alt: false,
    result: null,
  };
}

export function newGame(cfg: Settings, toss: Team): Game {
  return { cfg, scores: [0, 0], history: [], mene: newMene(cfg, 1, FIRST_CIRCLE, toss), winner: null };
}

export function applyJack(game: Game, seat: number, landed: Point | null): Game | null {
  const turn = turnOf(game);
  if (!turn || turn.act !== 'jack' || turn.seat !== seat) return null;
  const { mene } = game;
  if (landed && jackValid(landed, mene.circle)) {
    return { ...game, mene: { ...mene, jack: { x: landed.x, y: landed.y }, phase: 'play', next: mene.jackTeam } };
  }
  return { ...game, mene: { ...mene, jack: null, phase: 'place' } };
}

export function applyPlace(game: Game, seat: number, spot: Point): Game | null {
  const turn = turnOf(game);
  if (!turn || turn.act !== 'place' || turn.seat !== seat || !jackValid(spot, game.mene.circle)) return null;
  const { mene } = game;
  return { ...game, mene: { ...mene, jack: { x: spot.x, y: spot.y }, phase: 'play', next: mene.jackTeam } };
}

export interface Outcome {
  balls: Ball[];
  jack: Point;
  jackOut: boolean;
}

function finish(game: Game, mene: Mene): Game {
  let result: MeneResult;
  if (mene.jackOut) {
    const a = teamLeft(mene, 0);
    const b = teamLeft(mene, 1);
    if (a > 0 && b === 0) result = { team: 0, points: a, why: 'jack' };
    else if (b > 0 && a === 0) result = { team: 1, points: b, why: 'jack' };
    else result = { team: null, points: 0, why: 'jack' };
  } else if (mene.balls.length === 0) {
    result = { team: null, points: 0, why: 'empty' };
  } else {
    const count = counting(mene);
    result = count.team === null ? { team: null, points: 0, why: 'tie' } : { team: count.team, points: count.points, why: 'point' };
  }
  const scores: [number, number] = [game.scores[0], game.scores[1]];
  if (result.team !== null) scores[result.team] += result.points;
  const target = game.cfg.target;
  const winner: Team | null = scores[0] >= target ? 0 : scores[1] >= target ? 1 : null;
  return {
    ...game,
    scores,
    history: [...game.history, { n: mene.n, team: result.team, points: result.points, why: result.why }],
    mene: { ...mene, phase: 'done', next: null, result },
    winner,
  };
}

export function nextAfter(mene: Mene, team: Team): { next: Team | null; alt: boolean } {
  const a = teamLeft(mene, 0);
  const b = teamLeft(mene, 1);
  if (a + b === 0) return { next: null, alt: false };
  const hold = holder(mene);
  if (hold === 'tie') {
    const wanted = mene.alt ? other(team) : team;
    const pick = teamLeft(mene, wanted) > 0 ? wanted : other(wanted);
    return { next: pick, alt: true };
  }
  if (a === 0) return { next: 1, alt: false };
  if (b === 0) return { next: 0, alt: false };
  if (hold === null) return { next: other(team), alt: false };
  return { next: other(hold), alt: false };
}

export function applyBoule(game: Game, seat: number, outcome: Outcome): Game | null {
  const turn = turnOf(game);
  if (!turn || turn.act !== 'boule' || turn.seat !== seat) return null;
  const { mene } = game;
  const left = mene.left.map((count, index) => (index === seat ? count - 1 : count));
  const team = teamOf(seat);
  const base: Mene = {
    ...mene,
    left,
    thrown: mene.thrown + 1,
    last: team,
    balls: outcome.balls.map((ball) => ({ id: ball.id, seat: ball.seat, x: ball.x, y: ball.y })),
    jack: { x: outcome.jack.x, y: outcome.jack.y },
    jackOut: outcome.jackOut,
  };
  if (outcome.jackOut) return finish(game, base);
  const { next, alt } = nextAfter(base, team);
  if (next === null) return finish(game, { ...base, alt });
  return { ...game, mene: { ...base, next, alt } };
}

export function nextMene(game: Game): Game | null {
  const { mene } = game;
  if (mene.phase !== 'done' || game.winner !== null) return null;
  const team = mene.result?.team ?? mene.jackTeam;
  const spot = mene.jack ?? mene.circle;
  return { ...game, mene: newMene(game.cfg, mene.n + 1, circleAt(spot), team) };
}
